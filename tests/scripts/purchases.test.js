import { beforeEach, describe, expect, it, vi } from "vitest";
import { SR2GearPurchaseApp } from "../../scripts/gear-purchase.js";
import { SR2ItemBrowser } from "../../scripts/item-browser.js";
import {
  registerPurchaseHooks,
  sr2FundedItems,
  sr2PurchaseFunds,
  sr2Purchase,
  sr2ParseNuyenCost,
} from "../../scripts/actor/purchases.js";
import { sr2BuildCreationCompletionSummary } from "../../scripts/sr2-rules.js";

function actor(id, leaderId) {
  const doc = {
    id,
    type: leaderId ? "follower" : "character",
    name: id,
    uuid: "Actor." + id,
    system: { resources: { nuyen: 3000 }, creation: { startingNuyen: 0 }, details: { leaderId } },
    items: [],
    update: vi.fn(async (changes) => {
      for (const [key, value] of Object.entries(changes))
        foundry.utils.setProperty(doc, key, value);
      return doc;
    }),
    createEmbeddedDocuments: vi.fn(async (_, items) => {
      doc.items.push(...items);
      return items;
    }),
  };
  game.actors.__set(doc);
  return doc;
}

const event = { preventDefault() {}, currentTarget: { dataset: { itemIndex: "0" } } };

function apps(recipient) {
  const browser = new SR2ItemBrowser(recipient, "gear");
  browser.filteredItems = [{ name: "Radio", category: "Other", cost: 2000 }];
  const kit = new SR2GearPurchaseApp(recipient);
  kit.rows = [
    {
      selected: true,
      canBuy: true,
      unitCostValue: 2000,
      quantity: 1,
      itemType: "gear",
      catalogItem: { name: "Kit", category: "Other" },
    },
  ];
  return { browser, kit };
}

describe("purchases against one payer", () => {
  beforeEach(() => {
    game.actors.__clear();
    game.settings = { get: () => false };
    ui.notifications.error.mockClear();
    ui.notifications.info.mockClear();
  });

  it("serializes a kit and browser purchase that use the same leader", async () => {
    const payer = actor("one");
    const follower = actor("two", payer.id);
    const { kit, browser } = apps(follower);
    await Promise.all([kit._onPurchase(event), browser._onBuyItem(event)]);
    expect(payer.update).toHaveBeenCalledOnce();
    expect(payer.system.resources.nuyen).toBe(1000);
    expect(follower.items).toHaveLength(1);
    expect(follower.update).not.toHaveBeenCalled();
  });

  it("refunds missing lines and leaves only unfilled rows selected for retry", async () => {
    const payer = actor("one");
    const { kit } = apps(payer);
    const row = { ...kit.rows[0], unitCostValue: 200, quantity: 2, catalogItem: { name: "Book" } };
    kit.rows.push(row, { ...row });
    payer.createEmbeddedDocuments.mockImplementationOnce(async (_, items) => {
      const arrived = [items[2], items[1]];
      payer.items.push(...arrived);
      return arrived;
    });
    await kit._onPurchase(event);
    expect(payer.system.resources.nuyen).toBe(2200);
    expect(kit.rows.map((row) => row.selected)).toEqual([true, false, false]);
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining("Returned ¥2000"));
    expect(ui.notifications.info).not.toHaveBeenCalled();
    await kit._onPurchase(event);
    expect(payer.system.resources.nuyen).toBe(200);
    expect(payer.items).toHaveLength(3);
    expect(payer.items.map((item) => item.name)).toEqual(["Book", "Book", "Kit"]);
  });

  it("charges only the creation items delivered to a follower", async () => {
    const payer = actor("one");
    payer.system.creation.startingNuyen = 10000;
    const follower = actor("two", payer.id);
    const { kit } = apps(follower);
    kit.rows.push({
      ...kit.rows[0],
      unitCostValue: 500,
      quantity: 3,
      catalogItem: { name: "Shoes" },
    });
    follower.createEmbeddedDocuments.mockImplementationOnce(async (_, items) => {
      follower.items.push(items[1]);
      return [items[1]];
    });
    await kit._onPurchase(event);
    expect(sr2PurchaseFunds(payer)).toEqual({ mode: "creation", value: 8500 });
    expect(kit.rows.map((row) => row.selected)).toEqual([true, false]);
    expect(payer.update).not.toHaveBeenCalled();
  });

  it("flags an ambiguous receipt instead of silently treating it as a complete order", async () => {
    const payer = actor("one");
    const { kit } = apps(payer);
    payer.createEmbeddedDocuments.mockResolvedValueOnce([{ name: "Unexpected" }]);
    await kit._onPurchase(event);
    expect(kit.rows[0].selected).toBe(false);
    expect(ui.notifications.info).not.toHaveBeenCalled();
    expect(ui.notifications.error).toHaveBeenCalledWith(
      expect.stringContaining("differ from the order"),
    );
    expect(payer.update).toHaveBeenCalledOnce();
  });

  it("does not overwrite an external cash correction to apply a refund", async () => {
    const payer = actor("one");
    const { kit } = apps(payer);
    payer.createEmbeddedDocuments.mockImplementationOnce(async () => {
      payer.system.resources.nuyen = 2900;
      return [];
    });
    await kit._onPurchase(event);
    expect(payer.system.resources.nuyen).toBe(2900);
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining("balance changed"));
  });

  it("rejects invalid order quantities and uses one price parser in the kit and browser", async () => {
    const payer = actor("one");
    const { kit } = apps(payer);
    kit.rows[0].quantity = -2;
    await kit._onPurchase(event);
    expect(payer.update).not.toHaveBeenCalled();
    expect(payer.createEmbeddedDocuments).not.toHaveBeenCalled();
    expect(sr2ParseNuyenCost(" ¥5,300 ")).toEqual({ value: 5300, display: "¥5,300" });
    for (const price of [null, "?", "variable", -500, "1e6", ""]) {
      expect(sr2ParseNuyenCost(price).value).toBeNull();
    }
  });

  it("checks the live cash balance on repeated browser requests", async () => {
    const payer = actor("one");
    const { browser } = apps(payer);
    await Promise.all([browser._onBuyItem(event), browser._onBuyItem(event)]);
    expect(payer.system.resources.nuyen).toBe(1000);
    expect(payer.items).toHaveLength(1);
  });

  it("blocks unconfirmed debits and refunds empty creation results", async () => {
    const payer = actor("one");
    const { kit, browser } = apps(payer);
    payer.update.mockResolvedValueOnce(undefined).mockResolvedValueOnce(payer);
    await kit._onPurchase(event);
    await browser._onBuyItem(event);
    expect(payer.createEmbeddedDocuments).not.toHaveBeenCalled();
    payer.createEmbeddedDocuments.mockResolvedValueOnce([]);
    await kit._onPurchase(event);
    expect(payer.system.resources.nuyen).toBe(3000);
    expect(payer.items).toHaveLength(0);
    expect(ui.notifications.info).not.toHaveBeenCalled();
  });

  it("returns the leader's cash when the token changes during payment", async () => {
    const payer = actor("one");
    const follower = actor("two", payer.id);
    const token = { uuid: "Scene.s.Token.one" };
    const recipient = { ...follower, isToken: true, token, parent: token };
    token.actor = recipient;
    payer.update.mockImplementationOnce(async (changes) => {
      payer.system.resources.nuyen = changes["system.resources.nuyen"];
      token.actor = follower;
      return payer;
    });
    const create = vi.fn();
    expect(await sr2Purchase({ recipient, total: 2000, create })).toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(payer.update).toHaveBeenCalledTimes(2);
    expect(payer.system.resources.nuyen).toBe(3000);
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining("token changed"));
  });

  it("counts only leader-funded creation gear in both purchase views and the completion calculation", async () => {
    const payer = actor("one");
    payer.system.creation.startingNuyen = 10000;
    const follower = actor("two", payer.id);
    follower.items.push({ type: "gear", system: { price: 8000 } });
    const { kit, browser } = apps(follower);
    await kit._onPurchase(event);
    expect(sr2PurchaseFunds(payer)).toEqual({ mode: "creation", value: 8000 });
    await browser._onBuyItem(event);
    expect(browser._getPurchaseFunds(payer).value).toBe(6000);
    expect(payer.update).not.toHaveBeenCalled();
    expect(payer.system.resources.nuyen).toBe(3000);
    const budgetOptions = { fundedItems: sr2FundedItems(payer) };
    expect(
      sr2BuildCreationCompletionSummary({ system: payer.system, items: payer.items, budgetOptions })
        .unspentNuyen,
    ).toBe(6000);
    follower.items[1].system.quantity = 2;
    expect(sr2PurchaseFunds(payer).value).toBe(4000);
    follower.items.pop();
    expect(sr2PurchaseFunds(payer).value).toBe(6000);
    payer.system.creation.resourcesFinalized = true;
    expect(sr2PurchaseFunds(payer)).toEqual({ mode: "nuyen", value: 3000 });
    await browser._onBuyItem(event);
    expect(payer.system.resources.nuyen).toBe(1000);
  });

  it("refreshes the open payer sheet once per batch of sponsored item changes", async () => {
    Hooks.__reset();
    registerPurchaseHooks();
    const payer = actor("one");
    payer.system.creation.startingNuyen = 10000;
    payer.isOwner = true;
    payer.sheet = { rendered: true, render: vi.fn() };
    const item = { flags: { shadowrun2e: { creationPurchase: { buyer: payer.id } } } };
    for (const event of ["createItem", "updateItem", "deleteItem"]) {
      Hooks.__get(event)[0](item);
    }
    await Promise.resolve();
    expect(payer.sheet.render).toHaveBeenCalledOnce();
    payer.system.creation.resourcesFinalized = true;
    Hooks.__get("updateItem")[0](item);
    await Promise.resolve();
    expect(payer.sheet.render).toHaveBeenCalledOnce();
  });

  it("tracks token-specific purchases only once, excluding inherited world gear", async () => {
    const payer = actor("one");
    payer.system.creation.startingNuyen = 10000;
    const follower = actor("two", payer.id);
    const token = { uuid: "Scene.s.Token.one", actorLink: false };
    const tokenItems = new Set();
    token.delta = { items: tokenItems };
    token.actor = { ...follower, isToken: true, token };
    const scenes = game.scenes;
    game.scenes = { contents: [{ tokens: [token] }] };
    try {
      const { kit } = apps(follower);
      await kit._onPurchase(event);
      tokenItems.add(follower.items[0]);
      expect(sr2PurchaseFunds(payer).value).toBe(8000);
      await sr2Purchase({
        recipient: token.actor,
        total: 1000,
        create: async (funding) => {
          const item = {
            type: "gear",
            system: { price: 1000 },
            flags: { shadowrun2e: { creationPurchase: funding } },
          };
          tokenItems.add(item);
          return [item];
        },
      });
      expect(sr2PurchaseFunds(payer).value).toBe(7000);
    } finally {
      game.scenes = scenes;
    }
  });
});

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  sr2CreateOwnedItem,
  sr2DeleteOwnedItem,
  sr2SelectTotem,
  sr2IsOwnItemDrop,
} from "../../../scripts/actor/inventory.js";
import { sr2ToggleInstallation } from "../../../scripts/actor/augmentations.js";

function setup() {
  const items = [];
  items.get = (id) => items.find((item) => item.id === id);
  const actor = {
    id: "hero",
    name: "Runner",
    uuid: "Actor.hero",
    system: { attributes: { essence: { max: 6, value: 6 } } },
    items,
  };
  function add(data) {
    const item = { id: String(items.length + 1), ...data, parent: actor };
    item.delete = vi.fn(async () => {
      items.splice(items.indexOf(item), 1);
      return item;
    });
    item.update = vi.fn(async (patch) => {
      for (const [key, value] of Object.entries(patch)) foundry.utils.setProperty(item, key, value);
      return item;
    });
    items.push(item);
    return item;
  }
  actor.createEmbeddedDocuments = vi.fn(async (_type, docs) => docs.map(add));
  actor.updateEmbeddedDocuments = vi.fn(async (_type, docs) =>
    Promise.all(docs.map(({ _id, ...patch }) => items.get(_id).update(patch))),
  );
  const sheet = { actor, render: vi.fn() };
  const event = {
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    currentTarget: {
      dataset: { itemId: "1" },
      checked: true,
      setAttribute: vi.fn(),
      removeAttribute: vi.fn(),
    },
  };
  return { sheet, event, actor, add, items };
}
beforeEach(() => {
  vi.stubGlobal("Dialog", { confirm: vi.fn(async () => true) });
  ui.notifications.info.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

it("creates one item per pending click and rejects same-actor drops", async () => {
  const { sheet, event, actor } = setup();
  event.currentTarget.dataset = { type: "gear", category: "Tool" };
  await Promise.all([sr2CreateOwnedItem(sheet, event), sr2CreateOwnedItem(sheet, event)]);
  expect(actor.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
  expect(event.currentTarget.removeAttribute).toHaveBeenCalledWith("aria-disabled");
  vi.stubGlobal("TextEditor", {
    getDragEventData: () => ({ type: "Item", uuid: "Actor.hero.Item.1" }),
  });
  expect(sr2IsOwnItemDrop(actor, event)).toBe(true);
  expect(sr2IsOwnItemDrop({ uuid: "Scene.x.Token.y.Actor.hero" }, event)).toBe(false);
});

it("always prompts for a deletion, escapes the label and verifies actual removal", async () => {
  const { actor, event, add } = setup();
  const item = add({ name: "<b>Focus</b>", type: "gear" });
  Dialog.confirm.mockResolvedValueOnce(false);
  expect(await sr2DeleteOwnedItem(actor, event)).toBe(false);
  expect(Dialog.confirm.mock.calls[0][0].content).toContain("&lt;b&gt;Focus");
  expect(item.delete).not.toHaveBeenCalled();
  item.delete.mockResolvedValueOnce(undefined);
  expect(await sr2DeleteOwnedItem(actor, event)).toBe(false);
  expect(ui.notifications.info).not.toHaveBeenCalled();
  const results = await Promise.all([
    sr2DeleteOwnedItem(actor, event),
    sr2DeleteOwnedItem(actor, event),
  ]);
  expect(results).toEqual([true, false]);
  expect(ui.notifications.info).toHaveBeenCalledTimes(1);
  expect(item.delete).toHaveBeenCalledTimes(2);
});
it("checks identity after deletion confirmation, even when the ID is reused", async () => {
  const { actor, event, add, items } = setup();
  const item = add({ name: "First", type: "gear" });
  const pending = sr2DeleteOwnedItem(actor, event);
  items.pop();
  const other = add({ name: "Replacement", type: "gear" });
  expect(await pending).toBe(false);
  expect(item.delete).not.toHaveBeenCalled();
  expect(other.delete).not.toHaveBeenCalled();
});
it("only switches totems once the replacement exists and reuses a prior choice", async () => {
  const { actor, items, add } = setup();
  const original = add({ name: "Owl", type: "totem", system: { isSelected: true } });
  const next = { name: "Wolf", type: "totem", system: { isSelected: false } };
  actor.createEmbeddedDocuments.mockResolvedValueOnce([]);
  expect(await sr2SelectTotem(actor, next)).toBeNull();
  expect(original.system.isSelected).toBe(true);
  actor.updateEmbeddedDocuments.mockResolvedValueOnce([]);
  expect(await sr2SelectTotem(actor, next)).toBeNull();
  expect(original.system.isSelected).toBe(true);
  expect((await sr2SelectTotem(actor, next)).name).toBe("Wolf");
  expect(items.length).toBe(2);
  expect(original.system.isSelected).toBe(false);
  expect(await sr2SelectTotem(actor, { ...next, name: "Owl" })).toBe(original);
  expect(items.filter((i) => i.system.isSelected)).toEqual([original]);
});
it.each(["cyberware", "bioware"])(
  "restores the checkbox for a canceled %s update",
  async (type) => {
    const { add, event, sheet } = setup();
    const item = add({
      type,
      name: "Augmentation",
      system: { installed: false, essence: 1, bioIndex: 1 },
    });
    item.update.mockResolvedValueOnce(undefined);
    expect(await sr2ToggleInstallation(sheet, event, type)).toBe(false);
    expect(event.currentTarget.checked).toBe(false);
    expect(event.currentTarget.disabled).toBe(false);
    expect(ui.notifications.info).not.toHaveBeenCalled();
  },
);
it("rechecks costs against other queued installations", async () => {
  const { add, event, sheet } = setup();
  const a = add({ type: "cyberware", name: "A", system: { installed: false, essence: 3 } });
  const b = add({ type: "cyberware", name: "B", system: { installed: false, essence: 3 } });
  const second = { ...event, currentTarget: { checked: true, dataset: { itemId: b.id } } };
  expect(
    await Promise.all([
      sr2ToggleInstallation(sheet, event, "cyberware"),
      sr2ToggleInstallation(sheet, second, "cyberware"),
    ]),
  ).toEqual([true, false]);
  expect(a.system.installed).toBe(true);
  expect(b.system.installed).toBe(false);
});
it("never installs on a synthetic actor replaced during the dialog", async () => {
  const { actor, add, event, sheet } = setup();
  actor.isToken = true;
  actor.token = { actor };
  const item = add({ type: "bioware", name: "A", system: { installed: false, bioIndex: 1 } });
  const result = sr2ToggleInstallation(sheet, event, "bioware");
  actor.token.actor = { ...actor };
  expect(await result).toBe(false);
  expect(item.update).not.toHaveBeenCalled();
  expect(event.currentTarget.checked).toBe(false);
});

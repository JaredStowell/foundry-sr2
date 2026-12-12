import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sr2ControllerView,
  sr2LinkedActors,
  sr2OpenLinkedActor,
} from "../../../scripts/actor/connections.js";
import { registerConnectionHooks } from "../../../scripts/hooks/connections.js";

let SR2ActorSheet, SR2SpiritSheet, SR2ICSheet;
beforeAll(async () => {
  globalThis.ActorSheet = class {
    constructor(actor) {
      this.actor = actor;
    }
    static get defaultOptions() {
      return {};
    }
    getData() {
      return { actor: this.actor };
    }
    _getSubmitData(patch) {
      return patch;
    }
  };
  ({ SR2ActorSheet } = await import("../../../scripts/actor/actor-sheet.js"));
  ({ SR2SpiritSheet } = await import("../../../scripts/actor/spirit-sheet.js"));
  ({ SR2ICSheet } = await import("../../../scripts/actor/ic-sheet.js"));
});

function record(id, type, system = {}) {
  const actor = {
    id,
    uuid: "Actor." + id,
    type,
    name: id,
    system,
    isOwner: true,
    items: [],
    sheet: { render: vi.fn() },
    render: vi.fn(),
    _source: { system: structuredClone(system) },
    toObject: () => ({ type, system: structuredClone(actor.system) }),
    update: vi.fn(async (patch) => {
      for (const [key, value] of Object.entries(patch)) {
        foundry.utils.setProperty(actor, key, value);
        foundry.utils.setProperty(actor._source, key, value);
      }
      return actor;
    }),
  };
  game.actors.__set(actor);
  return actor;
}

const event = (dataset = {}) => ({
  preventDefault() {},
  stopPropagation() {},
  currentTarget: { dataset },
});
const change = (sheet, name, value, stale = {}) =>
  sheet._updateObject({ target: { name } }, { ...stale, [name]: value });

describe("connection and spirit sheets", () => {
  beforeEach(() => {
    game.settings = { get: () => false };
    game.actors.__clear();
    game.user.isGM = false;
    ui.notifications.info.mockClear();
  });

  it.each(["contact", "follower", "spirit", "critter"])(
    "reassigns a %s by id and unlinks without deleting",
    async (type) => {
      const first = record("one", "character"),
        second = record("two", "character");
      first.name = second.name = "Raven";
      const hidden = record("unseen", "character");
      hidden.isOwner = hidden.visible = false;
      const spirit = type === "spirit" || type === "critter";
      const actor = record("child", type, spirit ? { summoner: "Raven" } : { details: {} });
      const sheet = spirit ? new SR2SpiritSheet(actor) : new SR2ActorSheet(actor);
      const path = spirit ? "system.summonerId" : "system.details.leaderId";
      const rows = (owner) => {
        const linked = sr2LinkedActors(owner);
        return [...linked.leaderContacts, ...linked.leaderFollowers, ...linked.companions];
      };
      const view = sr2ControllerView(actor);
      expect(view.id).toBe("");
      expect(view.options.map((o) => o.name)).toEqual(["Raven · one", "Raven · two"]);
      expect(await change(sheet, path, "one")).toBe(true);
      expect(rows(first)).toHaveLength(1);
      expect(await change(sheet, path, "two")).toBe(true);
      expect(rows(first)).toHaveLength(0);
      expect(rows(second)).toHaveLength(1);
      second.name = "Renamed";
      expect(sr2ControllerView(actor).options.find((entry) => entry.id === "two").name).toBe(
        "Renamed",
      );
      sr2OpenLinkedActor(event({ leaderId: "two" }));
      expect(second.sheet.render).toHaveBeenCalledWith(true);
      expect(await change(sheet, path, "unseen")).toBe(false);
      expect(await change(sheet, path, "missing")).toBe(false);
      expect(rows(second)).toHaveLength(1);
      second.visible = second.isOwner = false;
      expect(sr2ControllerView(actor).missing).toBe(true);
      expect(await change(sheet, path, "")).toBe(true);
      expect(rows(second)).toHaveLength(0);
      expect(game.actors.get("child")).toBe(actor);
      if (spirit) expect(actor.system.summoner).toBe("Raven");
    },
  );

  it("separates gang members and keeps hidden records out of display rows without freeing slots", () => {
    const leader = record("runner", "character");
    const details = { leaderId: leader.id };
    record("g", "follower", { details: { ...details, archetype: "gangMember" } });
    record("f", "follower", { details });
    const hidden = record("h", "contact", { details: { ...details, contactLevel: 2 } });
    hidden.isOwner = hidden.visible = false;
    const links = sr2LinkedActors(leader);
    expect(links.leaderGangMembers).toHaveLength(1);
    expect(links.followerCount).toBe(1);
    expect(links.leaderContacts).toEqual([]);
    expect(links.contacts).toEqual([{ id: "h", sort: 0, contactLevel: 2 }]);
    sr2OpenLinkedActor(event({ actorId: "h" }));
    expect(hidden.sheet.render).not.toHaveBeenCalled();
  });

  it("handles simultaneous service uses, rejected changes and a stale notes submit", async () => {
    const spirit = record("s", "spirit", { services: 2, health: { value: 6, max: 10 } });
    const sheet = new SR2SpiritSheet(spirit);
    const results = await Promise.all([1, 2, 3].map(() => sheet._onUseService(event())));
    expect(results).toEqual([true, true, false]);
    expect(spirit.system.services).toBe(0);
    spirit.update.mockResolvedValueOnce(undefined);
    expect(await sheet._onAddService(event())).toBe(false);
    expect(ui.notifications.info).toHaveBeenCalledTimes(2);
    await sheet._onAddService(event());
    const stale = { "system.services": 19, "system.health.value": 1 };
    expect(await change(sheet, "system.powers", "Search", stale)).toBe(true);
    await sheet._updateObject({}, stale);
    expect(spirit.system).toMatchObject({ services: 1, powers: "Search", health: { value: 6 } });
    expect(spirit.update).toHaveBeenLastCalledWith({ "system.powers": "Search" });
    expect(await change(sheet, "system.services", -1)).toBe(false);
    expect(await change(sheet, "system.services", 20)).toBe(true);
    expect(await sheet._onAddService(event())).toBe(false);
    expect(spirit.system.services).toBe(20);
  });

  it.each(["spirit", "critter", "ic"])(
    "uses live %s damage and rejects stale token repairs",
    async (type) => {
      const actor = record("entity", type, { health: { value: 8, max: 10 } });
      const Sheet = type === "ic" ? SR2ICSheet : SR2SpiritSheet;
      const sheet = new Sheet(actor);
      const heal = (amount) => sheet._onHealDamage(event({ amount }));
      await Promise.all([heal("1"), heal("1")]);
      expect(actor.system.health.value).toBe(6);
      expect(await heal("all")).toBe(true);
      expect(actor.system.health.value).toBe(0);
      expect(await change(sheet, "system.health.value", 11)).toBe(false);
      expect(await change(sheet, "system.health.value", "5")).toBe(true);
      actor.isToken = true;
      actor.token = { actor: {} };
      expect(await heal("all")).toBe(false);
      expect(actor.system.health.value).toBe(5);
    },
  );

  it("updates the correct open sheets after linking, renaming, transferring, spending and deleting", async () => {
    Hooks.once = Hooks.on;
    registerConnectionHooks();
    delete Hooks.once;
    const a = record("one", "character"),
      b = record("two", "character");
    const spirit = record("child", "spirit", { summonerId: a.id });
    const call = (event, ...args) => Hooks.__get(event).forEach((fn) => fn(...args));
    call("createActor", spirit);
    call("updateActor", spirit, { "system.services": 3 });
    await Promise.resolve();
    expect(a.render).toHaveBeenCalledTimes(1);
    call("updateActor", a, { name: "New" });
    await Promise.resolve();
    expect(spirit.render).toHaveBeenCalledTimes(1);
    spirit.system.summonerId = b.id;
    call("updateActor", spirit, { system: { summonerId: b.id } });
    await Promise.resolve();
    expect(a.render).toHaveBeenCalledTimes(2);
    expect(b.render).toHaveBeenCalledTimes(1);
    call("updateActor", spirit, { "system.powers": "Hidden" });
    await Promise.resolve();
    expect(b.render).toHaveBeenCalledTimes(1);
    call("deleteActor", spirit);
    await Promise.resolve();
    expect(b.render).toHaveBeenCalledTimes(2);
  });
});

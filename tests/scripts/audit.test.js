import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sr2MessageEvent, sr2RollFlags, sr2ActionFlags } from "../../scripts/audit/messages.js";
import { sr2DocumentEvent, sr2RememberValues } from "../../scripts/audit/documents.js";
import { SR2ChangeHistory } from "../../scripts/audit/history.js";

let actor;
let visible;
beforeEach(() => {
  actor = {
    documentName: "Actor",
    uuid: "Actor.runner",
    name: "Raven",
    isOwner: true,
    type: "character",
    system: {
      resources: { nuyen: 500 },
      pools: { hacking: { current: 9, max: 9 } },
      health: { stun: { value: 0 } },
    },
  };
  visible = {
    id: "test",
    uuid: "ChatMessage.test",
    author: { id: "runner" },
    timestamp: 1234,
    visible: true,
    isContentVisible: true,
    speaker: { actor: "runner", alias: "Raven" },
  };
  vi.stubGlobal("game", {
    user: { id: "owner", isGM: false },
    world: { id: "city" },
    users: new Map([
      ["gm", { name: "GM" }],
      ["runner", { name: "Player" }],
    ]),
    actors: { contents: [actor] },
    messages: { contents: [] },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("roll audit", () => {
  it("distinguishes untracked dice, pool and focus contributions without storing item IDs", () => {
    const flags = sr2RollFlags(
      actor,
      "Heal",
      {
        dicePool: 4,
        targetNumber: 8,
        successes: 1,
        ones: 1,
        isCriticalFailure: false,
        diceResults: [
          { source: "base", results: [6, 4] },
          { source: "additional", results: [1] },
          { source: "spell", results: [2] },
          { source: "focus-specific-private", results: [5] },
        ],
      },
      { adjustment: "Magic Pool requested 3, used 1", modifierDetails: ["Wounds: +2"] },
    );
    const row = sr2MessageEvent({ ...visible, flags, content: "do not retain this" });
    expect(row).toMatchObject({
      kind: "Rolls",
      title: "Heal",
      actorUuid: actor.uuid,
      userId: "runner",
    });
    expect(row.summary).toBe("4 dice · TN 8 · 1 success");
    expect(row.details.join(" ")).toContain("Base 1 + Additional 1 + Magic 1 + Specific focus 1");
    expect(row.details.join(" ")).toContain("6+4, 1, 2, 5");
    expect(row.details).toContain("Magic Pool requested 3, used 1");
    expect(row.details).toContain("Wounds: +2");
    expect(JSON.stringify(row)).not.toMatch(/private|retain/);
  });

  it("uses the real roll handler and applies the selected chat mode to the original message", async () => {
    vi.stubGlobal("Actor", class {});
    const create = vi.fn(async () => visible);
    const applyMode = vi.fn((data, mode) => ({ ...data, mode }));
    vi.stubGlobal("ChatMessage", { create, getSpeaker: () => visible.speaker, applyMode });
    vi.stubGlobal("foundry", {
      ...foundry,
      applications: { handlebars: { renderTemplate: async () => "card" } },
    });
    game.settings = { get: () => "blind" };
    const { SR2Actor } = await import("../../scripts/actor/actor.js");
    vi.spyOn(Math, "random").mockReturnValue(0);
    await SR2Actor.prototype.rollDice.call(actor, 2, 4, "Test", {
      sources: ["base", "additional"],
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({
      mode: "blind",
      content: "card",
      flags: {
        shadowrun2e: {
          roll: {
            sources: "Base 1 + Additional 1",
            critical: true,
            ones: 2,
          },
        },
      },
    });
    await SR2Actor.prototype.rollDice.call(actor, 1, 4, "Silent", { suppressChat: true });
    expect(create).toHaveBeenCalledTimes(1);
    create.mockResolvedValueOnce(undefined);
    await expect(SR2Actor.prototype.rollDice.call(actor, 1, 4, "Canceled")).rejects.toThrow(
      "The roll message was not created",
    );
  });

  it("uses the /rtn card once even with a native Foundry Roll", () => {
    const row = sr2MessageEvent({
      ...visible,
      speaker: { scene: "s", token: "t", alias: "Token" },
      flags: { shadowrun2e: { rtn: { formula: "3d6", targetNumber: 4, successes: 2, total: 10 } } },
      rolls: [
        {
          formula: "3d6",
          total: 10,
          dice: [{ results: [{ result: 4 }, { result: 5 }, { result: 1 }] }],
        },
      ],
    });
    expect(row.title).toBe("/rtn 3d6 4");
    expect(row.details).toEqual(["Active dice  4, 5, 1"]);
    expect(row.tokenUuid).toBe("Scene.s.Token.t");
  });

  it("keeps visible native rolls and action cards, ignoring chat text and hidden outcomes", () => {
    expect(sr2MessageEvent({ ...visible, content: "unrelated" })).toBeNull();
    const roll = {
      ...visible,
      rolls: [{ total: 14, formula: "2d6+6" }],
      flags: { core: { initiativeRoll: true } },
    };
    expect(sr2MessageEvent(roll)).toMatchObject({ title: "Initiative", summary: "2d6+6 = 14" });
    expect(sr2MessageEvent({ ...roll, visible: false })).toBeNull();
    expect(sr2MessageEvent({ ...roll, blind: true, isContentVisible: false })).toBeNull();
    expect(sr2MessageEvent({ ...roll, isContentVisible: undefined })).toBeNull();
    const card = { ...visible, flags: sr2ActionFlags(actor, "Spell resolution", "Resisted") };
    expect(sr2MessageEvent(card)).toMatchObject({ kind: "Actions", summary: "Resisted" });
    expect(sr2MessageEvent({ ...card, visible: false })).toBeNull();
  });
});

describe("confirmed document history", () => {
  const update = (doc, changes, options, previous, type = "Actor") =>
    sr2DocumentEvent({ type, verb: "updated", doc, changes, previous, options, userId: "gm" });

  it("shows the creation roll separately from final cash on an owned character", () => {
    actor.system.creation = {
      resourcesFinalized: true,
      startingCashRoll: 8000,
      startingCashFinal: 11000,
    };
    const row = update(
      actor,
      { "system.creation.startingCashRoll": 8000 },
      { sr2CompleteCreation: true },
    );
    expect(row.kind).toBe("Rolls");
    expect(row.summary).toBe("3d6 × ¥1,000 = ¥8000 · Starting cash ¥11000");
    actor.isOwner = false;
    expect(
      update(actor, { "system.creation.startingCashRoll": 8000 }, { sr2CompleteCreation: true }),
    ).toBeNull();
  });

  it("identifies a sponsored purchase without copying private flags or unrelated actor data", () => {
    const doc = {
      type: "gear",
      name: "Radio",
      parent: actor,
      system: { quantity: 2, price: 120 },
      flags: { shadowrun2e: { creationPurchase: { buyer: "private-payer" } } },
    };
    const row = sr2DocumentEvent({ type: "Item", verb: "created", doc, userId: "gm" });
    expect(row.summary).toBe("Leader's creation budget · ¥240 · 2 item(s)");
    expect(JSON.stringify(row)).not.toContain("private-payer");
  });

  it("shows old, submitted and prepared values without capturing text or flags", () => {
    const prior = sr2RememberValues(actor);
    actor.system.pools.hacking.current = 4;
    const row = update(
      actor,
      {
        "system.pools.hacking.current": 5,
        system: { biography: "private note" },
        flags: { something: { value: "another secret" } },
      },
      { sr2PoolSpend: true },
      prior,
    );
    expect(row).toMatchObject({ title: "Dice spent", kind: "Pools", userId: "gm" });
    expect(row.summary).toBe("Hacking Pool 9 → 4 (submitted 5) · biography edited");
    expect(JSON.stringify(row)).not.toMatch(/private note|another secret/);
    expect(update(actor, { flags: { debug: true } })).toBeNull();
  });

  it("uses the precise unlinked actor and excludes hidden, non-owned and compendium records", () => {
    actor.token = { uuid: "Scene.s.Token.t" };
    actor.uuid = actor.token.uuid + ".Actor.runner";
    const doc = {
      type: "spell",
      name: "Heal",
      parent: actor,
      uuid: actor.uuid + ".Item.x",
      system: { force: 3 },
    };
    const event = () => update(doc, { system: { force: 3 } }, {}, {}, "Item");
    expect(event()).toMatchObject({
      actorUuid: actor.uuid,
      tokenUuid: actor.token.uuid,
      documentUuid: doc.uuid,
      summary: "Force 3",
    });
    actor.token.hidden = true;
    expect(event()).toBeNull();
    actor.token.hidden = false;
    actor.isOwner = false;
    expect(event()).toBeNull();
    game.user.isGM = true;
    expect(event()).toBeTruthy();
    doc.pack = "compendium";
    expect(event()).toBeNull();
  });

  it("separates encounter phases, token changes, automatic refresh and damage", () => {
    const combat = {
      visible: true,
      round: 3,
      flags: { shadowrun2e: { sr2: { currentPhase: 14 } } },
    };
    expect(update(combat, { turn: 0 }, {}, {}, "Combat").summary).toBe("Round 3 · Phase 14");
    combat.combatant = { hidden: true };
    expect(update(combat, { turn: 1 }, {}, {}, "Combat")).toBeNull();
    const token = { actor, actorLink: false, uuid: "Scene.s.Token.t", isOwner: true };
    expect(update(token, { actorLink: false }, {}, {}, "Token").title).toBe("Token unlinked");
    expect(
      update(
        actor,
        { system: { pools: { hacking: { current: 9 } } } },
        { sr2AutoRefreshPools: true },
      ).title,
    ).toBe("Action pools refreshed");
    expect(update(actor, { "system.health.stun.value": 0 }).kind).toBe("Damage");
    expect(update(actor, { "system.resources.nuyen": 500 }).kind).toBe("Resources");
  });

  it("observes remote updates once and rechecks current access even on a cached entry", async () => {
    vi.resetModules();
    Hooks.__reset();
    vi.stubGlobal(
      "fromUuidSync",
      vi.fn(() => actor),
    );
    const { registerAuditHooks, sr2ReadAuditLog, sr2WatchAuditLog, sr2AuditIssue } =
      await import("../../scripts/audit/history.js");
    registerAuditHooks();
    registerAuditHooks();
    const notify = vi.fn();
    const stop = sr2WatchAuditLog(notify);
    const emit = (name, ...args) => {
      expect(Hooks.__get(name)).toHaveLength(1);
      expect(Hooks.__get(name)[0](...args)).toBeUndefined();
    };
    emit("ready");
    emit("preUpdateActor", actor);
    expect(sr2ReadAuditLog().rows).toHaveLength(0);
    actor.system.pools.hacking.current = 6;
    emit("updateActor", actor, { "system.pools.hacking.current": 6 }, {}, "gm");
    expect(sr2ReadAuditLog().rows).toMatchObject([{ user: "GM", summary: "Hacking Pool 9 → 6" }]);
    const roll = { ...visible, rolls: [{ formula: "1d6", total: 4 }] };
    game.messages.contents = [roll];
    expect(sr2ReadAuditLog().rows).toHaveLength(2);
    roll.isContentVisible = false;
    sr2AuditIssue(actor, "Unconfirmed change", "Check before retrying");
    expect(sr2ReadAuditLog().rows.map((r) => r.kind)).toEqual(["Issues", "Pools"]);
    actor.isOwner = false;
    emit("updateActor", actor, { ownership: { owner: 0 } }, {}, "gm");
    await Promise.resolve();
    expect(notify).toHaveBeenCalled();
    expect(sr2ReadAuditLog().rows).toEqual([]);
    stop();
    actor.isOwner = true;
    game.world.id = "another";
    expect(sr2ReadAuditLog().rows).toHaveLength(0);
  });

  it("survives blocked browser storage, retaining only the latest 500 changes", async () => {
    const memory = new SR2ChangeHistory("test", {
      open() {
        throw new Error("unavailable");
      },
    });
    for (let time = 0; time < 510; time++) memory.add({ time });
    expect(await memory.ready).toBeNull();
    expect(memory.status).toBe("Session only");
    expect(memory.rows).toHaveLength(500);
    expect(memory.rows[0].time).toBe(10);
  });
});

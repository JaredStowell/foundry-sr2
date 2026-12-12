import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerEncounterHooks } from "../../../scripts/hooks/encounter.js";
import { sr2DelayOptions } from "../../../scripts/rules/encounter.js";
import {
  sr2BreakEncounterDelay,
  sr2DelayEncounterAction,
  SR2Combat,
} from "../../../scripts/combat/sr2-combat.js";

function createActor({
  id,
  reaction = 6,
  initiativeBase = reaction,
  mockInitiativeTotal = 16,
} = {}) {
  const actor = {
    id,
    system: {
      initiative: {
        base: initiativeBase,
        current: 0,
      },
      attributes: {
        reaction: { value: reaction },
      },
    },
    _mockInitiativeTotal: mockInitiativeTotal,
  };
  game.actors.__set(actor);
  return actor;
}

async function createCombatWithActors(actorConfigs) {
  const combat = await SR2Combat.create({ scene: "scene-1", active: true });
  const combatants = [];

  for (const actorConfig of actorConfigs) {
    const actor = createActor(actorConfig);
    const [combatant] = await combat.createEmbeddedDocuments("Combatant", [
      {
        actorId: actor.id,
        tokenId: `${actor.id}-token`,
      },
    ]);
    combatants.push(combatant);
  }

  return { combat, combatants };
}

describe("SR2Combat", () => {
  beforeEach(() => {
    game.actors.__clear();
    game.combats.__clear();
    CONFIG.Combat.documentClass = SR2Combat;
  });

  it("advances a single combatant through multiple phases and rerolls next round", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 23 },
    ]);

    await combat.rollInitiative([combatants[0].id]);

    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(23);

    await combat.nextTurn();
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(13);

    await combat.nextTurn();
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(3);

    await combat.nextTurn();
    expect(combat.round).toBe(2);
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(23);
  });

  it("orders tied combatants by adjusted reaction for resolution and reverse for declarations", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 17 },
      { id: "mage", reaction: 6, initiativeBase: 6, mockInitiativeTotal: 17 },
    ]);

    await combat.rollInitiative(combatants.map((combatant) => combatant.id));

    expect(combat.turns[0].actorId).toBe("sam");
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.resolutionOrderIds")).toEqual([
      combatants[0].id,
      combatants[1].id,
    ]);
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.declarationOrderIds")).toEqual([
      combatants[1].id,
      combatants[0].id,
    ]);
  });

  it("breaks ties by natural reaction when adjusted reactions match", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "wired", reaction: 8, initiativeBase: 7, mockInitiativeTotal: 17 },
      { id: "mundane", reaction: 6, initiativeBase: 7, mockInitiativeTotal: 17 },
    ]);

    await combat.rollInitiative(combatants.map((combatant) => combatant.id));

    expect(combat.turns[0].actorId).toBe("wired");
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.resolutionOrderIds")).toEqual([
      combatants[0].id,
      combatants[1].id,
    ]);
  });

  it("advances to the next actor within the same phase before dropping phases", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 19 },
      { id: "adept", reaction: 7, initiativeBase: 7, mockInitiativeTotal: 17 },
    ]);

    await combat.rollInitiative(combatants.map((combatant) => combatant.id));
    await combat.nextTurn();

    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(17);
    expect(combat.combatant.actorId).toBe("adept");
  });

  it("supports delayed actions and resumes from delayed phase minus ten", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "adept", reaction: 9, initiativeBase: 9, mockInitiativeTotal: 24 },
    ]);

    await combat.rollInitiative([combatants[0].id]);
    await sr2DelayEncounterAction({ combat, combatant: combatants[0], toPhase: 13 });

    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(13);

    await combat.nextTurn();

    const flags = foundry.utils.getProperty(combatants[0], "flags.shadowrun2e.sr2");
    expect(flags.nextActionPhase).toBe(3);
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(3);
  });

  it("prioritizes delayed combatants ahead of normal actions in the chosen phase", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "delayer", reaction: 7, initiativeBase: 7, mockInitiativeTotal: 23 },
      { id: "normal", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 13 },
    ]);

    await combat.rollInitiative(combatants.map((combatant) => combatant.id));
    await sr2DelayEncounterAction({ combat, combatant: combatants[0], toPhase: 13 });

    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(13);
    expect(combat.combatant.actorId).toBe("delayer");
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.resolutionOrderIds")).toEqual([
      combatants[0].id,
      combatants[1].id,
    ]);
  });

  it.each([
    ["a", "zzzzzzzzzzzzzzzz"],
    ["zzzzzzzzzzzzzzzz", "a"],
  ])("keeps natural Reaction ahead of ID order (%s, %s)", async (boostedId, naturalId) => {
    const {
      combat,
      combatants: [boosted, natural],
    } = await createCombatWithActors([
      { id: "boosted", reaction: 6, mockInitiativeTotal: 18 },
      { id: "natural", reaction: 6, mockInitiativeTotal: 18 },
    ]);
    boosted.id = boostedId;
    natural.id = naturalId;
    for (const [member, value] of [
      [boosted, 4],
      [natural, 6],
    ]) {
      Object.assign(member.actor.system.attributes, {
        quickness: { value },
        intelligence: { value },
      });
    }
    await combat.rollInitiative([boosted.id, natural.id]);
    expect(boosted.flags.shadowrun2e.sr2.naturalReaction).toBe(4);
    expect(natural.flags.shadowrun2e.sr2.naturalReaction).toBe(6);
    expect(combat.combatant).toBe(natural);
    expect(combat.turns[0]).toBe(natural);
    expect(combat.flags.shadowrun2e.sr2.declarationOrderIds).toEqual([boosted.id, natural.id]);
  });

  it("excludes incapacitated actors from mass rolls and handles wounds only once", async () => {
    const {
      combat,
      combatants: [down, hurt, deadly],
    } = await createCombatWithActors([
      { id: "down", reaction: 3, mockInitiativeTotal: 20 },
      { id: "hurt", reaction: 4, mockInitiativeTotal: 7 },
      { id: "deadly", reaction: 9, mockInitiativeTotal: 14 },
    ]);
    for (const member of [down, hurt, deadly]) {
      member.actor.type = "character";
      member.actor.system.health = { physical: { value: member === deadly ? 10 : 6 } };
    }
    await combat.rollInitiative([down.id, hurt.id, deadly.id]);
    expect(combat.flags.shadowrun2e.sr2.currentPhase).toBe(7);
    expect(combat.combatant).toBe(hurt);
    expect(hurt.flags.shadowrun2e.sr2.adjustedReaction).toBe(1);
    expect(down.initiative).toBeNull();
    expect(deadly.initiative).toBeNull();
    hurt.actor.system.health.physical.value = 10;
    await combat.nextTurn();
    expect(combat.turn).toBeNull();
    expect(combat.flags.shadowrun2e.sr2.currentPhase).toBeNull();
  });
  it("rejects a future combatant moving earlier, a fractional phase and another combatant with a reused ID", async () => {
    const {
      combat,
      combatants: [current, later],
    } = await createCombatWithActors([
      { id: "current", mockInitiativeTotal: 15 },
      { id: "later", mockInitiativeTotal: 5 },
    ]);
    await combat.rollInitiative([current.id, later.id]);
    for (const [combatant, toPhase] of [
      [later, 12],
      [current, 7.5],
      [{ ...current, actor: current.actor }, 4],
    ]) {
      expect(await sr2DelayEncounterAction({ combat, combatant, toPhase })).toBe(false);
    }
    expect(later.flags.shadowrun2e.sr2.nextActionPhase).toBe(5);
    expect(combat.combatant).toBe(current);
  });
  it("refreshes on delay once, intervenes ahead of a tie and closes declarations after resolution begins", async () => {
    const {
      combat,
      combatants: [held, first, second],
    } = await createCombatWithActors([
      { id: "held", mockInitiativeTotal: 23 },
      { id: "first", mockInitiativeTotal: 14 },
      { id: "second", mockInitiativeTotal: 14 },
    ]);
    held.actor.isOwner = true;
    held.actor.system.pools = { combat: { current: 0, max: 6 } };
    held.actor.update = vi.fn(async (patch) => {
      held.actor.system.pools.combat.current = patch["system.pools.combat.current"];
      return held.actor;
    });
    const user = game.user,
      users = game.users,
      settings = game.settings;
    game.user = { id: "gm", isGM: true };
    game.users = { activeGM: game.user };
    game.settings = { get: () => true };
    try {
      await combat.rollInitiative([held.id, first.id, second.id]);
      await sr2DelayEncounterAction({ combat, combatant: held, hold: true });
      expect(held.actor.update).toHaveBeenCalledTimes(1);
      expect(held.actor.system.pools.combat.current).toBe(6);
      expect(sr2DelayOptions(combat, held).canIntervene).toBe(true);
      await sr2DelayEncounterAction({ combat, combatant: held, intervene: true });
      expect(combat.combatant).toBe(held);
      expect(combat.flags.shadowrun2e.sr2.declarationOrderIds.at(-1)).toBe(held.id);
      expect(held.actor.update).toHaveBeenCalledTimes(1);
      expect(await sr2BreakEncounterDelay(combat, held.actor)).toBe(false);
      await combat.nextTurn();
      expect(held.flags.shadowrun2e.sr2.nextActionPhase).toBe(4);
      expect(combat.flags.shadowrun2e.sr2.declarationPhaseOpen).toBe(false);
      expect(
        await sr2DelayEncounterAction({ combat, combatant: combat.combatant, hold: true }),
      ).toBe(false);
    } finally {
      game.user = user;
      game.users = users;
      game.settings = settings;
    }
  });
  it("carries an unresolved delay into the next round and permits an early intervention", async () => {
    const {
      combat,
      combatants: [held, fast],
    } = await createCombatWithActors([
      { id: "held", mockInitiativeTotal: 19 },
      { id: "fast", mockInitiativeTotal: 7 },
    ]);
    await combat.rollInitiative([held.id, fast.id]);
    await sr2DelayEncounterAction({ combat, combatant: held, hold: true });
    held.actor._mockInitiativeTotal = 5;
    fast.actor._mockInitiativeTotal = 16;
    await combat.nextTurn();
    expect(combat.round).toBe(2);
    expect(combat.flags.shadowrun2e.sr2.currentPhase).toBe(16);
    expect(sr2DelayOptions(combat, held).canIntervene).toBe(true);
    await sr2DelayEncounterAction({ combat, combatant: held, intervene: true });
    expect(combat.combatant).toBe(held);
    await combat.nextTurn();
    expect(held.flags.shadowrun2e.sr2.nextActionPhase).toBe(6);
    expect(held.flags.shadowrun2e.sr2.holdingAction).toBe(false);
  });
  it("uses a single update for a double click and does not rewrite unrelated participants", async () => {
    const {
      combat,
      combatants: [fast, slow],
    } = await createCombatWithActors([
      { id: "fast", mockInitiativeTotal: 23 },
      { id: "slow", mockInitiativeTotal: 16 },
    ]);
    await combat.rollInitiative([fast.id, slow.id]);
    const update = vi.spyOn(combat, "updateEmbeddedDocuments");
    await Promise.all([combat.nextTurn(), combat.nextTurn()]);
    expect(combat.combatant).toBe(slow);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1].map((entry) => entry._id)).toEqual([fast.id]);
  });

  it("sends only owned action requests to the GM, rechecking phase and actor at delivery", async () => {
    const {
      combat,
      combatants: [a, b],
    } = await createCombatWithActors([
      { id: "runner", mockInitiativeTotal: 23 },
      { id: "other", mockInitiativeTotal: 16 },
    ]);
    await combat.rollInitiative([a.id, b.id]);
    const user = { id: "player", isGM: false },
      gm = { id: "gm", isGM: true };
    const users = Object.assign(
      new Map([
        ["player", user],
        ["gm", gm],
      ]),
      { activeGM: gm },
    );
    const on = {};
    vi.stubGlobal("Hooks", { on: (key, fn) => (on[key] = fn) });
    vi.stubGlobal("game", { ...game, users, user, combat });
    vi.stubGlobal("foundry", { ...foundry, utils: { ...foundry.utils, randomID: () => "unique" } });
    try {
      registerEncounterHooks();
      a.parent = combat;
      combat.combatants.get = (id) => combat.combatants.find((e) => e.id === id);
      combat.canUserModify = (who) => who.isGM;
      a.actor.testUserPermission = (who) => who === user;
      a.update = vi.fn(async (patch) => {
        foundry.utils.setProperty(
          a,
          "flags.shadowrun2e.request",
          patch["flags.shadowrun2e.request"],
        );
        return a;
      });
      expect(await sr2DelayEncounterAction({ combat, combatant: a, hold: true })).toBe(true);
      expect(combat.combatant).toBe(a);
      const request = a.flags.shadowrun2e.request;
      expect(request).toMatchObject({ round: 1, phase: 23, action: "hold" });
      const handle = (sender) =>
        on.updateCombatant(a, { flags: { shadowrun2e: { request } } }, {}, sender);
      game.user = gm;
      await handle("stranger");
      expect(a.flags.shadowrun2e.sr2.holdingAction).toBe(false);
      request.phase = 22;
      await handle("player");
      expect(combat.combatant).toBe(a);
      request.phase = 23;
      await handle("player");
      expect(a.flags.shadowrun2e.sr2.holdingAction).toBe(true);
      expect(combat.combatant).toBe(b);
      await handle("player");
      expect(combat.combatant).toBe(b);
      await on.updateActor(a.actor, {}, { sr2ManualSpend: true }, "player");
      expect(a.flags.shadowrun2e.sr2).toMatchObject({
        delayBroken: true,
        holdingAction: false,
        nextActionPhase: 13,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("breaks only the correct actor's held action on a tracked roll and never moves to an earlier phase", async () => {
    const {
      combat,
      combatants: [a, b],
    } = await createCombatWithActors([
      { id: "held", mockInitiativeTotal: 25 },
      { id: "other", mockInitiativeTotal: 9 },
    ]);
    await combat.rollInitiative([a.id, b.id]);
    await sr2DelayEncounterAction({ combat, combatant: a, toPhase: 4 });
    a.actor.uuid = "Scene.city.Token.a.Actor.runner";
    b.actor.uuid = "Scene.city.Token.b.Actor.runner";
    const gm = { id: "gm", isGM: true };
    const on = {};
    vi.stubGlobal("Hooks", { on: (key, fn) => (on[key] = fn) });
    vi.stubGlobal("game", { ...game, combat, user: gm, users: { activeGM: gm } });
    try {
      registerEncounterHooks();
      const roll = (actorUuid, spentPool) =>
        on.createChatMessage(
          { flags: { shadowrun2e: { roll: { actorUuid, spentPool } } } },
          {},
          "gm",
        );
      await roll(a.actor.uuid, false);
      await roll(b.actor.uuid, true);
      expect(a.flags.shadowrun2e.sr2.delayedToPhase).toBe(4);
      await roll(a.actor.uuid, true);
      expect(a.flags.shadowrun2e.sr2).toMatchObject({
        delayBroken: true,
        delayedToPhase: null,
        nextActionPhase: 5,
      });
      expect(combat.flags.shadowrun2e.sr2.currentPhase).toBe(9);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not move the pointer on an unconfirmed combatant save", async () => {
    const {
      combat,
      combatants: [a],
    } = await createCombatWithActors([{ id: "held", mockInitiativeTotal: 22 }]);
    await combat.rollInitiative([a.id]);
    vi.spyOn(combat, "updateEmbeddedDocuments").mockResolvedValueOnce([]);
    await expect(combat.nextTurn()).rejects.toThrow("not fully saved");
    expect(combat.flags.shadowrun2e.sr2.currentPhase).toBe(22);
    await combat.nextTurn();
    expect(combat.flags.shadowrun2e.sr2.currentPhase).toBe(12);
  });

  it("ignores invalid delay requests that are not below the current phase", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 20 },
    ]);

    await combat.rollInitiative([combatants[0].id]);
    await sr2DelayEncounterAction({ combat, combatant: combatants[0], toPhase: 20 });
    await sr2DelayEncounterAction({ combat, combatant: combatants[0], toPhase: 0 });

    const flags = foundry.utils.getProperty(combatants[0], "flags.shadowrun2e.sr2");
    expect(flags.delayedToPhase).toBeNull();
    expect(flags.nextActionPhase).toBe(20);
  });

  it("keeps running when a combatant is removed mid-round", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 21 },
      { id: "guard", reaction: 5, initiativeBase: 5, mockInitiativeTotal: 11 },
    ]);

    await combat.rollInitiative(combatants.map((combatant) => combatant.id));
    await combat.nextTurn();
    await combat.deleteEmbeddedDocuments("Combatant", [combatants[1].id]);
    await combat.nextTurn();

    expect(combat.combatants).toHaveLength(1);
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(1);
  });

  it("leaves late-joining combatants inactive until explicitly rolled", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 18 },
    ]);

    await combat.rollInitiative([combatants[0].id]);
    const lateActor = createActor({
      id: "late",
      reaction: 6,
      initiativeBase: 6,
      mockInitiativeTotal: 12,
    });
    const [lateCombatant] = await combat.createEmbeddedDocuments("Combatant", [
      {
        actorId: lateActor.id,
        tokenId: "late-token",
      },
    ]);

    expect(foundry.utils.getProperty(lateCombatant, "flags.shadowrun2e.sr2")).toBeUndefined();

    await combat.rollInitiative([lateCombatant.id]);

    expect(foundry.utils.getProperty(lateCombatant, "flags.shadowrun2e.sr2.rolledInitiative")).toBe(
      12,
    );
  });

  it("ignores actorless combatants when rerolling a new combat turn", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 11 },
    ]);
    const [actorless] = await combat.createEmbeddedDocuments("Combatant", [
      {
        tokenId: "actorless-token",
      },
    ]);

    await combat.rollInitiative([combatants[0].id]);
    await combat.nextTurn();
    await combat.nextTurn();

    expect(combat.round).toBe(2);
    expect(
      foundry.utils.getProperty(actorless, "flags.shadowrun2e.sr2.nextActionPhase"),
    ).toBeNull();
    expect(foundry.utils.getProperty(actorless, "flags.shadowrun2e.sr2.rolledInitiative")).toBe(0);
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(11);
  });

  it("clears encounter phase state when advancing an empty combat", async () => {
    const combat = await SR2Combat.create({ scene: "scene-1", active: true });

    await combat.nextTurn();

    expect(combat.turn).toBeNull();
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2")).toEqual({
      currentPhase: null,
      roundNumber: 1,
      declarationPhaseOpen: false,
      resolutionPhaseOpen: false,
      declarationOrderIds: [],
      resolutionOrderIds: [],
    });
  });

  it("rerolls all eligible combatants when nextRound is requested", async () => {
    const { combat, combatants } = await createCombatWithActors([
      { id: "sam", reaction: 8, initiativeBase: 8, mockInitiativeTotal: 21 },
      { id: "mage", reaction: 6, initiativeBase: 6, mockInitiativeTotal: 14 },
    ]);

    await combat.rollInitiative(combatants.map((combatant) => combatant.id));
    combatants[0].actor._mockInitiativeTotal = 12;
    combatants[1].actor._mockInitiativeTotal = 9;

    await combat.nextRound();

    expect(combat.round).toBe(2);
    expect(foundry.utils.getProperty(combatants[0], "flags.shadowrun2e.sr2.rolledInitiative")).toBe(
      12,
    );
    expect(foundry.utils.getProperty(combatants[1], "flags.shadowrun2e.sr2.rolledInitiative")).toBe(
      9,
    );
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(12);
  });
});

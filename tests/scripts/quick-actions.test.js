import { beforeEach, describe, expect, it, vi } from "vitest";

import { SR2Combat } from "../../scripts/combat/sr2-combat.js";

async function loadQuickActionsModule() {
  return import("../../scripts/quick-actions.js");
}

describe("SR2QuickActionsPopup initiative", () => {
  beforeEach(() => {
    game.actors.__clear();
    game.combats.__clear();
    CONFIG.Combat.documentClass = SR2Combat;
    globalThis.canvas = {
      scene: { id: "scene-1" },
    };
  });

  it("routes quick-actions initiative through the active Encounter", async () => {
    const { SR2QuickActionsPopup } = await loadQuickActionsModule();

    const actor = {
      id: "actor-quick",
      name: "Street Sam",
      system: {
        initiative: { base: 7, current: 0 },
        attributes: {
          reaction: { value: 7 },
        },
      },
      _mockInitiativeTotal: 19,
    };
    const token = {
      id: "token-quick",
      actor,
      scene: { id: "scene-1" },
    };
    actor.getActiveTokens = () => [token];
    game.actors.__set(actor);

    const app = new SR2QuickActionsPopup({ token });
    await app._rollInitiative();

    const [combat] = game.combats.contents;
    expect(combat).toBeTruthy();
    expect(foundry.utils.getProperty(combat, "flags.shadowrun2e.sr2.currentPhase")).toBe(19);
    expect(combat.combatants[0].tokenId).toBe("token-quick");
  });

  it("refreshes only the selected token and resolves its current actor after a relink", async () => {
    Hooks.__reset();
    const { SR2QuickActionsPopup, initializeQuickActions } = await loadQuickActionsModule();
    const makeActor = (uuid) => ({
      uuid,
      id: "one",
      type: "character",
      name: "Runner",
      system: { health: { stun: { value: 0, max: 10 } } },
      items: Object.assign([{ type: "spell", id: "heal" }], {
        get() {
          return this[0];
        },
      }),
      sheet: { _onSpellCast: vi.fn() },
    });
    const placed = makeActor("Scene.city.Token.one.Actor.one");
    const world = makeActor("Actor.one");
    const token = { id: "one", actor: placed, document: { uuid: "Scene.city.Token.one" } };
    canvas.tokens = { controlled: [token] };
    const renders = [];
    let app;
    const render = vi
      .spyOn(SR2QuickActionsPopup.prototype, "render")
      .mockImplementation(function () {
        this.rendered = true;
        app = this;
        renders.push(this.getData().health.stun.value);
      });
    const settings = game.settings;
    game.settings = { get: () => true };
    try {
      initializeQuickActions();
      Hooks.__get("controlToken")[0]();
      await vi.waitFor(() => expect(renders).toEqual([0]));
      placed.system.health.stun.value = 5;
      Hooks.__get("updateActor")[0](world);
      Hooks.__get("updateToken")[0](token.document, { x: 300 });
      await Promise.resolve();
      expect(renders).toEqual([0]);
      Hooks.__get("updateActor")[0](placed);
      Hooks.__get("updateItem")[0]({ parent: placed });
      await Promise.resolve();
      expect(renders).toEqual([0, 5]);
      token.actor = world;
      Hooks.__get("updateToken")[0](token.document, { actorLink: true });
      await Promise.resolve();
      expect(renders).toEqual([0, 5, 0]);
      await app._onSpellCast({
        preventDefault() {},
        currentTarget: { dataset: { itemId: "heal" } },
      });
      expect(world.sheet._onSpellCast).toHaveBeenCalledOnce();
      expect(placed.sheet._onSpellCast).not.toHaveBeenCalled();
      Hooks.__get("deleteToken")[0](token.document);
      expect(app.rendered).toBe(false);
    } finally {
      render.mockRestore();
      game.settings = settings;
      Hooks.__reset();
    }
  });
});

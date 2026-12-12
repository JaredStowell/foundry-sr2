import {
  sr2AdvanceEncounterPhase as sr2AdvanceEncounterPhaseState,
  sr2DelayEncounterAction as sr2DelayEncounterCombatAction,
} from "../combat/sr2-combat.js";
import { sr2DelayOptions } from "../rules/encounter.js";
import { sr2CanTakeInitiative, sr2GetInitiativeTerms } from "../rules/initiative.js";
import { sr2IsCurrentActor, sr2SameDocument } from "../actor/document-writes.js";
export { sr2GetInitiativeTerms } from "../rules/initiative.js";

function sr2GetCombatsArray() {
  const combats = game?.combats;
  if (!combats) return [];
  if (Array.isArray(combats)) return combats;
  if (typeof combats.contents !== "undefined") return Array.from(combats.contents || []);
  if (typeof combats.values === "function") return Array.from(combats.values());
  return Array.from(combats);
}

function sr2GetSceneIdFromToken(token) {
  return (
    token?.scene?.id ??
    token?.document?.parent?.id ??
    token?.parent?.id ??
    globalThis.canvas?.scene?.id ??
    null
  );
}

function sr2GetActorEncounterToken(actor, token = null) {
  if (actor?.isToken && !sr2IsCurrentActor(actor)) return { reason: "changed-token" };
  const currentSceneId = globalThis.canvas?.scene?.id;
  const matches = (candidate) =>
    (!actor || sr2SameDocument(candidate?.actor, actor)) &&
    (!currentSceneId || sr2GetSceneIdFromToken(candidate) === currentSceneId);
  // An explicit or unlinked origin must never fall back to another copy.
  const origin = token ?? (actor?.isToken ? actor.token : null);
  if (origin || actor?.isToken) {
    return matches(origin) ? { token: origin } : { reason: "changed-token" };
  }
  if (!actor || !currentSceneId) return { reason: "missing-token" };
  const controlled = (canvas.tokens?.controlled ?? []).filter(matches);
  if (controlled.length === 1) return { token: controlled[0] };

  const candidates = (actor.getActiveTokens?.(true) ?? []).filter(matches);
  if (candidates.length === 1) return { token: candidates[0] };
  if (!candidates.length) return { reason: "missing-token" };
  const combat = sr2GetSceneCombat(currentSceneId);
  const participating = candidates.filter((candidate) => sr2FindTokenCombatant(combat, candidate));
  return participating.length === 1 ? { token: participating[0] } : { reason: "ambiguous-token" };
}

function sr2GetSceneCombat(sceneId) {
  if (!sceneId) return null;
  return (
    sr2GetCombatsArray().find(
      (combat) =>
        (combat?.scene?.id ?? combat?.scene) === sceneId &&
        (combat?.active ?? combat?.isActive ?? true),
    ) ?? null
  );
}

async function sr2CreateSceneCombat(sceneId) {
  const CombatDocument = CONFIG?.Combat?.documentClass ?? globalThis.Combat;
  if (!CombatDocument?.create) {
    throw new Error("Combat document class is unavailable");
  }
  return CombatDocument.create({ scene: sceneId, active: true });
}

function sr2FindTokenCombatant(combat, token) {
  const combatants = combat?.combatants;
  if (!combatants) return null;
  const allCombatants =
    typeof combatants.contents !== "undefined"
      ? Array.from(combatants.contents || [])
      : Array.isArray(combatants)
        ? combatants
        : typeof combatants.values === "function"
          ? Array.from(combatants.values())
          : Array.from(combatants);
  return (
    allCombatants.find(
      (combatant) => combatant?.tokenId === token?.id || combatant?.token?.id === token?.id,
    ) ?? null
  );
}

// SR2: Initiative in play is tracked on a token in the active scene, not as an actor-only roll detached from the encounter.
export async function ensureEncounterCombatant({
  actor,
  token = null,
  createCombat = true,
  createCombatant = true,
  notify = true,
} = {}) {
  const { token: resolvedToken, reason } = sr2GetActorEncounterToken(actor, token);
  if (!resolvedToken) {
    if (notify)
      ui.notifications.warn(
        reason === "missing-token"
          ? "Initiative requires an active token in the current scene."
          : "Select the intended token in this scene before rolling initiative.",
      );
    return { ok: false, reason };
  }

  const sceneId = sr2GetSceneIdFromToken(resolvedToken);
  if (!sceneId) {
    if (notify) ui.notifications.warn("Could not determine the current scene for initiative.");
    return { ok: false, reason: "missing-scene" };
  }

  let combat = sr2GetSceneCombat(sceneId);
  if (!combat && createCombat) {
    combat = await sr2CreateSceneCombat(sceneId);
  }
  if (!combat) {
    if (notify) ui.notifications.warn("No active Encounter was found for this scene.");
    return { ok: false, reason: "missing-combat" };
  }

  let combatant = sr2FindTokenCombatant(combat, resolvedToken);
  if (!combatant && createCombatant) {
    const created = await combat.createEmbeddedDocuments("Combatant", [
      {
        tokenId: resolvedToken.id,
        actorId: actor?.id ?? resolvedToken.actor?.id ?? null,
      },
    ]);
    combatant = Array.isArray(created) ? (created[0] ?? null) : (created ?? null);
  }

  if (!combatant) {
    if (notify) {
      const message = createCombatant
        ? "Failed to create an Encounter combatant for initiative."
        : "Actor is not in the active Encounter.";
      ui.notifications[createCombatant ? "error" : "warn"](message);
    }
    return { ok: false, reason: "missing-combatant" };
  }

  return {
    ok: true,
    combat,
    combatant,
    token: resolvedToken,
  };
}

// SR2: Rolling initiative joins the actor to the scene Encounter and delegates the actual roll to Foundry Combat.
export async function rollEncounterInitiative({ actor, token = null } = {}) {
  if (!sr2CanTakeInitiative(actor)) return unavailable();
  const ensured = await ensureEncounterCombatant({ actor, token, createCombat: true });
  if (!ensured.ok) return ensured;

  await ensured.combat.rollInitiative([ensured.combatant.id]);
  return ensured;
}

function unavailable() {
  ui.notifications.warn("This character cannot act with these injuries or adjusted Reaction.");
  return { ok: false, reason: "unable-to-act" };
}

// Read the current scene and exact token on each click. Two linked copies
// can have different eligible phases even though they share an actor.
export function sr2TokenDelay(token) {
  if (!token?.actor || !sr2CanTakeInitiative(token.actor)) return {};
  const combat = sr2GetSceneCombat(sr2GetSceneIdFromToken(token));
  if (!combat?.started) return {};
  const combatant = sr2FindTokenCombatant(combat, token);
  if (!sr2SameDocument(combatant?.actor, token.actor)) return {};
  return { combat, combatant, ...sr2DelayOptions(combat, combatant) };
}

export async function delayEncounterAction({ combat, combatant, toPhase, hold, intervene } = {}) {
  if (!combat || !combatant) return { ok: false, reason: "missing-combatant" };
  const ok = await sr2DelayEncounterCombatAction({ combat, combatant, toPhase, hold, intervene });
  return ok ? { ok: true, combat, combatant } : { ok: false, reason: "ineligible-delay" };
}

// SR2: Advancing initiative is phase-based and belongs to the active Encounter, not to the actor sheet.
export async function advanceEncounterPhase({ combat } = {}) {
  if (!combat) return { ok: false, reason: "missing-combat" };
  await sr2AdvanceEncounterPhaseState({ combat });
  return { ok: true, combat };
}

export async function sr2RollInitiativeToChat(actor, dependencies = {}) {
  if (!sr2CanTakeInitiative(actor)) return unavailable();
  const RollCtor = dependencies.Roll ?? foundry.dice?.Roll ?? globalThis.Roll;
  const ChatMessageCtor = dependencies.ChatMessage ?? globalThis.ChatMessage;
  const terms = sr2GetInitiativeTerms(actor);

  const roll = await new RollCtor(terms.formula).evaluate();
  const speaker = ChatMessageCtor?.getSpeaker?.({ actor });
  const flavor = `${actor?.name || "Actor"} rolls Initiative (${terms.compactFormula})`;

  if (typeof dependencies.toMessage === "function") {
    await dependencies.toMessage(roll, { speaker, flavor });
  } else {
    await roll.toMessage({ speaker, flavor });
  }

  return { roll, terms, flavor, speaker };
}

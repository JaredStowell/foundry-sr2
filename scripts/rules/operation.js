import { sr2ComputeAdjustedReaction, sr2ComputeInitiativeDice } from "./combat-turn.js";
import { sr2GetInjuryModifiers } from "./combat-resolution.js";

export const SR2_MODES = {
  physical: "Physical",
  rigged: "Rigged",
  matrix: "Matrix",
  cybernetic: "Pure cybernetic",
  keyboard: "Keyboard",
  terminal: "Terminal",
};

const matrixModes = new Set(["matrix", "cybernetic", "keyboard"]);
const finite = (value) => value != null && value !== "" && Number.isFinite(Number(value));

export function sr2NaturalReaction(actor) {
  const attrs = actor?.system?.attributes;
  const quickness = attrs?.quickness?.value;
  const intelligence = attrs?.intelligence?.value;
  if (finite(quickness) && finite(intelligence)) {
    return Math.max(0, Math.floor((Number(quickness) + Number(intelligence)) / 2));
  }
  return Math.max(0, Number(attrs?.reaction?.value ?? actor?.system?.initiative?.base) || 0);
}

export function sr2DeckVisible(deck) {
  if (deck?.type !== "cyberdeck") return false;
  const user = globalThis.game?.user;
  return Boolean(
    user?.isGM || deck.isOwner || (user && deck.testUserPermission?.(user, "OBSERVER")),
  );
}

// Read the selected deck on demand. Never copy Response Increase into the
// operator or count unrelated reflex boosts in Matrix or rigged initiative.
export function sr2OperationProfile(actor) {
  const system = actor?.system ?? {};
  const selection = system.operation ?? {};
  const deck = selection.deckId ? globalThis.game?.actors?.get?.(selection.deckId) : null;
  const linked = sr2DeckVisible(deck);
  const responseIncrease = linked
    ? Math.max(0, Math.trunc(Number(deck.system?.responseIncrease) || 0))
    : 0;
  const mods = actor?._sr2AugmentationModifiers;
  const rig = Number(mods?.rigLevel) || 0;
  const requested = Object.hasOwn(SR2_MODES, selection.mode) ? selection.mode : "physical";
  const missingDeck = matrixModes.has(requested) && !linked;
  const missingRig = requested === "rigged" && !rig;
  const mode = missingDeck || missingRig ? "physical" : requested;
  const natural = sr2NaturalReaction(actor);
  const terminal = mode === "terminal";
  const inputMode = terminal ? "keyboard" : mode;
  const matrix = {
    mode: "matrix",
    naturalReaction: natural,
    inputMode,
    responseIncrease: terminal ? 0 : responseIncrease,
  };
  const rigging = {
    mode: "rigging",
    naturalReaction: natural,
    vehicleControlRigReactionBonus: rig * 2,
    initiativeDiceBonus: rig,
  };
  const matrixReaction = sr2ComputeAdjustedReaction(matrix);
  const riggedReaction = sr2ComputeAdjustedReaction(rigging);
  const physical = Number(system.attributes?.reaction?.value);
  const specialized =
    matrixModes.has(mode) || terminal ? matrix : mode === "rigged" ? rigging : null;
  const fallback = Number(system.initiative?.base ?? physical);
  const base = specialized
    ? sr2ComputeAdjustedReaction(specialized)
    : mods || !Number.isFinite(fallback)
      ? physical
      : fallback;
  const dice = specialized
    ? sr2ComputeInitiativeDice(specialized)
    : mods
      ? 1 + (Number(mods.INI) || 0)
      : Number(system.initiative?.dice);
  const injury = sr2GetInjuryModifiers({
    physicalBoxes: system.health?.physical?.value,
    stunBoxes: system.health?.stun?.value,
  });
  return {
    mode,
    requested,
    natural,
    linked,
    responseIncrease,
    dice,
    base: Math.max(0, (Number(base) || 0) + injury.initiative),
    incapacitated: injury.level === "D" || (finite(base) && base + injury.initiative <= 0),
    injury: injury.initiative,
    control: rig ? riggedReaction : Math.max(0, physical || 0),
    riggedDice: rig ? sr2ComputeInitiativeDice(rigging) : 0,
    hackingReaction: terminal ? 0 : matrixReaction,
    warning: missingRig
      ? "Install a vehicle control rig. Using physical initiative."
      : missingDeck
        ? "Choose an accessible deck. Using physical initiative."
        : selection.deckId && !linked
          ? "Linked deck unavailable. Check its permissions."
          : "",
  };
}

export function sr2OperationView(actor) {
  const profile = sr2OperationProfile(actor);
  const selected = actor.system.operation?.deckId;
  const actors = globalThis.game?.actors;
  const decks = Array.from(actors?.contents ?? actors?.values?.() ?? [])
    .filter(sr2DeckVisible)
    .map((deck) => ({ id: deck.id, name: deck.name, selected: deck.id === selected }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const modes = Object.entries(SR2_MODES).map(([key, label]) => ({
    key,
    label,
    selected: profile.requested === key,
  }));
  return { ...profile, modes, decks, unavailable: Boolean(selected && !profile.linked) };
}

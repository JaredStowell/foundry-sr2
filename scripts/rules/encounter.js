import { sr2GetCombatPhases, sr2SortDeclarations, sr2SortResolutions } from "./combat-turn.js";

export function sr2Phase(value) {
  const phase = Number(value);
  return Number.isSafeInteger(phase) && phase > 0 ? phase : null;
}

export function sr2ParticipantState(combatant) {
  const raw = combatant?.flags?.shadowrun2e?.sr2 ?? {};
  const rolledInitiative = sr2Phase(raw.rolledInitiative) ?? 0;
  const actionPhases =
    Array.isArray(raw.actionPhases) && raw.actionPhases.length
      ? raw.actionPhases.map(sr2Phase).filter(Boolean)
      : sr2GetCombatPhases(rolledInitiative);
  return {
    rolledInitiative,
    actionPhases,
    adjustedReaction: Math.max(0, Number(raw.adjustedReaction) || 0),
    naturalReaction: Math.max(0, Number(raw.naturalReaction) || 0),
    nextActionPhase: Object.hasOwn(raw, "nextActionPhase")
      ? sr2Phase(raw.nextActionPhase)
      : (actionPhases[0] ?? null),
    nextPhaseIndex: Math.max(0, Number(raw.nextPhaseIndex) || 0),
    hasActedThisPhase: Boolean(raw.hasActedThisPhase),
    delayedToPhase: sr2Phase(raw.delayedToPhase),
    delayedFromPhase: sr2Phase(raw.delayedFromPhase),
    delayedFromRound: sr2Phase(raw.delayedFromRound),
    holdingAction: Boolean(raw.holdingAction),
    delayBroken: Boolean(raw.delayBroken),
  };
}

export const sr2EndDelay = Object.freeze({
  delayedFromPhase: null,
  delayedFromRound: null,
  delayedToPhase: null,
  holdingAction: false,
});

// A delayed action is declared after normal declarations and resolves first.
// No combatant ID or fractional display value can outweigh a Reaction point.
export function sr2EncounterOrder(entries) {
  const currentPhase =
    entries.reduce((highest, entry) => Math.max(highest, entry.nextActionPhase ?? 0), 0) || null;
  const current = entries.filter((entry) => currentPhase && entry.nextActionPhase === currentPhase);
  const delayed = current.filter((entry) => entry.delayedToPhase === currentPhase);
  const normal = current.filter((entry) => entry.delayedToPhase !== currentPhase);
  return {
    currentPhase,
    declarationOrderIds: [...sr2SortDeclarations(normal), ...sr2SortDeclarations(delayed)].map(
      (entry) => entry.id,
    ),
    resolutionOrderIds: [...sr2SortResolutions(delayed), ...sr2SortResolutions(normal)].map(
      (entry) => entry.id,
    ),
  };
}

export function sr2DelayOptions(combat, combatant) {
  const encounter = combat?.flags?.shadowrun2e?.sr2;
  const phase = sr2Phase(encounter?.currentPhase);
  if (
    !phase ||
    !combatant ||
    !combat.started ||
    combatant.defeated ||
    encounter.roundNumber !== combat.round ||
    encounter.declarationPhaseOpen === false
  )
    return {};
  const state = sr2ParticipantState(combatant);
  const active = encounter.resolutionOrderIds?.[0] === combatant.id;
  if (state.holdingAction || state.delayedToPhase != null) {
    const later = state.delayedFromRound < combat.round || phase < state.delayedFromPhase;
    return { phase, canIntervene: Boolean(!active && later && state.delayedToPhase !== phase) };
  }
  return { phase, canDelay: Boolean(active && state.nextActionPhase === phase) };
}

// Spending a pool before intervening loses the held action. Only a still
// upcoming natural phase can be recovered. Never rewind the encounter.
export function sr2BreakDelay(state, encounter) {
  if (!state.holdingAction && !state.delayedToPhase) return null;
  const current = encounter.currentPhase;
  const next = state.actionPhases.find(
    (phase) =>
      (state.delayedFromRound < encounter.roundNumber || phase < state.delayedFromPhase) &&
      (phase < current || (phase === current && encounter.declarationPhaseOpen)),
  );
  return { ...sr2EndDelay, delayBroken: true, nextActionPhase: next ?? null };
}

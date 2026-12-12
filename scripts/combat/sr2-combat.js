import {
  sr2CompareInitiativeTieBreak,
  sr2GetCombatPhases,
  sr2GetNextActionPhase,
  sr2InitiativeTotal,
} from "../rules/combat-turn.js";
import {
  sr2BreakDelay,
  sr2DelayOptions,
  sr2EncounterOrder,
  sr2EndDelay,
  sr2ParticipantState,
  sr2Phase,
} from "../rules/encounter.js";
import { sr2CanTakeInitiative, sr2GetInitiativeTerms } from "../rules/initiative.js";
import { sr2NaturalReaction } from "../rules/operation.js";
import { sr2RefreshCombatantOnce } from "../hooks/pool-auto-refresh.js";

const statePath = "flags.shadowrun2e.sr2";
const orderOf = (combat) => combat.flags?.shadowrun2e?.sr2 ?? {};
const participants = (combat) =>
  Array.from(
    combat.combatants?.contents ?? combat.combatants?.values?.() ?? combat.combatants ?? [],
  );
const roundNumber = (combat) => sr2Phase(combat.round) ?? 1;
const canAct = (entry) =>
  Boolean(entry?.actor && entry.tokenId && !entry.defeated && sr2CanTakeInitiative(entry.actor));

// Do not advance two phases if a second click arrives during the first update.
const pending = new WeakMap();
function transition(combat, work) {
  const prior = pending.get(combat);
  if (prior) return prior;
  const next = Promise.resolve()
    .then(work)
    .finally(() => pending.delete(combat));
  pending.set(combat, next);
  return next;
}

function phaseIndex(phases, phase) {
  if (phase == null) return phases.length;
  const index = phases.findIndex((value) => value <= phase);
  return index < 0 ? phases.length : index;
}

// Foundry sorts by initiative. Encode rank only within a tied phase, after
// applying SR2's delayed, adjusted Reaction and natural Reaction ordering.
function phaseDisplay(entries) {
  const phases = new Map();
  const display = new Map();
  for (const entry of entries) {
    const phase = entry.nextActionPhase;
    if (phase == null) continue;
    if (!phases.has(phase)) phases.set(phase, []);
    phases.get(phase).push(entry);
  }
  for (const [phase, tied] of phases) {
    tied.sort(
      (a, b) =>
        Number(Boolean(b.delayedToPhase)) - Number(Boolean(a.delayedToPhase)) ||
        sr2CompareInitiativeTieBreak(a, b),
    );
    tied.forEach((entry, index) =>
      display.set(entry.id, phase + (tied.length - 1 - index) / (10 * tied.length)),
    );
  }
  return display;
}

function changed(before, next) {
  return Object.entries(next).some(([key, value]) =>
    Array.isArray(value)
      ? before?.[key]?.length !== value.length ||
        value.some((item, index) => item !== before[key][index])
      : before?.[key] !== value,
  );
}

// A transition has one projected order and at most one embedded update batch.
// Never overwrite a participant's independent flags or rewrite every turn on a
// normal advance. The Combat's index must be calculated after Foundry sorts.
async function applyOrder(combat, patches = new Map(), { actedPhase = null } = {}) {
  const all = participants(combat);
  const entries = all.map((combatant) => {
    const state = { ...sr2ParticipantState(combatant), ...patches.get(combatant.id) };
    if (!canAct(combatant)) Object.assign(state, sr2EndDelay, { nextActionPhase: null });
    state.nextPhaseIndex = phaseIndex(state.actionPhases, state.nextActionPhase);
    return { id: combatant.id, ...state };
  });
  const order = sr2EncounterOrder(entries);
  const current = orderOf(combat);
  const round = roundNumber(combat);
  const samePhase = order.currentPhase === current.currentPhase && round === current.roundNumber;
  const open = order.currentPhase != null;
  const declarationPhaseOpen =
    open &&
    actedPhase !== order.currentPhase &&
    (!samePhase || current.declarationPhaseOpen !== false);
  const display = phaseDisplay(entries);
  const updates = [];
  entries.forEach(({ id, ...state }, index) => {
    const combatant = all[index];
    const initiative = display.get(id) ?? null;
    const update = { _id: id };
    if (initiative !== combatant.initiative) update.initiative = initiative;
    if (changed(combatant.flags?.shadowrun2e?.sr2, state))
      update.flags = { shadowrun2e: { sr2: state } };
    if (update.flags || Object.hasOwn(update, "initiative")) updates.push(update);
  });
  if (updates.length) {
    const saved = await combat.updateEmbeddedDocuments("Combatant", updates, { sr2Ordering: true });
    if (saved?.length !== updates.length) throw new Error("Encounter order was not fully saved.");
  }
  const activeId = order.resolutionOrderIds[0];
  const turn = activeId ? combat.turns?.findIndex((entry) => entry.id === activeId) : -1;
  const next = { ...order, roundNumber: round, declarationPhaseOpen, resolutionPhaseOpen: open };
  const saved = await combat.update({
    ...(!combat.started && open ? { round } : {}),
    turn: turn >= 0 ? turn : null,
    [statePath]: next,
  });
  if (!saved && changed(orderOf(combat), next))
    throw new Error("The encounter phase was not saved.");
  return combat;
}

function requestedCombatants(combat, ids) {
  const requested = ids == null ? null : new Set(Array.isArray(ids) ? ids : [ids]);
  return participants(combat).filter(
    (entry) => entry.tokenId && entry.actor && (!requested || requested.has(entry.id)),
  );
}

export async function sr2InitializeEncounterCombatants(combat, ids = null) {
  const patches = new Map();
  for (const entry of requestedCombatants(combat, ids)) {
    const prior = sr2ParticipantState(entry);
    const actor = entry.actor;
    const rolledInitiative = canAct(entry) ? sr2InitiativeTotal(entry.initiative) : 0;
    const actionPhases = sr2GetCombatPhases(rolledInitiative);
    const carried = Boolean(
      rolledInitiative &&
      prior.delayedFromRound &&
      prior.delayedFromRound < roundNumber(combat) &&
      (prior.holdingAction || prior.delayedToPhase),
    );
    patches.set(entry.id, {
      ...sr2EndDelay,
      rolledInitiative,
      actionPhases,
      adjustedReaction: sr2GetInitiativeTerms(actor).base,
      naturalReaction: sr2NaturalReaction(actor),
      nextActionPhase: actionPhases[0] ?? null,
      hasActedThisPhase: false,
      delayBroken: false,
      ...(carried
        ? {
            holdingAction: true,
            delayedFromRound: prior.delayedFromRound,
            delayedFromPhase: prior.delayedFromPhase,
          }
        : {}),
    });
  }
  return applyOrder(combat, patches);
}

function needsGM(combat) {
  return !game.user?.isGM && combat.canUserModify?.(game.user, "update") === false;
}

async function requestAction(combat, entry, action, toPhase = null) {
  if (!game.users?.activeGM) {
    ui.notifications.warn("A connected GM is needed to update the encounter.");
    return false;
  }
  const request = {
    key: foundry.utils.randomID(),
    action,
    round: combat.round,
    phase: orderOf(combat).currentPhase ?? null,
    toPhase,
  };
  const saved = await entry.update({ "flags.shadowrun2e.request": request });
  return Boolean(saved && entry.flags?.shadowrun2e?.request?.key === request.key);
}

export async function sr2DelayEncounterAction({
  combat,
  combatant,
  toPhase,
  hold = false,
  intervene = false,
}) {
  if (
    !combat ||
    !combatant ||
    !canAct(combatant) ||
    !participants(combat).includes(combatant) ||
    pending.has(combat)
  )
    return false;
  const round = combat.round;
  const options = sr2DelayOptions(combat, combatant);
  const phase = intervene ? options.phase : sr2Phase(toPhase);
  if (
    intervene
      ? !options.canIntervene
      : !options.canDelay || (!hold && (!phase || phase >= options.phase))
  )
    return false;
  if (needsGM(combat)) {
    return requestAction(
      combat,
      combatant,
      intervene ? "intervene" : hold ? "hold" : "delay",
      phase,
    );
  }
  return transition(combat, async () => {
    if (!intervene) await sr2RefreshCombatantOnce(combat, combatant, options.phase, game.user?.id);
    const live = sr2DelayOptions(combat, combatant);
    if (
      combat.round !== round ||
      live.phase !== options.phase ||
      !(intervene ? live.canIntervene : live.canDelay)
    )
      return false;
    const patch = {
      ...(intervene ? {} : { delayedFromPhase: options.phase, delayedFromRound: combat.round }),
      holdingAction: hold,
      delayedToPhase: hold ? null : phase,
      nextActionPhase: hold ? null : phase,
      hasActedThisPhase: false,
      delayBroken: false,
    };
    return applyOrder(combat, new Map([[combatant.id, patch]]));
  });
}

export async function sr2BreakEncounterDelay(combat, actor) {
  if (!combat?.started || !actor) return false;
  const prior = pending.get(combat);
  if (prior) {
    await prior;
    return sr2BreakEncounterDelay(combat, actor);
  }
  const encounter = orderOf(combat);
  const patches = new Map();
  for (const combatant of participants(combat)) {
    if (combatant.actor !== actor && (!actor.uuid || actor.uuid !== combatant.actor?.uuid))
      continue;
    if (combatant.id === encounter.resolutionOrderIds?.[0]) continue;
    const patch = sr2BreakDelay(sr2ParticipantState(combatant), encounter);
    if (patch) patches.set(combatant.id, patch);
  }
  if (!patches.size) return false;
  return transition(combat, () => applyOrder(combat, patches));
}

async function rollNewTurn(combat) {
  const all = requestedCombatants(combat);
  if (!all.some(canAct)) return applyOrder(combat);
  const round = roundNumber(combat) + 1;
  await combat.update({ round, turn: null });
  if (Number(combat.round) !== round) throw new Error("Combat round update was not confirmed.");
  return combat.rollInitiative(all.map((entry) => entry.id));
}

export async function sr2AdvanceEncounterPhase({ combat } = {}) {
  if (!combat) return combat;
  return transition(combat, async () => {
    const current = orderOf(combat);
    const all = participants(combat);
    const id = current.resolutionOrderIds?.[0] ?? combat.combatant?.id;
    const active = all.find((entry) => entry.id === id);
    if (!active || !canAct(active)) {
      // A removed or incapacitated actor does not consume the next actor's action.
      await applyOrder(combat);
      if (orderOf(combat).currentPhase) return combat;
      return rollNewTurn(combat);
    }
    const state = sr2ParticipantState(active);
    const actedPhase = state.nextActionPhase;
    const nextActionPhase = sr2GetNextActionPhase(actedPhase);
    await applyOrder(
      combat,
      new Map([
        [
          active.id,
          {
            ...sr2EndDelay,
            nextActionPhase,
            hasActedThisPhase: true,
            delayBroken: false,
          },
        ],
      ]),
      { actedPhase },
    );
    return orderOf(combat).currentPhase ? combat : rollNewTurn(combat);
  });
}

export class SR2Combat extends Combat {
  async rollInitiative(ids, options = {}) {
    const requested = requestedCombatants(this, ids);
    const allowed = requested.filter(canAct);
    if (allowed.length !== requested.length) {
      ui.notifications.warn("Combatants unable to act do not roll initiative.");
    }
    if (allowed.length)
      await super.rollInitiative(
        allowed.map((entry) => entry.id),
        { ...options, updateTurn: false },
      );
    if (needsGM(this)) {
      for (const entry of allowed) {
        if (!(await requestAction(this, entry, "initiative")))
          ui.notifications.warn("Check initiative with the GM.");
      }
      return this;
    }
    return sr2InitializeEncounterCombatants(
      this,
      requested.map((entry) => entry.id),
    );
  }
  async nextTurn() {
    return sr2AdvanceEncounterPhase({ combat: this });
  }
  async nextRound() {
    return transition(this, () => rollNewTurn(this));
  }
}

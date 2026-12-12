import {
  sr2BreakEncounterDelay,
  sr2DelayEncounterAction,
  sr2InitializeEncounterCombatants,
} from "../combat/sr2-combat.js";

function activeGM() {
  return game.user?.isGM && (!game.users?.activeGM || game.users.activeGM.id === game.user.id);
}

function controls(actor, userId) {
  const user = game.users?.get?.(userId) ?? (userId === game.user?.id ? game.user : null);
  return Boolean(user && actor && (user.isGM || actor.testUserPermission?.(user, "OWNER")));
}

function report(error) {
  console.warn("SR2E | Encounter change not confirmed", error);
  ui.notifications.warn("Check the current phase before advancing the encounter.");
}

const requests = new WeakMap();
const installed = new WeakSet();

// The actual Foundry update supplies both the combatant and initiating user.
// A player may request a fixed action on a combatant they control, never an
// arbitrary document, target, initiative total or patch for the GM to apply.
export function registerEncounterHooks() {
  if (installed.has(Hooks)) return;
  installed.add(Hooks);
  Hooks.on("updateCombatant", (entry, changes, options, userId) => {
    const request = changes.flags?.shadowrun2e?.request ?? changes["flags.shadowrun2e.request"];
    if (!request?.key || !activeGM() || !controls(entry.actor, userId)) return;
    const combat = entry.parent ?? entry.combat;
    if (!combat) return;
    const next = (requests.get(combat) ?? Promise.resolve())
      .then(async () => {
        const live = entry.flags?.shadowrun2e?.request;
        if (
          live?.key !== request.key ||
          entry.parent?.combatants?.get?.(entry.id) !== entry ||
          !controls(entry.actor, userId)
        )
          return;
        if (live.action === "initiative") {
          if (live.round !== combat.round && !(live.round === 0 && combat.round === 1)) return;
          if (!Number.isSafeInteger(entry.initiative) || entry.initiative <= 0) return;
          await sr2InitializeEncounterCombatants(combat, [entry.id]);
          return;
        }
        if (
          combat.round !== live.round ||
          combat.flags?.shadowrun2e?.sr2?.currentPhase !== live.phase
        )
          return;
        if (!["delay", "hold", "intervene"].includes(live.action)) return;
        await sr2DelayEncounterAction({
          combat,
          combatant: entry,
          hold: live.action === "hold",
          intervene: live.action === "intervene",
          toPhase: live.toPhase,
        });
      })
      .catch(report);
    requests.set(combat, next);
    return next;
  });

  // A successful chat roll commits the dice. A rejected roll that refunds
  // its reservation must not also cost the character a held action.
  Hooks.on("createChatMessage", (message, _options, userId) => {
    const roll = message.flags?.shadowrun2e?.roll;
    const combat = game.combat;
    if (!roll?.spentPool || !roll.actorUuid || !combat?.started || !activeGM()) return;
    const actor = combat.combatants?.find?.((entry) => entry.actor?.uuid === roll.actorUuid)?.actor;
    if (!controls(actor, userId)) return;
    return sr2BreakEncounterDelay(combat, actor).catch(report);
  });
  Hooks.on("updateActor", (actor, _changes, options, userId) => {
    if (
      !options?.sr2ManualSpend ||
      !game.combat?.started ||
      !activeGM() ||
      !controls(actor, userId)
    )
      return;
    return sr2BreakEncounterDelay(game.combat, actor).catch(report);
  });
}

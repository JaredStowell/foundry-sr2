import { sr2RefreshActionPools } from "../pools.js";

const SR2_POOL_AUTO_REFRESH_HOOKS_KEY = "__sr2PoolAutoRefreshHooksInstalled";

function sr2GetSystemSetting(key, fallback) {
  try {
    return game?.settings?.get("shadowrun2e", key) ?? fallback;
  } catch (err) {
    return fallback;
  }
}

function sr2ShouldAutoRefreshPools() {
  return Boolean(sr2GetSystemSetting("autoRefreshPools", true));
}

// Foundry runs the post-update hook on every connected client. Pick the same
// writer everywhere so a late second refresh cannot undo a player's spend.
function shouldWrite(actor, userId) {
  const writer =
    game.users?.activeGM ??
    game.users?.getDesignatedUser?.(
      (user) => user.active && actor.testUserPermission?.(user, "OWNER"),
    );
  if (writer) return writer.id === game.user.id;
  return !game.users || !userId || userId === game.user.id;
}

const refreshed = new WeakMap();

export function sr2RefreshCombatantOnce(combat, combatant, phase, userId) {
  const actor = combatant?.actor;
  if (!sr2ShouldAutoRefreshPools() || !actor || !shouldWrite(actor, userId)) return;
  const state = combatant.flags?.shadowrun2e?.sr2;
  if (state?.delayedToPhase > 0 || state?.holdingAction) return;
  let round = refreshed.get(combat);
  if (round?.number !== combat.round || !round) {
    round = { number: combat.round, actions: new Map() };
    refreshed.set(combat, round);
  }
  const key = [phase, combatant.id].join("/");
  if (combatant.id && round.actions.has(key)) return round.actions.get(key);
  const pending = sr2RefreshActionPools(actor);
  if (combatant.id) round.actions.set(key, pending);
  return pending;
}

export function registerPoolAutoRefreshHooks() {
  if (globalThis[SR2_POOL_AUTO_REFRESH_HOOKS_KEY]) return;
  globalThis[SR2_POOL_AUTO_REFRESH_HOOKS_KEY] = true;

  Hooks.on("updateCombat", async (combat, changes, options, userId) => {
    if (!combat?.started) return;

    const changed = changes && typeof changes === "object" ? changes : {};
    const path = "flags.shadowrun2e.sr2";
    const order = changed[path] ?? foundry.utils.getProperty(changed, path) ?? {};
    const hasTurnChange =
      ["turn", "round", "started"].some((key) => Object.hasOwn(changed, key)) ||
      ["currentPhase", "resolutionOrderIds", "roundNumber"].some(
        (key) => Object.hasOwn(order, key) || Object.hasOwn(changed, `${path}.${key}`),
      );
    if (!hasTurnChange) return;

    // The turn index can remain zero when two combatants act on the same phase.
    // Between rounds, wait for the new order instead of refreshing the previous one.
    const state = foundry.utils.getProperty(combat, path);
    if (state?.roundNumber != null && combat.round != null && state.roundNumber !== combat.round)
      return;
    const ids = state?.resolutionOrderIds;
    if (Array.isArray(ids) && !ids.length) return;
    const combatant = combat.combatants?.get?.(ids?.[0]) ?? combat.combatant;
    if (!combatant || (!state && combatant.flags?.shadowrun2e?.sr2?.actionPhases)) return;
    await sr2RefreshCombatantOnce(combat, combatant, state?.currentPhase ?? combat.turn, userId);
  });
}

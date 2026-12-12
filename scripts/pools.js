import { sr2FocusRefreshPatch } from "./actor/focus-pools.js";
import { sr2QueueActorEdit, sr2WriteValues } from "./actor/document-writes.js";

import { SR2_POOL_NAMES, SR2_ALL_POOL_KEYS, SR2_ACTION_POOL_KEYS } from "./rules/pool-types.js";
export { SR2_ALL_POOL_KEYS, SR2_ACTION_POOL_KEYS };

export function sr2GetDicePoolMax(pool, key = "") {
  if (!pool || typeof pool !== "object") return 0;
  const maxKey = key === "karma" ? "total" : "max";
  const rawMax = Number(pool[maxKey]);
  return Number.isFinite(rawMax) ? Math.max(0, rawMax) : 0;
}

export function sr2GetDicePoolCurrent(pool) {
  if (!pool || typeof pool !== "object") return 0;
  const raw = Number(pool.current);
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

export function sr2ActorPools(actor) {
  const pools = actor?.system?.pools;
  if (!pools) return [];
  return SR2_ALL_POOL_KEYS.filter((key) => pools[key]).map((key) => {
    const max = sr2GetDicePoolMax(pools[key], key);
    return {
      key,
      name: SR2_POOL_NAMES[key],
      isActorPool: true,
      max,
      current: Math.min(sr2GetDicePoolCurrent(pools[key]), max),
    };
  });
}

export function sr2BuildActionPoolRefreshUpdate(actor) {
  const pools = actor?.system?.pools ?? {};
  const updateData = sr2FocusRefreshPatch(actor);
  for (const key of SR2_ACTION_POOL_KEYS) {
    const pool = pools[key];
    if (!pool) continue;

    const max = sr2GetDicePoolMax(pool, key);
    const current = sr2GetDicePoolCurrent(pool);
    if (current !== max) {
      updateData[`system.pools.${key}.current`] = max;
    }
  }

  return Object.keys(updateData).length ? updateData : null;
}

export function sr2CanUserUpdateActor(actor) {
  try {
    return Boolean(actor?.isOwner || game?.user?.isGM);
  } catch (err) {
    return false;
  }
}

export async function sr2RefreshActionPools(actor, options = {}) {
  if (!actor) return false;
  if (!sr2CanUserUpdateActor(actor)) return false;

  try {
    return await sr2QueueActorEdit(actor, async () => {
      const updateData = sr2BuildActionPoolRefreshUpdate(actor);
      if (!updateData) return false;
      return sr2WriteValues(actor, updateData, "Action pool refresh", {
        ...options,
        sr2AutoRefreshPools: !options.sr2ManualRefresh,
      });
    });
  } catch (error) {
    console.warn("SR2E | Failed to auto-refresh dice pools:", actor?.name, error);
    return false;
  }
}

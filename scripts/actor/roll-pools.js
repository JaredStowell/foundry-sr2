import { sr2FocusPath, sr2FocusRefreshPatch, sr2LiveFocusPool } from "./focus-pools.js";
import { sr2ActorPools, sr2RefreshActionPools } from "../pools.js";
import { sr2AuditIssue } from "../audit/history.js";
import {
  sr2IsCurrentActor,
  sr2QueueActorEdit,
  sr2SameDocument,
  sr2WriteValues,
} from "./document-writes.js";

export function sr2RollPoolLimit(pool, caps) {
  if (pool.isUnlimited) return Infinity;
  const cap = Number(caps[pool.key]);
  return Math.max(0, Number.isFinite(cap) ? Math.min(pool.current, cap) : pool.current);
}

function controls(html, key) {
  return {
    check: html.find(`input[name="pool-${key}"]`),
    input: html.find(`input[name="pool-${key}-dice"]`),
  };
}

export function sr2BindRollPools(html, actor, pools, caps) {
  const updateControls = () => {
    const balances = sr2ActorPools(actor);
    const adjusted = [];
    for (const pool of pools) {
      if (!pool.isActorPool && !pool.focusId) continue;
      const live = pool.focusId
        ? sr2LiveFocusPool(actor, pool)
        : balances.find((p) => p.key === pool.key);
      Object.assign(pool, live ?? { current: 0, max: 0 });
      const { check, input } = controls(html, pool.key);
      const max = sr2RollPoolLimit(pool, caps);
      check.siblings(".pool-label").text(`${pool.name} (${pool.current}/${pool.max})`);
      check.prop("disabled", !max).attr("title", max ? "" : "No dice available");
      input.attr("max", max);
      if (Number(input.val()) > max) {
        input.val(max);
        adjusted.push(`${pool.name} reduced to ${max}`);
      }
      if (!max) check.prop("checked", false);
      input.prop("disabled", !check.prop("checked"));
    }
    html.find(".sr2-pool-notice").text(adjusted.join(" · "));
  };

  html.find(".reset-pool-dice").on("click", () => {
    html.find(".pool-checkbox").prop("checked", false);
    html.find(".pool-dice-input").prop("disabled", true).val(0);
    html.find(".sr2-pool-notice").text("");
    updateControls();
  });
  html.find(".sr2-refill-action-pools").on("click", async (event) => {
    const button = $(event.currentTarget).prop("disabled", true);
    const saved = await sr2RefreshActionPools(actor, { sr2ManualRefresh: true });
    const full =
      !Object.keys(sr2FocusRefreshPatch(actor)).length &&
      sr2ActorPools(actor).every((pool) => pool.key === "karma" || pool.current === pool.max);
    updateControls();
    button.prop("disabled", false);
    html
      .find(".sr2-pool-notice")
      .text(
        !sr2IsCurrentActor(actor)
          ? "Token changed. Reopen the sheet before rolling."
          : saved || full
            ? "Action pools full. Karma unchanged."
            : "Could not confirm the refill. Check the actor.",
      );
  });

  const onActor = (doc) => {
    if (sr2SameDocument(doc, actor)) updateControls();
  };
  const onItem = (item) => onActor(item.parent);
  const watch = [
    ["updateActor", onActor],
    ["sr2OperationChanged", onActor],
    ...["createItem", "updateItem", "deleteItem"].map((hook) => [hook, onItem]),
  ];
  for (const [hook, fn] of watch) Hooks.on(hook, fn);
  updateControls();
  return () => {
    for (const [hook, fn] of watch) Hooks.off?.(hook, fn);
  };
}

// Freeze only the user's request on submit. Read tracked balances when this
// actor reaches the front of the queue, even with two open roll dialogs.
export async function sr2RollWithPools(html, actor, pools, caps, roll) {
  const requests = [];
  for (const pool of pools) {
    const { check, input } = controls(html, pool.key);
    if (!check.is(":checked")) continue;
    const requested = Math.max(0, Number.parseInt(input.val(), 10) || 0);
    if (requested) requests.push({ pool, requested });
  }

  const shared = requests.some(({ pool }) => pool.isActorPool || pool.focusId);
  const execute = async () => {
    if (!sr2IsCurrentActor(actor)) {
      const message = "Token changed. Reopen the sheet before rolling.";
      sr2AuditIssue(actor, "Roll canceled", message);
      ui.notifications.warn(message);
      return { rolled: false };
    }
    const balances = sr2ActorPools(actor);
    const poolsUsed = [];
    const adjustments = [];
    const changes = {};
    let totalPoolDice = 0;
    for (const { pool, requested } of requests) {
      const source = pool.focusId
        ? sr2LiveFocusPool(actor, pool)
        : pool.isActorPool
          ? balances.find((entry) => entry.key === pool.key)
          : pool;
      const dice = source ? Math.min(requested, sr2RollPoolLimit(source, caps)) : 0;
      if (dice !== requested) adjustments.push(`${pool.name} requested ${requested}, used ${dice}`);
      if (!dice) continue;
      if (source.isActorPool) changes[`system.pools.${source.key}.current`] = source.current - dice;
      if (source.focusId) changes[sr2FocusPath(source.focusId)] = source.spent + dice;
      poolsUsed.push({ pool: source, dice });
      totalPoolDice += dice;
    }
    if (Object.keys(changes).length) {
      const confirmed = await sr2WriteValues(actor, changes, "Pool spend", { sr2PoolSpend: true });
      if (!confirmed) return null;
    }
    // Keep this client's edits in order until the roll has a result. A roll
    // with zero successes is a result and consumes its dice as usual.
    try {
      const result = await roll({ poolsUsed, totalPoolDice, adjustments });
      if (!result?.rollResult) throw new Error("No roll result");
      return { ...result, poolsUsed };
    } catch (error) {
      console.error("SR2E | Roll failed", error);
      const tracked = poolsUsed.filter(({ pool }) => pool.isActorPool || pool.focusId);
      let message = "Roll failed. No tracked dice were spent.";
      if (tracked.length) {
        const refunded = await refundFailedRoll(actor, tracked);
        message = refunded
          ? "Roll failed. Tracked dice were returned."
          : "Roll failed. Check the changed pool balance with the GM before retrying.";
      }
      sr2AuditIssue(actor, "Roll failed", message);
      ui.notifications.error(message);
      return { rolled: false };
    }
  };
  return sr2QueueActorEdit(actor, execute, { shared });
}

async function refundFailedRoll(actor, tracked) {
  const balances = sr2ActorPools(actor);
  const refund = {};
  let complete = true;
  for (const { pool, dice } of tracked) {
    const live = pool.focusId
      ? sr2LiveFocusPool(actor, pool)
      : balances.find((entry) => entry.key === pool.key);
    // A different client may have spent, refilled or altered the maximum
    // during the roll. Never restore an old snapshot over that change.
    if (live?.current !== pool.current - dice || live?.max !== pool.max) {
      complete = false;
      continue;
    }
    if (pool.focusId) refund[sr2FocusPath(pool.focusId)] = pool.spent;
    else refund[`system.pools.${pool.key}.current`] = pool.current;
  }
  if (!Object.keys(refund).length) return false;
  try {
    const saved = await sr2WriteValues(actor, refund, "Pool refund", { sr2PoolRefund: true });
    return saved && complete;
  } catch (error) {
    console.warn("SR2E | Roll refund unconfirmed", error);
    return false;
  }
}

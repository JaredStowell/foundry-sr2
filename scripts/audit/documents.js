// Project only the game values needed for the activity feed. Keep descriptions,
// biographies, free-form edits, arbitrary flags and complete documents out of storage.
import { SR2_POOL_NAMES } from "../rules/pool-types.js";

const fields = {
  "health.physical.value": "Physical",
  "health.stun.value": "Stun",
  "health.value": "Damage",
  "damage.icon.value": "Icon damage",
  "resources.nuyen": "Nuyen",
  "karma.earned": "Karma earned",
  "karma.spent": "Karma spent",
  "magic.awakened": "Awakened",
  "magic.physicalAdept": "Physical adept",
  "creation.resourcesFinalized": "Resources finalized",
  "creation.startingNuyen": "Starting nuyen",
  "creation.startingCashRoll": "Starting cash roll",
  "creation.startingCashFromUnspent": "Unspent funds converted",
  "creation.startingCashFinal": "Starting cash",
  "spellLock.enabled": "Sustained",
  "ammo.value": "Ammo",
  "ammo.current": "Ammo",
  allocatedRating: "Allocation",
  baseRating: "Base",
  concentrationRating: "Concentration",
  specializationRating: "Specialization",
  installed: "Installed",
  equipped: "Equipped",
  rating: "Rating",
  currentLevel: "Level",
  force: "Force",
  quantity: "Quantity",
  price: "Price",
  isActive: "Active",
  isLoaded: "Loaded",
  memorySize: "Size",
  speed: "Speed",
  services: "Services",
  "details.contactLevel": "Contact level",
  "details.leaderId": "Leader link",
  summonerId: "Controller link",
  spiritForm: "Spirit form",
  spiritType: "Spirit type",
};

const valueAt = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);
const scalar = (value) => Number.isFinite(value) || typeof value === "boolean";
const format = (value) => (typeof value === "boolean" ? (value ? "on" : "off") : String(value));

function fieldLabel(path) {
  if (Object.hasOwn(fields, path)) return fields[path];
  const [group, key, prop] = path.split(".");
  if (group === "pools" && Object.hasOwn(SR2_POOL_NAMES, key)) {
    return `${SR2_POOL_NAMES[key]}${prop === "current" ? "" : " " + prop}`;
  }
  if (group === "attributes" && prop === "value") return key[0].toUpperCase() + key.slice(1);
  return path
    .split(".")
    .map((p) => p.replace(/([a-z])([A-Z])/g, "$1 $2"))
    .join(" ");
}

function changedLeaves(changes, prefix = "", result = []) {
  for (const [key, value] of Object.entries(changes ?? {})) {
    if (result.length >= 32 || prefix.length > 120) break;
    if (key.startsWith("_") || /^(flags|ownership)(\.|$)/.test(key)) continue;
    const path = prefix + key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      changedLeaves(value, path + ".", result);
    } else if (/^[a-zA-Z][a-zA-Z0-9.]*$/.test(path)) {
      result.push([path, value]);
    }
  }
  return result;
}

// Only small scalar snapshots for before/after display. They are never used to
// compute a roll, perform an update, or infer the state of another token.
export function sr2RememberValues(document) {
  const snapshot = {};
  const system = document.system ?? {};
  const spent = document.flags?.shadowrun2e?.focusSpent;
  if (spent) snapshot.focusSpent = Object.values(spent).reduce((n, v) => n + (Number(v) || 0), 0);
  for (const [key, pool] of Object.entries(system.pools ?? {})) {
    snapshot[`system.pools.${key}.current`] = pool.current;
  }
  for (const key of Object.keys(system.attributes ?? {})) {
    snapshot[`system.attributes.${key}.value`] = system.attributes[key]?.value;
  }
  for (const key of Object.keys(fields)) {
    const value = valueAt(system, key);
    if (scalar(value)) snapshot["system." + key] = value;
  }
  return snapshot;
}

function subjectFor(type, doc) {
  if (type === "Actor") return doc;
  if (type === "Token" || type === "Combatant") return doc.actor;
  if (type === "Item") return doc.actor ?? doc.parent;
  if (type === "ActiveEffect") return doc.parent?.actor ?? doc.parent;
  return null;
}

function accessFor(type, doc, actor, token) {
  if (type === "Combat") return doc;
  if (type === "Token") return token;
  return actor ?? doc;
}

export function sr2CanReadChange(type, doc, user) {
  if (!user || doc?.pack || doc?.inCompendium || doc?.parent?.pack) return false;
  if (user.isGM) return true;
  if (type === "Combat") return doc.visible === true && doc.combatant?.hidden !== true;
  const actor = subjectFor(type, doc);
  const token = type === "Token" ? doc : type === "Combatant" ? doc.token : actor?.token;
  if (token?.hidden || doc.hidden) return false;
  return accessFor(type, doc, actor, token)?.isOwner === true;
}

function summarizeChanges(doc, changes, previous) {
  const details = [];
  if (
    changes.flags?.shadowrun2e?.focusSpent ||
    Object.keys(changes).some((key) => key.startsWith("flags.shadowrun2e.focusSpent."))
  ) {
    // Avoid copying embedded IDs, focus links or unrelated private flags.
    const total = Object.values(doc.flags?.shadowrun2e?.focusSpent ?? {}).reduce(
      (n, v) => n + (Number(v) || 0),
      0,
    );
    details.push(`Focus dice spent ${previous?.focusSpent ?? 0} → ${total}`);
  }
  for (const [path, submitted] of changedLeaves(changes)) {
    const field = path.replace(/^system\./, "");
    const label = fieldLabel(field);
    const current = valueAt(doc, path);
    if (
      !scalar(current) ||
      !(path.startsWith("system.") || ["disabled", "actorLink", "hidden"].includes(path))
    ) {
      details.push(`${label} edited`);
      continue;
    }
    const was = previous?.[path];
    const change =
      scalar(was) && was !== current ? `${format(was)} → ${format(current)}` : format(current);
    const prepared =
      scalar(submitted) && submitted !== current ? ` (submitted ${format(submitted)})` : "";
    details.push(`${label} ${change}${prepared}`);
  }
  return details;
}

function actorCategory(details) {
  if (details.some((line) => line.includes(" Pool ") || line.startsWith("Focus dice spent ")))
    return "Pools";
  if (details.some((line) => /^(Physical |Stun |Damage |Icon damage )/.test(line))) return "Damage";
  if (details.some((line) => /^(Nuyen|Karma |Starting nuyen|Resources finalized)/.test(line)))
    return "Resources";
  return "Characters";
}

export function sr2DocumentEvent({
  type,
  verb,
  doc,
  changes = {},
  options = {},
  userId,
  previous,
}) {
  if (!sr2CanReadChange(type, doc, game.user)) return null;
  const actor = subjectFor(type, doc);
  const token = type === "Token" ? doc : type === "Combatant" ? doc.token : actor?.token;
  const target = accessFor(type, doc, actor, token);
  const row = {
    time: Date.now(),
    userId,
    kind: "Items",
    subject: String(actor?.name ?? doc.name ?? type).slice(0, 120),
    actorUuid: actor?.uuid ?? "",
    tokenUuid: token?.uuid ?? "",
    documentUuid: doc.uuid,
    accessUuid: target?.uuid,
    title: `${type} ${verb}`,
    summary: "",
    details: [],
  };
  const updated = verb === "updated";
  if (type === "Combat") {
    row.kind = "Combat";
    row.subject = "Encounter";
    const phase = doc.flags?.shadowrun2e?.sr2?.currentPhase;
    row.summary = `Round ${doc.round ?? 0}${phase ? " · Phase " + phase : ""}`;
    if (doc.combatant && !doc.combatant.hidden)
      row.details.push(`Acting combatant  ${doc.combatant.id}`);
    return row;
  }
  if (type === "Combatant") {
    row.kind = "Combat";
    const state = doc.flags?.shadowrun2e?.sr2;
    // Ignore bookkeeping when SR2 rewrites the entire sort order.
    if (
      updated &&
      changes.flags?.shadowrun2e?.sr2 &&
      !("delayedToPhase" in changes.flags.shadowrun2e.sr2) &&
      !("holdingAction" in changes.flags.shadowrun2e.sr2) &&
      !("delayBroken" in changes.flags.shadowrun2e.sr2) &&
      !("rolledInitiative" in changes.flags.shadowrun2e.sr2) &&
      !("defeated" in changes)
    )
      return null;
    row.summary = state?.holdingAction
      ? "Action held"
      : state?.delayBroken
        ? "Pool spend broke delay"
        : state?.delayedToPhase
          ? `Delayed to phase ${state.delayedToPhase}`
          : doc.defeated
            ? "Defeated"
            : `Initiative ${state?.rolledInitiative ?? doc.initiative ?? "pending"}`;
    return row;
  }
  row.details = updated ? summarizeChanges(doc, changes, previous) : [];
  if (type === "Actor") {
    row.kind = actorCategory(row.details);
    if (options.sr2CompleteCreation && doc.system?.creation?.resourcesFinalized) {
      row.kind = "Rolls";
      row.title = "Character creation completed";
      const { startingCashRoll, startingCashFinal } = doc.system.creation;
      row.details.unshift(
        `3d6 × ¥1,000 = ¥${startingCashRoll}`,
        `Starting cash ¥${startingCashFinal}`,
      );
    } else if (options.sr2AutoRefreshPools) row.title = "Action pools refreshed";
    else if (options.sr2ManualRefresh) row.title = "Action pools refilled";
    else if (options.sr2PoolReset) row.title = "Pools reset";
    else if (options.sr2PoolSpend) row.title = "Dice spent";
    else if (options.sr2PoolRefund) row.title = "Dice returned after failed roll";
    else if (row.kind === "Pools") row.title = "Pool adjusted";
    else if (row.kind === "Damage") row.title = "Condition changed";
    else if (row.kind === "Resources") row.title = "Resources changed";
    else row.title = `${doc.type} ${verb}`;
  } else if (type === "Token") {
    row.kind = "Tokens";
    row.subject = String(doc.name ?? row.subject).slice(0, 120);
    row.title =
      changes.actorLink !== undefined
        ? doc.actorLink
          ? "Token linked"
          : "Token unlinked"
        : changes.actorId !== undefined
          ? "Token actor changed"
          : "x" in changes || "y" in changes
            ? "Token moved"
            : row.title;
    if (updated && !row.details.length) return null;
  } else {
    const name = type === "ActiveEffect" ? "Effect" : (doc.type ?? "Item");
    row.title = `${name} ${verb} · ${String(doc.name ?? "").slice(0, 90)}`;
    if (type === "Item" && !updated && doc.flags?.shadowrun2e?.creationPurchase) {
      const quantity = Math.max(1, Number(doc.system?.quantity) || 1);
      const cost = quantity * Math.max(0, Number(doc.system?.price) || 0);
      row.details.push("Leader's creation budget", `¥${cost} · ${quantity} item(s)`);
    }
  }
  if (updated && !row.details.length) return null;
  row.summary = row.details.splice(0, 2).join(" · ") || `${type} ${verb}`;
  return row;
}

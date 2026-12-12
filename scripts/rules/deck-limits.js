import { sr2ProgramUsage, sr2PersonaPatch, SR2_PERSONA_PROGRAMS } from "./matrix-rigging.js";

const read = (patch, path) =>
  Object.hasOwn(patch, path)
    ? patch[path]
    : path.split(".").reduce((data, field) => data?.[field], patch);

function project(item, patch) {
  if (!patch) return item;
  const system = {};
  for (const key of ["rating", "multiplier", "isLoaded", "isActive"]) {
    system[key] = read(patch, `system.${key}`) ?? item.system?.[key];
  }
  return { type: "program", name: patch.name ?? item.name, system };
}

const programKey = (item) =>
  String(item.name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

function loadedCopies(programs) {
  const counts = new Map();
  for (const program of programs) {
    if (!program.system?.isLoaded) continue;
    const key = programKey(program);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// Reject new overages without trapping an old deck. For example, it is legal
// to unload one program or increase capacity even if further repairs are needed.
export function sr2DeckChangeError(deck, { edits = [], additions = [], patch = {} } = {}) {
  if (deck?.type !== "cyberdeck") return "";
  const changes = new Map(edits.map((edit) => [edit._id, edit]));
  const before = [];
  const after = [];
  let running = false;
  for (const item of deck.items ?? []) {
    if (item.type !== "program") continue;
    const next = project(item, changes.get(item.id));
    before.push(item);
    after.push(next);
    if (
      next.system.isActive &&
      !next.system.isLoaded &&
      (!item.system.isActive || item.system.isLoaded)
    )
      return "Load a program before activating it.";
    if (!item.system.isActive && next.system.isActive) running = true;
  }
  for (const item of additions) {
    if (item.type !== "program") continue;
    if (item.system?.isActive && !item.system.isLoaded)
      return "Load a program before activating it.";
    after.push(item);
  }
  const oldUsage = sr2ProgramUsage(before);
  const nextUsage = sr2ProgramUsage(after);
  for (const [key, name] of [
    ["memory", "Active memory"],
    ["storage", "Storage"],
  ]) {
    const oldLimit = Number(deck.system?.[key]?.total ?? Infinity);
    const change = read(patch, `system.${key}.total`);
    const limit = change === undefined ? oldLimit : Number(change);
    if (change !== undefined && (!Number.isFinite(limit) || limit < 1))
      return `${name} must be at least 1 Mp.`;
    const worse = nextUsage[key] - limit > oldUsage[key] - oldLimit;
    if (nextUsage[key] > limit && (worse || (key === "memory" && running))) {
      return `${name} needs ${nextUsage[key]} Mp. The deck has ${limit} Mp.`;
    }
  }
  const prior = loadedCopies(before);
  for (const [key, count] of loadedCopies(after)) {
    if (count > 1 && (running || count > (prior.get(key) ?? 0))) {
      return "Only one copy of a utility can be in active memory. Unload the other copy first.";
    }
  }
  return "";
}

// Apply the same bounds to Foundry document operations, including batches
// created through drag and drop or edits made outside either sheet.
export function sr2DeckActorError(deck, update) {
  if (deck?.type !== "cyberdeck") return "";
  const edits = {};
  for (const field of ["persona", ...SR2_PERSONA_PROGRAMS.map((key) => `personaPrograms.${key}`)]) {
    const path = `system.${field}`;
    const value = read(update, path);
    if (value !== undefined) edits[path] = value;
  }
  const { clamped, error } = sr2PersonaPatch(deck.system, edits);
  if (error) return error;
  if (clamped) return "Spend at least 1 per persona rating and at most 3 × MPCP in total.";
  if (
    read(update, "system.memory.total") === undefined &&
    read(update, "system.storage.total") === undefined &&
    !Array.isArray(update.items)
  )
    return "";
  return sr2DeckChangeError(deck, { patch: update, edits: update.items });
}

export function sr2AcceptDeckChange(error) {
  if (!error) return true;
  ui.notifications.warn(error);
  return false;
}

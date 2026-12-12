export function sr2CreateDirtyFieldState() {
  return {
    actorFields: new Set(),
    itemFields: new Map(),
    revisions: new Map(),
  };
}

export function sr2MarkDirtyField(dirty, fieldName) {
  if (!dirty || typeof fieldName !== "string" || !fieldName) return;
  dirty.revisions.set(fieldName, Symbol());

  const itemMatch = fieldName.match(/^items\.([^.]+)\.(.+)$/);
  if (itemMatch) {
    const [, itemId, itemPath] = itemMatch;
    if (!dirty.itemFields.has(itemId)) dirty.itemFields.set(itemId, new Set());
    dirty.itemFields.get(itemId).add(itemPath);
    return;
  }

  dirty.actorFields.add(fieldName);
}

export function sr2TrackFormEdits(html, dirty) {
  html.find("input[name], select[name], textarea[name]").on("input change", (event) => {
    sr2MarkDirtyField(dirty, event.currentTarget.name);
  });
}

// Snapshot the fields of this submission before its first await. Only acknowledge
// the same revision after a confirmed save, including edits to embedded items.
export function sr2PrepareSheetSubmit(dirty, event, formData) {
  const changed = event?.target?.name || event?.currentTarget?.name;
  if (changed && Object.hasOwn(formData, changed)) sr2MarkDirtyField(dirty, changed);
  const actorUpdates = {};
  const itemUpdates = {};
  for (const [key, value] of Object.entries(formData)) {
    const match = key.match(/^items\.([^.]+)\.(.+)$/);
    if (match) {
      const [, id, path] = match;
      (itemUpdates[id] ??= {})[path] = value;
    } else actorUpdates[key] = value;
  }
  const edits = sr2FilterUpdatesToDirtyFields({ actorUpdates, itemUpdates, dirty });
  const submitted = new Map();
  const snapshot = (id, patch) => {
    const fields = Object.keys(patch).map((path) => {
      const key = id ? `items.${id}.${path}` : path;
      return { path, key, revision: dirty?.revisions.get(key) };
    });
    submitted.set(id, fields);
  };
  snapshot(null, edits.actorUpdates);
  for (const [id, patch] of Object.entries(edits.itemUpdates)) snapshot(id, patch);

  const acknowledge = (id = null) => {
    if (!dirty) return;
    const paths = id ? dirty.itemFields.get(id) : dirty.actorFields;
    for (const { path, key, revision } of submitted.get(id) ?? []) {
      if (dirty.revisions.get(key) !== revision) continue;
      paths?.delete(path);
      dirty.revisions.delete(key);
    }
    if (id && !paths?.size) dirty.itemFields.delete(id);
  };
  const hasEdits = Boolean(Object.keys(edits.actorUpdates).length || Object.keys(edits.itemUpdates).length);
  return { ...edits, acknowledge, hasEdits };
}

export function sr2FilterUpdatesToDirtyFields({ actorUpdates = {}, itemUpdates = {}, dirty }) {
  if (!dirty) return { actorUpdates, itemUpdates };

  const filteredActorUpdates = {};
  const filteredItemUpdates = {};
  const dirtyActorFields = dirty.actorFields ?? new Set();
  const dirtyItemFields = dirty.itemFields ?? new Map();

  for (const [key, value] of Object.entries(actorUpdates)) {
    if (dirtyActorFields.has(key)) filteredActorUpdates[key] = value;
  }

  for (const [itemId, updateData] of Object.entries(itemUpdates)) {
    const dirtyPaths = dirtyItemFields.get(itemId);
    if (!dirtyPaths?.size) continue;

    for (const [path, value] of Object.entries(updateData)) {
      if (!dirtyPaths.has(path)) continue;
      filteredItemUpdates[itemId] ||= {};
      filteredItemUpdates[itemId][path] = value;
    }
  }

  return {
    actorUpdates: filteredActorUpdates,
    itemUpdates: filteredItemUpdates,
  };
}

export function sr2BuildLifestyleUpdatesFromFormFields(actorUpdates, existingLifestyles = []) {
  const indexedKeys = [];
  const lifestyles = Array.isArray(existingLifestyles)
    ? existingLifestyles.map((entry) => ({
        type: entry?.type || "street",
        months: Math.max(1, parseInt(entry?.months, 10) || 1),
      }))
    : [];

  if (!lifestyles.length) lifestyles.push({ type: "street", months: 1 });

  for (const [key, value] of Object.entries(actorUpdates || {})) {
    const match = key.match(/^system\.resources\.lifestyles\.(\d+)\.(type|months)$/);
    if (!match) continue;

    indexedKeys.push(key);

    const index = parseInt(match[1], 10);
    if (!Number.isFinite(index)) continue;

    while (lifestyles.length <= index) lifestyles.push({ type: "street", months: 1 });

    if (match[2] === "type") lifestyles[index].type = String(value || "street");
    if (match[2] === "months") {
      lifestyles[index].months = Math.max(1, parseInt(value, 10) || 1);
    }
  }

  const primary = lifestyles[0] || { type: "street", months: 1 };
  return {
    changed: indexedKeys.length > 0,
    lifestyles,
    primaryType: primary.type || "street",
    primaryMonths: primary.months || 1,
    indexedKeys,
  };
}

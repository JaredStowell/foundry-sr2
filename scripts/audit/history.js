import { sr2CanReadChange, sr2DocumentEvent, sr2RememberValues } from "./documents.js";
import { sr2MessageEvent } from "./messages.js";

const LIMIT = 500;
const observers = new Set();
const previous = new WeakMap();
const installed = new WeakSet();
let history;
let sequence = 0;

function partition() {
  const { world, user } = game;
  if (!world?.id || !user?.id) return null;
  return [
    "shadowrun2e.audit.v1",
    globalThis.location?.pathname ?? "",
    world.id,
    user.id,
    user.isGM ? "gm" : "player",
  ].join("/");
}

function changed() {
  for (const callback of observers) callback();
}

export function sr2WatchAuditLog(callback) {
  observers.add(callback);
  return () => observers.delete(callback);
}

// Local append-only history. A single transaction inserts one record and expires
// the oldest one, even with two browser windows open. No actor or world writes.
export class SR2ChangeHistory {
  constructor(key, database, notify = changed) {
    this.key = key;
    this.rows = [];
    this.notify = notify;
    this.status = "Opening history";
    this.ready = new Promise((resolve) => {
      const unavailable = () => {
        this.status = "Session only";
        resolve(null);
        this.notify();
      };
      if (!database || !key) return unavailable();
      try {
        const request = database.open(key, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore("changes", { autoIncrement: true });
        };
        request.onerror = unavailable;
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => db.close();
          const read = db.transaction("changes").objectStore("changes").getAll();
          read.onerror = unavailable;
          read.onsuccess = () => {
            this.rows = [...read.result, ...this.rows].slice(-LIMIT);
            this.status = "Saved on this browser";
            resolve(db);
            this.notify();
          };
        };
      } catch {
        unavailable();
      }
    });
  }

  add(row) {
    this.rows.push(row);
    if (this.rows.length > LIMIT) this.rows.shift();
    this.notify();
    void this.ready.then((db) => {
      if (!db) return;
      const failed = () => {
        this.status = "Some changes are session only";
        this.notify();
      };
      try {
        const tx = db.transaction("changes", "readwrite");
        tx.onabort = failed;
        const store = tx.objectStore("changes");
        const write = store.add(row);
        write.onsuccess = () => {
          if (write.result > LIMIT) store.delete(write.result - LIMIT);
        };
      } catch {
        failed();
      }
    });
  }
}

function ensureHistory() {
  const key = partition();
  if (!key) return null;
  if (history?.key !== key) {
    let db;
    try {
      db = globalThis.indexedDB;
    } catch {
      /* Browser storage disabled. */
    }
    history = new SR2ChangeHistory(key, db, () => queueMicrotask(changed));
  }
  return history;
}

function allowedNow(row, permissions) {
  if (game.user.isGM) return true;
  if (!row.accessUuid) return false;
  if (!permissions.has(row.accessUuid)) {
    let allowed = false;
    try {
      const resolve = globalThis.foundry?.utils?.fromUuidSync ?? globalThis.fromUuidSync;
      const doc = resolve?.(row.accessUuid);
      if (doc && doc.uuid === row.accessUuid) {
        allowed =
          doc.documentName === "Combat"
            ? doc.visible === true
            : doc.isOwner === true && !doc.hidden && !doc.token?.hidden;
      }
    } catch {
      /* Missing or no longer accessible. */
    }
    permissions.set(row.accessUuid, allowed);
  }
  return permissions.get(row.accessUuid);
}

export function sr2ReadAuditLog() {
  const local = ensureHistory();
  if (!local) return { rows: [], status: "Waiting for the world" };
  const permissions = new Map();
  const rows = local.rows.filter((row) => allowedNow(row, permissions));
  // Do this work only while the viewer is open. Re-reading chat enforces current
  // permissions and reflects deletions and changes to blind/whisper visibility.
  const messages = game.messages?.contents ?? [];
  const visible = [];
  for (let i = messages.length - 1; i >= 0 && visible.length < LIMIT; i--) {
    const entry = sr2MessageEvent(messages[i]);
    if (entry) visible.push(entry);
  }
  rows.push(...visible.reverse());
  return {
    status: local.status,
    rows: rows
      .reverse()
      .sort((a, b) => b.time - a.time)
      .slice(0, LIMIT)
      .map((row) => ({
        ...row,
        user: game.users?.get?.(row.userId)?.name ?? "Unknown user",
      })),
  };
}

function append(row) {
  if (!row) return;
  row.id = `${row.time}-${++sequence}`;
  ensureHistory()?.add(row);
}

// A failed client request has no post-update hook. Never mark it as a saved change.
export function sr2AuditIssue(actor, title, summary) {
  if (!game.user || !actor || !sr2CanReadChange("Actor", actor, game.user)) return;
  append({
    time: Date.now(),
    kind: "Issues",
    title,
    summary,
    subject: actor?.name ?? "System",
    userId: game.user.id,
    actorUuid: actor?.uuid,
    tokenUuid: actor?.token?.uuid,
    documentUuid: actor?.uuid,
    accessUuid: actor?.uuid,
    details: ["Observed locally. Check the current document before retrying."],
  });
}

function remember(doc) {
  if (doc) previous.set(doc, sr2RememberValues(doc));
}

function observe(type, verb, doc, changes, options, userId) {
  const row = sr2DocumentEvent({
    type,
    verb,
    doc,
    changes,
    options,
    userId,
    previous: previous.get(doc),
  });
  if (row && (type === "Actor" || type === "Item") && verb !== "deleted") remember(doc);
  if (row) append(row);
  // A revoked owner or a formerly visible token might no longer produce a row.
  else if (
    verb === "deleted" ||
    changes.ownership ||
    "hidden" in changes ||
    "actorLink" in changes ||
    "actorId" in changes
  )
    changed();
}

// Never cancel a Foundry action, even when storage or a third-party document fails.
function listen(name, callback) {
  Hooks.on(name, (...args) => {
    try {
      callback(...args);
    } catch (error) {
      console.warn("SR2E | Could not observe", name, error);
    }
  });
}

export function registerAuditHooks() {
  if (installed.has(Hooks)) return;
  installed.add(Hooks);
  listen("ready", () => {
    ensureHistory();
    for (const actor of game.actors.contents) {
      if (sr2CanReadChange("Actor", actor, game.user)) remember(actor);
    }
  });
  listen("canvasReady", () => {
    for (const token of canvas.tokens?.placeables ?? []) {
      if (!token.document?.isLinked && sr2CanReadChange("Token", token.document, game.user))
        remember(token.actor);
    }
  });
  for (const type of ["Actor", "Item", "ActiveEffect", "Token", "Combatant", "Combat"]) {
    if (type === "Actor" || type === "Item") {
      listen("preUpdate" + type, (doc) => {
        if (sr2CanReadChange(type, doc, game.user)) remember(doc);
      });
    }
    listen("create" + type, (doc, options, userId) =>
      observe(type, "created", doc, {}, options, userId),
    );
    listen("update" + type, (doc, changes, options, userId) =>
      observe(type, "updated", doc, changes, options, userId),
    );
    listen("delete" + type, (doc, options, userId) =>
      observe(type, "deleted", doc, {}, options, userId),
    );
  }
  for (const hook of [
    "createChatMessage",
    "updateChatMessage",
    "deleteChatMessage",
    "updateUser",
  ]) {
    listen(hook, changed);
  }
}

import { sr2AuditIssue } from "../audit/history.js";

// Share the queue between sheets, dialogs and hooks on this client. A token actor
// is its own document even when it has the same base ID as a different actor.
const pending = new WeakMap();

export function sr2QueueActorEdit(actor, edit) {
  const last = pending.get(actor) ?? Promise.resolve();
  const next = last.then(
    () => edit(),
    () => edit(),
  );
  pending.set(actor, next);
  const clear = () => {
    if (pending.get(actor) === next) pending.delete(actor);
  };
  next.then(clear, clear);
  return next;
}

export function sr2SameDocument(first, second) {
  return Boolean(
    first && second && (first === second || (first.uuid && first.uuid === second.uuid)),
  );
}

// A canceled update may resolve without a document. For numeric resource edits,
// verify the live values as well so a rejected spend cannot grant dice or goods.
export async function sr2WriteValues(document, patch, label, options) {
  const matches = () =>
    Object.entries(patch).every(
      ([key, expected]) => foundry.utils.getProperty(document, key) === expected,
    );
  const actor = document.actor ?? document;
  try {
    if (actor.isToken && actor.token?.actor !== actor) throw new Error("Token actor changed");
    if (matches()) return true;
    const saved = options ? await document.update(patch, options) : await document.update(patch);
    if (saved && matches()) return true;
    sr2AuditIssue(actor, label, "Update unconfirmed. Check the current values.");
    return false;
  } catch (error) {
    sr2AuditIssue(actor, label, "Update failed. Check the current values.");
    throw error;
  }
}

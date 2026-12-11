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
  const actor = document.actor ?? document.parent ?? document;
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

// Foundry can normalize form values (for example HTML). A successful update
// returns a document. For a no-op, compare only the submitted source fields.
export async function sr2SaveSheetFields(actor, document, patch) {
  if (!Object.keys(patch).length) return true;
  try {
    if (!document || (actor.isToken && actor.token?.actor !== actor)) {
      throw new Error("The edited document changed");
    }
    const saved = await document.update(patch);
    if (saved) return true;
    const source = document.toObject?.(true) ?? document;
    const matches = Object.entries(patch).every(([key, expected]) => {
      const value = foundry.utils.getProperty(source, key);
      return (
        value === expected ||
        (typeof value === "object" && JSON.stringify(value) === JSON.stringify(expected))
      );
    });
    if (matches) return true;
  } catch (error) {
    console.warn("SR2E | Failed to save sheet fields", error);
  }
  sr2AuditIssue(actor, "Sheet save unconfirmed", "Review the edited fields before closing.");
  ui.notifications.error(
    "The sheet change was not confirmed. Check the edited fields before closing.",
  );
  return false;
}

import { sr2AuditIssue } from "../audit/history.js";
import { sr2CoordinateEdit, SR2EditUnavailable } from "./edit-coordinator.js";

// Share the queue between sheets, dialogs and hooks on this client. A token actor
// is its own document even when it has the same base ID as a different actor.
const pending = new WeakMap();

export function sr2QueueActorEdit(actor, edit, { shared = true } = {}) {
  const last = pending.get(actor) ?? Promise.resolve();
  const run = async () => {
    if (!shared) return edit();
    try {
      return await sr2CoordinateEdit(actor, edit);
    } catch (error) {
      if (!(error instanceof SR2EditUnavailable)) throw error;
      const message = `${error.message} Check the current values and retry.`;
      sr2AuditIssue(actor, "Edit canceled", message);
      ui.notifications.warn(message);
      return false;
    }
  };
  const next = last.then(run, run);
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

// A removed token can still point back to its old synthetic actor. A replacement
// can even have the same UUID. Only the live scene's token can accept the edit.
export function sr2IsCurrentActor(actor) {
  if (!actor?.isToken) return Boolean(actor);
  const token = actor.token;
  if (token?.actor !== actor) return false;
  const tokens = token.parent?.tokens;
  return !tokens?.get || tokens.get(token.id) === token;
}

// A capped or modified value can look correct on a sheet without changing the
// underlying record. Inspect submitted numbers, flags and selections. Avoid cloning
// an entire inventory or comparing rich text that Foundry can normalize.
function sourceMismatch(document, requested) {
  const source = document._source;
  if (!source?.system) return null;
  for (const [key, expected] of requested) {
    if (
      !(key.startsWith("system.") || key.startsWith("flags.shadowrun2e.focusSpent.")) ||
      !(
        Number.isFinite(expected) ||
        typeof expected === "boolean" ||
        key.startsWith("system.operation.") ||
        [
          "system.baseSkill",
          "system.concentration",
          "system.specialization",
          "system.details.leaderId",
          "system.summonerId",
          "system.spiritType",
          "system.spiritForm",
        ].includes(key)
      )
    )
      continue;
    const actual = foundry.utils.getProperty(source, key);
    if (actual === expected) continue;
    if (typeof actual === "string" && actual.trim() && Number(actual) === expected) continue;
    return key;
  }
  return null;
}

// A canceled update may resolve without a document. For numeric resource edits,
// verify the live values as well so a rejected spend cannot grant dice or goods.
export async function sr2WriteValues(actor, patch, label, options) {
  // Pre-update hooks can expand dotted paths and add other derived changes.
  const requested = Object.entries(patch);
  const matches = () =>
    requested.every(([key, expected]) => foundry.utils.getProperty(actor, key) === expected);
  try {
    if (!sr2IsCurrentActor(actor)) {
      sr2AuditIssue(actor, label, "Token changed. Reopen the sheet before retrying.");
      return false;
    }
    if (matches() && !sourceMismatch(actor, requested)) return true;
    const saved = options ? await actor.update(patch, options) : await actor.update(patch);
    const mismatch = sourceMismatch(actor, requested);
    if (saved && sr2IsCurrentActor(actor) && matches() && !mismatch) return true;
    sr2AuditIssue(
      actor,
      label,
      mismatch
        ? `Source differs for ${mismatch}. Check the current values.`
        : "Update unconfirmed. Check the current values.",
    );
    return false;
  } catch (error) {
    sr2AuditIssue(actor, label, "Update failed. Check the current values.");
    throw error;
  }
}

// Foundry can normalize form values (for example HTML). A successful update
// returns a document. For a no-op, compare only the submitted source fields.
export async function sr2SaveSheetFields(actor, document, patch) {
  const requested = Object.entries(patch);
  if (!requested.length) return true;
  let reason = "Review the edited fields before closing.";
  const isCurrent = () =>
    sr2IsCurrentActor(actor) &&
    (document === actor ||
      !document?.id ||
      !actor.items?.get ||
      actor.items.get(document.id) === document);
  try {
    if (!document || !isCurrent()) throw new Error("The edited document changed");
    const saved = await document.update(patch);
    if (!isCurrent()) throw new Error("The document changed during the save");
    const mismatch = sourceMismatch(document, requested);
    if (mismatch) {
      reason = `Source differs for ${mismatch}. Review before closing.`;
      throw new Error(reason);
    }
    if (saved) return true;
    const source = document._source ?? document.toObject?.(true) ?? document;
    const matches = requested.every(([key, expected]) => {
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
  sr2AuditIssue(actor, "Sheet save unconfirmed", reason);
  ui.notifications.error(
    "The sheet change was not confirmed. Check the edited fields before closing.",
  );
  return false;
}

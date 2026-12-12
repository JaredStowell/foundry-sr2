import { sr2ProgramPatch } from "../rules/matrix-rigging.js";
import { sr2DeckChangeError, sr2AcceptDeckChange } from "../rules/deck-limits.js";
import { sr2IsCurrentActor, sr2QueueActorEdit, sr2SaveSheetFields } from "./document-writes.js";

// Called inside the owner's edit queue by both the item and deck sheets.
export function sr2SaveProgram(owner, program, edits) {
  const patch = sr2ProgramPatch(program?.system ?? {}, edits);
  const error = sr2DeckChangeError(owner, { edits: [{ _id: program?.id, ...patch }] });
  if (!sr2AcceptDeckChange(error)) return false;
  return sr2SaveSheetFields(owner, program, patch);
}

export function sr2AddProgram(deck, data) {
  return sr2QueueActorEdit(deck, async () => {
    if (!sr2IsCurrentActor(deck)) {
      ui.notifications.warn("The deck token changed. Reopen the sheet.");
      return null;
    }
    if (!sr2AcceptDeckChange(sr2DeckChangeError(deck, { additions: [data] }))) return null;
    const [created] = await deck.createEmbeddedDocuments("Item", [data]);
    return created ?? null;
  });
}

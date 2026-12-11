import { sr2QueueActorEdit, sr2WriteValues } from "./document-writes.js";

// Both sheets used to copy the displayed damage into the Repair All button.
// Resolve the amount against the correct actor at the time the edit runs.
export function sr2RepairDamage(actor, path, amount) {
  return sr2QueueActorEdit(actor, async () => {
    const current = Number(foundry.utils.getProperty(actor, path));
    if (!Number.isFinite(current) || current <= 0) return false;
    const repaired =
      amount === "all" ? current : Math.min(current, Math.max(1, parseInt(amount, 10) || 1));
    try {
      if (await sr2WriteValues(actor, { [path]: current - repaired }, "Repair damage")) {
        ui.notifications.info(`Repaired ${repaired} point${repaired === 1 ? "" : "s"} of damage.`);
        return true;
      }
    } catch (error) {
      console.warn("SR2E | Could not repair damage", error);
    }
    ui.notifications.error("Repair unconfirmed. Check the current damage before retrying.");
    return false;
  });
}

import {
  sr2ComputeInstalledBiowareIndex,
  sr2EssenceSummary,
} from "../rules/augmentation-effects.js";
import { sr2EscapeHtml } from "../utils/html.js";
import { sr2IsCurrentActor, sr2QueueActorEdit, sr2SaveSheetFields } from "./document-writes.js";

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function installation(actor, item, installing) {
  const cyber = item.type === "cyberware";
  const label = cyber ? "Essence" : "Bio Index";
  const cost = round(Math.max(0, Number(cyber ? item.system.essence : item.system.bioIndex) || 0));
  const essence = actor.system.attributes.essence;
  const derived = sr2EssenceSummary(essence, actor.items).current;
  const current = Math.min(derived, Number(essence.value ?? derived));
  const available = cyber
    ? current
    : Math.floor(current) -
      sr2ComputeInstalledBiowareIndex(actor.items, { excludeItemId: item.id });
  const remaining = round(available + (installing ? -cost : cost));
  let error;
  if (installing && remaining < (cyber ? 0.1 : 0)) {
    error = cyber
      ? `Essence cost (${cost}) would reduce your Essence below 0.1.`
      : `Bio Index cost (${cost}) exceeds available capacity.`;
  }
  return { label, cost, available, remaining, error };
}

export async function sr2ToggleInstallation(sheet, event, type) {
  event.preventDefault();
  const input = event.currentTarget;
  const actor = sheet.actor;
  const id = input.dataset.itemId;
  const item = actor.items.get(id);
  const installing = Boolean(input.checked);
  if (item?.type !== type || !sr2IsCurrentActor(actor)) {
    input.checked = Boolean(item?.system?.installed);
    ui.notifications.warn("The item or token changed. Reopen the sheet.");
    return false;
  }
  if (Boolean(item.system.installed) === installing) return true;
  const name = sr2EscapeHtml(item.name);
  const quote = installation(actor, item, installing);
  input.disabled = true;
  try {
    if (quote.error) {
      ui.notifications.error(`Cannot install ${name}. ${quote.error}`);
      return false;
    }
    // Never hold the actor queue (or another player's turn) during a prompt.
    if (!installing || quote.cost >= 1) {
      const confirmed = await Dialog.confirm({
        title: `${type === "cyberware" ? "Cyberware" : "Bioware"} ${installing ? "Installation" : "Removal"}`,
        content: `<p>${installing ? "Install" : "Remove"} <strong>${name}</strong>?</p>
          <p>Available ${quote.label} will change from ${quote.available.toFixed(2)} to ${quote.remaining.toFixed(2)}.</p>`,
        yes: () => true,
        no: () => false,
        defaultYes: false,
      });
      if (!confirmed) return false;
    }
    return await sr2QueueActorEdit(actor, async () => {
      if (!sr2IsCurrentActor(actor) || actor.items.get(id) !== item) {
        ui.notifications.warn("The item or token changed. Reopen the sheet.");
        return false;
      }
      if (Boolean(item.system.installed) === installing) return true;
      const live = installation(actor, item, installing);
      if (live.error || live.cost !== quote.cost) {
        ui.notifications.error(live.error || "The cost changed. Review the item and try again.");
        return false;
      }
      if (
        !(await sr2SaveSheetFields(actor, item, { "system.installed": installing })) ||
        item.system.installed !== installing
      )
        return false;
      ui.notifications.info(`${name} ${installing ? "installed" : "removed"}.`);
      sheet.render(false);
      return true;
    });
  } catch (error) {
    console.warn("SR2E | Installation update unconfirmed", error);
    ui.notifications.error("Check the installation and actor totals before retrying.");
    return false;
  } finally {
    input.checked = Boolean(actor.items.get(id)?.system.installed);
    input.disabled = false;
  }
}

import { sr2AddProgram } from "./deck-actions.js";
import { sr2IsCurrentActor, sr2QueueActorEdit } from "./document-writes.js";
import { sr2EscapeHtml } from "../utils/html.js";
import { sr2AuditIssue } from "../audit/history.js";

const creating = new WeakSet();
const deleting = new WeakSet();

export function sr2IsOwnItemDrop(actor, event) {
  const data = TextEditor.getDragEventData(event);
  const uuid = data?.uuid ?? data?.data?.uuid;
  if (data?.type !== "Item" || !actor?.uuid || !uuid?.startsWith(`${actor.uuid}.Item.`))
    return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}

export async function sr2CreateOwnedItem(sheet, event) {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  if (creating.has(button)) return;
  const { type, name, ...system } = button.dataset;
  if (!type) return;
  const data = { name: name || `New ${type[0].toUpperCase()}${type.slice(1)}`, type, system };
  const actor = sheet.actor;
  creating.add(button);
  button.setAttribute("aria-disabled", "true");
  try {
    const created =
      type === "program"
        ? await sr2AddProgram(actor, data)
        : await sr2QueueActorEdit(actor, async () => {
            if (!sr2IsCurrentActor(actor)) return null;
            const [item] = await actor.createEmbeddedDocuments("Item", [data]);
            return item;
          });
    if (!created || !sr2IsCurrentActor(actor)) {
      ui.notifications.warn("Could not confirm the new item. Check the inventory.");
      return null;
    }
    await sheet.render(false);
    return created;
  } catch (error) {
    console.warn("SR2E | Item creation unconfirmed", error);
    ui.notifications.error("Check the inventory before adding the item again.");
    return null;
  } finally {
    creating.delete(button);
    button.removeAttribute("aria-disabled");
  }
}

export async function sr2DeleteOwnedItem(actor, event) {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  const id = button.dataset.itemId || button.closest("[data-item-id]")?.dataset.itemId;
  const item = actor.items.get(id);
  if (!item || !sr2IsCurrentActor(actor)) {
    ui.notifications.warn("That item has changed. Reopen the sheet.");
    return false;
  }
  if (deleting.has(item)) return false;
  deleting.add(item);
  try {
    const confirmed = await Dialog.confirm({
      title: "Delete item",
      content: `<p>Delete <strong>${sr2EscapeHtml(item.name)}</strong> from ${sr2EscapeHtml(actor.name)}?</p>`,
      yes: () => true,
      no: () => false,
      defaultYes: false,
    });
    if (!confirmed) return false;
    const removed = await sr2QueueActorEdit(actor, async () => {
      if (!sr2IsCurrentActor(actor) || actor.items.get(id) !== item) return false;
      await item.delete();
      return sr2IsCurrentActor(actor) && !actor.items.get(id);
    });
    if (removed) {
      ui.notifications.info(`Deleted ${sr2EscapeHtml(item.name)}.`);
      return true;
    }
  } catch (error) {
    console.warn("SR2E | Item deletion unconfirmed", error);
  } finally {
    deleting.delete(item);
  }
  sr2AuditIssue(actor, "Deletion unconfirmed", "Check the inventory before retrying.");
  ui.notifications.warn("Could not confirm deletion. Check the inventory before retrying.");
  return false;
}

// Keep existing totems until the replacement exists. Change all selection
// flags in one embedded document update so there is no unselected interval.
export function sr2SelectTotem(actor, data) {
  return sr2QueueActorEdit(actor, async () => {
    if (!sr2IsCurrentActor(actor)) return null;
    const name = String(data.name ?? "")
      .trim()
      .toLowerCase();
    const matches = (item) => item.type === "totem" && item.name.trim().toLowerCase() === name;
    const existing = actor.items.find(matches);
    const item = existing ?? (await actor.createEmbeddedDocuments("Item", [data]))?.[0];
    if (!item || !sr2IsCurrentActor(actor) || !actor.items.get(item.id)) return null;
    const updates = actor.items
      .filter(
        (other) =>
          other.type === "totem" && Boolean(other.system.isSelected) !== (item.id === other.id),
      )
      .map((other) => ({ _id: other.id, "system.isSelected": item.id === other.id }));
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
    const selected = actor.items.filter(
      (other) => other.type === "totem" && other.system.isSelected,
    );
    if (sr2IsCurrentActor(actor) && selected.length === 1 && selected[0].id === item.id)
      return item;
    sr2AuditIssue(actor, "Totem selection unconfirmed", "Review the Magic tab before retrying.");
    return null;
  });
}

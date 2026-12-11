import {
  sr2ComputeContactLevelSummary,
  sr2ComputeCreationNuyenBudgetBreakdown,
} from "../sr2-rules.js";
import { sr2GetSystemSetting } from "./actor-sheet-helpers.js";
import { sr2IsCurrentActor, sr2QueueActorEdit, sr2WriteValues } from "./document-writes.js";
import { sr2AuditIssue } from "../audit/history.js";

export function sr2Buyer(recipient) {
  const leaderId = recipient?.system?.details?.leaderId;
  return leaderId ? game.actors?.get(leaderId) : recipient;
}

export function sr2UsesCreationFunds(actor) {
  return (
    Number(actor?.system?.creation?.startingNuyen) > 0 && !actor.system.creation.resourcesFinalized
  );
}

const identity = (actor) => actor.uuid ?? `Actor.${actor.id}`;
const nuyen = (actor) => Number(actor?.system?.resources?.nuyen) || 0;

// The purchased items themselves carry the attribution. No parallel running
// balance, and no charges for pre-existing kit, duplicates or unrelated gear.
export function sr2FundedItems(buyer) {
  if (!sr2UsesCreationFunds(buyer) || buyer.type !== "character" || buyer.isToken) return [];
  const funded = [];
  const collect = (items, owner) => {
    for (const item of items ?? []) {
      const purchase = item?.flags?.shadowrun2e?.creationPurchase;
      if (purchase?.buyer === buyer.id && purchase.recipient === owner) funded.push(item);
    }
  };
  for (const actor of game.actors?.filter?.((a) => a.type === "follower" || a.type === "contact") ??
    []) {
    collect(actor.items, identity(actor));
  }
  // Synthetic inventories live on the token delta. Do not materialize every
  // token actor or count inherited gear from the base actor a second time.
  for (const scene of game.scenes?.contents ?? []) {
    for (const token of scene.tokens ?? []) {
      if (token.actorLink || !token.delta?.items?.size) continue;
      collect(token.delta.items, token.uuid);
    }
  }
  return funded;
}

export function sr2PurchaseFunds(actor, allowCreation = true) {
  if (!allowCreation || !sr2UsesCreationFunds(actor)) return { mode: "nuyen", value: nuyen(actor) };
  const levels = Boolean(sr2GetSystemSetting("contactLevels", false));
  const options = {
    disableBuddies: levels || Boolean(sr2GetSystemSetting("disableBuddies", false)),
    fundedItems: sr2FundedItems(actor),
  };
  if (levels && actor.type === "character") {
    const contacts = game.actors.filter(
      (a) => a.type === "contact" && a.system?.details?.leaderId === actor.id,
    );
    options.contactLevelsSummary = sr2ComputeContactLevelSummary(
      contacts.map((a) => ({
        id: a.id,
        sort: Number(a.sort) || 0,
        contactLevel: a.system.details.contactLevel,
      })),
      Number(actor.system?.attributes?.charisma?.value) || 0,
    );
  }
  const budget = sr2ComputeCreationNuyenBudgetBreakdown(actor.system, actor.items, options);
  return { mode: "creation", value: budget.remainingNuyen };
}

// Refresh an open payer sheet once per batch of changes to sponsored gear.
// Only the item carries its cost. A later quantity edit or deletion changes
// the same calculation used during creation and at finalization.
export function registerPurchaseHooks() {
  const pending = new Set();
  const refresh = (item) => {
    const id = item.flags?.shadowrun2e?.creationPurchase?.buyer;
    if (!id || pending.has(id)) return;
    const actor = game.actors.get(id);
    if (!sr2UsesCreationFunds(actor) || !actor.isOwner) return;
    pending.add(id);
    queueMicrotask(() => {
      pending.delete(id);
      if (actor.sheet?.rendered) actor.sheet.render(false);
    });
  };
  for (const event of ["createItem", "updateItem", "deleteItem"]) Hooks.on(event, refresh);
}

// Share the payer's queue between browser purchases, follower kits and edits.
export async function sr2Purchase({
  recipient,
  total,
  create,
  quantity = 1,
  allowCreation = true,
  allowOverBudget = false,
}) {
  const buyer = sr2Buyer(recipient);
  const fail = (message, { recorded = false } = {}) => {
    ui.notifications.error(message);
    if (buyer && !recorded) sr2AuditIssue(buyer, "Purchase incomplete", message);
    return null;
  };
  if (!buyer) return fail("The linked buyer is unavailable. Check the leader before purchasing.");
  if (!Number.isFinite(total) || total < 0) return fail("Check the purchase total.");
  const initialMode = allowCreation && sr2UsesCreationFunds(buyer) ? "creation" : "nuyen";
  return sr2QueueActorEdit(buyer, async () => {
    const current = () => sr2IsCurrentActor(recipient) && buyer === sr2Buyer(recipient);
    if (!current()) {
      return fail("The buyer or token changed. Reopen the purchase window.");
    }
    if (buyer.isOwner === false || recipient.isOwner === false) {
      return fail("The buyer and recipient must be editable to complete a purchase.");
    }
    const { mode, value } = sr2PurchaseFunds(buyer, allowCreation);
    const creation = mode === "creation";
    if (initialMode !== mode)
      return fail("The source of funds changed. Review the purchase again.");
    if (total > value && !(creation && allowOverBudget)) {
      ui.notifications.warn(
        creation ? "Not enough creation funds." : "Not enough nuyen for that purchase.",
      );
      return null;
    }
    if (!creation && total > 0) {
      try {
        const saved = await sr2WriteValues(
          buyer,
          { "system.resources.nuyen": value - total },
          "Purchase debit",
        );
        if (!saved)
          return fail("Payment unconfirmed. No items added. Check the buyer's cash.", {
            recorded: true,
          });
      } catch {
        return fail("Failed to deduct nuyen for purchase.", { recorded: true });
      }
    }
    const funding =
      creation && buyer !== recipient
        ? {
            buyer: buyer.id,
            recipient: recipient.isToken ? recipient.token.uuid : identity(recipient),
          }
        : null;
    let items;
    // The payer's update can finish after the recipient was removed or relinked.
    // In that case follow the empty-order refund path without creating any items.
    const recipientChanged = !current();
    if (!recipientChanged) {
      try {
        items = await create(funding);
      } catch (error) {
        console.error("SR2E | Item creation failed", error);
      }
    }
    if (items?.length === quantity) return mode;
    if (items?.length)
      return fail("Only part of the order was added. Review the items and balance with the GM.");
    if (!creation && total > 0) {
      try {
        const refunded = await sr2WriteValues(
          buyer,
          { "system.resources.nuyen": nuyen(buyer) + total },
          "Purchase refund",
        );
        if (!refunded)
          return fail("Refund unconfirmed. Check the buyer's cash before retrying.", {
            recorded: true,
          });
      } catch {
        return fail("Refund failed. Check the buyer's cash before retrying.", { recorded: true });
      }
    }
    return fail(
      recipientChanged
        ? "The buyer or token changed. Reopen the purchase window."
        : "Failed to add item to character",
    );
  });
}

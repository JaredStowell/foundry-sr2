/**
 * Shadowrun 2E Hotbar Macro functionality
 */
import {
  sr2BuildItemMacroCommand,
  sr2ExecuteActorItemAction,
  sr2GetDefaultActionTypeForItem,
} from "./actions/item-actions.js";

import { sr2LogDebug } from "./utils/logger.js";

async function resolveItem(uuid) {
  if (!uuid) return null;
  try {
    return await (foundry.utils.fromUuid ?? globalThis.fromUuid)(uuid);
  } catch {
    return null;
  }
}

/**
 * Create a macro when an item is dropped on the hotbar
 */
export async function createItemMacro(data, slot) {
  // Validate the drop data
  if (data.type !== "Item") return;

  const item = await resolveItem(data.uuid);
  if (!item) {
    ui.notifications.warn("Could not find the item for this macro");
    return;
  }

  const actor = item.parent;
  if (!actor) {
    ui.notifications.warn("This item must be owned by an actor to create a macro");
    return;
  }

  // Create the macro command based on item type
  const itemUuid = actor.isToken ? item.uuid : null;
  if (actor.isToken && (!itemUuid || itemUuid !== data.uuid)) {
    ui.notifications.warn("The token changed. Drag the item from its sheet again.");
    return;
  }
  const build = (action) => sr2BuildItemMacroCommand(actor.id, item.id, action, itemUuid);
  let command = "";
  let macroName = "";

  switch (item.type) {
    case "weapon":
      macroName = `${item.name} (Attack)`;
      command = `// Shadowrun 2E Weapon Attack Macro
${build("attack")}`;
      break;

    case "spell":
      macroName = `${item.name} (Cast)`;
      command = `// Shadowrun 2E Spell Casting Macro
${build("cast")}`;
      break;

    case "skill":
      macroName = `${item.name} (Roll)`;
      command = `// Shadowrun 2E Skill Roll Macro
${build("base")}`;
      break;

    case "adeptpower":
      macroName = `${item.name} (Activate)`;
      command = `// Shadowrun 2E Adept Power Macro
${build("activate")}`;
      break;

    default:
      macroName = `${item.name}`;
      command = `// Shadowrun 2E Item Macro
${build("use")}`;
      break;
  }

  // Create the macro
  const macro = await Macro.create({
    name: macroName,
    type: "script",
    img: item.img,
    command: command,
    flags: {
      shadowrun2e: {
        itemId: item.id,
        actorId: actor.id,
        itemType: item.type,
        ...(itemUuid ? { itemUuid } : {}),
      },
    },
  });

  // Assign the macro to the hotbar slot
  if (!macro) return;
  await game.user.assignHotbarMacro(macro, slot);

  ui.notifications.info(`Created macro for ${item.name}`);
}

/**
 * Handle hotbar drop events
 */
Hooks.on("hotbarDrop", (bar, data, slot) => {
  if (data.type === "Item") {
    createItemMacro(data, slot);
    return false; // Prevent default behavior
  }
});

/**
 * Execute a Shadowrun 2E item macro
 */
window.executeSR2Macro = async function (actorId, itemId, actionType = "default", itemUuid) {
  let actor, item;
  if (itemUuid) {
    item = await resolveItem(itemUuid);
    actor = item?.parent;
    if (
      !actor?.isToken ||
      actor.id !== actorId ||
      item.id !== itemId ||
      item.uuid !== itemUuid ||
      actor.items.get(itemId) !== item
    ) {
      ui.notifications.error(
        "The original token or item changed. Drag the item to the hotbar again.",
      );
      return;
    }
  } else {
    // Legacy three-argument macros only captured the world actor.
    actor = game.actors.get(actorId);
    item = actor?.items.get(itemId);
  }

  if (!actor) {
    ui.notifications.error("Actor not found for this macro");
    return;
  }

  if (!item) {
    ui.notifications.error("Item not found on actor");
    return;
  }

  sr2LogDebug("Executing item macro", { type: item.type, actionType });

  const result = await sr2ExecuteActorItemAction(
    actor,
    item,
    actionType === "default" ? sr2GetDefaultActionTypeForItem(item.type) : actionType,
  );
  if (!result.ok && result.reason === "no-handler") {
    ui.notifications.warn(`No runnable action available for ${item.name}.`);
  }
};

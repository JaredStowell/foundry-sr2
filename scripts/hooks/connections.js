import { sr2ControllerId } from "../actor/connections.js";

const installed = new WeakSet();

// Track only the previous ID for invalidation. Every displayed row and budget
// comes from the live child actor. A transfer must refresh both open sheets.
export function registerConnectionHooks() {
  if (installed.has(Hooks)) return;
  installed.add(Hooks);
  const previous = new Map();
  const pending = new Set();
  const refresh = (id) => {
    if (!id || pending.has(id)) return;
    pending.add(id);
    queueMicrotask(() => {
      pending.delete(id);
      game.actors?.get(id)?.render?.(false);
      for (const token of globalThis.canvas?.tokens?.placeables ?? []) {
        if (token.actor?.isToken && token.actor.id === id) token.actor.render?.(false);
      }
    });
  };
  Hooks.once("ready", () => {
    for (const actor of game.actors?.contents ?? []) {
      const id = sr2ControllerId(actor);
      if (id) previous.set(actor.id, id);
    }
  });
  for (const event of ["createActor", "updateActor", "deleteActor"]) {
    Hooks.on(event, (actor, changes = {}) => {
      if (
        actor.isToken ||
        actor.pack ||
        !["character", "contact", "follower", "spirit", "critter"].includes(actor.type)
      )
        return;
      const id = sr2ControllerId(actor);
      const before = previous.get(actor.id);
      if (id && event !== "deleteActor") previous.set(actor.id, id);
      else previous.delete(actor.id);
      const renamed =
        event !== "updateActor" || changes.name !== undefined || Boolean(changes.ownership);
      if (
        renamed ||
        id !== before ||
        changes.sort !== undefined ||
        [
          "system.services",
          "system.attributes.force.value",
          "system.details.contactLevel",
          "system.details.archetype",
        ].some(
          (key) =>
            Object.hasOwn(changes, key) || foundry.utils.getProperty(changes, key) !== undefined,
        )
      ) {
        refresh(before);
        refresh(id);
      }
      if (renamed && !["spirit", "critter"].includes(actor.type)) {
        for (const [child, controller] of previous) if (controller === actor.id) refresh(child);
      }
    });
  }
}

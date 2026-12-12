// Actors prepare before the world collection is complete. Refresh dependent
// actors once at ready, and only on relevant deck edits thereafter. No writes.
const installed = new WeakSet();

function refreshOperators(deck, includeWorld = true) {
  const actors = new Set(
    includeWorld ? (game.actors?.contents ?? game.actors?.values?.() ?? []) : [],
  );
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) {
    if (token.actor?.isToken) actors.add(token.actor);
  }
  for (const actor of actors) {
    const id = actor.system?.operation?.deckId;
    if (!id || (deck && id !== deck.id)) continue;
    actor.reset();
    actor.render?.(false);
    Hooks.callAll?.("sr2OperationChanged", actor);
  }
}

export function registerOperationHooks() {
  if (installed.has(Hooks)) return;
  installed.add(Hooks);
  Hooks.once("ready", () => refreshOperators());
  Hooks.on("canvasReady", () => refreshOperators(null, false));
  for (const event of ["createActor", "deleteActor", "updateActor"]) {
    Hooks.on(event, (actor, changes) => {
      if (actor.type !== "cyberdeck" || actor.pack || actor.isToken) return;
      if (
        event === "updateActor" &&
        changes?.system?.responseIncrease === undefined &&
        changes?.["system.responseIncrease"] === undefined &&
        !changes?.ownership &&
        changes?.name === undefined
      )
        return;
      refreshOperators(actor);
    });
  }
}

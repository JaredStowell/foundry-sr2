const SR2_ACTOR_CREATE_DIALOG_HOOKS_KEY = "__sr2ActorCreateDialogHooksInstalled";

export function registerActorCreateDialogHooks(enhanceActorCreateDialog) {
  if (globalThis[SR2_ACTOR_CREATE_DIALOG_HOOKS_KEY]) return;
  if (typeof enhanceActorCreateDialog !== "function") return;

  globalThis[SR2_ACTOR_CREATE_DIALOG_HOOKS_KEY] = true;
  Hooks.on("renderDialog", enhanceActorCreateDialog);
  Hooks.on("renderDocumentCreateDialog", enhanceActorCreateDialog);
  Hooks.on("renderDocumentCreationDialog", enhanceActorCreateDialog);
  Hooks.on("renderActorCreateDialog", enhanceActorCreateDialog);
}

export function installActorCreateDialogObserver(enhanceActorCreateDialog) {
  if (typeof enhanceActorCreateDialog !== "function") return;

  const key = "__sr2eActorCreateDialogObserver";
  if (globalThis[key]) return;

  const queued = new Set();
  let scheduled = false;
  const scan = () => {
    for (const form of document.querySelectorAll("form")) enhanceActorCreateDialog(null, form);
  };

  // Only inspect added forms and selectors. Typing, rolls and sheet rerenders
  // should not scan every open form in the world on every DOM mutation.
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches("form")) queued.add(node);
        const selector = 'select[name="type"]';
        const select = node.closest(selector);
        if (select?.form) queued.add(select.form);
        for (const field of node.querySelectorAll(selector)) if (field.form) queued.add(field.form);
      }
    }
    if (!queued.size || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      for (const form of queued) if (form.isConnected) enhanceActorCreateDialog(null, form);
      queued.clear();
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
  globalThis[key] = observer;

  scan();
}

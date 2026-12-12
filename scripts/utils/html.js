const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// Escape text interpolated into hand-built Foundry dialogs and chat cards.
export function sr2EscapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => escapes[character]);
}

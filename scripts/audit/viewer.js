import { sr2ReadAuditLog, sr2WatchAuditLog } from "./history.js";

const PAGE_SIZE = 25;
const icons = {
  Rolls: "dice-d6",
  Pools: "layer-group",
  Damage: "heart-pulse",
  Resources: "coins",
  Items: "box",
  Characters: "user",
  Tokens: "location-dot",
  Combat: "stopwatch",
  Actions: "bolt",
  Issues: "triangle-exclamation",
};
const clock = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function renderEvent(row) {
  const entry = element("details", "", "sr2-event");
  entry.dataset.key = row.id;
  entry.dataset.kind = row.kind;
  const summary = element("summary");
  const timestamp = new Date(row.time);
  const time = element("time", clock.format(timestamp));
  time.dateTime = timestamp.toISOString();
  time.append(element("small", date.format(timestamp)));
  const badge = element("span", row.kind, "sr2-event-kind");
  badge.prepend(element("i", "", "fas fa-" + (icons[row.kind] ?? "circle")));
  const subject = element("span", row.subject);
  subject.append(element("small", row.user));
  const action = element("span", row.title, "sr2-event-title");
  action.append(element("small", row.summary));
  summary.append(time, badge, subject, action, element("i", "", "fas fa-chevron-right"));
  const detail = element("div", "", "sr2-event-details");
  const identifiers = new Set([row.actorUuid, row.tokenUuid, row.documentUuid].filter(Boolean));
  if (row.actorUuid) {
    detail.append(
      element("div", row.actorUuid.startsWith("Scene.") ? "Unlinked token actor" : "World actor"),
    );
  }
  for (const line of row.details) detail.append(element("div", line));
  for (const id of identifiers) detail.append(element("code", id));
  entry.append(summary, detail);
  return entry;
}

function choices(select, entries, selected) {
  select.length = 1;
  for (const [value, name] of entries) {
    const option = element("option", name);
    option.value = value;
    select.append(option);
  }
  select.value = entries.has(selected) ? selected : "";
}

// A v14 settings submenu accepts FormApplication or ApplicationV2. The filters
// are local to the viewer and must never submit a settings or document change.
export class SR2AuditLog extends FormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "sr2-audit-log",
      title: "Shadowrun 2E · Audit Log",
      template: "systems/shadowrun2e/templates/apps/audit-log.html",
      classes: ["shadowrun2e", "sr2-audit-window"],
      width: 890,
      height: 610,
      resizable: true,
      closeOnSubmit: false,
      submitOnClose: false,
      submitOnChange: false,
    });
  }

  getData() {
    return { isGM: game.user.isGM, kinds: Object.keys(icons) };
  }

  async _updateObject() {
    // Pressing Enter in a search field has no persistent effect.
  }

  readLog() {
    return sr2ReadAuditLog();
  }

  activateListeners(html) {
    super.activateListeners(html);
    this._stopWatching();
    const root = html[0];
    const find = (selector) => root.querySelector(selector);
    const list = find(".sr2-event-list");
    const search = find('[name="search"]');
    const actor = find('[name="actor"]');
    const user = find('[name="user"]');
    const category = find('[name="category"]');
    const download = find('[data-log="export"]');
    const newer = find('[data-log="newer"]');
    const older = find('[data-log="older"]');
    let page = 0;
    let all = [];
    const filter = (rows) => {
      const needle = search.value.trim().toLowerCase();
      return rows.filter(
        (row) =>
          (!actor.value || row.actorUuid === actor.value) &&
          (!user.value || row.userId === user.value) &&
          (!category.value || row.kind === category.value) &&
          (!needle ||
            [
              row.title,
              row.kind,
              row.user,
              row.subject,
              row.summary,
              row.actorUuid,
              row.tokenUuid,
              row.documentUuid,
              ...row.details,
            ]
              .join(" ")
              .toLowerCase()
              .includes(needle)),
      );
    };

    const draw = (resetScroll = false) => {
      const matches = filter(all);
      page = Math.min(page, Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1));
      const start = page * PAGE_SIZE;
      const expanded = new Set(
        Array.from(list.querySelectorAll("details[open]"), (el) => el.dataset.key),
      );
      list.replaceChildren(
        ...matches.slice(start, start + PAGE_SIZE).map((row) => {
          const node = renderEvent(row);
          node.open = expanded.has(row.id);
          return node;
        }),
      );
      if (resetScroll) list.scrollTop = 0;
      const empty = find(".sr2-log-empty");
      empty.hidden = matches.length > 0;
      empty.textContent = all.length
        ? "No matches. Try clearing the filters."
        : "Roll dice or make a change to start the log.";
      newer.disabled = page === 0;
      older.disabled = start + PAGE_SIZE >= matches.length;
      download.disabled = !matches.length;
      find(".sr2-log-count").textContent = matches.length
        ? `${start + 1}–${Math.min(start + PAGE_SIZE, matches.length)} of ${matches.length}`
        : "0 entries";
    };
    const refresh = () => {
      const { rows, status } = this.readLog();
      all = rows;
      find(".sr2-log-storage").textContent = status;
      const actors = new Map();
      const users = new Map();
      for (const row of rows) {
        if (row.actorUuid && !actors.has(row.actorUuid)) {
          const origin = row.actorUuid.startsWith("Scene.")
            ? ` · Token ${row.actorUuid.split(".")[3]}`
            : "";
          actors.set(row.actorUuid, row.subject + origin);
        }
        if (row.userId) users.set(row.userId, row.user);
      }
      const selected = actor.value || this.initialActor;
      if (selected && !actors.has(selected)) actors.set(selected, "Selected actor");
      choices(actor, actors, selected);
      this.initialActor = null;
      choices(user, users, user.value);
      draw();
    };
    const resetPage = () => {
      page = 0;
      draw(true);
    };
    search.addEventListener("input", resetPage);
    for (const select of [user, actor, category]) select.addEventListener("change", resetPage);
    find('[data-log="clear"]').addEventListener("click", () => {
      search.value = actor.value = user.value = category.value = "";
      resetPage();
    });
    newer.addEventListener("click", () => {
      page--;
      draw(true);
    });
    older.addEventListener("click", () => {
      page++;
      draw(true);
    });
    download.addEventListener("click", () => {
      const entries = filter(this.readLog().rows);
      if (!entries.length) return;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" }),
      );
      const link = element("a");
      link.href = url;
      link.download = `sr2-audit-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    this._unsubscribe = sr2WatchAuditLog(() => {
      if (!this._refreshTimer)
        this._refreshTimer = setTimeout(() => {
          this._refreshTimer = null;
          refresh();
        }, 100);
    });
    refresh();
  }

  _stopWatching() {
    clearTimeout(this._refreshTimer);
    this._refreshTimer = null;
    this._unsubscribe?.();
    this._unsubscribe = null;
  }

  async close(options) {
    this._stopWatching();
    return super.close(options);
  }
}

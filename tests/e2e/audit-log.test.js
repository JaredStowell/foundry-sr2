import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import Handlebars from "handlebars";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SR2AuditLog } from "../../scripts/audit/viewer.js";

const template = Handlebars.compile(readFileSync("templates/apps/audit-log.html", "utf8"));
let dom, log, events;
const find = (selector) => document.querySelector(selector);
const entries = () => Array.from(document.querySelectorAll(".sr2-event"));
const choose = (name, value) => {
  const input = find(`[name="${name}"]`);
  input.value = value;
  input.dispatchEvent(new dom.window.Event(name === "search" ? "input" : "change"));
};

beforeEach(() => {
  dom = new JSDOM("<!doctype html><body></body>");
  vi.stubGlobal("document", dom.window.document);
  log = new SR2AuditLog();
  events = Array.from({ length: 28 }, (_, index) => ({
    id: String(index),
    time: Date.now() - index * 1000,
    subject: "Raven",
    user: index === 0 ? "GM" : "Sam",
    userId: index === 0 ? "gm" : "player",
    title: "Roll " + index,
    summary: "TN 4",
    kind: index === 0 ? "Pools" : "Rolls",
    actorUuid: index === 0 ? "Scene.s.Token.t.Actor.raven" : "Actor.raven",
    details: ["Dice 1, 2, 3"],
  }));
  log.readLog = () => ({ rows: events, status: "Session only" });
  document.body.innerHTML = template(log.getData());
});

afterEach(async () => {
  await log.close();
  dom.window.close();
  vi.unstubAllGlobals();
});

describe("audit log controls", () => {
  it("keeps identical names on distinct actor UUIDs separate and renders text safely", () => {
    log.initialActor = events[0].actorUuid;
    events[0].title = '<em id="injected">Roll</em>';
    log.activateListeners([document.body]);
    expect(entries()).toHaveLength(1);
    expect(find("#injected")).toBeNull();
    expect(find("summary").textContent).toContain(events[0].title);
    expect(find(".sr2-event-details").textContent).toContain("Unlinked token actor");
    find('[data-log="clear"]').click();
    expect(entries()).toHaveLength(25);
    find('[data-log="older"]').click();
    expect(entries()).toHaveLength(3);
    expect(find('[data-log="older"]').disabled).toBe(true);
    choose("search", "token.t");
    expect(entries()).toHaveLength(1);
    choose("user", "player");
    expect(entries()).toHaveLength(0);
    expect(find(".sr2-log-empty").hidden).toBe(false);
    expect(find('[data-log="export"]').disabled).toBe(true);
  });

  it("opens scoped to an actor even before any history loads", () => {
    log.initialActor = "Actor.unseen";
    log.activateListeners([document.body]);
    expect(entries()).toHaveLength(0);
    expect(find('[name="actor"]').value).toBe("Actor.unseen");
  });

  it("rechecks visibility at export and includes every filtered page", async () => {
    const download = vi
      .spyOn(dom.window.HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const url = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    log.activateListeners([document.body]);
    choose("category", "Rolls");
    expect(entries()).toHaveLength(25);
    events.pop();
    find('[data-log="export"]').click();
    expect(download).toHaveBeenCalledTimes(1);
    const exported = JSON.parse(await url.mock.calls[0][0].text());
    expect(exported).toHaveLength(26);
    expect(exported.every((row) => row.kind === "Rolls" && row.id !== "27")).toBe(true);
  });
});

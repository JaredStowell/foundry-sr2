import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { afterEach, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import jqueryFactory from "jquery";

afterEach(() => vi.unstubAllGlobals());

it("loads the real system entry point, opens the player and GM submenu and logs one /rtn card", async () => {
  // Exercise init in order. An invalid settings menu must not silently leave
  // later registrations, including the chat commands, untested.
  const once = {};
  vi.stubGlobal("Hooks", { ...Hooks, once: (hook, fn) => (once[hook] ??= []).push(fn) });
  vi.stubGlobal("Actor", class {});
  vi.stubGlobal("Item", class {});
  vi.stubGlobal("ActorSheet", class extends FormApplication {});
  vi.stubGlobal("ItemSheet", class extends FormApplication {});
  vi.stubGlobal("CONFIG", { Actor: { sheetClasses: {} }, Item: {}, Combat: {} });
  vi.stubGlobal("Actors", { registerSheet: vi.fn(), unregisterSheet: vi.fn() });
  vi.stubGlobal("Items", { registerSheet: vi.fn(), unregisterSheet: vi.fn() });
  vi.stubGlobal("loadTemplates", vi.fn());
  vi.stubGlobal("Handlebars", Handlebars.create());
  const dom = new JSDOM("<body/>");
  const $ = jqueryFactory(dom.window);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("$", $);
  vi.stubGlobal("jQuery", $);
  const menus = {};
  const commands = {};
  const messages = [];
  vi.stubGlobal("game", {
    user: { id: "owner", name: "Player", isGM: false },
    world: { id: "test" },
    messages: { contents: messages },
    users: new Map([["owner", { name: "Player" }]]),
    settings: {
      register: vi.fn(),
      registerMenu: (namespace, key, options) => {
        expect(namespace).toBe("shadowrun2e");
        // The system uses Foundry v14's legacy FormApplication menu contract.
        expect(options.type.prototype).toBeInstanceOf(FormApplication);
        menus[key] = options;
      },
      get: () => false,
    },
  });
  const toMessage = vi.fn(async (data) => {
    const message = {
      ...data,
      author: game.user,
      id: "one",
      visible: true,
      isContentVisible: true,
      uuid: "ChatMessage.one",
      timestamp: Date.now(),
    };
    messages.push(message);
    return message;
  });
  vi.stubGlobal("foundry", {
    ...foundry,
    applications: { sidebar: { tabs: { ChatLog: { CHAT_COMMANDS: commands } } } },
    dice: {
      Roll: class {
        constructor(formula) {
          this.formula = formula;
        }
        async evaluate() {
          this.dice = [{ results: [3, 4, 5, 6, 1, 1].map((result) => ({ result })) }];
          this.total = 20;
          return this;
        }
        toMessage = toMessage;
      },
    },
  });
  try {
    await import("../../scripts/shadowrun2e.js");
    for (const initialize of once.init) await initialize();
    const actorTypes = Actors.registerSheet.mock.calls.flatMap(([, , options]) => options.types);
    expect(actorTypes.sort()).toEqual([
      "character",
      "contact",
      "critter",
      "cyberdeck",
      "follower",
      "ic",
      "spirit",
      "vehicle",
    ]);
    expect(Actors.registerSheet.mock.calls.every(([, , options]) => options.makeDefault)).toBe(
      true,
    );
    expect(CONFIG.Actor.sheetClasses).toEqual({});
    expect(menus.auditLog.restricted).toBe(false);
    expect(menus.dataImport.restricted).toBe(true);
    expect(menus.characterImport.restricted).toBe(false);
    expect(commands.rtn.isRoll).toBe(true);
    const match = "/rtn 6 4".match(commands.rtn.rgx);
    await commands.rtn.fn("rtn", match, { speaker: { alias: "Raven", actor: "runner" } }, {});
    expect(toMessage).toHaveBeenCalledOnce();
    const Viewer = menus.auditLog.type;
    const template = Handlebars.compile(
      readFileSync(Viewer.defaultOptions.template.replace("systems/shadowrun2e/", ""), "utf8"),
    );
    for (const isGM of [false, true]) {
      game.user.isGM = isGM;
      const app = new Viewer();
      const html = $(template(app.getData()));
      expect(html.is("form")).toBe(true);
      app.activateListeners(html);
      expect(html.find(".sr2-event")).toHaveLength(1);
      expect(html.text()).toContain("/rtn 6d6 4");
      expect(html.text()).toContain("3 successes");
      expect(html.text()).toContain(isGM ? "World changes" : "Your characters");
      html
        .find('[name="search"]')
        .val("different roll")[0]
        .dispatchEvent(new dom.window.Event("input"));
      expect(html.find(".sr2-event")).toHaveLength(0);
      await app.close();
    }
    expect(toMessage).toHaveBeenCalledOnce();
  } finally {
    dom.window.close();
  }
});

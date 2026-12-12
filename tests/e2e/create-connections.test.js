import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Handlebars from "handlebars";
import jqueryFactory from "jquery";
import { JSDOM } from "jsdom";
import { SR2_ACTOR_SYSTEM_DEFAULTS } from "../../scripts/data-models.js";
import { sr2EnhanceActorCreateDialog } from "../../scripts/create-actor-dialog.js";
import { sr2ConnectionChoices } from "../../scripts/actor/connection-templates.js";
import { sr2ControllerId } from "../../scripts/actor/connections.js";
import { sr2OpenConnectionDialog } from "../../scripts/actor/create-connection.js";

let SR2Actor, dom, $, serial, levelRule;
const template = Handlebars.compile(readFileSync("templates/apps/create-connection.html", "utf8"));

beforeAll(async () => {
  globalThis.Actor = class {
    constructor(data) {
      Object.assign(this, structuredClone(data));
      this.system = foundry.utils.mergeObject(
        structuredClone(SR2_ACTOR_SYSTEM_DEFAULTS[this.type]),
        this.system ?? {},
      );
      this.items ??= [];
      this.flags ??= {};
      this.updateSource = vi.fn((patch) => Object.assign(this, structuredClone(patch)));
      this.sheet = { render: vi.fn() };
    }
    toObject() {
      const { name, type, system, flags, items } = this;
      return structuredClone({ name, type, system, flags, items });
    }
    getFlag(scope, key) {
      return this.flags[scope]?.[key];
    }
  };
  ({ SR2Actor } = await import("../../scripts/actor/actor.js"));
});

const create = async (data, options = {}) => {
  const actor = new SR2Actor(data);
  await actor._preCreate(data, options, game.user);
  actor.id = foundry.utils.randomID();
  game.actors.__set(actor);
  return actor;
};

beforeEach(() => {
  serial = 0;
  levelRule = false;
  game.actors.__clear();
  game.settings = { get: (_, key) => key === "contactLevels" && levelRule };
  foundry.utils.randomID = () => String(++serial).padStart(16, "0");
  CONFIG.Actor.documentClass = SR2Actor;
  SR2Actor.create = vi.fn(create);
  SR2Actor.canUserCreate = vi.fn(() => true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      const path = url.replace(/^\/?systems\/shadowrun2e\//, "");
      if (!/^data\/[a-z-]+\.json$/.test(path)) throw new Error(path);
      return { ok: true, json: async () => JSON.parse(readFileSync(path, "utf8")) };
    }),
  );
});

afterEach(() => {
  dom?.window.close();
  dom = null;
  delete foundry.utils.randomID;
  delete CONFIG.Actor.documentClass;
  vi.unstubAllGlobals();
});

function setupUI() {
  dom = new JSDOM("<body></body>");
  $ = jqueryFactory(dom.window);
  vi.stubGlobal("$", $);
  vi.stubGlobal("jQuery", $);
  vi.stubGlobal(
    "renderTemplate",
    vi.fn(async (_, data) => template(data)),
  );
  vi.stubGlobal(
    "Dialog",
    class {
      constructor(data) {
        this.data = data;
      }
      render() {
        this.html = $(this.data.content);
        this.data.render(this.html);
        return this;
      }
      submit() {
        return this.data.buttons.create.callback(this.html);
      }
      close() {
        this.data.close();
      }
    },
  );
}

function leader(id) {
  const actor = { id, isOwner: true, type: "character", name: "Raven <One>", uuid: "Actor." + id };
  game.actors.__set(actor);
  return actor;
}

describe("connection templates", () => {
  it.each([false, true])(
    "prepares every bundled contact and follower, contact levels %s",
    async (enabled) => {
      levelRule = enabled;
      const owner = leader("a");
      for (const type of ["contact", "follower"]) {
        for (const [archetype, preset] of Object.entries(sr2ConnectionChoices(type))) {
          const options = {};
          const actor = await create(
            { name: "My choice", type, system: { details: { archetype, leaderId: owner.id } } },
            options,
          );
          const gang =
            enabled && type === "follower" && ["gangMember", "tribesman"].includes(archetype);
          const limit = (value) => (gang ? Math.min(3, value) : value);
          expect(actor.getFlag("shadowrun2e", type + "BootstrapApplied")).toBe(true);
          expect(actor.updateSource).toHaveBeenCalledOnce();
          expect(actor.system.details.leaderId).toBe("a");
          if (type === "contact") {
            expect(actor.name).toBe("My choice");
            expect(actor.system.biography).toContain(preset.label.toUpperCase());
          } else {
            expect(actor.name).toBe(preset.label + " Follower - Raven <One>");
            expect(options.sr2OfferGear).toBe(!enabled || gang);
          }
          for (const [attribute, value] of Object.entries(preset.attributes ?? {}))
            expect(actor.system.attributes[attribute]?.value, archetype + " " + attribute).toBe(
              limit(value),
            );
          for (const skill of preset.skills ?? []) {
            const match = actor.items.find((item) => item.system.baseSkill === skill.baseSkill);
            expect(match, archetype + " " + skill.baseSkill).toBeDefined();
            expect(match.system.allocatedRating).toBe(
              limit(skill.allocatedRating ?? skill.baseRating),
            );
          }
          expect(actor.items.filter((item) => item.system.isFree)).toHaveLength(2);
          expect(new Set(actor.items.map((item) => item._id)).size).toBe(actor.items.length);
          for (const doc of actor.items) expect(doc._id).toBeTruthy();
          actor.name = "Custom NPC";
          actor.system.attributes.body.value = 18;
          actor.system.biography = "Player notes";
          const copy = await create(actor.toObject());
          expect(copy.toObject()).toEqual(actor.toObject());
          expect(copy.updateSource).not.toHaveBeenCalled();
        }
      }
      expect(fetch.mock.calls.every(([url]) => url.endsWith(".json"))).toBe(true);
    },
  );

  it("retains existing notes and starter items and skips import initialization", async () => {
    const supplied = {
      name: "Named",
      type: "contact",
      system: { details: { archetype: "bartender" }, biography: "Notes" },
      items: [
        {
          _id: "unique",
          type: "skill",
          name: "Custom",
          system: { baseSkill: "Negotiation", baseRating: 9 },
        },
      ],
    };
    const actor = await create(supplied);
    expect(actor.system.biography).toBe("Notes");
    expect(actor.items.filter((item) => item.system.baseSkill === "Negotiation")).toEqual(
      supplied.items,
    );
    const imported = await create(supplied, { sr2CharacterImport: true });
    expect(imported.updateSource).not.toHaveBeenCalled();
    expect(imported.items).toEqual(supplied.items);
  });
});

describe("create from a character", () => {
  beforeEach(setupUI);

  it("creates from two open sheets with identical names and persists the intended links", async () => {
    levelRule = true;
    const a = leader("a"),
      b = leader("b");
    const left = await sr2OpenConnectionDialog(a, "contact");
    const right = await sr2OpenConnectionDialog(b, "spirit");
    expect(left.html.find("one")).toHaveLength(0);
    left.html.find("[name=archetype]").val("bartender").trigger("change");
    left.html.find("[name=name]").val("Jazz");
    left.html.find("[name=level]").val(2);
    right.html.find("[name=spiritType]").val("water");
    right.html.find("[name=spiritForm]").val("astral");
    right.html.find("[name=force]").val(5);
    right.html.find("[name=services]").val(3);
    const [spirit, contact] = await Promise.all([right.submit(), left.submit()]);
    expect(contact.name).toBe("Jazz");
    expect(contact.system.details).toMatchObject({
      archetype: "bartender",
      leaderId: a.id,
      contactLevel: 2,
    });
    expect(spirit.system).toMatchObject({
      summonerId: b.id,
      spiritType: "water",
      spiritForm: "astral",
      attributes: { force: { value: 5 } },
      services: 3,
    });
    expect(spirit.sheet.render).toHaveBeenCalledWith(true);
    expect(contact.sheet.render).toHaveBeenCalledWith(true);
    left.close();
    right.close();
  });

  it("uses a selected gang template and submits a double click only once", async () => {
    const dialog = await sr2OpenConnectionDialog(leader("one"), "follower", "gangMember");
    expect(dialog.html.find("[name=archetype]").val()).toBe("gangMember");
    expect(dialog.html.find("[name=name]").prop("readOnly")).toBe(true);
    const [follower] = await Promise.all([dialog.submit(), dialog.submit()]);
    expect(SR2Actor.create).toHaveBeenCalledOnce();
    expect(sr2ControllerId(follower)).toBe("one");
    expect(follower.system.details.archetype).toBe("gangMember");
  });

  it("rejects denied creation, a replaced controller, and invalid Force without silently adding an actor", async () => {
    const actor = leader("one");
    SR2Actor.canUserCreate.mockReturnValueOnce(false);
    expect(await sr2OpenConnectionDialog(actor, "contact")).toBeUndefined();
    const dialog = await sr2OpenConnectionDialog(actor, "spirit");
    dialog.html.find("[name=force]").val(0);
    await dialog.submit();
    dialog.close();
    const next = await sr2OpenConnectionDialog(actor, "critter");
    leader("one");
    await next.submit();
    expect(SR2Actor.create).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("Reopen"));
  });

  it("keeps player-entered names and submits only fields for the selected directory type", async () => {
    levelRule = true;
    leader("one");
    const types = ["character", "contact", "follower", "vehicle", "cyberdeck", "spirit", "critter"];
    const form = $(
      `<form><input name="name"><select name="type">${types.map((type) => `<option>${type}</option>`).join("")}</select></form>`,
    );
    sr2EnhanceActorCreateDialog(null, form);
    const choose = (type) => form.find('[name="type"]').val(type).trigger("change");
    choose("contact");
    form.find('[name="name"]').val("Rosie").trigger("input");
    form.find(".sr2-leader-select").val("one").trigger("change");
    form.find(".sr2-archetype-select").val("bartender").trigger("change");
    expect(form.find('[name="name"]').val()).toBe("Rosie");
    choose("spirit");
    form.find('[name="system.summonerId"]').val("one");
    expect(form.find('[name="name"]').prop("readOnly")).toBe(false);
    const fields = new dom.window.FormData(form[0]);
    expect(fields.get("system.summonerId")).toBe("one");
    expect(fields.has("system.details.leaderId")).toBe(false);
    expect(fields.has("system.details.contactLevel")).toBe(false);
    choose("contact");
    expect(form.find('[name="name"]').val()).toBe("Rosie");
    expect(new dom.window.FormData(form[0]).has("system.summonerId")).toBe(false);
  });
});

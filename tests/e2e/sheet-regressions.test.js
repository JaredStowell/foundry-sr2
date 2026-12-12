import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import jqueryFactory from "jquery";
import { sr2EnhanceActorCreateDialog } from "../../scripts/create-actor-dialog.js";

let dom;
let $;

beforeEach(() => {
  Hooks.__reset();
  dom = new JSDOM("<!doctype html><body></body>");
  $ = jqueryFactory(dom.window);
  vi.stubGlobal("$", $);
  vi.stubGlobal("jQuery", $);
  game.settings = { get: vi.fn(() => false) };
  game.actors.__clear();
  delete globalThis.__sr2eCreateActorCatalogCache;
});

function saveDocument(changes) {
  for (const [key, value] of Object.entries(changes)) foundry.utils.setProperty(this, key, value);
  for (const listener of Hooks.__get("updateActor")) listener(this, changes);
  return this;
}

function openTestRoll(sheet, count = 4, context = {}) {
  let data, html;
  vi.stubGlobal(
    "Dialog",
    class {
      constructor(config) {
        data = config;
      }
      render() {
        html = $(data.content);
        data.render(html);
      }
    },
  );
  const result = sheet._showTargetNumberDialog(count, "Test", "skill", 4, null, context);
  return {
    html,
    result,
    pick(key, value) {
      html.find(`[name="pool-${key}"]`).prop("checked", true).trigger("change");
      html.find(`[name="pool-${key}-dice"]`).val(value);
    },
    async submit() {
      await data.buttons.roll.callback(html);
      return result;
    },
    close: () => data.close(),
  };
}

afterEach(() => {
  dom.window.close();
  vi.unstubAllGlobals();
});

async function loadSheet(actor) {
  vi.stubGlobal(
    "ActorSheet",
    class {
      constructor(actor) {
        this.actor = this.object = actor;
      }
      _getSubmitData(updateData) {
        return { name: "Stale Name", ...updateData };
      }
    },
  );
  const { SR2ActorSheet } = await import("../../scripts/actor/actor-sheet.js");
  return new SR2ActorSheet(actor);
}

describe("sheet save and reset regressions", () => {
  it("uses the saved skill for a macro or a clean form, and previews a pending allocation", async () => {
    const skill = {
      id: "computer",
      type: "skill",
      name: "Computer",
      system: { baseSkill: "Computer", allocatedRating: 3, baseRating: 3 },
    };
    const actor = { items: new Map([[skill.id, skill]]), system: {} };
    const sheet = await loadSheet(actor);
    sheet._showTargetNumberDialog = vi.fn();
    const { sr2ExecuteActorItemAction } = await import("../../scripts/actions/item-actions.js");
    actor.sheet = sheet;
    await sr2ExecuteActorItemAction(actor, skill);
    const target = {
      dataset: { skillId: skill.id },
      closest: () => ({ querySelector: () => ({ value: "5" }) }),
    };
    await sheet._onSkillRoll({ currentTarget: target, preventDefault() {} });
    sheet._dirtyFields.itemFields.set(skill.id, new Set(["system.allocatedRating"]));
    await sheet._onSkillRoll({ currentTarget: target, preventDefault() {} });
    expect(sheet._showTargetNumberDialog.mock.calls.map((args) => args[0])).toEqual([3, 3, 5]);
  });

  it("saves each skill change once, clears the old specialty, and uses live values for rapid clicks", async () => {
    const skill = { id: "x", name: "Computer", type: "skill", system: {
      baseSkill: "Computer", concentration: "Software", specialization: "Decking",
      allocatedRating: 4, baseRating: 2, concentrationRating: 4, specializationRating: 6,
    }, update: vi.fn(saveDocument) };
    const itemList = [skill, { id: "other", type: "skill", system: { baseSkill: "Etiquette" } }];
    itemList.get = (id) => itemList.find((item) => item.id === id);
    const sheet = await loadSheet({ items: itemList, system: {} });
    const form = $(`<form><div class="skill-item">
      <input name="items.x.system.concentration" value="Hardware">
      <input name="items.x.system.allocatedRating" value="1">
      <button data-skill-id="x" data-adjust="1" type="button">+</button>
    </div></form>`);
    sheet._trackDirtyFormFields(form);
    const duplicate = vi.fn();
    form.find("input").on("change", duplicate);
    form.find("input").first().trigger("change");
    await vi.waitFor(() => expect(sheet._dirtyFields.itemFields.size).toBe(0));
    expect(duplicate).not.toHaveBeenCalled();
    expect(skill.update).toHaveBeenCalledOnce();
    expect(skill.system).toMatchObject({ concentration: "Hardware", specialization: "", baseRating: 3, concentrationRating: 5, specializationRating: 0 });
    const adjust = () => sheet._onSkillAllocatedAdjust({
      preventDefault() {}, stopPropagation() {}, currentTarget: form.find("button")[0],
    });
    await Promise.all([adjust(), adjust()]);
    expect(skill.system.allocatedRating).toBe(6);
    expect(form.find("input").last().val()).toBe("6");
    const name = "items.x.system.baseSkill";
    expect(await sheet._updateObject({ target: { name } }, { [name]: "Etiquette" })).toBe(false);
    expect(skill.system.baseSkill).toBe("Computer");
    expect(await sheet._updateObject({ target: { name } }, { [name]: "Biotech" })).toBe(true);
    expect(skill).toMatchObject({ name: "Biotech", system: { baseRating: 6, concentration: "", specialization: "" } });
  });

  it("cannot repurpose a free language through an old skill row", async () => {
    const skill = { id: "free", type: "skill", system: { baseSkill: "Language", isFree: true }, update: vi.fn() };
    const sheet = await loadSheet({ items: new Map([["free", skill]]), system: {} });
    const name = "items.free.system.baseSkill";
    await sheet._updateObject({ target: { name } }, { [name]: "Computer" });
    expect(skill.update).not.toHaveBeenCalled();
  });

  it("saves a name change even when the core change listener submits before dirty tracking", async () => {
    const actor = { system: {}, update: vi.fn(saveDocument) };
    const sheet = await loadSheet(actor);
    await sheet._updateObject(
      { target: { name: "name" } },
      { name: "Anna", "system.pools.karma.current": 0 },
    );
    expect(actor.update).toHaveBeenCalledWith({ name: "Anna" });

    actor.update.mockClear();
    await sheet._updateObject({}, { name: "Stale Name" });
    expect(actor.update).not.toHaveBeenCalled();
  });

  it("retains the next revision and unrelated notes typed while a save is pending", async () => {
    const actor = { system: {}, update: vi.fn(saveDocument) };
    const sheet = await loadSheet(actor);
    const html = $('<form><input name="name"><textarea name="system.biography"></textarea></form>');
    sheet._trackDirtyFormFields(html);
    let release;
    const started = new Promise((resolve) =>
      actor.update.mockImplementationOnce(
        (changes) =>
          new Promise((finish) => {
            release = () => finish(saveDocument.call(actor, changes));
            resolve();
          }),
      ),
    );
    const pending = sheet._updateObject({ target: { name: "name" } }, { name: "First" });
    await started;
    html.find("input").val("Second").trigger("input");
    html.find("textarea").val("Keep this").trigger("input");
    release();
    expect(await pending).toBe(true);
    expect(sheet._dirtyFields.actorFields).toEqual(new Set(["name", "system.biography"]));
    await sheet._updateObject(
      {},
      { name: "Second", "system.biography": "Keep this", "system.resources.nuyen": 0 },
    );
    expect(actor.name).toBe("Second");
    expect(actor.system).toEqual({ biography: "Keep this" });
    expect(sheet._dirtyFields.actorFields.size).toBe(0);
    expect(sheet._dirtyFields.revisions.size).toBe(0);
  });

  it("acknowledges only successful documents, retries unsaved items and accepts a no-op", async () => {
    const item = {
      type: "gear",
      name: "Old",
      update: vi.fn(saveDocument).mockResolvedValueOnce(undefined),
    };
    const actor = { system: {}, items: new Map([["gear", item]]), update: vi.fn(saveDocument) };
    const sheet = await loadSheet(actor);
    const form = $('<form><input name="items.gear.name"><input name="name"></form>');
    sheet._trackDirtyFormFields(form);
    form.find("input").trigger("change");
    expect(await sheet._updateObject({}, { "items.gear.name": "Kit", name: "Anna" })).toBe(false);
    expect(actor.name).toBe("Anna");
    expect(item.name).toBe("Old");
    expect(sheet._dirtyFields.itemFields.get("gear").has("name")).toBe(true);
    expect(await sheet._updateObject({}, { "items.gear.name": "Kit", name: "Stale" })).toBe(true);
    expect(item.name).toBe("Kit");
    expect(actor.name).toBe("Anna");
    expect(sheet._dirtyFields.itemFields.size).toBe(0);
    actor.update.mockResolvedValueOnce(undefined);
    expect(await sheet._updateObject({ target: { name: "name" } }, { name: "Anna" })).toBe(true);
    expect(sheet._dirtyFields.revisions.size).toBe(0);
  });

  it("saves explicit portrait updates from FilePicker without submitting stale fields", async () => {
    const actor = { system: {}, update: vi.fn(saveDocument) };
    const sheet = await loadSheet(actor);
    await sheet._updateObject({}, sheet._getSubmitData({ img: "portraits/anna.webp" }));
    expect(actor.update).toHaveBeenCalledWith({ img: "portraits/anna.webp" });
  });

  it("resets all pools including Karma and Magic, and prevents a stale close from undoing it", async () => {
    const actor = {
      name: "Mage",
      system: {
        pools: {
          spell: { current: 0, max: 6 },
          karma: { current: 0, total: 2 },
          hacking: { current: 1, max: 4 },
        },
      },
      update: vi.fn(saveDocument),
    };
    const sheet = await loadSheet(actor);
    sheet._dirtyFields.actorFields.add("system.pools.spell.current");
    await sheet._onResetAllPools({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(actor.update).toHaveBeenCalledWith(
      {
        "system.pools.spell.current": 6,
        "system.pools.karma.current": 2,
        "system.pools.hacking.current": 4,
      },
      { sr2PoolReset: true },
    );
    actor.update.mockClear();
    await sheet._updateObject({}, { "system.pools.spell.current": 0 });
    expect(actor.update).not.toHaveBeenCalled();
  });

  it("limits Hacking Pool to base dice and rechecks pool availability when a dialog rolls", async () => {
    const actor = {
      system: { pools: { hacking: { current: 9, max: 7 } } },
      update: vi.fn(saveDocument),
      rollDice: vi.fn(async () => ({ successes: 1 })),
    };
    const sheet = await loadSheet(actor);
    let config;
    let html;
    vi.stubGlobal(
      "Dialog",
      class {
        constructor(data) {
          config = data;
        }
        render() {
          html = $(config.content);
          config.render(html);
        }
      },
    );
    const result = sheet._showTargetNumberDialog(3, "Program", "program");
    const input = html.find('input[name="pool-hacking-dice"]');
    expect(input.attr("max")).toBe("3");
    html.find('input[name="pool-hacking"]').prop("checked", true);
    input.val(99);
    actor.system.pools.hacking.current = 2;
    await config.buttons.roll.callback(html);
    await result;
    expect(actor.update).toHaveBeenCalledWith(
      { "system.pools.hacking.current": 0 },
      { sr2PoolSpend: true },
    );
    expect(actor.rollDice.mock.calls[0][0]).toBe(5);
  });

  it("clears allocation checkboxes and dice with Clear picks", async () => {
    const actor = { system: { pools: { spell: { current: 6, max: 6 } } } };
    const sheet = await loadSheet(actor);
    let config;
    let html;
    vi.stubGlobal(
      "Dialog",
      class {
        constructor(data) {
          config = data;
        }
        render() {
          html = $(config.content);
          config.render(html);
        }
      },
    );
    const result = sheet._showTargetNumberDialog(4, "Casting", "spell");
    html.find('input[name="pool-spell"]').prop("checked", true).trigger("change");
    html.find('input[name="pool-spell-dice"]').val(4);
    html.find(".reset-pool-dice").trigger("click");
    expect(html.find('input[name="pool-spell"]').prop("checked")).toBe(false);
    expect(html.find('input[name="pool-spell-dice"]').val()).toBe("0");
    expect(html.find('input[name="pool-spell-dice"]').prop("disabled")).toBe(true);
    config.close();
    await result;
  });
});

describe("live actor balances", () => {
  function runner() {
    return {
      isOwner: true,
      id: "runner",
      uuid: "Actor.runner",
      system: {
        pools: {
          hacking: { current: 0, max: 9 },
          combat: { current: 6, max: 6 },
          karma: { current: 0, total: 2 },
        },
        health: { stun: { value: 0, max: 10 } },
      },
      update: vi.fn(saveDocument),
      rollDice: vi.fn(async () => ({ successes: 1 })),
    };
  }

  async function focusRoller() {
    const actor = runner();
    const items = [
      {
        id: "focus",
        type: "gear",
        name: "Specific Spell Focus 2",
        system: { equipped: true, focus: { spellId: "bolt" } },
      },
      { id: "bolt", type: "spell", name: "Bolt", system: { class: "C" } },
      { id: "other", type: "spell", name: "Other", system: { class: "C" } },
    ];
    actor.items = { filter: (fn) => items.filter(fn), get: (id) => items.find((i) => i.id === id) };
    const sheet = await loadSheet(actor);
    const { sr2FocusPools } = await import("../../scripts/actor/focus-pools.js");
    const roll = (spellId = "bolt") =>
      openTestRoll(sheet, 4, { additionalPools: sr2FocusPools(actor, { spellId }) });
    return { actor, sheet, roll, focus: items[0], key: "focus-specific-focus" };
  }

  it("confirms the selected wound level in the actual TN dialog and keeps manual resolution available", async () => {
    const sheet = await loadSheet(runner());
    const cast = openTestRoll(sheet, 6, { woundDrain: true, woundLevel: "S" });
    expect(cast.html.find("#sr2-drain-level").val()).toBe("S");
    cast.html.find("#sr2-drain-level").val("M");
    expect((await cast.submit()).woundLevel).toBe("M");
    const manual = openTestRoll(sheet, 6, { woundDrain: true, manualTarget: true });
    expect(manual.html.text()).toContain("Check the target number");
    expect((await manual.submit()).woundLevel).toBe("");
  });

  it("shares one focus between overlapping rolls and refreshes only on the actor's reset", async () => {
    const { actor, sheet, roll, key } = await focusRoller();
    const first = roll(),
      second = roll();
    first.pick(key, 1);
    first.pick("combat", 2);
    second.pick(key, 2);
    const [cast, drain] = await Promise.all([first.submit(), second.submit()]);
    expect([cast.finalDicePool, drain.finalDicePool]).toEqual([7, 5]);
    expect(actor.update.mock.calls[0][0]).toEqual({
      "system.pools.combat.current": 4,
      "flags.shadowrun2e.focusSpent.focus": 1,
    });
    expect(actor.flags.shadowrun2e.focusSpent.focus).toBe(2);
    const unrelated = roll("other");
    expect(unrelated.html.text()).not.toContain("Specific Spell Focus");
    unrelated.close();
    const next = roll();
    const choice = next.html.find('[name="pool-focus-specific-focus"]');
    expect(choice.prop("disabled")).toBe(true);
    expect(next.html.text()).toContain("Focus 2 (Bolt) (0/2)");
    next.html.find(".reset-pool-dice").trigger("click");
    expect(actor.flags.shadowrun2e.focusSpent.focus).toBe(2);
    await sheet._onResetAllPools({ preventDefault() {} });
    expect(choice.prop("disabled")).toBe(false);
    expect(actor.flags.shadowrun2e.focusSpent.focus).toBe(0);
    next.pick(key, 2);
    await next.submit();
    const { sr2RefreshActionPools } = await import("../../scripts/pools.js");
    expect(await sr2RefreshActionPools(actor)).toBe(true);
    expect(actor.update.mock.calls.at(-1)[0]).toEqual({ "flags.shadowrun2e.focusSpent.focus": 0 });
  });

  it("rechecks a focus link and rating when a dialog is already open", async () => {
    const { actor, roll, focus, key } = await focusRoller();
    const first = roll();
    first.pick(key, 2);
    focus.system.focus.spellId = "other";
    expect((await first.submit()).finalDicePool).toBe(4);
    expect(actor.update).not.toHaveBeenCalled();
    const second = roll("other");
    second.pick(key, 2);
    focus.name = "Specific Spell Focus 1";
    expect((await second.submit()).finalDicePool).toBe(5);
    expect(actor.flags.shadowrun2e.focusSpent.focus).toBe(1);
    focus.name = "Specific Spell Focus 2";
    const third = roll("other");
    third.pick(key, 1);
    focus.system.equipped = false;
    for (const fn of Hooks.__get("updateItem")) fn({ parent: actor });
    expect(third.html.find('[name="pool-focus-specific-focus"]').prop("disabled")).toBe(true);
    expect((await third.submit()).finalDicePool).toBe(4);
  });

  it.each([false, true])(
    "refunds failed focus dice only while the live spend is unchanged (changed %s)",
    async (changed) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { actor, roll, key } = await focusRoller();
      const test = roll();
      test.pick(key, 1);
      actor.rollDice.mockImplementationOnce(async () => {
        if (changed) actor.flags.shadowrun2e.focusSpent.focus = 2;
        throw new Error("test failure");
      });
      expect((await test.submit()).rolled).toBe(false);
      expect(actor.flags.shadowrun2e.focusSpent.focus).toBe(changed ? 2 : 0);
    },
  );

  function syntheticActor() {
    const parent = { tokens: new Map() };
    const token = { parent, id: "copy", uuid: "Scene.s.Token.copy" };
    parent.tokens.set(token.id, token);
    token.actor = {
      ...runner(),
      isToken: true,
      parent: token,
      token,
      uuid: token.uuid + ".Actor.runner",
    };
    return token.actor;
  }

  it.each(["relinked", "deleted", "replaced"])(
    "stops an old sheet and its open roll after a token is %s",
    async (change) => {
      const actor = syntheticActor();
      const token = actor.token;
      const sheet = await loadSheet(actor);
      const roll = openTestRoll(sheet);
      const spend = () =>
        sheet._onPoolAdjust({
          preventDefault() {},
          currentTarget: { dataset: { pool: "combat", adjust: "-1" } },
        });
      expect(await spend()).toBe(true);
      expect(actor.system.pools.combat.current).toBe(5);
      actor.update.mockClear();
      const pending = spend();
      if (change === "relinked") token.actor = runner();
      if (change === "deleted") token.parent.tokens.clear();
      if (change === "replaced") token.parent.tokens.set(token.id, syntheticActor().token);
      expect(await pending).toBe(false);
      expect(await sheet._updateObject({ target: { name: "name" } }, { name: "Stale" })).toBe(
        false,
      );
      expect(sheet._dirtyFields.actorFields.has("name")).toBe(true);
      roll.pick("additional", 2);
      expect((await roll.submit()).rolled).toBe(false);
      expect(ui.notifications.warn).toHaveBeenCalledWith(
        "Token changed. Reopen the sheet before rolling.",
      );
      expect(actor.rollDice).not.toHaveBeenCalled();
      expect(actor.update).not.toHaveBeenCalled();
      expect(actor.system.pools.combat.current).toBe(5);
    },
  );

  it("never confirms a spend against an actor replaced during the update", async () => {
    const actor = syntheticActor();
    const sheet = await loadSheet(actor);
    const roll = openTestRoll(sheet);
    actor.update.mockImplementationOnce((patch) => {
      saveDocument.call(actor, patch);
      actor.token.actor = runner();
      return actor;
    });
    roll.pick("combat", 2);
    expect((await roll.submit()).rolled).toBe(false);
    expect(actor.rollDice).not.toHaveBeenCalled();
    expect(actor.token.actor.system.pools.combat.current).toBe(6);
    expect(actor.token.actor.update).not.toHaveBeenCalled();
  });

  it("checks the token source before granting dice even when the prepared actor appears updated", async () => {
    const actor = syntheticActor();
    actor._source = { system: structuredClone(actor.system) };
    const sheet = await loadSheet(actor);
    const roll = openTestRoll(sheet);
    roll.pick("combat", 3);
    expect((await roll.submit()).rolled).toBe(false);
    expect(actor.system.pools.combat.current).toBe(3);
    expect(actor._source.system.pools.combat.current).toBe(6);
    expect(actor.rollDice).not.toHaveBeenCalled();
  });

  it("keeps a numeric field pending until the correct source is updated", async () => {
    const actor = syntheticActor();
    actor._source = { system: structuredClone(actor.system) };
    const sheet = await loadSheet(actor);
    const field = "system.health.stun.value";
    const data = { [field]: 4 };
    expect(await sheet._updateObject({ target: { name: field } }, data)).toBe(false);
    expect(sheet._dirtyFields.actorFields.has(field)).toBe(true);
    expect(actor._source.system.health.stun.value).toBe(0);
    actor.update.mockImplementationOnce((patch) => {
      saveDocument.call(actor, patch);
      actor._source.system.health.stun.value = patch[field];
      return actor;
    });
    expect(await sheet._updateObject({}, data)).toBe(true);
    expect(sheet._dirtyFields.actorFields.has(field)).toBe(false);
    expect(actor._source.system.health.stun.value).toBe(4);
  });

  it("keeps a dialog in sync through a Main reset and other edits, scoped to the actor UUID", async () => {
    const actor = runner();
    const sheet = await loadSheet(actor);
    const roll = openTestRoll(sheet);
    const check = roll.html.find('[name="pool-hacking"]');
    const input = roll.html.find('[name="pool-hacking-dice"]');
    expect(check.prop("disabled")).toBe(true);
    await sheet._onResetAllPools({ preventDefault() {} });
    expect(check.prop("disabled")).toBe(false);
    expect(check.parent().text()).toContain("Hacking Pool (9/9)");
    expect(input.attr("max")).toBe("4");
    roll.pick("hacking", 4);
    roll.pick("additional", 6);
    actor.system.pools.hacking.current = 1;
    for (const fn of Hooks.__get("updateActor"))
      fn({ ...actor, uuid: "Scene.s.Token.t.Actor.runner" });
    expect(input.val()).toBe("4");
    for (const fn of Hooks.__get("updateActor")) fn(actor);
    expect(input.val()).toBe("1");
    expect(roll.html.find(".sr2-pool-notice").text()).toContain("reduced to 1");
    actor.system.pools.hacking.max = 0;
    for (const fn of Hooks.__get("deleteItem")) fn({ parent: actor });
    expect(check.prop("checked")).toBe(false);
    expect(input.prop("disabled")).toBe(true);
    const result = await roll.submit();
    expect(result.finalDicePool).toBe(10);
    expect(actor.update).toHaveBeenCalledTimes(1);
    expect(actor.rollDice.mock.calls[0][3].sources.filter((s) => s === "additional")).toHaveLength(
      6,
    );
    for (const hook of ["updateActor", "createItem", "updateItem", "deleteItem"]) {
      expect(Hooks.__get(hook)).toHaveLength(0);
    }
  });

  it("refills from an open roll without restoring Karma and detaches listeners even on close", async () => {
    const actor = runner();
    const roll = openTestRoll(await loadSheet(actor));
    roll.html.find(".sr2-refill-action-pools").trigger("click");
    await vi.waitFor(() =>
      expect(roll.html.find(".sr2-pool-notice").text()).toContain("Karma unchanged"),
    );
    expect(actor.update).toHaveBeenCalledWith(
      { "system.pools.hacking.current": 9 },
      { sr2ManualRefresh: true, sr2AutoRefreshPools: false },
    );
    expect(actor.system.pools.karma.current).toBe(0);
    expect(roll.html.find('[name="pool-hacking"]').prop("disabled")).toBe(false);
    roll.close();
    expect(Hooks.__get("updateActor")).toHaveLength(0);
  });

  it("allows one spend per balance even with concurrent dialogs", async () => {
    const actor = runner();
    const sheet = await loadSheet(actor);
    const a = openTestRoll(sheet);
    const b = openTestRoll(sheet);
    a.pick("combat", 5);
    b.pick("combat", 5);
    const [first, second] = await Promise.all([a.submit(), b.submit()]);
    expect([first.finalDicePool, second.finalDicePool]).toEqual([9, 5]);
    expect(actor.system.pools.combat.current).toBe(0);
    expect(actor.rollDice.mock.calls[1][3].audit.adjustment).toContain("used 1");
  });

  it("stops on a canceled spend and releases the queue for the next roll", async () => {
    const actor = runner();
    const sheet = await loadSheet(actor);
    actor.update.mockResolvedValueOnce(undefined);
    const a = openTestRoll(sheet);
    a.pick("combat", 2);
    expect((await a.submit()).rolled).toBe(false);
    expect(actor.rollDice).not.toHaveBeenCalled();
    const b = openTestRoll(sheet);
    b.pick("combat", 2);
    expect((await b.submit()).finalDicePool).toBe(6);
    expect(actor.system.pools.combat.current).toBe(4);
  });

  it("returns only the failed roll's tracked dice before processing the next dialog", async () => {
    const actor = runner();
    actor.system.pools.karma.current = 2;
    const sheet = await loadSheet(actor);
    const failed = openTestRoll(sheet);
    const next = openTestRoll(sheet);
    failed.pick("combat", 5);
    failed.pick("karma", 1);
    failed.pick("additional", 6);
    next.pick("combat", 5);
    actor.rollDice
      .mockRejectedValueOnce(new Error("Roll unavailable"))
      .mockResolvedValueOnce({ successes: 0 });
    const [a, b] = await Promise.all([failed.submit(), next.submit()]);
    expect(a.rolled).toBe(false);
    expect(b).toMatchObject({ rolled: true, finalDicePool: 9, rollResult: { successes: 0 } });
    expect(actor.update).toHaveBeenNthCalledWith(
      2,
      { "system.pools.combat.current": 6, "system.pools.karma.current": 2 },
      { sr2PoolRefund: true },
    );
    expect(actor.system.pools.combat.current).toBe(1);
    expect(actor.system.pools.karma.current).toBe(2);
  });

  it("preserves a GM edit during a failed roll and warns when a refund needs review", async () => {
    const actor = runner();
    actor.system.pools.karma.current = 2;
    const roll = openTestRoll(await loadSheet(actor));
    roll.pick("combat", 3);
    roll.pick("karma", 1);
    actor.rollDice.mockImplementationOnce(async () => {
      actor.system.pools.combat.current = 2;
      throw new Error("Chat unavailable");
    });
    expect((await roll.submit()).rolled).toBe(false);
    expect(actor.system.pools.combat.current).toBe(2);
    expect(actor.system.pools.karma.current).toBe(2);
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining("with the GM"));
  });

  it("never announces a canceled refund or refunds untracked dice", async () => {
    const actor = runner();
    const sheet = await loadSheet(actor);
    actor.rollDice.mockResolvedValue(undefined);
    actor.update.mockImplementationOnce(saveDocument).mockResolvedValueOnce(undefined);
    const a = openTestRoll(sheet);
    a.pick("combat", 3);
    expect((await a.submit()).rolled).toBe(false);
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining("with the GM"));
    const b = openTestRoll(sheet);
    b.pick("additional", 4);
    expect((await b.submit()).rolled).toBe(false);
    expect(actor.update).toHaveBeenCalledTimes(2);
    expect(actor.system.pools.combat.current).toBe(3);
  });

  it("applies rapid relative edits from separate sheets to the latest saved value", async () => {
    const actor = runner();
    const sheet = await loadSheet(actor);
    const second = new sheet.constructor(actor);
    const event = (dataset) => ({
      currentTarget: { dataset },
      preventDefault() {},
      stopPropagation() {},
    });
    await Promise.all(
      [sheet, second, sheet].flatMap((s) => [
        s._onPoolAdjust(event({ pool: "combat", adjust: "-1" })),
        s._onDamageAdjust(event({ damageType: "stun", adjust: "1" })),
      ]),
    );
    expect(actor.system.pools.combat.current).toBe(3);
    expect(actor.system.health.stun.value).toBe(3);
  });
});

describe("vehicle create dialog regression", () => {
  it("submits scalar Crawler fields and excludes inactive cyberdeck fields across type changes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => ({
        json: async () => JSON.parse(readFileSync(`data/${String(url).split("/").pop()}`, "utf8")),
      })),
    );
    const form = $(
      '<form><input name="name" value="Runner"><select name="type"><option value="character">Character</option><option value="cyberdeck">Cyberdeck</option><option value="vehicle">Vehicle</option><option value="spirit">Spirit</option></select></form>',
    );
    sr2EnhanceActorCreateDialog(null, form);
    await vi.waitFor(() =>
      expect(form.find(".sr2-vehicle-template-select option").length).toBeGreaterThan(2),
    );
    form.find('select[name="type"]').val("vehicle").trigger("change");
    const crawler = form
      .find(".sr2-vehicle-template-select option")
      .toArray()
      .find((option) => option.textContent.includes("Crawler"));
    expect(crawler).toBeDefined();
    form.find(".sr2-vehicle-template-select").val(crawler.value).trigger("change");
    await vi.waitFor(() =>
      expect(form.find('input[name="system.cost"]').val()).not.toBeUndefined(),
    );
    for (const name of ["system.load", "system.cost", "system.streetIndex", "system.model"]) {
      expect(form.find(`[name="${name}"]`)).toHaveLength(1);
    }
    const data = new dom.window.FormData(form[0]);
    expect(data.get("system.model")).toBe("Aztech GCR-23C Crawler");
    expect(data.get("system.load")).toBe("15");
    expect(data.get("system.cost")).toBe("3750");
    expect(data.get("system.streetIndex")).toBe("1");
    form.find('select[name="type"]').val("cyberdeck").trigger("change");
    expect(form.find(".sr2-create-vehicle-details [name]")).toHaveLength(0);
    const deck = form
      .find(".sr2-cyberdeck-template-select option")
      .toArray()
      .find((option) => option.value);
    form.find(".sr2-cyberdeck-template-select").val(deck.value).trigger("change");
    await vi.waitFor(() =>
      expect(form.find('input[name="system.cost"]').val()).not.toBeUndefined(),
    );
    expect(form.find('[name="system.cost"]')).toHaveLength(1);
    form.find('select[name="type"]').val("character").trigger("change");
    expect(
      form.find(".sr2-create-vehicle-details [name], .sr2-create-cyberdeck-details [name]"),
    ).toHaveLength(0);
  });
});

// Standalone diagnostic. Run from the repository root with Node, outside Foundry.
// The preview adapter replaces application globals and never connects to a world.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import Handlebars from "handlebars";
import jquery from "jquery";
import { JSDOM } from "jsdom";

const { window } = new JSDOM("<body></body>");
const $ = jquery(window);
Object.assign(globalThis, {
  window,
  document: window.document,
  $,
  jQuery: $,
  Handlebars: Handlebars.create(),
  fetch: async (url) => {
    const file = String(url).replace(/^\/?systems\/shadowrun2e\//, "");
    assert.ok(
      [
        "data/skills.json",
        "templates/actor/character-sheet.html",
        "templates/item/item-sheet.html",
      ].includes(file),
      file,
    );
    const text = await readFile(file, "utf8");
    return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
  },
});

// Install the same in-memory application classes the gallery uses before loading the sheets.
const { preview, mergeObject, Collection, renderTemplate } = await import("./preview/runtime.js");
const { SR2_ACTOR_SYSTEM_DEFAULTS: actors, SR2_ITEM_SYSTEM_DEFAULTS: items, SR2_ACTOR_DATA_MODELS: models } =
  await import("../data-models.js");
const { SR2Actor } = await import("../actor/actor.js");
const { SR2ActorSheet } = await import("../actor/actor-sheet.js");
const { SR2ItemSheet } = await import("../item/item-sheet.js");
const { SR2QuickActionsPopup } = await import("../quick-actions.js");
const { SR2VehicleSheet } = await import("../actor/vehicle-sheet.js");
const { SR2CyberdeckSheet } = await import("../actor/cyberdeck-sheet.js");
const { SR2ItemBrowser } = await import("../item-browser.js");
const { SR2GearPurchaseApp } = await import("../gear-purchase.js");
const { sr2ComputeCreationNuyenBudgetBreakdown } = await import("../sr2-rules.js");
const { createItemMacro } = await import("../hotbar.js");
const { ensureEncounterCombatant } = await import("../actions/initiative.js");
const { registerPoolAutoRefreshHooks } = await import("../hooks/pool-auto-refresh.js");
const { sr2RefreshActionPools } = await import("../pools.js");
const { sr2RepairExistingConnectionActors } = await import("../actor-creation.js");
const { sr2ApplyDamageToActor } = await import("../actor/actor-sheet-helpers.js");

let differences = 0;
let checks = 0;
function compare(label, actual, expected) {
  checks++;
  if (isDeepStrictEqual(actual, expected)) {
    console.log("OK", label);
    return;
  }
  differences++;
  console.log(
    "CHECK",
    label,
    "observed",
    JSON.stringify(actual),
    "expected",
    JSON.stringify(expected),
  );
}

function item(type, name, system = {}) {
  return { _id: name, type, name, system: mergeObject(items[type], system) };
}

function computer(allocatedRating, baseRating = allocatedRating) {
  return item("skill", "Computer", { baseSkill: "Computer", allocatedRating, baseRating });
}

function runner(inventory = [], overrides = {}, type = "character") {
  const system = structuredClone(actors[type]);
  for (const attr of ["quickness", "intelligence", "willpower"]) system.attributes[attr].value = 4;
  const migrated = models[type].migrateData(structuredClone(overrides));
  const actor = new SR2Actor({
    _id: type === "character" ? "runner" : type,
    name: "Example",
    type,
    system: mergeObject(system, migrated),
    items: inventory,
  });
  actor.prepareDerivedData();
  actor.sheet = new SR2ActorSheet(actor);
  actor.rollDice = async (dice) => ({ dice, successes: 1 });
  return actor;
}

function event(target = {}) {
  return { target, currentTarget: target, preventDefault() {}, stopPropagation() {} };
}

async function renderSheet(sheet) {
  const html = $(await renderTemplate(sheet.template, await sheet.getData()));
  sheet.element = html;
  sheet.activateListeners(html);
  return html;
}

function openRoll(sheet, base = 4) {
  let html;
  preview.mountDialog = ({ data }) => {
    html = $(data.content);
    data.render(html);
  };
  const result = sheet._showTargetNumberDialog(base, "Test", "skill");
  const dialog = preview.lastDialog;
  return {
    html,
    result,
    checkbox: (key) => html.find(`[name="pool-${key}"]`),
    dice: (key) => html.find(`[name="pool-${key}-dice"]`),
    choose(key, count) {
      this.checkbox(key).prop("checked", true).trigger("change");
      this.dice(key).val(count).trigger("change");
    },
    async submit() {
      await dialog.data.buttons.roll.callback(html);
      return result;
    },
    close: () => dialog.close(),
  };
}

// Hold writes until all reads have occurred. No network delay or arbitrary sleep is needed.
function holdUpdates(actor) {
  const writes = [];
  const update = actor.update.bind(actor);
  actor.update = (patch) => new Promise((resolve) => writes.push(() => resolve(update(patch))));
  return async () => {
    for (const write of writes) await write();
    actor.update = update;
  };
}

async function emit(hook, ...args) {
  for (const handler of Hooks.handlers.get(hook) ?? []) await handler(...args);
}

async function checkPools() {
  const actor = runner([computer(5)]);
  const sheet = actor.sheet;
  const roll = openRoll(sheet, 2);
  roll.choose("additional", 6);
  const before = structuredClone(actor.system.pools);
  const result = await roll.submit();
  compare(
    "Additional dice work without a debit",
    [result.finalDicePool, isDeepStrictEqual(before, actor.system.pools)],
    [8, true],
  );

  const empty = openRoll(sheet);
  assert.equal(empty.checkbox("hacking").parent().text().trim(), "Hacking Pool (0/9)");
  assert.ok(empty.checkbox("combat").prop("disabled"));
  await sheet._onResetAllPools(event());
  compare("Main reset refills the actor", actor.system.pools.combat.current, 6);
  compare(
    "S01 open Combat control after a refill",
    [empty.checkbox("combat").prop("disabled"), Number(empty.dice("combat").attr("max"))],
    [false, 6],
  );
  compare(
    "S01 open Hacking balance after a refill",
    empty.checkbox("hacking").parent().text().trim(),
    "Hacking Pool (9/9)",
  );
  await empty.close();

  const fresh = openRoll(sheet);
  compare("Fresh dialog reads the new balance", Number(fresh.dice("combat").attr("max")), 6);
  fresh.choose("combat", 3);
  fresh.html.find(".reset-pool-dice").trigger("click");
  compare(
    "Allocation reset leaves the balance alone",
    [
      fresh.checkbox("combat").prop("checked"),
      fresh.dice("combat").val(),
      actor.system.pools.combat.current,
    ],
    [false, "0", 6],
  );
  const main = await renderSheet(sheet);
  assert.ok(main.find('[data-pool="combat"]').length);
  const exposed = ["hacking", "control"].filter(
    (key) => !fresh.checkbox(key).prop("disabled") && !main.find(`[data-pool="${key}"]`).length,
  );
  compare("S02 spendable pools invisible on Main", exposed, []);
  await fresh.close();

  const catalog = JSON.parse(await readFile("data/cyberware.json", "utf8"));
  const rig = catalog.RIGGER.find((entry) => entry.Name === "Vehicle Ctrl Rig 2");
  const rigged = runner([
    item("cyberware", rig.Name, { installed: true, mods: rig.Mods, essence: rig.EssCost }),
  ]);
  const rigSheet = await renderSheet(rigged.sheet);
  compare(
    "B09 catalog rig separates the Control maximum and rigged formula from physical initiative",
    [
      rigged.system.pools.control.max,
      rigSheet.find(".sr2-rig-initiative").text().trim(),
      rigged.system.initiative.dice,
      rigged.system.initiative.base,
    ],
    [8, "Rigged 3d6+8", 1, 4],
  );

  const release = holdUpdates(actor);
  const writes = [];
  for (let i = 0; i < 3; i++) {
    writes.push(
      sheet._onPoolAdjust(event({ dataset: { pool: "combat", adjust: "-1" } })),
      sheet._onDamageAdjust(event({ dataset: { damageType: "stun", adjust: "1" } })),
    );
  }
  await release();
  await Promise.all(writes);
  compare(
    "S03 three rapid spends and three wound clicks",
    [actor.system.pools.combat.current, actor.system.health.stun.value],
    [3, 3],
  );
  const secondSheet = new SR2ActorSheet(actor);
  const earned = Number(actor.system.karma.earned);
  const karmaUpdate = actor.update.bind(actor);
  actor.update = async (...args) => {
    await Promise.resolve();
    return karmaUpdate(...args);
  };
  await Promise.all(
    [sheet, secondSheet].map((s) => s._onKarmaEarnedAdjust(event({ dataset: { adjust: "1" } }))),
  );
  compare("S03 earned Karma across two sheets", actor.system.karma.earned, earned + 2);
}

async function checkRefresh() {
  registerPoolAutoRefreshHooks();
  const actor = runner();
  const combat = {
    started: true,
    turn: 0,
    combatant: { actor, id: "second" },
    flags: { shadowrun2e: { sr2: { currentPhase: 14, resolutionOrderIds: ["second"] } } },
  };
  // Reordering tied combatants can leave turn=0 and phase=14 unchanged.
  await emit(
    "updateCombat",
    combat,
    {
      flags: {
        shadowrun2e: { sr2: { resolutionOrderIds: ["second"], declarationOrderIds: ["second"] } },
      },
    },
    {},
    "gm",
  );
  compare("S04 tied action with only order changes", actor.system.pools.combat.current, 6);
  await emit("updateCombat", combat, { turn: 0 }, {}, "gm");
  compare("Ordinary turn refresh", actor.system.pools.combat.current, 6);

  const previousUser = game.user;
  const previousUsers = game.users;
  game.users = { activeGM: { id: "gm" } };
  const patches = [];
  const update = actor.update.bind(actor);
  await update({ "system.pools.combat.current": 0 });
  actor.update = async (data) => {
    patches.push(data);
    return actor;
  };
  for (const id of ["gm", "owner"]) {
    game.user = { ...previousUser, id, isGM: id === "gm" };
    await emit("updateCombat", { ...combat, round: 2 }, { turn: 0 }, {}, "gm");
  }
  game.user = previousUser;
  game.users = previousUsers;
  assert.ok(patches.length > 0);
  await update(patches.shift());
  await update({ "system.pools.combat.current": 4 });
  for (const pending of patches) await update(pending);
  compare("S04 balance after a spend and late second client", actor.system.pools.combat.current, 4);
}

// Foundry Document.update can resolve without an updated document.
async function checkSaves() {
  const legacy = runner();
  legacy.system.health.stun.value = "5";
  let writes = 0;
  legacy.update = async () => { writes++; };
  const opened = await renderSheet(legacy.sheet);
  compare(
    "S05 opening a legacy sheet preserves numeric text without issuing a write",
    [opened.find('[name="system.health.stun.value"]').val(), writes],
    ["5", 0],
  );
  const actor = runner([], { resources: { nuyen: 3000 } });
  actor.update = async () => undefined;
  const messages = [];
  preview.notify = (text) => messages.push(text);
  await actor.sheet._onResetAllPools(event());
  compare(
    "S05 success toast on an unapplied reset",
    messages.some((m) => m.includes("reset to maximum")),
    false,
  );
  compare(
    "S05 unapplied automatic refresh reported as saved",
    await sr2RefreshActionPools(actor),
    false,
  );
  compare(
    "S05 unapplied damage reported as saved",
    await sr2ApplyDamageToActor(actor, "physical", 6),
    false,
  );
  actor.system.pools.combat.current = 4;
  const roll = openRoll(actor.sheet);
  roll.choose("combat", 3);
  const result = await roll.submit();
  compare(
    "S05 bonus dice rolled despite an unapplied debit",
    result.rolled && result.finalDicePool > 4,
    false,
  );
  const browser = new SR2ItemBrowser(actor, "gear");
  browser.filteredItems = [{ name: "Kit", type: "gear", category: "Other", cost: 2000 }];
  browser.render = () => {};
  actor.createEmbeddedDocuments = async (_, docs) => {
    actor.items.push(...docs);
    return docs;
  };
  await browser._onBuyItem(event({ dataset: { itemIndex: "0" } }));
  compare("S05 items granted with no cash debit", actor.items.length, 0);
  preview.notify = null;

  const stale = runner();
  stale._source = { system: structuredClone(stale.system) };
  const saved = await stale.sheet._onPoolAdjust(
    event({ dataset: { pool: "combat", adjust: "1" } }),
  );
  compare("S05 prepared-only edit reported as saved", saved, false);

  const other = runner();
  const main = await renderSheet(other.sheet);
  const release = holdUpdates(other);
  const first = other.sheet._updateObject(event({ name: "name" }), { name: "Renamed" });
  const notes = main.find('[name="system.biography"]').val("New note").trigger("input");
  assert.ok(other.sheet._dirtyFields.actorFields.has("system.biography"));
  await release();
  await first;
  await other.sheet._updateObject(event(), { "system.biography": notes.val() });
  compare(
    "S06 note typed during a pending name save survives close",
    other.system.biography,
    "New note",
  );
}

async function checkIdentity() {
  const makeCaster = (force) => runner([
    item("spell", "spell", { force, drain: "(F/2)M" }),
    item("skill", "Sorcery", { baseSkill: "Sorcery", baseRating: 5 }),
  ], { magic: { awakened: true }, attributes: { magic: { value: 6 } } });
  const world = makeCaster(3);
  const tokenActor = makeCaster(6);
  world.uuid = "Actor.runner";
  tokenActor.isToken = true;
  tokenActor.uuid = "Scene.city.Token.one.Actor.runner";
  const token = { id: "one", actor: tokenActor, scene: { id: "city" } };
  tokenActor.parent = tokenActor.token = token;
  const uuid = tokenActor.uuid + ".Item.spell";
  tokenActor.items[0].uuid = uuid;
  game.actors = Collection.from([world]);
  let invoked;
  for (const actor of [world, tokenActor]) {
    actor.sheet._showTargetNumberDialog = async (dice, title, type) => {
      if (type === "spell") invoked = dice;
      return { rolled: false };
    };
  }
  let macro;
  globalThis.fromUuid = async (key) => (key === uuid ? tokenActor.items[0] : null);
  globalThis.Macro = { create: async (data) => data };
  game.user.assignHotbarMacro = (created) => {
    macro = created;
  };
  await createItemMacro({ type: "Item", uuid }, 1);
  const command = macro.command.match(/executeSR2Macro\((.+)\);/);
  assert.ok(command, "Update this probe if the macro signature changes");
  await window.executeSR2Macro(...JSON.parse("[" + command[1] + "]"));
  compare("S07 cast from token macro uses token Force", invoked, 6);
  const popup = new SR2QuickActionsPopup({ token });
  invoked = undefined;
  await popup._onSpellCast(event({ dataset: { itemId: "spell" } }));
  compare("Quick Actions initially uses the exact token", invoked, 6);
  token.actor = world;
  await popup._onSpellCast(event({ dataset: { itemId: "spell" } }));
  compare("S08 popup re-reads the actor after relinking", invoked, 3);
  invoked = undefined;
  world.system.magic.physicalAdept = true;
  await popup._onSpellCast(event({ dataset: { itemId: "spell" } }));
  compare("B16 an old Quick Action cannot cast after changing to adept", invoked, undefined);
  const accepted = await tokenActor.sheet._onPoolAdjust(
    event({ dataset: { pool: "combat", adjust: "1" } }),
  );
  compare(
    "S08 old sheet refuses to edit a relinked token",
    [accepted, tokenActor.system.pools.combat.current],
    [false, 0],
  );

  canvas.scene = token.scene;
  const second = { ...token, id: "two" };
  world.getActiveTokens = () => [token, second];
  canvas.tokens.controlled = [second];
  game.combats = Collection.from([
    {
      active: true,
      scene: canvas.scene,
      combatants: [{ id: "joined", actor: world, tokenId: second.id }],
    },
  ]);
  const options = { actor: world, createCombat: false, createCombatant: false, notify: false };
  const explicit = await ensureEncounterCombatant({ ...options, token: second });
  const implicit = await ensureEncounterCombatant(options);
  assert.equal(explicit.combatant?.id, "joined");
  compare(
    "S09 sheet locates the sole participating copy",
    implicit.combatant?.id ?? implicit.reason,
    explicit.combatant.id,
  );
}

async function skillValues(actor) {
  const html = await renderSheet(actor.sheet);
  const button = html.find('.skill-roll[data-roll-type="base"]')[0];
  let rolled = null;
  actor.sheet._showTargetNumberDialog = async (dice) => {
    rolled = dice;
  };
  await actor.sheet._onSkillRoll(event(button));
  const displayed = Number(html.find(".skill-item .skill-base-rating").text().trim());
  return [displayed, rolled, actor.system.pools.hacking.max];
}

async function checkSkills() {
  const old = runner([computer(0, 5)]);
  const contact = runner([computer(0, 5)], {}, "contact");
  game.actors = Collection.from([old, contact]);
  for (const actor of game.actors) {
    Object.defineProperty(actor.items, "size", { get: () => actor.items.length });
    actor.updateEmbeddedDocuments = async (_, changes) => {
      for (const { _id, ...patch } of changes) await actor.items.get(_id).update(patch);
    };
  }
  await sr2RepairExistingConnectionActors();
  compare("Legacy contact repair", contact.items[0].system.allocatedRating, 5);
  compare(
    "S10 legacy Computer displayed, rolled and Hacking maximum",
    await skillValues(old),
    [5, 5, 9],
  );
  const detail = await renderSheet(new SR2ItemSheet(old.items[0]));
  const unknown = detail
    .find('[name^="system."]')
    .toArray()
    .map((field) => field.name.slice(7))
    .filter((name) => !(name in items.skill));
  compare("S10 skill editor fields absent from its model", unknown, []);

  const creating = runner([computer(4)], { creation: { skillPoints: 20 } });
  const path = "items.Computer.system.allocatedRating";
  await creating.sheet._updateObject(event({ name: path }), { [path]: 8 });
  creating.prepareDerivedData();
  compare(
    "S11 capped allocation displayed, rolled and Hacking maximum",
    await skillValues(creating),
    [6, 6, 10],
  );
  const customSkill = item("skill", "Custom", {
    baseSkill: "Legacy craft", concentration: "Old subject", specialization: "Specific work",
    allocatedRating: 4, baseRating: 2, concentrationRating: 4, specializationRating: 6,
  });
  const custom = await renderSheet(runner([customSkill]).sheet);
  compare("Custom skill choices are visible without catalog matches", [
    custom.find(".base-skill-select").val(),
    custom.find(".concentration-select").val(),
    custom.find(".sr2-specialization").val(),
  ], ["Legacy craft", "Old subject", "Specific work"]);
  const specialized = runner([computer(4)]);
  const edit = async (field, value) => {
    const name = "items.Computer.system." + field;
    await specialized.sheet._updateObject({ target: { name } }, { [name]: value });
  };
  await edit("concentration", "Software");
  await edit("specialization", "Decking");
  const controls = await renderSheet(specialized.sheet);
  compare("Skill selections survive reopening", [
    controls.find(".base-skill-select").val(),
    controls.find(".concentration-select").val(),
    controls.find(".sr2-specialization").val(),
  ], ["Computer", "Software", "Decking"]);
  const ratings = [];
  specialized.sheet._showTargetNumberDialog = async (dice) => ratings.push(dice);
  for (const button of controls.find(".skill-roll")) await specialized.sheet._onSkillRoll(event(button));
  compare("Skill buttons use saved base, concentration and specialization", ratings, [2, 4, 6]);
  const changed = runner([computer(5)]);
  const sheet = await renderSheet(changed.sheet);
  await changed.items[0].update({ "system.allocatedRating": 3, "system.baseRating": 3 });
  let dice;
  changed.sheet._showTargetNumberDialog = async (count) => {
    dice = count;
  };
  await changed.sheet._onSkillRoll(event(sheet.find('.skill-roll[data-roll-type="base"]')[0]));
  compare("S11 clean old input defers to the updated document", dice, 3);
}

async function checkLegacyDefaults() {
  const original = runner();
  original.system.karma.earned = 20;
  original.system.pools.karma = { current: 4, total: 4 };
  const withDefaults = runner([], original.system);
  original.prepareDerivedData();
  compare(
    "S12 Karma after supplying missing defaults",
    withDefaults.system.pools.karma,
    original.system.pools.karma,
  );
  const old = {
    resources: { lifestyle: "high" },
    creation: { lifestyleMonths: 3, startingNuyen: 50000 },
  };
  const cost = (system) => sr2ComputeCreationNuyenBudgetBreakdown(system, []).lifestyleCost;
  assert.equal(cost(old), 30000);
  compare(
    "S12 legacy three-month High after supplying defaults",
    cost(runner([], old).system),
    cost(old),
  );
  const mage = runner(
    [
      item("gear", "Power Focus 2", { equipped: true }),
      item("skill", "Sorcery", { baseSkill: "Sorcery", baseRating: 5 }),
    ],
    {
      magic: { awakened: true },
      attributes: { magic: { value: 1 } },
      creation: { resourcesFinalized: true },
    },
  );
  const path = "system.attributes.magic.value";
  await mage.sheet._updateObject(event({ name: path }), { [path]: 0 });
  const reopened = await renderSheet(mage.sheet);
  compare(
    "B19 zero Magic after saving, preparing and reopening with a power focus",
    [
      Number(reopened.find('[name="system.attributes.magic.value"]').val()),
      mage.system.attributes.magic.effective,
      mage.system.pools.spell.max,
    ],
    [0, 0, 0],
  );
}

async function checkAssets() {
  const vehicle = new SR2Actor({
    type: "vehicle",
    system: mergeObject(actors.vehicle, { health: { value: 6 }, speed: 100 }),
  });
  const sheet = new SR2VehicleSheet(vehicle);
  const stale = { "system.speed": 120, "system.health.value": 6 };
  await vehicle.update({ "system.health.value": 3 });
  await sheet._updateObject(event({ name: "system.speed" }), stale);
  compare(
    "S13 speed edit preserves newer vehicle damage",
    [vehicle.system.speed, vehicle.system.health.value],
    [120, 3],
  );

  const program = item("program", "Utility", {
    rating: 2,
    multiplier: 2,
    memorySize: 8,
    isLoaded: true,
  });
  const deck = new SR2Actor({ type: "cyberdeck", system: actors.cyberdeck, items: [program] });
  await deck.items[0].update({ "system.rating": 3 });
  const editor = await renderSheet(new SR2ItemSheet(deck.items[0]));
  const deckDisplay = new SR2CyberdeckSheet(deck).getData().memoryUsed;
  compare(
    "S14 deck and program editor agree on size",
    [deckDisplay, Number(editor.find('[name="system.memorySize"]').val())],
    [18, 18],
  );

  const leader = runner([], { creation: { startingNuyen: 10000 }, resources: { nuyen: 3000 } });
  const follower = runner([], { details: { leaderId: leader.id } }, "follower");
  game.actors = Collection.from([leader, follower]);
  const kit = new SR2GearPurchaseApp(follower);
  const browser = new SR2ItemBrowser(follower, "gear");
  assert.equal(kit._getBuyerActor(), leader);
  assert.equal(browser._getBuyerActor(), leader);
  kit.rows = [
    {
      selected: true,
      canBuy: true,
      unitCostValue: 2000,
      quantity: 1,
      itemType: "gear",
      catalogItem: { name: "Kit", category: "Other" },
    },
  ];
  follower.createEmbeddedDocuments = async (_, docs) => {
    follower.items.push(...docs);
    return docs;
  };
  await kit._onPurchase(event());
  assert.equal(follower.items.length, 1);
  compare(
    "S15 leader cash and creation budget after linked purchase",
    [leader.system.resources.nuyen, browser._getPurchaseFunds(leader).value],
    [3000, 8000],
  );
}

game.settings.get = (_, key) => ["autoRefreshPools", "tokenQuickActions"].includes(key);
try {
  await checkPools();
  await checkRefresh();
  await checkSaves();
  await checkIdentity();
  await checkSkills();
  await checkLegacyDefaults();
  await checkAssets();
  console.log(
    `${checks} comparisons, ${differences} differences. See docs/character-state-review.md.`,
  );
  if (differences && process.argv.includes("--strict")) process.exitCode = 1;
} finally {
  window.close();
}

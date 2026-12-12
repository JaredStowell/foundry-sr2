import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sr2ApplyCharacterPrioritiesOnCreate } from "../../scripts/hooks/priority-bootstrap.js";
import {
  sr2BuildImportedActorData,
  sr2BuildImportedItemData,
} from "../../scripts/character-importer-helpers.js";
import { sr2BuildVehicleActor, sr2BuildDeckActor } from "../../scripts/import-assets.js";
import { sr2EssenceSummary } from "../../scripts/rules/augmentation-effects.js";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const sample = () => read("examples/Troll Mage.json");
let documents;
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path) => ({
      ok: true,
      json: async () => read(path.replace("/systems/shadowrun2e/", "")),
    })),
  );
  ui.notifications.warn.mockClear();
  documents = [];
  vi.stubGlobal(
    "Actor",
    class {
      static async create(data) {
        const actor = {
          ...structuredClone(data),
          id: "actor" + documents.length,
          isOwner: true,
          getFlag: (scope, key) => data.flags?.[scope]?.[key],
          update: vi.fn(async (patch) => {
            for (const [key, value] of Object.entries(patch))
              foundry.utils.setProperty(actor, key, value);
            return actor;
          }),
          createEmbeddedDocuments: vi.fn(async (type, items) => {
            const result = items.map((item, i) => ({ ...structuredClone(item), id: "item" + i }));
            actor.items.push(...result);
            return result;
          }),
          updateEmbeddedDocuments: vi.fn(async (type, changes) => {
            for (const change of changes) {
              const item = actor.items.find((i) => i.id === change._id);
              item.system.focus.spellId = change["system.focus.spellId"];
            }
            return changes;
          }),
        };
        actor.items ??= [];
        Object.defineProperty(actor.items, "size", { get: () => actor.items.length });
        documents.push(actor);
        return actor;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it("imports the repository's Wolf character without running a second priority setup", async () => {
  const { SR2CharacterImporter: Importer } = await import("../../scripts/character-importer.js");
  const data = sample();
  data.attributes.Magic = 0;
  data.karmaSpent = 4;
  data.contacts[0].Level = 2;
  const warnings = [];
  const actor = await Importer._createCharacterActor(data, true, true, warnings);
  expect(actor.items.find((i) => i.type === "totem")).toMatchObject({
    name: "Wolf",
    system: { isSelected: true, advantages: data.magicalTotem.advantages.trim() },
  });
  expect(actor.system.karma.spent).toBe(4);
  expect(documents[1].system.details).toMatchObject({ leaderId: actor.id, contactLevel: 2 });
  expect(await sr2ApplyCharacterPrioritiesOnCreate(actor, {})).toBe(false);
  expect(actor.system.attributes.magic.value).toBe(0);
  expect(actor.update).not.toHaveBeenCalled();
  expect(warnings).toEqual([]);
});

it("retains additional Essence loss and applies implant modifiers once on prepare and reopen", async () => {
  const { SR2CharacterImporter: Importer } = await import("../../scripts/character-importer.js");
  const { SR2Actor } = await import("../../scripts/actor/actor.js");
  const data = sample();
  Object.assign(data, {
    step: "play",
    cyberware: ["Muscle Replac. 1"],
    bioware: [{ Name: "Cerebral Booster 1", Installed: false }],
  });
  data.attributes.Essence = 4.4;
  data.attributes.Quickness = 5;
  data.cyberAttributeBonuses.Quickness = 1;
  const actor = await Importer._createCharacterActor(data, true, false);
  expect(actor.system.creation.resourcesFinalized).toBe(true);
  expect(actor.system.creation.skillPoints).toBe(0);
  expect(actor.system.attributes.essence).toMatchObject({ value: 4.4, otherLoss: 0.6, max: 6 });
  expect(actor.items.find((i) => i.type === "bioware").system.installed).toBe(false);
  for (let n = 0; n < 2; n++) {
    const runner = Object.assign(Object.create(SR2Actor.prototype), {
      type: "character",
      system: structuredClone(actor.system),
      items: structuredClone(actor.items),
    });
    runner.prepareDerivedData();
    expect(runner.system.attributes.essence.value).toBe(4.4);
    expect(runner.system.attributes.quickness.value).toBe(4);
    expect(runner._sr2AugmentationModifiers.QCK).toBe(1);
    expect(runner.system.attributes.magic.value).toBe(4);
    runner.items.find((i) => i.type === "cyberware").system.installed = false;
    runner.prepareDerivedData();
    expect(runner.system.attributes.essence.value).toBe(5.4);
  }
});

it("links a specific focus to the newly created spell ID and imports assets for the right operator", async () => {
  const { SR2CharacterImporter: Importer } = await import("../../scripts/character-importer.js");
  const data = sample();
  Object.assign(data, {
    foci: [{ Name: "Specific Spell Focus", Rating: 2, Spell: "Sleep", Equipped: true }],
    decks: [
      {
        Name: "Fuchi Cyber-6",
        programs: [{ Name: "Analyze", Rating: 3, Loaded: true, Active: true }],
      },
    ],
    selectedDeckIndex: 0,
    vehicles: ["BMW Blitzen 2050"],
    drones: ["Mesametric Kodiak"],
  });
  const warnings = [];
  const actor = await Importer._createCharacterActor(data, true, false, warnings);
  const spell = actor.items.find((i) => i.type === "spell");
  expect(actor.items.find((i) => i.name === "Specific Spell Focus 2").system).toMatchObject({
    bondCost: 2,
    equipped: true,
    focus: { spellId: spell.id },
  });
  const [, deck, car, drone] = documents;
  expect(actor.system.operation.deckId).toBe(deck.id);
  expect(deck.system).toMatchObject({ operatorId: actor.id, responseIncrease: 2, persona: 8 });
  expect(deck.items[0].system).toMatchObject({ memorySize: 27, isLoaded: true, isActive: true });
  expect(car.system).toMatchObject({
    operatorId: actor.id,
    speed: 220,
    handling: { on: 3, off: 4 },
  });
  expect(drone.system).toMatchObject({ operatorId: actor.id, vehicleType: "drone", pilot: 2 });
  expect(warnings).toEqual([]);
});

it("preserves a real zero, warns about incomplete imports and never treats false as deck zero", async () => {
  const { SR2CharacterImporter: Importer } = await import("../../scripts/character-importer.js");
  const data = sample();
  data.attributes.Essence = 0;
  data.decks = ["Fuchi Cyber-6"];
  data.foci = [{ Name: "Specific Spell Focus 2", Spell: "Missing" }];
  data.complexForms = [{}];
  const warnings = [];
  const actor = await Importer._createCharacterActor(data, true, false, warnings);
  expect(sr2EssenceSummary(actor.system.attributes.essence, actor.items).current).toBe(0);
  expect(actor.update).not.toHaveBeenCalled();
  expect(warnings.join(" ")).toContain("complexForms");
  expect(warnings.join(" ")).toContain("Missing");
  expect(ui.notifications.warn).toHaveBeenCalled();
  await expect(Importer._createCharacterActor({})).rejects.toThrow("attributes");
});

it("handles every catalog deck, drone and vehicle without invalid numeric fields", () => {
  for (const catalog of ["cyberdeck", "vehicles", "drones"]) {
    for (const row of read("data/" + catalog + ".json")) {
      const actor =
        catalog === "cyberdeck"
          ? sr2BuildDeckActor(row)
          : sr2BuildVehicleActor(row, catalog === "drones");
      expect(actor.name.length).toBeGreaterThan(0);
      expect(JSON.stringify(actor.system)).not.toContain(":null");
    }
  }
});

it("does not double-count exported bonuses and leaves unselected inventory out of the actor", async () => {
  const data = sample();
  data.cyberware = [{ Name: "Example", Mods: "+1QCK", EssCost: 0.5 }];
  data.cyberAttributeBonuses.Quickness = 1;
  const withItems = sr2BuildImportedActorData(data);
  const withoutItems = sr2BuildImportedActorData(data, { items: [] });
  expect(withItems.system.attributes.quickness.value + 1).toBe(
    withoutItems.system.attributes.quickness.value,
  );
  expect(sr2BuildImportedItemData(data).some((i) => i.type === "cyberware")).toBe(true);
  const { SR2CharacterImporter: Importer } = await import("../../scripts/character-importer.js");
  const actor = await Importer._createCharacterActor(data, false, false);
  expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

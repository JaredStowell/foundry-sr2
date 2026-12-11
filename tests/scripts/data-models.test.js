import { beforeEach, describe, expect, it, vi } from "vitest";

class MockTypeDataModel {}

class MockField {
  constructor(options = {}) {
    this.options = options;
  }
}

class MockArrayField extends MockField {
  constructor(element, options = {}) {
    super(options);
    this.element = element;
  }
}

class MockSchemaField extends MockField {
  constructor(fields = {}, options = {}) {
    super(options);
    this.fields = fields;
  }
}

function installFieldMocks() {
  globalThis.foundry.abstract = { TypeDataModel: MockTypeDataModel };
  globalThis.foundry.data = {
    fields: {
      ArrayField: MockArrayField,
      BooleanField: MockField,
      HTMLField: MockField,
      NumberField: MockField,
      ObjectField: MockField,
      SchemaField: MockSchemaField,
      StringField: MockField,
    },
  };
}

describe("SR2 TypeDataModel registration maps", () => {
  beforeEach(() => {
    vi.resetModules();
    installFieldMocks();
  });

  it("exports a data model for each Actor and Item subtype", async () => {
    const { SR2_ACTOR_DATA_MODELS, SR2_ITEM_DATA_MODELS } =
      await import("../../scripts/data-models.js");

    expect(Object.keys(SR2_ACTOR_DATA_MODELS)).toEqual([
      "character",
      "contact",
      "follower",
      "cyberdeck",
      "vehicle",
      "spirit",
      "critter",
      "ic",
    ]);
    expect(Object.keys(SR2_ITEM_DATA_MODELS)).toEqual([
      "skill",
      "weapon",
      "armor",
      "gear",
      "cyberware",
      "bioware",
      "spell",
      "adeptpower",
      "contact",
      "program",
      "totem",
    ]);
  });

  it.each(["character", "contact", "follower"])(
    "preserves old %s Karma and lifestyle before defaults",
    async (type) => {
      const { SR2_ACTOR_DATA_MODELS: models } = await import("../../scripts/data-models.js");
      const Model = models[type];
      const legacy = {
        karma: { earned: 20 },
        pools: { karma: { total: 4, current: 3 } },
        resources: { lifestyle: "high" },
        creation: { lifestyleMonths: 3 },
      };
      const current = Model.migrateData(structuredClone(legacy));
      expect(current.pools.karma).toEqual({ total: 4, current: 3, base: 2 });
      expect(current.resources.lifestyles).toEqual([{ type: "high", months: 3 }]);
      expect(Model.migrateData(structuredClone(current))).toEqual(current);
      expect(Model.migrateData(structuredClone(legacy), { partial: true })).toEqual(legacy);
      const mixed = {
        ...legacy,
        pools: { karma: { total: 4, base: 0 } },
        resources: { lifestyle: "high", lifestyles: [{ type: "street", months: 1 }] },
      };
      expect(Model.migrateData(structuredClone(mixed))).toEqual(mixed);
      expect(Model.migrateData({})).toEqual({});
    },
  );

  it("supplies initial Magic only for missing full records and preserves numeric legacy values", async () => {
    const { SR2_ACTOR_DATA_MODELS: models } = await import("../../scripts/data-models.js");
    const Model = models.character;
    const missing = { magic: { awakened: true } };
    expect(Model.migrateData(structuredClone(missing)).attributes.magic.value).toBe(6);
    expect(Model.migrateData(structuredClone(missing), { partial: true })).toEqual(missing);
    for (const rating of [0, 2, "3", { value: 0 }]) {
      const data = Model.migrateData({ ...missing, attributes: { magic: rating } });
      expect(data.attributes.magic.value).toBe(Number(rating.value ?? rating));
      expect(Model.migrateData(structuredClone(data))).toEqual(data);
    }
  });

  it("recovers absent legacy skill fields without replacing explicit zeroes or editing partial updates", async () => {
    const {
      SR2_ITEM_DATA_MODELS: { skill },
    } = await import("../../scripts/data-models.js");
    expect(skill.migrateData({ rating: 5 })).toMatchObject({ allocatedRating: 5, baseRating: 5 });
    const custom = { baseRating: 5, allocatedRating: 0 };
    expect(skill.migrateData({ ...custom })).toEqual(custom);
    expect(skill.migrateData({ concentration: "Software" })).toEqual({ concentration: "Software" });
    expect(skill.migrateData({ baseRating: 5 }, { partial: true })).toEqual({ baseRating: 5 });
  });

  it("preserves important template defaults in generated schemas", async () => {
    const { SR2_ACTOR_DATA_MODELS, SR2_ITEM_DATA_MODELS } =
      await import("../../scripts/data-models.js");

    const characterSchema = SR2_ACTOR_DATA_MODELS.character.defineSchema();
    expect(characterSchema.biography).toBeInstanceOf(MockField);
    expect(characterSchema.biography.options.initial).toBe("");
    expect(characterSchema.resources).toBeInstanceOf(MockSchemaField);
    expect(characterSchema.resources.fields.lifestyle.options.initial).toBe("street");
    expect(characterSchema.resources.fields.lifestyles).toBeInstanceOf(MockArrayField);

    const spellSchema = SR2_ITEM_DATA_MODELS.spell.defineSchema();
    expect(spellSchema.description).toBeInstanceOf(MockField);
    expect(spellSchema.description.options.initial).toBe("");
    expect(spellSchema.spellLock.fields.assigned.options.initial).toBe(false);
    expect(spellSchema.spellLock.fields.enabled.options.initial).toBe(false);
  });
});

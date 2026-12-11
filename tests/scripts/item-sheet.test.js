import { describe, expect, it, vi } from "vitest";

describe("skill documents", () => {
  it("preserves legacy values when reading, and writes the capped allocation and all derived ratings together", async () => {
    vi.resetModules();
    globalThis.ItemSheet = class {
      async getData() {
        return {};
      }
    };
    const { SR2ItemSheet } = await import("../../scripts/item/item-sheet.js");
    const skill = {
      id: "skill",
      type: "skill",
      name: "Computer",
      parent: { system: { creation: { skillPoints: 24 } }, getRollData: () => ({}) },
      system: { baseSkill: "Computer", allocatedRating: 0, baseRating: 5 },
      toObject() {
        return { type: this.type, system: { ...this.system } };
      },
      async update(patch) {
        for (const [key, value] of Object.entries(patch))
          foundry.utils.setProperty(this, key, value);
        return this;
      },
    };
    const sheet = new SR2ItemSheet();
    sheet.item = skill;
    const legacy = await sheet.getData();
    expect(legacy.skillRatings).toMatchObject({ baseRating: 5, needsReview: true });
    expect(skill.system.allocatedRating).toBe(0);
    await sheet._updateObject(
      { target: { name: "name" } },
      { name: "Decking", "system.allocatedRating": 0 },
    );
    expect(skill.system.baseRating).toBe(5);
    skill.system.concentration = "Software";
    skill.system.specialization = "Utilities";
    const change = { target: { name: "system.allocatedRating" } };
    await sheet._updateObject(change, { "system.allocatedRating": 8, name: "Computer" });
    expect(skill.name).toBe("Decking");
    expect(skill.system).toMatchObject({
      allocatedRating: 6,
      baseRating: 4,
      concentrationRating: 6,
      specializationRating: 8,
    });
    skill.parent.system.creation.skillPoints = 0;
    await sheet._updateObject(change, { "system.allocatedRating": 8 });
    expect(skill.system.baseRating).toBe(6);
    skill.system.isFree = true;
    await sheet._updateObject(change, { "system.allocatedRating": 5 });
    expect(skill.system.allocatedRating).toBe(8);
  });
});

describe("SR2ItemSheet focus data", () => {
  it("exposes saved focus linkage and equipped state to the item template", async () => {
    vi.resetModules();
    globalThis.ItemSheet = class {
      async getData() {
        return {};
      }
    };
    const { SR2ItemSheet } = await import("../../scripts/item/item-sheet.js");
    const system = { equipped: true, focus: { spellId: "heal", spellClass: "" } };
    const sheet = Object.create(SR2ItemSheet.prototype);
    sheet.item = {
      parent: {
        getRollData: () => ({}),
        items: [{ id: "heal", name: "Heal", type: "spell" }],
      },
      toObject: () => ({ name: "Specific Spell Focus 2", type: "gear", system }),
    };
    const context = await sheet.getData();
    expect(context.system).toEqual(system);
    expect(context.focusInfo.isSpecificSpellFocus).toBe(true);
    expect(context.availableSpells).toEqual([{ id: "heal", name: "Heal" }]);
  });
});

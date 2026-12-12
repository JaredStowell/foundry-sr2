import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  sr2CanCastSpellAtForce,
  sr2CanLearnSpellAtCharacterCreation,
  sr2CanSustainAdditionalSpell,
  sr2ComputeAreaSpellRadius,
  sr2ComputeDrainValueFromCode,
  sr2ParseDrainCode,
  sr2SpellBaseTarget,
  sr2ComputeDrainTargetNumber,
  sr2ComputeMagicPoolCapForSpellSuccessTest,
  sr2ComputeRestrictedSpellEffectiveForce,
  sr2ComputeSpellNoticeTargetNumber,
  sr2ComputeSpellTargetNumber,
  sr2ComputeSustainingModifier,
  sr2ComputeDetectionSpellTargetNumber,
  sr2GetSpellResistanceAttribute,
  sr2ResolveDrain,
  sr2ResolveSpellEffect,
} from "../../../scripts/rules/spellcasting.js";

describe("spellcasting rules", () => {
  it("recognizes all catalog formulas except the explicitly special Redirect", () => {
    const spells = JSON.parse(readFileSync("data/spells.json", "utf8"));
    const manual = spells
      .filter((s) => sr2ParseDrainCode(s.Drain, 6).targetNumber == null)
      .map((s) => s.Name);
    expect(manual).toEqual(["Redirect"]);
    expect(spells.filter((s) => sr2ParseDrainCode(s.Drain, 6).wound).map((s) => s.Name)).toEqual([
      "Heal",
      "Treat",
    ]);
    expect(sr2ParseDrainCode("[(Force/2)-1]s", 7)).toEqual({
      targetNumber: 2,
      level: "S",
      wound: false,
    });
    expect(sr2ComputeDrainValueFromCode("[(F/2)bad+3]S", 6)).toBeNull();
  });
  it("uses fixed and computed TNs independently of a spell resistance test", () => {
    const actor = {
      system: {
        attributes: { body: { value: 6 }, essence: { value: 3.4 }, reaction: { value: 7 } },
      },
    };
    const base = (target) => sr2SpellBaseTarget({ system: { target } }, actor, "body");
    expect(base("10 - Essence [R]")).toBe(7);
    expect(base("4 [R]")).toBe(4);
    expect(base("Body (R)")).toBe(6);
    expect(base("2 x Reaction")).toBe(14);
  });
  it("computes spell TN modifiers and resistance attributes", () => {
    expect(
      sr2ComputeSpellTargetNumber({
        baseTargetNumber: 4,
        visibilityModifier: 2,
        coverModifier: 1,
        woundModifier: 1,
        sustainingSpells: 2,
        manaBarrierForce: 4,
        lodgeRating: 6,
      }),
    ).toBe(17);
    expect(
      sr2ComputeSpellTargetNumber({
        baseTargetNumber: 4,
        coverModifier: 6,
        touchOnly: true,
        woundModifier: 1,
      }),
    ).toBe(5);
    expect(sr2GetSpellResistanceAttribute("mana")).toBe("willpower");
    expect(sr2GetSpellResistanceAttribute("P")).toBe("body");
  });

  it("resolves resisted spells and drain staging", () => {
    expect(sr2ResolveSpellEffect({ casterSuccesses: 0, targetSuccesses: 0 })).toMatchObject({
      cast: false,
      result: "miscast",
    });
    expect(sr2ResolveSpellEffect({ casterSuccesses: 4, targetSuccesses: 4 })).toMatchObject({
      cast: true,
      result: "minimum-effect",
      minimumEffect: true,
    });
    expect(sr2ResolveSpellEffect({ casterSuccesses: 5, targetSuccesses: 2 })).toMatchObject({
      cast: true,
      result: "success",
      netSuccesses: 3,
    });

    expect(sr2ComputeDrainValueFromCode("[(F/2)+1]S", 6)).toBe(4);
    expect(sr2ComputeDrainTargetNumber({ modifiedForce: 5, criticalMisfire: true })).toBe(7);
    expect(
      sr2ResolveDrain({
        baseDrainLevel: "S",
        resistanceSuccesses: 4,
        spellForce: 7,
        casterMagic: 6,
      }),
    ).toEqual({
      applied: true,
      finalLevel: "L",
      boxes: 1,
      damageType: "physical",
    });
  });

  it("computes area radius, sustaining, and notice helpers", () => {
    expect(
      sr2ComputeAreaSpellRadius({
        magicRating: 6,
        withheldDice: 3,
        spellForce: 6,
        mode: "increase",
      }),
    ).toBe(9);
    expect(
      sr2ComputeAreaSpellRadius({
        magicRating: 6,
        withheldDice: 4,
        spellForce: 6,
        mode: "decrease",
      }),
    ).toBe(4);
    expect(
      sr2ComputeDetectionSpellTargetNumber({ subjectsOutOfSight: true, barrierRating: 3 }),
    ).toBe(9);
    expect(
      sr2ComputeSpellNoticeTargetNumber({
        casterMagic: 6,
        spellForce: 4,
        observerIsMagician: true,
      }),
    ).toBe(2);
    expect(sr2ComputeMagicPoolCapForSpellSuccessTest(6)).toBe(6);
    expect(
      sr2ComputeRestrictedSpellEffectiveForce({
        force: 4,
        exclusive: true,
        fetishType: "reusable",
      }),
    ).toBe(7);
    expect(sr2ComputeSustainingModifier(3)).toBe(6);
    expect(sr2CanSustainAdditionalSpell({ currentSustainedCount: 2, sorceryRating: 3 })).toBe(true);
    expect(sr2CanCastSpellAtForce({ learnedForce: 4, castForce: 5 })).toBe(false);
    expect(sr2CanLearnSpellAtCharacterCreation(6)).toBe(true);
  });
});

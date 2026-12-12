import { sr2MagicActionError } from "../rules/spellcasting.js";
import {
  sr2HasCreationLimits,
  sr2ReadSkillRatings,
  sr2SkillAllocationPatch,
  sr2SkillInferAllocatedRating,
} from "../sr2-rules.js";

export function sr2ResolveSkillWithPendingAllocation(
  skill,
  allocatedRatingValue,
  creationMode = false,
) {
  if (!skill || !Number.isFinite(Number(allocatedRatingValue))) return skill;

  const allocated = Number(allocatedRatingValue);
  const currentAllocated = sr2SkillInferAllocatedRating(skill.system);
  if (allocated === currentAllocated) return skill;

  const patch = sr2SkillAllocationPatch(skill.system, allocated, creationMode);
  const system = { ...skill.system };
  for (const [key, value] of Object.entries(patch)) system[key.slice(7)] = value;

  return { ...skill, name: skill.name, system };
}

export function sr2PrepareSkillRoll({
  actor,
  skill,
  rollType = "base",
  allocatedRatingValue,
} = {}) {
  if (!skill) {
    return { ok: false, reason: "missing-skill", error: "Skill not found for roll" };
  }

  const resolvedSkill = sr2ResolveSkillWithPendingAllocation(
    skill,
    allocatedRatingValue,
    sr2HasCreationLimits(actor?.system),
  );
  const ratings = sr2ReadSkillRatings(resolvedSkill.system);
  const baseSkillName = resolvedSkill.system?.baseSkill || "";
  const magicRating = Number(actor?.system?.attributes?.magic?.value) || 0;

  if (/^(sorcery|conjuring)$/i.test(baseSkillName.trim())) {
    const error = sr2MagicActionError(actor, baseSkillName.trim().toLowerCase());
    if (error || magicRating <= 0) {
      return {
        ok: false,
        reason: magicRating <= 0 ? "missing-magic" : "restricted-magic",
        error: error || "Sorcery and Conjuring require a Magic rating.",
      };
    }
  }

  let skillRating = 0;
  let title = resolvedSkill.name || resolvedSkill.system?.baseSkill || "Unknown Skill";
  let rollDescription = "";

  switch (String(rollType || "base")) {
    case "concentration":
      skillRating = ratings.concentrationRating;
      if (!resolvedSkill.system?.concentration) {
        return {
          ok: false,
          reason: "missing-concentration",
          warning: "No concentration selected for this skill.",
        };
      }
      title = `${resolvedSkill.system.baseSkill || resolvedSkill.name} (${resolvedSkill.system.concentration})`;
      rollDescription = "Concentration";
      break;
    case "specialization":
      skillRating = ratings.specializationRating;
      if (!resolvedSkill.system?.specialization) {
        return {
          ok: false,
          reason: "missing-specialization",
          warning: "No specialization entered for this skill.",
        };
      }
      title = `${resolvedSkill.system.baseSkill || resolvedSkill.name} [${resolvedSkill.system.specialization}]`;
      rollDescription = "Specialization";
      break;
    case "base":
    default:
      skillRating = ratings.baseRating;
      rollDescription = "Base Skill";
      title = resolvedSkill.system?.baseSkill || resolvedSkill.name || "Unknown Skill";
      if (resolvedSkill.system?.baseSkill === "Language" && resolvedSkill.name) {
        title = resolvedSkill.name;
      }
      break;
  }

  const dicePool = Math.max(1, skillRating);
  return {
    ok: true,
    skill: resolvedSkill,
    baseSkillName,
    skillRating,
    dicePool,
    rollDescription,
    title,
    finalTitle: `${title} (${rollDescription})`,
    isDefaulting: skillRating < 1,
  };
}

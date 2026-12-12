import {
  sr2HasCreationLimits,
  sr2SkillAllocationPatch,
  sr2SkillInferAllocatedRating,
} from "../sr2-rules.js";
import { sr2MagicActionError } from "../rules/spellcasting.js";
import { sr2SaveSheetFields } from "./document-writes.js";

const base = "system.baseSkill";
const concentration = "system.concentration";
const specialization = "system.specialization";
const allocation = "system.allocatedRating";
const fields = [base, concentration, specialization, allocation];

function reject(message) {
  ui.notifications.warn(message);
  return false;
}

// Run inside the owner's edit queue. A form, a +/- click and an item editor
// all derive the same four ratings from the same confirmed skill record.
export function sr2SaveSkill(owner, item, edits) {
  if (!item || item.type !== "skill") return reject("Skill no longer available. Reopen the sheet.");
  const patch = { ...edits };
  const system = item.system;
  if (system.isFree) {
    for (const key of [...fields, "name"]) delete patch[key];
  }
  if (!fields.some((key) => Object.hasOwn(patch, key)))
    return sr2SaveSheetFields(owner, item, patch);

  const baseSkill = patch[base] ?? system.baseSkill ?? "";
  const changingBase = baseSkill !== (system.baseSkill ?? "");
  if (changingBase) {
    if (
      baseSkill &&
      baseSkill !== "Language" &&
      owner.items?.some?.(
        (other) =>
          other.type === "skill" && other.id !== item.id && other.system.baseSkill === baseSkill,
      )
    )
      return reject(
        "This skill is already on the sheet. Only languages may have multiple entries.",
      );
    if (owner !== item && ["Sorcery", "Conjuring"].includes(baseSkill)) {
      const error = sr2MagicActionError(owner, baseSkill.toLowerCase());
      if (error) return reject(error);
    }
    patch.name = baseSkill || "New Skill";
    patch[concentration] = "";
    patch[specialization] = "";
  } else if (!baseSkill || baseSkill === "Language") {
    if (patch[concentration] || patch[specialization])
      return reject("Choose a non-language skill before entering a concentration.");
  } else if (Object.hasOwn(patch, concentration) && patch[concentration] !== system.concentration) {
    // Changing the parent must not silently move a narrow rating to a new subject.
    if (!patch[concentration] || !Object.hasOwn(patch, specialization)) patch[specialization] = "";
  }

  const next = {
    baseSkill,
    concentration: patch[concentration] ?? system.concentration,
    specialization: patch[specialization] ?? system.specialization,
  };
  if (next.specialization && !next.concentration && Object.hasOwn(patch, specialization))
    return reject("Specialization requires a Concentration.");
  const requested = patch[allocation] ?? sr2SkillInferAllocatedRating(system);
  Object.assign(
    patch,
    sr2SkillAllocationPatch(next, requested, sr2HasCreationLimits(owner.system)),
  );
  return sr2SaveSheetFields(owner, item, patch);
}

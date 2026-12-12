import {
  SR2_CONTACT_ARCHETYPES,
  SR2_FOLLOWER_ARCHETYPES,
  sr2AreContactLevelsEnabled,
  sr2BuildBiowareItemData,
  sr2BuildContactBiography,
  sr2BuildCyberwareItemData,
  sr2BuildSpellItemData,
  sr2FreeLanguageSkills,
  sr2NormalizeCatalogName,
} from "../actor-creation.js";
import {
  sr2GetRacialAttributeBounds,
  sr2GetRacialTraits,
  sr2NormalizeContactLevel,
} from "../sr2-rules.js";

const gang = ["gangMember", "tribesman"];
const types = ["contact", "follower"];

export function sr2ConnectionChoices(type, levels = sr2AreContactLevelsEnabled()) {
  if (!types.includes(type)) return {};
  if (type === "contact") return SR2_CONTACT_ARCHETYPES;
  if (!levels) return SR2_FOLLOWER_ARCHETYPES;
  return {
    ...Object.fromEntries(gang.map((key) => [key, SR2_FOLLOWER_ARCHETYPES[key]])),
    ...SR2_CONTACT_ARCHETYPES,
  };
}

export function sr2ConnectionName(type, template, leaderName) {
  const label = template?.label || (type === "contact" ? "Contact" : "Follower");
  const name = type === "follower" && template ? `${label} Follower` : label;
  return leaderName ? `${name} - ${leaderName}` : name;
}

function skillData(skill, limit) {
  return {
    type: "skill",
    name: skill.baseSkill,
    system: {
      baseSkill: skill.baseSkill,
      allocatedRating: limit(skill.allocatedRating ?? skill.baseRating),
      baseRating: limit(skill.baseRating),
      concentrationRating: limit(skill.concentrationRating),
      specializationRating: limit(skill.specializationRating),
      concentration: skill.concentration ?? "",
      specialization: skill.specialization ?? "",
      category: skill.category ?? "active",
      requiresConcentration: false,
    },
  };
}

function itemKey(item) {
  const system = item.system;
  const parts =
    item.type === "skill"
      ? [
          system.baseSkill || item.name,
          system.concentration,
          system.specialization,
          system.freeLanguageType,
        ]
      : [item.name];
  return [item.type, ...parts.map((part) => sr2NormalizeCatalogName(part))].join("|");
}

async function starterItems(template, system, limit, existing) {
  const magic = template?.magic;
  const additions = [
    ...sr2FreeLanguageSkills(system),
    ...(template?.skills ?? []).map((skill) => skillData(skill, limit)),
    ...(template?.cyberware ?? []).map((name) => sr2BuildCyberwareItemData(name)),
    ...(template?.bioware ?? []).map((name) => sr2BuildBiowareItemData(name)),
  ];
  if (magic?.awakened && !magic.physicalAdept) {
    for (const spell of template.spells ?? []) {
      if (spell.name)
        additions.push(sr2BuildSpellItemData(spell.name, { force: spell.force ?? 1 }));
    }
  }
  const seen = new Set(existing.map(itemKey));
  const items = [...existing];
  for (const item of await Promise.all(additions)) {
    const key = itemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ ...item, _id: foundry.utils.randomID() });
  }
  return items;
}

// Prepare a single source before Foundry persists or opens the new sheet.
// No asynchronous post-create template writes can overwrite the first edit.
export async function sr2PrepareConnectionSource(actor, options = {}) {
  if (!types.includes(actor.type) || options.sr2CharacterImport || actor.pack) return;
  const key = `${actor.type}BootstrapApplied`;
  if (actor.getFlag("shadowrun2e", key)) return;
  const data = actor.toObject(true);
  const { system, type } = data;
  const details = system.details;
  const levels = sr2AreContactLevelsEnabled();
  const catalog = sr2ConnectionChoices(type, levels);
  const archetype = details.archetype;
  const template = Object.hasOwn(catalog, archetype) ? catalog[archetype] : null;
  const capped = levels && type === "follower" && gang.includes(archetype);
  const limit = (value) => (capped ? Math.min(3, Number(value) || 0) : Number(value) || 0);
  if (type === "contact") details.contactLevel = sr2NormalizeContactLevel(details.contactLevel);
  if (template?.metatype) details.metatype = template.metatype;
  details.traits = sr2GetRacialTraits(details.metatype);
  const bounds = sr2GetRacialAttributeBounds(details.metatype);
  for (const [name, range] of Object.entries(bounds)) {
    if (system.attributes[name]) Object.assign(system.attributes[name], range);
  }
  for (const [name, value] of Object.entries(template?.attributes ?? {})) {
    if (system.attributes[name]) system.attributes[name].value = limit(value);
  }
  if (template?.magic) {
    Object.assign(system.magic, template.magic);
    if (
      (template.magic.awakened || template.magic.physicalAdept) &&
      template.attributes?.magic == null
    )
      system.attributes.magic.value = 6;
  }
  if (type === "contact" && template && !String(system.biography ?? "").trim()) {
    system.biography = (await sr2BuildContactBiography({ archetype: template })) || "";
  }
  const items = await starterItems(template, system, limit, data.items ?? []);
  const flags = { ...data.flags?.shadowrun2e, [key]: true, metatypeBaselineApplied: true };
  const update = { system, items, flags: { ...data.flags, shadowrun2e: flags } };
  if (type === "follower" && template) {
    const leader = game.actors?.get(details.leaderId);
    update.name = sr2ConnectionName(type, template, leader?.name);
    options.sr2OfferGear = !levels || gang.includes(archetype);
  }
  actor.updateSource(update);
}

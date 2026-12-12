import { sr2ImportName, sr2ImportRows, sr2ImportRecord } from "./import-assets.js";
import {
  sr2BuildAugmentationSystemData,
  sr2ParseAugmentationModifierString,
} from "./rules/augmentation-effects.js";
import { sr2InferFocusBondCostForGearItem, sr2ParseFocusName } from "./sr2-rules.js";

const clean = (value) => String(value ?? "").trim();
const money = (value) => Number(clean(value).replace(/[¥$,\s]/g, "")) || 0;
const numeric = (value) => Math.max(0, Math.trunc(Number(value) || 0));
const enabled = (value) => value === true || value === 1 || /^(true|yes|1)$/i.test(String(value));

function augmentation(raw, type, { catalogs, warnings }) {
  const row = sr2ImportRecord(raw, catalogs?.[type]);
  const name = row.name;
  const cyber = type === "cyberware";
  if (!name) {
    warnings?.push(`Skipped unnamed ${type}.`);
    return null;
  }
  const essence = row.essence ?? row.EssCost ?? row.Essence;
  const bioIndex = row.bioIndex ?? row.BioIndex;
  if (!Number.isFinite(parseFloat(cyber ? essence : bioIndex)))
    warnings?.push(
      `${name}: missing ${cyber ? "Essence cost" : "Bio Index"}. Verify the installed cost.`,
    );
  const system = sr2BuildAugmentationSystemData({
    type,
    name,
    category: row.bodyLocation ?? row.category ?? row.Category,
    bookPage: row.bookPage ?? row.BookPage,
    cost: money(row.price ?? row.Cost),
    streetIndex: row.streetIndex ?? row.StreetIndex,
    essence,
    bioIndex,
    mods: row.mods ?? row.Mods,
    installed: enabled(row.installed ?? row.Installed ?? true),
  });
  if (row.rating != null || row.Rating != null) system.rating = numeric(row.rating ?? row.Rating);
  if (cyber) {
    system.reactionBonus = Number(row.reactionBonus) || system.reactionBonus;
    system.initiativeDice = Number(row.initiativeDice) || system.initiativeDice;
  }
  return { type, name, img: `systems/shadowrun2e/icons/${type}.svg`, system };
}

export function sr2ImportFocus(entry, item, { links, warnings } = {}) {
  const row = sr2ImportRecord(entry);
  let name = row.name || clean(row.kind ?? row.Type);
  const rating = numeric(row.rating ?? row.Rating ?? row.force ?? row.Force);
  if (!sr2ParseFocusName(name) && rating && sr2ParseFocusName(`${name} ${rating}`))
    name = `${name} ${rating}`;
  const parsed = sr2ParseFocusName(name);
  if (!parsed) {
    warnings?.push(`${name || "Unnamed focus"}: unrecognized focus. Verify its type and rating.`);
    if (!name) return null;
  }
  const category = "Magical Equipment";
  const price = money(row.price ?? row.Cost);
  const focus = {
    spellId: "",
    spellClass: clean(row.focus?.spellClass ?? row.spellClass ?? row.SpellClass ?? row.Class),
    spiritType: clean(row.focus?.spiritType ?? row.spiritType ?? row.SpiritType),
  };
  const result = {
    name,
    type: "gear",
    img: "icons/svg/item-bag.svg",
    system: {
      ...item?.system,
      category,
      price,
      focus,
      equipped: enabled(row.equipped ?? row.Equipped ?? row.active ?? row.Active),
      quantity: Math.max(1, numeric(row.quantity ?? row.Amount)),
      rating: parsed?.rating ?? rating,
      bondCost: numeric(
        row.bondCost ?? row.BondCost ?? sr2InferFocusBondCostForGearItem({ category, name, price }),
      ),
    },
  };
  if (parsed?.kind === "specific spell focus") {
    const target =
      row.spell ??
      row.Spell ??
      row.spellName ??
      row.SpellName ??
      row.focus?.spellName ??
      row.focus?.spellId ??
      row.spellId;
    const spell = sr2ImportName(target) || (typeof target === "number" ? String(target) : "");
    if (spell) links?.push({ item: result, spell });
    else warnings?.push(`${name}: choose its spell on the character sheet.`);
  }
  return result;
}

export function sr2ImportSpecialists(data, options = {}) {
  const items = [];
  for (const type of ["cyberware", "bioware"]) {
    for (const raw of sr2ImportRows(data?.[type])) {
      const item = augmentation(raw, type, options);
      if (item) items.push(item);
    }
  }
  const totem = data?.magicalTotem ?? data?.totem;
  if (totem) {
    const row = sr2ImportRecord(totem, options.catalogs?.totems);
    if (row.name)
      items.push({
        name: row.name,
        type: "totem",
        img: "icons/svg/mystery-man.svg",
        system: {
          environment: clean(row.environment ?? row.Environment),
          advantages: clean(row.advantages ?? row.Advantages),
          disadvantages: clean(row.disadvantages ?? row.Disadvantages),
          isSelected: true,
        },
      });
    else options.warnings?.push("The totem has no name. Select it on the Magic tab.");
  }
  for (const raw of sr2ImportRows(data?.foci)) {
    const item = sr2ImportFocus(raw, null, options);
    if (item) items.push(item);
  }
  return items;
}

// The source format includes both the base attributes and an aggregate bonus
// table. Subtract only the part represented by active items of the same kind.
const codes = {
  body: "BOD",
  quickness: "QCK",
  strength: "STR",
  charisma: "CHA",
  intelligence: "INT",
  willpower: "WIL",
};
export function sr2ImportedModifiers(items, adept) {
  const result = { cyberAttributeBonuses: {}, magicalAttributeBonuses: {} };
  for (const item of items) {
    const power = item.type === "adeptpower";
    if (power ? !adept : !["cyberware", "bioware"].includes(item.type) || !item.system.installed)
      continue;
    const target = power ? result.magicalAttributeBonuses : result.cyberAttributeBonuses;
    const mods = sr2ParseAugmentationModifierString(item.system.mods, {
      multiplier: power && item.system.hasLevels ? item.system.currentLevel : 1,
    });
    for (const [key, code] of Object.entries(codes)) {
      target[key] = (target[key] ?? 0) + mods[code];
    }
  }
  return result;
}

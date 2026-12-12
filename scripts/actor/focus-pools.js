import { sr2ParseFocusName } from "../sr2-rules.js";
import { SR2_SPELL_CLASS_LABELS, sr2NormalizeSpellClass } from "./actor-sheet-helpers.js";

const normalize = (name) =>
  String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
const validId = (id) => typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id);
export const sr2FocusPath = (id) => `flags.shadowrun2e.focusSpent.${id}`;

export function sr2FocusRefreshPatch(actor) {
  const patch = {};
  for (const [id, spent] of Object.entries(actor?.flags?.shadowrun2e?.focusSpent ?? {})) {
    if (validId(id) && Number(spent) > 0) patch[sr2FocusPath(id)] = 0;
  }
  return patch;
}

// Store only dice spent per embedded item. Rating, eligibility and links always
// come from the live item, including when a roll dialog has been open for a while.
export function sr2LiveFocusPool(actor, { focusId, spellId, spiritType, key }) {
  if (!validId(focusId)) return null;
  const item = actor.items.get(focusId);
  if (item?.type !== "gear" || !item.system?.equipped) return null;
  const focus = sr2ParseFocusName(item.name);
  if (!focus) return null;
  const link = item.system.focus;
  let kind;
  let label;
  if (spellId) {
    const spell = actor.items.get(spellId);
    if (spell?.type !== "spell") return null;
    if (focus.kind === "specific spell focus" && link?.spellId === spellId) {
      kind = "specific";
      label = spell.name;
    } else if (focus.kind === "spell type focus") {
      const category = sr2NormalizeSpellClass(link?.spellClass);
      if (!category || category !== sr2NormalizeSpellClass(spell.system?.class)) return null;
      kind = "category";
      label = SR2_SPELL_CLASS_LABELS[category];
    }
  } else if (
    focus.kind === "spirit focus" &&
    normalize(spiritType) &&
    normalize(link?.spiritType) === normalize(spiritType)
  ) {
    kind = "spirit";
    label = link.spiritType;
  }
  if (!kind) return null;
  const poolKey = `focus-${kind}-${focusId}`;
  if (key && key !== poolKey) return null;
  const spent = Math.max(
    0,
    Math.trunc(Number(actor.flags?.shadowrun2e?.focusSpent?.[focusId]) || 0),
  );
  return {
    key: poolKey,
    focusId,
    spellId,
    spiritType,
    spent,
    isActorPool: false,
    name: `${item.name} (${label})`,
    max: focus.rating,
    current: Math.max(0, focus.rating - spent),
  };
}

export function sr2FocusPools(actor, context) {
  return actor.items
    .filter((i) => i.type === "gear" && i.system?.equipped)
    .map((item) => sr2LiveFocusPool(actor, { focusId: item.id, ...context }))
    .filter(Boolean);
}

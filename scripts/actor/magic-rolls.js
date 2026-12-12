import { sr2ApplyDamageToActor } from "./actor-sheet-helpers.js";
import { sr2SummarizeDrainApplication } from "../rules/spell-resolution.js";
import { SR2_DAMAGE_LEVELS, sr2ComputeDrainTargetNumber } from "../rules/spellcasting.js";
import { sr2ActionFlags } from "../audit/messages.js";
import { sr2AuditIssue } from "../audit/history.js";
import { sr2ApplyMessageMode } from "../utils/chat-mode.js";

export function sr2MagicText(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function sr2WoundSelector(level) {
  const labels = { L: "Light", M: "Moderate", S: "Serious", D: "Deadly" };
  return `<div class="target-number-section">
    <label for="sr2-drain-level"><strong>Wound before healing</strong></label>
    <select id="sr2-drain-level" name="woundLevel">
      <option value="">Resolve Drain manually</option>
      ${SR2_DAMAGE_LEVELS.map(
        (key) =>
          `<option value="${key}" ${level === key ? "selected" : ""}>${labels[key]} (${key})</option>`,
      ).join("")}
    </select>
  </div>`;
}

// Both tests use two hits per stage. Spirit Force is compared with Charisma
// for Physical Drain, spell Force with the caster's effective Magic.
export async function sr2RollDrain(
  sheet,
  {
    force,
    title,
    baseLevel,
    modifiedForce,
    threshold,
    criticalMisfire = false,
    focusPools,
    conjuring = false,
  },
) {
  const actor = sheet.actor;
  const attribute = conjuring ? "Charisma" : "Willpower";
  const dice = Number(actor.system.attributes?.[attribute.toLowerCase()]?.value) || 0;
  const tn =
    modifiedForce == null ? null : sr2ComputeDrainTargetNumber({ modifiedForce, criticalMisfire });
  const knownLevel = SR2_DAMAGE_LEVELS.includes(baseLevel);
  let result;
  if (knownLevel && tn != null && tn <= 30 && dice > 0) {
    try {
      result = await sheet._showTargetNumberDialog(dice, title, "drain", tn, null, {
        baseSkillName: conjuring ? "Conjuring" : "Sorcery",
        additionalPools: focusPools,
      });
    } catch (error) {
      console.warn("SR2E | Drain roll interrupted", error);
    }
  }
  if (!result?.rolled || !result.rollResult) {
    const remaining = focusPools.reduce((sum, pool) => sum + pool.current, 0);
    const detail =
      `${dice} ${attribute} dice vs TN ${tn ?? "to confirm"}, Force ${force}` +
      (knownLevel ? `, base ${baseLevel}` : ", confirm base wound level") +
      (remaining ? `, ${remaining} focus dice available` : "");
    ui.notifications.warn(
      "Drain is still pending. Resolve it separately without repeating the action.",
    );
    return `Pending · ${detail}`;
  }
  const drain = sr2SummarizeDrainApplication({
    baseDrainLevel: baseLevel,
    modifiedForce,
    criticalMisfire,
    resistanceSuccesses: Number(result.rollResult.successes) || 0,
    spellForce: force,
    casterMagic: threshold,
  });
  const detail = `base ${baseLevel}, TN ${result.finalTargetNumber ?? tn}`;
  if (!drain.applied || !drain.boxes) return `No Drain (${detail})`;
  let saved = false;
  try {
    saved = await sr2ApplyDamageToActor(actor, drain.damageType, drain.boxes);
  } catch (error) {
    console.warn("SR2E | Drain damage unconfirmed", error);
  }
  if (!saved) ui.notifications.warn("Check the caster's condition before applying Drain manually.");
  return `${drain.finalLevel} ${drain.damageType === "physical" ? "Physical" : "Stun"} (${drain.boxes} boxes)${saved ? "" : " · update unconfirmed"} · ${detail}`;
}

export async function sr2PostMagicResult(actor, { title, name, target, effect, damage, drain }) {
  const outcome = [effect, damage, `Drain ${drain}`].filter(Boolean).join(" · ");
  const label = target ? `${name} · ${target.name}` : name;
  const fields = [
    ["Target", target?.name],
    ["Effect", effect],
    ["Combat Spell Damage", damage],
    ["Drain", drain],
  ].filter(([, value]) => value);
  try {
    const message = await ChatMessage.create(
      sr2ApplyMessageMode({
        flags: sr2ActionFlags(actor, label, outcome),
        user: game.user.id,
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `<div class="sr2-combat-resolution"><h3>${sr2MagicText(title)}</h3>${fields
          .map(([key, value]) => `<p><strong>${key}:</strong> ${sr2MagicText(value)}</p>`)
          .join("")}</div>`,
      }),
    );
    if (message) return;
  } catch (error) {
    console.warn("SR2E | Resolution card unavailable", error);
  }
  // A failed card is not a failed roll. Repeating the action can apply damage twice.
  sr2AuditIssue(
    actor,
    "Resolution card unconfirmed",
    "Check the result and condition tracks before retrying.",
  );
  ui.notifications.warn(`Action rolled. Check the condition tracks. Drain ${sr2MagicText(drain)}`);
}

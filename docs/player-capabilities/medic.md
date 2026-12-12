# Medic

[All roles](README.md) · [Every runner](all-runners.md) · [Gaps](gaps.md) · [Bug numbers](../code-review.md)

This is a **tabletop character role**. Use Biotech, relevant knowledge, a medkit and contacts together with the game’s condition monitors. Magical treatment requires an eligible spellcaster. The following checks are SR2 game mechanics.

## At the table

| What you should be able to do | Current play |
| --- | --- |
| Identify Stun, Physical, overflow and the time since the fictional injury. Record previous treatment and a magician’s special requirements. | **Partial** — Two character tracks exist. Note elapsed time, overflow above ten, stabilization and prior treatment separately. |
| Use Biotech on eligible Physical damage during the first game hour, before magical healing. Apply damage level, natural Body, circumstances, equipment and magician modifiers. | **Manual** — Roll the Biotech skill at the table’s TN. There is no patient-linked form, eligibility check or treatment timer. |
| Apply at most one stage of first-aid improvement to a non-Deadly wound. Use the special stabilization procedure for Deadly damage. | **Manual** — Divide the game’s treatment time by successes and update the patient once. Track interrupted attempts, stabilization, overflow and medical contacts. |
| Coordinate Treat within one hour or Heal at any time. Check for prior healing, sustain to permanence and apply the correct effect and wound-based Drain. | **Partial** — The [spell procedure](magic.md#sorcery) uses target Essence and the chosen wound for Heal and Treat. Review eligibility and patient recovery with the GM. **B15** |
| Track Stun rest, staged Physical recovery, clinic fees, permanent effects, and Magic loss checks for awakened patients. | **Manual** — Use the rule tables and record time, payment, progression and lost ratings. An explicit zero stays at zero on reopening. Record any individual powers lost with the GM. |

## Table check

For an SR2 character with Moderate Physical damage, natural Body 3 and normal conditions, a medkit and no magical modifier, use Biotech TN 6. Two successes take ten game minutes and lower the wound to Light. Leave Stun alone and record the attempt. A Deadly result needs a separate stabilization check.

[Damage and healing](../../RULES.md#damage-and-healing) · [First aid rules](../../RULES.md#first-aid-biotech) · [Damage updates](../../scripts/actor/actor-sheet-helpers.js#L205-L232) · [Drain calculations](../../scripts/rules/spellcasting.js#L148-L204)

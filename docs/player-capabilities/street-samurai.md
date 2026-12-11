# Street Samurai

[All roles](README.md) · [Every runner](all-runners.md) · [Gaps](gaps.md) · [Bug numbers](../code-review.md)

Build a physically augmented combat specialist. Use the [core example](../../RULES.md#street-samurai) as a worksheet. There is no matching Street Samurai entry in the follower gear catalog. A custom character can still buy the relevant skills and augmentations.

## At the table

| What you should be able to do | Current play |
| --- | --- |
| Buy and install cyberware and bioware, keep natural ratings visible, and reconcile Essence, Bio Index, physical modifiers, vision and initiative. | **Partial** — The Augmentations tab applies recognized modifier strings. Compare the final ratings after installation. Check sensory effects, stacking restrictions and disabled equipment manually. |
| Choose the appropriate combat skill and its rating for each action, use gear links and distinguish ordinary skill, melee and ranged rolls. | **Partial** — Use Skills or a linked Gear action. Check the linked rating before the roll. The fallback may select another available skill. A standalone skill roll does not resolve an exchange. |
| Track action phases, surprise, movement, injury modifiers and remaining defensive dice. Apply armor and any heavy armor penalty. | **Partial** — Foundry Combat handles repeated phases. Verify wound and tie modifiers, movement and action limits, **B12–B13**. |
| Use Combat Pool up to the offensive skill cap. Reserve dice for opposition or Damage Resistance, handle a clean miss and record staged damage once. | **Partial** — The sheet has single-target exchanges and tracks dice sources. Ignore unrelated pool offers, check ownership, armor and damage, and handle unsupported targets manually. **B03–B04** |
| Recover, pay for replacements or upgrades and advance skills. Preserve the distinction between a bought rating and an implant bonus. | **Manual** — Update the character and expenses with the GM. Track overflow, treatment and downtime as described for the [Medic](medic.md). |

## Table check

The sample’s modified Quickness 5 and Intelligence 5 give Reaction 5 before the direct +4 bonus. Expect Reaction 9, initiative 3d6 + 9 and Combat Pool 7 with Willpower 5, before armor penalties. With five skill dice, spend five Combat dice and leave two for defense. At initiative 24, check phases 24, 14 and 4.

[Combat](../../RULES.md#combat) · [Attribute math](../../scripts/actor/actor.js#L104-L171) · [Item and skill selection](../../scripts/actor/actor-sheet-helpers.js#L238-L335) · [Resolution](../../scripts/rules/combat-resolution.js)

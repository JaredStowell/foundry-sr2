# Magic at the table

[Every runner](all-runners.md) · [Choose a path](README.md) · [Gaps](gaps.md) · [Bug numbers](../code-review.md)

Start with your path. The sheet’s Awakened and Physical Adept switches cannot express every [adept restriction](../../RULES.md#adepts). Keep the chosen path in the character notes and enforce the following limits at the table.

| Path | Cast spells | Conjure | Perceive astrally | Project |
| --- | --- | --- | --- | --- |
| [Hermetic Mage](mage.md) | Yes | Elementals | Yes | Yes |
| [Shaman](shaman.md) | Yes, with totem modifiers | Nature spirits | Yes | Yes |
| [Sorcerer](sorcerer.md) | Yes | No | No | No |
| [Conjurer](conjurer.md) | No | By tradition | No | No |
| [Shamanic Adept](shamanic-adept.md) | Totem purposes only | Totem domains only | Yes | Yes |
| [Physical Adept](physical-adept.md) | No | No | With the 2-point power | No |

Shamanic adepts retain defensive use of both skills and forgo the usual totem bonus dice. Physical adepts may use Sorcery for astral combat when perceiving. **Check Magic after injury or Essence loss.** An explicit zero survives reopening. The Magic tab warns when the rating reaches zero. A power focus cannot restart casting. For an older sheet, check the intended rating against the original record. Track which powers are lost with the GM.

## Foci

During creation spend **nuyen for the item** and **Force Points for the bond**. Later, pay the bond in Karma. A focus has one bonded magician. Activation normally costs a Simple Action. Count active foci against Intelligence. Losing possession deactivates a normal focus, while recovering it preserves the bond. A transferred focus needs a new bond. Spell locks have special placement rules.

On the sheet, browse **Gear → Browse Equipment** and keep the catalog name including its rating. Edit the gear item to select a linked spell, category or spirit type. Check **Equipped**. The system infers the kind and dice from the name, so changing only the numeric Rating field will not change the parsed bonus. Equipping is currently the main switch. Record ownership, payment and activation separately. The sheet tracks each matching focus by item through casting, summoning and Drain. Refill action pools restores the dice.

| Focus | Bond cost | What the player should get | Current play |
| --- | --- | --- | --- |
| Specific spell | Rating | Extra dice for one bonded spell, divided between casting and its Drain. Never Spell Defense or resistance to another caster. | **Partial** — choose the exact owned spell. Spent dice stay spent on the next cast until refresh. **B14** |
| Spell Type (category) | 3 × rating | Choose Combat, Detection, Health, Illusion or Manipulation. Add dice for matching casts, Drain or personal resistance to that category. Never donate these as Spell Defense. | **Partial** — casting and Drain match the category. Incoming resistance omits it. Check **B14**. |
| Spirit | 2 × rating | Specify one spirit type. Share its dice across summoning, control, banishing and related Drain. | **Partial** — match the typed spirit name and split between the initial test and Drain. Other contests are manual. |
| Power | 5 × rating | Add rating to effective Magic and Magic Pool. Recheck cast limit, overcasting, and relevant Magic tests. | **Partial** — the highest equipped power focus updates effective Magic and the pool maximum. Check the remaining pool and the cast cap, **B04**. |
| Spell Lock | 1 | Link one successful sustained spell, place on its subject, activate with the proper tradition and count against the creator’s active limit. Removal breaks the link and requires rebonding. | **Partial** — the sustain toggle and selected effects exist. It does not require a purchased lock or track subject, creator, bond and removal. |
| Weapon focus | Small 4 × rating, large 5 × rating | Give its bonded, eligible wielder the Armed Combat bonus and magical status for astral and creature interactions. | **Partial** — gear and inferred bond cost exist. Apply the wielding and astral effects manually. |

**Check a focus.** At creation, Force 4 Mana Bolt plus a rating 2 specific focus and rating 1 Combat category focus costs **9 Force Points** in addition to the gear price. A matching cast offers 2 and 1 extra dice. Spend one specific die and the category die. Only one specific die remains for Drain. A different Combat spell cannot use the specific focus. Avoid spending those dice again until refresh.

## Sorcery

1. **Learn.** Record spell, category, type, range, target, duration, Drain code and learned Force. At creation, Force costs one point per level, up to 6. Later, use a teacher or formula and an adequate lodge or library. Roll Sorcery plus Magical Theory against twice Force. Divide Force days by successes, minimum one day, and pay Force in Karma on success. **Partial** — the Magic tab stores spells and Force. Handle study, time, teaching, payment and failure manually.
2. **Declare.** Pick a legal target and a casting Force from 1 to learned Force. Allocate Magic Pool to success, Drain and Spell Defense before rolling. Limit the success allocation to effective Magic. **Partial** — the sheet casts at the stored Force. Editing that field changes the spell. There is no separate casting slider or binding declaration, and the success allocation is capped at effective Magic. Additional remains available for manual adjustments.
3. **Cast.** Use Force dice plus allocated dice and matching foci. Apply sight, touch, injury, sustaining, barriers, lodges and object resistance as appropriate. Mana usually uses Willpower and physical spells Body. **Partial** — select one token and click Cast for the supported opposed path. Review the suggested TN. Spell-specific targets may require manual entry.
4. **Resolve.** Zero successes means no effect. More target successes negate the spell, a tie gives minimum effect and a win uses net successes. Damaging manipulations use Damage Resistance with half Impact instead. **Partial** — resisted combat spells leave the target unharmed. A spirit or critter can resist without a pool list. If damage is unconfirmed, check the target’s track with its owner before marking it manually.
5. **Resist Drain even on failure.** Roll Willpower plus reserved Magic and unused matching focus dice against the modified Force from the Drain code. A Rule of One misfire adds 2 TN. Each two successes reduce severity one level. Normal casts above effective Magic cause Physical Drain, otherwise Stun. **Partial** — standard Drain follows even an unconfirmed target write. If interrupted, check the pending outcome in chat or the [Audit Log](../audit-log.md). Resolve outstanding Drain once with the GM. For Heal and Treat, choose the patient’s wound level before healing. The sheet uses it to stage Drain. Confirm the patient’s actual recovery, eligibility and duration with the GM. Resolve unusual codes such as Redirect manually. **B15**
6. **Maintain or end the effect.** Mark personal sustains, apply +2 TN per sustained spell to other tests, cap at Sorcery and keep permanent spells up for their required time. Drop personal sustains before projecting. **Partial** — selected reflex effects and an invisibility marker exist. Distinguish personal concentration, locks and elemental support yourself.

**Special casts.** Handle these choices manually. The [calculation helpers](../../scripts/rules/spell-resolution.js) cover parts of the math. The sheet lacks a complete workflow.

- **Stacked spells** use one Complex Action. Allocate separately and add 2 TN per extra spell to casting and Drain.
- **Distinct targets** split the Force dice. Resolve each separately and resist full Drain per target.
- **Area spells** start with Magic in meters as the radius. Withhold up to Force dice to shrink by one meter per two dice or grow by one meter per die. Compare one roll to every eligible subject, including allies.
- **Restricted versions** are learned separately. Exclusive grants +2 effect Force and bars other spellcasting and sustaining in the same action. A matching reusable fetish grants +1 and an expendable one grants +2 and is consumed. Use base Force for Drain and apply the [restricted-use exception](../../RULES.md#restricted-use-spells-learned-as-special-versions) to Physical Drain.

**Detection.** For a limited sense, make a separate Force test against TN 4 plus injury and multiply successes by Magic for range in meters. Allocate any Magic dice separately. For general detection use TN 4 for visible subjects, 6 beyond sight or 10 in astral space, adding applicable barriers. Keep the original result for new arrivals while sustaining. Use the [detail table](../../RULES.md#detection-spells-hypersense-and-general) manually.

**Spell Defense.** Reserve Magic Pool dice at declaration for named allies in sight or yourself. Spend those dice when a protected target resists and reassign after refresh. The target dialog allows its own Magic and Karma. Ally allocations, sight changes and category-focus resistance are **manual**.

**Ritual sorcery.** Agree on eligible participants, leader, prepared space, materials and a material link or astral guide. Use one shared pool across linking, sending and casting. Account for withdrawals, detection, sustaining and each member’s Drain, even on abort. The spotter contributes no dice and still risks Drain. This is **manual**.

## Conjuring

Roll **Conjuring against spirit Force** with eligible spirit focus and applicable tradition modifiers. Successes set services. **Never add Magic Pool** to Conjuring or its Drain. Resist with **Charisma against Force** and remaining spirit focus dice, reducing one level per two successes.

| Spirit Force compared with Charisma | Starting Drain |
| --- | --- |
| Below half | Light Stun |
| At least half through equal | Moderate Stun |
| Above through double | Serious Physical |
| More than double | Deadly Physical |

**Partial** — use the Conjuring skill, enter type and Force, and finish the Charisma roll. The sheet stages and applies Drain with the remaining focus dice. Check the result in chat before making any correction. Use **Add Spirit** on Connections or Magic to record the spirit, Force, form and services. Open its sheet to change the summoner or spend a service. Older names remain text until you select an actor. The GM tracks roster and tradition limits.

**Manual** — contest control within the proper tradition, resolve uncontrolled spirits, command or release them, and banish through repeated opposed tests. Track temporary Force or Magic loss and recovery. Handle service expiry, material costs, incapacitation and spirit actions with the GM.

## Astral play

- **Perceive.** Spend a Simple Action to switch, assense auras, foci, spells and traces, apply +2 TN to purely physical tests, and accept astral exposure. Use the success table for detail.
- **Project if eligible.** Leave the body behind. Use Charisma for astral Strength, Intelligence for Quickness, Willpower for Body and twice Intelligence for Reaction. Projected initiative is 1d6 + astral Reaction + 15. Apply mid-turn transition rules. Track one Essence lost per hour away and one recovered per minute back.
- **Act and return.** Resolve astral combat and evasion with Astral Combat Pool, barriers, interception, tracking, grounding through an active focus, locating the body and returning. Keep astral actions ahead of Matrix and physical actions in the same phase.

**Partial** — the character sheet calculates a pool for nonphysical awakened characters and Spirit actors have form-sensitive initiative. Projection, assensing, astral action order, timers, combat and return are manual.

[Rules for magic](../../RULES.md#magic) · [Focus rules](../../RULES.md#foci) · [Gear fields](../../templates/item/item-sheet.html#L58-L105) · [Bond costs](../../scripts/sr2-rules.js#L522-L600) · [Casting and Conjuring](../../scripts/actor/magic-rolls.js) · [Focus tracking](../../scripts/actor/focus-pools.js) · [Spirit sheet](../../scripts/actor/spirit-sheet.js)

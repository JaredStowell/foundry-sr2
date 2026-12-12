# Every runner

[Choose your role](README.md) · [Gaps by priority](gaps.md) · [Bug review](../code-review.md)

Start with a **Character** actor. Choose a role by buying skills, equipment and magical abilities. A Decker who drives a car and a Rigger with Computer both use this same sheet. A cyberdeck or vehicle is a separate record. A contact or follower is someone linked to a runner.

The **Sheet** label means a player control exists for the stated task. **Partial** means the table supplies part of the procedure. **Manual** means the group handles the procedure, even if a calculator exists in the code. **Bug** points to a specific failure in the [review](../code-review.md). The guides use the repository’s [SR2 rules](../../RULES.md).

## Build and finish a character

| What you should be able to do | Current play |
| --- | --- |
| Use priorities A through E once each for Race, Magic, Attributes, Skills and Resources. Choose metatype, concept, personal details and background. | **Sheet** — priority creation supplies budgets, metatype choices and magical defaults. Check the campaign’s More Metahumans setting. |
| Spend points above racial baselines. See racial limits, vision, Reach, dermal armor and disease resistance where appropriate. | **Partial** — the sheet shows ratings and traits. Check situational uses and final spend with the GM. |
| See natural and modified attributes, Essence, Reaction, initiative and Magic. Install cyberware and bioware and account for Essence and Bio Index. | **Partial** — installed items and recognized modifiers feed derived values. Special interactions, conditional effects, Magic loss and different initiative modes need review. |
| Buy skills, select a concentration or specialization, and keep the point cost separate from the roll rating. Know a native language and the Street lifestyle dialect when eligible. | **Sheet** — allocation, derived ratings and free language items exist. Check duplicate skills and restrictions when importing. |
| Buy gear, armor, augmentations, spells, foci, extra contacts, a lifestyle and prepaid months. Distinguish ownership, quantity, installation and equipment in use. | **Partial** — Add and Buy have different cash effects. A linked purchase uses the leader’s creation budget or cash. Check specialist assets and any pre-existing gear separately. See [purchasing](../character-state-review.md#assets-and-purchases). |
| Record two free contacts and permitted extras such as a buddy, gang, tribe or followers. Open related actors. | **Sheet** — On Connections, add and open a Contact or Follower. Change Leader on the related sheet to transfer or unlink it. Contact Levels and Disable Buddies affect the choices. A group purchase and an individual follower are distinct. |
| Finalize with unspent resources divided by ten, plus 3d6 × ¥1,000. Normally humans start with one Karma Pool point and metahumans with two. Check the optional metatype rule. | **Partial** — completion rolls cash and clears budgets. It can retain a larger existing balance and accepts point overspend. Check the final balance and starting roll separately in [Activity](../audit-log.md). |
| Import a character and verify the same skills, gear, powers, contacts, selected tradition, linked assets, history and balances after reopening. | **Partial** — Import includes specialist gear, totems, powers, linked assets and selected contacts. Check warnings, custom items, Karma, Essence and ownership after reopening. **B07** |

Under standard priorities, a human full magician uses Magic A and an adept B. A metahuman uses Race A and Magic B or C respectively. More Metahumans changes the priority rules. For a magical character, check the path explicitly. The current adept default is physical.

**Check a new skill.** Spend four points once. Without a focus of study the rating is 4. Choosing a [concentration](../../RULES.md#concentrations-and-specializations-optional) gives base 3 and concentration 5. Choosing a specialization instead gives base 2, concentration 4 and specialization 6. Roll the narrowest rating that actually applies. With Intelligence 5, the free native language is 6 and a qualifying Street dialect is 2.

## Roll and spend dice

**Check the acting character.** Main and the roll window use the same tracked balances. **Clear picks** removes this roll’s selections. **Refill action pools** restores action dice and leaves Karma alone. **Reset all** on Main includes Karma. If two screens disagree, compare their [actor and token identities](../character-state-review.md#what-to-do-at-the-table).

1. Select the attribute or the skill’s base, concentration or specialization button. Confirm the target number (TN) with the GM. A TN change and an extra die do different things.
2. Select only eligible pool dice. **Additional** is a manual bonus and leaves the counters alone. If another spend reduces the available amount, check the adjustment. A completed roll spends tracked dice even with zero successes. Use the [Audit Log](../audit-log.md) to check any failed roll and refund before trying again.
3. Each d6 meeting the TN scores one success. A first-roll 1 fails, all initial ones cause a critical failure, and sixes continue for TNs above 6. Compare opposing successes according to the particular test. Extended tasks usually divide base time by successes.
4. For untrained tests, agree on a valid Skill Web path, roll the related skill or attribute and add 2 to the TN per circle. The generic one-die fallback does not perform that procedure.

**Quick rolls.** Type `/rtn` for a prompt or `/rtn 6 4` for six dice at TN 4. `/rtn 6d6 4` is equivalent. Chat rolls do not spend tracked dice. Drag a skill or spell from the intended character sheet to create a hotbar shortcut. Recreate old shortcuts from an unlinked token if you want them to use that token’s independent values.

| Pool | Who may use it and when | Current play |
| --- | --- | --- |
| Combat | Add Quickness, Intelligence and Willpower, divide by two and round down. Apply bonuses and heavy armor penalties. Offensive additions cap at the skill. Damage Resistance can use the remainder. | **Partial** — tracked, with attack caps and resistance rolls. The heavy armor check is heuristic. |
| Magic | Eligible spellcasters use applicable Sorcery plus active power focus and conditional modifiers. Divide it among casting, Drain and Spell Defense. | **Partial** — [Focus dice](magic.md#foci) carry across casts and Drain until refresh. Reserve ally defense manually. |
| Hacking | [Deckers](decker.md) use the appropriate Computer rating plus Matrix Reaction with an eligible deck. | **Partial** — Select Cyberdeck and Initiative mode on Main. Response Increase feeds the calculation. Terminal mode removes Hacking. Check eligibility manually. |
| Control | [Riggers](rigger.md) use Reaction adjusted for the installed rig while rigging. | **Partial** — Choose Rigged on Main for initiative. Reserve Position dice manually after each refresh. |
| Astral Combat | Eligible astral combatants use half the sum of Intelligence, Willpower and Charisma, rounded down. For astral contests and resistance, never spellcasting. | **Partial** — full spellcasters have a counter. Check access, form and use manually. |
| Karma | Add at most one die per base die. Other uses include rerolls, avoiding a critical failure and buying successes. | **Partial** — check the standard limit yourself (**B04**). Track other spends, permanent loss and team votes by hand. |

The sheet also derives **Task Pool** from modified Intelligence. The [core pool list](../../RULES.md#dice-pools-details) does not give every runner a general Task Pool. Confirm the table’s rule before using it. A listed pool is not proof of eligibility.

**Karma choices.** Reroll only failures for one point, then two more for a second reroll, then three, and so on. Spend one to turn an all-ones roll into an ordinary failure and stop there. After at least one normal success, you can permanently give up one pool point per extra success. A team contribution permanently leaves the personal pool. Get a majority vote before spending team points.

## Run a scene

| What you should be able to do | Current play |
| --- | --- |
| Test perception, knowledge, language, stealth and social skills. Compare individual or group results and learn the appropriate detail. | **Partial** — individual rolls work. Set modifiers and interpret results with the GM. See [Detective](detective.md), [Face](face.md) and [Infiltrator](infiltrator.md). |
| Roll initiative for your token, declare slowest first and resolve fastest first. Act again at intervals of ten while positive. Delay or interrupt when allowed. | **Partial** — Select the mode on Main. Combat applies injury and Reaction tie breaks. Use Delay or Intervene in Quick Actions. Some player requests require a connected GM. **B12–B13** |
| Spend a Free Action and either two Simple Actions or one Complex Action. Track surprise, interception, walking, running and movement modifiers. | **Manual** — track actions and distance on the scene. Walk Quickness meters per phase. Run in one phase per turn at ×2 for dwarfs and trolls or ×3 for other core metatypes. |
| Resolve a targeted ranged or melee exchange, counterattack where allowed, resist damage and mark the correct track. | **Partial** — one-target rolls, some modifiers, armor, opposing rolls, staging and chat summaries exist. Check ownership, target type and available pools. Handle multiple targets and unusual effects with the GM. |
| Recover action pools at the start of your own action, keep unused dice until then and respect a delayed action’s original refresh. | **Partial** — automatic refresh is configurable. A delayed intervention skips another refresh. Use **Refill action pools** if needed. **Reset all** includes Karma, which normally refreshes per encounter. |
| Track Stun and Physical, overflow, unconsciousness, recovery, medical costs and lasting effects. | **Partial** — two ten-box monitors, Stun carry and some injury modifiers exist. Keep a separate record beyond ten Physical. See [Medic](medic.md). |

**Read the monitors.** Light, Moderate, Serious and Deadly wounds mark 1, 3, 6 and 10 boxes respectively. Light through Serious add 1, 2 or 3 to most TNs and subtract the same amount from Reaction for initiative. Damage resistance and avoidance are exceptions. Check both tracks before acting. A Deadly result or Reaction reduced to zero prevents normal actions. See [injury modifiers](../../RULES.md#injury-modifiers).

## Between runs

- **Sheet** — maintain nuyen, lifestyle entries, items, contacts and earned Karma. Keep a separate spend record for advancement.
- **Partial** — reconcile Good Karma and Karma Pool awards. The implementation adds a point per **full ten** earned. [The written rule](../../RULES.md#good-karma-vs-karma-pool) rounds the tenth up. Agree on the convention before changing a campaign.
- **Manual** — raise an attribute by paying its new rating in Good Karma. Going above racial maximum needs approval and double cost. Reaction, Essence and Magic cannot be raised directly this way.
- **Manual** — buy the first point of a new skill for one Good Karma. For a one-point increase, multiply the new rating by two for a general skill, 1.5 for a concentration or one for a specialization or language. Record training, upkeep, availability, resale, reputation and team Karma.

**Table check.** Start with initiative 23 and act on 23, 13 and 3. Spend two Combat dice and one Karma on 23. At 13, Combat should refill while Karma stays spent. Close and reopen the sheet and verify both balances.

[Creation](../../scripts/hooks/priority-bootstrap.js) · [Actor math](../../scripts/actor/actor.js) · [Character sheet](../../scripts/actor/actor-sheet.js) · [Pool refresh](../../scripts/hooks/pool-auto-refresh.js) · [Combat](../../scripts/combat/sr2-combat.js) · [Skills](../../RULES.md#skills) · [Karma](../../RULES.md#karma)

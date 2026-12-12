# Gameplay bug review

The original review used [main at 1337fba](https://github.com/JaredStowell/foundry-sr2/commit/1337fbaed771b5bcdff9de5ae322412f8f4da71e). The numbered cases and code line links below preserve that baseline. For current play, use the [player guides](player-capabilities/README.md), [prioritized gaps](player-capabilities/gaps.md) and [token and pool checks](character-state-review.md).

## Current status on main

| Cases | Current behavior | Remaining work |
| --- | --- | --- |
| B01–B03 | A resisted combat spell causes no damage. A successful tie still gets minimum effect. Supported single-track targets can resist without pools. Drain is still offered after a failed target save. | Resolve a pending Drain or an unconfirmed target change with the GM once. Check [the log](audit-log.md) before retrying. |
| B04 | Additional dice and manual pool choices are intentional. | Offer optional eligibility guidance while preserving the override. |
| B05–B06 | Browser and kit purchases coordinate the payer, verify receipts and credit identifiable missing items. | Reconcile ambiguous orders and older gear with no recorded payer. Test concurrent buyers in Foundry. |
| B07 | Imports carry specialist items, linked assets, totems, contacts, Essence and spent Karma. Unsupported entries produce warnings. | Check warnings and compare the source sheet, especially custom items. |
| B08 | Skill macros work without a form. New token shortcuts retain the originating item UUID. | Recreate old shortcuts that must act on an independent token. |
| B09–B11 | Main links a deck, uses Response Increase, supports mode changes and shows Hacking and Control. Deck edits enforce persona, memory and load limits. | Repair legacy records. Handle program execution, Position and chase timing with the GM. |
| B12–B13 | Initiative includes injury and uses natural Reaction to break adjusted ties. Quick Actions supports Delay and Intervene. A held action does not get a second refill. | Verify owner requests and the active GM in a live encounter. |
| B14–B16 | Focus dice carry across casts and Drain until refresh. Heal and Treat use the selected wound. Conjuring stages and applies Drain. Physical adepts cannot cast or summon. | Check [special paths and manual effects](player-capabilities/magic.md). |
| B17–B18 | The active coordinator orders participating clients’ edits. A failed roll returns unchanged tracked balances. A completed roll still spends dice on zero hits. | Live sessions, reconnects, outside macros and mixed client versions need care. Check disputed edits in the log. |
| B19 | A saved zero stays zero. A power focus cannot restore it. Magic and Astral pools, casting and physical adept bonuses reflect the loss. | Check older characters that previously relied on an implicit starting value. Resolve individual lost powers and injury checks with the GM. |

### Current verification

Run `node scripts/dev/typecheck.mjs`, `node --test scripts/dev/actor-sheet-save-helpers.test.mjs`, `pnpm test` and `node scripts/dev/audit-character-state.mjs --strict`. The state check covers specific regressions. It does not certify every numbered case. The [startup test](../tests/e2e/system-startup.test.js) exercises registration, `/rtn` and both roles’ audit views with simulated Foundry services. The gallery covers 70 screens and 128 tab panels. The current run passed 501 Vitest cases, three Node tests and 41 state comparisons. A live multiplayer Foundry 14 session remains unverified. See the [session checklist](session-check.md).

### Original evidence

The existing suite passed (317 Vitest cases and three Node save tests), as did the syntax sweep. Additional local checks exercised the production actor, sheet, item browser, combat, and import methods with in-memory documents. Dice outcomes and rejected writes were supplied deterministically. Pool checks used the actual dialog HTML and callbacks in jsdom.

The [standalone gallery](../scripts/dev/preview/README.md) rendered 69 of 69 variants and 128 tab panels in Chrome. Its linked-focus preview also showed Hacking and Control on a spell cast. No live multiplayer Foundry world was available. Actual permissions, document validation and event timing still need a Foundry 14 pass.

## High impact

### B01 Resisted combat spells still deal damage

[Cast handler](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2803-L2835) · [Effect comparison](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/rules/spellcasting.js#L112-L127) · [Damage staging](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/rules/spell-resolution.js#L191-L216)

Cast Force 4 Mana Bolt with one success against two resistance successes. Chat says “Target resisted the spell.” The target still gains **6 Physical boxes**. The comparison returns zero net successes, then the handler stages the base Serious damage unconditionally. A tie also has zero net successes but legitimately gets minimum effect.

**Regression check** — gate damage on the effect result. Test a loss, tie, win and zero-success cast. Only a tie or win can damage the target. Drain still follows all four attempts.

### B02 The target write can bypass Drain

[Target update and Drain](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2823-L2887) · [Error handling](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2921-L2924)

Resolve a successful Mana Bolt, then cancel the Drain dialog. The target keeps six boxes and the caster has no recorded outstanding Drain. If the target update rejects instead, the outer catch ends the cast before a Drain prompt appears. Rejection was simulated, including the case a player cannot update another actor.

**Regression check** — after the casting roll, resolve or visibly queue exactly one Drain obligation even when target application fails, is deferred to the GM, or the dialog closes. Retrying either step must never reapply the other.

### B03 Resistance can throw on spirits and critters

[Pool lookup](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2004-L2038) · [Target dialog](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2790-L2801) · [Actor shapes](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/data-models.js#L177-L203) · [Damage writer](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet-helpers.js#L202-L211)

Open resistance for a spirit with Willpower 4. Its model has attributes and a single health track but no `pools`. Reading `poolData.karma` throws before the dialog opens. Critters have the same shape. Even after a pool fallback, the damage writer requires two tracks.

**Regression check** — use an empty pool list when appropriate, resolve the supported track or show a manual outcome, and keep the caster’s Drain step. Cover both spirit forms and a critter.

### B04 Manual dice and optional rules guidance

[Pool choices and caps](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2004-L2080) · [Spending](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2440-L2496) · [SR2 pools](../RULES.md#dice-pools-details)

Refresh a runner with Quickness and Intelligence 4, no deck and no rig. Both specialist pools fill to 4. A two-die Etiquette roll accepted two Hacking and four Control dice, giving **eight dice**. Separately, the same size test accepted five [Karma dice](../RULES.md#buy-additional-dice) instead of two. Conjuring accepted Magic Pool dice. A Magic 3 caster added six Magic Pool dice to Force 4. The general picker ignores its context, Hacking alone has a default cap, and the casting and Conjuring callers supply no suitable limits.

**Design choice** — leave the player in control. Guidance can identify the usual eligible pools and caps. **Additional** supports manual rulings and recovery when a balance is stale. Adding six to two base dice must roll eight and debit nothing. A tracked choice must show the same balance on Main and in the roll window, debit the intended actor once and disclose any adjustment. See [S01–S05](character-state-review.md#pools-timing-and-saves).

### B05 Rapid purchases can debit only once

[Item Browser purchase](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/item-browser.js#L480-L530)

With ¥3,000, start two ¥2,000 purchases before the first balance update resolves. Both read ¥3,000 and write ¥1,000. Both create an item. The final state is two items and ¥1,000.

**Regression check** — serialize purchases against the payer and recheck the live balance. Hold the first write open and submit again. Expect one item and ¥1,000. Test a failed creation and a second buyer window as well.

### B06 A follower purchase can disappear from the leader’s budget

[Buyer selection](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/item-browser.js#L692-L752) · [Purchase branch](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/item-browser.js#L498-L530) · [Budget inputs](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/sr2-rules.js#L236-L266)

Link a follower to a leader in creation with ¥10,000. Buy a ¥2,000 gear item from the follower’s Item Browser. The buyer resolves to the leader, the item goes on the follower, and the leader’s creation budget still shows ¥10,000. Creation skips the cash write and recalculates from the leader’s items alone.

**Regression check** — record which purchases the leader funded. Expect ¥8,000 remaining after reopening both sheets, without also charging for unrelated gear the follower already owned.

### B07 Import silently drops specialist data and changes totals

[Import mapping](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/character-importer-helpers.js#L311-L383) · [Item builder](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/character-importer-helpers.js#L756-L831) · [Derived Essence](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor.js#L74-L83)

The [sample character](../examples/Troll%20Mage.json) identifies Wolf, but import puts the totem in biography text without a selected totem item. In a copy with Essence 4.4, spent Karma 4, cyberware and a focus, item construction ignored both separate collections, spent Karma became zero, and first preparation reset Essence to 6. Separate decks, vehicles and drones also have no creation pass.

**Regression check** — compare pre-import, prepared and reopened sheets. Preserve supported items, ties to their owner, and spent values. Report unsupported records before claiming success. Reconcile base bonuses with installed items so effects apply once.

## Other reproducible defects

### B08 Skill hotbar macros throw before rolling

[Macro dispatch](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actions/item-actions.js#L30-L45) · [Skill handler](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L1737-L1754)

Dispatch an owned Etiquette skill through `sr2ExecuteActorItemAction` with the real sheet. The synthetic event supplies a dataset but no DOM `closest` method. The skill handler calls it unconditionally and throws. The sheet button has a real element.

**Regression check** — make the form lookup optional outside a sheet. Exercise base, concentration and specialization with the real handler, including an unsaved allocation from a real form.

### B09 The catalog and specialist pool checks disagree

[Visibility](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L581-L592) · [Pool math](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor.js#L174-L189) · [Rig lookup](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor.js#L274-L295) · [Rig catalog](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/data/cyberware.json#L2468-L2492)

With natural Reaction 4, installing the catalog’s **Vehicle Ctrl Rig 2** hides Control because the sheet looks for “control rig”. The generic bonuses still change physical initiative to `3d6+8`. Spelling out “Control Rig” on an otherwise identical rating 2 item showed Control but counted the bonus twice, giving **12**. Hacking looks for cyberware named “cyberdeck” while a real deck is a separate actor. With Computer 5, Reaction 4 and a separate Response Increase 2 deck, the row stayed hidden and the maximum stayed 9.

**Regression check** — use explicit active equipment and operating mode. Expect physical `1d6+4`, rigged `3d6+8` with Control 8, and standard Matrix Hacking 13 in those respective examples. Check uninstall, deck switch and unrelated reflex boosts.

### B10 Direct persona edits skip the allocation check

[Field names](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/templates/actor/cyberdeck-sheet.html#L80-L92) · [Change handler](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/cyberdeck-sheet.js#L183-L210)

Set MPCP to 2 and type 9 in `system.personaPrograms.body`. The over-escaped pattern fails to match the template name. The handler returns without clamping the input or issuing its update. The MPCP change handler is a separate path. The inputs and defaults also permit zero where [each rating starts at one](../RULES.md#cyberprograms-core-rules).

**Regression check** — exercise all four actual field names, enforce a sum at most six with four positive ratings, and surface impossible configurations. Verify the saved form after reopening.

### B11 A utility can run over active memory capacity

[Memory totals](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/cyberdeck-sheet.js#L50-L73) · [Toggle](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/cyberdeck-sheet.js#L310-L339) · [Rating edit](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/cyberdeck-sheet.js#L345-L364)

Load and activate a rating 3 utility with multiplier 2 on a deck with 10 Mp. Both flags became true and available memory was **−8 Mp**. The handler checks whether a program is loaded but never checks the projected total.

**Regression check** — reject the 18 Mp load, accept exactly 18 Mp on a larger deck, and check rerating, duplicate copies, unload and storage capacity.

### B12 Wounds and natural Reaction are lost in initiative

[Actor preparation](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor.js#L120-L125) · [Initiative](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor.js#L412-L425) · [Tie inputs](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/combat/sr2-combat.js#L59-L70)

A Reaction 4 character with six Physical boxes still rolls `1d6+4` instead of `1d6+1`. In a phase-15 tie between natural 4 boosted to 6 and natural 6, both recorded natural Reaction as 6. Sorting by ID then put the slower natural runner first.

**Regression check** — preserve natural Reaction separately. Apply injury before initiative and prevent actions when effective Reaction reaches zero. Reverse actor IDs and expect the same natural winner.

### B13 Delaying can move an action earlier and refill its dice twice

[Delay transition](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/combat/sr2-combat.js#L275-L301) · [Refresh hook](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/hooks/pool-auto-refresh.js#L21-L36)

During phase 15, the delay helper accepted a combatant due on 5 and moved them to 12. It compares the requested phase to the encounter maximum instead of checking eligibility. Separately, the refresh hook refilled a delayed actor’s Combat Pool from 1 to 6 when their intervention triggered. These are callable combat paths. No player-facing delay button was found.

**Regression check** — allow only an eligible action to move later, refresh once on declaration, break delay on a pool spend and preserve an unspent delay across turns.

### B14 Focus dice reset between casts in one action

[Focus construction](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2728-L2772) · [Drain remainder](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2849-L2874)

Equip a rating 2 specific focus linked to Mana Bolt. Spend both dice on the cast. Drain correctly gets zero. Resolve a second spell in the same action, as when handling stacked spells through separate rolls. Before any refresh the dialog offers both dice again. The remainder lives only inside one call. The same pattern applies to category foci.

**Regression check** — persist spend by focus and action, including across sheet reopen. A different spell must still reject that specific focus. Refill only at the proper refresh.

### B15 Heal and Treat silently avoid wound-dependent Drain

[Spell catalog](../data/spells.json) · [Drain parser](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/rules/spellcasting.js#L149-L167) · [Level extraction](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet-helpers.js#L43-L49) · [Casting](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2710-L2726)

Use the catalog’s Force 6 Heal or Treat on a target with Essence 3 and a Serious wound. Both defaulted to casting TN 4 instead of 7 and 5. The formula `(F/2)(Wound Level)` fell back to Drain TN 4 and an empty level. Zero resistance successes applied no Drain.

**Regression check** — resolve the target expression and obtain the relevant wound level. Verify TN 3 and Serious Drain before staging. If a special code lacks inputs, ask the table to resolve it explicitly.

### B16 Physical adepts can cast through alternate controls

[Quick Actions](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/quick-actions.js#L198-L219) · [Cast checks](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2685-L2701) · [Skill checks](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actions/skill-roll.js#L39-L49)

Give a physical adept a Sorcery skill and an owned spell, as can happen when changing path or importing. The cast handler opens both Spell Success and Drain because it tests Magic and Sorcery only. The normal magic tab hiding spells does not protect the underlying action.

**Regression check** — reject casting and Conjuring in shared action validation. Preserve Sorcery for astral combat when the adept has Astral Perception.

### B17 Failed rolls still spend pool dice

[Debit](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2486-L2497) · [Roll and catch](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2529-L2567)

Select a pool die and make `rollDice` reject before producing a result. The dialog reports no roll but the pool is lower by one. This differs from rolling normally and scoring zero successes, which should consume dice.

**Regression check** — commit the debit once with a completed roll or reconcile the failed attempt without overwriting another spend. Test failure, retry and a concurrent dialog.

### B18 Two rolls can use the same pool dice

[Balance check and debit](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet.js#L2455-L2497)

Open two Force 4 casting dialogs with six Magic Pool dice available. Request five dice in each. Hold the first actor update open until the second is submitted. Both checked the same starting balance and rolled **nine dice each**. Both wrote one remaining die. The live check protects against a completed earlier spend, but misses a pending one.

**Regression check** — serialize the check and debit for an actor. Repeat with overlapping submissions and confirm the second roll can only use the one remaining die or asks for a new allocation. Test two clients as well as two dialogs.

### B19 An explicit zero Magic rating rebounds to full

[Magic initialization](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor.js#L127-L145) · [Priority defaults](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/hooks/priority-bootstrap.js#L32-L56) · [Magic loss](../RULES.md#magicians-and-damage-magic-loss)

Start with a finalized awakened actor, Essence 6, Magic 1, Sorcery and an owned spell. Set Magic to zero while leaving the path unchanged, then prepare derived data. Magic and effective Magic both returned to **6** and the cast handler proceeded to Drain. The actor treats every zero as a new character awaiting initialization.

**Regression check** — initialize new magicians once. Preserve an explicit zero on an established actor through preparation, import and reopen. Check loss of the last point with and without a focus, and verify spellcasting and adept powers follow the resulting rating.

## Rules and policy decisions

- [Karma](../RULES.md#karma-pool-how-it-works) rounds the earned tenth up. The [implementation](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/sr2-rules.js#L289-L298) and [tests](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/tests/scripts/sr2-rules.test.js#L302) award only full tens. Decide which rule applies before migrating balances.
- [Creation tests](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/tests/e2e/character-creation-flow.test.js#L741-L838) explicitly permit overspent points and preserving a larger existing cash balance. Record those as table policy or add a strict option. They are separate from B05 and B06.
- [Damage application](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/scripts/actor/actor-sheet-helpers.js#L202-L236) carries excess Stun into Physical but clamps Physical at ten. A character at nine taking three ends at ten with no overflow record. Track the extra two externally until [overflow](../RULES.md#overflow-and-death-edge-cases) is modeled.
- [The manifest](https://github.com/JaredStowell/foundry-sr2/blob/1337fbaed771b5bcdff9de5ae322412f8f4da71e/system.json#L6-L10) targets Foundry 14. Older v11/v13 setup notes and a separate Initiative Tracker shortcut do not describe the current release. Use a disposable v14 world for follow-up testing.

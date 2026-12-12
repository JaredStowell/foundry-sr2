# When the character sheet and the roll disagree

[Role guides](player-capabilities/README.md) · [Gameplay review](code-review.md) · [Run the comparison](../scripts/dev/audit-character-state.mjs)

**Start with the actor UUID.** Open the [Audit Log](audit-log.md) next to the character name. Expand a roll and its corresponding pool change. If the UUIDs differ, check which token or shortcut you used. If they match, compare the submitted, prepared and saved values.

The [original review](https://github.com/JaredStowell/foundry-sr2/commit/22e28370abf9606a3fd55499514e33094fdabc67) reproduced **24 differences in 31 comparisons**. The current check reports **41 comparisons and zero differences**. The new cases cover numeric text in older damage tracks, a saved zero Magic rating with a focus equipped, the catalog vehicle control rig, earned Karma across two sheets, a change seen only on the prepared actor and a pool edit after relinking. This exercises the real handlers, templates and in-memory documents. No campaign database was inspected or rewritten.

## What to do at the table

- **Additional** is intentional. Two base dice plus six Additional rolled eight dice without touching any balance. Keep that option for rulings and recovery. Record any manual spend once so a later refresh does not get counted twice.
- **Clear picks** clears the pending dice for this roll. **Refill action pools** restores tracked action dice on that actor and leaves Karma alone. **Reset all** on Main includes Karma. Automatic refresh also leaves Karma alone. The open roll window follows that actor’s updates, including when its original balance was zero.
- **Hacking and Control** appear on Main when their maximum is positive. Check the applicable deck or control mode with the GM. A visible counter does not establish eligibility. For an installed rig, read the rigged formula under Control. Select **Rigged** on Main for the header roll. For Matrix play select a visible **Cyberdeck** and mode. The header includes injury modifiers.
- **Old shortcuts** retain their original world actor. Drag an item from the intended unlinked token to a fresh hotbar slot to store its full identity. If a token was replaced or relinked, reopen its sheet before rolling.
- **Failed rolls** return tracked dice if that pool still has the expected post-spend balance and maximum. A completed roll with zero successes still spends its dice. Check the log before manually reconciling an unconfirmed return.
- **Magic at zero** — a saved zero now stays at zero even with a power focus. If an older magician relied on an implicit full rating, confirm the intended value against the character record before changing Magic on Main. A missing field on a full awakened record receives the starting value. A partial token update never supplies that default.
- **Older token** — compare the placed token with its world actor. When Link Actor Data is off, Foundry deliberately gives the token its own changes. A different value alone does not prove a save failed. Avoid mass relinking or replacing token data. See [Foundry token configuration](https://foundryvtt.com/article/tokens/) and [TokenDocument.actor](https://foundryvtt.com/api/v14/classes/foundry.documents.TokenDocument.html#actor).

## One source of truth for each value

| Question | Authoritative input | What the rest of the system should do |
| --- | --- | --- |
| Who is acting? | The exact placed TokenDocument and its current actor, or a world actor when opened directly | Carry the originating UUID through shortcuts and dialogs. Validate the parent for item actions. Use the token ID for combatant selection. If the origin changed, stop and ask for a fresh action. |
| What can I spend? | The acting document’s current pool balances. Maximums are derived from the current build. | Share one list between Main and roll windows. Keep only pending allocations in dialogs. Revalidate the current amount on submit and disclose changes. Show optional rules advice separately. |
| What did I buy or change? | A confirmed update to the responsible actor, embedded item or payer | Save only changed fields. Serialize relative edits per actor. Retire the specific edit that finished. Check that a write really took effect before granting anything. |
| What number do I roll? | The skill allocation, concentration, specialization and relevant equipment on that actor | Derive the displayed rating, rolled rating and pool contribution through the same function. Treat saved legacy ratings as migration inputs. Do not infer missing data from an explicit zero without evidence. |
| Whose turn is it? | The encounter, round, action phase and acting combatant | Apply each refresh once even when the numeric turn index stays fixed. A delayed action or a second connected owner must not grant another refresh. |
| What happened? | The resulting document change and the actual roll message | Keep a read-only history. Never feed recorded values back into the character automatically. |

## Changes on main

| Original cases | What changed | What still needs care |
| --- | --- | --- |
| S01–S04 | Main and the roll dialog read the [same balances](../scripts/pools.js). [Submission](../scripts/actor/roll-pools.js) checks the live amount. Repeated clicks use the latest value. [Turn refresh](../scripts/hooks/pool-auto-refresh.js) follows order changes, designates one writer and skips delayed interventions. | The [edit coordinator](../scripts/actor/edit-coordinator.js) orders participating clients. Check for conflicts after a disconnect or when older clients, multiple tabs on one account or outside macros also edit the actor. |
| S05–S06 | [Confirmed writes](../scripts/actor/document-writes.js) protect spending, damage, purchases, repairs and creation completion. [Sheet saves](../scripts/actor/actor-sheet-save-helpers.js) acknowledge only the submitted revision of each field. Numeric and checkbox edits are checked against the local document source when available. | Check any warning before retrying. A local issue may be visible only to the affected player. |
| S07–S09 | [New shortcuts](../scripts/hotbar.js) retain the token item UUID. [Quick Actions](../scripts/quick-actions.js) reads the current actor. [Initiative](../scripts/actions/initiative.js) uses the originating token or an unambiguous participant. Old sheets refuse tracked changes after a token is removed, replaced or relinked. | Linked copies share a world actor. Independent copies have their own changes. Reopen the correct sheet after a relink and check the last balance before retrying an interrupted edit. |
| S10–S12 | The sheets and rolls agree on stored skill ratings. Both editors cap allocation before deriving ratings. [Data preparation](../scripts/data-models.js) restores missing legacy fields before defaults obscure them. Opening a sheet preserves numeric damage text. | Inspect the skill warning before replacing a custom rating. An existing default that has already overwritten a value cannot reliably reveal the original. |
| S13–S14 | Vehicles and decks submit edited fields only. [Program size](../scripts/rules/matrix-rigging.js) and both usage totals derive from rating and multiplier. Persona and program edits check minimum ratings, total limits, duplicate loads, storage and active memory. | Check warnings and repair any invalid legacy deck before play. |
| S15 | [Purchases](../scripts/actor/purchases.js) charge the payer once per confirmed order. Newly sponsored items carry their creation cost attribution. Inventory edits change that budget. | Old gear without purchase history stays unassigned. Review a partial order before making a correction. |

## Reproductions

The tables below describe the **original failures**. Their line links point to the reviewed revision. Use the checks in the right column to verify the current system.

Run `node scripts/dev/audit-character-state.mjs` from the repository root after installing the existing dependencies. The baseline gave **31 comparisons, 24 differences across 15 cases**. Several comparisons describe the same failure. `OK` means the specific expectation held. `CHECK` prints the observed and expected values. Add `--strict` to exit nonzero on differences. The normal test suite remains separate.

### Pools, timing and saves

| Case | Observation and code | Regression check |
| --- | --- | --- |
| S01 · Open dialog | Open at Hacking 0/9. Refill on Main. The [rendered controls](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L2246-L2349) still say 0/9 and stay disabled even after the local Reset. A fresh dialog sees 9/9. The [submit check](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L2444-L2496) can silently reduce four requested dice to one. | Keep an open window through a refill and another spend. Check the label, checkbox, maximum, allocation and actual dice in both directions. |
| S02 · Missing rows | Quickness 4, Intelligence 4 and Computer 5 produce Hacking 9 and Control 4 after reset. The [roll list](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L2004-L2038) offers both. [Main](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/templates/actor/character-sheet.html#L219-L300) hides them based on [cyberware names](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L581-L592). A separate deck and the catalog’s Vehicle Ctrl Rig miss those checks. | Show every spendable actor balance on Main. Keep access to manual dice. Test the actual catalog and separate actors as well as names typed by hand. See [B09](code-review.md#b09-the-catalog-and-specialist-pool-checks-disagree). |
| S03 · Lost clicks | Hold writes open and press [Combat minus](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L978-L1011) three times at six. Press [Stun plus](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L3936-L3953) three times at zero. All clicks read the same starting values. Final values are **5 and 1**. | Expect **3 and 3**. Earned Karma already queues repeated clicks. Cover two open sheets as well as one. |
| S04 · Turn handoff | Two actors act on 14. After [reordering](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/combat/sr2-combat.js#L152-L214), the next actor can also be at turn 0. A differential update containing only order arrays is [ignored](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/hooks/pool-auto-refresh.js#L17-L36). Separately, a GM and owner can [both submit a refresh](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/pools.js#L32-L57). A late second write changed a balance from 6 to 4 and back to 6. | Simulate both orders, then check in two clients. The second actor should get one refresh and keep the spend. Foundry sends [post-update hooks to connected clients](https://foundryvtt.com/api/v14/functions/hookEvents.updateDocument.html). The exact diff and arrival sequence here were simulated. |
| S05 · Unconfirmed update | Make `update()` resolve to `undefined` with the original value unchanged. [Reset](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L1017-L1030) announces success at zero. Automatic refresh and [damage](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet-helpers.js#L202-L236) report success. Four base plus three pool dice roll seven while all four pool dice remain. [Buy](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/item-browser.js#L498-L530) grants a ¥2,000 item and leaves ¥3,000. | [Foundry allows no returned document](https://foundryvtt.com/api/v14/classes/foundry.documents.Actor.html#update). Distinguish an already-satisfied reset from an unapplied debit. Show the failure and avoid a blind retry. |
| S06 · Lost pending edit | Hold a name save, type a biography, release the save, then submit on close without a named event target. The older save [clears every edit marker](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L4730-L4741). The [next save](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L4562-L4601) drops the new note. | Retire only the completed field versions. Exercise another edit to the same field and a rejected save. |

### Token identity and older records

| Case | Observation and code | Regression check |
| --- | --- | --- |
| S07 · Hotbar | Put the same spell ID on a world actor at Force 3 and its unlinked token at Force 6. [Dropping the item](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/hotbar.js#L17-L80) resolves its full UUID. [Executing the macro](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/hotbar.js#L99-L122) looks up the world actor by ID and uses **3**. Quick Actions uses **6**. | Preserve the exact item UUID. Test a token-only item, two copies and a deleted token. Never redirect an orphaned shortcut to a different actor. |
| S08 · Quick Actions | Replace a controlled token’s actor while keeping the [popup](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/quick-actions.js#L60-L109) open. Its [cast handler](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/quick-actions.js#L390-L414) still calls the previous actor. Actor and token change hooks also left displayed damage at 0 after the document reached 5. | Re-resolve the actor on every action. Refresh visible values when the selected actor, token or its items change. Deselect and reselect as a workaround. |
| S09 · Wrong combatant | Place linked copies A and B with only B in combat. Select B. The [sheet](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L3980-L4011) omits the token. The [resolver](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actions/initiative.js#L27-L38) takes A and reports a missing combatant. Explicit B succeeds. | Prefer the explicit token, then an unambiguous selection or single participant. Require a choice when several are valid. |
| S10 · Legacy Computer | Base 5 and allocation 0 render as **0** on the [skill row](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L598-L640), [roll](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actions/skill-roll.js#L74-L93) **5** and give [Hacking](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor.js#L209-L269) **9**. The [connection repair](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor-creation.js#L1700-L1733) repairs the comparable contact and skips the PC. The [standalone editor](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/templates/item/item-sheet.html#L108-L125) writes `rating` and `attribute` outside the [skill schema](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/data-models.js#L268-L280). | For a confirmed legacy five, show 5, roll 5 and derive 9. Preserve real zeroes. Test concentrations and specializations separately. Flag ambiguous data for review. |
| S11 · Two skill save paths | Submit Computer 8 during creation with the [full form](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L4643-L4668). It derives first, then caps allocation. The row shows **6**, the roll uses **8**, Hacking reaches **12**. The [inline path](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L1248-L1284) caps first. A [clean input](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/actor-sheet.js#L1737-L1765) still showing 5 also overrides a newer document value of 3. | Expect **6, 6, 10** through either edit path. The stale clean input should roll 3. |
| S12 · Defaults mask history | Compare raw and [default-filled](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/data-models.js#L118-L151) data. Earned 20 and Karma 4/4 with no base became **3/3** after defaulting base to 0. Three High months became **Street, ¥0** instead of ¥30,000 when a default lifestyle array hid the old fields. See [Karma](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/sr2-rules.js#L301-L312) and [lifestyle](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/sr2-rules.js#L236-L266). | These are migration risks. Verify original serialized input before inserting defaults using a [model migration](https://foundryvtt.com/api/v14/classes/foundry.abstract.TypeDataModel.html#migratedata). Test old, mixed, explicit zero and already migrated records twice. |

### Assets and purchases

| Case | Observation and code | Regression check |
| --- | --- | --- |
| S13 · Vehicle | Leave a form open at damage 6. Another update changes it to 3. Submit a speed change from 100 to 120. The [vehicle save](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/vehicle-sheet.js#L255-L285) resubmits the stale damage 6 too. | Speed 120, damage 3. Include embedded items in the dirty-field check. |
| S14 · Program size | Loaded rating 2, multiplier 2, size 8. Change only the item rating to 3. [Deck view](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/actor/cyberdeck-sheet.js#L50-L73) calculates 18 while the [program editor](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/templates/item/item-sheet.html#L239-L266) still shows 8. The deck display writes totals to its view copy. | Both editors and any capacity check must derive 18 from the same rating and multiplier. |
| S15 · Follower funds | Link a follower to a leader with ¥10,000 creation funds and ¥3,000 cash. A ¥2,000 [kit purchase](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/gear-purchase.js#L245-L289) leaves ¥1,000 cash while the [browser](https://github.com/JaredStowell/foundry-sr2/blob/22e28370abf9606a3fd55499514e33094fdabc67/scripts/item-browser.js#L692-L761) still sees all ¥10,000. Both identify the same payer. | Expect ¥3,000 cash and ¥8,000 left during creation. Check normal cash purchases after finalization. See [B06](code-review.md). |

## Inspect one placed token without changing it

Select exactly one token you control. Run this read-only check in the Foundry browser console. It prints identity and a few numerical values locally. Compare the same UUID immediately after a change, after reopening and after a reload.

```js
(() => {
  const selected = canvas.tokens.controlled;
  if (selected.length !== 1) return console.info("Select one token.");
  const token = selected[0].document;
  const actor = token.actor;
  if (!actor?.isOwner) return console.info("Select a token you own.");
  const base = token.baseActor;
  console.table([{
    token: token.uuid,
    linked: token.isLinked ?? token.actorLink,
    editing: actor.uuid,
    world: base?.uuid,
  }]);
  const source = actor.toObject(true).system;
  const paths = [
    ...Object.keys(actor.system.pools ?? {}).map(key => `pools.${key}.current`),
    "health.physical.value", "health.stun.value", "resources.nuyen", "attributes.magic.value",
  ];
  const read = (data, path) => path.split(".").reduce((value, key) => value?.[key], data);
  console.table(paths.map(field => ({
    field,
    source: read(source, field),
    prepared: read(actor.system, field),
    world: base?.isOwner ? read(base.system, field) : undefined,
  })));
})();
```

[Source data](https://foundryvtt.com/api/v14/classes/foundry.documents.Actor.html#toobject) is the current client’s in-memory source. It cannot confirm a database write on its own. A prepared value can be capped, recalculated or modified by effects. If only the window disagrees, reopen it. If the actor UUID changes, trace the action’s origin. If the same source value reverts after a reload, check the save result and competing writes before considering a migration.

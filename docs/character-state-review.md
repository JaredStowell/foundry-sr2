# When the character sheet and the roll disagree

[Role guides](player-capabilities/README.md) · [Gameplay review](code-review.md) · [Run the comparison](../scripts/dev/audit-character-state.mjs)

**Start with the actor UUID.** A player can spend dice on one actor, reset another and see a third value in an old dialog. Check identity first, then confirm the write, then check how the UI calculated the value. Adding a second balance to a window would make all three failures harder to diagnose.

This is the baseline on [main at 22e2837](https://github.com/JaredStowell/foundry-sr2/commit/22e28370abf9606a3fd55499514e33094fdabc67). The comparisons below exercise real handlers against in-memory documents. They identify mechanisms that can explain symptoms. No live campaign data was inspected.

## What to do at the table

- **Additional** is intentional. Two base dice plus six Additional rolled eight dice without touching any balance. Keep that option for rulings and recovery. Record any manual spend once so a later refresh does not get counted twice.
- **Reset in the roll window** clears that roll’s selections. **Reset on Main** restores all tracked pools, including hidden rows and Karma. Automatic refresh restores action pools only. Avoid refilling Karma each action. Reopen a stale roll window on the same actor after a refill.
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

## Reproductions

Run `node scripts/dev/audit-character-state.mjs` from the repository root after installing the existing dependencies. The baseline gave **31 comparisons, 24 differences across 15 cases**. Several comparisons describe the same failure. `OK` means the specific expectation held. `CHECK` prints the observed and expected values. Add `--strict` to exit nonzero on differences. The normal test suite remains separate.

### Pools, timing and saves

| Case | Observation and code | Regression check |
| --- | --- | --- |
| S01 · Open dialog | Open at Hacking 0/9. Refill on Main. The [rendered controls](../scripts/actor/actor-sheet.js#L2246-L2349) still say 0/9 and stay disabled even after the local Reset. A fresh dialog sees 9/9. The [submit check](../scripts/actor/actor-sheet.js#L2444-L2496) can silently reduce four requested dice to one. | Keep an open window through a refill and another spend. Check the label, checkbox, maximum, allocation and actual dice in both directions. |
| S02 · Missing rows | Quickness 4, Intelligence 4 and Computer 5 produce Hacking 9 and Control 4 after reset. The [roll list](../scripts/actor/actor-sheet.js#L2004-L2038) offers both. [Main](../templates/actor/character-sheet.html#L219-L300) hides them based on [cyberware names](../scripts/actor/actor-sheet.js#L581-L592). A separate deck and the catalog’s Vehicle Ctrl Rig miss those checks. | Show every spendable actor balance on Main. Keep access to manual dice. Test the actual catalog and separate actors as well as names typed by hand. See [B09](code-review.md#b09-the-catalog-and-specialist-pool-checks-disagree). |
| S03 · Lost clicks | Hold writes open and press [Combat minus](../scripts/actor/actor-sheet.js#L978-L1011) three times at six. Press [Stun plus](../scripts/actor/actor-sheet.js#L3936-L3953) three times at zero. All clicks read the same starting values. Final values are **5 and 1**. | Expect **3 and 3**. Earned Karma already queues repeated clicks. Cover two open sheets as well as one. |
| S04 · Turn handoff | Two actors act on 14. After [reordering](../scripts/combat/sr2-combat.js#L152-L214), the next actor can also be at turn 0. A differential update containing only order arrays is [ignored](../scripts/hooks/pool-auto-refresh.js#L17-L36). Separately, a GM and owner can [both submit a refresh](../scripts/pools.js#L32-L57). A late second write changed a balance from 6 to 4 and back to 6. | Simulate both orders, then check in two clients. The second actor should get one refresh and keep the spend. Foundry sends [post-update hooks to connected clients](https://foundryvtt.com/api/v14/functions/hookEvents.updateDocument.html). The exact diff and arrival sequence here were simulated. |
| S05 · Unconfirmed update | Make `update()` resolve to `undefined` with the original value unchanged. [Reset](../scripts/actor/actor-sheet.js#L1017-L1030) announces success at zero. Automatic refresh and [damage](../scripts/actor/actor-sheet-helpers.js#L202-L236) report success. Four base plus three pool dice roll seven while all four pool dice remain. [Buy](../scripts/item-browser.js#L498-L530) grants a ¥2,000 item and leaves ¥3,000. | [Foundry allows no returned document](https://foundryvtt.com/api/v14/classes/foundry.documents.Actor.html#update). Distinguish an already-satisfied reset from an unapplied debit. Show the failure and avoid a blind retry. |
| S06 · Lost pending edit | Hold a name save, type a biography, release the save, then submit on close without a named event target. The older save [clears every edit marker](../scripts/actor/actor-sheet.js#L4730-L4741). The [next save](../scripts/actor/actor-sheet.js#L4562-L4601) drops the new note. | Retire only the completed field versions. Exercise another edit to the same field and a rejected save. |

### Token identity and older records

| Case | Observation and code | Regression check |
| --- | --- | --- |
| S07 · Hotbar | Put the same spell ID on a world actor at Force 3 and its unlinked token at Force 6. [Dropping the item](../scripts/hotbar.js#L17-L80) resolves its full UUID. [Executing the macro](../scripts/hotbar.js#L99-L122) looks up the world actor by ID and uses **3**. Quick Actions uses **6**. | Preserve the exact item UUID. Test a token-only item, two copies and a deleted token. Never redirect an orphaned shortcut to a different actor. |
| S08 · Quick Actions | Replace a controlled token’s actor while keeping the [popup](../scripts/quick-actions.js#L60-L109) open. Its [cast handler](../scripts/quick-actions.js#L390-L414) still calls the previous actor. Actor and token change hooks also left displayed damage at 0 after the document reached 5. | Re-resolve the actor on every action. Refresh visible values when the selected actor, token or its items change. Deselect and reselect as a workaround. |
| S09 · Wrong combatant | Place linked copies A and B with only B in combat. Select B. The [sheet](../scripts/actor/actor-sheet.js#L3980-L4011) omits the token. The [resolver](../scripts/actions/initiative.js#L27-L38) takes A and reports a missing combatant. Explicit B succeeds. | Prefer the explicit token, then an unambiguous selection or single participant. Require a choice when several are valid. |
| S10 · Legacy Computer | Base 5 and allocation 0 render as **0** on the [skill row](../scripts/actor/actor-sheet.js#L598-L640), [roll](../scripts/actions/skill-roll.js#L74-L93) **5** and give [Hacking](../scripts/actor/actor.js#L209-L269) **9**. The [connection repair](../scripts/actor-creation.js#L1700-L1733) repairs the comparable contact and skips the PC. The [standalone editor](../templates/item/item-sheet.html#L108-L125) writes `rating` and `attribute` outside the [skill schema](../scripts/data-models.js#L268-L280). | For a confirmed legacy five, show 5, roll 5 and derive 9. Preserve real zeroes. Test concentrations and specializations separately. Flag ambiguous data for review. |
| S11 · Two skill save paths | Submit Computer 8 during creation with the [full form](../scripts/actor/actor-sheet.js#L4643-L4668). It derives first, then caps allocation. The row shows **6**, the roll uses **8**, Hacking reaches **12**. The [inline path](../scripts/actor/actor-sheet.js#L1248-L1284) caps first. A [clean input](../scripts/actor/actor-sheet.js#L1737-L1765) still showing 5 also overrides a newer document value of 3. | Expect **6, 6, 10** through either edit path. The stale clean input should roll 3. |
| S12 · Defaults mask history | Compare raw and [default-filled](../scripts/data-models.js#L118-L151) data. Earned 20 and Karma 4/4 with no base became **3/3** after defaulting base to 0. Three High months became **Street, ¥0** instead of ¥30,000 when a default lifestyle array hid the old fields. See [Karma](../scripts/sr2-rules.js#L301-L312) and [lifestyle](../scripts/sr2-rules.js#L236-L266). | These are migration risks. Verify original serialized input before inserting defaults using a [model migration](https://foundryvtt.com/api/v14/classes/foundry.abstract.TypeDataModel.html#migratedata). Test old, mixed, explicit zero and already migrated records twice. |

### Assets and purchases

| Case | Observation and code | Regression check |
| --- | --- | --- |
| S13 · Vehicle | Leave a form open at damage 6. Another update changes it to 3. Submit a speed change from 100 to 120. The [vehicle save](../scripts/actor/vehicle-sheet.js#L255-L285) resubmits the stale damage 6 too. | Speed 120, damage 3. Include embedded items in the dirty-field check. |
| S14 · Program size | Loaded rating 2, multiplier 2, size 8. Change only the item rating to 3. [Deck view](../scripts/actor/cyberdeck-sheet.js#L50-L73) calculates 18 while the [program editor](../templates/item/item-sheet.html#L239-L266) still shows 8. The deck display writes totals to its view copy. | Both editors and any capacity check must derive 18 from the same rating and multiplier. |
| S15 · Follower funds | Link a follower to a leader with ¥10,000 creation funds and ¥3,000 cash. A ¥2,000 [kit purchase](../scripts/gear-purchase.js#L245-L289) leaves ¥1,000 cash while the [browser](../scripts/item-browser.js#L692-L761) still sees all ¥10,000. Both identify the same payer. | Expect ¥3,000 cash and ¥8,000 left during creation. Check normal cash purchases after finalization. See [B06](code-review.md). |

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

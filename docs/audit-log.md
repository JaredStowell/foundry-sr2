# Audit Log

Open **Audit Log** next to the character name. The view starts on that actor. Choose **Clear filters** for the table view. GMs and players can also use **Settings → Configure Settings → Shadowrun 2E → Open Audit Log** without a character selected.

## Follow a roll

1. Filter by actor and player. Search for part of a skill, spell, pool name or UUID. Use **Rolls** to see target numbers and outcomes, or return to **All activity** to include the changes around a roll.
2. Expand an entry to inspect dice, document identity and additional changed fields. A die shown as `6+4` continued on a six. **Additional** records untracked dice. Only a confirmed tracked spend should move a pool.
3. Compare the actor UUID on the roll with the one on the pool entry. A token-specific actor has a different UUID from the world actor. See [how to check one older token](character-state-review.md#inspect-one-placed-token-without-changing-it).
4. Use **Export results** to download the currently authorized matches as JSON, across pages. Times are displayed locally and exported as Unix milliseconds. Filters also search expanded details. Review the file before sharing it.

For example, a caster uses four base dice, two Magic Pool dice and one Additional die. The roll should show seven dice and the source breakdown. The matching Magic Pool change should show a decrease of two. An earlier dialog’s requested amount can differ from what remained at submission. Look for that adjustment in the expanded roll.

## Visibility and retention

| Event | Who can see it | Where it comes from |
| --- | --- | --- |
| SR2 dice, `/rtn`, native Foundry rolls, item cards and action outcomes | Anyone allowed to see the original message **and its contents** | The original [ChatMessage](https://foundryvtt.com/api/v14/classes/foundry.documents.ChatMessage.html#iscontentvisible). Changing visibility or deleting the message changes the log too. Older custom cards without structured roll data cannot be reconstructed reliably. |
| Pool changes, wounds, money, Karma, skills, equipment, effects, actors and tokens | GMs see observed world changes. Players see changes to documents they own. Hidden tokens are excluded for players. | [Foundry’s completed document events](https://foundryvtt.com/api/v14/functions/hookEvents.updateDocument.html). Prior numerical values appear when observed. Otherwise the entry shows the resulting value. Notes and descriptions show an edit without copying the text. |
| Encounter updates | GMs and players with a visible encounter. Hidden turns are excluded for players. | Combat round and SR2 phase changes. Individual combatant entries are limited to the GM or owner. |
| Local issues | The client that detected the issue | A failed operation may have no completed update to broadcast. For those cases, a player can export the affected entries for the GM. |

The viewer shows the latest **500** visible entries before filters, newest first. Each browser keeps up to 500 observed changes in IndexedDB, separated by world, account and GM/player role. Storage failure falls back to session memory. The viewer checks current permissions again before showing or exporting saved changes. Use a separate browser profile on a shared machine.

This is a troubleshooting aid. Change history starts when that client is connected. It cannot backfill missed document updates, certify an unchanged database value, or track every click that opens or cancels a dialog. It never restores data or alters an actor. Rolls already in chat can appear when you join later. A hidden or deleted message stays out of the view. The history excludes compendium imports and ordinary chat.

## Verify in a disposable world

- Join as a GM and player. Give the player one owned character. Create a separate unlinked copy. Edit each, reopen the log, and check the different UUIDs, the player who changed each value and the two balances.
- Roll `/rtn 6 4`, make a sheet roll using Additional, and make a private roll. Compare the two views and exports with chat visibility. Remove ownership and verify the former owner can no longer retrieve that character’s private history.
- Change Stun, cash and a skill, equip an item, advance a phase and refresh a pool. Reload the same client. Check that visible saved changes remain and that ordinary chat contains no extra audit messages.

# Before the first session

## Install the ZIP

1. Back up the world and your current system folder, including any locally edited packs. Try the update on a copy of the world first.
2. Stop Foundry. Move the old system folder outside `Data/systems`. Extract the ZIP into `Data/systems/`. Confirm there is just one `shadowrun2e/system.json` under that folder.
3. Restart Foundry 14 and have everyone reload. The archive name identifies the build. The manifest still reports 1.0.30 and its installer points to the older tagged release. Use this ZIP for the fixes.
4. The ZIP contains catalog sources. If you need fresh compendiums, use **Import System Data** on the copy. Check for local changes before replacing any pack.

## Try a GM and a player together

Use separate accounts. Give the player ownership of a test character. Creating related actors also requires permission to create actors. The GM can create and assign them if needed.

| Try this | Expected result |
| --- | --- |
| Edit an old token, close it, then reload both clients. | Linked tokens share the world actor. Independent tokens retain their own values. Recreate old hotbar shortcuts from the intended token. |
| On Connections, add a named Contact, edit it and reopen. Add a Spirit with two services, then use one. | The name and Leader persist. The spirit shows the right Summoner and one service after reload. Select a Summoner explicitly for older text-only records. |
| Leave a roll window open. Refill action pools, then spend tracked dice and add two Additional. | Main and the dialog agree. Only tracked dice are debited. The refill leaves Karma alone. Reset all on Main also restores Karma. |
| With a single die left, have both users try to spend it. | One die is spent in total. Check adjustments or a retry warning. Reopen after a disconnect and confirm the result before repeating. |
| Send `/rtn 6 4` and `/rtn 6d6 4`, then make a GM-only roll. Open Audit Log and clear filters. | Each public roll appears once for both users. The hidden roll stays private. Check export visibility as well. |
| Test the party’s specialist actions and a turn change. | Select a deck and Matrix mode or an installed rig and Rigged mode on Main. Check initiative and pools. Use a focus for casting and check the remainder for Drain. A delayed intervention gives no second refill. |

If values revert, a private result appears to the wrong user or two clients spend the same die, keep the campaign on the backup. Record the actor UUID and export the relevant [audit entries](audit-log.md). History of changes is local to each connected browser. Outside macros, older clients and multiple tabs on one account can bypass coordination.

The [role guides](player-capabilities/README.md) and [remaining gaps](player-capabilities/gaps.md) distinguish sheet actions from GM rulings. Plan to handle Matrix encounters, vehicle chases, spell exceptions and spirit expiry at the table.

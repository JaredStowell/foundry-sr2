# Rigger

[All roles](README.md) · [Every runner](all-runners.md) · [Gaps](gaps.md) · [Bug numbers](../code-review.md)

Use the **Character** sheet for the operator, driving skills and Vehicle Control Rig (VCR). Use a separate **Vehicle** actor for each vehicle or drone. Record the remote deck, channels and who controls each asset. **Control Pool** supports eligible vehicle tests. **Hacking Pool** requires a separate [Decker](decker.md) setup and an eligible Matrix test. Computer skill alone grants neither.

**Current limit.** Main and the roll window show the character’s Control balance. The vehicle sheet tracks equipment and condition. Check the calculated bonus, current mode, commands, initiative and chases with the GM.

## At the table

| What you should be able to do | Current play |
| --- | --- |
| Distinguish ordinary driving, jumped-in control, remote orders and a vehicle acting on Pilot. Switch the controlling character and active vehicle without duplicating turns. | **Manual** — Set vehicle type, on/off-road Handling, speed, acceleration, Body, armor, Signature, Autonav, Pilot, Sensor, load and cargo. Choose Physical or Rigged on the character. Assign vehicles and manage Pilot orders with the GM. |
| Install a VCR, spend Essence, and calculate Control from natural Reaction plus only the rig’s Reaction bonus. Apply rig initiative dice while jumped in. Ignore unrelated reflex boosters. | **Partial** — Main uses the highest installed rig rating once. Choose **Rigged** for the header roll. It includes the operator’s wounds. Account for vehicle damage separately. The generic Control counter stays visible without a rig for manual tracking. |
| Use the correct vehicle skill and add at most that many Control dice. Apply Handling, terrain, unfamiliarity, conditions and VCR adjustment where appropriate. | **Partial** — Use the skill dialog and enter the TN manually. The dialog caps Control at the base dice. Check eligibility manually, **B04**. A manual driver gets no rig bonus. |
| Assign one or more drones, issue an order and distinguish a shared command from individual control. Track the action, active orders, Pilot, Sensor tests and consequences of losing control. | **Manual** — Keep a roster and command log. The GM sets complexity. Roll Pilot against that TN for autonomous orders. One success follows the order, extra successes allow latitude. |
| Before initiative, reserve Control dice for Position. Secretly choose Flight, Pursuit or Fight. Roll vehicle skill plus allocation against Handling plus terrain, then reveal choices. | **Manual** — Record the allocation for the entire Combat Turn. Subtract it again at each action refresh. The generic refresh restores the full pool. |
| Use Position successes to calculate distance and action limits, maintain relative separation, resolve passenger actions and handle a collision or Escape Test at the right time. | **Manual** — Flight and Pursuit use successes × cruising speed. Fight changes distance per pair of successes. Preserve totals to compare at turn end. Use each procedure’s terrain table. |
| Roll rigged initiative after Position, including vehicle damage. Use the worst result when controlling multiple vehicles. Devote a Complex Action to control each turn or check for a crash. | **Manual** — Foundry phases exist, but no vehicle-coupled turn sequence or per-vehicle control requirement is enforced. |
| Handle evasion, vehicle and occupant damage, crashes, and repair. Control can assist the control test, never the vehicle’s crash Damage Resistance or defense against a combat spell. | **Partial** — Health and repair buttons exist. Apply the vehicle’s own penalties to TN, initiative and speed, then resolve passengers and operator separately. Serious damage triggers a crash check. |
| Keep vehicles, modifications, drone costs, cargo, ongoing repairs and the runner’s money in sync. | **Partial** — Edit assets and embedded items. Record who paid for separate actors and what is unavailable during repair. The [Rigger catalog entry](../../data/archetypes.json) explicitly lists missing drone selections. |

## Run a chase manually

1. **Choose the control mode.** For ordinary vehicle operation under pressure start with Handling and apply circumstances. Rigged control subtracts twice the VCR level from that test. A remote order normally takes a Complex Action per vehicle. Agree with the GM when one shared order can cover a group. Track the remote deck’s available ports.
2. **Roll Position.** Use the dedicated Position terrain modifiers below. Reserve the allocated dice for the whole turn. With Handling 4, normal terrain, Car 5 and three Control dice, roll eight dice at TN 5. Use the results before resolving actions.
3. **Check initiative and condition.** Light, Moderate and Serious vehicle damage add 1, 2 and 3 to vehicle TNs and reduce the operator’s effective Reaction by the same amount. Speeds fall to 75% at Moderate and 50% at Serious. Track both the operator and each vehicle.
4. **Resolve the end of the turn.** Check control and any crash requirements. A fleeing driver who beats the pursuer in Position can force an Escape Test. Use the highest Intelligence among eligible observers on the pursuing side against the lead in successes plus the Escape modifier, minimum 2. Zero successes lets the fleeing vehicle escape.

| [Terrain](../../RULES.md#terrain-vehicle-chases) | Position | Crash | Escape |
| --- | --- | --- | --- |
| Open | 0 | −1 | +4 |
| Normal | +1 | 0 | −2 |
| Restricted | +2 | +4 | 0 |
| Tight | +4 | +2 | +2 |

The [vehicle calculations](../../scripts/rules/matrix-rigging.js#L79-L105) distinguish these three tables. The sheet does not select one and run the sequence for the driver.

## Table check

The [Rigger example](../../RULES.md#rigger) has natural Reaction 6 and a level 2 VCR. On foot expect 1d6 + 6. Jumped in, expect 3d6 + 10 and **Control 10**. Reserve three for Position. Both the first and second action in that turn start with seven available Control dice. A Car 5 test can add at most five. Start a new turn with a fresh Position decision. Disconnect and check that physical initiative returns and Control is unavailable.

[Vehicles and rigging](../../RULES.md#vehicles-and-rigging) · [Vehicle sheet](../../scripts/actor/vehicle-sheet.js) · [Catalog rig](../../data/cyberware.json#L2468-L2492) · [Pool refresh](../../scripts/pools.js) · [Vehicle calculations](../../scripts/rules/matrix-rigging.js) · [Mode calculations](../../scripts/rules/combat-turn.js)

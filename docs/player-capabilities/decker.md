# Decker

[All roles](README.md) · [Every runner](all-runners.md) · [Gaps](gaps.md) · [Bug numbers](../code-review.md)

Use a **Character** for the decker and a **Cyberdeck** for the equipment. Buy Computer and its relevant specialty, arrange an interface, choose the deck and record programs. The character owns the **Hacking Pool**. The deck supplies ratings and memory. A [Rigger](rigger.md) uses Control for vehicle actions. A hybrid changes pools with the task.

**Current limit.** You can prepare a deck and roll dice, but there is no selectable active deck that ties the sheet, pools, Matrix initiative and node encounter together. Keep a separate run record with the GM.

## At the table

| What you should be able to do | Current play |
| --- | --- |
| Choose an owned deck or terminal, input mode and current physical or Matrix state. Switch decks without inheriting the last deck’s bonuses. | **Manual** — Create a Cyberdeck actor. Keep the operator and active mode with your notes. Hacking appears on the character’s Main tab when the maximum is positive. The deck still needs an operator link (**B09**). |
| Allocate Body, Evasion, Masking and Sensors at rating 1 or higher, totaling at most 3 × MPCP. Persona firmware costs no active memory. | **Partial** — The deck caps direct edits at 3 × MPCP total and recalculates when MPCP changes. Check that every rating is at least 1. Empty or unfinished slots still allow zero (**B10**). |
| Store utilities, distinguish standard and VR catalogs, set ratings, load one copy and activate it. Track size as rating squared × multiplier, storage, active memory and I/O. | **Partial** — The program editor, deck and active totals use the same calculation. The deck blocks activating an unloaded program and deactivates on unload. Check duplicates and available capacity yourself (**B11**). |
| Spend an action to start one load at a time. Use Load speed and the half-speed immediate rule, apply +2 TN during loading, and track degradation, crashes and resets. | **Manual** — Toggles are immediate. A crashed utility still occupies memory until erased. Record current rating and remaining transfer time. |
| Calculate Hacking as applicable Computer + Matrix Reaction. In standard mode use natural Reaction + twice Response Increase. Ignore physical reflex boosts. Apply Matrix initiative, input and injury rules. | **Bug** — The character uses the highest Computer rating and base Quickness/Intelligence Reaction. No active deck bonus reaches the formula. The generic roll picker offers Hacking on unrelated tests, **B04, B09**. |
| Spend up to program rating on an eligible program test or MPCP on persona resistance. Exclude defensive utilities and terminal users. Refresh on the decker’s action. | **Partial** — The generic dialog caps Hacking at its base dice. It cannot tell what the program does. Verify eligibility and deduct from the character only once. |
| Enter the fictional Matrix scene, navigate connected nodes, track range, system rating, security color, alert state, actions and file or program transfers. | **Manual** — Keep node and scene state with the GM. Resolve the SR2 opposed rolls and timing at the table. No node workflow was found. |
| Distinguish executing a utility from running it. Compare program successes against node resistance plus the color threshold. Apply the +2 retry TN and retain execution state per node. | **Manual** — A program’s Active button changes an item flag. It does not perform an Execution Test. Handle sensor, masking, combat and defensive exceptions separately. |
| Resolve persona and IC initiative, contests, pursuit and effects. Apply hardening, icon damage, utility loss and any feedback to the runner. Keep physical and Matrix tracks distinct. | **Partial** — Cyberdeck and IC actors have damage controls. IC timing, opposed tests, effects and cross-actor writes are manual. A ten-box icon crashes. |
| Exit normally or after a crash. Handle forced exit, black IC exceptions, dump shock, recovery and persistent deck damage. | **Manual** — For ordinary dump shock record +2 TN for up to 30 seconds. A Willpower test against 4 divides the duration by successes. Reset eligible programs and check the physical character. |

## Initiative by mode

Apply these [mode rules](../../RULES.md#matrix-combat-timing-and-initiative) manually. Each level of Response Increase normally adds 2 Reaction and 1d6 in the Matrix. In a shared phase resolve astral actions first, then Matrix, then physical.

| Mode | Reaction and dice | Other changes |
| --- | --- | --- |
| Standard deck | Natural Reaction plus Response bonus, 1d6 plus Response dice | Use the applicable Computer rating to calculate Hacking. |
| Pure cybernetic command | Standard deck plus another 1d6 | Keep the deck’s Reaction bonus. |
| Keyboard-only deck | Half Reaction, minimum 1, with 1d6 plus Response dice | No Response bonus to Reaction. Black IC damage immunity applies. |
| Terminal | Half Reaction, minimum 1, with 1d6 | No Hacking. Persona ratings are 3, utility ratings drop by one, and black IC can still force an exit. |

The GM uses the node color for IC Reaction. Add IC rating to 5 for Green, 7 for Orange or 9 for Red. Blue has no IC. The IC sheet and the decker’s separate sheet do not coordinate this order.

## Table check

Start with Computer 6, natural Reaction 5 and Response Increase 1, matching the [Decker example](../../RULES.md#decker). Standard Matrix Reaction is 7, initiative is 2d6 + 7 and Hacking is **13**. A rating 4 utility may use four pool dice, leaving nine. A defensive utility may use zero. At the next eligible action refill to 13. Switching to a terminal removes the pool. Verify the physical initiative is unchanged.

For a separate execution check, use a Green node requiring two successes and one node resistance success. Three program successes fall short. Four produce one net success. Each retry adds 2 to the TN while the required number of successes stays the same.

[Matrix procedures](../../RULES.md#the-matrix) · [Deck controls](../../scripts/actor/cyberdeck-sheet.js) · [IC sheet](../../scripts/actor/ic-sheet.js) · [Pool calculation](../../scripts/actor/actor.js#L177-L190) · [Unconnected calculations](../../scripts/rules/matrix-rigging.js) · [Elven Decker](elven-decker.md)

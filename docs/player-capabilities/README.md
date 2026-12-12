# Player capability guides

Start with [Every runner](all-runners.md), then choose your role below. For each action, read the left column for what SR2 permits and the right column for what you can do in this system today. Each page ends with a **table check** you can try in a disposable world. Its numbers describe the expected outcome, including where the current software gets it wrong.

See the [session checklist](../session-check.md) before starting a campaign. Use the [Audit Log](../audit-log.md) to check a roll or follow a change across two sheets. For planning, see the [prioritized gaps](gaps.md). For debugging, see the [gameplay review](../code-review.md) and [pool, save and token checks](../character-state-review.md).

| Label | Meaning |
| --- | --- |
| **Sheet** | The named control or action is present in the player interface. |
| **Partial** | A useful part works. The player or GM supplies the rest. |
| **Manual** | The group resolves this procedure. A general dice dialog, editable field or isolated calculator alone does not implement it. |
| **Bug** | A specific failure was identified. B-numbers refer to the [review](../code-review.md). B04 covers optional rules guidance and intentional manual dice. |

## Pick a role

A character can combine roles. For instance, a magician who owns a deck uses the Mage and Decker guides, checks the implant’s Essence cost and uses the pool appropriate to the current test. Metatype is a separate choice. Named variants below show how the sample builds change play.

### Magic

Use [Magic at the table](magic.md) for **[focus choices and costs](magic.md#foci)**, [casting and Drain](magic.md#sorcery), [spirits and services](magic.md#conjuring) and [astral play](magic.md#astral-play).

| Player type | Defining choices |
| --- | --- |
| [Hermetic Mage](mage.md) | Libraries, circles, elementals, full Sorcery, Conjuring and projection |
| [Combat Mage](combat-mage.md) | Power focus, multiple locks, combat spells and ally defense |
| [Former Wage Mage](former-wage-mage.md) | Corporate contacts, library access, combat or healing orientation |
| [Street Mage](street-mage.md) | Street resources, flexible spell selection and ritual materials |
| [Shaman](shaman.md) | Totem benefits and obligations, lodge and nature spirits |
| [Street Shaman](street-shaman.md) | Urban totem, overlapping city and hearth domains |
| [Sorcerer](sorcerer.md) | Sorcery only, no astral access |
| [Conjurer](conjurer.md) | Conjuring only, no astral access |
| [Shamanic Adept](shamanic-adept.md) | Totem-limited purposes, defensive exceptions and astral access |
| [Physical Adept](physical-adept.md) | Power points, skill improvements and optional Astral Perception |

### Matrix, vehicles and equipment

| Player type | Defining choices |
| --- | --- |
| [Decker](decker.md) | Cyberdeck, persona, programs, Hacking Pool, icon condition and exit |
| [Elven Decker](elven-decker.md) | The same deck with a different Computer rating, metatype and social skills |
| [Rigger](rigger.md) | Vehicle Control Rig, Control Pool, remote orders, drones and chases |
| [Technician](technician.md) | Build/Repair skills, workspace, cost and project time |

### Physical and team roles

| Player type | Defining choices |
| --- | --- |
| [Street Samurai](street-samurai.md) | Physical augmentations, initiative, Combat Pool and resistance |
| [Bodyguard](bodyguard.md) | Client protection, skillsofts, surprise, delay and transport |
| [Mercenary](mercenary.md) | Physical and vehicle actions, skill choice and resource planning |
| [Dwarf Mercenary](dwarf-mercenary.md) | Metatype-specific movement, vision and disease resistance |
| [Former Company Man](former-company-man.md) | Corporate access, augmentations, ordinary Computer and driving skills |
| [Gang Member](gang-member.md) | Street relationships, group support and personal contacts |
| [Tribesman](tribesman.md) | Community support, wilderness skills, riding and Biotech |
| [Detective](detective.md) | Perception, evidence, multiple contacts and legwork |
| [Face](face.md) | Negotiation, languages, social modifiers and favors |
| [Infiltrator](infiltrator.md) | Stealth, senses, movement, surprise and coordinated magic |
| [Medic](medic.md) | SR2 wound tracks, Biotech tests, magical healing and downtime |

## Scope and evidence

These 25 guides cover all 16 [named SR2 examples](../../RULES.md#archetypes), a general hermetic mage, the four [adept paths](../../RULES.md#adepts), and four common skill-based roles (Face, Infiltrator, Medic and Technician). The latter four are ways to combine existing skills. They do not add new rules or character classes. The Shaman page also covers the wilderness example. Check any optional rules and catalog material with the GM.

Create a **Character** for a player. The [actor dialog](../../scripts/create-actor-dialog.js) uses the archetype picker for contacts and followers. The [loadout catalog](../../data/archetypes.json) has 14 entries, omits Street Mage and Street Samurai and records unresolved choices for several others. Cyberdecks, vehicles (including drones), spirits, critters and IC are supporting actors. They appear in their operators’ guides.

These guides describe the [current source on main](https://github.com/JaredStowell/foundry-sr2/tree/main). The original review covered [1337fba](https://github.com/JaredStowell/foundry-sr2/commit/1337fbaed771b5bcdff9de5ae322412f8f4da71e). A world installed from a previous release may have older controls. Local tests, handler checks and the standalone gallery cover the described paths. Verify permissions, persistence and simultaneous actions in a disposable multiplayer Foundry 14 world.

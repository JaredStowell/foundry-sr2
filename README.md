# Shadowrun 2E for Foundry VTT

A game system for playing Shadowrun, Second Edition (SR2) in Foundry Virtual Tabletop.

## Compatibility

- **Foundry VTT**: Version 14 (the manifest lists 14.361 as verified)
- **System ID**: `shadowrun2e`

## Installation

### Method 1: Manifest URL (Recommended)

1. Open Foundry VTT
2. Go to "Game Systems" tab
3. Click "Install System"
4. Paste this manifest URL: `https://raw.githubusercontent.com/JaredStowell/foundry-sr2/main/system.json`
5. Click "Install"

### Method 2: Manual Installation

1. Download the system `.zip` from the repository (tags/releases), or use the `download` URL in `system.json`
2. Extract the zip file to your Foundry `Data/systems/` directory as `shadowrun2e`
3. Restart Foundry VTT

## Highlights

### Actors & Sheets

- Character sheet for **Character**, **Contact**, and **Follower** actors (creation helpers, contacts, follower leader linking)
- Cyberdeck sheet with program load/active toggles and memory/storage tracking
- Vehicle sheet (vehicles and drones)
- Spirit sheet

### Rules Support

- SR2 d6 success tests with Target Numbers (Rule of One, Rule of Six)
- Skills with Concentrations/Specializations; roll Base/Concentration/Specialization ratings
- Main and roll windows share tracked balances, including [Hacking](docs/player-capabilities/decker.md) and [Control](docs/player-capabilities/rigger.md). Check eligibility manually.
- **Clear picks** clears a roll. **Refill action pools** leaves Karma alone. **Reset all** on Main includes Karma. **Additional** supplies manual dice without a debit.
- Spell casting with Force and Drain resistance
- Cyberware/bioware installation with Essence and Bio Index tracking

### Target number rolls in chat

Enter `/rtn` for a prompt. Both `/rtn 6 4` and `/rtn 6d6 4` roll six dice against TN 4.
Plain d6 pools continue sixes above TN 6 and count at most one success per original die.
For a custom Foundry formula such as `/rtn 4d6kh3 5`, the last number is the TN.
Only active die results count toward successes. Arithmetic modifiers affect the displayed total.
Chat rolls do not spend any actor pools.

### Tools & Data

- [Audit Log](docs/audit-log.md) for players and GMs. Open it beside the character name or from system settings to review rolls and recent changes.
- Item Browser for adding cyberware, bioware, spells, adept powers, totems, weapons, armor, and gear
- Multi-phase SR2 turn order in Foundry Combat
- System Settings → **Import System Data** to rebuild compendiums from `data/*.json`
- Included compendiums: skills, gear, cyberware, bioware, spells, adept powers, programs, VR programs, totems, cyberdecks, vehicles, drones

## Documentation

- [Player capability guides](docs/player-capabilities/README.md) for every runner and 25 roles
- [Prioritized gaps and acceptance checks](docs/player-capabilities/gaps.md)
- [Gameplay bug review](docs/code-review.md)
- [Character state, pool resets and older tokens](docs/character-state-review.md)
- [Rules reference](RULES.md)

## Support

- **Issues**: [GitHub Issues](https://github.com/JaredStowell/foundry-sr2/issues)
- **Discussions**: [GitHub Discussions](https://github.com/JaredStowell/foundry-sr2/discussions)

## License

This system is licensed under the terms specified in the LICENSE file.

## Acknowledgments

- Based on Shadowrun 2nd Edition by FASA Corporation
- Built for the Foundry VTT community

---

_Shadowrun is a trademark of Catalyst Game Labs. This system is not affiliated with or endorsed by Catalyst Game Labs._

# PF1 Regions

## Project versions

| System | Source | Version |
| --- | --- | --- |
| PF1 v11 | repository root | 0.1.2 |
| PF1 v12 | `pf1-v12/` | 0.2.0-alpha.1 |

The versioned distributions are in `dist/`. Pre-release versions are marked `alpha`.


A small module for Foundry VTT v13 and Pathfinder 1e v11.11. Adds six independent, single-action region behaviors. No module dependencies.

This project root remains the **PF1 v11** distribution. The separate **PF1 v12 / Foundry v14** distribution is in `pf1-v12/`; see [DISTRIBUTIONS.md](DISTRIBUTIONS.md) for compatibility and build commands.

| Behavior | Action |
| --- | --- |
| Add Condition | Applies the selected condition. |
| Remove Condition | Removes the selected condition. |
| Toggle Condition | Switches the selected condition on/off. |
| Add Buff | Adds or activates the matching buff. |
| Remove Buff | Deletes the matching buff item. |
| Toggle Buff | Switches an existing matching buff on/off. |

## Installation

Extract `dist/pf1-regions-0.1.2.zip` into your Foundry user data's `Data/modules/pf1-regions` folder, so `module.json` is directly inside that folder. Restart Foundry, enable **PF1 Regions** in the world's module settings, and reload all clients. Keep a GM connected: Foundry's designated active GM performs the actor updates once for everyone.

## Use

1. Draw or select a region using Foundry's Region tools.
2. Set its shapes, holes and bottom/top elevation as usual.
3. Open the region's **Behaviors** tab and add the desired behavior.
4. Choose one trigger and one condition, or drop one PF1 buff item into the Buff field.
5. Save. Add another behavior for another action or trigger.

For example, add **Add Condition**, choose **Token Enters** and **Shaken**, then add **Remove Condition**, choose **Token Exits** and **Shaken**. For a buff, pair **Add Buff** and **Remove Buff**, selecting the same source buff in both.

Each behavior has a single trigger:

- **Token Enters / Token Exits** follows Foundry's region membership. Elevation-only changes, token creation/deletion, region boundary edits, and enabling/disabling a behavior also produce native entry/exit events. This is the default, with entry selected for add/toggle and exit selected for remove.
- **Token Moves In / Token Moves Out** follows Foundry's movement events, including a path that passes completely through a region and ends outside. Use these when an effect should happen while crossing through. Select these on both behaviors in an entry/exit pair to use the same movement semantics.

All geometry, movement segmentation, elevation limits, and token footprint decisions come from Foundry. The module listens to native region events and does not run its own distance or collision checks.

## Buff matching and actor state

Buffs can come from the Items sidebar, a compendium, or another actor. The module first matches the selected UUID, its own saved source UUID, or Foundry's import source. For a manually created buff without source information, it falls back to the exact name. If multiple buffs match, the first match is used. Different known source UUIDs remain distinct even when names match. Copies added by this module retain their source UUID so a separate Remove Buff behavior can find them. New copies start their duration at the current world time; PF1 builds the normal buff tracking effect and runs its normal hooks.

Each action changes the actor's current state. Linked tokens share that actor state. Independent regions do not count overlapping grants or restore previous states: a Remove behavior removes the matching condition/buff even if it was gained elsewhere. Configure those behaviors accordingly. Disabling or deleting a behavior with a Token Exits trigger also performs that exit action for tokens inside, following Foundry's normal event rules.

## Verification

Run `npm test` (or `node tests/run.mjs`) for the focused automated harness. To also exercise the public method bodies from a separate official PF1 v11.11 source checkout, run `node tests/run.mjs --pf1-source <source-directory>`. Upstream source is read only and excluded from this package. Run `./build.ps1` in PowerShell to package the module.

Reference contracts were checked against the official PF1 **v11.11** source and Foundry **v13** API documentation. Automated checks exercise initial condition-field validation, registration, action handling, existing active/inactive buffs, matching, rapid crossings, linked/synthetic actors, and single-GM processing. Field validation uses a focused test double for the reported blank-string rule. These checks do not run a live Foundry world.

Version 0.1.2 fixes condition behavior creation by allowing the empty selection until a condition is chosen.

Before campaign use, verify in a v13/PF1 11.11 world:

- Entry/exit at the region's bottom/top elevation, including changing only token elevation.
- Polygon holes and outside-to-outside movement across a region using Moves In/Out.
- All six behaviors on linked and unlinked tokens, with a player moving a token and two GMs connected.
- Add Buff for missing, inactive and active buffs; toggling and removal of that same source.
- Condition immunity/condition tracks and buff hooks alongside your usual enabled modules.

## Sources

- [Foundry v13 region events](https://foundryvtt.com/api/v13/variables/CONST.REGION_EVENTS.html)
- [Foundry v13 RegionBehaviorType](https://foundryvtt.com/api/v13/classes/foundry.data.regionBehaviors.RegionBehaviorType.html)
- [Foundry v13 active GM](https://foundryvtt.com/api/v13/classes/foundry.documents.collections.Users.html#activeGM)
- [PF1 v11.11 condition methods](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/v11.11/module/documents/actor/actor-pf.mjs)
- [PF1 v11.11 buff activation](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/v11.11/module/documents/item/item-buff.mjs)
- [PF1 v11.11 actor-sheet item import](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/v11.11/module/applications/actor/actor-sheet.mjs)

# PF1 Regions — PF1 v12 distribution

Six single-action region behaviors for Foundry VTT 14.370 or later within v14, and Pathfinder 1e v12. No module dependencies.

Version **0.2.1** is an initial compatibility release. Automated checks use the released PF1 12.0 source and installed Foundry 14.371 code with document fixtures. Live-world validation remains pending.

| Behavior | Action |
| --- | --- |
| Add Condition | Applies the selected condition using PF1's condition API. |
| Remove Condition | Removes the selected condition. |
| Toggle Condition | Switches the selected condition on/off. |
| Add Buff | Adds an active copy or activates an existing matching buff. |
| Remove Buff | Deletes the matching buff item. |
| Toggle Buff | Switches an existing matching buff on/off. |

## Installation and upgrading

Extract `pf1-regions-0.2.1-pf1-v12.zip` into `Data/modules/pf1-regions` so that `module.json` is directly in that folder. Enable **PF1 Regions**, then reload all connected clients. A connected GM is required; Foundry's designated active GM performs the updates.

The v11 and v12 distributions retain the same module ID and all six behavior type IDs, trigger values, selectors and source flags. Existing saved region behavior configurations carry across a normal world upgrade. Install only the distribution appropriate for that world's Foundry and PF1 versions. Keep a backup of the v11 world for use with v11.

## Configuration

1. Draw or select a region and open its **Behaviors** tab.
2. Add a condition or buff behavior.
3. Choose its trigger and condition, or drop a PF1 buff item into the Buff field.
4. Save. Add separate behaviors for additional actions.

Pair **Add Condition** on **Token Enters** with **Remove Condition** on **Token Exits**, or use the equivalent buff behaviors with the same source buff.

- **Token Enters / Token Exits** follows native membership events, including token creation/deletion, elevation and level changes, boundary edits, and behavior activation/deactivation.
- **Token Moves In / Token Moves Out** follows native movement segments, including movement passing through a region and finishing outside. Use the matching pair of movement triggers for crossing effects.

Foundry determines geometry, holes, elevation, levels and token footprint. Hidden regions or attached tokens affect behavior activation according to Foundry v14's native rules.

## Buffs and actor state

Buff sources can come from the Items sidebar, compendiums or other actors. Matching prefers UUID/source identity, including existing module source flags and Foundry import metadata. An untracked buff with the exact same name is a fallback. Distinct known sources with the same name remain separate.

New copies discard old buff tracking effects and legacy activation time, while retaining custom effects, conditions and duration settings. PF1 creates the fresh tracking effect with its native time, initiative and end-of-combat handling. Existing active buffs keep their duration. Existing inactive buffs use PF1's normal activation method.

Actions change the actor's current state. Linked tokens share that state; unlinked tokens update their synthetic actor. Actions are queued per actor to preserve rapid entry/exit order. Overlapping regions do not count grants or restore earlier state: a Remove behavior removes the matching condition or buff even if it was gained elsewhere.

## Verification

From the project root:

```powershell
node tests/run.mjs --target pf1-v12
./build.ps1 -Target pf1-v12
```

The suite reads the installed PF1 `system.json` and `pf1.mjs.map`, and Foundry's application source, without changing either installation. Set `PF1_V12_SYSTEM` to the system directory and `FOUNDRY_APP_DIRECTORY` to Foundry's `resources/app` directory for non-default installations. Missing reference code fails the contract checks explicitly.

Before campaign use, check all six behaviors in a v14/PF1 v12 test world: linked/unlinked tokens, player movement with two GMs, elevation and levels, polygon holes, outside-to-outside crossings, hidden/attached regions, condition immunity/tracks, and timed/turn/combat buffs. Check disabling or deleting an Exit behavior while tokens are inside.

## References reviewed

- [PF1 v12.0 release](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/releases/v12.0), installed 12.0 manifest, changelog and source map.
- PF1 sources: `documents/actor.mjs`, `documents/item.mjs`, `models/item/buff-model.mjs`, `registry/conditions.mjs`, `migration/item-migration.mjs`, and `applications/actor/abstract/actor-sheet.mjs`.
- [Foundry v14 region events](https://foundryvtt.com/api/v14/variables/CONST.REGION_EVENTS.html).
- [Foundry v14 RegionBehaviorType](https://foundryvtt.com/api/v14/classes/foundry.data.regionBehaviors.RegionBehaviorType.html).
- [Foundry 14.371 release notes](https://foundryvtt.com/releases/14.371), and installed region dispatch, schema field, configuration sheet, active-GM and item import implementations.

# PF1 Regions

Add, remove, or toggle a PF1 condition when a configured region event occurs.

---

## Requirements

- Pathfinder 1e 12.x on Foundry VTT 14 for the current release.
- A connected GM is required to process region actions.

---

## Condition Behaviors

Add, remove, or toggle a PF1 condition when a configured region event occurs.

---

## Buff Behaviors

Add, remove, or toggle a selected buff on actors affected by a region. Buff matching uses source identity where available, and linked and unlinked tokens are handled through their actor state.

---

> The following usage reference describes the PF1 v12 release. For PF1 v11, see the [earlier documentation](docs/previous-readme.md).

## Configuring Region Behaviors

Draw or select a Region, open **Behaviors**, and add one action for each condition or buff change. Choose an event and the PF1 condition, or drop a buff into the Buff field.

| Behavior | Result |
| --- | --- |
| Add Condition | Apply the selected PF1 condition |
| Remove Condition | Remove the selected condition |
| Toggle Condition | Switch the selected condition on or off |
| Add Buff | Add an active copy or activate a matching buff |
| Remove Buff | Delete the matching buff item |
| Toggle Buff | Switch a matching buff on or off |

For an effect that begins on entry and ends on exit, add an **Add Condition** behavior for **Token Enters** and a separate **Remove Condition** behavior for **Token Exits**. Equivalent buff behaviors can use the same source buff. **Token Moves In / Moves Out** use movement segments and can respond to a token crossing a region even if it ends outside; **Token Enters / Exits** follow Foundry's membership events, including elevation and region changes.

A connected GM performs the updates. Linked tokens share their actor's state; unlinked tokens use their synthetic actor. Buff matching prefers source identity and falls back to an exact name for an untracked buff. Region behaviors do not count overlapping grants or restore a condition's earlier state: removing one can remove a matching condition gained elsewhere. See the [PF1 v12 guide](pf1-v12/README.md) for triggers and buff matching.

---

## Installation

- **PF1 v12:** version 0.2.1, source in [`pf1-v12/`](pf1-v12/).
- **PF1 v11:** version 0.1.2, source in the repository root.

Download the appropriate ZIP from the repository’s [Releases](../../releases) page. Shut down Foundry and extract it. Place the extracted module folder in `Data/modules`; if the archive contains files at its root, place those files inside a `Data/modules/pf1-regions` folder. Confirm that `Data/modules/pf1-regions/module.json` exists. Enable the module and its required dependencies in the world. Install only the distribution matching your PF1 and Foundry versions; both release lines use the same module ID.

These repositories are private, so Foundry cannot use an unauthenticated GitHub release URL as an automatic installation or update manifest. Download the ZIP from GitHub when updating.

---

## Usage

Open a Region’s **Behaviors** tab, add a condition or buff behavior, choose an event and the target condition or buff, and save. Separate behaviors can be used for entering and exiting. See the [PF1 v12 guide](pf1-v12/README.md) for matching and trigger details.

---

## License

See [LICENSE](LICENSE) for the MIT license.

---

## Credits

Uses Foundry VTT Regions and the Pathfinder 1e system’s condition and buff APIs.

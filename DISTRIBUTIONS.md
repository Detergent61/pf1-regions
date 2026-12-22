# PF1 Regions distributions

| Track | Runtime source | Version | Foundry | Pathfinder 1e |
| --- | --- | --- | --- | --- |
| PF1 v11 | Project root | 0.1.2 | 13 | 11.11–11.x |
| PF1 v12 | `pf1-v12/` | 0.2.0-alpha.1 | 14.370–14.x | 12.0–12.x |

Each track has a separate manifest and archive. Both retain `pf1-regions` as the module ID so saved behavior types and source flags remain valid. Install one distribution at a time. The v11 runtime files and existing archives are preserved.

```powershell
./build.ps1                     # Build both tracks
./build.ps1 -Target pf1-v11      # Build v11 only
./build.ps1 -Target pf1-v12      # Build v12 only
node tests/run.mjs              # v11 regression checks
node tests/run.mjs --target pf1-v12  # v12 checks and upstream source contracts
```

Outputs go to `dist/pf1-v11/` and `dist/pf1-v12/`, each with an installable ZIP and matching `module.json`. Archives contain `module.json` directly at the archive root, alongside scripts, language, README and license. Tests and reference sources are excluded. The original `dist/pf1-regions-0.1.2.zip` remains unchanged.

These are local distribution manifests. Separate hosted `manifest` and `download` URLs are still needed to publish independent automatic-update channels. No release host is configured in this project.

The v12 alpha updates buff copying for typed tracking effects and delegates fresh activation timing to PF1. Condition actions and native region-event registration retain their existing public APIs. See `pf1-v12/README.md` for sources, configuration and live-world verification.

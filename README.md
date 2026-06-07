<p align="center"><img width="150" src="src\images\logo.png"></p>

# wow.export

wow.export is the number one export toolkit for World of Warcraft, providing tools for extracting and converting files from the game client or public CDN servers.

## Main Features
- Supports both Retail and Classic game clients.
- Complete online support allowing streaming of all files without a client.
- Supports legacy MPQ-based installations for local browsing.
- Full 3D preview of both M2 and WMO (doodads included) game models.
- Export models as OBJ, GLTF and more.
- Overhead map viewer with easy exporting of terrain, textures and objects.
- Includes Blender add-on for advanced map/model importing.
- Preview and export all sound files from the game client.
- Preview and export all video files (cinematics) from the game client.
- Locale support for all 13 languages supported by the client.
- Convert local M2/BLP files by drag-dropping them onto the application.
- View and export all in-game zone maps.
- Explore game data using DB2 database viewer.
- View all in-game text, interface and scripts.
- Preview and export all in-game font files.
- And much much more!

## Loom retroport batch pipeline (additive)

This Loom fork adds a head-less batch path for retroporting, on top of the existing exporter
(the interactive GUI flow is untouched):

- `src/js/casc/retroport-filter.js` — restricts targeted discovery to M2/SKIN/BLP/ANIM assets.
- `src/js/casc/retroport-batch.js` — `runManifestQueue(manifest_queue.json)` exports each model
  **and all of its dependencies into one folder per model** (`To Convert/<Category>/<ModelName>/`)
  by forcing `enableSharedChildren = false`, then writes an augmented `<ModelName>.loom.json`
  naming the **entry** `.m2` the converter must read first plus every dependency file, and an
  aggregated `To Convert/loom_export_index.json`. Each finished folder can be handed to the
  Python `loom_orchestrator.py`.
- `ExportHelper.finish()` now emits a generic `export-complete` event (the OnExportComplete hook).

`manifest_queue.json` shape:

```json
{ "entries": [ { "fileDataID": 1001, "category": "Druid", "modelName": "WindsaberCat" } ] }
```

Tests (no game install required): `npm test` (Node's built-in runner, fakes the CASC/exporter).

## Installing
To install wow.export, navigate to the [site](https://www.kruithne.net/wow.export/) and download the latest version. That's it!

## Updating
When an update to wow.export is available, you will be prompted in the application to update. This process is done entirely automatically once you accept the update!

## Changes

A full historical changelog of every major release can be found in [CHANGELOG.md](CHANGELOG.md) in this repository or in wow.export by choosing "View Recent Changes" from the top-right context menu.

## Roadmap

A public roadmap of planned changes and the progress of upcoming releases can be found [here](https://github.com/users/Kruithne/projects/1/views/9).

It is important to note that this roadmap is constantly changing with no fixed timeline and features are not guaranteed to be implemented until they're marked as complete.
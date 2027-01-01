# Print Atelier

Print Atelier takes a large 3D artwork, cuts it into pieces that fit a Bambu Lab printer, and writes a Bambu Studio project with the print settings already filled in. It was made for a sculptor who is new to 3D printing. The interface is in English and French.

![Print Atelier with an example totem cut into two pieces](docs/screenshot.png)

## What it does

- **Reads** STL, OBJ, 3MF and GLB files, closes small holes and merges overlapping bodies. STL and OBJ files can weigh 1 GB or more: very dense meshes are lightened to 1.5 million triangles, and the app shows the largest difference.
- **Cuts** anything larger than the printer. Cuts are placed where the outline is shortest, and you can drag them on the artwork.
- **Detaches extremities** such as arms, horns or spikes, found automatically or chosen with a click. Each one has a cutting window you can move, turn and resize: only what crosses the window is cut.
- **Adds dowels**: matching holes on both sides of each cut, and the dowels to print with the pieces.
- **Chooses settings** from four presets (balanced, draft, fine finish, strong) and from the shape: overhangs turn supports on, a small base adds a brim.
- **Has an AI check the settings**: say what you need, copy the full Bambu Studio settings into Claude or ChatGPT, paste the answer back. Values outside safe limits are corrected or ignored, and temperatures are never taken from the answer.
- **Keeps your work**: undo and redo, and everything comes back after closing the app.
- **Exports a `.3mf` project** with the pieces laid out on plates.

It works offline. The installed app only contacts GitHub, to look for a newer release; your files never leave the computer.

## Install

On Windows, download `Print-Atelier-Setup-x.y.z.exe` from the [releases page](../../releases) and run it. The installer is not signed, so Windows may show a SmartScreen warning: choose **More info**, then **Run anyway**.

The installed app updates itself: it looks for a new release at start-up and while it is open, downloads it in the background, and installs it when you close the app or choose to restart.

Each release also has a portable `.exe` (no automatic updates), a Linux AppImage, and `Print-Atelier-offline.html`, a single page that opens in Chrome or Edge.

## Supported printers

Bambu Lab A2L, A1 and A1 mini with a 0.4 mm nozzle, in PLA or PETG. To add one, edit the lists in `scripts/flatten_profiles.py`, run it, then add the bed size to `MACH` in `src/app.js`.

## Develop

Node 22 or later.

```sh
npm install
npm start            # build and open the desktop app
npm test             # geometry, settings and .3mf tests
npm run test:app     # drives the real desktop app
npm run dist:win     # installers, on Windows
```

| Path | Role |
| --- | --- |
| `src/core/mesh.js` | Mesh reading and repair |
| `src/core/stream.js`, `src/reader.worker.js` | Large files, read and lightened in the background |
| `src/core/cut.js` | Cut placement, dowels, splitting |
| `src/core/tips.js` | Extremities and cutting windows |
| `src/core/groups.js` | Keeps touching solids together after a cut |
| `src/core/settings.js` | Presets, limits, AI answer parsing |
| `src/core/project.js` | Bambu Studio `.3mf` writer |
| `src/app.js`, `src/i18n.js` | Interface and its two languages |
| `electron/` | Desktop window, save dialog, "Open in Bambu Studio", updates |

To release, update `version` in `package.json` and `CHANGELOG.md`, then push a tag such as `v1.0.0`. GitHub Actions builds the installers and creates the release, and installed apps pick it up. Keep the repository public, or the update check cannot see it.

## Limits

- The `.3mf` layout follows the Bambu Studio source code and its system presets. Check the preview in Bambu Studio before printing.
- Dowel holes have 0.15 mm of clearance on the radius. Print one test joint first: the right value depends on the filament.
- Solids that only touch are kept in one piece, but the slicer joins them only if they really meet. Join them in Blender (Boolean, Union) for a strong print.
- Badly damaged meshes may need repair in Blender. The app says so when part of a surface could not be recovered.

## Licence

[AGPL-3.0](LICENSE). `data/profiles.json` is derived from the system presets of [Bambu Studio](https://github.com/bambulab/BambuStudio), also under AGPL-3.0. Geometry uses [Manifold](https://github.com/elalish/manifold), mesh reduction uses [meshoptimizer](https://github.com/zeux/meshoptimizer), the 3D view uses [three.js](https://threejs.org).

Not affiliated with Bambu Lab.

# Changelog

## 1.4.4

- Connectors stand on both sides of the middle of each section, instead of drifting into a fold or an arm

## 1.4.3

- Connectors no longer come out of the sculpture: each one is checked over its whole depth, with 2 to 3 mm of matter around it (less on very thin parts)
- Connectors stand further from the edges; where none fits inside, a smaller one is used, or none

## 1.4.2

- Artworks assembled from separate solids (columns, bricks, rings) stay together: only the chosen cuts make new pieces
- What a detached part carries, such as the flame of a torch, leaves with it
- Fix the search for extremities when a small separate solid stands beside the artwork

## 1.4.1

- Fix the app restarting instead of creating the Bambu Studio file on detailed artworks: cutting now needs less than half the memory, and is faster
- Very detailed artworks are lightened to 900,000 triangles instead of 1.5 million, which keeps memory free for the cuts
- The folder where the file was saved is shown; if the file could not be created, the Printing step says so

## 1.4.0

- Fix cuts that stopped working after several of them: the 3D engine kept a history that grew fivefold at every cut, until it ran out of memory
- Find raised arms again, and not only the torch or the hand at their end
- Only the window cuts: a neighbour brushing it, or a limb curling back, no longer blocks the cut
- A part already detached can be cut again, in any order, and is split if it is too big for the printer
- After a cut, going back to change it is always possible; a cut that fails says why and can be repaired with one button
- Shorter cutting panel, one main action at the bottom, and a click on a piece shows it
- If the 3D engine still runs out of memory, it restarts by itself with your work

## 1.3.1

- Fix the search for extremities on detailed artworks, where it could run out of time or memory and find nothing
- Find spikes on a head instead of proposing the whole head

## 1.3.0

- Extremities are cut at the base of the limb, and short spikes are found too; buttons to slide a cut along the limb
- Undo and redo (Ctrl+Z, Ctrl+Y), and Escape or Cancel to stop
- The work is kept: it comes back after closing, an update or a crash
- Changing the height, orientation or printer no longer erases cuts and extremities, and the scroll wheel no longer changes numbers
- Settings can be copied or saved as text, with your need, for an AI to check
- New "Balanced" preset by default, based on the fast 0.20 mm profile
- Four short steps instead of one long panel

## 1.2.0

- Look for updates while the app is open: every half hour, when its window comes back to the front, and with a button
- Show the download progress and the installed version

## 1.1.0

- Detach extremities (horns, ears, fingers): found automatically, or chosen with a click on the artwork
- Cutting window that can be moved, turned and resized; only what crosses it is cut
- Connectors down to 3 mm, with a flat side when there is only one so the part cannot turn, and holes for a bit of filament on thinner parts
- Extremities are laid on their cut face, ready to print
- Free memory after each operation

## 1.0.1

- Open STL and OBJ files of 1 GB and more: they are read piece by piece, with progress, and lightened to 1.5 million triangles
- Keep the window responsive while a file is read, and explain when a file is too heavy
- Fix cuts that failed on meshes with inside-out flakes

## 1.0.0

First release.

- Import STL, OBJ, 3MF and GLB, with mesh repair
- Automatic cuts with draggable planes and printed dowels
- Presets, shape-based supports and brim, and settings read from an AI answer
- Bambu Studio project export for the A2L, A1 and A1 mini
- English and French interface
- Automatic updates for the installed app
- Windows installer and portable app, Linux AppImage, offline page

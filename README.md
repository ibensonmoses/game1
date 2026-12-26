# Minecraft Web

A browser-based Minecraft-style voxel sandbox built with [three.js](https://threejs.org/) and Vite.
Everything (world, textures, physics) is generated in the browser — there are no external textures or assets.

## Features

- **Endless procedural block world** — deterministic value-noise terrain with hills, beaches, oceans, stone/dirt/sand layers and sparser oak forests.
_placeholder_
- **Three dimensions** — the Overworld plus the Nether (netherrack caverns, lava seas, soul sand patches, pillars, hanging glowstone and a bedrock lid) and the End (floating end-stone island over the void with obsidian pillars and a bedrock exit portal). A portal sanctuary near spawn holds a built obsidian Nether portal and a bedrock End portal; walk into a portal block to travel between worlds. Add `?nether` or `?end` to the URL to start there directly.
- **Chunk streaming** — 16×16×48 chunks are generated and meshed incrementally around the player, with distance fog hiding the loading edge.
- **Procedural pixel-art textures** — 22 hand-written pixel painters rendered into a single nearest-filtered atlas canvas (no image files).
- **First-person controls** — pointer-lock mouse look, walking, sprinting, jumping, swimming and creative flight.
- **Block editing** — break blocks by holding left click, place blocks with right click against a voxel DDA raycast + block highlight; a 10-slot hotbar (keys 1–9 and 0, or mouse wheel) selects the block.
- **Health HUD** — a health bar above the hotbar, red damage flash and a death/respawn overlay.
- **Voxel collision** — AABB player collides against solid blocks axis by axis.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` | Move |
| `Space` | Jump / swim up / fly up |
| `Shift` | Sprint / fly down |
| `F` | Toggle flying |
| Left click | Break block / attack a monster (hold to repeat) |
| Right click | Place block (hold to repeat) / click a bed to sleep |
| `1`–`9`, `0` / Wheel | Select hotbar block |
| `Esc` | Pause (releases mouse) |

## Scripts

```bash
npm install      # install dependencies
npm run dev      # start Vite dev server
npm run build    # build the client into dist/
npm start        # serve dist/ with the Node server on $PORT (default 3000)
```

## Layout

```
index.html          page shell + overlay/HUD markup
src/main.js         renderer, input, pointer lock, HUD, main loop
src/blocks.js       block definitions + procedural texture atlas
src/mesher.js       chunk geometry builder (face culling via padded neighborhood)
src/world.js        terrain height, trees, villages, portal sanctuary, chunk streaming & meshing
src/dimensions.js   Nether/End terrain generators, portal travel rules, sky/fog palettes
src/daynight.js     day/night clock, lighting, sky palette and sleep rules
src/mobs.js         hostile monster types, spawning, AI, combat and meshes
src/player.js       player physics, AABB collision, voxel raycast, health and respawn
src/noise.js        deterministic value noise / fbm
src/constants.js    shared chunk and world constants
src/style.css       HUD, hotbar and overlay styling
server.js           static file server for dist/ on 0.0.0.0:$PORT
```

## Blocks

Hotbar blocks: Grass, Dirt, Stone, Cobblestone, Sand, Oak Planks, Oak Log, Leaves, Bricks, Bed.
The world also contains water (swimmable), dirt paths (village roads), unbreakable bedrock, village house beds, and dimension blocks: netherrack, soul sand, lava (swimmable slowly, damaging tint), glowstone, obsidian, portal, end stone and end portal. Walking into a portal block travels to the matching dimension.

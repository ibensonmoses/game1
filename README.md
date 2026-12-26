# Minecraft Web

A browser-based Minecraft-style voxel sandbox built with [three.js](https://threejs.org/) and Vite.
Everything (world, textures, physics) is generated in the browser — there are no external textures or assets.

## Features

- **Endless procedural block world** — deterministic value-noise terrain with hills, beaches, oceans, stone/dirt/sand layers and sparser oak forests.
- **Generated villages** — roughly one village per 160×160 region: a flattened grassy clearing holding a cobblestone plaza with a roofed water well, four houses around the square (plus up to two more on the diagonals) built from planks, logs, cobblestone and bricks with doorways, open windows, stepped roofs and beds, all linked to the plaza by dirt paths. Add `?village` to the URL to start at the nearest village.
- **Day/night cycle** — a 20-minute day/night cycle (50s per in-game hour: 10 min daytime + 10 min night) with a HUD clock: the sun rises at 06:00 and sets at 18:00, the sky and fog shift through sunrise, day, sunset and night, block and monster colours darken with the light, and stars fade in at night. Add `?night` to start at dusk.
- **Beds** — villages have beds; right-click a bed at night in the Overworld to sleep until morning, which clears monsters and restores health.
- **Night monsters** — zombies, skeletons, spiders and creepers spawn on open ground around the player when night falls in the Overworld, chase and attack in melee (creepers explode), take damage from left click and despawn at dawn or when you leave the dimension.
- **Survival health** — the player has 20 health: monsters hurt you, health regenerates after a few safe seconds, and at zero health you respawn at the spawn point.
- **Three dimensions** — the Overworld plus the Nether (netherrack caverns, lava seas, soul sand patches, pillars, hanging glowstone and a bedrock lid) and the End (floating end-stone island over the void with obsidian pillars and a bedrock exit portal). A portal sanctuary near spawn holds a built obsidian Nether portal and a bedrock End portal; walk into a portal block to travel between worlds. Add `?nether` or `?end` to the URL to start there directly.
- **Chunk streaming** — 16×16×48 chunks are generated and meshed incrementally around the player, with distance fog hiding the loading edge.
- **Procedural pixel-art textures** — 24 hand-written pixel painters rendered into a single nearest-filtered atlas canvas (no image files).
- **First-person controls** — pointer-lock mouse look, walking, sprinting, jumping, swimming and creative flight.
- **Inventory and 2×2 crafting** — press `E` to open a 36-slot inventory (9-slot hotbar + 27-slot storage) that unlocks the mouse cursor, and press `E` (or Close) to lock it back. Broken blocks become stackable items (max 64) in the hotbar; place blocks from the selected stack with right click. The panel has a 2×2 crafting grid with starter recipes: 1 Wood Log → 4 Planks, 4 Planks → 1 Crafting Table, 2 Planks → 4 Sticks. Left click moves stacks, right click splits halves.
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
| `E` | Open / close inventory & crafting (unlocks / relocks cursor) |
| `1`–`9` / Wheel | Select hotbar slot |
| `Esc` | Close inventory or pause (releases mouse) |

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
src/inventory.js    stackable inventory model, slot clicks and 2x2 crafting recipes
src/player.js       player physics, AABB collision, voxel raycast, health and respawn
src/noise.js        deterministic value noise / fbm
src/constants.js    shared chunk and world constants
src/style.css       HUD, hotbar and overlay styling
server.js           static file server for dist/ on 0.0.0.0:$PORT
```

## Blocks

Pickups from breaking blocks are stored as inventory items and placed from the 9-slot hotbar (Grass, Dirt, Stone, Cobblestone, Sand, Oak Planks, Oak Log, Leaves, Bricks, Bed, Crafting Table, plus dimension blocks). The 27-slot storage holds overflow; items include Sticks crafted from planks.
The world also contains water (swimmable), dirt paths (village roads), unbreakable bedrock, village house beds, and dimension blocks: netherrack, soul sand, lava (swimmable slowly, damaging tint), glowstone, obsidian, portal, end stone and end portal. Walking into a portal block travels to the matching dimension.

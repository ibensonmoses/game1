// Headless smoke test for the voxel game logic (no DOM / WebGL needed).
// Run with: npm test

import * as THREE from 'three';
import { World, terrainHeight, nearestVillage, findVillage, getPortalSanctuary, TREE_DENSITY, VILLAGE_RADIUS } from '../src/world.js';
import { Player, raycast, EYE_HEIGHT } from '../src/player.js';
import { BLOCK, BLOCK_DEFS, isSolid } from '../src/blocks.js';
import {
  Inventory,
  ITEM,
  MAX_STACK,
  HOTBAR_SIZE,
  STORAGE_SIZE,
  RECIPES,
  itemDef,
  itemIdForBlock,
  applySlotClick,
  craftOutput,
  gridOutput,
  returnLooseItems,
} from '../src/inventory.js';
import { DAY_CYCLE_SECONDS, MORNING_TIME, clockString, isNight, lightLevel, skyPalette, sleepOutcome, wrapTime } from '../src/daynight.js';
import { MobManager, MOB_TYPES, HOSTILE_TYPES } from '../src/mobs.js';
import { CHUNK_HEIGHT, CHUNK_SIZE, WATER_LEVEL } from '../src/constants.js';
import { generateNetherChunk, generateEndChunk, portalTarget, dimensionArrival, DIMENSION_INFO, NETHER_SPAWN_Y, END_SPAWN_Y } from '../src/dimensions.js';

// Drives a world until chunk generation and meshing settle around the player.
function settle(w, p, frames = 500) {
  let it = 0;
  let prev = -1;
  while (it++ < frames) {
    w.update(p.position);
    const sig = w.chunks.size * 1000 + w.meshCount;
    if (sig === prev) break;
    prev = sig;
  }
  return it;
}

let failures = 0;
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
}

const scene = { add() {}, remove() {} };
const material = new THREE.MeshBasicMaterial();
const world = new World(scene, material, material);
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
const player = new Player(world, camera);

// --- 1. World streaming around the spawn point ------------------------------
player.findSpawn();
const spawn = player.position.clone();

let iterations = 0;
let prev = -1;
while (iterations++ < 400) {
  world.update(player.position);
  const sig = world.chunks.size * 1000 + world.meshCount;
  if (sig === prev) break;
  prev = sig;
}

check('spawn is on land above water', terrainHeight(Math.floor(spawn.x), Math.floor(spawn.z)) > WATER_LEVEL + 2,
  `spawn ${spawn.x},${spawn.y},${spawn.z}`);
check('chunks generated around spawn', world.chunks.size >= 25, `chunks=${world.chunks.size}`);
check('chunk meshes built', world.meshCount >= 16, `meshes=${world.meshCount}`);
check('spawn column is loaded', world.isLoaded(spawn.x, spawn.z));
check('block below feet is solid', isSolid(world.getBlock(Math.floor(spawn.x), Math.floor(spawn.y) - 1, Math.floor(spawn.z))));
check('feels air at eye height', world.getBlock(Math.floor(spawn.x), Math.floor(spawn.y + EYE_HEIGHT), Math.floor(spawn.z)) === BLOCK.AIR);

// Somewhere in the loaded region there should be water and bedrock.
let hasWater = false;
let hasBedrock = false;
let hasLeaves = false;
let hasLogs = false;
for (const chunk of world.chunks.values()) {
  for (let i = 0; i < chunk.blocks.length; i++) {
    const id = chunk.blocks[i];
    if (id === BLOCK.WATER) hasWater = true;
    else if (id === BLOCK.BEDROCK) hasBedrock = true;
    else if (id === BLOCK.LEAVES) hasLeaves = true;
    else if (id === BLOCK.LOG) hasLogs = true;
  }
}
check('water exists in loaded terrain', hasWater);
check('bedrock floor exists', hasBedrock);
check('tree leaves exist', hasLeaves);
check('oak trunks exist', hasLogs);
check('water is not solid', !isSolid(BLOCK.WATER));
check('leaves are solid', isSolid(BLOCK.LEAVES));

// --- 2. Gravity, landing and standing on ground ------------------------------
const empty = new Set();
for (let i = 0; i < 120; i++) player.update(1 / 60, empty);
const groundY = Math.floor(player.position.y);
check('player lands on ground', player.onGround === true, `y=${player.position.y}`);
check('player stands on a solid block', isSolid(world.getBlock(Math.floor(player.position.x), groundY - 1, Math.floor(player.position.z))),
  `y=${player.position.y}`);
check('player did not fall through world', player.position.y > 0, `y=${player.position.y}`);

// --- 3. Walking -------------------------------------------------------------
player.yaw = -Math.PI / 2; // forward = +X
const x0 = player.position.x;
const startY = player.position.y;
const walkKeys = new Set(['KeyW']);
for (let i = 0; i < 40; i++) player.update(1 / 60, walkKeys);
const walked = player.position.x - x0;
check('walking moves the player forward', walked > 1.5, `moved ${walked.toFixed(2)} blocks`);
check('walking does not drop the player through terrain', player.position.y > startY - 3, `y=${player.position.y}`);

// --- 4. Jumping --------------------------------------------------------------
const yBeforeJump = player.position.y;
let peak = yBeforeJump;
const jumpKeys = new Set(['Space']);
for (let i = 0; i < 45; i++) {
  player.update(1 / 60, jumpKeys);
  peak = Math.max(peak, player.position.y);
}
check('jumping lifts the player', peak > yBeforeJump + 0.5, `rise ${(peak - yBeforeJump).toFixed(2)}`);

// --- 5. Raycast, break and place --------------------------------------------
for (let i = 0; i < 90; i++) player.update(1 / 60, empty); // settle back on ground

const eye = new THREE.Vector3(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);
const down = new THREE.Vector3(0, -1, 0);
const hit = raycast(world, eye, down, 6);
check('raycast hits the block underfoot', !!hit && hit.ny === 1, hit ? JSON.stringify(hit) : 'no hit');

if (hit) {
  const targetId = world.getBlock(hit.x, hit.y, hit.z);
  check('raycast returned a real block', targetId === hit.id && targetId !== BLOCK.AIR);

  const broke = world.setBlock(hit.x, hit.y, hit.z, BLOCK.AIR);
  check('breaking a block sets it to air', broke && world.getBlock(hit.x, hit.y, hit.z) === BLOCK.AIR);

  const placed = world.setBlock(hit.x, hit.y, hit.z, BLOCK.BRICKS);
  check('placing a block writes the selected type', placed && world.getBlock(hit.x, hit.y, hit.z) === BLOCK.BRICKS);

  // Dirty chunk must be remeshed without throwing.
  let rebuilt = false;
  for (let i = 0; i < 6; i++) {
    world.update(player.position);
    rebuilt = rebuilt || world.meshCount > 16;
  }
  check('edited chunk remeshes without error', rebuilt);

  // Horizontal ray should eventually hit terrain, leaves or a tree trunk.
  const forward = new THREE.Vector3(0, 0, -1);
  const ahead = raycast(world, eye, forward, 6);
  check('horizontal raycast does not throw', ahead === null || typeof ahead.x === 'number');
  if (ahead) {
    check('horizontal hit has a valid face normal', Number.isFinite(ahead.nx + ahead.ny + ahead.nz));
  }
}

// --- 6. Chunk-boundary edits -------------------------------------------------
const edgeX = 16;
const edgeZ = 0;
const edgeGround = terrainHeight(edgeX, edgeZ);
let edgeEditable = false;
for (let i = 0; i < 40; i++) world.update(new THREE.Vector3(edgeX + 0.5, 20, edgeZ + 0.5));
edgeEditable = world.setBlock(edgeX, edgeGround + 1, edgeZ, BLOCK.PLANKS) &&
  world.getBlock(edgeX, edgeGround + 1, edgeZ) === BLOCK.PLANKS;
check('blocks can be placed on a chunk boundary', edgeEditable);

// --- 7. Flying mode ----------------------------------------------------------
player.flying = true;
player.position.set(spawn.x, spawn.y + 4, spawn.z);
player.velocity.set(0, 0, 0);
const flyY = player.position.y;
for (let i = 0; i < 30; i++) player.update(1 / 60, new Set(['Space']));
check('flying rises with Space', player.position.y > flyY + 1, `rise ${(player.position.y - flyY).toFixed(2)}`);
player.flying = false;

// --- 8. Tree density and villages -------------------------------------------
check('tree density was thinned out', TREE_DENSITY > 0 && TREE_DENSITY <= 0.008, `density=${TREE_DENSITY}`);

const village = nearestVillage(0, 0, 1);
check('a village exists near the origin', !!village);
if (village) {
  const dist = Math.hypot(village.cx, village.cz);
  check('starter village sits within sight of spawn', dist <= 75, `distance=${dist.toFixed(1)}`);

  player.flying = true;
  player.position.set(village.cx + 0.5, village.base + 14, village.cz + 0.5);
  player.velocity.set(0, 0, 0);
  let vIt = 0;
  let vPrev = -1;
  while (vIt++ < 500) {
    world.update(player.position);
    const sig = world.chunks.size * 1000 + world.meshCount;
    if (sig === vPrev) break;
    vPrev = sig;
  }

  const { cx, cz, base } = village;
  check('village lookup finds the village', findVillage(cx, cz) === village);
  check('village plaza is cobblestone', world.getBlock(cx, base, cz + 3) === BLOCK.COBBLE);
  check('plaza well holds water',
    world.getBlock(cx, base, cz) === BLOCK.WATER && world.getBlock(cx, base + 1, cz) === BLOCK.WATER);
  check('well has a cobblestone rim', world.getBlock(cx + 1, base + 1, cz) === BLOCK.COBBLE);
  check('well has corner posts and a brick roof',
    world.getBlock(cx + 1, base + 2, cz + 1) === BLOCK.COBBLE && world.getBlock(cx, base + 5, cz) === BLOCK.BRICKS);

  let planks = 0;
  let logs = 0;
  let bricks = 0;
  let paths = 0;
  let stray = 0;
  let firstPlanks = null;
  for (let dx = -18; dx <= 18; dx++) {
    for (let dz = -18; dz <= 18; dz++) {
      if (dx * dx + dz * dz > 18 * 18) continue;
      const wx = cx + dx;
      const wz = cz + dz;
      if (world.getBlock(wx, base, wz) === BLOCK.PATH) paths++;
      for (let y = base + 1; y <= base + 9; y++) {
        const id = world.getBlock(wx, y, wz);
        if (id === BLOCK.PLANKS) {
          planks++;
          if (!firstPlanks) firstPlanks = [wx, y, wz];
        } else if (id === BLOCK.LOG) logs++;
        else if (id === BLOCK.BRICKS) bricks++;
        if (id === BLOCK.LEAVES || (y >= base + 7 && id !== BLOCK.AIR)) stray++;
      }
    }
  }
  check('village houses use planks', planks > 40, `planks=${planks}`);
  check('village houses have log framing', logs > 8, `logs=${logs}`);
  check('village roofs use bricks', bricks > 30, `bricks=${bricks}`);
  check('village houses are linked by dirt paths', paths > 25, `paths=${paths}`);
  check('no tree canopy pokes through the village', stray === 0, `blocks=${stray}`);

  // Ground inside the clearing is flat, solid and clear of hills/trees.
  let flat = true;
  let flatDetail = '';
  for (let a = 0; a < 16 && flat; a++) {
    const ang = (a / 16) * Math.PI * 2;
    for (const r of [6, 12, 20]) {
      const x = Math.round(cx + Math.cos(ang) * r);
      const z = Math.round(cz + Math.sin(ang) * r);
      const top = world.getBlock(x, base, z);
      if (!isSolid(top) || top === BLOCK.WATER || world.getBlock(x, base + 9, z) !== BLOCK.AIR) {
        flat = false;
        flatDetail = `r=${r} x=${x} z=${z} top=${top}`;
        break;
      }
    }
  }
  check('village clearing is flat solid ground above water', flat, flatDetail);

  const outX = cx + VILLAGE_RADIUS + 1;
  const outH = terrainHeight(outX, cz);
  check('terrain outside the clearing is untouched', world.getBlock(outX, outH, cz) !== BLOCK.AIR);

  // Structures span chunk borders cleanly.
  let spanned = 0;
  for (const chunk of world.chunks.values()) {
    const ox = chunk.cx * CHUNK_SIZE;
    const oz = chunk.cz * CHUNK_SIZE;
    if (ox + CHUNK_SIZE <= cx - 18 || ox >= cx + 18) continue;
    if (oz + CHUNK_SIZE <= cz - 18 || oz >= cz + 18) continue;
    let found = false;
    for (let i = 0; i < chunk.blocks.length && !found; i++) {
      const id = chunk.blocks[i];
      if (id !== BLOCK.PLANKS && id !== BLOCK.BRICKS && id !== BLOCK.PATH && id !== BLOCK.LOG) continue;
      if (Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE)) > base) found = true;
    }
    if (found) spanned++;
  }
  check('village spans several chunks', spanned >= 2, `chunks=${spanned}`);

  // Determinism: a fresh world generates the same village blocks.
  const world2 = new World(scene, material, material);
  const player2 = new Player(world2, camera);
  player2.flying = true;
  player2.position.set(cx + 0.5, base + 14, cz + 0.5);
  let fIt = 0;
  let fPrev = -1;
  while (fIt++ < 500) {
    world2.update(player2.position);
    const sig = world2.chunks.size * 1000 + world2.meshCount;
    if (sig === fPrev) break;
    fPrev = sig;
  }
  check('village generation is deterministic',
    !!firstPlanks &&
    world2.getBlock(cx, base + 5, cz) === BLOCK.BRICKS &&
    world2.getBlock(firstPlanks[0], firstPlanks[1], firstPlanks[2]) === BLOCK.PLANKS);
}

// --- 9. Nether and End dimensions -------------------------------------------
const noKeys = new Set();

check('portal rules route Overworld <-> Nether and End',
  portalTarget('overworld', BLOCK.PORTAL) === 'nether' &&
  portalTarget('nether', BLOCK.PORTAL) === 'overworld' &&
  portalTarget('overworld', BLOCK.END_PORTAL) === 'end' &&
  portalTarget('end', BLOCK.END_PORTAL) === 'overworld' &&
  portalTarget('end', BLOCK.PORTAL) === null);
check('dimension palettes are distinct',
  new Set(Object.values(DIMENSION_INFO).map((d) => d.sky)).size === 3 &&
  Object.values(DIMENSION_INFO).every((d) => d.label && d.fogNear > 0));
check('netherrack/end stone/obsidian are solid; lava and portals are not',
  isSolid(BLOCK.NETHERRACK) && isSolid(BLOCK.SOUL_SAND) && isSolid(BLOCK.END_STONE) &&
  isSolid(BLOCK.GLOWSTONE) && isSolid(BLOCK.OBSIDIAN) && !isSolid(BLOCK.LAVA) &&
  !isSolid(BLOCK.PORTAL) && !isSolid(BLOCK.END_PORTAL));

const nether = new World(scene, material, material, 'nether');
const netherPlayer = new Player(nether, camera);
netherPlayer.findSpawn();
settle(nether, netherPlayer);
check('nether spawn is on the plaza floor opening onto empty air',
  nether.getBlock(-1, 23, 0) === BLOCK.NETHERRACK &&
  nether.getBlock(-1, 24, 0) === BLOCK.AIR &&
  Math.abs(netherPlayer.position.y - NETHER_SPAWN_Y) < 0.001);
check('nether dimension streams and meshes chunks',
  nether.chunks.size >= 25 && nether.meshCount >= 16,
  `chunks=${nether.chunks.size} meshes=${nether.meshCount}`);
check('nether return portal is an obsidian frame with glowstone caps',
  nether.getBlock(-2, 23, -3) === BLOCK.OBSIDIAN && nether.getBlock(1, 27, -3) === BLOCK.OBSIDIAN &&
  nether.getBlock(-2, 28, -3) === BLOCK.GLOWSTONE && nether.getBlock(1, 28, -3) === BLOCK.GLOWSTONE);
check('nether portal blocks fill the frame interior',
  nether.getBlock(-1, 24, -3) === BLOCK.PORTAL && nether.getBlock(0, 26, -3) === BLOCK.PORTAL &&
  nether.getBlock(0, 28, -3) === BLOCK.OBSIDIAN && nether.getBlock(0, 27, -3) === BLOCK.AIR);

let nNetherrack = 0, nLava = 0, nGlow = 0, nSoul = 0, nAir = 0, nBedrockTop = 0, nOverworldBlock = 0;
for (const chunk of nether.chunks.values()) {
  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let k = 0; k < CHUNK_SIZE * CHUNK_SIZE; k++) {
      const id = chunk.blocks[y * 256 + k];
      if (id === BLOCK.NETHERRACK) nNetherrack++;
      else if (id === BLOCK.LAVA) nLava++;
      else if (id === BLOCK.GLOWSTONE) nGlow++;
      else if (id === BLOCK.SOUL_SAND) nSoul++;
      else if (id === BLOCK.AIR) nAir++;
      else if (id === BLOCK.GRASS || id === BLOCK.WATER || id === BLOCK.LEAVES || id === BLOCK.LOG) nOverworldBlock++;
      if (y === CHUNK_HEIGHT - 1 && id === BLOCK.BEDROCK) nBedrockTop++;
    }
  }
}
check('nether has lava seas, glowstone and open cavern air',
  nLava > 200 && nGlow > 20 && nAir > 5000,
  `lava=${nLava} glow=${nGlow} air=${nAir}`);
check('nether is solid netherrack caverns under a full bedrock lid',
  nNetherrack > 500000 && nBedrockTop === nether.chunks.size * 256,
  `netherrack=${nNetherrack} air=${nAir} lid=${nBedrockTop}/${nether.chunks.size * 256}`);
check('nether contains soul sand patches and no overworld blocks',
  nSoul > 50 && nOverworldBlock === 0, `soul=${nSoul} overworld=${nOverworldBlock}`);

const netherKeys = new Set();
for (let i = 0; i < 120; i++) netherPlayer.update(1 / 60, netherKeys);
check('player lands on the nether plaza floor',
  netherPlayer.onGround && Math.abs(netherPlayer.position.y - 24) < 0.05,
  `y=${netherPlayer.position.y.toFixed(3)} onGround=${netherPlayer.onGround}`);

const end = new World(scene, material, material, 'end');
const endPlayer = new Player(end, camera);
endPlayer.findSpawn();
settle(end, endPlayer);
check('end spawn is on the central island shelf',
  end.getBlock(0, 23, 6) === BLOCK.END_STONE && end.getBlock(0, 24, 6) === BLOCK.AIR &&
  Math.abs(endPlayer.position.y - END_SPAWN_Y) < 0.001);
check('end dimension streams and meshes chunks',
  end.chunks.size >= 25 && end.meshCount >= 16,
  `chunks=${end.chunks.size} meshes=${end.meshCount}`);
check('end exit portal is a 3x3 end portal basin set in bedrock',
  end.getBlock(0, 24, 0) === BLOCK.END_PORTAL && end.getBlock(-1, 24, 1) === BLOCK.END_PORTAL &&
  end.getBlock(1, 24, -1) === BLOCK.END_PORTAL && end.getBlock(0, 23, 0) === BLOCK.BEDROCK &&
  end.getBlock(2, 23, 2) === BLOCK.BEDROCK && end.getBlock(2, 24, 0) === BLOCK.AIR);
check('end exit portal has obsidian posts with glowstone tops',
  end.getBlock(-2, 24, -2) === BLOCK.OBSIDIAN && end.getBlock(2, 26, 2) === BLOCK.OBSIDIAN &&
  end.getBlock(-2, 27, -2) === BLOCK.GLOWSTONE);

let nEndStone = 0, nEndObsidian = 0, nEndGlow = 0, nEndAir = 0, nEndWater = 0;
for (const chunk of end.chunks.values()) {
  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let k = 0; k < CHUNK_SIZE * CHUNK_SIZE; k++) {
      const id = chunk.blocks[y * 256 + k];
      if (id === BLOCK.END_STONE) nEndStone++;
      else if (id === BLOCK.OBSIDIAN) nEndObsidian++;
      else if (id === BLOCK.GLOWSTONE) nEndGlow++;
      else if (id === BLOCK.AIR) nEndAir++;
      else if (id === BLOCK.WATER) nEndWater++;
    }
  }
}
check('end island is built from end stone over the void',
  nEndStone > 2000 && nEndAir > 10000 && nEndWater === 0,
  `endstone=${nEndStone} air=${nEndAir} water=${nEndWater}`);
check('end has obsidian pillars with glowstone caps', nEndObsidian >= 12 && nEndGlow >= 3,
  `obsidian=${nEndObsidian} glow=${nEndGlow}`);
check('the void around and below the end island is empty',
  end.getBlock(0, 0, 0) === BLOCK.AIR && end.getBlock(0, 1, 0) === BLOCK.AIR &&
  end.getBlock(60, 23, 0) === BLOCK.AIR);

// Falling off the island into the void respawns the player on the island.
endPlayer.position.set(60.5, 30, 60.5);
endPlayer.velocity.set(0, 0, 0);
for (let i = 0; i < 200; i++) endPlayer.update(1 / 60, noKeys);
check('falling into the end void respawns on the island',
  Math.abs(endPlayer.position.y - END_SPAWN_Y) < 0.05 && endPlayer.position.z > 5,
  `y=${endPlayer.position.y.toFixed(2)} z=${endPlayer.position.z.toFixed(2)}`);

// Overworld portal sanctuary.
const sanctuary = getPortalSanctuary();
check('overworld portal sanctuary exists on dry land', !!sanctuary && sanctuary.base > WATER_LEVEL);
if (sanctuary) {
  const { cx, cz, base } = sanctuary;
  const world3 = new World(scene, material, material);
  const player3 = new Player(world3, camera);
  player3.flying = true;
  player3.position.set(cx + 0.5, base + 14, cz + 0.5);
  settle(world3, player3);
  check('sanctuary nether portal is an obsidian frame with portal blocks',
    world3.getBlock(cx - 8, base, cz - 3) === BLOCK.OBSIDIAN &&
    world3.getBlock(cx - 7, base + 1, cz - 3) === BLOCK.PORTAL &&
    world3.getBlock(cx - 6, base + 3, cz - 3) === BLOCK.PORTAL &&
    world3.getBlock(cx - 5, base + 5, cz - 3) === BLOCK.GLOWSTONE &&
    world3.getBlock(cx - 7, base + 5, cz - 3) === BLOCK.OBSIDIAN);
  check('sanctuary end portal is a bedrock basin with end portal blocks',
    world3.getBlock(cx + 6, base, cz) === BLOCK.BEDROCK &&
    world3.getBlock(cx + 6, base + 1, cz) === BLOCK.END_PORTAL &&
    world3.getBlock(cx + 7, base + 1, cz - 1) === BLOCK.END_PORTAL &&
    world3.getBlock(cx + 8, base + 4, cz + 2) === BLOCK.GLOWSTONE);
  check('sanctuary clearing is flat, open above and linked by a path',
    world3.getBlock(cx, base, cz) === BLOCK.PATH &&
    world3.getBlock(cx - 6, base, cz + 2) === BLOCK.GRASS &&
    world3.getBlock(cx - 6, base + 11, cz + 2) === BLOCK.AIR &&
    world3.getBlock(cx, base + 12, cz) === BLOCK.AIR);
  check('villages and sanctuary do not overlap',
    (() => {
      const v = nearestVillage(cx, cz, 1);
      return !v || Math.hypot(cx - v.cx, cz - v.cz) >= VILLAGE_RADIUS + 11;
    })());

  // Arrival points are safe standable spots in every dimension.
  check('arrival points land the player on solid ground in open air',
    nether.getBlock(-1, 24, 0) === BLOCK.AIR && nether.getBlock(-1, 23, 0) === BLOCK.NETHERRACK &&
    end.getBlock(0, 24, 6) === BLOCK.AIR && end.getBlock(0, 23, 6) === BLOCK.END_STONE &&
    world3.getBlock(cx - 7, base + 1, cz - 1) === BLOCK.AIR && world3.getBlock(cx - 7, base, cz - 1) === BLOCK.PATH &&
    world3.getBlock(cx + 6, base + 1, cz + 4) === BLOCK.AIR &&
    dimensionArrival('overworld', 'nether', sanctuary).x === cx - 6.5 &&
    dimensionArrival('overworld', 'end', sanctuary).z === cz + 4.5);
}

check('world height constant sane', CHUNK_HEIGHT === 48);

// --- 10. Day/night cycle ------------------------------------------------------
check('clock formats the time of day',
  clockString(0) === '06:00' && clockString(0.25) === '12:00' && clockString(0.5) === '18:00' && clockString(0.75) === '00:00',
  `${clockString(0)} ${clockString(0.25)} ${clockString(0.5)} ${clockString(0.75)}`);
check('night runs from sunset to sunrise',
  !isNight(0.1) && !isNight(0.49) && isNight(0.5) && isNight(0.8) && isNight(0.99) && !isNight(0.0));
check('time wraps around the 24h cycle', wrapTime(-0.1) > 0.89 && wrapTime(1.25) === 0.25 && DAY_CYCLE_SECONDS === 20 * 60,
  `DAY_CYCLE_SECONDS=${DAY_CYCLE_SECONDS}`);
check('lighting is bright at noon and dark at midnight',
  lightLevel(0.25) > 0.95 && lightLevel(0.75) < 0.35 && lightLevel(0.26) > lightLevel(0.75),
  `noon=${lightLevel(0.25)} midnight=${lightLevel(0.75)}`);
const dayPal = skyPalette(0.25);
const nightPal = skyPalette(0.75);
check('sky palette changes from day to night and reveals stars',
  dayPal.background !== nightPal.background && dayPal.tint !== nightPal.tint && dayPal.stars === 0 && nightPal.stars > 0.5,
  `header=${JSON.stringify({ day: dayPal, night: nightPal })}`);
check('sleep is only allowed in the Overworld at night',
  sleepOutcome({ time: 0.25, dimension: 'overworld' }).ok === false &&
  sleepOutcome({ time: 0.75, dimension: 'nether' }).ok === false &&
  sleepOutcome({ time: 0.75, dimension: 'overworld' }).ok === true &&
  sleepOutcome({ time: 0.75, dimension: 'overworld' }).morningTime === MORNING_TIME &&
  !isNight(MORNING_TIME));

// --- 11. Beds -----------------------------------------------------------------
check('bed block is defined and solid',
  !!BLOCK_DEFS[BLOCK.BED] && BLOCK_DEFS[BLOCK.BED].name === 'Bed' && isSolid(BLOCK.BED),
  `name=${BLOCK_DEFS[BLOCK.BED] && BLOCK_DEFS[BLOCK.BED].name}`);
if (village) {
  const { cx, cz, base } = village;
  let beds = 0;
  for (let dx = -18; dx <= 18; dx++) {
    for (let dz = -18; dz <= 18; dz++) {
      if (dx * dx + dz * dz > 18 * 18) continue;
      for (let y = base + 1; y <= base + 3; y++) {
        if (world.getBlock(cx + dx, y, cz + dz) === BLOCK.BED) beds++;
      }
    }
  }
  check('village houses contain beds', beds >= 4, `beds=${beds}`);
}

// --- 12. Hostile monsters -----------------------------------------------------
check('monster roster includes zombies, skeletons, spiders and creepers',
  HOSTILE_TYPES.length === 4 && ['zombie', 'skeleton', 'spider', 'creeper'].every((t) => !!MOB_TYPES[t]),
  HOSTILE_TYPES.join(','));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Choose a standable plaza strip so chasing mobs have open ground.
function findPlazaRun(w, cx, cz, base, len = 4) {
  for (let r = 2; r <= 12; r++) {
    for (let a = 0; a < 32; a++) {
      const ang = (a / 32) * Math.PI * 2;
      const x = Math.floor(cx + Math.cos(ang) * r);
      const z = Math.floor(cz + Math.sin(ang) * r);
      let ok = true;
      for (let k = 0; k < len; k++) {
        if (!isSolid(w.getBlock(x + k, base, z)) || w.getBlock(x + k, base + 1, z) !== BLOCK.AIR || w.getBlock(x + k, base + 2, z) !== BLOCK.AIR) {
          ok = false;
          break;
        }
      }
      if (ok) return { x, z };
    }
  }
  return null;
}

if (village) {
  const { cx, cz, base } = village;
  const mobGroup = new THREE.Group();
  const mobs = new MobManager(mobGroup, { maxMobs: 3, spawnInterval: 0.4, rng: rng(7) });
  const mobPlayer = new Player(world, camera);
  mobPlayer.position.set(cx + 2.5, base + 1.02, cz + 0.5);
  mobPlayer.velocity.set(0, 0, 0);

  mobs.update(0.1, { world, player: mobPlayer, night: true, dimension: 'overworld', playing: true });
  check('monsters spawn in the Overworld at night',
    mobs.count >= 1 && mobs.mobs.every((m) => !!MOB_TYPES[m.type]),
    `count=${mobs.count} types=${mobs.mobs.map((m) => m.type).join(',')}`);

  mobs.update(0.1, { world, player: mobPlayer, night: false, dimension: 'overworld', playing: true });
  check('monsters despawn at dawn', mobs.count === 0 && mobGroup.children.length === 0, `count=${mobs.count}`);

  const netherMobs = new MobManager(new THREE.Group(), { rng: rng(11) });
  netherMobs.update(1.5, { world, player: mobPlayer, night: true, dimension: 'nether', playing: true });
  check('monsters do not spawn in the Nether', netherMobs.count === 0);

  const run = findPlazaRun(world, cx, cz, base, 4);
  check('found open plaza ground for monster AI checks', !!run);
  if (run) {
    const pz = new Player(world, camera);
    pz.position.set(run.x + 0.5, base + 1.02, run.z + 0.5);
    pz.velocity.set(0, 0, 0);

    mobs.clear();
    mobs.maxMobs = 1;
    mobs.nightStarted = true;
    mobs.spawnTimer = 999;
    const zombie = mobs.spawn('zombie', run.x + 3.5, base + 1.02, run.z + 0.5);
    check('zombies spawn with full health', !!zombie && zombie.health === MOB_TYPES.zombie.hp);

    const startX = zombie.position.x;
    const before = pz.health;
    for (let i = 0; i < 600 && pz.health >= before; i++) {
      mobs.update(1 / 60, { world, player: pz, night: true, dimension: 'overworld', playing: true });
    }
    check('zombies chase the player', zombie.position.x < startX - 0.5, `x=${zombie.position.x.toFixed(2)} start=${startX}`);
    check('zombies damage the player in melee', pz.health < before, `health=${pz.health}`);

    const origin = new THREE.Vector3(pz.position.x, pz.position.y + EYE_HEIGHT, pz.position.z);
    const center = new THREE.Vector3(zombie.position.x, zombie.position.y + 0.9, zombie.position.z);
    const toMob = center.clone().sub(origin);
    const hpBefore = zombie.health;
    const hit = mobs.attack(origin, toMob.clone().normalize(), toMob.length() + 1, 7);
    check('player attacks damage monsters',
      !!hit && hit.mob === zombie && zombie.health === hpBefore - 7 && zombie.hurtTime > 0,
      `health=${zombie.health} hit=${JSON.stringify(hit && { health: hit.health, killed: hit.killed })}`);

    let killed = false;
    for (let i = 0; i < 3 && !killed; i++) {
      const c2 = new THREE.Vector3(zombie.position.x, zombie.position.y + 0.9, zombie.position.z);
      const d2 = c2.sub(origin);
      const len2 = d2.length();
      const res = mobs.attack(origin, d2.normalize(), len2 + 1, 7);
      if (res && res.killed) killed = true;
    }
    check('monsters die when health runs out and drop from the world',
      killed && !mobs.mobs.includes(zombie) && mobs.kills === 1 && !mobGroup.children.includes(zombie.mesh),
      `kills=${mobs.kills} left=${mobs.count}`);

    pz.health = pz.maxHealth;
    pz.dead = false;
    const creeper = mobs.spawn('creeper', run.x + 1.5, base + 1.02, run.z + 0.5);
    for (let i = 0; i < 200 && creeper && !creeper.exploded; i++) {
      mobs.update(1 / 60, { world, player: pz, night: true, dimension: 'overworld', playing: true });
    }
    check('creepers explode after damaging the player and are removed',
      !!creeper && creeper.exploded === true && pz.health < pz.maxHealth && !mobs.mobs.includes(creeper),
      `exploded=${creeper && creeper.exploded} hp=${pz.health} left=${mobs.count}`);

    mobs.spawn('spider', run.x + 0.5, base + 1.02, run.z + 0.5);
    const morning = sleepOutcome({ time: 0.75, dimension: 'overworld' }).morningTime;
    mobs.update(0.1, { world, player: pz, night: isNight(morning), dimension: 'overworld', playing: true });
    check('sleeping until morning clears all monsters', mobs.count === 0 && !isNight(morning));
  }
}

// --- 13. Player health --------------------------------------------------------
const hp = new Player(world, camera);
hp.findSpawn();
check('player starts at full health', hp.health === 20 && hp.maxHealth === 20 && !hp.dead);
check('damage reduces health and starts healing delay', hp.damage(5) && hp.health === 15 && hp.hurtTime > 0);
for (let i = 0; i < 600; i++) hp.update(1 / 60, new Set());
check('health regenerates once out of danger', hp.health > 15 && hp.health <= hp.maxHealth, `health=${hp.health}`);
hp.damage(100);
check('lethal damage kills the player', hp.health === 0 && hp.dead === true);
hp.respawnAtSpawn();
check('respawn restores full health at the spawn point',
  hp.health === hp.maxHealth && !hp.dead && hp.position.distanceTo(spawn) < 1,
  `health=${hp.health} dist=${hp.position.distanceTo(spawn).toFixed(2)}`);

// --- 13. Inventory and 2x2 crafting ---------------------------------------------
check('crafting table block is defined and solid',
  !!BLOCK_DEFS[BLOCK.CRAFTING_TABLE] && BLOCK_DEFS[BLOCK.CRAFTING_TABLE].name === 'Crafting Table' &&
  isSolid(BLOCK.CRAFTING_TABLE) && BLOCK_DEFS[BLOCK.CRAFTING_TABLE].top !== undefined,
  `name=${BLOCK_DEFS[BLOCK.CRAFTING_TABLE] && BLOCK_DEFS[BLOCK.CRAFTING_TABLE].name}`);

check('inventory has 9 hotbar + 27 storage slots and 64 max stack',
  HOTBAR_SIZE === 9 && STORAGE_SIZE === 27 && MAX_STACK === 64 &&
  new Inventory().slots.length === 36 && itemDef(ITEM.STICK).name === 'Sticks',
  `slots=${new Inventory().slots.length} max=${MAX_STACK}`);

const invStack = new Inventory();
const leftOver = invStack.add(BLOCK.LOG, 70);
check('block pickups stack to 64 and overflow to the next slot',
  leftOver === 0 && invStack.slots[0].id === BLOCK.LOG && invStack.slots[0].count === 64 &&
  invStack.slots[1].id === BLOCK.LOG && invStack.slots[1].count === 6 &&
  itemIdForBlock(BLOCK.LOG) === BLOCK.LOG && itemIdForBlock(BLOCK.BEDROCK) === null,
  `slot0=${invStack.slots[0].count} slot1=${invStack.slots[1].count}`);

check('starter recipes are defined: log->4 planks, 4 planks->table, 2 planks->4 sticks',
  RECIPES.length === 3 &&
  RECIPES.some((r) => r.inputs[BLOCK.LOG] === 1 && r.output.id === BLOCK.PLANKS && r.output.count === 4) &&
  RECIPES.some((r) => r.inputs[BLOCK.PLANKS] === 4 && r.output.id === BLOCK.CRAFTING_TABLE && r.output.count === 1) &&
  RECIPES.some((r) => r.inputs[BLOCK.PLANKS] === 2 && r.output.id === ITEM.STICK && r.output.count === 4),
  `recipes=${RECIPES.length}`);

const logGrid = [{ id: BLOCK.LOG, count: 1 }, null, null, null];
const outLog = gridOutput(logGrid);
const plankGrid = [
  { id: BLOCK.PLANKS, count: 1 }, { id: BLOCK.PLANKS, count: 1 },
  { id: BLOCK.PLANKS, count: 1 }, { id: BLOCK.PLANKS, count: 1 },
];
const outTable = gridOutput(plankGrid);
const stickGrid = [{ id: BLOCK.PLANKS, count: 1 }, { id: BLOCK.PLANKS, count: 1 }, null, null];
const outSticks = gridOutput(stickGrid);
check('2x2 crafting grid matches the three shapeless starter recipes',
  outLog && outLog.id === BLOCK.PLANKS && outLog.count === 4 &&
  outTable && outTable.id === BLOCK.CRAFTING_TABLE && outTable.count === 1 &&
  outSticks && outSticks.id === ITEM.STICK && outSticks.count === 4 &&
  gridOutput([null, null, null, null]) === null,
  `log=${outLog && outLog.id + 'x' + outLog.count} table=${outTable && outTable.id + 'x' + outTable.count} sticks=${outSticks && outSticks.id + 'x' + outSticks.count}`);

const invCraft = new Inventory();
invCraft.craft[0] = { id: BLOCK.LOG, count: 1 };
let cursor = craftOutput(invCraft, null);
check('taking the crafting output consumes ingredients into the cursor',
  cursor && cursor.id === BLOCK.PLANKS && cursor.count === 4 &&
  invCraft.craft.every((s) => s === null),
  `cursor=${cursor && cursor.id + 'x' + cursor.count}`);
invCraft.craft[0] = { id: BLOCK.PLANKS, count: 1 };
invCraft.craft[1] = { id: BLOCK.PLANKS, count: 1 };
invCraft.craft[2] = { id: BLOCK.PLANKS, count: 1 };
invCraft.craft[3] = { id: BLOCK.PLANKS, count: 1 };
const blocked = craftOutput(invCraft, { id: ITEM.STICK, count: 2 });
const gridIntact = invCraft.craft.every((s) => s && s.id === BLOCK.PLANKS && s.count === 1);
cursor = craftOutput(invCraft, null);
check('4 planks craft a table and a different held item blocks crafting',
  blocked && blocked.id === ITEM.STICK && blocked.count === 2 && gridIntact &&
  cursor && cursor.id === BLOCK.CRAFTING_TABLE && cursor.count === 1 &&
  invCraft.craft.every((s) => s === null),
  `cursor=${cursor && cursor.id + 'x' + cursor.count}`);

const overInv = new Inventory();
overInv.craft[0] = { id: BLOCK.PLANKS, count: 10 };
const overOut = craftOutput(overInv, null);
check('crafting consumes only the needed items from an over-stacked grid slot',
  overOut && overOut.id === BLOCK.CRAFTING_TABLE && overOut.count === 1 &&
  overInv.craft[0] && overInv.craft[0].id === BLOCK.PLANKS && overInv.craft[0].count === 6,
  `left=${overInv.craft[0] && overInv.craft[0].count}`);

const merge = applySlotClick({ id: BLOCK.DIRT, count: 60 }, { id: BLOCK.DIRT, count: 10 }, false);
const split = applySlotClick({ id: BLOCK.DIRT, count: 10 }, null, true);
check('slot clicks merge stacks up to 64 and right-click splits half',
  merge.slot.count === 64 && merge.cursor.count === 6 &&
  split.slot && split.slot.count === 5 && split.cursor && split.cursor.count === 5,
  `merge=${merge.slot.count}/${merge.cursor.count} split=${split.slot && split.slot.count}/${split.cursor && split.cursor.count}`);

const looseInv = new Inventory();
for (let i = 0; i < 35; i++) looseInv.slots[i] = { id: BLOCK.STONE, count: 64 };
looseInv.slots[35] = { id: BLOCK.DIRT, count: 60 };
const looseLeft = returnLooseItems(looseInv, { id: BLOCK.DIRT, count: 10 });
check('closing the inventory returns loose cursor leftovers safely',
  looseLeft === 6 && looseInv.slots[35].id === BLOCK.DIRT && looseInv.slots[35].count === 64,
  `left=${looseLeft} slot35=${looseInv.slots[35].count}`);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll voxel smoke checks passed.');


// By Benson Moses I
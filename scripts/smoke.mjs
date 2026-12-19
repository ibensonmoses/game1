// Headless smoke test for the voxel game logic (no DOM / WebGL needed).
// Run with: npm test

import * as THREE from 'three';
import { World, terrainHeight, nearestVillage, findVillage, TREE_DENSITY, VILLAGE_RADIUS } from '../src/world.js';
import { Player, raycast, EYE_HEIGHT } from '../src/player.js';
import { BLOCK, isSolid } from '../src/blocks.js';
import { CHUNK_HEIGHT, CHUNK_SIZE, WATER_LEVEL } from '../src/constants.js';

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
  check('starter village sits within sight of spawn', dist <= 70, `distance=${dist.toFixed(1)}`);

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

check('world height constant sane', CHUNK_HEIGHT === 48);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll voxel smoke checks passed.');

import * as THREE from 'three';
import './style.css';
import {
  createAtlas,
  BLOCK,
  BLOCK_DEFS,
  HOTBAR_BLOCKS,
  TILE_SIZE,
  ATLAS_COLS,
} from './blocks.js';
import { World, nearestVillage, findVillage } from './world.js';
import { Player, raycast, EYE_HEIGHT } from './player.js';
import { CHUNK_HEIGHT, RENDER_RADIUS, CHUNK_SIZE, DATA_RADIUS } from './constants.js';

// ---------------------------------------------------------------------------
// Renderer, scene, camera
// ---------------------------------------------------------------------------

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);

const SKY_COLOR = new THREE.Color(0x86c5f0);
const WATER_FOG_COLOR = new THREE.Color(0x1a4f80);
const FOG_NEAR = 46;
const FOG_FAR = RENDER_RADIUS * CHUNK_SIZE - 3;

const scene = new THREE.Scene();
scene.background = SKY_COLOR.clone();
scene.fog = new THREE.Fog(SKY_COLOR.clone(), FOG_NEAR, FOG_FAR);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 400);
camera.rotation.order = 'YXZ';

const atlas = createAtlas();
const world = new World(scene, atlas.opaqueMaterial, atlas.waterMaterial);
const player = new Player(world, camera);
player.findSpawn();

// `?village` drops the player just east of the nearest village plaza for a quick tour.
if (new URLSearchParams(window.location.search).has('village')) {
  const village = nearestVillage(0, 0, 1);
  if (village) {
    player.position.set(village.cx + 2.5, village.base + 1.02, village.cz + 0.5);
    player.velocity.set(0, 0, 0);
    player.yaw = Math.PI / 2; // look west across the plaza and its well
    player.pitch = -0.06;
  }
}

// ---------------------------------------------------------------------------
// HUD: hotbar, stats, overlay
// ---------------------------------------------------------------------------

const hotbarEl = document.getElementById('hotbar');
const blockNameEl = document.getElementById('blockname');
const statsEl = document.getElementById('stats');
const overlayEl = document.getElementById('overlay');
const playBtn = document.getElementById('play');
const loadingEl = document.getElementById('loading');
const underwaterEl = document.getElementById('underwater');

let selectedIndex = 0;

const slots = HOTBAR_BLOCKS.map((id, i) => {
  const slot = document.createElement('div');
  slot.className = 'slot';

  const icon = document.createElement('canvas');
  icon.className = 'icon';
  icon.width = 48;
  icon.height = 48;
  const g = icon.getContext('2d');
  g.imageSmoothingEnabled = false;
  const tile = BLOCK_DEFS[id].side;
  const tc = tile % ATLAS_COLS;
  const tr = Math.floor(tile / ATLAS_COLS);
  g.drawImage(atlas.canvas, tc * TILE_SIZE, tr * TILE_SIZE, TILE_SIZE, TILE_SIZE, 0, 0, 48, 48);

  const num = document.createElement('span');
  num.textContent = String(i + 1);
  slot.append(icon, num);
  slot.addEventListener('click', (e) => {
    e.stopPropagation();
    selectSlot(i);
  });
  hotbarEl.append(slot);
  return slot;
});

function selectSlot(index) {
  const total = HOTBAR_BLOCKS.length;
  selectedIndex = ((index % total) + total) % total;
  slots.forEach((slot, i) => slot.classList.toggle('selected', i === selectedIndex));
  blockNameEl.textContent = BLOCK_DEFS[HOTBAR_BLOCKS[selectedIndex]].name;
}
selectSlot(0);

// ---------------------------------------------------------------------------
// Input & pointer lock
// ---------------------------------------------------------------------------

const keys = new Set();
let locked = false;
let holdLeft = false;
let holdRight = false;
let breakTimer = 0;
let placeTimer = 0;

function requestLock() {
  try {
    const result = canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* ignore: user can click again */
  }
}

canvas.addEventListener('click', () => {
  if (!locked) requestLock();
});
playBtn.addEventListener('click', requestLock);

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  overlayEl.classList.toggle('hidden', locked);
  if (!locked) {
    keys.clear();
    holdLeft = false;
    holdRight = false;
  }
});

document.addEventListener('pointerlockerror', () => {
  loadingEl.textContent = 'Pointer lock was blocked — click again to continue.';
});

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;

  if (e.code === 'KeyF' && locked) {
    player.flying = !player.flying;
    player.velocity.y = 0;
    player.onGround = false;
  }
  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.slice(5));
    if (n >= 1 && n <= 9) selectSlot(n - 1);
  }
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  holdLeft = false;
  holdRight = false;
});

document.addEventListener('mousemove', (e) => {
  if (!locked) return;
  player.yaw -= e.movementX * 0.0023;
  player.pitch -= e.movementY * 0.0023;
  const limit = Math.PI / 2 - 0.01;
  player.pitch = Math.max(-limit, Math.min(limit, player.pitch));
});

document.addEventListener('mousedown', (e) => {
  if (!locked) return;
  if (e.button === 0) {
    holdLeft = true;
    doBreak();
    breakTimer = 0.22;
  } else if (e.button === 2) {
    holdRight = true;
    doPlace();
    placeTimer = 0.25;
  }
});

document.addEventListener('mouseup', (e) => {
  if (e.button === 0) holdLeft = false;
  if (e.button === 2) holdRight = false;
});

document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener(
  'wheel',
  (e) => {
    if (!locked) return;
    selectSlot(selectedIndex + (e.deltaY > 0 ? 1 : -1));
  },
  { passive: true },
);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// ---------------------------------------------------------------------------
// Block targeting, breaking and placing
// ---------------------------------------------------------------------------

const lookDir = new THREE.Vector3();
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0x0d0d0d, transparent: true, opacity: 0.7 }),
);
highlight.visible = false;
highlight.matrixAutoUpdate = false;
scene.add(highlight);

function getTarget() {
  camera.getWorldDirection(lookDir);
  return raycast(world, camera.position, lookDir, 6);
}

function doBreak() {
  const target = getTarget();
  if (!target) return false;
  if (target.id === BLOCK.BEDROCK) return false;
  return world.setBlock(target.x, target.y, target.z, BLOCK.AIR);
}

function doPlace() {
  const target = getTarget();
  if (!target) return false;
  const x = target.x + target.nx;
  const y = target.y + target.ny;
  const z = target.z + target.nz;
  if (y < 0 || y >= CHUNK_HEIGHT) return false;

  const existing = world.getBlock(x, y, z);
  if (existing !== BLOCK.AIR && existing !== BLOCK.WATER) return false;

  const p = player.position;
  const overlaps =
    x + 1 > p.x - 0.3 && x < p.x + 0.3 &&
    z + 1 > p.z - 0.3 && z < p.z + 0.3 &&
    y + 1 > p.y && y < p.y + 1.8;
  if (overlaps) return false;

  return world.setBlock(x, y, z, HOTBAR_BLOCKS[selectedIndex]);
}

// ---------------------------------------------------------------------------
// Underwater fog / tint
// ---------------------------------------------------------------------------

let underwater = false;

function updateUnderwater() {
  const headX = Math.floor(camera.position.x);
  const headY = Math.floor(camera.position.y);
  const headZ = Math.floor(camera.position.z);
  const isUnder = world.getBlock(headX, headY, headZ) === BLOCK.WATER;
  if (isUnder === underwater) return;
  underwater = isUnder;

  if (isUnder) {
    scene.background = WATER_FOG_COLOR.clone();
    scene.fog.color.copy(WATER_FOG_COLOR);
    scene.fog.near = 0.1;
    scene.fog.far = 16;
  } else {
    scene.background = SKY_COLOR.clone();
    scene.fog.color.copy(SKY_COLOR);
    scene.fog.near = FOG_NEAR;
    scene.fog.far = FOG_FAR;
  }
  underwaterEl.classList.toggle('active', isUnder);
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

const clock = new THREE.Clock();
let fpsAcc = 0;
let fpsFrames = 0;
let fps = 0;
let hudAcc = 0;
let loadingDone = false;
const TOTAL_CHUNKS = Math.round(Math.PI * (RENDER_RADIUS + 0.5) * (RENDER_RADIUS + 0.5));

function updateHud(dt) {
  fpsAcc += dt;
  fpsFrames++;
  hudAcc += dt;

  if (fpsAcc >= 0.5) {
    fps = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
  }

  if (hudAcc < 0.2) return;
  hudAcc = 0;

  const p = player.position;
  const yawDeg = (((-player.yaw * 180) / Math.PI) % 360 + 360) % 360;
  statsEl.textContent =
    `${fps} fps · XYZ ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)} · yaw ${yawDeg.toFixed(0)}°` +
    `${player.flying ? ' · flying' : player.inWater ? ' · swimming' : ''}` +
    ` · chunks ${world.meshCount}/${TOTAL_CHUNKS}`;

  if (!loadingDone) {
    const meshed = world.meshCount;
    if (meshed >= TOTAL_CHUNKS * 0.9) {
      loadingDone = true;
      loadingEl.textContent = 'World ready — click to play';
      loadingEl.classList.add('done');
    } else {
      loadingEl.textContent = `Generating terrain… ${Math.min(100, Math.round((meshed / TOTAL_CHUNKS) * 100))}%`;
    }
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1);

  if (locked) {
    if (holdLeft) {
      breakTimer -= dt;
      if (breakTimer <= 0) {
        doBreak();
        breakTimer = 0.2;
      }
    }
    if (holdRight) {
      placeTimer -= dt;
      if (placeTimer <= 0) {
        doPlace();
        placeTimer = 0.25;
      }
    }
    player.update(dt, keys);
  }

  world.update(player.position);

  camera.position.set(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  camera.updateMatrixWorld();

  updateUnderwater();

  const target = locked ? getTarget() : null;
  if (target) {
    highlight.visible = true;
    highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    highlight.updateMatrix();
  } else {
    highlight.visible = false;
  }

  renderer.render(scene, camera);
  updateHud(dt);
}

frame();

// Debug / automation hooks (used by browser checks).
window.__voxel = {
  THREE,
  scene,
  camera,
  renderer,
  world,
  player,
  keys,
  nearestVillage,
  findVillage,
  select: selectSlot,
  breakBlock: doBreak,
  placeBlock: doPlace,
  getTarget,
  get selectedBlock() {
    return { index: selectedIndex, id: HOTBAR_BLOCKS[selectedIndex], name: BLOCK_DEFS[HOTBAR_BLOCKS[selectedIndex]].name };
  },
  get locked() {
    return locked;
  },
};

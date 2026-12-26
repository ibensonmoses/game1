import * as THREE from 'three';
import './style.css';
import {
  createAtlas,
  BLOCK,
  BLOCK_DEFS,
  TILE_SIZE,
  ATLAS_COLS,
  isSolid,
} from './blocks.js';
import {
  Inventory,
  ITEM,
  HOTBAR_SIZE,
  STORAGE_SIZE,
  CRAFT_GRID_SIZE,
  RECIPES,
  itemDef,
  itemIdForBlock,
  applySlotClick,
  craftOutput,
  gridOutput,
  returnLooseItems,
} from './inventory.js';
import { World, nearestVillage, findVillage, getPortalSanctuary } from './world.js';
import { Player, raycast, EYE_HEIGHT } from './player.js';
import { CHUNK_HEIGHT, RENDER_RADIUS, CHUNK_SIZE, DATA_RADIUS } from './constants.js';
import { DIMENSION_INFO, portalTarget, dimensionArrival } from './dimensions.js';
import { DAY_CYCLE_SECONDS, isNight, clockString, skyPalette, sleepOutcome, wrapTime } from './daynight.js';
import { MobManager, setMobAtmosphere } from './mobs.js';
import { COSTUMES, getCostume } from './costumes.js';
import {
  loadProfile,
  saveProfile,
  clearStoredProfile,
  validateUsername,
  isSignedIn,
} from './profile.js';
import { CostumeViewTracker } from './costumeView.js';
import { PlayerAvatar } from './avatar.js';
import { AvatarPreview } from './avatarPreview.js';

// ---------------------------------------------------------------------------
// Renderer, scene, camera
// ---------------------------------------------------------------------------

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);

const FOG_FAR = RENDER_RADIUS * CHUNK_SIZE - 3;

const scene = new THREE.Scene();
scene.background = new THREE.Color(DIMENSION_INFO.overworld.sky);
scene.fog = new THREE.Fog(DIMENSION_INFO.overworld.sky, DIMENSION_INFO.overworld.fogNear, FOG_FAR);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 400);
camera.rotation.order = 'YXZ';

const atlas = createAtlas();
const worlds = {
  overworld: new World(scene, atlas.opaqueMaterial, atlas.waterMaterial, 'overworld'),
  nether: new World(scene, atlas.opaqueMaterial, atlas.waterMaterial, 'nether'),
  end: new World(scene, atlas.opaqueMaterial, atlas.waterMaterial, 'end'),
};
const params = new URLSearchParams(window.location.search);
// `?nether` and `?end` start directly in those dimensions for a quick tour.
let currentDimension = params.has('nether') ? 'nether' : params.has('end') ? 'end' : 'overworld';
let world = worlds[currentDimension];
for (const name of Object.keys(worlds)) worlds[name].group.visible = name === currentDimension;

const player = new Player(world, camera);
player.findSpawn();

// `?village` drops the player just east of the nearest village plaza for a quick tour.
if (currentDimension === 'overworld' && params.has('village')) {
  const village = nearestVillage(0, 0, 1);
  if (village) {
    player.position.set(village.cx + 2.5, village.base + 1.02, village.cz + 0.5);
    player.velocity.set(0, 0, 0);
    player.yaw = Math.PI / 2; // look west across the plaza and its well
    player.pitch = -0.06;
  }
}

// Pre-spawn profile, costume state and the in-world player avatar.
const getProfileStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const profileStorage = getProfileStorage();
let profile = loadProfile(profileStorage);
const costumeTracker = new CostumeViewTracker();
let costumeView = false;
let gameStarted = false;
const playerAvatar = new PlayerAvatar(scene);
playerAvatar.setCostume(profile.costume);

// ---------------------------------------------------------------------------
// Day/night state, hostile monsters and stars
// ---------------------------------------------------------------------------

// Time of day in [0, 1). `?night` starts at dusk for a quick tour.
let dayTime = params.has('night') ? 0.62 : 0.3;

// Hostile night monsters (Overworld only).
const mobGroup = new THREE.Group();
scene.add(mobGroup);
const mobs = new MobManager(mobGroup, { maxMobs: 6, spawnInterval: 1.8 });

// Star field that fades in on clear Overworld nights.
const stars = (() => {
  const pts = new Float32Array(700 * 3);
  let s = 20260214;
  const rr = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 700; i++) {
    const u = rr() * 2 - 1;
    const th = rr() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - u * u));
    pts[i * 3] = Math.cos(th) * r * 280;
    pts[i * 3 + 1] = Math.abs(u) * 280 + 10;
    pts[i * 3 + 2] = Math.sin(th) * r * 280;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.7,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.visible = false;
  points.frustumCulled = false;
  scene.add(points);
  return points;
})();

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
const clockEl = document.getElementById('clock');
const healthFillEl = document.getElementById('healthfill');
const hurtEl = document.getElementById('hurt');
const toastEl = document.getElementById('toast');
const deathEl = document.getElementById('death');

let toastTimer = 0;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  toastTimer = 3.2;
}

// ---------------------------------------------------------------------------
// Pre-spawn lobby: sign-in, costume picker and live 3D preview
// ---------------------------------------------------------------------------

const signinFormEl = document.getElementById('signin-form');
const usernameInputEl = document.getElementById('username-input');
const signinErrorEl = document.getElementById('signin-error');
const signinStatusEl = document.getElementById('signin-status');
const signedInNameEl = document.getElementById('signed-in-name');
const signoutBtn = document.getElementById('signout-btn');
const costumePickerEl = document.getElementById('costume-picker');
const costumeTitleEl = document.getElementById('costume-title');
const costumeTaglineEl = document.getElementById('costume-tagline');
const costumeBadgeEl = document.getElementById('costume-preview-badge');
const previewCanvasEl = document.getElementById('avatar-preview');
const previewFallbackEl = document.getElementById('preview-fallback');
const signinGateEl = document.getElementById('signin-gate');
const profileChipEl = document.getElementById('lobby-profile-chip');
const chipNameEl = document.getElementById('chip-name');
const costumeViewEl = document.getElementById('costume-view');
const costumeViewLabelEl = document.getElementById('costume-view-label');

let avatarPreview = null;
let previewCostumeId = '';
try {
  avatarPreview = new AvatarPreview(previewCanvasEl);
  if (!avatarPreview.ok) avatarPreview = null;
} catch {
  avatarPreview = null;
}
if (!avatarPreview) previewFallbackEl.hidden = false;

function buildCostumeCards() {
  if (!costumePickerEl) return;
  costumePickerEl.textContent = '';
  for (const costume of COSTUMES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'costume-card';
    card.dataset.costume = costume.id;
    card.setAttribute('aria-pressed', 'false');

    const swatches = document.createElement('span');
    swatches.className = 'costume-swatches';
    for (const color of costume.swatches) {
      const chip = document.createElement('i');
      chip.style.backgroundColor = color;
      swatches.appendChild(chip);
    }
    const name = document.createElement('strong');
    name.textContent = costume.name;
    const tagline = document.createElement('small');
    tagline.textContent = costume.tagline;
    card.append(swatches, name, tagline);
    card.addEventListener('click', () => selectCostume(costume.id));
    costumePickerEl.appendChild(card);
  }
}

function refreshCostumeUI() {
  const costume = getCostume(profile.costume);
  for (const card of costumePickerEl.querySelectorAll('.costume-card')) {
    const selected = card.dataset.costume === costume.id;
    card.classList.toggle('selected', selected);
    card.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
  costumeTitleEl.textContent = costume.name;
  costumeTaglineEl.textContent = costume.tagline;
  costumeBadgeEl.textContent = costume.name;

  if (previewCostumeId !== costume.id) {
    previewCostumeId = costume.id;
    if (avatarPreview) avatarPreview.setCostume(costume.id);
    if (playerAvatar.costumeId !== costume.id) playerAvatar.setCostume(costume.id);
  }

  if (costumeView) {
    costumeViewLabelEl.textContent = `Costume View · ${costume.name}`;
  }
}

function refreshAccountUI() {
  const signed = isSignedIn(profile);
  signinFormEl.hidden = signed;
  signinStatusEl.hidden = !signed;
  signedInNameEl.textContent = profile.username;
  profileChipEl.hidden = !signed;
  chipNameEl.textContent = profile.username;
  signinErrorEl.hidden = true;
  usernameInputEl.removeAttribute('aria-invalid');
  playBtn.disabled = !signed;
  if (signed) {
    playBtn.textContent = gameStarted
      ? `Resume as ${profile.username}`
      : `Spawn as ${profile.username}`;
    signinGateEl.hidden = true;
  } else {
    playBtn.textContent = 'Sign in to play';
    signinGateEl.hidden = false;
  }
}

function selectCostume(id) {
  const costume = getCostume(id);
  if (profile.costume === costume.id) return;
  profile = { ...profile, costume: costume.id };
  if (isSignedIn(profile)) profile = saveProfile(profileStorage, profile);
  refreshCostumeUI();
  showToast(`${costume.name} equipped`);
}

function signOutLocal() {
  clearStoredProfile(profileStorage);
  profile = { ...profile, username: '' };
  usernameInputEl.value = '';
  refreshAccountUI();
  usernameInputEl.focus();
  showToast('Signed out');
}

if (signinFormEl) {
  signinFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = validateUsername(usernameInputEl.value);
    if (!result.ok) {
      signinErrorEl.textContent = result.error;
      signinErrorEl.hidden = false;
      usernameInputEl.setAttribute('aria-invalid', 'true');
      usernameInputEl.focus();
      return;
    }
    profile = saveProfile(profileStorage, { ...profile, username: result.value });
    usernameInputEl.value = profile.username;
    refreshAccountUI();
    showToast(`Signed in as ${profile.username}`);
  });
  usernameInputEl.addEventListener('input', () => {
    signinErrorEl.hidden = true;
    usernameInputEl.removeAttribute('aria-invalid');
  });
}
if (signoutBtn) signoutBtn.addEventListener('click', signOutLocal);

if (isSignedIn(profile)) usernameInputEl.value = profile.username;
buildCostumeCards();
refreshAccountUI();
refreshCostumeUI();

const inventoryEl = document.getElementById('inventory');
const invStorageEl = document.getElementById('inv-storage');
const invHotbarEl = document.getElementById('inv-hotbar');
const craftGridEl = document.getElementById('craft-grid');
const recipeListEl = document.getElementById('recipe-list');
const invCloseBtn = document.getElementById('inv-close');
const heldEl = document.getElementById('held-stack');
const heldIcon = document.getElementById('held-icon');
const heldCount = document.getElementById('held-count');

const inventory = new Inventory();
let selectedIndex = 0;
let inventoryOpen = false;
let cursorStack = null;
const lastPointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

// Draws a block tile from the atlas or a custom pixel icon for item-only items.
function drawItemIcon(targetCanvas, id, size = 48) {
  const g = targetCanvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, size, size);
  const def = itemDef(id);
  if (!def) return;
  if (def.block !== null && def.block !== undefined) {
    const tile = def.tile ?? 0;
    const tc = tile % ATLAS_COLS;
    const tr = Math.floor(tile / ATLAS_COLS);
    g.drawImage(atlas.canvas, tc * TILE_SIZE, tr * TILE_SIZE, TILE_SIZE, TILE_SIZE, 0, 0, size, size);
    return;
  }
  if (id === ITEM.STICK) {
    const p = size / 16;
    for (let i = 3; i <= 12; i++) {
      const x = Math.round(i * p - p * 0.85);
      const y = Math.round((15 - i) * p - p * 0.85);
      g.fillStyle = '#7a4a22';
      g.fillRect(x, y, Math.ceil(p * 1.85), Math.ceil(p * 1.85));
    }
    for (let i = 4; i <= 11; i++) {
      const x = Math.round(i * p - p * 0.65);
      const y = Math.round((15 - i) * p - p * 0.85);
      g.fillStyle = '#b9824a';
      g.fillRect(x, y, Math.ceil(p * 1.05), Math.ceil(p * 1.05));
    }
    return;
  }
  g.fillStyle = '#9aa7bd';
  g.fillRect(size * 0.22, size * 0.22, size * 0.56, size * 0.56);
}

// --- Bottom HUD hotbar (first 9 inventory slots) ---
const hotbarSlots = [];
for (let i = 0; i < HOTBAR_SIZE; i++) {
  const el = document.createElement('div');
  el.className = 'slot';
  const icon = document.createElement('canvas');
  icon.className = 'icon';
  icon.width = 48;
  icon.height = 48;
  icon.hidden = true;
  const count = document.createElement('span');
  count.className = 'count';
  count.hidden = true;
  const key = document.createElement('span');
  key.className = 'key';
  key.textContent = String(i + 1);
  el.append(icon, count, key);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    selectSlot(i);
  });
  hotbarEl.append(el);
  hotbarSlots.push({ el, icon, count });
}

// --- Inventory panel slots ---
function makeInvSlot(kind, index, keyLabel) {
  const el = document.createElement('div');
  el.className = 'slot inv-slot';
  el.dataset.kind = kind;
  el.dataset.index = String(index);
  const icon = document.createElement('canvas');
  icon.className = 'icon';
  icon.width = 48;
  icon.height = 48;
  icon.hidden = true;
  const count = document.createElement('span');
  count.className = 'count';
  count.hidden = true;
  el.append(icon, count);
  if (keyLabel) {
    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = keyLabel;
    el.append(key);
  }
  el.addEventListener('mousedown', (ev) => {
    if (!inventoryOpen) return;
    if (ev.button !== 0 && ev.button !== 2) return;
    ev.preventDefault();
    ev.stopPropagation();
    handleInventoryClick(kind, index, ev.button === 2, ev);
  });
  return { el, icon, count };
}

const invStorageSlots = [];
for (let i = 0; i < STORAGE_SIZE; i++) {
  const entry = makeInvSlot('storage', i);
  invStorageEl.append(entry.el);
  invStorageSlots.push(entry);
}

const invHotbarSlots = [];
for (let i = 0; i < HOTBAR_SIZE; i++) {
  const entry = makeInvSlot('hotbar', i, String(i + 1));
  invHotbarEl.append(entry.el);
  invHotbarSlots.push(entry);
}

const craftSlots = [];
for (let i = 0; i < CRAFT_GRID_SIZE; i++) {
  const entry = makeInvSlot('craft', i);
  craftGridEl.append(entry.el);
  craftSlots.push(entry);
}

const outputSlot = makeInvSlot('output', 0);
outputSlot.el.id = 'craft-output';
outputSlot.el.classList.add('craft-output');
const outputPlaceholder = document.getElementById('craft-output');
if (outputPlaceholder) outputPlaceholder.replaceWith(outputSlot.el);

function buildRecipeList() {
  recipeListEl.innerHTML = '';
  for (const recipe of RECIPES) {
    const li = document.createElement('li');
    li.dataset.recipe = recipe.id;
    li.setAttribute('aria-label', recipe.label);
    for (const [idText, needed] of Object.entries(recipe.inputs)) {
      const side = document.createElement('span');
      side.className = 'recipe-side';
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      drawItemIcon(c, Number(idText), 24);
      side.append(c);
      if (needed > 1) {
        const b = document.createElement('b');
        b.textContent = `×${needed}`;
        side.append(b);
      }
      li.append(side);
    }
    const arrow = document.createElement('span');
    arrow.className = 'recipe-arrow';
    arrow.textContent = '→';
    li.append(arrow);
    const outSide = document.createElement('span');
    outSide.className = 'recipe-side';
    const oc = document.createElement('canvas');
    oc.width = 24;
    oc.height = 24;
    drawItemIcon(oc, recipe.output.id, 24);
    outSide.append(oc);
    if (recipe.output.count > 1) {
      const b = document.createElement('b');
      b.textContent = `×${recipe.output.count}`;
      outSide.append(b);
    }
    li.append(outSide);
    const label = document.createElement('span');
    label.className = 'recipe-label';
    label.textContent = recipe.label;
    li.append(label);
    recipeListEl.append(li);
  }
}
buildRecipeList();

function renderSlot(entry, stack) {
  if (!stack || stack.count <= 0) {
    entry.icon.hidden = true;
    entry.count.hidden = true;
    entry.count.textContent = '';
    entry.el.title = '';
    entry.el.setAttribute('aria-label', 'Empty');
    return;
  }
  const def = itemDef(stack.id);
  drawItemIcon(entry.icon, stack.id, 48);
  entry.icon.hidden = false;
  entry.count.textContent = String(stack.count);
  entry.count.hidden = stack.count <= 1;
  const name = def ? def.name : `Item ${stack.id}`;
  entry.el.title = `${name} ×${stack.count}`;
  entry.el.setAttribute('aria-label', `${name} ${stack.count}`);
}

function updateHeldStack() {
  if (!cursorStack) {
    heldEl.classList.remove('show');
    heldEl.setAttribute('aria-hidden', 'true');
    return;
  }
  heldEl.classList.add('show');
  heldEl.setAttribute('aria-hidden', 'false');
  drawItemIcon(heldIcon, cursorStack.id, 48);
  heldCount.textContent = String(cursorStack.count);
  heldCount.hidden = cursorStack.count <= 1;
  heldEl.style.left = `${lastPointer.x}px`;
  heldEl.style.top = `${lastPointer.y}px`;
}

function renderInventory() {
  for (let i = 0; i < invStorageSlots.length; i++) {
    renderSlot(invStorageSlots[i], inventory.slots[HOTBAR_SIZE + i]);
  }
  for (let i = 0; i < invHotbarSlots.length; i++) {
    const entry = invHotbarSlots[i];
    renderSlot(entry, inventory.slots[i]);
    entry.el.classList.toggle('selected', i === selectedIndex);
  }
  for (let i = 0; i < craftSlots.length; i++) {
    renderSlot(craftSlots[i], inventory.craft[i]);
  }
  const out = gridOutput(inventory.craft);
  renderSlot(outputSlot, out);
  outputSlot.el.classList.toggle('ready', !!out);
  if (out) {
    const def = itemDef(out.id);
    const name = def ? def.name : 'item';
    outputSlot.el.title = `Craft ${name} ×${out.count}`;
    outputSlot.el.setAttribute('aria-label', `Craft ${name} ${out.count}`);
  } else {
    outputSlot.el.title = '2×2 crafting output';
    outputSlot.el.setAttribute('aria-label', 'Crafting output empty');
  }
  updateHeldStack();
}

function refreshHotbar() {
  for (let i = 0; i < hotbarSlots.length; i++) {
    const entry = hotbarSlots[i];
    renderSlot(entry, inventory.slots[i]);
    entry.el.classList.toggle('selected', i === selectedIndex);
  }
  const stack = inventory.slots[selectedIndex];
  const def = stack && itemDef(stack.id);
  blockNameEl.textContent = def ? def.name : 'Empty';
  if (inventoryOpen) renderInventory();
}

function selectSlot(index) {
  selectedIndex = ((index % HOTBAR_SIZE) + HOTBAR_SIZE) % HOTBAR_SIZE;
  refreshHotbar();
}

function handleInventoryClick(kind, index, rightClick, event) {
  if (event) {
    lastPointer.x = event.clientX;
    lastPointer.y = event.clientY;
  }
  if (kind === 'storage') {
    const i = HOTBAR_SIZE + index;
    const res = applySlotClick(inventory.slots[i], cursorStack, rightClick);
    inventory.slots[i] = res.slot;
    cursorStack = res.cursor;
  } else if (kind === 'hotbar') {
    const res = applySlotClick(inventory.slots[index], cursorStack, rightClick);
    inventory.slots[index] = res.slot;
    cursorStack = res.cursor;
  } else if (kind === 'craft') {
    const res = applySlotClick(inventory.craft[index], cursorStack, rightClick);
    inventory.craft[index] = res.slot;
    cursorStack = res.cursor;
  } else if (kind === 'output') {
    cursorStack = craftOutput(inventory, cursorStack);
  }
  refreshHotbar();
  updateHeldStack();
}

function openInventory() {
  if (inventoryOpen || player.dead) return false;
  if (costumeView) setCostumeView(false, true);
  inventoryOpen = true;
  keys.clear();
  holdLeft = false;
  holdRight = false;
  locked = false;
  overlayEl.classList.add('hidden');
  inventoryEl.classList.remove('hidden');
  inventoryEl.setAttribute('aria-hidden', 'false');
  document.body.classList.add('inventory-open');
  if (document.pointerLockElement) {
    try {
      document.exitPointerLock();
    } catch {
      /* ignore */
    }
  }
  lastPointer.x = window.innerWidth / 2;
  lastPointer.y = window.innerHeight / 2;
  refreshHotbar();
  updateHeldStack();
  return true;
}

function closeInventory(relock = true) {
  if (!inventoryOpen) return false;
  const leftover = returnLooseItems(inventory, cursorStack);
  cursorStack = null;
  inventoryOpen = false;
  inventoryEl.classList.add('hidden');
  inventoryEl.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('inventory-open');
  heldEl.classList.remove('show');
  refreshHotbar();
  if (leftover > 0) showToast('Inventory full — some crafting items were left behind');
  if (relock) {
    overlayEl.classList.add('hidden');
    requestLock();
  } else if (document.pointerLockElement !== canvas) {
    overlayEl.classList.remove('hidden');
  }
  return true;
}

invCloseBtn.addEventListener('click', () => closeInventory(true));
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

function setCostumeView(active, silent = false) {
  const next = !!active;
  if (costumeView === next) return;
  costumeView = next;
  if (!next) costumeTracker.close();
  document.body.classList.toggle('costume-view', next);
  costumeViewEl.classList.toggle('show', next);
  costumeViewEl.setAttribute('aria-hidden', next ? 'false' : 'true');
  costumeViewLabelEl.textContent = `Costume View · ${getCostume(profile.costume).name}`;
  if (next) {
    keys.clear();
    holdLeft = false;
    holdRight = false;
    playerAvatar.setVisible(true);
  } else {
    playerAvatar.setVisible(false);
    if (!silent && locked) showToast('First-person view');
  }
  camera.fov = next ? 62 : 75;
  camera.updateProjectionMatrix();
}

function requestLock() {
  if (!isSignedIn(profile)) {
    usernameInputEl.focus();
    return;
  }
  try {
    const result = canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* ignore: user can click again */
  }
}

canvas.addEventListener('click', () => {
  if (!locked && !inventoryOpen) requestLock();
});
playBtn.addEventListener('click', requestLock);

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) {
    gameStarted = true;
    overlayEl.classList.add('hidden');
    refreshAccountUI();
  } else {
    keys.clear();
    holdLeft = false;
    holdRight = false;
    if (costumeView) setCostumeView(false, true);
    costumeTracker.cancelPending();
    if (!inventoryOpen) overlayEl.classList.remove('hidden');
    refreshAccountUI();
    if (avatarPreview) avatarPreview.resize();
  }
});

document.addEventListener('pointerlockerror', () => {
  loadingEl.textContent = 'Pointer lock was blocked — click Spawn again.';
  if (!inventoryOpen) overlayEl.classList.remove('hidden');
});

window.addEventListener('keydown', (e) => {
  const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
  if (typing && e.code !== 'Escape') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();

  if (inventoryOpen) {
    if (e.repeat) return;
    if (e.code === 'KeyE') {
      e.preventDefault();
      closeInventory(true);
    } else if (e.code === 'Escape') {
      e.preventDefault();
      closeInventory(false);
    }
    return;
  }

  if (!e.repeat && e.code === 'KeyE') {
    if (locked && !player.dead) {
      e.preventDefault();
      openInventory();
    }
    return;
  }

  if (e.code === 'KeyQ') {
    if (!e.repeat && locked && !player.dead) {
      e.preventDefault();
      const result = costumeTracker.press(performance.now());
      if (result.action === 'enter') {
        setCostumeView(true);
      } else if (result.action === 'exit') {
        setCostumeView(false);
      } else {
        const left = result.remaining;
        showToast(`Costume View: press Q ${left} more time${left === 1 ? '' : 's'} (${result.presses}/${result.needed})`);
      }
    }
    return;
  }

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
  if (inventoryOpen) {
    lastPointer.x = e.clientX;
    lastPointer.y = e.clientY;
    updateHeldStack();
    return;
  }
  if (!locked || costumeView) return;
  player.yaw -= e.movementX * 0.0023;
  player.pitch -= e.movementY * 0.0023;
  const limit = Math.PI / 2 - 0.01;
  player.pitch = Math.max(-limit, Math.min(limit, player.pitch));
});

document.addEventListener('mousedown', (e) => {
  if (inventoryOpen || !locked || costumeView) return;
  if (e.button === 0) {
    holdLeft = true;
    doBreak();
    breakTimer = 0.22;
  } else if (e.button === 2) {
    holdRight = true;
    doRightClick();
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
  if (avatarPreview) avatarPreview.resize();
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
  camera.getWorldDirection(lookDir);
  const hit = mobs.attack(camera.position, lookDir, 4.5, 7);
  if (hit) {
    const blockDist = target
      ? Math.hypot(target.x + 0.5 - camera.position.x, target.y + 0.5 - camera.position.y, target.z + 0.5 - camera.position.z)
      : Infinity;
    if (hit.distance <= blockDist) {
      if (hit.killed) showToast(`${hit.mob.def.name} defeated`);
      return true;
    }
  }
  if (!target) return false;
  if (target.id === BLOCK.BEDROCK) return false;
  const pickup = itemIdForBlock(target.id);
  if (pickup !== null && !inventory.canAdd(pickup, 1)) {
    showToast('Inventory full');
    return false;
  }
  if (!world.setBlock(target.x, target.y, target.z, BLOCK.AIR)) return false;
  if (pickup !== null) inventory.add(pickup, 1);
  refreshHotbar();
  return true;
}

function trySleep() {
  const outcome = sleepOutcome({ time: dayTime, dimension: currentDimension });
  if (!outcome.ok) {
    showToast(outcome.message);
    return false;
  }
  dayTime = outcome.morningTime;
  mobs.clear();
  player.health = player.maxHealth;
  showToast(outcome.message + ' Monsters burn away at dawn.');
  return true;
}

// Right click: click a bed to sleep, otherwise place the selected block.
function doRightClick() {
  const target = getTarget();
  if (target && target.id === BLOCK.BED) return trySleep();
  return doPlace();
}

function doPlace() {
  const stack = inventory.slots[selectedIndex];
  if (!stack) return false;
  const def = itemDef(stack.id);
  if (!def || def.block === null || def.block === undefined) return false;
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

  if (!world.setBlock(x, y, z, def.block)) return false;
  inventory.takeSlot(selectedIndex, 1);
  refreshHotbar();
  return true;
}

// ---------------------------------------------------------------------------
// Atmosphere per dimension, portal travel
// ---------------------------------------------------------------------------

let atmosphereKey = '';

function applyAtmosphere() {
  const env = DIMENSION_INFO[currentDimension];
  const head = world.getBlock(
    Math.floor(camera.position.x),
    Math.floor(camera.position.y),
    Math.floor(camera.position.z),
  );
  const mode = head === BLOCK.WATER ? 'water' : head === BLOCK.LAVA ? 'lava' : 'air';
  const key = currentDimension + ':' + mode;
  if (key !== atmosphereKey) {
    atmosphereKey = key;
    underwaterEl.classList.toggle('active', mode === 'water');
    underwaterEl.classList.toggle('lava', mode === 'lava');
  }

  const isOverworld = currentDimension === 'overworld';
  const palette = skyPalette(dayTime);
  let bg;
  let near;
  let far;
  if (mode === 'water') {
    bg = env.liquidFog;
    near = 0.1;
    far = 16;
  } else if (mode === 'lava') {
    bg = 0xa63c08;
    near = 0.1;
    far = 7;
  } else if (isOverworld) {
    bg = palette.background;
    near = env.fogNear;
    far = FOG_FAR * env.fogFarScale;
  } else {
    bg = env.sky;
    near = env.fogNear;
    far = FOG_FAR * env.fogFarScale;
  }
  scene.background.setHex(bg);
  scene.fog.color.setHex(bg);
  scene.fog.near = near;
  scene.fog.far = far;

  // Tint blocks and monsters with the time-of-day light; other dimensions stay untinted.
  const tint = isOverworld ? palette.tint : 0xffffff;
  atlas.opaqueMaterial.color.setHex(tint);
  atlas.waterMaterial.color.setHex(tint);
  setMobAtmosphere(tint);

  const showStars = isOverworld && mode === 'air' && palette.stars > 0.02;
  stars.visible = showStars;
  if (showStars) {
    stars.material.opacity = palette.stars;
    stars.position.copy(camera.position);
  }
}

let portalCooldown = 0;
let deathTimer = 0;

// Switches the active world, hides the other dimensions and places the player at the
// matching arrival point.
function travelTo(target) {
  if (!DIMENSION_INFO[target] || target === currentDimension) return false;
  if (costumeView) setCostumeView(false, true);
  const from = currentDimension;
  currentDimension = target;
  world = worlds[target];
  player.world = world;
  for (const name of Object.keys(worlds)) worlds[name].group.visible = name === target;

  const a = dimensionArrival(target, from, getPortalSanctuary()) || world.spawnPoint();
  player.position.set(a.x, a.y, a.z);
  player.velocity.set(0, 0, 0);
  player.yaw = a.yaw || 0;
  player.pitch = a.pitch || 0;
  player.onGround = false;
  player.flying = false;
  player.inWater = false;
  player.inLava = false;
  mobs.clear();
  portalCooldown = 2.5;
  return true;
}

function checkPortals(dt) {
  if (portalCooldown > 0) {
    portalCooldown = Math.max(0, portalCooldown - dt);
    return;
  }
  const p = player.position;
  if (!world.isLoaded(p.x, p.z)) return;
  const fx = Math.floor(p.x);
  const fz = Math.floor(p.z);
  const ids = [
    world.getBlock(fx, Math.floor(p.y + 0.05), fz),
    world.getBlock(fx, Math.floor(p.y + 1.5), fz),
  ];
  for (let i = 0; i < ids.length; i++) {
    const target = portalTarget(currentDimension, ids[i]);
    if (target) {
      travelTo(target);
      return;
    }
  }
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
    `${DIMENSION_INFO[currentDimension].label} · ${fps} fps · XYZ ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)} · yaw ${yawDeg.toFixed(0)}°` +
    `${player.flying ? ' · flying' : player.inLava ? ' · in lava' : player.inWater ? ' · swimming' : ''}` +
    ` · chunks ${world.meshCount}/${TOTAL_CHUNKS}` +
    `${currentDimension === 'overworld' ? ` · monsters ${mobs.count}` : ''}`;
  clockEl.textContent = `${clockString(dayTime)} · ${isNight(dayTime) ? 'Night' : 'Day'}`;
  healthFillEl.style.width = `${Math.max(0, Math.min(100, (player.health / player.maxHealth) * 100))}%`;

  if (!loadingDone) {
    const meshed = world.meshCount;
    if (meshed >= TOTAL_CHUNKS * 0.9) {
      loadingDone = true;
      loadingEl.textContent = isSignedIn(profile)
        ? 'World ready — click Spawn to play'
        : 'World ready — sign in above to unlock spawn';
      loadingEl.classList.add('done');
    } else {
      loadingEl.textContent = `Generating terrain… ${Math.min(100, Math.round((meshed / TOTAL_CHUNKS) * 100))}%`;
    }
  } else if (loadingEl.classList.contains('done')) {
    loadingEl.textContent = isSignedIn(profile)
      ? 'World ready — click Spawn to play'
      : 'World ready — sign in above to unlock spawn';
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1);

  if (locked) {
    if (!costumeView) {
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
          doRightClick();
          placeTimer = 0.25;
        }
      }
    }
    player.update(dt, keys);
    if (!costumeView) checkPortals(dt);
  }
  costumeTracker.expire(performance.now());
  if (player.dead && costumeView) setCostumeView(false, true);

  // Time advances while playing (frozen at night in the Nether and End).
  if (locked && !player.dead) dayTime = wrapTime(dayTime + dt / DAY_CYCLE_SECONDS);

  mobs.update(dt, {
    world,
    player,
    night: isNight(dayTime),
    dimension: currentDimension,
    playing: locked && !player.dead,
  });

  if (player.dead) {
    deathTimer += dt;
    deathEl.classList.add('show');
    if (deathTimer >= 2.0) {
      deathTimer = 0;
      deathEl.classList.remove('show');
      mobs.clear();
      player.respawnAtSpawn();
      atmosphereKey = '';
    }
  } else if (deathTimer !== 0) {
    deathTimer = 0;
    deathEl.classList.remove('show');
  }

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.remove('show');
  }
  hurtEl.style.opacity = locked && player.hurtTime > 0 ? String(Math.min(0.6, player.hurtTime * 0.35)) : '0';

  world.update(player.position);
  playerAvatar.update(dt, player);

  if (costumeView) {
    const p = player.position;
    const fX = -Math.sin(player.yaw);
    const fZ = -Math.cos(player.yaw);
    const sX = Math.cos(player.yaw);
    const sZ = -Math.sin(player.yaw);
    const camY = p.y + 1.45;
    let dist = 2.9;
    for (let i = 0; i < 5; i++) {
      const cx = p.x + fX * dist + sX * 0.35;
      const cz = p.z + fZ * dist + sZ * 0.35;
      if (!isSolid(world.getBlock(Math.floor(cx), Math.floor(camY), Math.floor(cz)))) break;
      dist -= 0.4;
    }
    camera.position.set(p.x + fX * dist + sX * 0.35, camY, p.z + fZ * dist + sZ * 0.35);
    camera.lookAt(p.x, p.y + 1.02, p.z);
  } else {
    camera.position.set(player.position.x, player.position.y + EYE_HEIGHT, player.position.z);
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
  }
  camera.updateMatrixWorld();

  applyAtmosphere();

  const target = locked && !costumeView ? getTarget() : null;
  if (target) {
    highlight.visible = true;
    highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    highlight.updateMatrix();
  } else {
    highlight.visible = false;
  }

  renderer.render(scene, camera);
  if (!locked && avatarPreview) avatarPreview.render(performance.now());
  updateHud(dt);
}

frame();

// Debug / automation hooks (used by browser checks).
window.__voxel = {
  THREE,
  scene,
  camera,
  renderer,
  get world() {
    return world;
  },
  worlds,
  player,
  keys,
  nearestVillage,
  findVillage,
  getPortalSanctuary,
  travel: travelTo,
  mobs,
  sleep: trySleep,
  spawnMob: (type) => mobs.trySpawn(world, player.position, type),
  get time() {
    return dayTime;
  },
  setTime(t) {
    dayTime = wrapTime(t);
    atmosphereKey = '';
  },
  get isNight() {
    return isNight(dayTime);
  },
  get dimension() {
    return currentDimension;
  },
  select: selectSlot,
  breakBlock: doBreak,
  placeBlock: doPlace,
  getTarget,
  get profile() {
    return profile;
  },
  get signedIn() {
    return isSignedIn(profile);
  },
  get gameStarted() {
    return gameStarted;
  },
  get costumeView() {
    return costumeView;
  },
  get avatarCostume() {
    return playerAvatar.costumeId;
  },
  get avatarVisible() {
    return !!(playerAvatar.root && playerAvatar.root.visible);
  },
  selectCostume,
  signInLocal(name) {
    const result = validateUsername(name);
    if (!result.ok) return result;
    profile = saveProfile(profileStorage, { ...profile, username: result.value });
    usernameInputEl.value = profile.username;
    refreshAccountUI();
    return { ok: true, value: profile.username };
  },
  signOutLocal() {
    signOutLocal();
    return true;
  },
  inventory,
  openInventory,
  closeInventory,
  give: (id, count = 1) => {
    const left = inventory.add(id, count);
    refreshHotbar();
    return left;
  },
  get inventoryOpen() {
    return inventoryOpen;
  },
  get heldStack() {
    return cursorStack;
  },
  get selectedBlock() {
    const stack = inventory.slots[selectedIndex];
    const def = stack && itemDef(stack.id);
    return {
      index: selectedIndex,
      id: def ? def.id : null,
      name: def ? def.name : 'Empty',
      count: stack ? stack.count : 0,
      block: def ? def.block : null,
    };
  },
  get locked() {
    return locked;
  },
};

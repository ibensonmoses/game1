import * as THREE from 'three';
import { BLOCK, isSolid } from './blocks.js';
import { CHUNK_HEIGHT } from './constants.js';

// Player-facing structure catalog. Placement keys are "kind" values.
export const BUILDER_SHORTCUTS = { KeyH: 'house', KeyT: 'tower', KeyG: 'gate' };
export const BUILDER_MAX_QUEUE = 3;
export const BUILDER_CLEAR_PREFIX = '__builder_';

const NATURAL_GROUND = new Set([
  BLOCK.GRASS,
  BLOCK.DIRT,
  BLOCK.STONE,
  BLOCK.SAND,
  BLOCK.PATH,
  BLOCK.COBBLE,
  BLOCK.NETHERRACK,
  BLOCK.SOUL_SAND,
  BLOCK.END_STONE,
]);

const SEARCH_ANGLES = [
  0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75, 2.1, -2.1, 2.4, -2.4, 2.8, -2.8, Math.PI,
];
const SEARCH_DISTANCES = [9, 11, 7.5, 13, 16, 20];

const keyOf = (x, y, z) => `${x}|${y}|${z}`;

function rotToBlueprint(x, z, width, depth, rotation) {
  const dx = x - (width - 1) / 2;
  const dz = z - (depth - 1) / 2;
  let rx = dx;
  let rz = dz;
  if (rotation === 1) {
    rx = -dz;
    rz = dx;
  } else if (rotation === 2) {
    rx = -dx;
    rz = -dz;
  } else if (rotation === 3) {
    rx = dz;
    rz = -dx;
  }
  const rotatedWidth = rotation % 2 === 0 ? width : depth;
  const rotatedDepth = rotation % 2 === 0 ? depth : width;
  return {
    x: Math.round(rx + (rotatedWidth - 1) / 2),
    z: Math.round(rz + (rotatedDepth - 1) / 2),
  };
}

export function rotatedSize(blueprint, rotation) {
  const r = ((rotation % 4) + 4) % 4;
  return r % 2 === 0
    ? { width: blueprint.width, depth: blueprint.depth }
    : { width: blueprint.depth, depth: blueprint.width };
}

/** Rotate canonical blueprint cells around the footprint centre. */
export function rotateBlueprintCells(blueprint, rotation) {
  const r = ((rotation % 4) + 4) % 4;
  return blueprint.placements.map((p) => {
    const { x, z } = rotToBlueprint(p.x, p.z, blueprint.width, blueprint.depth, r);
    return { x, y: p.y, z, block: p.block };
  });
}

function makeBlueprint({ kind, name, width, depth, height, author, description, build }) {
  const cells = new Map();
  const set = (x, y, z, block) => {
    const k = keyOf(x, y, z);
    cells.set(k, { x, y, z, block });
  };
  build({
    set,
    air: (x, y, z) => set(x, y, z, BLOCK.AIR),
    clear: (x, y, z) => set(x, y, z, BLOCK.AIR),
    fill(x0, x1, z0, z1, y, block) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) set(x, y, z, block);
      }
    },
    ring(x0, x1, z0, z1, y, block) {
      for (let x = x0; x <= x1; x++) {
        set(x, y, z0, block);
        set(x, y, z1, block);
      }
      for (let z = z0; z <= z1; z++) {
        set(x0, y, z, block);
        set(x1, y, z, block);
      }
    },
  });
  const placements = [...cells.values()];
  return {
    kind,
    name,
    width,
    depth,
    height,
    author,
    description,
    placements,
    solidCount: placements.filter((p) => p.block !== BLOCK.AIR).length,
  };
}

function buildHouse(b) {
  const W = 6;
  const D = 4;
  // Floor: solid cobblestone foundation with planks inside.
  b.fill(0, W, 0, D, 0, BLOCK.COBBLE);
  b.fill(1, W - 1, 1, D - 1, 0, BLOCK.PLANKS);
  // Walls (hollow) with log corners, plank panels, front door and windows.
  for (let y = 1; y <= 3; y++) {
    for (let x = 0; x <= W; x++) {
      for (let z = 0; z <= D; z++) {
        const perimeter = x === 0 || x === W || z === 0 || z === D;
        if (!perimeter) continue;
        const corner = (x === 0 || x === W) && (z === 0 || z === D);
        const frontDoor = z === D && x === 3 && y <= 2;
        const window =
          (z === D && (x === 1 || x === 5) && y === 2) ||
          (z === 0 && (x === 1 || x === 5) && y === 2) ||
          (x === 0 || x === W) && z === 2 && y === 2;
        if (frontDoor || window) b.clear(x, y, z);
        else if (corner) b.set(x, y, z, BLOCK.LOG);
        else b.set(x, y, z, BLOCK.PLANKS);
      }
    }
  }
  // Log cornice, brick roof and ridge.
  b.ring(0, W, 0, D, 4, BLOCK.LOG);
  b.fill(0, W, 0, D, 5, BLOCK.BRICKS);
  for (let x = 0; x <= W; x++) b.set(x, 6, 2, BLOCK.BRICKS);
  // Interior furniture.
  b.set(1, 1, 1, BLOCK.CRAFTING_TABLE);
  b.set(5, 1, 3, BLOCK.BED);
  b.set(3, 4, 2, BLOCK.GLOWSTONE);
}

function buildTower(b) {
  const S = 4;
  // Base floor and hollow stone walls.
  b.fill(0, S, 0, S, 0, BLOCK.COBBLE);
  for (let y = 1; y <= 7; y++) {
    for (let x = 0; x <= S; x++) {
      for (let z = 0; z <= S; z++) {
        const perimeter = x === 0 || x === S || z === 0 || z === S;
        if (!perimeter) continue;
        const corner = (x === 0 || x === S) && (z === 0 || z === S);
        const door = z === S && x === 2 && y <= 2;
        const slit =
          !corner &&
          y >= 4 &&
          (((z === S || z === 0) && x === 2 && (y === 4 || y === 7)) ||
            ((x === 0 || x === S) && z === 2 && (y === 4 || y === 7)));
        if (door || slit) b.clear(x, y, z);
        else if (corner) b.set(x, y, z, BLOCK.LOG);
        else b.set(x, y, z, y <= 3 ? BLOCK.COBBLE : BLOCK.BRICKS);
      }
    }
  }
  // Lookout platform and crenellated rim.
  b.fill(0, S, 0, S, 8, BLOCK.BRICKS);
  for (let x = 0; x <= S; x++) {
    for (let z = 0; z <= S; z++) {
      const rim = x === 0 || x === S || z === 0 || z === S;
      if (rim && ((x + z) % 2 === 0 || (x === 0 || x === S) && (z === 0 || z === S))) {
        b.set(x, 9, z, BLOCK.BRICKS);
      }
    }
  }
  b.set(2, 9, 2, BLOCK.GLOWSTONE);
  b.set(1, 1, 1, BLOCK.CRAFTING_TABLE);
  b.set(3, 1, 3, BLOCK.BED);
}

function buildGate(b) {
  const W = 8;
  // Foundation and two-block-thick gate wall with a 3-wide, 3-high archway.
  b.fill(0, W, 0, 2, 0, BLOCK.COBBLE);
  for (let y = 1; y <= 4; y++) {
    for (let x = 0; x <= W; x++) {
      for (let z = 0; z <= 2; z++) {
        const isCorner = (x === 0 || x === W) && (z === 0 || z === 2);
        const innerPier = (x === 0 || x === W) && z === 1;
        if (isCorner || innerPier) {
          b.set(x, y, z, BLOCK.COBBLE);
          continue;
        }
        if (z === 1) continue;
        const opening = x >= 3 && x <= 5 && y <= 3;
        if (opening) b.clear(x, y, z);
        else b.set(x, y, z, BLOCK.BRICKS);
      }
    }
  }
  // Cobble side caps behind the pillars and battlements on top.
  for (let x = 0; x <= W; x++) {
    const merlon = x % 2 === 0 || x === 0 || x === W;
    if (!merlon) continue;
    b.set(x, 5, 0, BLOCK.BRICKS);
    b.set(x, 5, 2, BLOCK.BRICKS);
  }
  b.set(2, 3, 2, BLOCK.GLOWSTONE);
  b.set(6, 3, 2, BLOCK.GLOWSTONE);
  b.set(2, 3, 0, BLOCK.GLOWSTONE);
  b.set(6, 3, 0, BLOCK.GLOWSTONE);
}

export const BLUEPRINTS = {
  house: makeBlueprint({
    kind: 'house',
    name: 'Cozy Cottage',
    width: 7,
    depth: 5,
    height: 7,
    author: 'Builder Bot',
    description: 'A 7×5 plank cottage with a brick roof, bed, crafting table and glowstone lamp.',
    build: buildHouse,
  }),
  tower: makeBlueprint({
    kind: 'tower',
    name: 'Stone Tower',
    width: 5,
    depth: 5,
    height: 10,
    author: 'Builder Bot',
    description: 'A 5×5 lookout tower with battlements, beacon and interior furniture.',
    build: buildTower,
  }),
  gate: makeBlueprint({
    kind: 'gate',
    name: 'Wall Gate',
    width: 9,
    depth: 3,
    height: 6,
    author: 'Builder Bot',
    description: 'A 9-wide fortified wall gate with archway and lanterns.',
    build: buildGate,
  }),
};

export function getBlueprint(kind) {
  return BLUEPRINTS[kind] || null;
}

/** Scan a column top-down and return natural ground height, or null if blocked. */
export function findNaturalSurface(world, x, z, maxY = CHUNK_HEIGHT - 3) {
  if (!world || typeof world.getBlock !== 'function' || !world.isLoaded(x, z)) return null;
  for (let y = maxY; y >= 1; y--) {
    const id = world.getBlock(x, y, z);
    if (id === BLOCK.AIR) continue;
    if (id === BLOCK.WATER || id === BLOCK.LAVA || id === BLOCK.PORTAL || id === BLOCK.END_PORTAL) return null;
    if (!NATURAL_GROUND.has(id)) return null;
    if (!isSolid(id)) return null;
    return { y, id };
  }
  return null;
}

function footprintOverlap(a, b) {
  return !(a.x1 < b.x0 || a.x0 > b.x1 || a.z1 < b.z0 || a.z0 > b.z1);
}

/**
 * Find a flat, empty, natural-ground site near the player and expand a rotation
 * facing the player. Returns placements (foundation + structure cells), or null.
 */
export function planBuilderSite(kind, world, origin, opts = {}) {
  const blueprint = getBlueprint(kind);
  if (!blueprint || !world || !origin) return null;
  const yaw = Number.isFinite(opts.yaw) ? opts.yaw : 0;
  const dimension = opts.dimension || 'overworld';
  const sites = opts.sites || [];
  const maxY = Math.min(CHUNK_HEIGHT - 2, Math.floor(origin.y) + 8);
  const forwardX = -Math.sin(yaw);
  const forwardZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const playerCellX = Math.floor(origin.x);
  const playerCellZ = Math.floor(origin.z);

  for (const angleOffset of SEARCH_ANGLES) {
    const cos = Math.cos(angleOffset);
    const sin = Math.sin(angleOffset);
    const dirX = forwardX * cos + rightX * sin;
    const dirZ = forwardZ * cos + rightZ * sin;
    for (const distance of SEARCH_DISTANCES) {
      const centerX = Math.floor(origin.x + dirX * distance);
      const centerZ = Math.floor(origin.z + dirZ * distance);

      // Make the structure front face the player.
      const toPlayerX = origin.x - (centerX + 0.5);
      const toPlayerZ = origin.z - (centerZ + 0.5);
      let rotation;
      if (Math.abs(toPlayerX) >= Math.abs(toPlayerZ)) rotation = toPlayerX >= 0 ? 1 : 3;
      else rotation = toPlayerZ >= 0 ? 0 : 2;

      const size = rotatedSize(blueprint, rotation);
      const anchorX = centerX - Math.floor(size.width / 2);
      const anchorZ = centerZ - Math.floor(size.depth / 2);

      // Keep the build safely clear of the player's own cells and prior sites.
      if (
        playerCellX >= anchorX - 2 &&
        playerCellX <= anchorX + size.width + 1 &&
        playerCellZ >= anchorZ - 2 &&
        playerCellZ <= anchorZ + size.depth + 1
      ) {
        continue;
      }
      const rect = {
        x0: anchorX - 2,
        x1: anchorX + size.width + 1,
        z0: anchorZ - 2,
        z1: anchorZ + size.depth + 1,
        dimension,
      };
      if (sites.some((s) => s.dimension === dimension && footprintOverlap(rect, s))) continue;

      // Sample every footprint column: loaded, natural ground, no trees/water.
      const columns = [];
      let valid = true;
      let minH = Infinity;
      let maxH = -Infinity;
      for (let x = anchorX; x < anchorX + size.width && valid; x++) {
        for (let z = anchorZ; z < anchorZ + size.depth && valid; z++) {
          const surface = findNaturalSurface(world, x, z, maxY);
          if (!surface) {
            valid = false;
            break;
          }
          columns.push({ x, z, groundY: surface.y });
          minH = Math.min(minH, surface.y);
          maxH = Math.max(maxH, surface.y);
        }
      }
      if (!valid || maxH - minH > 2) continue;

      const baseY = maxH + 1;
      const topY = baseY + blueprint.height - 1;
      if (topY >= CHUNK_HEIGHT - 1) continue;

      // The whole structure volume must currently be air (no leaves/roofs/water).
      for (const col of columns) {
        for (let y = col.groundY + 1; y <= topY; y++) {
          if (world.getBlock(col.x, y, col.z) !== BLOCK.AIR) {
            valid = false;
            break;
          }
        }
        if (!valid) break;
      }
      if (!valid) continue;

      // Foundation fills dips under the floor; then rotate the blueprint.
      const placements = [];
      for (const col of columns) {
        for (let y = col.groundY + 1; y < baseY; y++) {
          placements.push({ x: col.x, y, z: col.z, block: BLOCK.COBBLE });
        }
      }
      for (const p of rotateBlueprintCells(blueprint, rotation)) {
        placements.push({ x: anchorX + p.x, y: baseY + p.y, z: anchorZ + p.z, block: p.block });
      }
      return {
        kind,
        name: blueprint.name,
        rotation,
        anchor: { x: anchorX, y: baseY, z: anchorZ },
        width: size.width,
        depth: size.depth,
        height: blueprint.height,
        placements,
        steps: placements.length,
        solidCount: placements.filter((p) => p.block !== BLOCK.AIR).length,
        footprint: rect,
        dimension,
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Builder bot model & manager
// ---------------------------------------------------------------------------

function partBox(w, h, d, color) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ color }),
  );
  return mesh;
}

export function createBuilderBotModel() {
  const root = new THREE.Group();
  root.name = 'BuilderBot';
  const parts = {};

  const legL = new THREE.Group();
  legL.position.set(-0.15, 0.36, 0);
  legL.add(partBox(0.22, 0.34, 0.24, 0x2f3a52));
  const footL = partBox(0.25, 0.1, 0.36, 0x1a2130);
  footL.position.set(0, -0.35, -0.05);
  legL.add(footL);
  root.add(legL);
  const legR = legL.clone();
  legR.position.x = 0.15;
  root.add(legR);

  const torso = partBox(0.62, 0.62, 0.4, 0xf29b2e);
  torso.position.set(0, 0.84, 0);
  root.add(torso);
  const chest = partBox(0.2, 0.42, 0.42, 0x1c6f86);
  chest.position.set(0, 0.83, 0.01);
  root.add(chest);
  const beacon = partBox(0.11, 0.11, 0.05, 0x4fe8ff);
  beacon.position.set(0, 1.02, -0.205);
  root.add(beacon);
  const belt = partBox(0.64, 0.12, 0.42, 0x283247);
  belt.position.set(0, 0.53, 0);
  root.add(belt);
  const pelvis = partBox(0.5, 0.16, 0.36, 0x2f3a52);
  pelvis.position.set(0, 0.42, 0);
  root.add(pelvis);

  const armL = new THREE.Group();
  armL.position.set(-0.4, 1.12, 0);
  const armLBox = partBox(0.16, 0.5, 0.18, 0xf29b2e);
  armLBox.position.set(0, -0.25, 0);
  armL.add(armLBox);
  const handL = partBox(0.17, 0.13, 0.19, 0xe9edf2);
  handL.position.set(0, -0.53, 0);
  armL.add(handL);
  root.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.4, 1.12, 0);
  const armRBox = partBox(0.16, 0.5, 0.18, 0xf29b2e);
  armRBox.position.set(0, -0.25, 0);
  armR.add(armRBox);
  const handR = partBox(0.17, 0.13, 0.19, 0xe9edf2);
  handR.position.set(0, -0.53, 0);
  armR.add(handR);
  const toolHandle = partBox(0.07, 0.3, 0.07, 0x6b4a2e);
  toolHandle.position.set(0, -0.68, -0.03);
  armR.add(toolHandle);
  const toolHead = partBox(0.28, 0.09, 0.1, 0xd6dde6);
  toolHead.position.set(0, -0.82, -0.03);
  armR.add(toolHead);
  root.add(armR);

  const head = new THREE.Group();
  head.position.set(0, 1.5, 0);
  const headBox = partBox(0.48, 0.4, 0.42, 0xe6eef6);
  head.add(headBox);
  const visor = partBox(0.34, 0.12, 0.05, 0x29e0ff);
  visor.position.set(0, 0.03, -0.22);
  head.add(visor);
  for (const side of [-1, 1]) {
    const ear = partBox(0.06, 0.16, 0.14, 0x6d7f96);
    ear.position.set(side * 0.27, 0, 0);
    head.add(ear);
  }
  const brim = partBox(0.6, 0.06, 0.54, 0xffcc33);
  brim.position.set(0, 0.23, 0);
  head.add(brim);
  const crown = partBox(0.4, 0.17, 0.38, 0xffb21f);
  crown.position.set(0, 0.34, 0);
  head.add(crown);
  const antenna = partBox(0.05, 0.16, 0.05, 0x6d7f96);
  antenna.position.set(0.16, 0.48, 0);
  head.add(antenna);
  const antennaTip = partBox(0.09, 0.09, 0.09, 0xff5a4f);
  antennaTip.position.set(0.16, 0.57, 0);
  head.add(antennaTip);
  root.add(head);

  parts.legL = legL;
  parts.legR = legR;
  parts.armL = armL;
  parts.armR = armR;
  parts.head = head;
  parts.beacon = beacon;
  parts.visored = visor;
  root.userData.parts = parts;
  return { group: root, parts };
}

function angleDelta(target, current) {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class BuilderManager {
  constructor(scene, onMessage = () => {}) {
    this.scene = scene;
    this.onMessage = onMessage;
    const model = createBuilderBotModel();
    this.group = model.group;
    this.parts = model.parts;
    this.group.visible = false;
    scene.add(this.group);
    this.active = false;
    this.queue = [];
    this.job = null;
    this.sites = [];
    this.pos = new THREE.Vector3();
    this.time = 0;
    this.walkPhase = 0;
    this.modelYaw = 0;
    this.desiredYaw = 0;
    this.travelSpeed = 22;
    this.workDelay = 0.04;
    this.finishedCount = 0;
    this.lastBuilt = null;
    this._tmpPlayer = null;
  }

  emit(message) {
    if (typeof this.onMessage === 'function') this.onMessage(message);
  }

  snapNear(player) {
    if (!player || !player.position) return;
    const yaw = Number.isFinite(player.yaw) ? player.yaw : 0;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    this.pos.set(
      player.position.x + rightX * 1.6 - fwdX * 0.6,
      player.position.y + 0.25,
      player.position.z + rightZ * 1.6 - fwdZ * 0.6,
    );
    this.modelYaw = yaw;
    this.desiredYaw = yaw;
    this.group.position.copy(this.pos);
    this.group.rotation.y = yaw;
  }

  summon(player) {
    if (this.active) return true;
    this.active = true;
    this.group.visible = true;
    this.snapNear(player);
    this.emit('Builder Bot summoned — H house · T tower · G gate · X stop');
    return true;
  }

  toggle(player) {
    if (this.active) {
      this.dismiss();
      return false;
    }
    return this.summon(player);
  }

  dismiss() {
    if (!this.active) return false;
    this.active = false;
    this.group.visible = false;
    this.job = null;
    this.queue = [];
    this.emit('Builder Bot dismissed');
    return true;
  }

  cancel() {
    if (!this.job && this.queue.length === 0) return false;
    this.job = null;
    this.queue = [];
    this.emit('Builder Bot stopped — built blocks stay');
    return true;
  }

  onDimensionChange(player, dimension = 'overworld') {
    const hadWork = Boolean(this.job) || this.queue.length > 0;
    this.job = null;
    this.queue = [];
    // Sites are per-dimension, so footprints from another world stay harmless.
    this.sites = this.sites.filter((s) => s.dimension === dimension);
    if (this.active) this.snapNear(player);
    if (hadWork) this.emit('Builder Bot paused — dimension changed');
  }

  startJob(plan) {
    const job = {
      ...plan,
      index: 0,
      placed: 0,
      solidPlaced: 0,
      phase: 'move',
      workTimer: 0,
      footprint: plan.footprint,
    };
    this.job = job;
    this.sites.push(plan.footprint);
    return job;
  }

  beginNext(player, world, dimension, emitFailures = true) {
    while (this.queue.length > 0) {
      const kind = this.queue.shift();
      const blueprint = getBlueprint(kind);
      const plan = planBuilderSite(kind, world, player.position, {
        yaw: player.yaw,
        dimension,
        sites: this.sites,
      });
      if (plan) {
        this.startJob(plan);
        return plan;
      }
      if (emitFailures) {
        this.emit(`Builder Bot couldn't find open flat ground for ${blueprint ? blueprint.name : kind}`);
      }
    }
    this.job = null;
    return null;
  }

  request(kind, player, world, dimension = 'overworld') {
    const blueprint = getBlueprint(kind);
    if (!blueprint) return { ok: false, reason: 'unknown' };
    if (!this.active) {
      this.active = true;
      this.group.visible = true;
      this.snapNear(player);
    }
    if (this.queue.length >= BUILDER_MAX_QUEUE) {
      this.emit('Builder Bot queue is full — wait or press X to stop');
      return { ok: false, reason: 'queue_full' };
    }
    this.queue.push(kind);
    if (!this.job) {
      const before = this.queue.length;
      const plan = this.beginNext(player, world, dimension, false);
      if (!plan) {
        if (this.queue.length === before) this.queue.shift();
        if (this.queue.length === 0) {
          this.emit(`No flat open ground for ${blueprint.name} nearby — move to open grass and try again`);
        }
        return { ok: false, reason: 'no_site' };
      }
      this.emit(`Builder Bot started ${blueprint.name} — ${plan.steps} steps`);
      return { ok: true, job: this.job };
    }
    this.emit(`${blueprint.name} queued (${this.queue.length} waiting)`);
    return { ok: true, job: this.job };
  }

  cancelCurrentAndNext() {
    // Reserved for future edit tools; cancel() is the direct stop control.
    return this.cancel();
  }

  finishJob() {
    const job = this.job;
    this.finishedCount++;
    this.lastBuilt = { kind: job.kind, name: job.name, anchor: job.anchor, blocks: job.solidCount };
    this.emit(`Builder Bot finished ${job.name}!`);
    this.job = null;
  }

  update(dt, ctx) {
    const delta = Math.min(Math.max(dt || 0, 0), 0.25);
    if (!this.active) {
      this.group.visible = false;
      return;
    }
    const { player, world, dimension = 'overworld', playing = true } = ctx || {};
    this.group.visible = true;
    this.time += delta;

    let moving = false;
    let working = false;

    if (this.job && playing) {
      const job = this.job;
      if (!job.placements || job.index >= job.placements.length) {
        this.finishJob();
        if (!this.beginNext(player, world, dimension)) this.job = null;
      } else {
        const cell = job.placements[job.index];
        const tx = cell.x + 0.5;
        const tz = cell.z + 0.5;
        const ty = cell.y + 0.78;

        if (job.phase === 'move') {
          const dx = tx - this.pos.x;
          const dz = tz - this.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.0001) {
            const step = Math.min(dist, this.travelSpeed * delta);
            this.pos.x += (dx / dist) * step;
            this.pos.z += (dz / dist) * step;
            if (step > 0.0001) {
              moving = true;
              this.desiredYaw = Math.atan2(-dx, -dz);
            }
          }
          this.pos.y += (ty - this.pos.y) * Math.min(1, delta * 10);
          if (dist <= Math.max(0.14, this.travelSpeed * delta * 1.05)) {
            this.pos.x = tx;
            this.pos.z = tz;
            this.pos.y = ty;
            job.phase = 'work';
            job.workTimer = this.workDelay;
          }
        } else {
          working = true;
          job.workTimer -= delta;
          if (job.workTimer <= 0) {
            const placed = world.setBlock(cell.x, cell.y, cell.z, cell.block);
            if (!placed) {
              this.sites = this.sites.filter((s) => s !== job.footprint);
              this.job = null;
              this.emit('Builder Bot lost its build site — move closer and try again');
              return;
            }
            if (cell.block !== BLOCK.AIR) {
              if (world.setBlock === undefined) {
                // All supported worlds implement setBlock; guard kept for clarity.
              } else {
                // Count solid blocks separately from air-clearing steps.
                const existingClear = cell.block !== BLOCK.AIR;
                if (existingClear) job.solidPlaced++;
              }
            }
            job.placed++;
            job.index++;
            job.phase = 'move';
            if (job.index >= job.placements.length) {
              this.finishJob();
              if (!this.beginNext(player, world, dimension)) this.job = null;
            }
          }
        }
      }
    }

    if (!this.active) return;

    if (!this.job && player && player.position) {
      const yaw = Number.isFinite(player.yaw) ? player.yaw : 0;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      // Idle companion hovers nearby, facing the player when settled.
      const tx = player.position.x + rightX * 1.9 + Math.sin(yaw) * 0.9;
      const tz = player.position.z + rightZ * 1.9 + Math.cos(yaw) * 0.9;
      const ty = player.position.y + 0.35;
      const dx = tx - this.pos.x;
      const dz = tz - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.4) {
        const travel = Math.min(dist - 2.0, 9 * delta);
        if (travel > 0.0001) {
          this.pos.x += (dx / dist) * travel;
          this.pos.z += (dz / dist) * travel;
          moving = true;
          this.desiredYaw = Math.atan2(-dx, -dz);
        }
      } else {
        const pdx = player.position.x - this.pos.x;
        const pdz = player.position.z - this.pos.z;
        if (Math.hypot(pdx, pdz) > 0.2) this.desiredYaw = Math.atan2(-pdx, -pdz);
      }
      this.pos.y += (ty - this.pos.y) * Math.min(1, delta * 5);
      if (Math.hypot(this.pos.x - player.position.x, this.pos.z - player.position.z) > 24) {
        this.snapNear(player);
      }
    }

    this.animate(delta, moving, working);
  }

  animate(delta, moving, working) {
    const yawDelta = angleDelta(this.desiredYaw, this.modelYaw);
    this.modelYaw += yawDelta * Math.min(1, delta * 10);
    this.walkPhase += delta * (moving ? 13 : 2.5);
    const swing = moving ? Math.sin(this.walkPhase) * 0.55 : Math.sin(this.time * 2.5) * 0.07;
    if (this.parts) {
      if (this.parts.legL) this.parts.legL.rotation.x = swing;
      if (this.parts.legR) this.parts.legR.rotation.x = -swing;
      if (this.parts.armL) this.parts.armL.rotation.x = -swing * 0.8;
      if (this.parts.armR) {
        this.parts.armR.rotation.x = working ? 1.15 + Math.sin(this.time * 22) * 0.55 : swing * 0.8;
      }
      if (this.parts.head) this.parts.head.rotation.y = working ? Math.sin(this.time * 17) * 0.22 : Math.sin(this.time * 1.8) * 0.12;
      if (this.parts.beacon && this.parts.beacon.material) {
        const pulse = Math.sin(this.time * 6) > 0;
        this.parts.beacon.material.color.setHex(pulse ? 0x4fe8ff : 0x1e91b0);
      }
    }
    const bob = Math.sin(this.time * 3.2) * 0.04 + (working ? 0.03 : 0);
    this.group.position.set(this.pos.x, this.pos.y + bob, this.pos.z);
    this.group.rotation.y = this.modelYaw;
  }

  getStatus() {
    if (!this.active) {
      return {
        active: false,
        state: 'off',
        queued: 0,
        label: 'Builder Bot off — press B to summon',
      };
    }
    if (this.job) {
      const total = this.job.placements.length;
      const pct = total > 0 ? Math.floor((this.job.index / total) * 100) : 0;
      return {
        active: true,
        state: 'building',
        kind: this.job.kind,
        name: this.job.name,
        placed: this.job.index,
        total,
        pct,
        queued: this.queue.length,
        label: `Builder Bot · ${this.job.name} ${this.job.index}/${total} (${pct}%)${this.queue.length ? ` · +${this.queue.length} queued` : ''}`,
      };
    }
    return {
      active: true,
      state: 'idle',
      queued: 0,
      label: 'Builder Bot ready · H house · T tower · G gate · X stop',
    };
  }

  dispose() {
    if (this.scene && this.group) {
      this.scene.remove(this.group);
      this.group.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
        if (obj.material && typeof obj.material.dispose === 'function') obj.material.dispose();
      });
    }
  }
}

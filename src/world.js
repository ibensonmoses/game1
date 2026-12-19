import * as THREE from 'three';
import {
  CHUNK_SIZE,
  CHUNK_HEIGHT,
  CHUNK_VOLUME,
  WATER_LEVEL,
  RENDER_RADIUS,
  DATA_RADIUS,
  SEED,
  chunkKey,
} from './constants.js';
import { BLOCK } from './blocks.js';
import { fbm2, rand2 } from './noise.js';
import { buildChunkGeometry } from './mesher.js';
import { generateNetherChunk, generateEndChunk, dimensionArrival } from './dimensions.js';

// ---------------------------------------------------------------------------
// Portal sanctuary: the Overworld site of the Nether and End portals
// ---------------------------------------------------------------------------

export const SANCTUARY_RADIUS = 11;
const SANCTUARY_CLEAR_HEIGHT = 13;

function buildSanctuaryLayout(cx, cz, base) {
  const cols = new Map();
  const R2 = SANCTUARY_RADIUS * SANCTUARY_RADIUS;
  const colFor = (dx, dz) => {
    const key = dx + ',' + dz;
    let col = cols.get(key);
    if (!col) {
      col = { dx, dz, surface: BLOCK.GRASS, blocks: new Map() };
      cols.set(key, col);
    }
    return col;
  };
  const setSurface = (dx, dz, id) => {
    if (dx * dx + dz * dz > R2) return;
    colFor(dx, dz).surface = id;
  };
  const setBlock = (dx, dy, dz, id) => {
    if (dx * dx + dz * dz > R2) return;
    if (dy === 0) setSurface(dx, dz, id);
    else colFor(dx, dz).blocks.set(dy, id);
  };

  // Dirt path runway from the Nether portal into the plaza and over to the End portal.
  for (let dx = -8; dx <= 4; dx++) {
    for (let dz = -1; dz <= 1; dz++) setSurface(dx, dz, BLOCK.PATH);
  }
  for (let dx = 5; dx <= 7; dx++) {
    for (let dz = 1; dz <= 3; dz++) setSurface(dx, dz, BLOCK.PATH);
  }

  // Nether portal: obsidian frame in the x = cx-8..cx-5, z = cz-3 plane,
  // with glowstone corner caps and swirling portal blocks in between.
  const pz = -3;
  for (let x = -8; x <= -5; x++) setBlock(x, 0, pz, BLOCK.OBSIDIAN);
  for (let y = 1; y <= 4; y++) {
    setBlock(-8, y, pz, BLOCK.OBSIDIAN);
    setBlock(-5, y, pz, BLOCK.OBSIDIAN);
  }
  for (let x = -8; x <= -5; x++) setBlock(x, 5, pz, BLOCK.OBSIDIAN);
  setBlock(-8, 5, pz, BLOCK.GLOWSTONE);
  setBlock(-5, 5, pz, BLOCK.GLOWSTONE);
  for (let x = -7; x <= -6; x++) {
    for (let y = 1; y <= 3; y++) setBlock(x, y, pz, BLOCK.PORTAL);
  }

  // End portal: 5x5 bedrock basin centred at (6, 0) with a flush 3x3 end portal
  // and obsidian posts topped with glowstone at the corners.
  const ex = 6;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      setSurface(ex + dx, dz, BLOCK.BEDROCK);
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) setBlock(ex + dx, 1, dz, BLOCK.END_PORTAL);
    }
  }
  for (const sx of [-2, 2]) {
    for (const sz of [-2, 2]) {
      for (let y = 1; y <= 3; y++) setBlock(ex + sx, y, sz, BLOCK.OBSIDIAN);
      setBlock(ex + sx, 4, sz, BLOCK.GLOWSTONE);
    }
  }

  return { cx, cz, base, cols };
}

function applySanctuaryToChunk(blocks, ox, oz, s) {
  const R2 = SANCTUARY_RADIUS * SANCTUARY_RADIUS;
  const clearTop = Math.min(CHUNK_HEIGHT - 1, s.base + SANCTUARY_CLEAR_HEIGHT);
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = oz + lz;
    const dz = wz - s.cz;
    if (dz * dz > R2) continue;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = ox + lx;
      const dx = wx - s.cx;
      if (dx * dx + dz * dz > R2) continue;

      const h = terrainHeight(wx, wz);
      for (let y = h + 1; y < s.base; y++) blocks[idx(lx, y, lz)] = BLOCK.DIRT;
      for (let y = s.base + 1; y <= clearTop; y++) blocks[idx(lx, y, lz)] = BLOCK.AIR;

      const col = s.cols.get(dx + ',' + dz);
      blocks[idx(lx, s.base, lz)] = col ? col.surface : BLOCK.GRASS;
      if (col) {
        for (const [dy, id] of col.blocks) blocks[idx(lx, s.base + dy, lz)] = id;
      }
    }
  }
}

let sanctuaryCache;

// Finds a flat, dry clearing near the origin that hosts the Overworld portals.
export function getPortalSanctuary() {
  if (sanctuaryCache !== undefined) return sanctuaryCache;
  sanctuaryCache = null;
  for (let r = 26; r <= 110 && !sanctuaryCache; r += 6) {
    const steps = Math.max(8, Math.round((Math.PI * 2 * r) / 14));
    for (let i = 0; i < steps; i++) {
      const cx = Math.round(Math.cos((i / steps) * Math.PI * 2) * r);
      const cz = Math.round(Math.sin((i / steps) * Math.PI * 2) * r);
      const base = terrainHeight(cx, cz);
      if (base <= WATER_LEVEL + 1 || base > CHUNK_HEIGHT - 14) continue;
      let lo = base;
      let hi = base;
      let dry = true;
      for (let a = 0; a < 16 && dry; a++) {
        const ang = (a / 16) * Math.PI * 2;
        for (const rr of [5, 8, SANCTUARY_RADIUS]) {
          const x = Math.round(cx + Math.cos(ang) * rr);
          const z = Math.round(cz + Math.sin(ang) * rr);
          const h = terrainHeight(x, z);
          if (h <= WATER_LEVEL) {
            dry = false;
            break;
          }
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
      }
      if (!dry || hi - lo > 4) continue;
      const v = nearestVillage(cx, cz, 1);
      if (v && Math.hypot(cx - v.cx, cz - v.cz) < VILLAGE_RADIUS + SANCTUARY_RADIUS + 3) continue;
      sanctuaryCache = buildSanctuaryLayout(cx, cz, base);
      break;
    }
  }
  return sanctuaryCache;
}

const DATA_PER_FRAME = 3;
const MESH_PER_FRAME = 3;

const idx = (x, y, z) => (y * CHUNK_SIZE + z) * CHUNK_SIZE + x;

// ---------------------------------------------------------------------------
// Terrain shape
// ---------------------------------------------------------------------------

const heightCache = new Map();

export function terrainHeight(wx, wz) {
  const key = wx + ',' + wz;
  const cached = heightCache.get(key);
  if (cached !== undefined) return cached;

  const continent = fbm2(wx * 0.0055, wz * 0.0055, SEED + 101, 4);
  const hills = fbm2(wx * 0.02, wz * 0.02, SEED + 211, 3);
  const detail = fbm2(wx * 0.09, wz * 0.09, SEED + 307, 2);
  const raw = 20 + continent * 9 + hills * 4 + detail * 1.1;
  const h = Math.max(2, Math.min(CHUNK_HEIGHT - 14, Math.round(raw)));

  if (heightCache.size > 150000) heightCache.clear();
  heightCache.set(key, h);
  return h;
}

const TREE_SEED = SEED + 9173;
// Lowered from 0.016 so forests are sparser and villages have room to breathe.
export const TREE_DENSITY = 0.006;

function isTreeSite(wx, wz) {
  if (rand2(wx, wz, TREE_SEED) >= TREE_DENSITY) return false;
  return terrainHeight(wx, wz) > WATER_LEVEL + 1;
}

function treeAt(wx, wz) {
  if (!isTreeSite(wx, wz)) return null;
  const offsets = [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]];
  for (let i = 0; i < offsets.length; i++) {
    const nx = wx + offsets[i][0];
    const nz = wz + offsets[i][1];
    if (isTreeSite(nx, nz) && (nx < wx || (nx === wx && nz < wz))) return null;
  }
  const base = terrainHeight(wx, wz);
  const trunk = 4 + Math.floor(rand2(wx, wz, TREE_SEED + 4451) * 3);
  return { base, top: base + trunk };
}

function stampTree(blocks, ox, oz, tx, tz, tree) {
  const lx = tx - ox;
  const lz = tz - oz;
  const inside = (x, z) => x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE;

  if (inside(lx, lz)) blocks[idx(lx, tree.base, lz)] = BLOCK.DIRT;
  for (let y = tree.base + 1; y <= tree.top && y < CHUNK_HEIGHT; y++) {
    if (inside(lx, lz)) blocks[idx(lx, y, lz)] = BLOCK.LOG;
  }

  for (let dy = -2; dy <= 1; dy++) {
    const y = tree.top + dy;
    if (y < 0 || y >= CHUNK_HEIGHT) continue;
    const rad = dy <= -1 ? 2 : 1;
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        if (dx === 0 && dz === 0 && dy <= 0) continue;
        if (rad === 2 && Math.abs(dx) === rad && Math.abs(dz) === rad && dy < 0) continue;
        const xx = lx + dx;
        const zz = lz + dz;
        if (!inside(xx, zz)) continue;
        const i = idx(xx, y, zz);
        if (blocks[i] === BLOCK.AIR) blocks[i] = BLOCK.LEAVES;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Villages
// ---------------------------------------------------------------------------

const VILLAGE_SPACING = 160; // candidate plots sit on a 160x160 world grid
const VILLAGE_SEED = SEED + 55217;
export const VILLAGE_RADIUS = 24; // flattened clearing radius around each village
const VILLAGE_RADIUS2 = VILLAGE_RADIUS * VILLAGE_RADIUS;
const VILLAGE_CLEAR_HEIGHT = 14; // blocks removed above the village ground level
const VILLAGE_CACHE_LIMIT = 220;
const villageCache = new Map();

function villageSiteSuitable(cx, cz) {
  const base = terrainHeight(cx, cz);
  if (base < WATER_LEVEL + 2 || base > CHUNK_HEIGHT - 10) return false;
  let min = base;
  let max = base;
  const radii = [8, 16, VILLAGE_RADIUS];
  for (let r = 0; r < radii.length; r++) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2 + r * 0.31;
      const h = terrainHeight(
        Math.round(cx + Math.cos(ang) * radii[r]),
        Math.round(cz + Math.sin(ang) * radii[r]),
      );
      if (h < min) min = h;
      if (h > max) max = h;
    }
  }
  if (min < WATER_LEVEL + 1) return false;
  return max - min <= 5;
}

// Candidate centres for the cell that contains the origin: searched nearest-first so a
// village usually sits within sight of the spawn point. Rings start just outside the
// village clearing so the player never wakes up inside a house.
const ORIGIN_CELL_CANDIDATES = (() => {
  const out = [];
  for (let r = VILLAGE_RADIUS + 18; r <= 72; r += 7) {
    const count = Math.max(8, Math.round((2 * Math.PI * r) / 7));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      out.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)]);
    }
  }
  return out;
})();

function villageForCell(gx, gz) {
  const key = gx + ',' + gz;
  if (villageCache.has(key)) return villageCache.get(key);

  let village = null;
  if (rand2(gx, gz, VILLAGE_SEED) < 0.9) {
    if (gx === 0 && gz === 0) {
      for (let i = 0; i < ORIGIN_CELL_CANDIDATES.length && !village; i++) {
        const cx = ORIGIN_CELL_CANDIDATES[i][0];
        const cz = ORIGIN_CELL_CANDIDATES[i][1];
        if (villageSiteSuitable(cx, cz)) village = createVillageLayout(cx, cz, terrainHeight(cx, cz));
      }
    } else {
      const inset = VILLAGE_RADIUS + 6;
      const span = VILLAGE_SPACING - inset * 2;
      const bx = gx * VILLAGE_SPACING + inset;
      const bz = gz * VILLAGE_SPACING + inset;
      for (let attempt = 0; attempt < 8 && !village; attempt++) {
        const r1 = rand2(gx * 13 + attempt, gz * 7 - attempt, VILLAGE_SEED + 101);
        const r2 = rand2(gz * 13 + attempt, gx * 7 - attempt, VILLAGE_SEED + 211);
        const cx = bx + Math.floor(r1 * span);
        const cz = bz + Math.floor(r2 * span);
        if (villageSiteSuitable(cx, cz)) village = createVillageLayout(cx, cz, terrainHeight(cx, cz));
      }
    }
  }

  if (villageCache.size >= VILLAGE_CACHE_LIMIT) villageCache.clear();
  villageCache.set(key, village);
  return village;
}

function createVillageLayout(cx, cz, base) {
  const cols = new Map();
  const rv = (salt) => rand2(cx + salt * 31, cz - salt * 17, VILLAGE_SEED + 733);

  const colFor = (dx, dz) => {
    const key = dx + ',' + dz;
    let c = cols.get(key);
    if (!c) {
      c = { surface: BLOCK.GRASS, blocks: new Map() };
      cols.set(key, c);
    }
    return c;
  };
  const inRadius = (dx, dz) => dx * dx + dz * dz <= VILLAGE_RADIUS2;
  const setSurface = (dx, dz, id) => {
    if (inRadius(dx, dz)) colFor(dx, dz).surface = id;
  };
  const setBlock = (dx, dy, dz, id) => {
    if (!inRadius(dx, dz) || base + dy >= CHUNK_HEIGHT) return;
    if (dy <= 0) {
      if (dy === 0) setSurface(dx, dz, id);
      return;
    }
    colFor(dx, dz).blocks.set(dy, id);
  };

  // --- Plaza: cobblestone square with rounded corners around the well ---
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      if (Math.abs(dx) === 3 && Math.abs(dz) === 3) continue;
      setSurface(dx, dz, BLOCK.COBBLE);
    }
  }

  // --- Well: water shaft, cobble rim, corner posts and a brick roof ---
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const centre = dx === 0 && dz === 0;
      setSurface(dx, dz, centre ? BLOCK.WATER : BLOCK.COBBLE);
      setBlock(dx, 1, dz, centre ? BLOCK.WATER : BLOCK.COBBLE);
    }
  }
  const wellCorners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (let i = 0; i < wellCorners.length; i++) {
    const px = wellCorners[i][0];
    const pz = wellCorners[i][1];
    for (let dy = 2; dy <= 4; dy++) setBlock(px, dy, pz, BLOCK.COBBLE);
  }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) setBlock(dx, 5, dz, BLOCK.BRICKS);
  }
  setBlock(0, 6, 0, BLOCK.BRICKS);

  // --- House builder ---
  const styles = [
    { wall: BLOCK.PLANKS, corner: BLOCK.LOG, roof: BLOCK.BRICKS },
    { wall: BLOCK.COBBLE, corner: BLOCK.LOG, roof: BLOCK.PLANKS },
    { wall: BLOCK.BRICKS, corner: BLOCK.LOG, roof: BLOCK.PLANKS },
    { wall: BLOCK.PLANKS, corner: BLOCK.COBBLE, roof: BLOCK.BRICKS },
  ];

  const buildHouse = (x0, x1, z0, z1, doorSide, style) => {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) setSurface(x, z, BLOCK.COBBLE);
    }

    // Walls (4 tall) with log/stone corner posts.
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const onX = x === x0 || x === x1;
        const onZ = z === z0 || z === z1;
        if (!onX && !onZ) continue;
        const corner = onX && onZ;
        for (let dy = 1; dy <= 4; dy++) setBlock(x, dy, z, corner ? style.corner : style.wall);
      }
    }

    // Ceiling over the interior.
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = z0 + 1; z <= z1 - 1; z++) setBlock(x, 4, z, BLOCK.PLANKS);
    }

    // Open windows every other block along each wall.
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      if ((x - x0) % 2 === 0) {
        setBlock(x, 2, z0, BLOCK.AIR);
        setBlock(x, 2, z1, BLOCK.AIR);
      }
    }
    for (let z = z0 + 1; z <= z1 - 1; z++) {
      if ((z - z0) % 2 === 0) {
        setBlock(x0, 2, z, BLOCK.AIR);
        setBlock(x1, 2, z, BLOCK.AIR);
      }
    }

    // Doorway (2 blocks tall) plus a path step outside it.
    const midX = (x0 + x1) >> 1;
    const midZ = (z0 + z1) >> 1;
    let doorX = midX;
    let doorZ = midZ;
    let stepX = midX;
    let stepZ = midZ;
    if (doorSide === 'W') { doorX = x0; doorZ = midZ; stepX = x0 - 1; }
    else if (doorSide === 'E') { doorX = x1; doorZ = midZ; stepX = x1 + 1; }
    else if (doorSide === 'N') { doorX = midX; doorZ = z0; stepZ = z0 - 1; }
    else { doorX = midX; doorZ = z1; stepZ = z1 + 1; }
    setBlock(doorX, 1, doorZ, BLOCK.AIR);
    setBlock(doorX, 2, doorZ, BLOCK.AIR);
    setSurface(stepX, stepZ, BLOCK.PATH);

    // Stepped roof: full overhang, then a ridge along the long axis.
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) setBlock(x, 5, z, style.roof);
    }
    if (x1 - x0 >= z1 - z0) {
      for (let x = x0; x <= x1; x++) setBlock(x, 6, midZ, style.roof);
    } else {
      for (let z = z0; z <= z1; z++) setBlock(midX, 6, z, style.roof);
    }

    // One bed tucked into an interior corner away from the doorway.
    const bedX = doorSide === 'W' ? x1 - 1 : x0 + 1;
    const bedZ = doorSide === 'N' ? z1 - 1 : z0 + 1;
    setBlock(bedX, 1, bedZ, BLOCK.BED);
  };

  // --- Four houses around the plaza, each reached by a dirt path ---
  const sides = ['W', 'E', 'N', 'S'];
  for (let i = 0; i < sides.length; i++) {
    const side = sides[i];
    const style = styles[Math.floor(rv(10 + i) * styles.length)];
    const width = rv(20 + i) < 0.5 ? 5 : 7;
    const depth = rv(30 + i) < 0.5 ? 5 : 7;
    const jitter = Math.floor(rv(40 + i) * 3) - 1;
    const half = (width - 1) / 2;

    if (side === 'W') {
      const zc = jitter;
      buildHouse(-9 - depth + 1, -9, zc - half, zc + half, 'E', style);
      for (let x = -8; x <= -4; x++) for (let z = zc - 1; z <= zc + 1; z++) setSurface(x, z, BLOCK.PATH);
    } else if (side === 'E') {
      const zc = jitter;
      buildHouse(9, 9 + depth - 1, zc - half, zc + half, 'W', style);
      for (let x = 4; x <= 8; x++) for (let z = zc - 1; z <= zc + 1; z++) setSurface(x, z, BLOCK.PATH);
    } else if (side === 'N') {
      const xc = jitter;
      buildHouse(xc - half, xc + half, -9 - depth + 1, -9, 'S', style);
      for (let z = -8; z <= -4; z++) for (let x = xc - 1; x <= xc + 1; x++) setSurface(x, z, BLOCK.PATH);
    } else {
      const xc = jitter;
      buildHouse(xc - half, xc + half, 9, 9 + depth - 1, 'N', style);
      for (let z = 4; z <= 8; z++) for (let x = xc - 1; x <= xc + 1; x++) setSurface(x, z, BLOCK.PATH);
    }
  }

  // --- Optional extra houses on the diagonals ---
  const diagCount = Math.floor(rv(50) * 2.6); // 0, 1 or 2
  const diagSpots = [[12, 12], [12, -12], [-12, 12], [-12, -12]];
  const order = diagSpots
    .map((spot, idx) => ({ spot, k: rv(60 + idx) }))
    .sort((a, b) => a.k - b.k);
  for (let i = 0; i < Math.min(diagCount, order.length); i++) {
    const dx = order[i].spot[0];
    const dz = order[i].spot[1];
    const style = styles[Math.floor(rv(70 + i) * styles.length)];
    buildHouse(dx - 2, dx + 2, dz - 2, dz + 2, dx > 0 ? 'W' : 'E', style);
  }

  for (const c of cols.values()) c.blocks = Array.from(c.blocks);
  return { cx, cz, base, cols };
}

// Nearest village whose clearing contains the given world column, or null.
export function findVillage(wx, wz) {
  const gx0 = Math.floor((wx - VILLAGE_RADIUS) / VILLAGE_SPACING);
  const gx1 = Math.floor((wx + VILLAGE_RADIUS) / VILLAGE_SPACING);
  const gz0 = Math.floor((wz - VILLAGE_RADIUS) / VILLAGE_SPACING);
  const gz1 = Math.floor((wz + VILLAGE_RADIUS) / VILLAGE_SPACING);
  let best = null;
  let bestD = Infinity;
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const v = villageForCell(gx, gz);
      if (!v) continue;
      const d = Math.hypot(wx - v.cx, wz - v.cz);
      if (d <= VILLAGE_RADIUS && d < bestD) {
        best = v;
        bestD = d;
      }
    }
  }
  return best;
}

// Closest village in the grid cells around (wx, wz), regardless of distance.
export function nearestVillage(wx, wz, cellRadius = 1) {
  const gx = Math.floor(wx / VILLAGE_SPACING);
  const gz = Math.floor(wz / VILLAGE_SPACING);
  let best = null;
  let bestD = Infinity;
  for (let dz = -cellRadius; dz <= cellRadius; dz++) {
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      const v = villageForCell(gx + dx, gz + dz);
      if (!v) continue;
      const d = Math.hypot(wx - v.cx, wz - v.cz);
      if (d < bestD) {
        best = v;
        bestD = d;
      }
    }
  }
  return best;
}

function applyVillageToChunk(blocks, ox, oz, village) {
  const { cx, cz, base, cols } = village;
  const clearTop = Math.min(CHUNK_HEIGHT - 1, base + VILLAGE_CLEAR_HEIGHT);

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = oz + lz;
    const dz = wz - cz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = ox + lx;
      const dx = wx - cx;
      if (dx * dx + dz * dz > VILLAGE_RADIUS2) continue;

      const column = cols.get(dx + ',' + dz);
      const h = terrainHeight(wx, wz);

      // Fill dips below the village grade, clear hills and trees above it.
      for (let y = h + 1; y < base; y++) blocks[idx(lx, y, lz)] = BLOCK.DIRT;
      for (let y = base + 1; y <= clearTop; y++) blocks[idx(lx, y, lz)] = BLOCK.AIR;
      blocks[idx(lx, base, lz)] = column ? column.surface : BLOCK.GRASS;

      if (column) {
        const list = column.blocks;
        for (let i = 0; i < list.length; i++) {
          const y = base + list[i][0];
          if (y >= 0 && y < CHUNK_HEIGHT) blocks[idx(lx, y, lz)] = list[i][1];
        }
      }
    }
  }
}

function stampVillages(blocks, ox, oz) {
  const gx0 = Math.floor((ox - VILLAGE_RADIUS) / VILLAGE_SPACING);
  const gx1 = Math.floor((ox + CHUNK_SIZE - 1 + VILLAGE_RADIUS) / VILLAGE_SPACING);
  const gz0 = Math.floor((oz - VILLAGE_RADIUS) / VILLAGE_SPACING);
  const gz1 = Math.floor((oz + CHUNK_SIZE - 1 + VILLAGE_RADIUS) / VILLAGE_SPACING);

  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const village = villageForCell(gx, gz);
      if (village) applyVillageToChunk(blocks, ox, oz, village);
    }
  }
}

function generateOverworldChunk(chunk) {
  const blocks = chunk.blocks;
  const ox = chunk.cx * CHUNK_SIZE;
  const oz = chunk.cz * CHUNK_SIZE;

  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const wx = ox + x;
      const wz = oz + z;
      const h = terrainHeight(wx, wz);
      const beach = h <= WATER_LEVEL + 1;

      for (let y = 0; y <= h; y++) {
        let id;
        if (y === 0) id = BLOCK.BEDROCK;
        else if (y < h - 3) id = BLOCK.STONE;
        else if (y < h) id = beach ? BLOCK.SAND : BLOCK.DIRT;
        else id = beach ? BLOCK.SAND : BLOCK.GRASS;
        blocks[idx(x, y, z)] = id;
      }
      for (let y = h + 1; y <= WATER_LEVEL; y++) {
        blocks[idx(x, y, z)] = BLOCK.WATER;
      }
    }
  }

  for (let tz = oz - 3; tz <= oz + CHUNK_SIZE + 2; tz++) {
    for (let tx = ox - 3; tx <= ox + CHUNK_SIZE + 2; tx++) {
      const tree = treeAt(tx, tz);
      if (tree) stampTree(blocks, ox, oz, tx, tz, tree);
    }
  }

  stampVillages(blocks, ox, oz);

  const sanctuary = getPortalSanctuary();
  if (sanctuary) {
    const R = SANCTUARY_RADIUS;
    if (
      ox <= sanctuary.cx + R && ox + CHUNK_SIZE > sanctuary.cx - R &&
      oz <= sanctuary.cz + R && oz + CHUNK_SIZE > sanctuary.cz - R
    ) {
      applySanctuaryToChunk(blocks, ox, oz, sanctuary);
    }
  }

  chunk.generated = true;
}

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------

export class World {
  constructor(scene, opaqueMaterial, waterMaterial, dimension = 'overworld') {
    this.scene = scene;
    this.dimension = dimension;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.opaqueMaterial = opaqueMaterial;
    this.waterMaterial = waterMaterial;
    this.chunks = new Map();
    this.queue = [];
    this.lastCx = null;
    this.lastCz = null;
  }

  // Spawn location for this dimension, as { x, y, z, yaw, pitch }.
  spawnPoint() {
    if (this.dimension === 'nether') return dimensionArrival('nether', 'overworld', null);
    if (this.dimension === 'end') return dimensionArrival('end', 'overworld', null);
    for (let r = 0; r < 80; r++) {
      for (let i = -r; i <= r; i++) {
        const candidates = r === 0 ? [[0, 0]] : [[i, -r], [i, r], [-r, i], [r, i]];
        for (let k = 0; k < candidates.length; k++) {
          const x = candidates[k][0];
          const z = candidates[k][1];
          const h = terrainHeight(x, z);
          if (h > WATER_LEVEL + 2) {
            return { x: x + 0.5, y: h + 1.01, z: z + 0.5, yaw: 0, pitch: 0 };
          }
        }
      }
    }
    return { x: 0.5, y: CHUNK_HEIGHT - 10, z: 0.5, yaw: 0, pitch: 0 };
  }

  get meshCount() {
    let n = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.opaqueMesh || chunk.waterMesh) n++;
    }
    return n;
  }

  createChunk(cx, cz) {
    const key = chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) return existing;
    const chunk = {
      cx,
      cz,
      blocks: new Uint8Array(CHUNK_VOLUME),
      generated: false,
      dirty: true,
      opaqueMesh: null,
      waterMesh: null,
    };
    if (this.dimension === 'nether') generateNetherChunk(chunk);
    else if (this.dimension === 'end') generateEndChunk(chunk);
    else generateOverworldChunk(chunk);
    this.chunks.set(key, chunk);
    return chunk;
  }

  isLoaded(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    return !!(chunk && chunk.generated);
  }

  getBlock(x, y, z) {
    if (y < 0) return this.dimension === 'end' ? BLOCK.AIR : BLOCK.BEDROCK;
    if (y >= CHUNK_HEIGHT) return BLOCK.AIR;
    const chunk = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!chunk || !chunk.generated) return BLOCK.AIR;
    return chunk.blocks[idx(x & 15, y, z & 15)];
  }

  setBlock(x, y, z, id) {
    if (y < 0 || y >= CHUNK_HEIGHT) return false;
    const cx = x >> 4;
    const cz = z >> 4;
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk || !chunk.generated) return false;

    const lx = x & 15;
    const lz = z & 15;
    chunk.blocks[idx(lx, y, lz)] = id;
    chunk.dirty = true;

    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);
    return true;
  }

  markDirty(cx, cz) {
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (chunk && chunk.generated) chunk.dirty = true;
  }

  neighborsReady(chunk) {
    const offsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let i = 0; i < offsets.length; i++) {
      const chunk2 = this.chunks.get(chunkKey(chunk.cx + offsets[i][0], chunk.cz + offsets[i][1]));
      if (!chunk2 || !chunk2.generated) return false;
    }
    return true;
  }

  buildMesh(chunk) {
    const result = buildChunkGeometry(this, chunk);
    this.disposeMeshes(chunk);

    const px = chunk.cx * CHUNK_SIZE;
    const pz = chunk.cz * CHUNK_SIZE;

    if (result.opaqueGeo) {
      const mesh = new THREE.Mesh(result.opaqueGeo, this.opaqueMaterial);
      mesh.position.set(px, 0, pz);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      chunk.opaqueMesh = mesh;
      this.group.add(mesh);
    }
    if (result.waterGeo) {
      const mesh = new THREE.Mesh(result.waterGeo, this.waterMaterial);
      mesh.position.set(px, 0, pz);
      mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      chunk.waterMesh = mesh;
      this.group.add(mesh);
    }
    chunk.dirty = false;
  }

  disposeMeshes(chunk) {
    if (chunk.opaqueMesh) {
      this.group.remove(chunk.opaqueMesh);
      chunk.opaqueMesh.geometry.dispose();
      chunk.opaqueMesh = null;
    }
    if (chunk.waterMesh) {
      this.group.remove(chunk.waterMesh);
      chunk.waterMesh.geometry.dispose();
      chunk.waterMesh = null;
    }
  }

  rebuildQueue(pcx, pcz) {
    const list = [];
    for (let dz = -DATA_RADIUS; dz <= DATA_RADIUS; dz++) {
      for (let dx = -DATA_RADIUS; dx <= DATA_RADIUS; dx++) {
        const dist = Math.hypot(dx, dz);
        if (dist > DATA_RADIUS + 0.5) continue;
        list.push({ cx: pcx + dx, cz: pcz + dz, dist });
      }
    }
    list.sort((a, b) => a.dist - b.dist);
    this.queue = list;
  }

  unloadFar(pcx, pcz) {
    const limit = DATA_RADIUS + 0.5;
    for (const [key, chunk] of this.chunks) {
      const dist = Math.hypot(chunk.cx - pcx, chunk.cz - pcz);
      if (dist > limit) {
        this.disposeMeshes(chunk);
        this.chunks.delete(key);
      }
    }
  }

  processQueue() {
    let created = 0;
    for (let i = 0; i < this.queue.length; i++) {
      const q = this.queue[i];
      if (created >= DATA_PER_FRAME) break;
      if (!this.chunks.has(chunkKey(q.cx, q.cz))) {
        this.createChunk(q.cx, q.cz);
        created++;
      }
    }

    let meshed = 0;
    for (let i = 0; i < this.queue.length; i++) {
      const q = this.queue[i];
      if (meshed >= MESH_PER_FRAME) break;
      if (q.dist > RENDER_RADIUS + 0.5) break;
      const chunk = this.chunks.get(chunkKey(q.cx, q.cz));
      if (!chunk || !chunk.dirty) continue;
      if (!this.neighborsReady(chunk)) continue;
      this.buildMesh(chunk);
      meshed++;
    }
  }

  update(playerPos) {
    const pcx = Math.floor(playerPos.x / CHUNK_SIZE);
    const pcz = Math.floor(playerPos.z / CHUNK_SIZE);
    if (pcx !== this.lastCx || pcz !== this.lastCz) {
      this.lastCx = pcx;
      this.lastCz = pcz;
      this.rebuildQueue(pcx, pcz);
      this.unloadFar(pcx, pcz);
    }
    this.processQueue();
  }
}

// The Nether and The End: terrain generators, portal travel rules and sky/fog palettes.

import { CHUNK_SIZE, CHUNK_HEIGHT, SEED } from './constants.js';
import { BLOCK } from './blocks.js';
import { fbm2, rand2 } from './noise.js';

const idx = (x, y, z) => (y * CHUNK_SIZE + z) * CHUNK_SIZE + x;

export const DIMENSION_INFO = {
  overworld: { label: 'Overworld', sky: 0x86c5f0, fogNear: 46, fogFarScale: 1, liquidFog: 0x1a4f80 },
  nether: { label: 'The Nether', sky: 0x2e0b07, fogNear: 4, fogFarScale: 0.62, liquidFog: 0xbd5a12 },
  end: { label: 'The End', sky: 0x090614, fogNear: 22, fogFarScale: 1, liquidFog: 0x1a4f80 },
};

// Which dimension a portal block leads to from the given dimension (null = no travel).
export function portalTarget(dimension, blockId) {
  if (blockId === BLOCK.PORTAL) {
    if (dimension === 'overworld') return 'nether';
    if (dimension === 'nether') return 'overworld';
    return null;
  }
  if (blockId === BLOCK.END_PORTAL) return dimension === 'end' ? 'overworld' : 'end';
  return null;
}

// Where the player arrives after travelling. `sanctuary` is the Overworld portal site
// (from getPortalSanctuary in world.js); without it the caller falls back to world spawn.
export function dimensionArrival(to, from, sanctuary) {
  if (to === 'nether') return { x: -0.5, y: NETHER_SPAWN_Y, z: 0.5, yaw: 0, pitch: 0 };
  if (to === 'end') return { x: 0.5, y: END_SPAWN_Y, z: 6.5, yaw: 0, pitch: 0 };
  if (to === 'overworld' && sanctuary) {
    const { cx, cz, base } = sanctuary;
    if (from === 'end') {
      return { x: cx + 6.5, y: base + 1.02, z: cz + 4.5, yaw: 0, pitch: 0 };
    }
    return { x: cx - 6.5, y: base + 1.02, z: cz - 0.5, yaw: 0, pitch: 0 };
  }
  return null;
}

// ---------------------------------------------------------------------------
// The Nether
// ---------------------------------------------------------------------------

const NETHER_SEED = SEED + 77771;
const NETHER_LAVA_LEVEL = 12;

// Arrival plaza: flattened netherrack shelf around the origin with a return portal.
const PLAZA = {
  x0: -6, x1: 5, z0: -6, z1: 7,
  surface: 23,      // solid netherrack at y=23, player stands at y=24
  clearTop: 32,     // open air y=24..32, sealed ceiling y=33..47
  portalZ: -3,
};
export const NETHER_SPAWN_Y = PLAZA.surface + 1.02;

const NETHER_CORNERS = [[-5, 5], [4, 5], [-5, -5], [4, -5]];

function netherColumn(wx, wz) {
  const low = fbm2(wx * 0.021, wz * 0.021, NETHER_SEED + 11, 4);
  const mid = fbm2(wx * 0.06, wz * 0.06, NETHER_SEED + 23, 2);
  const floor = Math.max(5, Math.min(24, Math.round(14 + low * 6 + mid * 1.6)));
  const ceilWave = fbm2(wx * 0.017, wz * 0.017, NETHER_SEED + 37, 3);
  const ceil = Math.max(floor + 8, Math.min(CHUNK_HEIGHT - 3, Math.round(41 - ceilWave * 4.5 - mid * 1.2)));
  const pillar = fbm2(wx * 0.055, wz * 0.055, NETHER_SEED + 51, 2) > 0.4;
  const soul = fbm2(wx * 0.04, wz * 0.04, NETHER_SEED + 91, 2) > 0.34;
  return { floor, ceil, pillar, soul };
}

function stampNetherPlaza(blocks, ox, oz) {
  // Flatten the plaza rectangle: netherrack shelf, open chamber, solid ceiling above.
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = oz + lz;
    if (wz < PLAZA.z0 || wz > PLAZA.z1) continue;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = ox + lx;
      if (wx < PLAZA.x0 || wx > PLAZA.x1) continue;
      blocks[idx(lx, 0, lz)] = BLOCK.BEDROCK;
      for (let y = 1; y <= PLAZA.surface; y++) blocks[idx(lx, y, lz)] = BLOCK.NETHERRACK;
      for (let y = PLAZA.surface + 1; y <= PLAZA.clearTop; y++) blocks[idx(lx, y, lz)] = BLOCK.AIR;
      for (let y = PLAZA.clearTop + 1; y < CHUNK_HEIGHT - 1; y++) blocks[idx(lx, y, lz)] = BLOCK.NETHERRACK;
      blocks[idx(lx, CHUNK_HEIGHT - 1, lz)] = BLOCK.BEDROCK;
    }
  }

  const put = (wx, y, wz, id) => {
    const lx = wx - ox;
    const lz = wz - oz;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
    if (wx < PLAZA.x0 || wx > PLAZA.x1 || wz < PLAZA.z0 || wz > PLAZA.z1) return;
    if (y < 0 || y >= CHUNK_HEIGHT) return;
    blocks[idx(lx, y, lz)] = id;
  };

  const S = PLAZA.surface;
  const z = PLAZA.portalZ;
  // Obsidian frame: bottom row at ground level, side columns, top row with glowstone corners.
  for (let x = -2; x <= 1; x++) put(x, S, z, BLOCK.OBSIDIAN);
  for (let y = S + 1; y <= S + 4; y++) {
    put(-2, y, z, BLOCK.OBSIDIAN);
    put(1, y, z, BLOCK.OBSIDIAN);
  }
  for (let x = -2; x <= 1; x++) put(x, S + 5, z, BLOCK.OBSIDIAN);
  put(-2, S + 5, z, BLOCK.GLOWSTONE);
  put(1, S + 5, z, BLOCK.GLOWSTONE);
  // Swirling portal blocks inside the frame.
  for (let x = -1; x <= 0; x++) {
    for (let y = S + 1; y <= S + 3; y++) put(x, y, z, BLOCK.PORTAL);
  }
  // Ground lamps at the plaza corners.
  for (let i = 0; i < NETHER_CORNERS.length; i++) {
    put(NETHER_CORNERS[i][0], S + 1, NETHER_CORNERS[i][1], BLOCK.GLOWSTONE);
  }
}

export function generateNetherChunk(chunk) {
  const blocks = chunk.blocks;
  const ox = chunk.cx * CHUNK_SIZE;
  const oz = chunk.cz * CHUNK_SIZE;

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = oz + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = ox + lx;
      const { floor, ceil, pillar, soul } = netherColumn(wx, wz);

      blocks[idx(lx, 0, lz)] = BLOCK.BEDROCK;
      for (let y = 1; y <= floor; y++) {
        let id = BLOCK.NETHERRACK;
        if (soul && y >= floor - 2 && floor >= NETHER_LAVA_LEVEL) id = BLOCK.SOUL_SAND;
        blocks[idx(lx, y, lz)] = id;
      }
      // Lava lakes fill low basins up to the lava level.
      if (floor < NETHER_LAVA_LEVEL) {
        for (let y = floor + 1; y <= NETHER_LAVA_LEVEL; y++) blocks[idx(lx, y, lz)] = BLOCK.LAVA;
      }
      // Column: netherrack connecting floor to ceiling (big pillars / cavern walls).
      if (pillar) {
        for (let y = floor + 1; y < ceil; y++) blocks[idx(lx, y, lz)] = BLOCK.NETHERRACK;
      }
      // Hanging glowstone clusters just under the ceiling.
      if (rand2(wx, wz, NETHER_SEED + 131) < 0.018) {
        const gy = ceil - 1;
        if (gy > floor + 1) blocks[idx(lx, gy, lz)] = BLOCK.GLOWSTONE;
      }
      // Cavern ceiling with a bedrock lid.
      for (let y = ceil; y < CHUNK_HEIGHT - 1; y++) blocks[idx(lx, y, lz)] = BLOCK.NETHERRACK;
      blocks[idx(lx, CHUNK_HEIGHT - 1, lz)] = BLOCK.BEDROCK;
    }
  }

  stampNetherPlaza(blocks, ox, oz);
  chunk.generated = true;
}

// ---------------------------------------------------------------------------
// The End
// ---------------------------------------------------------------------------

const END_SEED = SEED + 91337;
const END_SURFACE = 23; // flattened centre shelf; player stands at y=24
const END_RADIUS = 46;  // main island radius
export const END_SPAWN_Y = END_SURFACE + 1.02;

// Small floating islands out in the void.
const SATELLITES = [
  { x: 78, z: 24, r: 10, top: 21 },
  { x: -64, z: 58, r: 8, top: 17 },
  { x: 44, z: -86, r: 11, top: 23 },
  { x: -92, z: -52, r: 9, top: 19 },
  { x: 132, z: 74, r: 12, top: 25 },
];

const PILLARS = (() => {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (rand2(i, 3, END_SEED + 5) - 0.5) * 0.7;
    const rad = 20 + rand2(i, 7, END_SEED + 9) * 10;
    out.push({
      x: Math.round(Math.cos(a) * rad),
      z: Math.round(Math.sin(a) * rad),
      h: 12 + Math.floor(rand2(i, 11, END_SEED + 13) * 12),
    });
  }
  return out;
})();

// Returns { top, bottom } of the island column at wx, wz, or null over the void.
function endColumn(wx, wz) {
  const r = Math.hypot(wx, wz);
  if (r <= END_RADIUS) {
    const edge = 1 - r / END_RADIUS; // 1 at centre -> 0 at rim
    const noise = fbm2(wx * 0.03, wz * 0.03, END_SEED + 11, 3);
    const rimDrop = edge < 0.25 ? (edge - 0.25) * 10 : 0;
    const top = Math.round(23 + noise * 2.2 + rimDrop);
    const thickness = Math.max(1, Math.round(18 * Math.pow(edge, 0.8)));
    return { top, bottom: Math.max(2, top - thickness) };
  }
  for (let i = 0; i < SATELLITES.length; i++) {
    const s = SATELLITES[i];
    const d = Math.hypot(wx - s.x, wz - s.z);
    if (d > s.r) continue;
    const t = 1 - (d / s.r) * (d / s.r);
    const noise = fbm2(wx * 0.09, wz * 0.09, END_SEED + 29 + i * 7, 2);
    const top = Math.round(s.top + noise * 1.6 * t);
    const thickness = Math.max(1, Math.round(6 * t));
    return { top, bottom: Math.max(2, top - thickness) };
  }
  return null;
}

function pillarAt(wx, wz) {
  for (let i = 0; i < PILLARS.length; i++) {
    const p = PILLARS[i];
    const dx = wx - p.x;
    const dz = wz - p.z;
    if (dx * dx + dz * dz <= 2) return p;
  }
  return null;
}

function stampEndCentre(blocks, ox, oz) {
  // Flatten the landing shelf around the central exit portal.
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = oz + lz;
    if (wz < -7 || wz > 7) continue;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = ox + lx;
      if (wx < -7 || wx > 7) continue;
      if (wx * wx + wz * wz > 49) continue;
      for (let y = 2; y <= END_SURFACE; y++) blocks[idx(lx, y, lz)] = BLOCK.END_STONE;
      for (let y = END_SURFACE + 1; y <= 36; y++) blocks[idx(lx, y, lz)] = BLOCK.AIR;
    }
  }

  const put = (wx, y, wz, id) => {
    const lx = wx - ox;
    const lz = wz - oz;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
    if (wx < -2 || wx > 2 || wz < -2 || wz > 2) return;
    if (y < 0 || y >= CHUNK_HEIGHT) return;
    blocks[idx(lx, y, lz)] = id;
  };

  // Bedrock basin (5x5 at surface level) with the 3x3 end portal hovering one block above it,
  // and obsidian corner posts topped with glowstone.
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) put(x, END_SURFACE, z, BLOCK.BEDROCK);
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) put(x, END_SURFACE + 1, z, BLOCK.END_PORTAL);
  }
  const corners = [[-2, -2], [2, -2], [-2, 2], [2, 2]];
  for (let i = 0; i < corners.length; i++) {
    const cx = corners[i][0];
    const cz = corners[i][1];
    for (let y = END_SURFACE + 1; y <= END_SURFACE + 3; y++) put(cx, y, cz, BLOCK.OBSIDIAN);
    put(cx, END_SURFACE + 4, cz, BLOCK.GLOWSTONE);
  }
}

export function generateEndChunk(chunk) {
  const blocks = chunk.blocks;
  const ox = chunk.cx * CHUNK_SIZE;
  const oz = chunk.cz * CHUNK_SIZE;

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = oz + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = ox + lx;
      const col = endColumn(wx, wz);
      if (!col) continue;
      for (let y = col.bottom; y <= col.top; y++) blocks[idx(lx, y, lz)] = BLOCK.END_STONE;

      const pillar = pillarAt(wx, wz);
      if (pillar && Math.hypot(wx, wz) <= END_RADIUS) {
        const cap = col.top + pillar.h;
        for (let y = col.top + 1; y <= cap && y < CHUNK_HEIGHT; y++) blocks[idx(lx, y, lz)] = BLOCK.OBSIDIAN;
        if (cap + 1 < CHUNK_HEIGHT) blocks[idx(lx, cap + 1, lz)] = BLOCK.GLOWSTONE;
      }
    }
  }

  stampEndCentre(blocks, ox, oz);
  chunk.generated = true;
}

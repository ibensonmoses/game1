import * as THREE from 'three';

export const TILE_SIZE = 16;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;

// Tile ids inside the atlas.
export const T = {
  grassTop: 0,
  grassSide: 1,
  dirt: 2,
  stone: 3,
  cobble: 4,
  sand: 5,
  logSide: 6,
  logTop: 7,
  leaves: 8,
  planks: 9,
  bricks: 10,
  water: 11,
  bedrock: 12,
  path: 13,
  netherrack: 14,
  soulSand: 15,
  lava: 16,
  glowstone: 17,
  obsidian: 18,
  portal: 19,
  endStone: 20,
  endPortal: 21,
  bedTop: 22,
  bedSide: 23,
  craftingTableTop: 24,
  craftingTableSide: 25,
};

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  LOG: 5,
  LEAVES: 6,
  WATER: 7,
  PLANKS: 8,
  COBBLE: 9,
  BRICKS: 10,
  BEDROCK: 11,
  PATH: 12,
  NETHERRACK: 13,
  SOUL_SAND: 14,
  LAVA: 15,
  GLOWSTONE: 16,
  OBSIDIAN: 17,
  PORTAL: 18,
  END_STONE: 19,
  END_PORTAL: 20,
  BED: 21,
  CRAFTING_TABLE: 22,
};

export const BLOCK_DEFS = {
  [BLOCK.GRASS]: { name: 'Grass Block', solid: true, opaque: true, top: T.grassTop, side: T.grassSide, bottom: T.dirt },
  [BLOCK.DIRT]: { name: 'Dirt', solid: true, opaque: true, top: T.dirt, side: T.dirt, bottom: T.dirt },
  [BLOCK.STONE]: { name: 'Stone', solid: true, opaque: true, top: T.stone, side: T.stone, bottom: T.stone },
  [BLOCK.SAND]: { name: 'Sand', solid: true, opaque: true, top: T.sand, side: T.sand, bottom: T.sand },
  [BLOCK.LOG]: { name: 'Oak Log', solid: true, opaque: true, top: T.logTop, side: T.logSide, bottom: T.logTop },
  [BLOCK.LEAVES]: { name: 'Leaves', solid: true, opaque: true, top: T.leaves, side: T.leaves, bottom: T.leaves },
  [BLOCK.WATER]: { name: 'Water', solid: false, opaque: false, top: T.water, side: T.water, bottom: T.water },
  [BLOCK.PLANKS]: { name: 'Oak Planks', solid: true, opaque: true, top: T.planks, side: T.planks, bottom: T.planks },
  [BLOCK.COBBLE]: { name: 'Cobblestone', solid: true, opaque: true, top: T.cobble, side: T.cobble, bottom: T.cobble },
  [BLOCK.BRICKS]: { name: 'Bricks', solid: true, opaque: true, top: T.bricks, side: T.bricks, bottom: T.bricks },
  [BLOCK.BEDROCK]: { name: 'Bedrock', solid: true, opaque: true, top: T.bedrock, side: T.bedrock, bottom: T.bedrock },
  [BLOCK.PATH]: { name: 'Dirt Path', solid: true, opaque: true, top: T.path, side: T.path, bottom: T.path },
  [BLOCK.NETHERRACK]: { name: 'Netherrack', solid: true, opaque: true, top: T.netherrack, side: T.netherrack, bottom: T.netherrack },
  [BLOCK.SOUL_SAND]: { name: 'Soul Sand', solid: true, opaque: true, top: T.soulSand, side: T.soulSand, bottom: T.soulSand },
  [BLOCK.LAVA]: { name: 'Lava', solid: false, opaque: false, top: T.lava, side: T.lava, bottom: T.lava },
  [BLOCK.GLOWSTONE]: { name: 'Glowstone', solid: true, opaque: true, top: T.glowstone, side: T.glowstone, bottom: T.glowstone },
  [BLOCK.OBSIDIAN]: { name: 'Obsidian', solid: true, opaque: true, top: T.obsidian, side: T.obsidian, bottom: T.obsidian },
  [BLOCK.PORTAL]: { name: 'Nether Portal', solid: false, opaque: false, top: T.portal, side: T.portal, bottom: T.portal },
  [BLOCK.END_STONE]: { name: 'End Stone', solid: true, opaque: true, top: T.endStone, side: T.endStone, bottom: T.endStone },
  [BLOCK.END_PORTAL]: { name: 'End Portal', solid: false, opaque: false, top: T.endPortal, side: T.endPortal, bottom: T.endPortal },
  [BLOCK.BED]: { name: 'Bed', solid: true, opaque: true, top: T.bedTop, side: T.bedSide, bottom: T.planks },
  [BLOCK.CRAFTING_TABLE]: { name: 'Crafting Table', solid: true, opaque: true, top: T.craftingTableTop, side: T.craftingTableSide, bottom: T.planks },
};

export function isSolid(id) {
  return id !== BLOCK.AIR && BLOCK_DEFS[id] !== undefined && BLOCK_DEFS[id].solid === true;
}

export function isOpaque(id) {
  return id !== BLOCK.AIR && BLOCK_DEFS[id] !== undefined && BLOCK_DEFS[id].opaque === true;
}

// ---------------------------------------------------------------------------
// Procedural pixel-art textures (no external assets).
// ---------------------------------------------------------------------------

function h2(x, y, s) {
  let v = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 362437);
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  v ^= v >>> 16;
  return (v >>> 0) / 4294967296;
}

const byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
const col = (r, g, b, v = 1, a = 255) => [byte(r * v), byte(g * v), byte(b * v), a];

function dirtPixel(x, y) {
  const v = 0.86 + h2(x, y, 21) * 0.24 + h2(x >> 1, y >> 1, 22) * 0.08;
  const d = h2(x, y, 23) < 0.08 ? 0.82 : 1;
  return col(138, 99, 66, v * d);
}

const TILE_PAINTERS = {
  [T.grassTop]: (x, y) => {
    const v = 0.84 + h2(x, y, 1) * 0.26 + h2(x >> 1, y >> 1, 2) * 0.1;
    const d = h2(x, y, 3) < 0.08 ? 0.86 : 1;
    return col(98, 162, 58, v * d);
  },

  [T.grassSide]: (x, y) => {
    const depth = 3 + Math.floor(h2(x, 0, 11) * 4);
    if (y < depth) {
      const v = 0.82 + h2(x, y, 12) * 0.22;
      return col(90, 152, 54, v);
    }
    return dirtPixel(x, y);
  },

  [T.dirt]: dirtPixel,

  [T.stone]: (x, y) => {
    const v = 0.8 + h2(x, y, 31) * 0.2 + h2(x >> 1, y >> 1, 32) * 0.22;
    const streak = h2(x >> 2, y, 33) > 0.86 ? 0.86 : 1;
    return col(128, 128, 134, v * streak);
  },

  [T.cobble]: (x, y) => {
    const row = y >> 2;
    const cx = x + (row % 2) * 2;
    const mortar = (y & 3) === 3 || (cx & 3) === 0;
    if (mortar) {
      return col(92, 92, 98, 0.85 + h2(x, y, 41) * 0.3);
    }
    const v = 0.8 + h2(cx >> 2, row, 42) * 0.28 + h2(x, y, 43) * 0.12;
    return col(132, 132, 138, v);
  },

  [T.sand]: (x, y) => {
    const v = 0.94 + h2(x, y, 51) * 0.14 - (h2(x, y, 52) < 0.07 ? 0.14 : 0);
    return col(222, 206, 152, v);
  },

  [T.logSide]: (x, y) => {
    let v = 0.76 + h2(x, 0, 61) * 0.28 + h2(x, y, 62) * 0.1;
    if (h2(x, 0, 63) < 0.18) v *= 0.78;
    return col(110, 80, 46, v);
  },

  [T.logTop]: (x, y) => {
    const dx = x - 7.5;
    const dy = y - 7.5;
    const r = Math.hypot(dx, dy);
    if (r > 7.1) {
      return col(96, 68, 38, 0.8 + h2(x, y, 71) * 0.35);
    }
    const ring = Math.sin(r * 2.2 + h2(x, y, 72) * 1.4);
    return col(170, 140, 94, 0.86 + ring * 0.12);
  },

  [T.leaves]: (x, y) => {
    if (h2(x, y, 81) < 0.13) return col(22, 54, 20, 1);
    const v = 0.72 + h2(x >> 1, y >> 1, 82) * 0.42 + h2(x, y, 83) * 0.12;
    return col(60, 118, 46, v);
  },

  [T.planks]: (x, y) => {
    const board = y >> 2;
    const v = 0.9 + h2(x, board, 91) * 0.16 + h2(x >> 2, y, 92) * 0.08;
    if ((y & 3) === 3 || x === (board * 7 + 3) % 16) {
      return col(124, 94, 60, 1);
    }
    return col(178, 140, 92, v);
  },

  [T.bricks]: (x, y) => {
    const row = y >> 2;
    const cx = x + (row % 2) * 4;
    const mortar = (y & 3) === 3 || (cx & 7) === 7;
    if (mortar) return col(200, 196, 190, 0.94 + h2(x, y, 101) * 0.1);
    const v = 0.86 + h2(cx >> 3, row, 102) * 0.22 + h2(x, y, 103) * 0.1;
    return col(158, 74, 58, v);
  },

  [T.water]: (x, y) => {
    const wave = Math.sin((x + y * 0.6) * 0.9) * 0.06 + Math.sin(x * 0.5 - y * 0.3) * 0.04;
    return col(58, 132, 228, 0.95 + wave);
  },

  [T.bedrock]: (x, y) => {
    const v = 0.55 + h2(x, y, 111) * 0.7 + h2(x >> 1, y >> 1, 112) * 0.35;
    const dark = h2(x, y, 113) < 0.2 ? 0.8 : 1;
    return col(64, 64, 72, v * dark);
  },

  [T.path]: (x, y) => {
    const v = 0.88 + h2(x, y, 121) * 0.2 + h2(x >> 1, y >> 1, 122) * 0.08;
    const speck = h2(x, y, 123) < 0.1 ? 0.84 : 1;
    return col(178, 148, 96, v * speck);
  },

  [T.netherrack]: (x, y) => {
    const v = 0.72 + h2(x, y, 131) * 0.34 + h2(x >> 1, y >> 1, 132) * 0.22;
    const dark = h2(x, y, 133) < 0.16 ? 0.72 : 1;
    return col(118, 42, 44, v * dark);
  },

  [T.soulSand]: (x, y) => {
    const v = 0.78 + h2(x >> 1, y >> 1, 141) * 0.26 + h2(x, y, 142) * 0.14;
    const face = (x + y * 3) % 9 === 0 && h2(x, y, 143) < 0.5 ? 0.62 : 1;
    return col(86, 62, 50, v * face);
  },

  [T.lava]: (x, y) => {
    const swirl = Math.sin(x * 0.7 + y * 0.4) * 0.5 + 0.5;
    const hot = h2(x >> 1, y >> 1, 152) > 0.58;
    const v = 0.85 + h2(x, y, 151) * 0.25;
    return hot ? col(255, 196, 68, 0.92 + swirl * 0.1) : col(232, 104, 26, v * (0.82 + swirl * 0.2));
  },

  [T.glowstone]: (x, y) => {
    const v = 0.82 + h2(x, y, 161) * 0.3;
    const spark = h2(x >> 1, y >> 1, 162) > 0.52 ? 1.12 : 1;
    return col(228, 188, 96, v * spark);
  },

  [T.obsidian]: (x, y) => {
    const v = 0.7 + h2(x, y, 171) * 0.3 + h2(x >> 1, y >> 1, 172) * 0.25;
    const glint = h2(x, y, 173) < 0.09 ? 1.85 : 1;
    return col(34, 24, 54, v * glint);
  },

  [T.portal]: (x, y) => {
    const swirl = Math.sin(x * 0.8 + y * 0.55 + h2(x, y, 183) * 1.6) * 0.5 + 0.5;
    return col(152, 58, 232, 0.8 + swirl * 0.45);
  },

  [T.endStone]: (x, y) => {
    const v = 0.88 + h2(x, y, 191) * 0.18 + h2(x >> 1, y >> 1, 192) * 0.12;
    const speck = h2(x, y, 193) < 0.1 ? 0.86 : 1;
    return col(222, 218, 158, v * speck);
  },

  [T.endPortal]: (x, y) => {
    const star = h2(x, y, 203);
    if (star > 0.9) return col(180, 255, 232, 1);
    if (star > 0.76) return col(96, 190, 168, 0.95);
    const ring = Math.sin(x * 0.9 + y * 0.5) * 0.12;
    return col(16, 42, 52, 0.9 + ring);
  },

  [T.bedTop]: (x, y) => {
    if (y < 5) {
      const v = 0.93 + h2(x, y, 211) * 0.08;
      return col(236, 232, 222, v);
    }
    const fold = y === 5 ? 0.8 : 1;
    const seam = x % 8 === 0 || y % 5 === 0 ? 0.84 : 1;
    const v = 0.9 + h2(x, y, 212) * 0.16;
    return col(178, 42, 46, v * fold * seam);
  },

  [T.bedSide]: (x, y) => {
    if (y >= 11) {
      const v = 0.86 + h2(x, y, 221) * 0.2;
      return col(122, 92, 58, v);
    }
    if (y < 4) {
      const v = 0.93 + h2(x, y, 222) * 0.08;
      return col(236, 232, 222, v);
    }
    const fold = y === 4 ? 0.82 : 1;
    const v = 0.88 + h2(x, y, 223) * 0.16;
    return col(178, 42, 46, v * fold);
  },

  [T.craftingTableTop]: (x, y) => {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    if (border) return col(112, 82, 50, 0.92 + h2(x, y, 231) * 0.14);
    const gridLine = x === 5 || x === 10 || y === 5 || y === 10;
    if (gridLine) return col(122, 90, 56, 1);
    const v = 0.9 + h2(x >> 1, y >> 1, 232) * 0.18;
    return col(186, 144, 94, v);
  },

  [T.craftingTableSide]: (x, y) => {
    if (y < 4) return col(158, 120, 78, 0.94 + h2(x, y, 241) * 0.12);
    const board = y >> 2;
    const seam = (y & 3) === 3 || x === 15;
    const v = 0.86 + h2(x, board, 242) * 0.16;
    if (seam) return col(118, 88, 54, 1);
    // Dark tool silhouettes hanging on the side of the table.
    if (x >= 3 && x <= 5 && y >= 5 && y <= 11) return col(74, 74, 80, v);
    if (y >= 7 && y <= 9 && x >= 8 && x <= 13) return col(96, 72, 48, v);
    return col(172, 134, 88, v);
  },
};

export function createAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE_SIZE;
  canvas.height = ATLAS_ROWS * TILE_SIZE;

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  for (const key of Object.keys(TILE_PAINTERS)) {
    const tile = Number(key);
    const painter = TILE_PAINTERS[key];
    const colIndex = tile % ATLAS_COLS;
    const rowIndex = Math.floor(tile / ATLAS_COLS);
    const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const [r, g, b, a] = painter(x, y);
        const i = (y * TILE_SIZE + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
        img.data[i + 3] = a;
      }
    }
    ctx.putImageData(img, colIndex * TILE_SIZE, rowIndex * TILE_SIZE);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  const opaqueMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    fog: true,
  });

  const waterMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });

  return { canvas, texture, opaqueMaterial, waterMaterial };
}

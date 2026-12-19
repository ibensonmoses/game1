import * as THREE from 'three';
import { BLOCK, BLOCK_DEFS, isOpaque, ATLAS_COLS, ATLAS_ROWS } from './blocks.js';
import { CHUNK_SIZE, CHUNK_HEIGHT, chunkKey } from './constants.js';

// Face order: +X, -X, +Y, -Y, +Z, -Z.
// Corners are in counter-clockwise order seen from outside the block.
const FACES = [
  { dir: [1, 0, 0], shade: 0.76, tile: 'side', corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { dir: [-1, 0, 0], shade: 0.76, tile: 'side', corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { dir: [0, 1, 0], shade: 1.0, tile: 'top', corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.52, tile: 'bottom', corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], shade: 0.88, tile: 'side', corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], shade: 0.88, tile: 'side', corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const UV_CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const INSET = 0.0015;

function tileUV(tile) {
  const col = tile % ATLAS_COLS;
  const row = Math.floor(tile / ATLAS_COLS);
  return [
    (col + INSET) / ATLAS_COLS,
    1 - (row + 1 - INSET) / ATLAS_ROWS,
    (col + 1 - INSET) / ATLAS_COLS,
    1 - (row + INSET) / ATLAS_ROWS,
  ];
}

function isTranslucent(id) {
  return id === BLOCK.WATER || id === BLOCK.PORTAL || id === BLOCK.END_PORTAL;
}

function faceVisible(id, nb) {
  if (isOpaque(id)) return !isOpaque(nb);
  if (id === BLOCK.AIR) return false;
  // Fluids and portals: draw the face unless the neighbour is the same id or an opaque solid.
  return nb !== id && !isOpaque(nb);
}

function newBucket() {
  return { positions: [], uvs: [], colors: [], indices: [] };
}

function toGeometry(bucket) {
  if (bucket.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(bucket.colors, 3));
  geo.setIndex(bucket.indices);
  geo.computeBoundingSphere();
  return geo;
}

export function buildChunkGeometry(world, chunk) {
  const S = CHUNK_SIZE;
  const H = CHUNK_HEIGHT;
  const P = S + 2;
  const padded = new Uint8Array(P * P * (H + 2));
  const pIdx = (x, y, z) => ((y + 1) * P + (z + 1)) * P + (x + 1);

  const blocks = chunk.blocks;
  for (let y = 0; y < H; y++) {
    for (let z = 0; z < S; z++) {
      const rowBase = (y * S + z) * S;
      for (let x = 0; x < S; x++) padded[pIdx(x, y, z)] = blocks[rowBase + x];
    }
  }
  // Treat everything below the world as solid so bedrock bottoms are culled.
  for (let z = 0; z < S; z++) {
    for (let x = 0; x < S; x++) padded[pIdx(x, -1, z)] = BLOCK.BEDROCK;
  }

  const west = world.chunks.get(chunkKey(chunk.cx - 1, chunk.cz));
  const east = world.chunks.get(chunkKey(chunk.cx + 1, chunk.cz));
  const north = world.chunks.get(chunkKey(chunk.cx, chunk.cz - 1));
  const south = world.chunks.get(chunkKey(chunk.cx, chunk.cz + 1));

  for (let y = 0; y < H; y++) {
    const slice = y * S * S;
    if (west && west.generated) {
      for (let z = 0; z < S; z++) padded[pIdx(-1, y, z)] = west.blocks[slice + z * S + (S - 1)];
    }
    if (east && east.generated) {
      for (let z = 0; z < S; z++) padded[pIdx(S, y, z)] = east.blocks[slice + z * S];
    }
    if (north && north.generated) {
      for (let x = 0; x < S; x++) padded[pIdx(x, y, -1)] = north.blocks[slice + (S - 1) * S + x];
    }
    if (south && south.generated) {
      for (let x = 0; x < S; x++) padded[pIdx(x, y, S)] = south.blocks[slice + x];
    }
  }

  const opaque = newBucket();
  const water = newBucket();

  for (let y = 0; y < H; y++) {
    for (let z = 0; z < S; z++) {
      for (let x = 0; x < S; x++) {
        const id = blocks[(y * S + z) * S + x];
        if (id === BLOCK.AIR) continue;
        const def = BLOCK_DEFS[id];
        if (!def) continue;
        const bucket = isTranslucent(id) ? water : opaque;

        for (let f = 0; f < FACES.length; f++) {
          const face = FACES[f];
          const dx = face.dir[0];
          const dy = face.dir[1];
          const dz = face.dir[2];
          const nb = padded[pIdx(x + dx, y + dy, z + dz)];
          if (!faceVisible(id, nb)) continue;

          const [u0, v0, u1, v1] = tileUV(def[face.tile]);
          const base = bucket.positions.length / 3;
          const corners = face.corners;
          for (let i = 0; i < 4; i++) {
            const c = corners[i];
            bucket.positions.push(x + c[0], y + c[1], z + c[2]);
            const du = UV_CORNERS[i][0];
            const dv = UV_CORNERS[i][1];
            bucket.uvs.push(u0 + du * (u1 - u0), v0 + dv * (v1 - v0));
            bucket.colors.push(face.shade, face.shade, face.shade);
          }
          bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }

  return {
    opaqueGeo: toGeometry(opaque),
    waterGeo: toGeometry(water),
    faceCount: (opaque.indices.length + water.indices.length) / 6,
  };
}

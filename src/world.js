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
const TREE_DENSITY = 0.016;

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

function generateChunkData(chunk) {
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

  chunk.generated = true;
}

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------

export class World {
  constructor(scene, opaqueMaterial, waterMaterial) {
    this.scene = scene;
    this.opaqueMaterial = opaqueMaterial;
    this.waterMaterial = waterMaterial;
    this.chunks = new Map();
    this.queue = [];
    this.lastCx = null;
    this.lastCz = null;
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
    generateChunkData(chunk);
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
    if (y < 0) return BLOCK.BEDROCK;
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
      this.scene.add(mesh);
    }
    if (result.waterGeo) {
      const mesh = new THREE.Mesh(result.waterGeo, this.waterMaterial);
      mesh.position.set(px, 0, pz);
      mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      chunk.waterMesh = mesh;
      this.scene.add(mesh);
    }
    chunk.dirty = false;
  }

  disposeMeshes(chunk) {
    if (chunk.opaqueMesh) {
      this.scene.remove(chunk.opaqueMesh);
      chunk.opaqueMesh.geometry.dispose();
      chunk.opaqueMesh = null;
    }
    if (chunk.waterMesh) {
      this.scene.remove(chunk.waterMesh);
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

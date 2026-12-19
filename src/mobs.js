// Hostile night monsters: types, spawning, simple AI, collisions, combat and meshes.

import * as THREE from 'three';
import { BLOCK, isSolid } from './blocks.js';
import { CHUNK_HEIGHT } from './constants.js';

export const MOB_TYPES = {
  zombie: {
    name: 'Zombie', hp: 20, speed: 2.15, damage: 3, reach: 1.65, attackCooldown: 1.0,
    height: 1.82, halfWidth: 0.3, explode: false,
    parts: [
      [0.24, 0.72, 0.24, -0.14, 0.36, 0, 0x3a3688],
      [0.24, 0.72, 0.24, 0.14, 0.36, 0, 0x3a3688],
      [0.5, 0.66, 0.28, 0, 1.05, 0, 0x2f8f9a],
      [0.44, 0.44, 0.44, 0, 1.6, 0, 0x4f8f3f],
      [0.09, 0.09, 0.06, -0.11, 1.64, 0.23, 0x0c1a0c],
      [0.09, 0.09, 0.06, 0.11, 1.64, 0.23, 0x0c1a0c],
      [0.2, 0.2, 0.58, -0.37, 1.33, 0.29, 0x4f8f3f],
      [0.2, 0.2, 0.58, 0.37, 1.33, 0.29, 0x4f8f3f],
    ],
  },
  skeleton: {
    name: 'Skeleton', hp: 14, speed: 2.45, damage: 2, reach: 1.8, attackCooldown: 0.9,
    height: 1.8, halfWidth: 0.28, explode: false,
    parts: [
      [0.1, 0.74, 0.1, -0.11, 0.37, 0, 0xd9d9d0],
      [0.1, 0.74, 0.1, 0.11, 0.37, 0, 0xd9d9d0],
      [0.34, 0.62, 0.16, 0, 1.06, 0, 0xcfcfc4],
      [0.4, 0.4, 0.4, 0, 1.57, 0, 0xe3e3da],
      [0.09, 0.09, 0.06, -0.1, 1.61, 0.21, 0x151515],
      [0.09, 0.09, 0.06, 0.1, 1.61, 0.21, 0x151515],
      [0.09, 0.09, 0.52, -0.25, 1.28, 0.25, 0xd9d9d0],
      [0.09, 0.09, 0.52, 0.25, 1.28, 0.25, 0xd9d9d0],
    ],
  },
  spider: {
    name: 'Spider', hp: 12, speed: 3.1, damage: 2, reach: 1.5, attackCooldown: 0.7,
    height: 0.9, halfWidth: 0.42, explode: false,
    parts: [
      [0.7, 0.34, 0.62, 0, 0.42, -0.08, 0x2a2422],
      [0.4, 0.34, 0.38, 0, 0.4, 0.4, 0x33292a],
      [0.07, 0.05, 0.06, -0.1, 0.44, 0.6, 0xd4322a],
      [0.07, 0.05, 0.06, 0.1, 0.44, 0.6, 0xd4322a],
      [0.62, 0.09, 0.09, -0.5, 0.32, -0.34, 0x241f1e],
      [0.62, 0.09, 0.09, 0.5, 0.32, -0.34, 0x241f1e],
      [0.62, 0.09, 0.09, -0.5, 0.32, -0.12, 0x241f1e],
      [0.62, 0.09, 0.09, 0.5, 0.32, -0.12, 0x241f1e],
      [0.62, 0.09, 0.09, -0.5, 0.32, 0.1, 0x241f1e],
      [0.62, 0.09, 0.09, 0.5, 0.32, 0.1, 0x241f1e],
      [0.62, 0.09, 0.09, -0.5, 0.32, 0.32, 0x241f1e],
      [0.62, 0.09, 0.09, 0.5, 0.32, 0.32, 0x241f1e],
    ],
  },
  creeper: {
    name: 'Creeper', hp: 16, speed: 2.05, damage: 6, reach: 1.7, attackCooldown: 1.2,
    height: 1.7, halfWidth: 0.3, explode: true,
    parts: [
      [0.22, 0.5, 0.22, -0.14, 0.25, -0.14, 0x3f7f37],
      [0.22, 0.5, 0.22, 0.14, 0.25, -0.14, 0x3f7f37],
      [0.22, 0.5, 0.22, -0.14, 0.25, 0.14, 0x3f7f37],
      [0.22, 0.5, 0.22, 0.14, 0.25, 0.14, 0x3f7f37],
      [0.46, 0.72, 0.3, 0, 0.86, 0, 0x4f9f43],
      [0.46, 0.46, 0.46, 0, 1.45, 0, 0x55a848],
      [0.1, 0.1, 0.06, -0.12, 1.52, 0.23, 0x0d1a0c],
      [0.1, 0.1, 0.06, 0.12, 1.52, 0.23, 0x0d1a0c],
      [0.12, 0.16, 0.06, 0, 1.43, 0.232, 0x0d1a0c],
      [0.22, 0.09, 0.06, 0, 1.35, 0.232, 0x0d1a0c],
    ],
  },
};

export const HOSTILE_TYPES = Object.keys(MOB_TYPES);

const GRAVITY = 30;
const MAX_FALL = 48;
const EPS = 0.001;

// ---------------------------------------------------------------------------
// Shared box geometry / materials for mob meshes
// ---------------------------------------------------------------------------

const geometryCache = new Map();
const materialCache = new Map();

function boxGeometry(w, h, d) {
  const key = w + '|' + h + '|' + d;
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    geometryCache.set(key, geo);
  }
  return geo;
}

function colorMaterial(hex) {
  let mat = materialCache.get(hex);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color: hex });
    mat.userData.baseHex = hex;
    materialCache.set(hex, mat);
  }
  return mat;
}

// Multiplies all mob materials by the day/night tint so they darken with the world.
export function setMobAtmosphere(tintHex) {
  const tint = new THREE.Color(tintHex);
  for (const mat of materialCache.values()) {
    mat.color.setHex(mat.userData.baseHex).multiply(tint);
  }
}

// Boxy mob model facing +Z, origin at its feet.
export function buildMobMesh(typeId) {
  const def = MOB_TYPES[typeId];
  if (!def) return null;
  const group = new THREE.Group();
  for (const p of def.parts) {
    const mesh = new THREE.Mesh(boxGeometry(p[0], p[1], p[2]), colorMaterial(p[6]));
    mesh.position.set(p[3], p[4], p[5]);
    group.add(mesh);
  }
  return group;
}

// Slab ray-box intersection; returns the entry distance or null when missed.
export function rayBox(origin, dir, minX, maxX, minY, maxY, minZ, maxZ) {
  let tmin = 0;
  let tmax = Infinity;
  const axes = [
    [origin.x, dir.x, minX, maxX],
    [origin.y, dir.y, minY, maxY],
    [origin.z, dir.z, minZ, maxZ],
  ];
  for (let i = 0; i < 3; i++) {
    const o = axes[i][0];
    const d = axes[i][1];
    const lo = axes[i][2];
    const hi = axes[i][3];
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
      continue;
    }
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

// ---------------------------------------------------------------------------
// Mob manager
// ---------------------------------------------------------------------------

export class MobManager {
  constructor(group, options = {}) {
    this.group = group;
    this.mobs = [];
    this.maxMobs = options.maxMobs ?? 6;
    this.spawnInterval = options.spawnInterval ?? 2.0;
    this.minSpawnDistance = options.minSpawnDistance ?? 14;
    this.maxSpawnDistance = options.maxSpawnDistance ?? 34;
    this.despawnDistance = options.despawnDistance ?? 72;
    this.spawnTimer = 0.5;
    this.nightStarted = false;
    this.clock = 0;
    this.kills = 0;
    this.rng = options.rng ?? Math.random;
  }

  get count() {
    return this.mobs.length;
  }

  spawn(typeId, x, y, z) {
    const def = MOB_TYPES[typeId];
    if (!def) return null;
    const mesh = buildMobMesh(typeId);
    const mob = {
      type: typeId,
      def,
      position: new THREE.Vector3(x, y, z),
      velocity: new THREE.Vector3(),
      health: def.hp,
      onGround: false,
      attackTimer: 0.4,
      hurtTime: 0,
      blockedX: false,
      blockedZ: false,
      dead: false,
      exploded: false,
      mesh,
      phase: this.rng() * 10,
    };
    mesh.position.copy(mob.position);
    this.group.add(mesh);
    this.mobs.push(mob);
    return mob;
  }

  removeMob(mob) {
    const index = this.mobs.indexOf(mob);
    if (index < 0) return;
    this.mobs.splice(index, 1);
    this.group.remove(mob.mesh);
  }

  clear() {
    for (const mob of this.mobs) this.group.remove(mob.mesh);
    this.mobs.length = 0;
    this.nightStarted = false;
    this.spawnTimer = 0.5;
  }

  // Finds a standable spot on solid ground a short distance from the player.
  findSpawnSpot(world, center) {
    for (let tries = 0; tries < 12; tries++) {
      const ang = this.rng() * Math.PI * 2;
      const dist = this.minSpawnDistance + this.rng() * (this.maxSpawnDistance - this.minSpawnDistance);
      const wx = Math.floor(center.x + Math.cos(ang) * dist);
      const wz = Math.floor(center.z + Math.sin(ang) * dist);
      if (!world.isLoaded(wx + 0.5, wz + 0.5)) continue;
      const top = Math.min(CHUNK_HEIGHT - 3, Math.floor(center.y) + 12);
      for (let y = top; y >= 1; y--) {
        const ground = world.getBlock(wx, y, wz);
        if (!isSolid(ground)) continue;
        if (ground === BLOCK.LEAVES || ground === BLOCK.LOG || ground === BLOCK.BEDROCK) continue;
        if (world.getBlock(wx, y + 1, wz) !== BLOCK.AIR || world.getBlock(wx, y + 2, wz) !== BLOCK.AIR) continue;
        return { x: wx + 0.5, y: y + 1.02, z: wz + 0.5 };
      }
    }
    return null;
  }

  trySpawn(world, center, typeId = null) {
    const spot = this.findSpawnSpot(world, center);
    if (!spot) return null;
    const type = typeId || HOSTILE_TYPES[Math.floor(this.rng() * HOSTILE_TYPES.length)];
    return this.spawn(type, spot.x, spot.y, spot.z);
  }

  // Spawns monsters while it is night in the Overworld and updates them every frame.
  update(dt, { world, player, night = false, dimension = 'overworld', playing = true }) {
    this.clock += dt;
    const active = dimension === 'overworld' && night;
    if (!active) {
      if (this.mobs.length || this.nightStarted) this.clear();
      this.spawnTimer = 0.5;
      return;
    }

    const center = player.position;
    if (!this.nightStarted) {
      this.nightStarted = true;
      this.spawnTimer = 1.2;
      for (let i = 0; i < 3 && this.mobs.length < this.maxMobs; i++) this.trySpawn(world, center);
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.spawnInterval;
      if (this.mobs.length < this.maxMobs) this.trySpawn(world, center);
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const mob = this.mobs[i];
      this.updateMob(mob, dt, world, player, center, playing);
      if (mob.dead) {
        this.mobs.splice(i, 1);
        this.group.remove(mob.mesh);
      }
    }
  }

  updateMob(mob, dt, world, player, center, playing) {
    if (!playing) {
      mob.mesh.position.copy(mob.position);
      return;
    }
    const def = mob.def;
    const p = mob.position;
    if (mob.hurtTime > 0) mob.hurtTime = Math.max(0, mob.hurtTime - dt);
    if (mob.attackTimer > 0) mob.attackTimer = Math.max(0, mob.attackTimer - dt);

    const dx = center.x - p.x;
    const dz = center.z - p.z;
    const dy = center.y - p.y;
    const distH = Math.hypot(dx, dz);

    if (distH > this.despawnDistance) {
      mob.dead = true;
      return;
    }

    let vx = 0;
    let vz = 0;
    if (distH > 1e-4 && distH > def.reach * 0.7) {
      const speed = def.speed * (mob.hurtTime > 0 ? 0.5 : 1);
      vx = (dx / distH) * speed;
      vz = (dz / distH) * speed;
    }
    mob.velocity.x = vx;
    mob.velocity.z = vz;
    mob.velocity.y -= GRAVITY * dt;
    if (mob.velocity.y < -MAX_FALL) mob.velocity.y = -MAX_FALL;

    mob.blockedX = false;
    mob.blockedZ = false;
    this.moveAxis(mob, world, 'x', mob.velocity.x * dt);
    this.moveAxis(mob, world, 'z', mob.velocity.z * dt);
    mob.onGround = false;
    this.moveAxis(mob, world, 'y', mob.velocity.y * dt);
    if (mob.onGround && (mob.blockedX || mob.blockedZ) && distH > 1e-4) {
      this.tryStepUp(mob, world, dx / distH, dz / distH);
    }
    if (p.y < -30) {
      mob.dead = true;
      return;
    }

    // Melee attack when the player is within reach.
    if (!player.dead && distH <= def.reach && Math.abs(dy) < 2.4 && mob.attackTimer <= 0) {
      if (typeof player.damage === 'function') player.damage(def.damage);
      mob.attackTimer = def.attackCooldown;
      if (def.explode) {
        mob.dead = true;
        mob.exploded = true;
      }
    }

    const mesh = mob.mesh;
    const bobbing = mob.onGround && (vx !== 0 || vz !== 0) ? Math.abs(Math.sin(this.clock * 7 + mob.phase)) * 0.05 : 0;
    mesh.position.set(p.x, p.y + bobbing, p.z);
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.rotation.z = mob.hurtTime > 0 ? Math.sin(this.clock * 45 + mob.phase) * 0.12 : 0;
  }

  moveAxis(mob, world, axis, amount) {
    if (amount === 0) return;
    const def = mob.def;
    const p = mob.position;
    p[axis] += amount;

    const x0 = Math.floor(p.x - def.halfWidth);
    const x1 = Math.floor(p.x + def.halfWidth - 1e-6);
    const y0 = Math.floor(p.y);
    const y1 = Math.floor(p.y + def.height - 0.05);
    const z0 = Math.floor(p.z - def.halfWidth);
    const z1 = Math.floor(p.z + def.halfWidth - 1e-6);

    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (!isSolid(world.getBlock(x, y, z))) continue;
          if (axis === 'x') {
            if (amount > 0) p.x = Math.min(p.x, x - def.halfWidth - EPS);
            else p.x = Math.max(p.x, x + 1 + def.halfWidth + EPS);
            mob.velocity.x = 0;
            mob.blockedX = true;
          } else if (axis === 'z') {
            if (amount > 0) p.z = Math.min(p.z, z - def.halfWidth - EPS);
            else p.z = Math.max(p.z, z + 1 + def.halfWidth + EPS);
            mob.velocity.z = 0;
            mob.blockedZ = true;
          } else if (amount > 0) {
            p.y = Math.min(p.y, y - def.height - EPS);
            mob.velocity.y = 0;
          } else {
            p.y = Math.max(p.y, y + 1 + EPS);
            mob.velocity.y = 0;
            mob.onGround = true;
          }
        }
      }
    }
  }

  // Lets a chasing monster hop up a single-block ledge.
  tryStepUp(mob, world, dirX, dirZ) {
    const def = mob.def;
    const p = mob.position;
    const aheadX = Math.floor(p.x + dirX * (def.halfWidth + 0.45));
    const aheadZ = Math.floor(p.z + dirZ * (def.halfWidth + 0.45));
    const feetY = Math.floor(p.y);
    if (!isSolid(world.getBlock(aheadX, feetY, aheadZ))) return false;
    const top = feetY + 1;
    for (let y = top; y <= Math.floor(top + def.height); y++) {
      if (isSolid(world.getBlock(aheadX, y, aheadZ))) return false;
    }
    p.y = top + EPS;
    mob.velocity.y = 0;
    return true;
  }

  // Player crosshair attack: finds the nearest mob under the ray and applies damage.
  attack(origin, dir, maxDist = 4.5, damage = 7) {
    let best = null;
    let bestT = maxDist;
    for (const mob of this.mobs) {
      if (mob.dead) continue;
      const def = mob.def;
      const p = mob.position;
      const t = rayBox(
        origin, dir,
        p.x - def.halfWidth, p.x + def.halfWidth,
        p.y, p.y + def.height,
        p.z - def.halfWidth, p.z + def.halfWidth,
      );
      if (t !== null && t >= 0 && t <= bestT) {
        bestT = t;
        best = mob;
      }
    }
    if (!best) return null;
    best.health -= damage;
    best.hurtTime = 0.4;
    best.position.x += dir.x * 0.45;
    best.position.z += dir.z * 0.45;
    const killed = best.health <= 0;
    if (killed) {
      best.dead = true;
      this.kills++;
      this.removeMob(best);
    }
    return { mob: best, killed, health: Math.max(0, best.health), distance: bestT };
  }
}

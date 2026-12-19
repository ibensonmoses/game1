import * as THREE from 'three';
import { BLOCK, isSolid } from './blocks.js';

export const EYE_HEIGHT = 1.62;

const HALF_WIDTH = 0.3;
const PLAYER_HEIGHT = 1.8;
const GRAVITY = 30;
const JUMP_SPEED = 9.4;
const MAX_FALL = 48;
const EPS = 0.001;

export class Player {
  constructor(world, camera) {
    this.world = world;
    this.camera = camera;
    this.position = new THREE.Vector3(0, 40, 0);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.flying = false;
    this.inWater = false;
    this.inLava = false;
    this.maxHealth = 20;
    this.health = 20;
    this.hurtTime = 0;
    this.dead = false;
  }

  findSpawn() {
    const sp = this.world.spawnPoint();
    this.position.set(sp.x, sp.y, sp.z);
    this.velocity.set(0, 0, 0);
    this.onGround = false;
    this.yaw = sp.yaw || 0;
    this.pitch = sp.pitch || 0;
    return this.position;
  }

  damage(amount) {
    if (this.dead || amount <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.hurtTime = 3;
    if (this.health <= 0) this.dead = true;
    return true;
  }

  // Restores the player at the spawn point after death.
  respawnAtSpawn() {
    this.findSpawn();
    this.health = this.maxHealth;
    this.dead = false;
    this.hurtTime = 0;
    this.flying = false;
    this.inWater = false;
    this.inLava = false;
    this.onGround = false;
  }

  update(dt, keys) {
    if (this.hurtTime > 0) this.hurtTime = Math.max(0, this.hurtTime - dt);
    if (!this.dead && this.hurtTime === 0 && this.health < this.maxHealth) {
      this.health = Math.min(this.maxHealth, this.health + 0.6 * dt);
    }
    if (this.dead) return;
    if (!this.world.isLoaded(this.position.x, this.position.z)) return;
    let remaining = Math.min(dt, 0.1);
    while (remaining > 1e-5) {
      const step = Math.min(remaining, 1 / 100);
      this.step(step, keys);
      remaining -= step;
    }
    if (this.position.y < -20) this.findSpawn();
  }

  step(dt, keys) {
    const p = this.position;
    const feetId = this.world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.1), Math.floor(p.z));
    this.inWater = feetId === BLOCK.WATER;
    this.inLava = feetId === BLOCK.LAVA;

    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let wx = 0;
    let wz = 0;
    if (keys.has('KeyW')) { wx += forwardX; wz += forwardZ; }
    if (keys.has('KeyS')) { wx -= forwardX; wz -= forwardZ; }
    if (keys.has('KeyD')) { wx += rightX; wz += rightZ; }
    if (keys.has('KeyA')) { wx -= rightX; wz -= rightZ; }
    const len = Math.hypot(wx, wz);
    if (len > 0) {
      wx /= len;
      wz /= len;
    }

    const sprint = keys.has('ShiftLeft');
    let speed;
    if (this.flying) speed = 11;
    else if (this.inLava) speed = 2.2;
    else if (this.inWater) speed = 3.6;
    else if (sprint) speed = 7.2;
    else speed = 4.8;

    this.velocity.x = wx * speed;
    this.velocity.z = wz * speed;

    if (this.flying) {
      let vy = 0;
      if (keys.has('Space')) vy += 9;
      if (sprint || keys.has('ControlLeft')) vy -= 9;
      this.velocity.y = vy;
      this.onGround = false;
    } else if (this.inLava) {
      this.velocity.y -= 16 * dt;
      if (keys.has('Space')) this.velocity.y = 3.2;
      if (this.velocity.y < -2.6) this.velocity.y = -2.6;
    } else if (this.inWater) {
      this.velocity.y -= 10 * dt;
      if (keys.has('Space')) this.velocity.y = 4.4;
      if (this.velocity.y < -4.5) this.velocity.y = -4.5;
    } else {
      this.velocity.y -= GRAVITY * dt;
      if (this.velocity.y < -MAX_FALL) this.velocity.y = -MAX_FALL;
      if (this.onGround && keys.has('Space')) {
        this.velocity.y = JUMP_SPEED;
        this.onGround = false;
      }
    }

    this.moveAxis('x', this.velocity.x * dt);
    this.moveAxis('z', this.velocity.z * dt);
    this.onGround = false;
    this.moveAxis('y', this.velocity.y * dt);
  }

  moveAxis(axis, amount) {
    if (amount === 0) return;
    const pos = this.position;
    pos[axis] += amount;

    const x0 = Math.floor(pos.x - HALF_WIDTH);
    const x1 = Math.floor(pos.x + HALF_WIDTH - 1e-6);
    const y0 = Math.floor(pos.y);
    const y1 = Math.floor(pos.y + PLAYER_HEIGHT - 1e-6);
    const z0 = Math.floor(pos.z - HALF_WIDTH);
    const z1 = Math.floor(pos.z + HALF_WIDTH - 1e-6);

    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (!isSolid(this.world.getBlock(x, y, z))) continue;
          if (axis === 'x') {
            if (amount > 0) pos.x = Math.min(pos.x, x - HALF_WIDTH - EPS);
            else pos.x = Math.max(pos.x, x + 1 + HALF_WIDTH + EPS);
            this.velocity.x = 0;
          } else if (axis === 'z') {
            if (amount > 0) pos.z = Math.min(pos.z, z - HALF_WIDTH - EPS);
            else pos.z = Math.max(pos.z, z + 1 + HALF_WIDTH + EPS);
            this.velocity.z = 0;
          } else if (amount > 0) {
            pos.y = Math.min(pos.y, y - PLAYER_HEIGHT - EPS);
            this.velocity.y = 0;
          } else {
            pos.y = Math.max(pos.y, y + 1 + EPS);
            this.velocity.y = 0;
            this.onGround = true;
          }
        }
      }
    }
  }
}

// Voxel DDA raycast. Returns the first non-air, non-water block hit.
export function raycast(world, origin, dir, maxDist) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const absX = Math.abs(dir.x);
  const absY = Math.abs(dir.y);
  const absZ = Math.abs(dir.z);

  let tMaxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) / absX;
  let tMaxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) / absY;
  let tMaxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) / absZ;

  const tDeltaX = stepX === 0 ? Infinity : 1 / absX;
  const tDeltaY = stepY === 0 ? Infinity : 1 / absY;
  const tDeltaZ = stepZ === 0 ? Infinity : 1 / absZ;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let t = 0;

  while (t <= maxDist) {
    const id = world.getBlock(x, y, z);
    if (isSolid(id)) {
      return { x, y, z, id, nx, ny, nz };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
  }
  return null;
}

// Voxel player character model shared by the lobby preview and third-person view.
// The model faces -Z at rotation.y = 0, matching the player's forward vector.

import * as THREE from 'three';
import { getCostume } from './costumes.js';

const geometryCache = new Map();

function boxGeometry(w, h, d) {
  const key = `${w}|${h}|${d}`;
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    geometryCache.set(key, geo);
  }
  return geo;
}

export function createAvatarModel(costumeId) {
  const costume = getCostume(costumeId);
  const p = costume.palette;
  const materials = new Map();

  function material(hex) {
    let mat = materials.get(hex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: hex });
      materials.set(hex, mat);
    }
    return mat;
  }

  const root = new THREE.Group();
  root.name = `player-avatar-${costume.id}`;
  const rig = new THREE.Group();
  root.add(rig);

  function add(parent, w, h, d, x, y, z, color) {
    const mesh = new THREE.Mesh(boxGeometry(w, h, d), material(color));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  // Legs (pivot at the hips so they can swing while walking).
  const legL = new THREE.Group();
  legL.position.set(-0.135, 0.82, 0);
  rig.add(legL);
  add(legL, 0.23, 0.72, 0.24, 0, -0.36, 0, p.pants);
  add(legL, 0.25, 0.18, 0.28, 0, -0.73, -0.015, p.boots);

  const legR = new THREE.Group();
  legR.position.set(0.135, 0.82, 0);
  rig.add(legR);
  add(legR, 0.23, 0.72, 0.24, 0, -0.36, 0, p.pants);
  add(legR, 0.25, 0.18, 0.28, 0, -0.73, -0.015, p.boots);

  // Torso, belt and collar detail.
  add(rig, 0.56, 0.6, 0.28, 0, 1.12, 0, p.shirt);
  add(rig, 0.58, 0.08, 0.3, 0, 0.86, 0, p.accent);
  add(rig, 0.3, 0.1, 0.3, 0, 1.3, 0, p.shirtDark);

  // Arms (pivot at the shoulders).
  const armL = new THREE.Group();
  armL.position.set(-0.37, 1.39, 0);
  rig.add(armL);
  add(armL, 0.2, 0.46, 0.23, 0, -0.23, 0, p.sleeves);
  add(armL, 0.18, 0.16, 0.21, 0, -0.54, 0, p.skin);

  const armR = new THREE.Group();
  armR.position.set(0.37, 1.39, 0);
  rig.add(armR);
  add(armR, 0.2, 0.46, 0.23, 0, -0.23, 0, p.sleeves);
  add(armR, 0.18, 0.16, 0.21, 0, -0.54, 0, p.skin);

  // Head and face (front is -Z).
  const head = new THREE.Group();
  head.position.set(0, 1.42, 0);
  rig.add(head);
  add(head, 0.48, 0.46, 0.48, 0, 0.23, 0, p.skin);
  add(head, 0.5, 0.12, 0.5, 0, 0.42, 0.015, p.hair);
  add(head, 0.07, 0.09, 0.02, -0.105, 0.25, -0.242, 0x1b1512);
  add(head, 0.07, 0.09, 0.02, 0.105, 0.25, -0.242, 0x1b1512);
  add(head, 0.14, 0.025, 0.02, 0, 0.1, -0.242, 0x6c4030);

  // Cape for the guard and sage.
  if (costume.id === 'knight' || costume.id === 'wizard') {
    add(rig, 0.56, 0.76, 0.055, 0, 1.04, 0.185, p.cape);
    add(rig, 0.58, 0.06, 0.07, 0, 0.66, 0.185, p.accent);
  }

  if (costume.accessory === 'scarf') {
    add(rig, 0.58, 0.1, 0.34, 0, 1.4, 0, p.accent);
    add(rig, 0.14, 0.4, 0.08, -0.19, 1.17, 0.19, p.accent);
    add(rig, 0.38, 0.4, 0.18, 0, 1.12, 0.23, p.cape);
    add(head, 0.72, 0.055, 0.68, 0, 0.44, 0, p.cape);
    add(head, 0.46, 0.16, 0.46, 0, 0.54, 0, p.cape);
    add(head, 0.62, 0.025, 0.06, 0, 0.4, -0.34, p.pants);
  } else if (costume.accessory === 'helmet') {
    add(head, 0.58, 0.18, 0.58, 0, 0.45, 0, p.shirt);
    add(head, 0.54, 0.26, 0.09, 0, 0.26, 0.22, p.shirtDark);
    add(head, 0.08, 0.26, 0.42, -0.25, 0.26, 0.02, p.shirt);
    add(head, 0.08, 0.26, 0.42, 0.25, 0.26, 0.02, p.shirt);
    add(head, 0.5, 0.055, 0.07, 0, 0.37, -0.245, p.accent);
    add(head, 0.12, 0.16, 0.36, 0, 0.64, 0.02, p.accent);
    add(head, 0.09, 0.12, 0.1, 0, 0.72, 0.14, p.cape);
  } else if (costume.accessory === 'wizardHat') {
    add(head, 0.74, 0.05, 0.74, 0, 0.44, 0, p.shirtDark);
    add(head, 0.48, 0.16, 0.48, 0, 0.55, 0, p.shirt);
    add(head, 0.55, 0.065, 0.55, 0, 0.51, 0, p.accent);
    add(head, 0.34, 0.16, 0.34, 0, 0.7, 0, p.shirtDark);
    add(head, 0.2, 0.14, 0.2, 0, 0.84, 0, p.shirt);
    add(head, 0.08, 0.12, 0.08, 0, 0.96, 0, p.accent);
    add(head, 0.13, 0.13, 0.03, 0, 0.69, -0.18, p.accent);
  } else if (costume.accessory === 'hardHat') {
    add(head, 0.56, 0.16, 0.56, 0, 0.45, 0, p.accent);
    add(head, 0.68, 0.05, 0.58, 0, 0.39, -0.06, p.accent);
    add(head, 0.14, 0.055, 0.56, 0, 0.55, 0, p.shirtDark);
    add(head, 0.28, 0.035, 0.05, 0, 0.48, -0.275, p.shirtDark);
  }

  root.userData = {
    costumeId: costume.id,
    materials: [...materials.values()],
    rig,
    head,
    legL,
    legR,
    armL,
    armR,
  };
  return root;
}

export function disposeAvatarModel(root) {
  if (!root || !root.userData) return;
  for (const mat of root.userData.materials || []) mat.dispose();
}

export class PlayerAvatar {
  constructor(scene) {
    this.scene = scene;
    this.root = null;
    this.costumeId = null;
    this.phase = 0;
  }

  setCostume(id) {
    if (this.root) {
      this.scene.remove(this.root);
      disposeAvatarModel(this.root);
    }
    this.root = createAvatarModel(id);
    this.root.visible = false;
    this.scene.add(this.root);
    this.costumeId = this.root.userData.costumeId;
    this.phase = 0;
    return this.root;
  }

  setVisible(visible) {
    if (this.root) this.root.visible = !!visible;
  }

  update(dt, player) {
    const root = this.root;
    if (!root) return;
    root.position.set(player.position.x, player.position.y, player.position.z);
    root.rotation.y = player.yaw;

    const ud = root.userData;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const moving = speed > 0.25 && !player.flying && !player.inWater;

    if (moving) this.phase += dt * Math.min(13, 4 + speed * 1.3);
    const swing = moving ? Math.sin(this.phase) * 0.55 : 0;
    const swim = player.inWater || player.flying;

    ud.legL.rotation.x = swim ? -0.25 : swing;
    ud.legR.rotation.x = swim ? 0.25 : -swing;
    ud.armL.rotation.x = swim ? -1.1 : -swing * 0.8;
    ud.armR.rotation.x = swim ? -1.1 : swing * 0.8;
    ud.rig.position.y = moving ? Math.abs(Math.sin(this.phase)) * 0.035 : 0;
  }
}

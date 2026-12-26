// Small offscreen Three.js showcase rendered into the lobby preview canvas.

import * as THREE from 'three';
import { getCostume } from './costumes.js';
import { createAvatarModel, disposeAvatarModel } from './avatar.js';

export class AvatarPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.ok = false;
    this.renderer = null;
    this.model = null;
    this.costumeId = null;
    this.angle = 0;
    this.lastTime = 0;
    this.width = 0;
    this.height = 0;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      this.ok = true;
    } catch {
      this.ok = false;
      return;
    }
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    this.camera.position.set(0, 1.32, 5.15);
    this.camera.lookAt(0, 1.12, 0);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.98, 1.12, 0.14, 40),
      new THREE.MeshBasicMaterial({ color: 0x263a57 }),
    );
    pedestal.position.y = -0.09;
    this.scene.add(pedestal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.04, 0.026, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x6f9fe0 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.0;
    this.scene.add(ring);
  }

  setCostume(id) {
    if (!this.ok) return;
    if (this.model) {
      this.scene.remove(this.model);
      disposeAvatarModel(this.model);
    }
    const costume = getCostume(id);
    this.model = createAvatarModel(costume.id);
    this.model.position.y = 0.02;
    this.model.rotation.y = Math.PI;
    this.scene.add(this.model);
    this.costumeId = costume.id;
  }

  resize() {
    if (!this.ok) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(64, Math.round(rect.width || 320));
    const h = Math.max(64, Math.round(rect.height || 280));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(now = performance.now()) {
    if (!this.ok || !this.model) return;
    this.resize();
    const seconds = now / 1000;
    const dt = this.lastTime ? Math.min(seconds - this.lastTime, 0.1) : 0;
    this.lastTime = seconds;
    this.angle += dt * 0.55;
    this.model.rotation.y = Math.PI + this.angle;
    this.model.position.y = 0.02 + Math.sin(seconds * 1.6) * 0.018;
    this.renderer.render(this.scene, this.camera);
  }
}

// First-person arms + tools rendered in their own scene (never clips into walls)
import * as THREE from 'three';
import { ctx } from '../engine/ctx.js';
import { getFPArmGeo, getFPOpenHandGeo, recolor, characterMaterial } from '../models/characters.js';
import { TOOL_GEO, M } from '../models/props.js';

// per-tool grip pose inside the hand (rotation, offset, scale)
const TOOL_TF = {
  nailgun: { r: [0, 0, 0], p: [0, 0, 0], s: 0.9 },
  hammer: { r: [-0.82, 0.1, 0.32], p: [0.0, 0.01, 0.02], s: 0.74 },
  plunger: { r: [0, 0, 0], p: [0, 0, 0], s: 0.92 },
  grapple: { r: [0, 0, 0], p: [0, 0, 0], s: 0.92 },
  balloon: { r: [0, 0, 0], p: [0, 0, 0], s: 0.95 },
  dynamite: { r: [-0.35, 0, 0.2], p: [0, 0.01, -0.01], s: 1 },
  spring: { r: [0, 0, 0], p: [0, 0, 0], s: 0.9 },
};

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.scene.add(this.cam);
    const hemi = new THREE.HemisphereLight('#d8f4ff', '#c9a27a', 1.6);
    this.scene.add(hemi);
    this.dir = new THREE.DirectionalLight('#fff3df', 2.0);
    this.dir.position.set(0.6, 1, 0.4);
    this.scene.add(this.dir);
    this.hemi = hemi;
    this.root = new THREE.Group();
    this.cam.add(this.root);
    // right arm
    this.armR = new THREE.Group();
    this.root.add(this.armR);
    this.armMesh = new THREE.Mesh(getFPArmGeo(), characterMaterial());
    this.armR.add(this.armMesh);
    this.toolHolder = new THREE.Group();
    this.armR.add(this.toolHolder);
    // left reaching hand
    this.armL = new THREE.Group();
    this.armLMesh = new THREE.Mesh(getFPOpenHandGeo(), characterMaterial());
    this.armLMesh.scale.x = -1;
    this.armL.add(this.armLMesh);
    this.root.add(this.armL);
    this.armL.visible = false;
    this.toolMeshes = {};
    this.tool = null;
    // animation state
    this.base = new THREE.Vector3(0.24, -0.255, -0.5);
    this.armR.position.copy(this.base);
    this.root.scale.setScalar(0.88);
    this.sway = new THREE.Vector2();
    this.recoil = 0;
    this.swing = -1;
    this.equip = 1;
    this.bobT = 0;
    this.landDip = 0;
    this.lReach = 0;
    this.throwT = -1;
  }
  setLook(look) {
    this.armMesh.geometry = recolor(getFPArmGeo(), look);
    this.armLMesh.geometry = recolor(getFPOpenHandGeo(), look);
  }
  setTool(id) {
    if (this.tool === id) return;
    this.tool = id;
    this.toolHolder.clear();
    if (!id) return;
    if (!this.toolMeshes[id]) {
      const m = new THREE.Mesh(TOOL_GEO[id], M.vc());
      const tf = TOOL_TF[id];
      if (tf) {
        m.rotation.set(tf.r[0], tf.r[1], tf.r[2]);
        m.position.set(tf.p[0], tf.p[1], tf.p[2]);
        m.scale.setScalar(tf.s);
      }
      this.toolMeshes[id] = m;
    }
    this.toolHolder.add(this.toolMeshes[id]);
    this.equip = 1;
    this.swing = -1;
  }
  fire(strength = 1) { this.recoil = Math.min(1.5, this.recoil + strength); }
  doSwing() { this.swing = 0; }
  doThrow() { this.throwT = 0; }
  land(v) { this.landDip = Math.min(1, v / 14); }

  update(dt, st) {
    // st: {speed, grounded, sprint, lookDX, lookDY, holding, aspect}
    if (this.cam.aspect !== st.aspect) { this.cam.aspect = st.aspect; this.cam.updateProjectionMatrix(); }
    const k = 1 - Math.exp(-dt * 10);
    this.sway.x += (THREE.MathUtils.clamp(-st.lookDX * 0.0009, -0.06, 0.06) - this.sway.x) * k;
    this.sway.y += (THREE.MathUtils.clamp(st.lookDY * 0.0009, -0.06, 0.06) - this.sway.y) * k;
    const moving = st.grounded ? Math.min(1, st.speed / 6) : 0;
    this.bobT += dt * (st.sprint ? 13 : 9.5) * (moving > 0.05 ? 1 : 0.15);
    const bx = Math.sin(this.bobT) * 0.012 * moving;
    const by = -Math.abs(Math.cos(this.bobT)) * 0.014 * moving + Math.sin(ctx.time * 1.8) * 0.003;
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.equip = Math.max(0, this.equip - dt * 4.5);
    this.landDip = Math.max(0, this.landDip - dt * 4);
    const eq = this.equip * this.equip;
    const p = this.armR.position;
    p.set(this.base.x + bx + this.sway.x, this.base.y + by + this.sway.y - eq * 0.35 - this.landDip * 0.05, this.base.z + this.recoil * 0.06);
    if (st.sprint && moving > 0.5) { p.x += 0.03; p.y -= 0.03; }
    let rx = 0.05 + this.recoil * 0.25 + eq * 0.6, ry = 0.08, rz = 0.0;
    if (st.sprint && moving > 0.5) { rx -= 0.18; ry += 0.35; }
    // hammer swing: wind up -> smash
    if (this.swing >= 0) {
      this.swing += dt / 0.42;
      const t = this.swing;
      let a;
      if (t < 0.3) a = (t / 0.3) * 0.9;
      else if (t < 0.5) a = 0.9 - ((t - 0.3) / 0.2) * 2.4;
      else a = -1.5 + ((t - 0.5) / 0.5) * 1.5;
      rx += a;
      p.z -= Math.max(0, -a) * 0.08;
      p.y += Math.max(0, a) * 0.05;
      if (t >= 1) this.swing = -1;
    }
    if (this.throwT >= 0) {
      this.throwT += dt / 0.35;
      const t = this.throwT;
      rx += t < 0.4 ? (t / 0.4) * 1.0 : 1.0 - ((t - 0.4) / 0.6) * 1.8;
      if (t >= 1) this.throwT = -1;
    }
    this.armR.rotation.set(rx, ry, rz);
    // left hand reaching when holding something
    const target = st.holding ? 1 : 0;
    this.lReach += (target - this.lReach) * (1 - Math.exp(-dt * 12));
    this.armL.visible = this.lReach > 0.02;
    this.armL.position.set(-0.24 + this.sway.x + bx * 0.6, -0.42 + this.lReach * 0.17 + this.sway.y + by, -0.5 - this.lReach * 0.06);
    this.armL.rotation.set(-0.1 + Math.sin(ctx.time * 3) * 0.01, -0.15, 0.25);
    this.root.visible = st.visible !== false;
  }
}

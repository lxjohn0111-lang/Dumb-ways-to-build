// Props & tools. Organic / chunky items are SDF-sculpted; hard-surface items are built
// from bevelled primitives merged into single vertex-colored meshes.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Sculpt, polygonize, sculptGeo, srgbToLinear } from '../engine/sdf.js';
import { vcMat, addRim } from './characters.js';
import * as TX from '../engine/textures.js';

// ---------------------------------------------------------------------------
// Geometry builder helpers
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
export function xf(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _e.set(r[0], r[1], r[2]);
  _q.setFromEuler(_e);
  _m.compose(new THREE.Vector3(...p), _q, new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s])));
  geo.applyMatrix4(_m);
  return geo;
}
function colorize(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const r = srgbToLinear(c.r), gg = srgbToLinear(c.g), b = srgbToLinear(c.b);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
export class GB {
  constructor() { this.parts = []; }
  add(geo, color, p, r, s) {
    xf(geo, p, r, s);
    this.parts.push(colorize(geo, color));
    return this;
  }
  build() {
    const g = mergeGeometries(this.parts, false);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
const box = (w, h, d, r = 0, seg = 2) => (r > 0 ? new RoundedBoxGeometry(w, h, d, seg, r) : new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r, ws = 16, hs = 12) => new THREE.SphereGeometry(r, ws, hs);

// ---------------------------------------------------------------------------
// Materials
const mats = {};
export function mat(key, make) {
  if (!mats[key]) mats[key] = make();
  return mats[key];
}
export const M = {
  vc: () => vcMat(),
  vcFlat: () => mat('vcFlat', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 })),
  vcMetal: () => mat('vcMetal', () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.45 }); addRim(m, 0.2); return m; }),
  wood: () => mat('wood', () => new THREE.MeshStandardMaterial({ map: TX.woodTex('#e3a058'), roughness: 0.75 })),
  steel: () => mat('steel', () => new THREE.MeshStandardMaterial({ color: '#8592a3', roughness: 0.42, metalness: 0.55 })),
  crate: () => mat('crate', () => new THREE.MeshStandardMaterial({ map: TX.crateTex('#d48a45'), roughness: 0.75 })),
  gold: () => mat('gold', () => new THREE.MeshStandardMaterial({ color: '#ffc93c', roughness: 0.25, metalness: 0.85, emissive: '#7a4b00', emissiveIntensity: 0.35 })),
};

// ---------------------------------------------------------------------------
// TOOLS (grip space: fist at origin, vertical handle, body forward = -Z)
export const TOOL_GEO = {};
export function buildToolGeos() {
  const C = 0.0042;
  TOOL_GEO.nailgun = sculptGeo('nailgun', (s) => {
    const Y = '#f6b812', D = '#33373f', G = '#8e96a3';
    s.box([0, -0.005, 0.0], [0.021, 0.085, 0.03], 0.018, { color: D, rot: [-0.22, 0, 0] });
    s.box([0, 0.115, -0.07], [0.048, 0.058, 0.15], 0.042, { k: 0.02, color: Y });
    s.cylinder([0, 0.118, 0.06], 0.064, 0.05, 0.025, { k: 0.02, color: Y, rot: [Math.PI / 2, 0, 0] });
    s.cylinder([0, 0.118, 0.105], 0.054, 0.012, 0.01, { k: 0.01, color: D, rot: [Math.PI / 2, 0, 0] });
    for (let i = -2; i <= 2; i++) s.box([0, 0.118 + i * 0.018, 0.115], [0.04, 0.004, 0.02], 0, { sub: true, k: 0.002 });
    s.cylinder([0, 0.1, -0.245], 0.027, 0.05, 0.01, { k: 0.015, color: G, rot: [Math.PI / 2, 0, 0] });
    s.cylinder([0, 0.1, -0.305], 0.017, 0.02, 0.006, { k: 0.008, color: D, rot: [Math.PI / 2, 0, 0] });
    s.box([0, 0.18, -0.07], [0.014, 0.012, 0.13], 0.008, { k: 0.01, color: D });
    s.box([0, 0.035, -0.19], [0.014, 0.075, 0.02], 0.008, { k: 0.01, color: G, rot: [0.42, 0, 0] });
    s.capsule([0, 0.06, -0.038], [0, 0.035, -0.032], 0.009, { k: 0.004, color: D });
    // side cross screw caps
    for (const sx of [1, -1]) {
      s.cylinder([sx * 0.06, 0.118, 0.06], 0.035, 0.008, 0.006, { k: 0.01, color: D, rot: [0, 0, Math.PI / 2] });
      s.box([sx * 0.07, 0.118, 0.06], [0.006, 0.026, 0.006], 0, { sub: true, k: 0.002 });
      s.box([sx * 0.07, 0.118, 0.06], [0.006, 0.006, 0.026], 0, { sub: true, k: 0.002 });
    }
    s.box([0, 0.095, -0.13], [0.06, 0.012, 0.05], 0, { paint: true, color: D });
  }, { cell: C });
  TOOL_GEO.hammer = sculptGeo('hammer', (s) => {
    s.cylinder([0, 0.12, 0], 0.019, 0.3, 0.01, { color: '#f6b812' });
    s.cylinder([0, -0.08, 0], 0.023, 0.1, 0.012, { k: 0.01, color: '#26282c' });
    s.box([0, 0.42, -0.0], [0.05, 0.055, 0.12], 0.015, { k: 0.01, color: '#9aa3ae' });
    s.box([0, 0.42, -0.0], [0.056, 0.022, 0.08], 0.008, { k: 0.01, color: '#6f7884' });
    s.box([0, -0.02, 0], [0.04, 0.03, 0.04], 0, { paint: true, color: '#f6b812' });
  }, { cell: C });
  TOOL_GEO.plunger = sculptGeo('plunger', (s) => {
    const T = '#2fb3a8', D = '#2c3038';
    s.box([0, -0.005, 0], [0.021, 0.085, 0.03], 0.018, { color: D, rot: [-0.22, 0, 0] });
    s.box([0, 0.11, -0.06], [0.042, 0.05, 0.13], 0.038, { k: 0.02, color: T });
    s.cylinder([0, 0.12, -0.21], 0.034, 0.07, 0.012, { k: 0.015, color: '#e8eef0', rot: [Math.PI / 2, 0, 0] });
    s.capsule([0, 0.12, -0.27], [0, 0.12, -0.34], 0.009, { k: 0.004, color: '#c98a4a' });
    s.cone([0, 0.12, -0.33], [0, 0.12, -0.39], 0.014, 0.048, { k: 0.01, color: '#e3304a' });
    s.cylinder([0, 0.12, -0.39], 0.035, 0.012, 0.0, { sub: true, rot: [Math.PI / 2, 0, 0] });
    s.box([0, 0.165, -0.06], [0.05, 0.01, 0.1], 0, { paint: true, color: '#ffde3b' });
  }, { cell: C });
  TOOL_GEO.grapple = sculptGeo('grapple', (s) => {
    const O = '#ff7a1a', D = '#2c3038', G = '#a7b0bb';
    s.box([0, -0.005, 0], [0.021, 0.085, 0.03], 0.018, { color: D, rot: [-0.22, 0, 0] });
    s.box([0, 0.11, -0.07], [0.04, 0.05, 0.14], 0.035, { k: 0.02, color: O });
    s.cylinder([0.05, 0.11, -0.02], 0.055, 0.02, 0.01, { k: 0.01, color: D, rot: [0, 0, Math.PI / 2] });
    s.torus([0.05, 0.11, -0.02], 0.045, 0.012, { k: 0.002, color: '#e9d7a8', rot: [0, 0, Math.PI / 2] });
    s.capsule([0, 0.11, -0.2], [0, 0.11, -0.3], 0.014, { k: 0.01, color: G });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const dx = Math.cos(a), dy = Math.sin(a);
      s.capsule([0, 0.11, -0.28], [dx * 0.05, 0.11 + dy * 0.05, -0.31], 0.009, { k: 0.008, color: G });
      s.capsule([dx * 0.05, 0.11 + dy * 0.05, -0.31], [dx * 0.04, 0.11 + dy * 0.04, -0.27], 0.008, { k: 0.006, color: G });
    }
  }, { cell: C });
  TOOL_GEO.balloon = sculptGeo('balloontool', (s) => {
    const P = '#ff5fa8', D = '#2c3038';
    s.box([0, -0.005, 0], [0.021, 0.085, 0.03], 0.018, { color: D, rot: [-0.22, 0, 0] });
    s.box([0, 0.1, -0.05], [0.038, 0.045, 0.1], 0.03, { k: 0.02, color: '#7b5cff' });
    s.cylinder([0, 0.185, -0.04], 0.05, 0.12, 0.045, { k: 0.02, color: P, rot: [Math.PI / 2, 0, 0] });
    s.box([0, 0.185, -0.04], [0.08, 0.06, 0.015], 0, { paint: true, color: '#ffffff' });
    s.cylinder([0, 0.1, -0.17], 0.016, 0.04, 0.006, { k: 0.01, color: '#c0c7cf', rot: [Math.PI / 2, 0, 0] });
    s.sphere([0, 0.1, -0.24], 0.045, { k: 0.02, color: '#ffde3b' });
  }, { cell: C });
  TOOL_GEO.dynamite = sculptGeo('dynamitetool', (s) => {
    for (const [x, z] of [[0, -0.012], [0.024, 0.014], [-0.024, 0.014]]) s.cylinder([x, 0.04, z], 0.021, 0.11, 0.008, { k: 0.004, color: '#e3304a' });
    s.box([0, 0.1, 0], [0.06, 0.012, 0.06], 0, { paint: true, color: '#26282c' });
    s.box([0, -0.02, 0], [0.06, 0.012, 0.06], 0, { paint: true, color: '#26282c' });
    s.capsule([0, 0.15, -0.012], [0.02, 0.2, -0.01], 0.004, { k: 0.004, color: '#e9d7a8' });
  }, { cell: 0.0035 });
  TOOL_GEO.spring = sculptGeo('springtool', (s) => {
    s.box([0, 0.06, -0.12], [0.11, 0.015, 0.11], 0.012, { color: '#59606b' });
    for (let i = 0; i < 4; i++) s.torus([0, 0.085 + i * 0.022, -0.12], 0.07, 0.008, { k: 0.006, color: '#ffde3b' });
    s.cylinder([0, 0.18, -0.12], 0.1, 0.014, 0.012, { k: 0.01, color: '#e3304a' });
    s.box([0, 0.0, 0], [0.02, 0.07, 0.02], 0.01, { color: '#33373f' });
    s.box([0, 0.05, -0.06], [0.015, 0.015, 0.07], 0.008, { k: 0.01, color: '#33373f' });
  }, { cell: C });
  return TOOL_GEO;
}

// ---------------------------------------------------------------------------
// WORLD PROPS
let G = null;
export function propGeos() {
  if (G) return G;
  G = {};
  // planks (unit: length along X)
  G.plank = new RoundedBoxGeometry(1, 0.085, 0.44, 2, 0.025);
  G.beam = iBeamGeo();
  G.crate = new RoundedBoxGeometry(0.9, 0.9, 0.9, 2, 0.04);
  G.ladder = ladderGeo();
  G.nail = new GB()
    .add(cyl(0.022, 0.022, 0.008, 10), '#c9ced6', [0, 0, 0])
    .add(cyl(0.006, 0.004, 0.09, 6), '#a9b0ba', [0, -0.045, 0])
    .build();
  G.cone = coneGeo();
  G.barrel = barrelGeo();
  G.toolbox = toolboxGeo();
  G.bolt = boltGeo();
  G.balloon = balloonGeo();
  G.battery = batteryGeo();
  G.lever = leverGeo();
  G.punchclock = punchClockGeo();
  G.generator = generatorGeo();
  G.ac = acUnitGeo();
  G.watertower = waterTowerGeo();
  G.vent = ventGeo();
  G.chimney = chimneyGeo();
  G.dish = dishGeo();
  G.skylight = skylightGeo();
  G.porta = portaPottyGeo();
  G.barrier = barrierGeo();
  G.wheelbarrow = wheelbarrowGeo();
  G.pallet = palletGeo();
  G.bricks = brickPileGeo();
  G.spool = spoolGeo();
  G.lamp = streetLampGeo();
  G.springpad = springPadGeo();
  G.dynamite = dynamiteWorldGeo();
  G.piano = pianoGeo();
  G.coffee = coffeeGeo();
  G.flag = flagGeo();
  return G;
}

function iBeamGeo() {
  const w = 0.3, h = 0.34, tf = 0.045, tw = 0.035;
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2 + tf);
  s.lineTo(tw / 2, -h / 2 + tf);
  s.lineTo(tw / 2, h / 2 - tf);
  s.lineTo(w / 2, h / 2 - tf);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.lineTo(-w / 2, h / 2 - tf);
  s.lineTo(-tw / 2, h / 2 - tf);
  s.lineTo(-tw / 2, -h / 2 + tf);
  s.lineTo(-w / 2, -h / 2 + tf);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2 });
  g.translate(0, 0, -0.5);
  g.rotateY(Math.PI / 2); // length along X
  g.computeVertexNormals();
  return g;
}
function ladderGeo() {
  const b = new GB();
  const L = 3.2;
  for (const sx of [-1, 1]) b.add(box(0.06, L, 0.08, 0.02), '#c9ced6', [sx * 0.26, 0, 0]);
  for (let i = 0; i < 10; i++) b.add(cyl(0.022, 0.022, 0.52, 10), '#aeb6c0', [0, -L / 2 + 0.2 + i * 0.31, 0], [0, 0, Math.PI / 2]);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.add(box(0.07, 0.06, 0.09, 0.02), '#3a3f48', [sx * 0.26, sy * (L / 2 - 0.02), 0]);
  return b.build();
}
function coneGeo() {
  const pts = [];
  pts.push(new THREE.Vector2(0.0, 0.62), new THREE.Vector2(0.03, 0.62), new THREE.Vector2(0.17, 0.06), new THREE.Vector2(0.18, 0.04));
  const b = new GB();
  b.add(new THREE.LatheGeometry(pts, 20), '#ff6a1a', [0, 0, 0]);
  b.add(cyl(0.12, 0.135, 0.07, 20), '#ffffff', [0, 0.38, 0]);
  b.add(cyl(0.085, 0.1, 0.06, 20), '#ffffff', [0, 0.52, 0]);
  b.add(box(0.44, 0.045, 0.44, 0.02), '#ff6a1a', [0, 0.022, 0]);
  return b.build();
}
function barrelGeo() {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(0.3 + Math.sin(t * Math.PI) * 0.035, t * 0.9));
  }
  const b = new GB();
  b.add(new THREE.LatheGeometry(pts, 20), '#2f6fd6', [0, -0.45, 0]);
  for (const y of [-0.3, 0.3]) b.add(new THREE.TorusGeometry(0.33, 0.018, 6, 24), '#1f4b9a', [0, y, 0], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.3, 0.3, 0.02, 20), '#1f4b9a', [0, 0.45, 0]);
  b.add(cyl(0.3, 0.3, 0.02, 20), '#1f4b9a', [0, -0.45, 0]);
  return b.build();
}
function toolboxGeo() {
  const b = new GB();
  b.add(box(0.7, 0.32, 0.36, 0.04), '#e3404a', [0, 0.16, 0]);
  b.add(box(0.72, 0.06, 0.38, 0.02), '#b52f39', [0, 0.33, 0]);
  b.add(box(0.06, 0.08, 0.06, 0.015), '#c0c7cf', [-0.15, 0.4, 0]);
  b.add(box(0.06, 0.08, 0.06, 0.015), '#c0c7cf', [0.15, 0.4, 0]);
  b.add(cyl(0.022, 0.022, 0.34, 10), '#26282c', [0, 0.45, 0], [0, 0, Math.PI / 2]);
  b.add(box(0.1, 0.06, 0.02, 0.01), '#c0c7cf', [0, 0.28, 0.19]);
  return b.build();
}
function boltGeo() {
  const b = new GB();
  b.add(cyl(0.12, 0.12, 0.08, 6), '#ffc93c', [0, 0.1, 0]);
  b.add(cyl(0.05, 0.05, 0.22, 12), '#ffc93c', [0, -0.05, 0]);
  for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(0.052, 0.012, 6, 14), '#ffc93c', [0, -0.13 + i * 0.035, 0], [Math.PI / 2, 0, 0]);
  return b.build();
}
function balloonGeo() {
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const a = t * Math.PI;
    const r = Math.sin(a) * (0.32 - 0.07 * Math.cos(a));
    pts.push(new THREE.Vector2(Math.max(0.001, r), -Math.cos(a) * 0.4 + 0.4));
  }
  const g = new THREE.LatheGeometry(pts, 20);
  const knot = cyl(0.03, 0.015, 0.05, 8);
  knot.translate(0, -0.02, 0);
  return { body: g, knot };
}
function batteryGeo() {
  const b = new GB();
  b.add(cyl(0.22, 0.22, 0.62, 20), '#ffde3b', [0, 0.31, 0]);
  b.add(cyl(0.225, 0.225, 0.2, 20), '#26282c', [0, 0.1, 0]);
  b.add(cyl(0.08, 0.08, 0.08, 14), '#c0c7cf', [0, 0.66, 0]);
  b.add(box(0.05, 0.16, 0.05, 0.01), '#26282c', [0.13, 0.42, 0.2]);
  b.add(box(0.16, 0.05, 0.05, 0.01), '#26282c', [0.13, 0.42, 0.2]);
  b.add(new THREE.TorusGeometry(0.13, 0.025, 8, 20, Math.PI), '#3a3f48', [0, 0.66, 0]);
  return b.build();
}
function leverGeo() {
  const base = new GB();
  base.add(box(0.5, 0.3, 0.4, 0.04), '#59606b', [0, 0.15, 0]);
  base.add(box(0.3, 0.05, 0.3, 0.02), '#3a3f48', [0, 0.32, 0]);
  base.add(box(0.46, 0.06, 0.02, 0), '#f5c518', [0, 0.2, 0.205]);
  const stick = new GB();
  stick.add(cyl(0.025, 0.025, 0.55, 10), '#c0c7cf', [0, 0.27, 0]);
  stick.add(sph(0.065), '#e3304a', [0, 0.57, 0]);
  return { base: base.build(), stick: stick.build() };
}
function punchClockGeo() {
  const b = new GB();
  b.add(cyl(0.05, 0.06, 1.1, 10), '#59606b', [0, 0.55, 0]);
  b.add(box(0.5, 0.06, 0.5, 0.02), '#59606b', [0, 0.03, 0]);
  b.add(box(0.55, 0.62, 0.32, 0.06), '#2fb3a8', [0, 1.35, 0]);
  b.add(box(0.48, 0.12, 0.3, 0.04), '#e9e1cf', [0, 1.1, 0.03]);
  b.add(cyl(0.18, 0.18, 0.04, 28), '#ffffff', [0, 1.45, 0.16], [Math.PI / 2, 0, 0]);
  b.add(new THREE.TorusGeometry(0.18, 0.02, 8, 28), '#26282c', [0, 1.45, 0.17]);
  b.add(box(0.012, 0.13, 0.01), '#26282c', [0, 1.5, 0.185]);
  b.add(box(0.1, 0.012, 0.01), '#26282c', [0.04, 1.45, 0.185]);
  b.add(box(0.2, 0.02, 0.06), '#26282c', [0, 1.13, 0.18]);
  b.add(box(0.6, 0.06, 0.36, 0.02), '#1f8a80', [0, 1.68, 0]);
  return b.build();
}
function generatorGeo() {
  const b = new GB();
  b.add(box(1.4, 1.0, 0.9, 0.06), '#ffb12a', [0, 0.55, 0]);
  b.add(box(1.45, 0.08, 0.95, 0.03), '#3a3f48', [0, 0.05, 0]);
  for (let i = 0; i < 6; i++) b.add(box(0.5, 0.03, 0.02), '#7a4a12', [-0.3, 0.35 + i * 0.08, 0.46]);
  b.add(cyl(0.16, 0.16, 0.06, 20), '#26282c', [0.38, 0.6, 0.46], [Math.PI / 2, 0, 0]);
  b.add(box(0.06, 0.14, 0.02), '#ffde3b', [0.38, 0.6, 0.5], [0, 0, 0.4]);
  b.add(cyl(0.05, 0.05, 0.3, 10), '#59606b', [0.5, 1.15, -0.2]);
  b.add(box(0.36, 0.3, 0.36, 0.04), '#3a3f48', [-0.45, 1.2, 0]);
  return b.build();
}
function acUnitGeo() {
  const b = new GB();
  b.add(box(1.6, 1.0, 1.1, 0.06), '#d7dde3', [0, 0.5, 0]);
  b.add(cyl(0.4, 0.4, 0.05, 24), '#59606b', [0, 1.01, 0]);
  for (let i = 0; i < 4; i++) b.add(box(0.75, 0.02, 0.1), '#9aa3ae', [0, 1.04, 0], [0, (i * Math.PI) / 4, 0.3]);
  for (let i = 0; i < 8; i++) b.add(box(1.4, 0.03, 0.02), '#b3bcc6', [0, 0.2 + i * 0.08, 0.56]);
  b.add(box(1.7, 0.06, 1.2, 0.02), '#8a929c', [0, 0.03, 0]);
  return b.build();
}
function waterTowerGeo() {
  const b = new GB();
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push(new THREE.Vector2(1.5 + Math.sin((i / 12) * Math.PI) * 0.06, i * 0.22));
  b.add(new THREE.LatheGeometry(pts, 24), '#a8693d', [0, 3.2, 0]);
  for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(1.56, 0.04, 6, 32), '#59606b', [0, 3.5 + i * 0.7, 0], [Math.PI / 2, 0, 0]);
  b.add(new THREE.ConeGeometry(1.75, 1.2, 24), '#7a4a2a', [0, 6.4, 0]);
  b.add(sph(0.14), '#59606b', [0, 7.05, 0]);
  b.add(cyl(1.55, 1.55, 0.1, 24), '#59606b', [0, 3.2, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.add(cyl(0.08, 0.1, 3.2, 8), '#59606b', [Math.cos(a) * 1.2, 1.6, Math.sin(a) * 1.2]);
  }
  b.add(box(2.4, 0.06, 0.06), '#59606b', [0, 1.4, 0], [0, Math.PI / 4, 0]);
  b.add(box(2.4, 0.06, 0.06), '#59606b', [0, 1.4, 0], [0, -Math.PI / 4, 0]);
  return b.build();
}
function ventGeo() {
  const b = new GB();
  b.add(cyl(0.18, 0.18, 1.0, 14), '#b3bcc6', [0, 0.5, 0]);
  b.add(cyl(0.18, 0.18, 0.5, 14), '#b3bcc6', [0, 1.05, 0.2], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.26, 0.26, 0.05, 14), '#8a929c', [0, 0.03, 0]);
  return b.build();
}
function chimneyGeo() {
  const b = new GB();
  b.add(box(0.8, 1.8, 0.8, 0.03), '#b9553a', [0, 0.9, 0]);
  b.add(box(0.95, 0.15, 0.95, 0.03), '#e8dcc6', [0, 1.85, 0]);
  b.add(cyl(0.16, 0.16, 0.4, 12), '#59606b', [0, 2.1, 0]);
  return b.build();
}
function dishGeo() {
  const b = new GB();
  b.add(cyl(0.05, 0.06, 0.8, 8), '#8a929c', [0, 0.4, 0]);
  const pts = [];
  for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector2((i / 8) * 0.6, Math.pow(i / 8, 2) * 0.22));
  b.add(new THREE.LatheGeometry(pts, 20), '#e9eef3', [0, 0.85, 0.05], [-0.9, 0, 0]);
  b.add(cyl(0.02, 0.02, 0.5, 6), '#59606b', [0, 1.0, 0.25], [-0.9, 0, 0]);
  return b.build();
}
function skylightGeo() {
  const b = new GB();
  b.add(box(2.2, 0.35, 1.6, 0.04), '#d7dde3', [0, 0.17, 0]);
  b.add(box(2.0, 0.1, 1.4, 0.03), '#7fd3f0', [0, 0.38, 0], [0.12, 0, 0]);
  return b.build();
}
function portaPottyGeo() {
  const b = new GB();
  b.add(box(1.2, 2.3, 1.2, 0.08), '#2f8fe0', [0, 1.15, 0]);
  b.add(box(1.32, 0.12, 1.32, 0.05), '#e9eef3', [0, 2.34, 0]);
  b.add(box(0.95, 2.0, 0.04), '#2a7ac4', [0, 1.1, 0.6]);
  b.add(box(0.06, 0.24, 0.06, 0.02), '#e9eef3', [0.35, 1.1, 0.64]);
  b.add(box(0.12, 0.12, 0.02), '#ffffff', [0, 1.85, 0.63]);
  return b.build();
}
function barrierGeo() {
  const b = new GB();
  for (const sx of [-1, 1]) {
    b.add(box(0.08, 1.0, 0.08, 0.02), '#e9eef3', [sx * 0.7, 0.5, 0]);
    b.add(box(0.4, 0.06, 0.25, 0.02), '#26282c', [sx * 0.7, 0.03, 0]);
  }
  b.add(box(1.7, 0.22, 0.05, 0.02), '#e3404a', [0, 0.82, 0]);
  b.add(box(1.7, 0.22, 0.05, 0.02), '#e3404a', [0, 0.5, 0]);
  for (let i = -3; i <= 3; i += 2) {
    b.add(box(0.16, 0.22, 0.055), '#ffffff', [i * 0.22, 0.82, 0], [0, 0, 0.5]);
    b.add(box(0.16, 0.22, 0.055), '#ffffff', [i * 0.22, 0.5, 0], [0, 0, 0.5]);
  }
  return b.build();
}
function wheelbarrowGeo() {
  return sculptGeo('wheelbarrow', (s) => {
    s.box([0, 0.6, 0], [0.42, 0.22, 0.6], 0.12, { color: '#4f5864', rot: [0.08, 0, 0] });
    s.box([0, 0.69, 0], [0.37, 0.2, 0.55], 0.1, { sub: true, k: 0.02, rot: [0.08, 0, 0] });
    s.cylinder([0, 0.24, -0.72], 0.24, 0.06, 0.05, { color: '#26282c', rot: [0, 0, Math.PI / 2] });
    s.cylinder([0, 0.24, -0.72], 0.1, 0.07, 0.02, { k: 0.01, color: '#f5c518', rot: [0, 0, Math.PI / 2] });
    for (const sx of [1, -1]) {
      s.capsule([sx * 0.25, 0.45, -0.6], [sx * 0.3, 0.62, 1.0], 0.025, { k: 0.02, color: '#f5c518' });
      s.capsule([sx * 0.3, 0.62, 1.0], [sx * 0.3, 0.64, 1.25], 0.035, { k: 0.01, color: '#26282c' });
      s.capsule([sx * 0.25, 0.45, 0.35], [sx * 0.25, 0.0, 0.45], 0.022, { k: 0.02, color: '#f5c518' });
      s.capsule([sx * 0.25, 0.4, -0.55], [sx * 0.05, 0.25, -0.72], 0.02, { k: 0.02, color: '#f5c518' });
    }
  }, { cell: 0.016 });
}
function palletGeo() {
  const b = new GB();
  for (let i = 0; i < 5; i++) b.add(box(1.2, 0.03, 0.18, 0.005), '#c99a5a', [0, 0.135, -0.48 + i * 0.24]);
  for (let i = -1; i <= 1; i++) b.add(box(0.14, 0.1, 1.15, 0.01), '#b08048', [i * 0.52, 0.07, 0]);
  return b.build();
}
function brickPileGeo() {
  const b = new GB();
  let k = 0;
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 4; x++)
      for (let z = 0; z < 2; z++) {
        const c = ['#c95a3a', '#d4663f', '#b84f33'][(k++) % 3];
        b.add(box(0.25, 0.08, 0.12, 0.01), c, [-0.4 + x * 0.27 + (y % 2) * 0.05, 0.2 + y * 0.085, -0.07 + z * 0.14]);
      }
  for (let i = 0; i < 5; i++) b.add(box(1.2, 0.03, 0.18, 0.005), '#c99a5a', [0, 0.135, -0.36 + i * 0.18]);
  return b.build();
}
function spoolGeo() {
  const b = new GB();
  b.add(cyl(0.6, 0.6, 0.08, 24), '#c99a5a', [0, 0, -0.45], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.6, 0.6, 0.08, 24), '#c99a5a', [0, 0, 0.45], [Math.PI / 2, 0, 0]);
  b.add(cyl(0.42, 0.42, 0.85, 24), '#26282c', [0, 0, 0], [Math.PI / 2, 0, 0]);
  return b.build();
}
function streetLampGeo() {
  const b = new GB();
  b.add(cyl(0.08, 0.12, 5, 10), '#3a4a5a', [0, 2.5, 0]);
  b.add(cyl(0.05, 0.05, 1.4, 8), '#3a4a5a', [0.6, 4.95, 0], [0, 0, Math.PI / 2]);
  b.add(box(0.5, 0.15, 0.3, 0.05), '#3a4a5a', [1.25, 4.9, 0]);
  b.add(box(0.4, 0.04, 0.22, 0.02), '#fff4c2', [1.25, 4.82, 0]);
  return b.build();
}
function springPadGeo() {
  return sculptGeo('springpad', (s) => {
    s.box([0, 0.06, 0], [0.55, 0.06, 0.55], 0.04, { color: '#59606b' });
    for (let i = 0; i < 4; i++) s.torus([0, 0.16 + i * 0.07, 0], 0.32, 0.025, { k: 0.02, color: '#ffde3b' });
    s.cylinder([0, 0.46, 0], 0.5, 0.05, 0.04, { k: 0.03, color: '#e3304a' });
    s.cylinder([0, 0.5, 0], 0.3, 0.01, 0.0, { paint: true, color: '#ffffff' });
  }, { cell: 0.02 });
}
function dynamiteWorldGeo() {
  const b = new GB();
  for (const [x, z] of [[0, -0.03], [0.055, 0.03], [-0.055, 0.03]]) b.add(cyl(0.05, 0.05, 0.4, 12), '#e3304a', [x, 0, z]);
  b.add(cyl(0.11, 0.11, 0.05, 12), '#26282c', [0, 0.12, 0]);
  b.add(cyl(0.11, 0.11, 0.05, 12), '#26282c', [0, -0.12, 0]);
  b.add(cyl(0.008, 0.008, 0.15, 6), '#e9d7a8', [0.02, 0.27, 0], [0, 0, 0.3]);
  return b.build();
}
function pianoGeo() {
  return sculptGeo('piano', (s) => {
    // warm lacquered red so it reads against any sky (pure black looked like a flat slab)
    s.box([0, 0.75, 0], [0.75, 0.62, 0.32], 0.05, { color: '#a8343f' });
    s.box([0, 1.39, 0], [0.78, 0.035, 0.35], 0.02, { k: 0.03, color: '#7c2430' });
    s.box([0, 0.68, 0.42], [0.72, 0.06, 0.15], 0.02, { k: 0.02, color: '#8e2a35' });
    s.box([0, 0.75, 0.44], [0.66, 0.025, 0.12], 0.005, { k: 0.005, color: '#f4f4f0' });
    for (let i = 0; i < 14; i++) s.box([-0.6 + i * 0.09, 0.78, 0.42], [0.015, 0.01, 0.07], 0.002, { k: 0.002, color: '#111111' });
    for (const sx of [1, -1]) s.cylinder([sx * 0.6, 0.18, 0.4], 0.04, 0.18, 0.02, { k: 0.02, color: '#5c1d26' });
  }, { cell: 0.018 });
}
function coffeeGeo() {
  const b = new GB();
  b.add(cyl(0.05, 0.04, 0.12, 14), '#ffffff', [0, 0.06, 0]);
  b.add(cyl(0.052, 0.052, 0.04, 14), '#8a5a32', [0, 0.08, 0]);
  b.add(cyl(0.053, 0.053, 0.015, 14), '#e3404a', [0, 0.125, 0]);
  return b.build();
}
function flagGeo() {
  const b = new GB();
  b.add(cyl(0.03, 0.03, 2.2, 8), '#d7dde3', [0, 1.1, 0]);
  b.add(sph(0.05), '#ffde3b', [0, 2.22, 0]);
  return b.build();
}

// ---------------------------------------------------------------------------
// Vehicles, critters, plants, clouds (SDF)
export function carGeo(kind = 'sedan') {
  return sculptGeo('car_' + kind, (s) => {
    const body = { sedan: '#3e74c9', taxi: '#ffcc22', beetle: '#ff6fa8', van: '#f4f4f0', red: '#e3404a', green: '#4bbf73' }[kind] || '#3e74c9';
    const L = kind === 'van' ? 2.3 : kind === 'beetle' ? 1.8 : 2.1;
    s.box([0, 0.62, 0], [0.95, 0.32, L], 0.28, { color: body });
    if (kind === 'beetle') s.ellipsoid([0, 1.05, -0.1], [0.82, 0.55, 1.2], { k: 0.25, color: body });
    else if (kind === 'van') s.box([0, 1.25, -0.25], [0.9, 0.55, 1.95], 0.3, { k: 0.15, color: body });
    else s.box([0, 1.12, -0.15], [0.82, 0.32, 1.15], 0.28, { k: 0.2, color: body });
    // wheel arches
    for (const sx of [1, -1]) for (const sz of [1, -1]) s.cylinder([sx * 0.95, 0.38, sz * (L - 0.55)], 0.44, 0.3, 0.05, { sub: true, k: 0.06, rot: [0, 0, Math.PI / 2] });
    // windows paint
    const wy = kind === 'van' ? 1.35 : 1.15;
    s.box([0, wy, -0.15], [1.2, kind === 'van' ? 0.28 : 0.2, kind === 'van' ? 1.8 : 1.05], 0, { paint: true, color: '#9fe3ff' });
    // bumpers + lights
    for (const sz of [1, -1]) {
      s.box([0, 0.42, sz * (L + 0.05)], [0.9, 0.09, 0.08], 0.05, { k: 0.04, color: '#d7dde3' });
      for (const sx of [1, -1]) s.sphere([sx * 0.6, 0.7, sz * (L + 0.0)], 0.13, { k: 0.04, color: sz > 0 ? '#fff4c2' : '#ff4040' });
    }
    if (kind === 'taxi') {
      s.box([0, 1.55, -0.1], [0.32, 0.1, 0.18], 0.05, { k: 0.04, color: '#ffffff' });
      s.box([0, 0.6, 0], [1.2, 0.06, 1.2], 0, { paint: true, color: '#26282c' });
    }
    if (kind === 'red') s.box([0, 0.6, 0], [1.2, 0.1, 3.5], 0, { paint: true, color: '#ffffff' });
  }, { cell: 0.035 });
}
export function wheelGeo() {
  return mat('wheelgeo', () => {
    const b = new GB();
    b.add(cyl(0.38, 0.38, 0.26, 18), '#26282c', [0, 0, 0], [0, 0, Math.PI / 2]);
    b.add(cyl(0.2, 0.2, 0.28, 14), '#d7dde3', [0, 0, 0], [0, 0, Math.PI / 2]);
    return b.build();
  });
}
export function pigeonGeo() {
  const body = sculptGeo('pigeon', (s) => {
    s.ellipsoid([0, 0.2, 0], [0.12, 0.13, 0.18], { color: '#8d95a8' });
    s.sphere([0, 0.36, 0.13], 0.085, { k: 0.06, color: '#6f7a93' });
    s.box([0, 0.3, 0.1], [0.12, 0.05, 0.12], 0, { paint: true, color: '#5fae8f' });
    s.cone([0, 0.35, 0.21], [0, 0.34, 0.27], 0.025, 0.008, { k: 0.01, color: '#ffb12a' });
    s.ellipsoid([0, 0.18, -0.2], [0.08, 0.03, 0.12], { k: 0.04, color: '#5c6478' });
    for (const sx of [1, -1]) {
      s.capsule([sx * 0.04, 0.08, 0.02], [sx * 0.045, 0.0, 0.04], 0.012, { k: 0.01, color: '#ff8a5a' });
      s.sphere([sx * 0.06, 0.38, 0.18], 0.022, { k: 0.0, color: '#ffffff' });
      s.sphere([sx * 0.07, 0.385, 0.19], 0.012, { k: 0.0, color: '#1d1a22' });
    }
  }, { cell: 0.009 });
  const wing = sculptGeo('pigeonwing', (s) => {
    s.ellipsoid([0.12, 0, -0.02], [0.14, 0.02, 0.09], { color: '#7c859a' });
    s.ellipsoid([0.2, 0, -0.06], [0.08, 0.015, 0.06], { k: 0.03, color: '#4e5568' });
  }, { cell: 0.008 });
  return { body, wing };
}
export function treeGeo(v = 0) {
  return sculptGeo('tree' + v, (s) => {
    s.cone([0, 0, 0], [0, 1.6, 0], 0.22, 0.14, { color: '#8a5a32' });
    const r = (i) => Math.sin(i * 12.9898 + v * 78.233) * 0.5 + 0.5;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rad = 0.9 + r(i) * 0.4;
      s.sphere([Math.cos(a) * 0.85, 2.3 + r(i + 3) * 0.6, Math.sin(a) * 0.85], rad, { k: 0.35, color: i % 2 ? '#3fae4a' : '#4cbf55' });
    }
    s.sphere([0, 3.1, 0], 1.15, { k: 0.4, color: '#55c95e' });
  }, { cell: 0.07 });
}
export function bushGeo() {
  return sculptGeo('bush', (s) => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      s.sphere([Math.cos(a) * 0.35, 0.35, Math.sin(a) * 0.35], 0.4, { k: 0.2, color: '#3fae4a' });
    }
    s.sphere([0, 0.6, 0], 0.45, { k: 0.2, color: '#4cbf55' });
  }, { cell: 0.05 });
}
export function cloudGeo(v = 0) {
  return sculptGeo('cloud' + v, (s) => {
    const r = (i) => Math.sin(i * 91.17 + v * 31.7) * 0.5 + 0.5;
    const n = 5 + (v % 3);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 4.5;
      s.sphere([x, 1.5 + r(i) * 2.5, (r(i + 7) - 0.5) * 3], 3 + r(i + 2) * 2.5, { k: 2.2, color: '#ffffff' });
    }
    s.plane([0, 0.4, 0], [0, -1, 0], { inter: true, k: 1.0 });
  }, { cell: 0.5 });
}

// Pickup glow ring
export function ringGeo() {
  return mat('ringgeo', () => new THREE.TorusGeometry(0.5, 0.04, 8, 32));
}

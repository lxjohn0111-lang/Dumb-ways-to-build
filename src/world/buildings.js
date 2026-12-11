// City buildings: facades with window bays that fit each wall exactly, cornices,
// parapets, near-roof 3D window frames, fire escapes and rooftop clutter.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as TX from '../engine/textures.js';
import { GB, propGeos, M } from '../models/props.js';

export const FLOOR_H = 3.2;
export const BAY_W = 3.0;

// ---------------------------------------------------------------------------
// Facade styles (one texture tile = one window bay x one floor)
export const STYLES = {
  brick: { wall: '#d2643f', mortar: '#f0d9bd', frame: '#f5ead6', glass: '#6ec4ea', trim: '#efe2c8', roof: '#d8ccb6', kind: 'brick' },
  brick2: { wall: '#c4553a', mortar: '#e9cfb2', frame: '#2f5d8a', glass: '#7fd0ef', trim: '#e9dcc3', roof: '#cfc3ad', kind: 'brick' },
  blue: { wall: '#3d82d6', frame: '#ffffff', glass: '#9fdcf5', trim: '#e9f2fb', roof: '#d6d0c4', kind: 'painted' },
  teal: { wall: '#2fb0a6', frame: '#fff6e6', glass: '#a5e6f5', trim: '#f7efe0', roof: '#d6d0c4', kind: 'painted' },
  cream: { wall: '#ecd9b4', frame: '#8a5a32', glass: '#79c9ea', trim: '#fff3dc', roof: '#cfc3ad', kind: 'stucco' },
  pink: { wall: '#f2a0a8', frame: '#ffffff', glass: '#9fdcf5', trim: '#fff0f0', roof: '#d6d0c4', kind: 'stucco' },
  glass: { wall: '#4fb0de', frame: '#2c4a63', glass: '#4fb0de', trim: '#d7e3ec', roof: '#b9c3cc', kind: 'glass' },
  glass2: { wall: '#58c7c0', frame: '#2a4f57', glass: '#58c7c0', trim: '#d7e3ec', roof: '#b9c3cc', kind: 'glass' },
  concrete: { wall: '#c9c4ba', frame: '#3a4a5a', glass: '#7fbfe0', trim: '#e8e4dc', roof: '#bdb6aa', kind: 'concrete' },
  night: { wall: '#4a3a7a', frame: '#2a1f4a', glass: '#ffd36a', trim: '#6a5aa0', roof: '#5a4f80', kind: 'painted', lit: true },
  night2: { wall: '#2f4f7a', frame: '#1f2f4a', glass: '#7ff0ff', trim: '#4a6a9a', roof: '#4a5a78', kind: 'brick', mortar: '#3a5a84', lit: true },
  sunset: { wall: '#e9864f', mortar: '#ffd9b0', frame: '#fff1d6', glass: '#ffc98a', trim: '#ffe6c4', roof: '#e0c4a0', kind: 'brick' },
  container: { wall: '#d8574a', frame: '#9a3a30', glass: '#d8574a', trim: '#e9dcc3', roof: '#cfc3ad', kind: 'concrete' },
};

const facadeCache = {};
function facadeTex(styleName) {
  if (facadeCache[styleName]) return facadeCache[styleName];
  const st = STYLES[styleName];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 272;
  const g = c.getContext('2d');
  const W = c.width, H = c.height;
  // wall
  if (st.kind === 'brick' || st.kind === 'painted') {
    // seamless bricks: 12 per row, 40 rows per floor
    const r = rng(styleName.length * 7 + 3);
    const painted = st.kind === 'painted';
    g.fillStyle = painted ? lighten(st.wall, 0.84) : st.mortar || '#f0d9bd';
    g.fillRect(0, 0, W, H);
    const rows = 40, per = 12, bh = H / rows, bw = W / per;
    for (let y = 0; y < rows; y++) {
      const off = y % 2 ? bw / 2 : 0;
      for (let xk = -1; xk <= per; xk++) {
        g.fillStyle = lighten(st.wall, painted ? 0.97 + r() * 0.06 : 0.9 + r() * 0.18);
        const bx = xk * bw + off + 1, by = y * bh + 1;
        g.fillRect(bx, by, bw - 2, bh - 1.6);
        if (!painted) {
          g.fillStyle = 'rgba(255,255,255,0.10)';
          g.fillRect(bx, by, bw - 2, 1);
        }
      }
    }
  } else if (st.kind === 'glass') {
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, lighten(st.glass, 1.25));
    grd.addColorStop(0.5, st.glass);
    grd.addColorStop(1, lighten(st.glass, 0.78));
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath(); g.moveTo(W * 0.15, H); g.lineTo(W * 0.45, 0); g.lineTo(W * 0.6, 0); g.lineTo(W * 0.3, H); g.fill();
    g.fillStyle = st.frame;
    g.fillRect(0, 0, W, 18);
    g.fillRect(0, 0, 8, H);
    g.fillRect(W - 8, 0, 8, H);
    g.fillRect(W / 2 - 3, 18, 6, H);
  } else {
    g.fillStyle = st.wall;
    g.fillRect(0, 0, W, H);
    const r = rng(5);
    for (let i = 0; i < 600; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
      g.fillRect(r() * W, r() * H, 3, 3);
    }
    if (st.kind === 'concrete') {
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(0, H - 40, W, 6);
    }
  }
  if (st.kind !== 'glass') {
    // window: opening 46% of bay width, 56% of floor height
    const ww = W * 0.46, wh = H * 0.56;
    const wx = (W - ww) / 2, wy = H * 0.2;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(wx - 6, wy - 6, ww + 12, wh + 14);
    g.fillStyle = st.frame;
    g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
    const grd = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
    if (st.lit) {
      grd.addColorStop(0, lighten(st.glass, 1.2));
      grd.addColorStop(1, lighten(st.glass, 0.85));
    } else {
      grd.addColorStop(0, lighten(st.glass, 1.35));
      grd.addColorStop(0.6, st.glass);
      grd.addColorStop(1, lighten(st.glass, 0.7));
    }
    g.fillStyle = grd;
    g.fillRect(wx + 4, wy + 4, ww / 2 - 6, wh - 8);
    g.fillRect(wx + ww / 2 + 2, wy + 4, ww / 2 - 6, wh - 8);
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.fillRect(wx + 8, wy + 8, 6, wh - 16);
    g.fillRect(wx + ww / 2 + 6, wy + 8, 6, wh - 16);
    // horizontal muntin
    g.fillStyle = st.frame;
    g.fillRect(wx, wy + wh * 0.38, ww, 5);
    // sill + lintel
    g.fillStyle = st.trim;
    g.fillRect(wx - 12, wy + wh + 4, ww + 24, 12);
    g.fillRect(wx - 8, wy - 18, ww + 16, 12);
    g.fillStyle = 'rgba(0,0,0,0.15)';
    g.fillRect(wx - 12, wy + wh + 15, ww + 24, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  facadeCache[styleName] = t;
  return t;
}
function lighten(hex, f) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, hsl.l * f));
  return '#' + c.getHexString();
}
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

const matCache = {};
export function facadeMat(style) {
  const k = 'f' + style;
  if (!matCache[k]) {
    const st = STYLES[style];
    matCache[k] = new THREE.MeshStandardMaterial({
      map: facadeTex(style), roughness: st.kind === 'glass' ? 0.25 : 0.85, metalness: st.kind === 'glass' ? 0.2 : 0,
      emissive: st.lit ? '#ffffff' : '#000000', emissiveMap: st.lit ? facadeTex(style) : null, emissiveIntensity: st.lit ? 0.25 : 0,
    });
  }
  return matCache[k];
}
export function roofMat(style) {
  const k = 'r' + style;
  if (!matCache[k]) matCache[k] = new THREE.MeshStandardMaterial({ map: TX.roofTileTex(STYLES[style].roof), roughness: 0.9 });
  return matCache[k];
}
export function trimMat(style) {
  const k = 't' + style;
  if (!matCache[k]) matCache[k] = new THREE.MeshStandardMaterial({ map: TX.concreteTex(STYLES[style].trim), roughness: 0.85 });
  return matCache[k];
}
export function plainMat(color, opts = {}) {
  const k = 'p' + color + JSON.stringify(opts);
  if (!matCache[k]) matCache[k] = new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts });
  return matCache[k];
}

// Box with per-face UVs: sides tile by bay/floor, top by 2m
function buildingBoxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w / 2, d / 2], [w / 2, d / 2], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    let [a, b] = dims[f];
    if (f !== 2 && f !== 3) {
      a = Math.max(1, Math.round(a / BAY_W));
      b = b / FLOOR_H;
    }
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * a, uv.getY(idx) * b);
    }
  }
  return g;
}

// ---------------------------------------------------------------------------
// Window frame instancing (3D frames near the roof)
let frameGeo = null;
function getFrameGeo() {
  if (frameGeo) return frameGeo;
  const b = new GB();
  const ww = 1.38, wh = 1.8, t = 0.09, dep = 0.12;
  b.add(new THREE.BoxGeometry(ww + t * 2, t, dep), '#ffffff', [0, wh / 2 + t / 2, 0]);
  b.add(new THREE.BoxGeometry(ww + t * 2, t, dep), '#ffffff', [0, -wh / 2 - t / 2, 0]);
  b.add(new THREE.BoxGeometry(t, wh, dep), '#ffffff', [-ww / 2 - t / 2, 0, 0]);
  b.add(new THREE.BoxGeometry(t, wh, dep), '#ffffff', [ww / 2 + t / 2, 0, 0]);
  b.add(new THREE.BoxGeometry(0.05, wh, 0.05), '#ffffff', [0, 0, -0.02]);
  b.add(new RoundedBoxGeometry(ww + 0.4, 0.12, 0.26, 2, 0.03), '#e8e0d0', [0, -wh / 2 - 0.12, 0.07]);
  frameGeo = b.build();
  return frameGeo;
}

export class WindowFrames {
  constructor(max = 4000) {
    this.mesh = new THREE.InstancedMesh(getFrameGeo(), M.vcFlat(), max);
    this.mesh.count = 0;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.c = new THREE.Color();
  }
  add(x, y, z, rotY, color) {
    if (this.mesh.count >= this.mesh.instanceMatrix.count) return;
    this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(1, 1, 1));
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.setColorAt(i, this.c.set(color));
  }
  finish() {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Building
// opts: { style, parapet:{px,nx,pz,nz}, frames: WindowFrames, frameFloors, decor:bool, rnd, keepClear:[xmin,xmax,zmin,zmax], phys }
export function makeBuilding(level, x, z, w, d, h, opts = {}) {
  const style = opts.style || 'brick';
  const st = STYLES[style];
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  const body = new THREE.Mesh(buildingBoxGeo(w, h, d), [facadeMat(style), facadeMat(style), roofMat(style), facadeMat(style), facadeMat(style), facadeMat(style)]);
  body.position.y = h / 2;
  body.receiveShadow = true;
  body.castShadow = true;
  grp.add(body);
  const phys = level.physics;
  if (opts.collide !== false) phys.addStaticBox(x, h / 2, z, w / 2, h / 2, d / 2);
  const trim = trimMat(style);

  if (st.kind !== 'glass') {
    // cornice
    const cor = new THREE.Mesh(new RoundedBoxGeometry(w + 0.5, 0.5, d + 0.5, 2, 0.08), trim);
    cor.position.y = h - 0.32;
    cor.castShadow = true;
    cor.receiveShadow = true;
    grp.add(cor);
    const cor2 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, 0.18, d + 0.28), trim);
    cor2.position.y = h - 0.7;
    grp.add(cor2);
    // floor bands every 4 floors
    for (let f = 4; f * FLOOR_H < h - 4; f += 4) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.22, d + 0.18), trim);
      band.position.y = f * FLOOR_H - 0.05;
      grp.add(band);
    }
    // corner pilasters
    if (st.kind === 'brick') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, h - 0.9, 0.5), facadeMat(style));
        p.position.set(sx * (w / 2 - 0.15), (h - 0.9) / 2, sz * (d / 2 - 0.15));
        grp.add(p);
      }
    }
  } else {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.6, d + 0.3), plainMat(st.frame, { roughness: 0.5, metalness: 0.3 }));
    cap.position.y = h - 0.2;
    grp.add(cap);
  }

  // parapets
  const pp = opts.parapet || {};
  const def = opts.parapetH ?? 0.7;
  const T = 0.3;
  const edges = [
    ['px', w / 2 - T / 2, 0, T, d],
    ['nx', -w / 2 + T / 2, 0, T, d],
    ['pz', 0, d / 2 - T / 2, w, T],
    ['nz', 0, -d / 2 + T / 2, w, T],
  ];
  for (const [k, ex, ez, ew, ed] of edges) {
    const ph = pp[k] !== undefined ? pp[k] : def;
    if (ph <= 0) continue;
    const pm = new THREE.Mesh(new THREE.BoxGeometry(ew, ph, ed), st.kind === 'glass' ? plainMat(st.frame, { roughness: 0.5, metalness: 0.3 }) : facadeMat(style));
    pm.position.set(ex, h + ph / 2, ez);
    pm.castShadow = true;
    pm.receiveShadow = true;
    grp.add(pm);
    const cap = new THREE.Mesh(new RoundedBoxGeometry(ew + 0.12, 0.1, ed + 0.12, 1, 0.03), trim);
    cap.position.set(ex, h + ph + 0.05, ez);
    cap.receiveShadow = true;
    grp.add(cap);
    if (opts.collide !== false) phys.addStaticBox(x + ex, h + (ph + 0.1) / 2, z + ez, ew / 2, (ph + 0.1) / 2, ed / 2);
  }

  // 3D window frames for the top floors
  if (opts.frames && st.kind !== 'glass') {
    const nf = Math.floor(h / FLOOR_H);
    const floors = opts.frameFloors ?? 3;
    const faces = [
      [w, d / 2, 0, (u) => [u, d / 2], 0],
      [w, -d / 2, Math.PI, (u) => [-u, -d / 2], 0],
      [d, w / 2, Math.PI / 2, (u) => [w / 2, -u], 0],
      [d, -w / 2, -Math.PI / 2, (u) => [-w / 2, u], 0],
    ];
    for (const [len, , rot, pos] of faces) {
      const bays = Math.max(1, Math.round(len / BAY_W));
      const bw = len / bays;
      for (let f = Math.max(1, nf - floors); f < nf; f++) {
        const wy = f * FLOOR_H + FLOOR_H * (1 - 0.2 - 0.28);
        if (wy > h - 1.2) continue;
        for (let b = 0; b < bays; b++) {
          const u = -len / 2 + bw * (b + 0.5);
          const [px, pz] = pos(u);
          const off = 0.04;
          const nx = Math.sin(rot) * off, nz = Math.cos(rot) * off;
          opts.frames.add(x + px + nx, wy, z + pz + nz, rot, st.frame);
        }
      }
    }
  }

  // fire escape on one long side
  if (opts.fireEscape && st.kind === 'brick' && h > 14) addFireEscape(grp, w, d, h, opts.rnd || Math.random);

  level.cityGroup.add(grp);
  const b = { x, z, w, d, h, style, grp, top: h };
  if (opts.decor) decorateRoof(level, b, opts);
  return b;
}

function addFireEscape(grp, w, d, h, rnd) {
  const b = new GB();
  const side = rnd() > 0.5 ? 1 : -1;
  const xw = Math.min(5, w * 0.45);
  const top = Math.floor(h / FLOOR_H) - 1;
  const z0 = side * (d / 2 + 0.6);
  for (let f = Math.max(2, top - 6); f <= top; f++) {
    const y = f * FLOOR_H + 0.05;
    b.add(new THREE.BoxGeometry(xw, 0.06, 1.1), '#3a4652', [0, y, z0]);
    b.add(new THREE.BoxGeometry(xw, 0.05, 0.05), '#3a4652', [0, y + 0.9, z0 + side * 0.55]);
    for (let i = 0; i <= 6; i++) b.add(new THREE.BoxGeometry(0.035, 0.9, 0.035), '#3a4652', [-xw / 2 + (i / 6) * xw, y + 0.45, z0 + side * 0.55]);
    // stairs to next
    if (f < top) {
      const st = new THREE.BoxGeometry(Math.hypot(xw * 0.7, FLOOR_H), 0.06, 0.7);
      b.add(st, '#3a4652', [0, y + FLOOR_H / 2, z0], [0, 0, Math.atan2(FLOOR_H, xw * 0.7) * (f % 2 ? 1 : -1)]);
    }
  }
  const m = new THREE.Mesh(b.build(), M.vcMetal());
  m.castShadow = true;
  grp.add(m);
}

// ---------------------------------------------------------------------------
// Rooftop decor
export function decorateRoof(level, b, opts = {}) {
  const rnd = opts.rnd || Math.random;
  const G = propGeos();
  const keep = opts.keepClear; // in world coords [xmin,xmax,zmin,zmax]
  const placed = [];
  const items = opts.decorItems || ['ac', 'ac', 'vent', 'vent', 'watertower', 'skylight', 'chimney', 'dish', 'shed'];
  const n = opts.decorCount ?? Math.floor(2 + rnd() * 3);
  const margin = 1.2;
  for (let i = 0; i < n * 3 && placed.length < n; i++) {
    const kind = items[Math.floor(rnd() * items.length)];
    const sz = { ac: [1.8, 1.3], vent: [0.6, 0.6], watertower: [3.6, 3.6], skylight: [2.3, 1.7], chimney: [1, 1], dish: [1.2, 1.2], shed: [3, 2.6] }[kind];
    if (sz[0] > b.w - margin * 2 || sz[1] > b.d - margin * 2) continue;
    const px = b.x - b.w / 2 + margin + sz[0] / 2 + rnd() * (b.w - margin * 2 - sz[0]);
    const pz = b.z - b.d / 2 + margin + sz[1] / 2 + rnd() * (b.d - margin * 2 - sz[1]);
    if (keep && px + sz[0] / 2 > keep[0] && px - sz[0] / 2 < keep[1] && pz + sz[1] / 2 > keep[2] && pz - sz[1] / 2 < keep[3]) continue;
    if (placed.some((p) => Math.abs(p[0] - px) < (p[2] + sz[0]) / 2 + 0.3 && Math.abs(p[1] - pz) < (p[3] + sz[1]) / 2 + 0.3)) continue;
    placed.push([px, pz, sz[0], sz[1]]);
    const rotY = Math.floor(rnd() * 4) * (Math.PI / 2);
    const y = b.h;
    let geo, material = M.vcFlat(), col = null;
    if (kind === 'shed') {
      addShed(level, px, y, pz, rotY, b.style);
      continue;
    }
    geo = G[kind];
    if (kind === 'watertower' || kind === 'dish') material = M.vcMetal();
    const m = new THREE.Mesh(geo, material);
    m.position.set(px, y, pz);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    level.cityGroup.add(m);
    // colliders
    if (kind === 'ac') col = [0.85, 0.55, 0.6, 0.55];
    else if (kind === 'chimney') col = [0.45, 1.0, 0.45, 1.0];
    else if (kind === 'vent') col = [0.25, 0.55, 0.25, 0.55];
    else if (kind === 'skylight') col = [1.1, 0.25, 0.8, 0.25];
    else if (kind === 'watertower') {
      level.physics.addStaticBox(px, y + 4.9, pz, 1.55, 1.7, 1.55);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        level.physics.addStaticBox(px + Math.cos(a) * 1.2, y + 1.6, pz + Math.sin(a) * 1.2, 0.1, 1.6, 0.1);
      }
      if (level.boltSpots) level.boltSpots.push(new THREE.Vector3(px, y + 7.6, pz));
    }
    if (col) {
      const sw = rotY % Math.PI !== 0;
      level.physics.addStaticBox(px, y + col[1], pz, sw ? col[2] : col[0], col[1], sw ? col[0] : col[2]);
    }
  }
}

function addShed(level, x, y, z, rotY, style) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const w = 2.8, d = 2.4, h = 2.6;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat(STYLES[style].kind === 'glass' ? 'concrete' : style));
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(w + 0.3, 0.2, d + 0.3, 1, 0.05), trimMat(style));
  roof.position.y = h + 0.1;
  g.add(roof);
  const door = new THREE.Mesh(new RoundedBoxGeometry(1.0, 2.0, 0.1, 1, 0.03), plainMat('#5a6b7a'));
  door.position.set(0, 1.0, d / 2 + 0.03);
  g.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), plainMat('#e9d7a8', { metalness: 0.6, roughness: 0.3 }));
  knob.position.set(0.35, 1.0, d / 2 + 0.1);
  g.add(knob);
  level.cityGroup.add(g);
  const sw = rotY % Math.PI !== 0;
  level.physics.addStaticBox(x, y + h / 2 + 0.1, z, (sw ? d : w) / 2, h / 2 + 0.1, (sw ? w : d) / 2);
  if (level.boltSpots) level.boltSpots.push(new THREE.Vector3(x, y + h + 0.9, z));
}

// Construction steel frame (skeleton building) - visual + colliders for floors
export function steelFrame(level, x, z, w, d, h, floorsWithDeck = []) {
  const b = new GB();
  const cols = Math.max(2, Math.round(w / 4) + 1), rows = Math.max(2, Math.round(d / 4) + 1);
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const px = -w / 2 + (i / (cols - 1)) * w, pz = -d / 2 + (j / (rows - 1)) * d;
      b.add(new THREE.BoxGeometry(0.3, h, 0.3), '#5f86b0', [px, h / 2, pz]);
    }
  for (let y = FLOOR_H; y <= h + 0.01; y += FLOOR_H) {
    for (let i = 0; i < cols; i++) b.add(new THREE.BoxGeometry(0.25, 0.3, d), '#5f86b0', [-w / 2 + (i / (cols - 1)) * w, y, 0]);
    for (let j = 0; j < rows; j++) b.add(new THREE.BoxGeometry(w, 0.3, 0.25), '#5f86b0', [0, y, -d / 2 + (j / (rows - 1)) * d]);
  }
  const m = new THREE.Mesh(b.build(), M.vcMetal());
  m.position.set(x, 0, z);
  m.castShadow = true;
  level.cityGroup.add(m);
  for (const f of floorsWithDeck) {
    const y = f * FLOOR_H;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), new THREE.MeshStandardMaterial({ map: TX.woodTex('#cf8f4a'), roughness: 0.8 }));
    deck.material.map.repeat.set(w / 2, d / 2);
    deck.position.set(x, y + 0.21, z);
    deck.receiveShadow = true;
    level.cityGroup.add(deck);
    level.physics.addStaticBox(x, y + 0.21, z, w / 2, 0.06, d / 2);
  }
}

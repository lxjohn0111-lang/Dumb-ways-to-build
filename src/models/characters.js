// Little human construction workers: sculpted as ONE seamless skinned mesh each.
import * as THREE from 'three';
import { Sculpt, polygonize, regionColors, srgbToLinear } from '../engine/sdf.js';

// ---------------------------------------------------------------------------
// Looks / palettes
export const SKIN_TONES = ['#f8d5b8', '#efbf98', '#d9a077', '#b97d52', '#8f5c3c', '#6b412a'];
export const HAIR_COLORS = ['#5a3a22', '#26201c', '#e0b65a', '#c05a2b', '#b9b9b9', '#7a4a2a'];

export const OUTFITS = {
  hivis_orange: { name: 'Hi-Vis Orange', shirt: '#3b5f9a', vest: '#ff7a1a', stripe: '#e8f1f2', pants: '#3d5f8f', boots: '#7a4a2a', gloves: '#f2c230', belt: '#4a3226' },
  hivis_yellow: { name: 'Hi-Vis Yellow', shirt: '#4a78c0', vest: '#d7f23a', stripe: '#cfd8dc', pants: '#2f3c52', boots: '#3b2f2a', gloves: '#ff8a2a', belt: '#2b2b2b' },
  overalls: { name: 'Blue Overalls', shirt: '#e64b3c', vest: '#3e74c9', stripe: '#3e74c9', pants: '#3e74c9', boots: '#5b3a24', gloves: '#f0e0c0', belt: '#f2c230' },
  plaid: { name: 'Lumber Red', shirt: '#c8323a', vest: '#c8323a', stripe: '#2a2a2a', pants: '#405a7a', boots: '#6b4426', gloves: '#e7c27a', belt: '#3a2a20' },
  inspector: { name: 'Inspector', shirt: '#f4f4f4', vest: '#f4f4f4', stripe: '#d0d6da', pants: '#5a6470', boots: '#222222', gloves: '#f4f4f4', belt: '#222222' },
  tux: { name: 'Fancy Tux', shirt: '#ffffff', vest: '#22252b', stripe: '#22252b', pants: '#22252b', boots: '#111111', gloves: '#ffffff', belt: '#c8323a' },
  green_team: { name: 'Site Green', shirt: '#2f9e5b', vest: '#ffde3b', stripe: '#f4f4f4', pants: '#3b4a3b', boots: '#4a2f1f', gloves: '#2f2f2f', belt: '#3b2b1f' },
  pink: { name: 'Bubblegum', shirt: '#ff8fc7', vest: '#7b5cff', stripe: '#ffde3b', pants: '#7b5cff', boots: '#ffffff', gloves: '#ff4fa3', belt: '#7b5cff' },
  astro: { name: 'Space Cadet', shirt: '#e9eef3', vest: '#e9eef3', stripe: '#ff7a1a', pants: '#e9eef3', boots: '#9aa6b2', gloves: '#9aa6b2', belt: '#3e74c9' },
  golden: { name: 'Golden Legend', shirt: '#ffe27a', vest: '#f2b52a', stripe: '#fff4c2', pants: '#c98f1a', boots: '#7a4a12', gloves: '#fff4c2', belt: '#7a4a12' },
};

export function lookPalette(look) {
  const o = OUTFITS[look.outfit] || OUTFITS.hivis_orange;
  return {
    skin: look.skin, hair: look.hair, blush: blushFor(look.skin), lip: '#7a3426',
    shirt: o.shirt, vest: o.vest, stripe: o.stripe, pants: o.pants, boots: o.boots,
    sole: '#2a2522', gloves: o.gloves, belt: o.belt, buckle: '#f2c230', leather: '#8a5a32', cuff: o.gloves,
  };
}
function blushFor(skin) {
  const c = new THREE.Color(skin);
  c.lerp(new THREE.Color('#ff6f6f'), 0.35);
  return '#' + c.getHexString();
}

// ---------------------------------------------------------------------------
// Body sculpt
const BONES = ['root', 'hips', 'spine', 'head', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));

export const BODY_TYPES = {
  regular: { tw: 1, belly: 1, leg: 1, head: 1, arm: 1 },
  chunky: { tw: 1.18, belly: 1.3, leg: 0.92, head: 1.02, arm: 1.08 },
  lanky: { tw: 0.9, belly: 0.85, leg: 1.32, head: 0.96, arm: 1.12 },
};

function bodyLayout(type) {
  const t = BODY_TYPES[type] || BODY_TYPES.regular;
  const hipY = 0.4 * t.leg;
  const lift = hipY - 0.4;
  const L = {
    t,
    hipY,
    hips: [0, hipY, 0],
    spine: [0, 0.6 + lift, 0],
    neck: [0, 0.8 + lift, 0],
    headC: [0, 1.08 + lift, 0],
    headR: 0.262 * t.head,
    shoulder: [0.19 * t.tw, 0.745 + lift, 0],
    elbow: [0.19 * t.tw + 0.13 * t.arm, 0.745 + lift - 0.155 * t.arm, 0.015],
    wrist: [0.19 * t.tw + 0.23 * t.arm, 0.745 + lift - 0.275 * t.arm, 0.03],
    hip: [0.1 * t.tw, hipY - 0.02, 0],
    knee: [0.108 * t.tw, hipY * 0.52, 0.012],
    ankle: [0.112 * t.tw, 0.09, 0],
  };
  return L;
}
const mirror = (p) => [-p[0], p[1], p[2]];

function sculptBody(type) {
  const L = bodyLayout(type);
  const t = L.t;
  const s = new Sculpt();
  const lift = L.hipY - 0.4;
  const hc = L.headC, hr = L.headR;
  // --- head (cranium + chubby cheeks + jaw) ---
  s.sphere([hc[0], hc[1] + 0.02, hc[2] - 0.012], hr, { region: 'skin', bone: B.head });
  s.ellipsoid([0, hc[1] - 0.075, 0.035], [hr * 0.84, hr * 0.64, hr * 0.78], { k: 0.09, region: 'skin', bone: B.head });
  // nose
  s.sphere([0, hc[1] - 0.045, hc[2] + hr * 0.93], 0.052 * t.head, { k: 0.025, region: 'skin', bone: B.head });
  // ears
  for (const sx of [1, -1]) {
    s.ellipsoid([sx * hr * 0.96, hc[1] - 0.03, -0.01], [0.04, 0.066, 0.05], { k: 0.025, region: 'skin', bone: B.head });
    s.sphere([sx * hr * 1.02, hc[1] - 0.03, 0.0], 0.022, { sub: true, k: 0.02 });
  }
  // neck
  s.capsule([0, L.neck[1] - 0.04, 0], [0, L.neck[1] + 0.1, 0.0], 0.085, { k: 0.06, region: 'skin', bone: B.head });
  // --- torso ---
  s.ellipsoid([0, L.spine[1], 0], [0.235 * t.tw, 0.25, 0.195 * t.tw], { k: 0.06, region: 'shirt', bone: B.spine });
  s.sphere([0, L.spine[1] - 0.07, 0.04 * t.belly], 0.19 * t.belly * (0.9 + 0.1 * t.tw), { k: 0.12, region: 'shirt', bone: B.spine });
  for (const sx of [1, -1]) s.sphere([sx * 0.165 * t.tw, L.shoulder[1] - 0.01, 0], 0.095, { k: 0.08, region: 'shirt', bone: B.spine });
  // pelvis
  s.ellipsoid([0, L.hipY + 0.02, 0], [0.205 * t.tw, 0.12, 0.165 * t.tw], { k: 0.06, region: 'pants', bone: B.hips });
  // vest pockets (geometry) + tool belt pouches
  for (const sx of [1, -1]) {
    s.box([sx * 0.095 * t.tw, L.spine[1] + 0.06, 0.18 * t.tw + 0.004], [0.045, 0.038, 0.016], 0.012, { k: 0.012, region: 'vest', bone: B.spine, rot: [-0.25, 0, 0] });
    s.box([sx * 0.175 * t.tw, L.hipY - 0.0, 0.095 * t.tw], [0.05, 0.062, 0.035], 0.018, { k: 0.01, region: 'leather', bone: B.hips, rot: [0, sx * 0.55, 0] });
  }
  // --- arms ---
  const arm = (sx, side) => {
    const sh = sx > 0 ? L.shoulder : mirror(L.shoulder);
    const el = sx > 0 ? L.elbow : mirror(L.elbow);
    const wr = sx > 0 ? L.wrist : mirror(L.wrist);
    s.cone(sh, el, 0.074 * t.arm, 0.063 * t.arm, { k: 0.05, region: 'shirt', bone: B['uArm' + side] });
    s.cone(el, wr, 0.063 * t.arm, 0.052 * t.arm, { k: 0.03, region: 'shirt', bone: B['fArm' + side] });
    // mitten glove
    const hx = wr[0] + sx * 0.012, hy = wr[1] - 0.065, hz = wr[2] + 0.008;
    s.ellipsoid([hx, hy, hz], [0.055, 0.07, 0.047], { k: 0.035, region: 'gloves', bone: B['hand' + side], rot: [0, 0, sx * 0.12] });
    s.capsule([hx - sx * 0.02, hy + 0.03, hz + 0.035], [hx - sx * 0.03, hy - 0.012, hz + 0.058], 0.021, { k: 0.018, region: 'gloves', bone: B['hand' + side] });
    // cuff ring
    s.torus([wr[0], wr[1] + 0.005, wr[2]], 0.05, 0.016, { k: 0.015, region: 'cuff', bone: B['hand' + side], rot: [0, 0, sx * 0.25] });
  };
  arm(1, 'L');
  arm(-1, 'R');
  // --- legs ---
  const leg = (sx, side) => {
    const hp = sx > 0 ? L.hip : mirror(L.hip);
    const kn = sx > 0 ? L.knee : mirror(L.knee);
    const an = sx > 0 ? L.ankle : mirror(L.ankle);
    s.cone(hp, kn, 0.092 * t.tw, 0.078, { k: 0.045, region: 'pants', bone: B['thigh' + side] });
    s.cone(kn, an, 0.078, 0.07, { k: 0.03, region: 'pants', bone: B['shin' + side] });
    // chunky boot with toe cap
    s.box([an[0], 0.058, 0.03], [0.078, 0.058, 0.112], 0.05, { k: 0.03, region: 'boots', bone: B['foot' + side] });
    s.sphere([an[0], 0.06, 0.105], 0.068, { k: 0.035, region: 'boots', bone: B['foot' + side] });
    s.cylinder([an[0], 0.115, 0], 0.08, 0.03, 0.02, { k: 0.03, region: 'boots', bone: B['foot' + side] });
  };
  leg(1, 'L');
  leg(-1, 'R');
  // flatten soles
  s.plane([0, 0.0, 0], [0, -1, 0], { inter: true, k: 0.01 });

  // --- paint ---
  const sy = L.spine[1];
  // vest body (excluding arms)
  const TORSO = [B.spine, B.hips];
  s.box([0, sy + 0.02, 0], [0.3 * t.tw, 0.215, 0.32], 0, { paint: true, region: 'vest', onlyOver: 'shirt', onBones: [B.spine] });
  // open front showing shirt
  s.box([0, sy + 0.06, 0.25], [0.032, 0.2, 0.12], 0, { paint: true, region: 'shirt', onlyOver: 'vest' });
  // reflective stripes
  s.box([0, sy + 0.1, 0], [0.4, 0.019, 0.4], 0, { paint: true, region: 'stripe', onlyOver: 'vest', onBones: TORSO });
  s.box([0, sy - 0.02, 0], [0.4, 0.019, 0.4], 0, { paint: true, region: 'stripe', onlyOver: 'vest', onBones: TORSO });
  // belt + buckle
  s.box([0, L.hipY + 0.075, 0], [0.4, 0.024, 0.4], 0, { paint: true, region: 'belt', onBones: TORSO });
  s.box([0, L.hipY + 0.075, 0.25], [0.03, 0.026, 0.1], 0, { paint: true, region: 'buckle', onlyOver: 'belt' });
  // soles
  s.box([0, 0.012, 0], [0.5, 0.016, 0.5], 0, { paint: true, region: 'sole', onlyOver: 'boots' });
  // blush
  for (const sx of [1, -1]) s.sphere([sx * hr * 0.55, hc[1] - 0.075, hr * 0.78], 0.05, { paint: true, region: 'blush', onlyOver: 'skin' });
  // hair: back + sides of head, above ears
  s.custom(
    (x, y, z) => {
      const dz = z + 0.07;
      const e = Math.hypot(x / (hr * 1.2), (y - hc[1] - 0.03) / (hr * 1.05), dz / (hr * 1.0)) - 1;
      const above = hc[1] - 0.02 - y + Math.max(0, z) * 0.6;
      return Math.max(e, above, z - hr * 0.2);
    },
    [-1, 0, -1], [1, 2, 1],
    { paint: true, region: 'hair', onlyOver: 'skin' }
  );
  for (const sx of [1, -1]) s.sphere([sx * hr * 0.98, hc[1] - 0.03, -0.01], 0.075, { paint: true, region: 'skin', onlyOver: 'hair' });
  return { s, L };
}

// cache per body type
const bodyCache = {};
export function getBody(type = 'regular') {
  if (bodyCache[type]) return bodyCache[type];
  const { s, L } = sculptBody(type);
  const { P, parent } = bonePositions(L);
  const JR = { head: 0.13, uArmL: 0.1, uArmR: 0.1, fArmL: 0.08, fArmR: 0.08, handL: 0.07, handR: 0.07, thighL: 0.12, thighR: 0.12, shinL: 0.09, shinR: 0.09, footL: 0.09, footR: 0.09, spine: 0.16, hips: 0.1 };
  const joints = [];
  for (const n of BONES) if (parent[n]) joints[B[n]] = { parent: B[parent[n]], pos: P[n], r: JR[n] || 0.1 };
  const geo = polygonize(s, { cell: 0.0115, skin: true, skinBlend: 0.06, joints });
  // Feature anchors via raycasts on the sculpt
  const hc = L.headC, hr = L.headR;
  const cast = (o, d) => s.raycast(o, d, 1.5);
  const eyeL = cast([0.088, hc[1] + 0.012, hc[2] + 0.8], [0, 0, -1]);
  const eyeR = cast([-0.088, hc[1] + 0.012, hc[2] + 0.8], [0, 0, -1]);
  const mouthPts = [];
  for (let i = 0; i <= 10; i++) {
    const x = -0.075 + (i / 10) * 0.15;
    const y = hc[1] - 0.115 + 0.03 * Math.pow(x / 0.075, 2);
    const h = cast([x, y, hc[2] + 0.8], [0, 0, -1]);
    if (h) mouthPts.push(h);
  }
  const mouthC = cast([0, hc[1] - 0.11, hc[2] + 0.8], [0, 0, -1]);
  const top = cast([0, hc[1] + 1, 0], [0, -1, 0]);
  const noseBot = cast([0, hc[1] - 0.085, hc[2] + 0.8], [0, 0, -1]);
  bodyCache[type] = { geo, L, sculpt: s, anchors: { eyeL, eyeR, mouthPts, mouthC, top, noseBot } };
  return bodyCache[type];
}

function bonePositions(L) {
  const P = {
    root: [0, 0, 0],
    hips: L.hips,
    spine: L.spine,
    head: [0, L.neck[1], 0],
    uArmL: L.shoulder,
    fArmL: L.elbow,
    handL: L.wrist,
    uArmR: mirror(L.shoulder),
    fArmR: mirror(L.elbow),
    handR: mirror(L.wrist),
    thighL: L.hip,
    shinL: L.knee,
    footL: L.ankle,
    thighR: mirror(L.hip),
    shinR: mirror(L.knee),
    footR: mirror(L.ankle),
  };
  const parent = {
    root: null, hips: 'root', spine: 'hips', head: 'spine',
    uArmL: 'spine', fArmL: 'uArmL', handL: 'fArmL',
    uArmR: 'spine', fArmR: 'uArmR', handR: 'fArmR',
    thighL: 'hips', shinL: 'thighL', footL: 'shinL',
    thighR: 'hips', shinR: 'thighR', footR: 'shinR',
  };
  return { P, parent };
}

// ---------------------------------------------------------------------------
// Shared materials
let charMat = null;
export function characterMaterial() {
  if (charMat) return charMat;
  charMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.0 });
  addRim(charMat, 0.35);
  return charMat;
}
export function addRim(mat, strength = 0.3, color = '#fff6e0') {
  const rimColor = new THREE.Color(color);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.rimColor = { value: rimColor };
    sh.uniforms.rimStrength = { value: strength };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;')
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += rimColor * rimF * rimStrength;`
      );
  };
  mat.customProgramCacheKey = () => 'rim' + strength;
}

const featureMats = {};
function fmat(hex, opts = {}) {
  const key = hex + JSON.stringify(opts);
  if (!featureMats[key]) featureMats[key] = new THREE.MeshStandardMaterial({ color: hex, roughness: opts.r ?? 0.35, metalness: opts.m ?? 0, ...(opts.extra || {}) });
  return featureMats[key];
}

// ---------------------------------------------------------------------------
// Face features
const sphereGeo = new THREE.SphereGeometry(1, 24, 16);

function orientTo(obj, n) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n[0], n[1], n[2]));
  obj.quaternion.copy(q);
}

function buildEyes(anchor, style, headOrigin, hairHex) {
  const g = new THREE.Group();
  const eyes = [];
  for (const [a, sx] of [[anchor.eyeL, 1], [anchor.eyeR, -1]]) {
    if (!a) continue;
    const e = new THREE.Group();
    e.position.set(a.p[0] - headOrigin[0], a.p[1] - headOrigin[1], a.p[2] - headOrigin[2]);
    orientTo(e, a.n);
    const white = new THREE.Mesh(sphereGeo, fmat('#ffffff', { r: 0.2 }));
    white.scale.set(0.056, 0.066, 0.03);
    white.position.z = -0.004;
    e.add(white);
    const pupilG = new THREE.Group();
    pupilG.position.z = 0.02;
    const pupil = new THREE.Mesh(sphereGeo, fmat('#1d1a22', { r: 0.15 }));
    pupil.scale.set(0.03, 0.037, 0.014);
    pupilG.add(pupil);
    const hl = new THREE.Mesh(sphereGeo, fmat('#ffffff', { r: 0.1, extra: { emissive: '#ffffff', emissiveIntensity: 0.6 } }));
    hl.scale.set(0.011, 0.011, 0.006);
    hl.position.set(0.012 * sx, 0.014, 0.011);
    pupilG.add(hl);
    e.add(pupilG);
    // eyelid (skin-colored, used for blink/sleepy) - colored later
    const lid = new THREE.Mesh(sphereGeo, fmat('#f0c09a', { r: 0.6 }));
    lid.scale.set(0.06, 0.07, 0.034);
    lid.position.z = -0.002;
    lid.visible = false;
    e.add(lid);
    // X eyes for KO
    const xg = new THREE.Group();
    for (const r of [0.785, -0.785]) {
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.06, 4, 8), fmat('#1d1a22'));
      bar.rotation.z = r;
      bar.position.z = 0.024;
      xg.add(bar);
    }
    xg.visible = false;
    e.add(xg);
    // brow
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.05, 4, 8), fmat(hairHex, { r: 0.8 }));
    brow.rotation.z = Math.PI / 2 + sx * 0.12;
    brow.position.set(0, 0.085, 0.01);
    e.add(brow);
    g.add(e);
    eyes.push({ root: e, white, pupilG, lid, xg, brow, sx });
  }
  // style accessories
  if (style === 'shades' || style === 'glasses' || style === 'goggles') {
    const mid = new THREE.Vector3().addVectors(eyes[0].root.position, eyes[1].root.position).multiplyScalar(0.5);
    const acc = new THREE.Group();
    acc.position.copy(mid);
    acc.position.z += 0.03;
    for (const e of eyes) {
      const off = e.root.position.clone().sub(mid);
      if (style === 'shades') {
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.012, 24), fmat('#1b1e26', { r: 0.1, m: 0.5 }));
        lens.rotation.x = Math.PI / 2;
        lens.scale.set(1.15, 1, 0.9);
        lens.position.set(off.x, off.y, off.z + 0.008);
        acc.add(lens);
      } else {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 8, 28), fmat(style === 'goggles' ? '#ff7a1a' : '#2a2a2a', { r: 0.4 }));
        ring.position.set(off.x, off.y, off.z + 0.01);
        acc.add(ring);
        if (style === 'goggles') {
          const glass = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), fmat('#9fe3ff', { r: 0.05, extra: { transparent: true, opacity: 0.45 } }));
          glass.position.set(off.x, off.y, off.z + 0.012);
          acc.add(glass);
        }
      }
    }
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.05, 4, 8), fmat('#2a2a2a'));
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.01, 0.0);
    acc.add(bridge);
    if (style === 'goggles') {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.014, 6, 40, Math.PI * 1.25), fmat('#333'));
      strap.rotation.set(0, 0, Math.PI * -0.125);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, 0, -0.27);
      acc.add(strap);
    }
    g.add(acc);
  }
  return { group: g, eyes, style };
}

function buildMouths(anchor, headOrigin) {
  const pts = anchor.mouthPts.map((h) => new THREE.Vector3(h.p[0] - headOrigin[0], h.p[1] - headOrigin[1], h.p[2] - headOrigin[2] + 0.004));
  const g = new THREE.Group();
  const cen = new THREE.Vector3();
  for (const p of pts) cen.add(p);
  cen.multiplyScalar(1 / pts.length);
  const local = pts.map((p) => p.clone().sub(cen));
  const smile = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(local), 24, 0.011, 8, false), fmat('#5a231a', { r: 0.5 }));
  smile.position.copy(cen);
  g.add(smile);
  const mc = anchor.mouthC;
  const center = new THREE.Vector3(mc.p[0] - headOrigin[0], mc.p[1] - headOrigin[1] + 0.012, mc.p[2] - headOrigin[2]);
  // open grin: half disc
  const open = new THREE.Group();
  open.position.copy(center);
  orientTo(open, mc.n);
  const shape = new THREE.Shape();
  shape.moveTo(-0.075, 0.01);
  shape.quadraticCurveTo(0, 0.028, 0.075, 0.01);
  shape.quadraticCurveTo(0.07, -0.08, 0, -0.085);
  shape.quadraticCurveTo(-0.07, -0.08, -0.075, 0.01);
  const og = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 16 });
  const openM = new THREE.Mesh(og, fmat('#4a1414', { r: 0.6 }));
  openM.position.z = -0.012;
  open.add(openM);
  const tongue = new THREE.Mesh(sphereGeo, fmat('#ff6b7a', { r: 0.5 }));
  tongue.scale.set(0.04, 0.022, 0.012);
  tongue.position.set(0, -0.06, 0.004);
  open.add(tongue);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, 0.01), fmat('#ffffff', { r: 0.3 }));
  teeth.position.set(0, 0.0, 0.004);
  open.add(teeth);
  open.visible = false;
  g.add(open);
  // "O" mouth
  const o = new THREE.Mesh(sphereGeo, fmat('#4a1414', { r: 0.6 }));
  o.position.copy(center).add(new THREE.Vector3(0, -0.02, 0));
  orientTo(o, mc.n);
  o.scale.set(0.035, 0.045, 0.015);
  o.visible = false;
  g.add(o);
  return { group: g, smile, open, o };
}

// Mustaches: sculpted in body space so they hug the face exactly
const STACHE = {
  none: null,
  handlebar: (s, a) => {
    const [x, y, z] = a.noseBot.p;
    for (const sx of [1, -1]) {
      s.capsule([0, y - 0.012, z - 0.004], [sx * 0.06, y - 0.02, z - 0.02], 0.02, { k: 0.02, region: 'hair' });
      s.capsule([sx * 0.06, y - 0.02, z - 0.02], [sx * 0.095, y + 0.01, z - 0.04], 0.012, { k: 0.02, region: 'hair' });
      s.sphere([sx * 0.098, y + 0.018, z - 0.042], 0.011, { k: 0.01, region: 'hair' });
    }
  },
  walrus: (s, a) => {
    const [x, y, z] = a.noseBot.p;
    s.ellipsoid([0, y - 0.03, z - 0.01], [0.085, 0.035, 0.03], { region: 'hair' });
    for (let i = -3; i <= 3; i++) s.sphere([i * 0.024, y - 0.055, z - 0.012 - Math.abs(i) * 0.006], 0.018, { k: 0.02, region: 'hair' });
  },
  chevron: (s, a) => {
    const [x, y, z] = a.noseBot.p;
    s.box([0, y - 0.022, z - 0.012], [0.07, 0.018, 0.02], 0.016, { region: 'hair' });
  },
  beard: (s, a) => {
    const [x, y, z] = a.noseBot.p;
    s.ellipsoid([0, y - 0.025, z - 0.012], [0.08, 0.026, 0.028], { region: 'hair' });
    s.ellipsoid([0, y - 0.13, z - 0.06], [0.15, 0.1, 0.09], { k: 0.04, region: 'hair' });
    s.sphere([0, y - 0.07, z + 0.01], 0.04, { sub: true, k: 0.02 });
  },
  goatee: (s, a) => {
    const [x, y, z] = a.noseBot.p;
    s.ellipsoid([0, y - 0.15, z - 0.04], [0.04, 0.045, 0.035], { region: 'hair' });
  },
};
const stacheCache = {};
function buildStache(style, bodyType, anchors) {
  if (!STACHE[style]) return null;
  const key = style + bodyType;
  if (!stacheCache[key]) {
    const s = new Sculpt();
    STACHE[style](s, anchors);
    stacheCache[key] = polygonize(s, { cell: 0.005 });
  }
  return stacheCache[key];
}

// ---------------------------------------------------------------------------
// Hats (head-local: origin at head center, head radius ~0.262, +z = face)
const HATS = {
  none: null,
  hardhat: (s, c = '#f5b90f') => {
    s.ellipsoid([0, 0.07, -0.005], [0.282, 0.262, 0.3], { color: c });
    s.ellipsoid([0, 0.07, 0.045], [0.325, 0.035, 0.385], { k: 0.03, color: c });
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.38;
      s.sphere([0, 0.07 + Math.cos(a) * 0.268, Math.sin(a) * 0.28], 0.034, { k: 0.05, color: c });
    }
    s.box([0, -0.2, 0], [0.6, 0.25, 0.6], 0, { sub: true, k: 0.01 });
    s.sphere([0, 0.17, 0.27], 0.045, { paint: true, color: '#ffffff' });
  },
  hardhat_white: (s) => HATS.hardhat(s, '#f4f4f0'),
  hardhat_gold: (s) => HATS.hardhat(s, '#ffd04a'),
  cone: (s) => {
    s.box([0, 0.06, 0], [0.29, 0.02, 0.29], 0.025, { color: '#ff6a1a' });
    s.cone([0, 0.07, 0], [0, 0.6, 0], 0.215, 0.03, { k: 0.02, color: '#ff6a1a' });
    s.box([0, 0.23, 0], [0.4, 0.035, 0.4], 0, { paint: true, color: '#ffffff' });
    s.box([0, 0.38, 0], [0.4, 0.03, 0.4], 0, { paint: true, color: '#ffffff' });
  },
  beanie: (s) => {
    s.ellipsoid([0, 0.07, 0], [0.285, 0.25, 0.29], { color: '#e64b3c' });
    s.box([0, -0.2, 0], [0.6, 0.25, 0.6], 0, { sub: true, k: 0.01 });
    s.torus([0, 0.08, 0], 0.27, 0.045, { k: 0.02, color: '#c53a2c' });
    s.sphere([0, 0.33, 0], 0.075, { k: 0.02, color: '#ffffff' });
  },
  cap: (s) => {
    s.ellipsoid([0, 0.06, 0], [0.282, 0.24, 0.285], { color: '#2f6fd6' });
    s.box([0, -0.2, 0], [0.6, 0.25, 0.6], 0, { sub: true, k: 0.01 });
    s.ellipsoid([0, 0.075, 0.27], [0.2, 0.02, 0.17], { k: 0.03, color: '#2f6fd6' });
    s.sphere([0, 0.3, 0], 0.025, { k: 0.01, color: '#ffffff' });
    s.sphere([0, 0.16, 0.25], 0.06, { paint: true, color: '#ffffff' });
  },
  cowboy: (s) => {
    s.ellipsoid([0, 0.2, 0], [0.235, 0.2, 0.26], { color: '#8a5a32' });
    s.capsule([0, 0.42, -0.12], [0, 0.42, 0.12], 0.05, { sub: true, k: 0.06 });
    s.ellipsoid([0, 0.07, 0], [0.5, 0.025, 0.46], { k: 0.04, color: '#8a5a32' });
    for (const sx of [1, -1]) s.ellipsoid([sx * 0.42, 0.12, 0], [0.09, 0.06, 0.34], { k: 0.08, color: '#8a5a32' });
    s.box([0, 0.12, 0], [0.4, 0.03, 0.4], 0, { paint: true, color: '#3a2416' });
    s.box([0, -0.2, 0], [0.7, 0.25, 0.7], 0, { sub: true, k: 0.01 });
  },
  tophat: (s) => {
    s.cylinder([0, 0.3, 0], 0.2, 0.22, 0.012, { color: '#22252b' });
    s.cylinder([0, 0.085, 0], 0.33, 0.016, 0.012, { k: 0.03, color: '#22252b' });
    s.box([0, 0.15, 0], [0.4, 0.035, 0.4], 0, { paint: true, color: '#c8323a' });
  },
  beret: (s) => {
    s.ellipsoid([0.04, 0.17, 0], [0.3, 0.09, 0.3], { color: '#2a2d36', rot: [0, 0, 0.22] });
    s.capsule([0.02, 0.27, 0], [0.025, 0.31, 0], 0.012, { k: 0.01, color: '#2a2d36' });
  },
  chef: (s) => {
    s.cylinder([0, 0.17, 0], 0.24, 0.1, 0.02, { color: '#ffffff' });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      s.sphere([Math.cos(a) * 0.15, 0.35, Math.sin(a) * 0.15], 0.14, { k: 0.06, color: '#ffffff' });
    }
    s.sphere([0, 0.42, 0], 0.15, { k: 0.06, color: '#ffffff' });
  },
  viking: (s) => {
    s.ellipsoid([0, 0.08, 0], [0.285, 0.27, 0.29], { color: '#9aa3ad' });
    s.box([0, -0.2, 0], [0.6, 0.25, 0.6], 0, { sub: true, k: 0.01 });
    s.torus([0, 0.075, 0], 0.282, 0.03, { k: 0.01, color: '#8a5a32' });
    s.capsule([0, 0.07, 0.28], [0, 0.34, 0.15], 0.018, { k: 0.01, color: '#8a5a32' });
    for (const sx of [1, -1]) {
      s.cone([sx * 0.25, 0.18, 0], [sx * 0.38, 0.3, 0], 0.06, 0.045, { k: 0.02, color: '#f3ead2' });
      s.cone([sx * 0.38, 0.3, 0], [sx * 0.4, 0.47, 0], 0.045, 0.012, { k: 0.02, color: '#f3ead2' });
    }
  },
  party: (s) => {
    s.cone([0, 0.18, 0], [0, 0.62, 0], 0.15, 0.015, { color: '#7b5cff' });
    for (let i = 0; i < 4; i++) s.box([0, 0.22 + i * 0.1, 0], [0.4, 0.02, 0.4], 0, { paint: true, color: '#ffde3b' });
    s.sphere([0, 0.64, 0], 0.045, { k: 0.01, color: '#ff4fa3' });
  },
  crown: (s) => {
    s.cylinder([0, 0.2, 0], 0.22, 0.07, 0.01, { color: '#ffcc33' });
    s.cylinder([0, 0.2, 0], 0.2, 0.2, 0.0, { sub: true });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      s.cone([Math.cos(a) * 0.21, 0.24, Math.sin(a) * 0.21], [Math.cos(a) * 0.21, 0.38, Math.sin(a) * 0.21], 0.05, 0.01, { k: 0.02, color: '#ffcc33' });
      s.sphere([Math.cos(a) * 0.215, 0.38, Math.sin(a) * 0.215], 0.02, { k: 0.0, color: '#ffcc33' });
      s.sphere([Math.cos(a + 0.6) * 0.225, 0.2, Math.sin(a + 0.6) * 0.225], 0.028, { k: 0.005, color: i % 2 ? '#e3304a' : '#2f9e5b' });
    }
  },
  fez: (s) => {
    s.cone([0, 0.12, 0], [0, 0.36, 0], 0.2, 0.16, { color: '#c8323a' });
    s.capsule([0, 0.38, 0], [0.13, 0.3, 0.05], 0.01, { k: 0.01, color: '#1d1d1d' });
    s.sphere([0.14, 0.26, 0.05], 0.03, { k: 0.01, color: '#1d1d1d' });
  },
  bucket: (s) => {
    s.cone([0, 0.1, 0], [0, 0.3, 0], 0.28, 0.21, { color: '#6fae4a' });
    s.cone([0, 0.06, 0], [0, 0.11, 0], 0.4, 0.29, { k: 0.03, color: '#6fae4a' });
    s.box([0, -0.2, 0], [0.6, 0.25, 0.6], 0, { sub: true, k: 0.01 });
  },
  sombrero: (s) => {
    s.cone([0, 0.12, 0], [0, 0.44, 0], 0.2, 0.08, { color: '#f2c870' });
    s.sphere([0, 0.44, 0], 0.08, { k: 0.04, color: '#f2c870' });
    s.cylinder([0, 0.08, 0], 0.62, 0.012, 0.012, { k: 0.04, color: '#f2c870' });
    s.torus([0, 0.11, 0], 0.62, 0.035, { k: 0.04, color: '#e3404a' });
    s.box([0, 0.16, 0], [0.5, 0.03, 0.5], 0, { paint: true, color: '#2f9e5b' });
  },
  propeller: (s) => {
    s.ellipsoid([0, 0.07, 0], [0.285, 0.24, 0.29], { color: '#ffde3b' });
    s.box([0, -0.2, 0], [0.6, 0.25, 0.6], 0, { sub: true, k: 0.01 });
    s.box([0.15, 0.1, 0], [0.15, 0.4, 0.4], 0, { paint: true, color: '#e3404a' });
    s.box([-0.15, 0.1, 0], [0.15, 0.4, 0.4], 0, { paint: true, color: '#2f6fd6' });
    s.ellipsoid([0, 0.075, 0.27], [0.2, 0.02, 0.16], { k: 0.03, color: '#2f9e5b' });
    s.cylinder([0, 0.34, 0], 0.012, 0.05, 0, { k: 0.01, color: '#888' });
  },
  pot: (s) => {
    s.cylinder([0, 0.2, 0], 0.29, 0.15, 0.02, { color: '#b0b8c0' });
    s.cylinder([0, 0.04, 0], 0.27, 0.15, 0.0, { sub: true });
    s.capsule([0.3, 0.26, 0], [0.48, 0.26, 0], 0.025, { k: 0.02, color: '#3a3a3a' });
  },
  headphones: (s) => {
    s.torus([0, 0.0, 0], 0.29, 0.025, { color: '#2a2a2a', rot: [0, 0, Math.PI / 2] });
    s.box([0, -0.4, 0], [0.6, 0.4, 0.6], 0, { sub: true });
    for (const sx of [1, -1]) s.cylinder([sx * 0.285, -0.02, 0], 0.085, 0.045, 0.03, { k: 0.02, color: '#ffde3b', rot: [0, 0, Math.PI / 2] });
  },
  pirate: (s) => {
    s.ellipsoid([0, 0.18, 0], [0.36, 0.17, 0.2], { color: '#22252b' });
    s.ellipsoid([0, 0.08, 0], [0.3, 0.1, 0.3], { k: 0.04, color: '#22252b' });
    s.box([0, 0.0, 0], [0.6, 0.1, 0.6], 0, { sub: true, k: 0.01 });
    s.sphere([0, 0.24, 0.17], 0.045, { paint: true, color: '#ffffff' });
    s.box([0, 0.33, 0], [0.5, 0.012, 0.3], 0, { paint: true, color: '#ffcc33' });
  },
};
export const HAT_LIST = Object.keys(HATS).filter((k) => k !== 'none');
const hatCache = {};
export function getHatGeo(name) {
  if (!HATS[name]) return null;
  if (!hatCache[name]) {
    const s = new Sculpt();
    HATS[name](s);
    hatCache[name] = polygonize(s, { cell: 0.0075 });
  }
  return hatCache[name];
}
let propMat = null;
export function vcMat() {
  if (!propMat) {
    propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
    addRim(propMat, 0.25);
  }
  return propMat;
}

// ---------------------------------------------------------------------------
// Worker factory
export function createWorker(look = {}) {
  look = { body: 'regular', skin: SKIN_TONES[1], hair: HAIR_COLORS[0], outfit: 'hivis_orange', hat: 'hardhat', eyes: 'round', stache: 'none', ...look };
  const body = getBody(look.body);
  const geo = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) geo.setAttribute(k, body.geo.getAttribute(k));
  geo.setIndex(body.geo.index);
  geo.userData.regions = body.geo.userData.regions;
  geo.setAttribute('color', regionColors(body.geo, lookPalette(look)));
  geo.boundingSphere = body.geo.boundingSphere;
  geo.boundingBox = body.geo.boundingBox;

  const { P, parent } = bonePositions(body.L);
  const bones = {};
  const boneArr = [];
  for (const n of BONES) {
    const b = new THREE.Bone();
    b.name = n;
    bones[n] = b;
    boneArr.push(b);
  }
  for (const n of BONES) {
    const p = P[n];
    if (parent[n]) {
      const pp = P[parent[n]];
      bones[n].position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
      bones[parent[n]].add(bones[n]);
    } else bones[n].position.set(p[0], p[1], p[2]);
  }
  const mesh = new THREE.SkinnedMesh(geo, characterMaterial());
  mesh.add(bones.root);
  mesh.bind(new THREE.Skeleton(boneArr));
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  const group = new THREE.Group();
  group.add(mesh);

  // Face attached to head bone
  const headOrigin = P.head;
  const face = buildEyes(body.anchors, look.eyes, headOrigin, look.hair);
  bones.head.add(face.group);
  for (const e of face.eyes) e.lid.material = fmat(look.skin, { r: 0.6 });
  const mouth = buildMouths(body.anchors, headOrigin);
  bones.head.add(mouth.group);
  const sg = buildStache(look.stache, look.body, body.anchors);
  if (sg) {
    const sm = new THREE.Mesh(sg, fmat(look.hair, { r: 0.85 }));
    sm.position.set(-headOrigin[0], -headOrigin[1], -headOrigin[2]);
    sm.castShadow = true;
    bones.head.add(sm);
    if (look.stache === 'beard' || look.stache === 'goatee') mouth.group.visible = look.stache === 'goatee';
  }
  // Hat
  let hat = null, prop = null;
  const hg = getHatGeo(look.hat);
  if (hg) {
    hat = new THREE.Mesh(hg, vcMat());
    hat.castShadow = true;
    const hc = body.L.headC;
    hat.position.set(hc[0] - headOrigin[0], hc[1] - headOrigin[1] + 0.035, hc[2] - headOrigin[2]);
    const sc = body.L.headR / 0.262;
    hat.scale.setScalar(sc);
    bones.head.add(hat);
    if (look.hat === 'propeller') {
      const pr = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.008, 0.06), fmat('#e3404a', { r: 0.4 }));
      pr.add(blade);
      const b2 = blade.clone(); b2.rotation.y = Math.PI / 2; b2.material = fmat('#2f6fd6', { r: 0.4 }); pr.add(b2);
      pr.position.set(0, 0.39, 0);
      hat.add(pr);
      prop = pr;
    }
  }

  const w = { group, mesh, bones, face, mouth, hat, prop, look, L: body.L, anim: new Animator(bones, face, mouth, prop) };
  return w;
}

// ---------------------------------------------------------------------------
// Procedural animator
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
export class Animator {
  constructor(bones, face, mouth, prop) {
    this.b = bones;
    this.face = face;
    this.mouth = mouth;
    this.prop = prop;
    this.phase = Math.random() * 10;
    this.t = Math.random() * 10;
    this.state = 'idle';
    this.speed = 0;
    this.blinkT = 2 + Math.random() * 3;
    this.expr = 'smile';
    this.exprT = 0;
    this.look = new THREE.Vector2();
    this.rootY = 0;
    this.squash = 1;
  }
  setExpression(e, dur = 0) {
    this.expr = e;
    this.exprT = dur;
  }
  update(dt) {
    this.t += dt;
    const b = this.b;
    const T = {}; // target eulers
    const set = (n, x = 0, y = 0, z = 0) => (T[n] = [x, y, z]);
    let rootY = 0;
    const st = this.state;
    const t = this.t;
    if (st === 'walk' || st === 'run') {
      const run = st === 'run';
      const sp = Math.max(0.6, this.speed);
      this.phase += dt * (run ? 11.5 : 8.5) * Math.min(1.4, sp / (run ? 6 : 3.5));
      const p = this.phase;
      const A = run ? 0.95 : 0.65;
      set('thighL', -Math.sin(p) * A, 0, 0.03);
      set('thighR', Math.sin(p) * A, 0, -0.03);
      set('shinL', Math.max(0, -Math.sin(p + 0.9)) * (run ? 1.5 : 1.0), 0, 0);
      set('shinR', Math.max(0, Math.sin(p + 0.9)) * (run ? 1.5 : 1.0), 0, 0);
      set('footL', Math.sin(p) * 0.25, 0, 0);
      set('footR', -Math.sin(p) * 0.25, 0, 0);
      set('uArmL', Math.sin(p) * A * 0.9, 0, -0.08);
      set('uArmR', -Math.sin(p) * A * 0.9, 0, 0.08);
      set('fArmL', -0.45 - (run ? 0.6 : 0), 0, 0);
      set('fArmR', -0.45 - (run ? 0.6 : 0), 0, 0);
      set('spine', run ? 0.18 : 0.06, Math.sin(p) * 0.12, 0);
      set('hips', 0, -Math.sin(p) * 0.1, 0);
      set('head', run ? -0.12 : -0.03, -Math.sin(p) * 0.06, 0);
      rootY = Math.abs(Math.cos(p)) * (run ? 0.07 : 0.045);
    } else if (st === 'fall' || st === 'panic') {
      const f = st === 'panic' ? 14 : 18;
      if (st === 'panic') {
        this.phase += dt * 13;
        const p = this.phase;
        set('thighL', -Math.sin(p) * 1.0, 0, 0.05);
        set('thighR', Math.sin(p) * 1.0, 0, -0.05);
        set('shinL', Math.max(0, -Math.sin(p + 0.9)) * 1.4);
        set('shinR', Math.max(0, Math.sin(p + 0.9)) * 1.4);
        rootY = Math.abs(Math.cos(p)) * 0.08;
      } else {
        set('thighL', -0.6 + Math.sin(t * f) * 0.5, 0, 0.3);
        set('thighR', -0.6 - Math.sin(t * f) * 0.5, 0, -0.3);
        set('shinL', 0.8);
        set('shinR', 0.8);
      }
      set('uArmL', Math.sin(t * f) * 0.5, 0, 2.15 + Math.sin(t * f * 1.3) * 0.3);
      set('uArmR', -Math.sin(t * f) * 0.5, 0, -2.15 - Math.sin(t * f * 1.3) * 0.3);
      set('fArmL', -0.4);
      set('fArmR', -0.4);
      set('head', -0.25, Math.sin(t * 9) * 0.25, 0);
    } else if (st === 'cheer') {
      const j = Math.max(0, Math.sin(t * 7));
      rootY = j * 0.18;
      set('uArmL', -0.25, 0, 2.25 + Math.sin(t * 14) * 0.2);
      set('uArmR', -0.25, 0, -2.25 - Math.sin(t * 14 + 1) * 0.2);
      set('fArmL', -0.3, 0, 0);
      set('fArmR', -0.3, 0, 0);
      set('thighL', -0.3 * j, 0, 0.1);
      set('thighR', -0.3 * j, 0, -0.1);
      set('shinL', 0.6 * j);
      set('shinR', 0.6 * j);
      set('head', -0.2, Math.sin(t * 5) * 0.2, 0);
      set('spine', -0.1, 0, Math.sin(t * 7) * 0.08);
    } else if (st === 'wave') {
      set('uArmR', -0.35, 0, -2.15);
      set('fArmR', 0, 0, -0.35 + Math.sin(t * 12) * 0.45);
      set('uArmL', 0, 0, 0.12);
      set('head', 0, 0, Math.sin(t * 3) * 0.08);
      set('spine', 0, 0, -0.04);
    } else if (st === 'dance') {
      const p = t * 8;
      rootY = Math.abs(Math.sin(p)) * 0.06;
      set('hips', 0, Math.sin(p * 0.5) * 0.4, Math.sin(p) * 0.12);
      set('spine', 0, -Math.sin(p * 0.5) * 0.3, -Math.sin(p) * 0.15);
      set('uArmL', -1.2 + Math.sin(p) * 0.8, 0, 0.9);
      set('uArmR', -1.2 - Math.sin(p) * 0.8, 0, -0.9);
      set('fArmL', -1.2);
      set('fArmR', -1.2);
      set('thighL', -Math.max(0, Math.sin(p)) * 0.6, 0, 0.1);
      set('thighR', -Math.max(0, -Math.sin(p)) * 0.6, 0, -0.1);
      set('shinL', Math.max(0, Math.sin(p)) * 1.0);
      set('shinR', Math.max(0, -Math.sin(p)) * 1.0);
      set('head', 0, Math.sin(p * 0.5) * 0.3, Math.sin(p) * 0.2);
    } else if (st === 'sit') {
      rootY = -0.2;
      set('thighL', -1.5, 0, 0.15);
      set('thighR', -1.5, 0, -0.15);
      set('shinL', 1.5);
      set('shinR', 1.5);
      set('uArmL', -0.6, 0, 0.2);
      set('uArmR', -1.1, 0, -0.15);
      set('fArmL', -0.4);
      set('fArmR', -1.4 + Math.sin(t * 1.5) * 0.25);
      set('head', 0.05 + Math.sin(t * 0.7) * 0.05, Math.sin(t * 0.4) * 0.3, 0);
    } else if (st === 'balloon') {
      set('uArmR', -0.15, 0, -2.45);
      set('fArmR', 0, 0, 0.35);
      set('uArmL', Math.sin(t * 2) * 0.2, 0, 0.6 + Math.sin(t * 3) * 0.2);
      set('thighL', Math.sin(t * 2.2) * 0.35, 0, 0.12);
      set('thighR', -Math.sin(t * 2.2) * 0.35, 0, -0.12);
      set('shinL', 0.4 + Math.sin(t * 2.2 + 1) * 0.3);
      set('shinR', 0.4 - Math.sin(t * 2.2 + 1) * 0.3);
      set('head', -0.15, Math.sin(t * 0.8) * 0.4, 0);
      set('spine', 0, 0, Math.sin(t * 1.3) * 0.08);
    } else if (st === 'dead') {
      set('uArmL', 0, 0, 1.5);
      set('uArmR', 0, 0, -1.5);
      set('thighL', 0, 0, 0.35);
      set('thighR', 0, 0, -0.35);
      set('head', 0, 0.3, 0);
    } else if (st === 'carry') {
      set('uArmL', -1.35, 0, 0.25);
      set('uArmR', -1.35, 0, -0.25);
      set('fArmL', -0.3, 0, 0);
      set('fArmR', -0.3, 0, 0);
      if (this.speed > 0.3) {
        this.phase += dt * 8.5;
        const p = this.phase;
        set('thighL', -Math.sin(p) * 0.6);
        set('thighR', Math.sin(p) * 0.6);
        set('shinL', Math.max(0, -Math.sin(p + 0.9)));
        set('shinR', Math.max(0, Math.sin(p + 0.9)));
        rootY = Math.abs(Math.cos(p)) * 0.04;
      }
    } else if (st === 'cpr') {
      const p = Math.max(0, Math.sin(t * 12));
      rootY = -0.42;
      set('thighL', -1.6, 0, 0.3);
      set('thighR', -1.6, 0, -0.3);
      set('shinL', 2.4);
      set('shinR', 2.4);
      set('spine', 0.6 + p * 0.2, 0, 0);
      set('uArmL', -1.1 - p * 0.2, 0, -0.3);
      set('uArmR', -1.1 - p * 0.2, 0, 0.3);
      set('head', 0.3, 0, 0);
    } else if (st === 'point') {
      set('uArmR', -1.5, 0, -0.1);
      set('fArmR', -0.1);
      set('uArmL', 0, 0, 0.5);
      set('fArmL', -1.6, 0, 0);
      set('head', 0, Math.sin(t * 2) * 0.1, 0);
    } else {
      // idle: breathing, weight shift, look around
      const br = Math.sin(t * 2.2);
      set('spine', 0.02 + br * 0.015, Math.sin(t * 0.35) * 0.08, Math.sin(t * 0.6) * 0.03);
      set('uArmL', br * 0.03, 0, -0.12 + br * 0.02);
      set('uArmR', br * 0.03, 0, 0.12 - br * 0.02);
      set('fArmL', -0.2, 0, 0);
      set('fArmR', -0.2, 0, 0);
      set('head', Math.sin(t * 0.5) * 0.06 + this.look.y, Math.sin(t * 0.31) * 0.4 + this.look.x, Math.sin(t * 0.7) * 0.05);
      set('hips', 0, 0, Math.sin(t * 0.6) * 0.03);
      set('thighL', 0, 0, 0.03);
      set('thighR', 0, 0, -0.03);
      rootY = br * 0.004;
    }
    // apply with smoothing
    const k = 1 - Math.exp(-dt * 14);
    for (const n of BONES) {
      if (n === 'root') continue;
      const v = T[n] || [0, 0, 0];
      _e.set(v[0], v[1], v[2]);
      _q.setFromEuler(_e);
      b[n].quaternion.slerp(_q, k);
    }
    this.rootY += (rootY - this.rootY) * Math.min(1, dt * 18);
    this.squash += (1 - this.squash) * Math.min(1, dt * 10);
    b.root.position.y = this.rootY;
    b.root.scale.set(1 / Math.sqrt(this.squash), this.squash, 1 / Math.sqrt(this.squash));

    // face: blink, expressions
    this.blinkT -= dt;
    let blink = false;
    if (this.blinkT < 0) {
      blink = true;
      if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 4;
    }
    if (this.exprT > 0) {
      this.exprT -= dt;
      if (this.exprT <= 0) this.expr = 'smile';
    }
    const ex = this.expr;
    const dead = st === 'dead' || ex === 'ko';
    for (const e of this.face.eyes) {
      e.xg.visible = dead;
      e.white.visible = !dead;
      e.pupilG.visible = !dead;
      const sleepy = ex === 'sleepy';
      e.lid.visible = !dead && (blink || sleepy || ex === 'happy');
      if (e.lid.visible) {
        e.lid.position.y = blink ? 0 : sleepy ? 0.03 : 0.045;
        e.lid.position.z = 0.002;
      }
      const surprised = ex === 'scared' || ex === 'wow';
      e.white.scale.set(0.056 * (surprised ? 1.15 : 1), 0.066 * (surprised ? 1.2 : 1), 0.03);
      e.pupilG.scale.setScalar(surprised ? 0.75 : 1);
      e.pupilG.position.x = this.look.x * -0.03 * e.sx * e.sx;
      e.brow.position.y = surprised ? 0.105 : ex === 'angry' ? 0.07 : 0.085;
      e.brow.rotation.z = Math.PI / 2 + e.sx * (ex === 'angry' ? -0.35 : ex === 'sad' ? 0.4 : 0.12);
    }
    const m = this.mouth;
    m.smile.visible = !dead && (ex === 'smile' || ex === 'happy' || ex === 'sleepy' || ex === 'angry' || ex === 'sad');
    m.smile.scale.y = ex === 'sad' || ex === 'angry' ? -1 : 1;
    m.open.visible = !dead && (ex === 'grin' || ex === 'cheer' || ex === 'laugh');
    if (m.open.visible && ex === 'laugh') m.open.scale.y = 0.7 + Math.abs(Math.sin(t * 18)) * 0.5;
    else m.open.scale.y = 1;
    m.o.visible = dead || ex === 'scared' || ex === 'wow';
    if (this.prop) this.prop.rotation.y += dt * (st === 'balloon' || st === 'fall' ? 40 : 12);
  }
}

// ---------------------------------------------------------------------------
// First-person arm (sleeve + gloved fist). Built in "grip space": fist at origin,
// a vertical handle passes through it, forearm runs back toward +Z / down.
let fpArmCache = null;
export function getFPArmGeo() {
  if (fpArmCache) return fpArmCache;
  const s = new Sculpt();
  // forearm sleeve
  s.cone([0.01, -0.04, 0.06], [0.06, -0.16, 0.5], 0.05, 0.068, { region: 'shirt' });
  s.cone([0.06, -0.16, 0.5], [0.09, -0.24, 0.85], 0.068, 0.08, { k: 0.03, region: 'shirt' });
  // cuff
  s.cylinder([0.012, -0.045, 0.075], 0.058, 0.022, 0.012, { k: 0.015, region: 'cuff', rot: [1.35, 0, 0.05] });
  // fist: palm block wrapped around the handle
  s.box([0.0, 0.0, 0.0], [0.05, 0.055, 0.052], 0.035, { k: 0.02, region: 'gloves' });
  // finger roll in front of handle
  for (let i = 0; i < 4; i++) {
    const y = 0.035 - i * 0.026;
    s.capsule([0.045, y, -0.03], [-0.035, y, -0.045], 0.019, { k: 0.012, region: 'gloves' });
  }
  // thumb wrapping over
  s.capsule([0.04, 0.05, 0.02], [-0.02, 0.06, -0.02], 0.02, { k: 0.015, region: 'gloves' });
  // handle hole subtracted so the tool grip reads through
  s.cylinder([0, 0, -0.005], 0.022, 0.2, 0, { sub: true, k: 0.004 });
  fpArmCache = polygonize(s, { cell: 0.0045 });
  return fpArmCache;
}
// Open reaching hand (left) for grabbing
let fpOpenCache = null;
export function getFPOpenHandGeo() {
  if (fpOpenCache) return fpOpenCache;
  const s = new Sculpt();
  s.cone([0, 0, 0.06], [0.04, -0.12, 0.5], 0.05, 0.068, { region: 'shirt' });
  s.cone([0.04, -0.12, 0.5], [0.07, -0.2, 0.85], 0.068, 0.08, { k: 0.03, region: 'shirt' });
  s.cylinder([0.0, -0.005, 0.07], 0.058, 0.022, 0.012, { k: 0.015, region: 'cuff', rot: [1.4, 0, 0] });
  s.box([0, 0, -0.02], [0.055, 0.022, 0.06], 0.02, { k: 0.02, region: 'gloves' });
  for (let i = 0; i < 4; i++) {
    const x = -0.036 + i * 0.024;
    s.capsule([x, 0.0, -0.07], [x, -0.02 - Math.abs(i - 1.5) * 0.004, -0.13 + Math.abs(i - 1.5) * 0.008], 0.014, { k: 0.01, region: 'gloves' });
  }
  s.capsule([0.05, 0.0, -0.02], [0.085, -0.01, -0.07], 0.016, { k: 0.012, region: 'gloves' });
  fpOpenCache = polygonize(s, { cell: 0.0045 });
  return fpOpenCache;
}

export function recolor(geo, look) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.getAttribute('position'));
  g.setAttribute('normal', geo.getAttribute('normal'));
  g.setIndex(geo.index);
  g.userData.regions = geo.userData.regions;
  g.setAttribute('color', regionColors(geo, lookPalette(look)));
  g.boundingSphere = geo.boundingSphere;
  return g;
}

export { srgbToLinear };

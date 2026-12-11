// Inline SVG icons + 3D-rendered tool icons / crew portraits.
import * as THREE from 'three';
import { TOOL_GEO, M } from '../models/props.js';
import { createWorker } from '../models/characters.js';

export const SVG = {
  hex: '<svg viewBox="0 0 40 44"><path d="M20 2 37 11.5v21L20 42 3 32.5v-21z" fill="#ffd23f" stroke="#1d2b3a" stroke-width="3" stroke-linejoin="round"/><path d="M20 12v12M20 29v3" stroke="#1d2b3a" stroke-width="4" stroke-linecap="round"/></svg>',
  hexDone: '<svg viewBox="0 0 40 44"><path d="M20 2 37 11.5v21L20 42 3 32.5v-21z" fill="#3ec46d" stroke="#1d2b3a" stroke-width="3" stroke-linejoin="round"/><path d="m12 22 6 6 11-12" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  worker: '<svg viewBox="0 0 64 96"><defs><clipPath id="hpclip"><rect id="hpRect" x="0" y="0" width="64" height="96"/></clipPath></defs><g fill="#13241a" opacity=".55"><path d="M32 4c-11 0-18 7-18 15v2h36v-2c0-8-7-15-18-15z"/><circle cx="32" cy="27" r="13"/><path d="M14 44c0-4 4-6 8-6h20c4 0 8 2 8 6v22c0 2-2 4-4 4h-2v20c0 3-2 5-5 5h-2c-3 0-5-2-5-5V72h-4v18c0 3-2 5-5 5h-2c-3 0-5-2-5-5V70h-2c-2 0-4-2-4-4z"/><path d="M8 46c0-3 3-5 6-4l1 24c-3 1-7-1-7-4zM56 46c0-3-3-5-6-4l-1 24c3 1 7-1 7-4z"/></g><g clip-path="url(#hpclip)" fill="#4cd964" stroke="#0d3b1d" stroke-width="2.5"><path d="M32 4c-11 0-18 7-18 15v2h36v-2c0-8-7-15-18-15z"/><circle cx="32" cy="27" r="13"/><path d="M14 44c0-4 4-6 8-6h20c4 0 8 2 8 6v22c0 2-2 4-4 4h-2v20c0 3-2 5-5 5h-2c-3 0-5-2-5-5V72h-4v18c0 3-2 5-5 5h-2c-3 0-5-2-5-5V70h-2c-2 0-4-2-4-4z"/><path d="M8 46c0-3 3-5 6-4l1 24c-3 1-7-1-7-4zM56 46c0-3-3-5-6-4l-1 24c3 1 7-1 7-4z"/></g><path d="M32 61s-9-5.5-9-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 5.5-9 11-9 11z" fill="#ff4a5c" stroke="#fff" stroke-width="2"/></svg>',
  hat: '<svg viewBox="0 0 40 30"><path d="M5 22c0-9 6-16 15-16s15 7 15 16z" fill="#ffd23f" stroke="#1d2b3a" stroke-width="2.5"/><path d="M2 22h36v4H2z" fill="#ffd23f" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/><path d="M20 6v10" stroke="#1d2b3a" stroke-width="2.5"/></svg>',
  hatEmpty: '<svg viewBox="0 0 40 30"><path d="M5 22c0-9 6-16 15-16s15 7 15 16z" fill="#1d2b3a" opacity=".45"/><path d="M2 22h36v4H2z" fill="#1d2b3a" opacity=".45"/></svg>',
  lmb: '<svg viewBox="0 0 24 34"><rect x="2" y="2" width="20" height="30" rx="10" fill="#fff" stroke="#1d2b3a" stroke-width="2.5"/><path d="M12 2v12H2.2A10 10 0 0 1 12 2z" fill="#ffd23f" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/></svg>',
  rmb: '<svg viewBox="0 0 24 34"><rect x="2" y="2" width="20" height="30" rx="10" fill="#fff" stroke="#1d2b3a" stroke-width="2.5"/><path d="M12 2v12h9.8A10 10 0 0 0 12 2z" fill="#ffd23f" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 28"><rect x="3" y="12" width="18" height="14" rx="3" fill="#ffd23f" stroke="#1d2b3a" stroke-width="2.5"/><path d="M7 12V8a5 5 0 0 1 10 0v4" fill="none" stroke="#1d2b3a" stroke-width="2.5"/><circle cx="12" cy="19" r="2" fill="#1d2b3a"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M12 1.5 21 6.7v10.6L12 22.5 3 17.3V6.7z" fill="#ffd23f" stroke="#7a4a00" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="#fff3b0" stroke="#7a4a00" stroke-width="2"/></svg>',
  boltEmpty: '<svg viewBox="0 0 24 24"><path d="M12 1.5 21 6.7v10.6L12 22.5 3 17.3V6.7z" fill="rgba(0,0,0,.35)" stroke="rgba(255,255,255,.6)" stroke-width="1.6"/></svg>',
  star: '<svg viewBox="0 0 40 40"><path d="m20 3 5.2 10.6 11.7 1.7-8.5 8.2 2 11.6L20 29.6 9.6 35.1l2-11.6-8.5-8.2 11.7-1.7z" fill="#ffd23f" stroke="#1d2b3a" stroke-width="2.8" stroke-linejoin="round"/></svg>',
  starEmpty: '<svg viewBox="0 0 40 40"><path d="m20 3 5.2 10.6 11.7 1.7-8.5 8.2 2 11.6L20 29.6 9.6 35.1l2-11.6-8.5-8.2 11.7-1.7z" fill="rgba(29,43,58,.35)" stroke="#1d2b3a" stroke-width="2.8" stroke-linejoin="round"/></svg>',
  cash: '<svg viewBox="0 0 28 20"><rect x="1.5" y="1.5" width="25" height="17" rx="3" fill="#4cd964" stroke="#0d3b1d" stroke-width="2.5"/><circle cx="14" cy="10" r="4" fill="#bff5cc" stroke="#0d3b1d" stroke-width="2"/></svg>',
  ad: '<svg viewBox="0 0 28 20"><rect x="1.5" y="1.5" width="25" height="17" rx="4" fill="#fff" stroke="#1d2b3a" stroke-width="2.5"/><path d="M11 6v8l7-4z" fill="#1d2b3a"/></svg>',
  tower: '<svg viewBox="0 0 24 32"><path d="M6 30V8l6-6 6 6v22z" fill="#3f8fe0" stroke="#1d2b3a" stroke-width="2.2" stroke-linejoin="round"/><path d="M9 11h2v2H9zm4 0h2v2h-2zm-4 5h2v2H9zm4 0h2v2h-2zm-4 5h2v2H9zm4 0h2v2h-2z" fill="#ffd23f"/></svg>',
  camera: '<svg viewBox="0 0 28 22"><rect x="1.5" y="5" width="25" height="15.5" rx="3" fill="#fff" stroke="#1d2b3a" stroke-width="2.5"/><circle cx="14" cy="12.5" r="4.5" fill="#3fd0ff" stroke="#1d2b3a" stroke-width="2.2"/><path d="M8 5l2-3h8l2 3" fill="#fff" stroke="#1d2b3a" stroke-width="2.2"/></svg>',
};

let iconRenderer = null;
function getRenderer(size) {
  if (!iconRenderer) {
    const canvas = document.createElement('canvas');
    iconRenderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    iconRenderer.toneMapping = THREE.NeutralToneMapping;
  }
  iconRenderer.setSize(size, size, false);
  iconRenderer.setPixelRatio(1);
  return iconRenderer;
}
function studio() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#e8f7ff', '#c9a27a', 1.8));
  const d = new THREE.DirectionalLight('#fff3df', 2.4);
  d.position.set(2, 3, 4);
  scene.add(d);
  const d2 = new THREE.DirectionalLight('#9fdcff', 0.9);
  d2.position.set(-3, 1, -2);
  scene.add(d2);
  return scene;
}

export function renderToolIcons() {
  const out = {};
  const r = getRenderer(128);
  for (const id of Object.keys(TOOL_GEO)) {
    const scene = studio();
    const m = new THREE.Mesh(TOOL_GEO[id], M.vc());
    const box = new THREE.Box3().setFromObject(m);
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3()).length();
    m.position.sub(c);
    const g = new THREE.Group();
    g.add(m);
    g.rotation.set(0.35, -0.9, 0.15);
    scene.add(g);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
    cam.position.set(0, 0, s * 1.9);
    cam.lookAt(0, 0, 0);
    r.render(scene, cam);
    out[id] = r.domElement.toDataURL('image/png');
  }
  return out;
}

const portraitCache = {};
export function renderPortrait(key, look, mode = 'head') {
  if (portraitCache[key]) return portraitCache[key];
  const r = getRenderer(mode === 'head' ? 160 : 256);
  const scene = studio();
  const w = createWorker(look);
  w.anim.state = 'idle';
  w.anim.setExpression('smile');
  w.anim.update(0.016);
  w.group.rotation.y = -0.35;
  scene.add(w.group);
  const cam = new THREE.PerspectiveCamera(mode === 'head' ? 26 : 30, 1, 0.01, 50);
  if (mode === 'head') { cam.position.set(0, 1.05, 2.3); cam.lookAt(0, 0.92, 0); }
  else { cam.position.set(0, 0.8, 3.4); cam.lookAt(0, 0.62, 0); }
  w.group.updateMatrixWorld(true);
  r.render(scene, cam);
  const url = r.domElement.toDataURL('image/png');
  portraitCache[key] = url;
  return url;
}

// Procedural canvas textures: stylized, clean, hand-painted indie look.
import * as THREE from 'three';

const cache = new Map();
let maxAniso = 4;
export function setAniso(a) { maxAniso = a; }

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function make(key, size, draw, opts = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = size; c.height = opts.h || size;
  const g = c.getContext('2d');
  draw(g, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  cache.set(key, t);
  return t;
}

function shade(hex, f) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * f)));
  return '#' + c.getHexString();
}

// ----- Bricks: 2m x 2m per tile ------------------------------------------------
export function brickTex(base = '#d2643f', mortar = '#f1dcc0', key = 'brick') {
  return make(key + base + mortar, 512, (g, w, h) => {
    const r = rng(7);
    g.fillStyle = mortar;
    g.fillRect(0, 0, w, h);
    const rows = 26, bh = h / rows, bw = w / 8;
    for (let y = 0; y < rows; y++) {
      const off = y % 2 ? bw / 2 : 0;
      for (let x = -1; x < 9; x++) {
        const v = 0.9 + r() * 0.18;
        g.fillStyle = shade(base, v);
        const bx = x * bw + off + 2, by = y * bh + 2;
        const rw = bw - 4, rh = bh - 4;
        roundRect(g, bx, by, rw, rh, 2);
        g.fill();
        // top highlight
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(bx + 1, by + 1, rw - 2, 2);
        g.fillStyle = 'rgba(0,0,0,0.10)';
        g.fillRect(bx + 1, by + rh - 2, rw - 2, 2);
      }
    }
  });
}

// Painted brick (blue building style)
export function paintedBrickTex(base = '#3f7fd0', key = 'pbrick') {
  return make(key + base, 512, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = shade(base, 0.82);
    g.fillRect(0, 0, w, h);
    const rows = 26, bh = h / rows, bw = w / 8;
    for (let y = 0; y < rows; y++) {
      const off = y % 2 ? bw / 2 : 0;
      for (let x = -1; x < 9; x++) {
        g.fillStyle = shade(base, 0.97 + r() * 0.07);
        roundRect(g, x * bw + off + 1.5, y * bh + 1.5, bw - 3, bh - 3, 2);
        g.fill();
      }
    }
  });
}

// ----- Rooftop pavers (light tiles) 2m tile
export function roofTileTex(base = '#d9cdb8', key = 'roof') {
  return make(key + base, 256, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = shade(base, 0.82);
    g.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        g.fillStyle = shade(base, 0.95 + r() * 0.1);
        roundRect(g, x * s + 2, y * s + 2, s - 4, s - 4, 3);
        g.fill();
        g.fillStyle = 'rgba(0,0,0,0.04)';
        for (let i = 0; i < 6; i++) g.fillRect(x * s + r() * s, y * s + r() * s, 2, 2);
      }
  });
}

// ----- Wood planks: 1m x 1m, grain along U
export function woodTex(base = '#e09a4f', key = 'wood') {
  return make(key + base, 256, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const y = r() * h;
      g.strokeStyle = r() > 0.5 ? 'rgba(120,60,20,0.18)' : 'rgba(255,220,160,0.18)';
      g.lineWidth = 1 + r() * 2.5;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 3);
      g.stroke();
    }
    // knots
    for (let i = 0; i < 3; i++) {
      const x = r() * w, y = r() * h;
      g.fillStyle = 'rgba(110,55,20,0.35)';
      g.beginPath(); g.ellipse(x, y, 7, 3.5, 0, 0, Math.PI * 2); g.fill();
    }
  });
}

// Crate face: frame + diagonal brace (1 tile per face)
export function crateTex(base = '#d08a45', key = 'crate') {
  return make(key + base, 256, (g, w, h) => {
    const r = rng(9);
    g.fillStyle = shade(base, 0.85);
    g.fillRect(0, 0, w, h);
    // slats
    for (let i = 0; i < 5; i++) {
      g.fillStyle = shade(base, 0.95 + r() * 0.1);
      g.fillRect(10, 10 + i * 47, w - 20, 42);
    }
    g.strokeStyle = 'rgba(90,45,15,0.25)';
    for (let i = 0; i < 40; i++) {
      g.beginPath(); const y = r() * h; g.moveTo(0, y); g.lineTo(w, y + (r() - 0.5) * 6); g.stroke();
    }
    // frame
    g.fillStyle = shade(base, 0.72);
    g.fillRect(0, 0, w, 24); g.fillRect(0, h - 24, w, 24);
    g.fillRect(0, 0, 24, h); g.fillRect(w - 24, 0, 24, h);
    // diagonal
    g.save();
    g.translate(w / 2, h / 2); g.rotate(-Math.PI / 4);
    g.fillRect(-w * 0.72, -14, w * 1.44, 28);
    g.restore();
    // nails
    g.fillStyle = '#5b5b5b';
    for (const [x, y] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) {
      g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
    }
  });
}

// Diamond plate steel
export function diamondPlateTex(key = 'diamond') {
  return make(key, 256, (g, w, h) => {
    g.fillStyle = '#9aa3ad';
    g.fillRect(0, 0, w, h);
    const s = 32;
    for (let y = 0; y < h / s + 1; y++)
      for (let x = 0; x < w / s + 1; x++) {
        const ox = (y % 2) * s / 2;
        g.save();
        g.translate(x * s + ox, y * s);
        g.rotate((y % 2 ? 1 : -1) * Math.PI / 4);
        g.fillStyle = '#c3cad2';
        roundRect(g, -10, -3, 20, 6, 3); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(-9, 2, 18, 2);
        g.restore();
      }
  });
}

// Corrugated metal sheet (1m)
export function corrugatedTex(base = '#b8c2cc', key = 'corr') {
  return make(key + base, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w / 8, 0);
    grd.addColorStop(0, shade(base, 0.75));
    grd.addColorStop(0.5, shade(base, 1.12));
    grd.addColorStop(1, shade(base, 0.75));
    g.fillStyle = grd;
    for (let i = 0; i < 8; i++) { g.save(); g.translate((i * w) / 8, 0); g.fillRect(0, 0, w / 8, h); g.restore(); }
  });
}

// Concrete / stone with subtle speckle
export function concreteTex(base = '#cfc7b8', key = 'concrete') {
  return make(key + base, 256, (g, w, h) => {
    const r = rng(13);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
      g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3);
    }
  });
}

// Asphalt
export function asphaltTex(key = 'asphalt') {
  return make(key, 256, (g, w, h) => {
    const r = rng(17);
    g.fillStyle = '#5a6068';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
      g.fillRect(r() * w, r() * h, 1.5, 1.5);
    }
  });
}

// Sidewalk tiles 2m
export function sidewalkTex(key = 'sidewalk') {
  return make(key, 256, (g, w, h) => {
    const r = rng(19);
    g.fillStyle = '#a9a39a';
    g.fillRect(0, 0, w, h);
    const n = 2, s = w / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        g.fillStyle = shade('#c9c2b6', 0.96 + r() * 0.08);
        g.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
      }
  });
}

// Glass curtain wall: 1 tile = 3m wide x 3m tall (one floor)
export function glassTex(tint = '#5fb6d9', frame = '#31495e', key = 'glass') {
  return make(key + tint + frame, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, shade(tint, 1.25));
    grd.addColorStop(0.45, tint);
    grd.addColorStop(1, shade(tint, 0.75));
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // reflections
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.moveTo(w * 0.1, h); g.lineTo(w * 0.35, 0); g.lineTo(w * 0.5, 0); g.lineTo(w * 0.25, h); g.fill();
    g.fillStyle = frame;
    g.fillRect(0, 0, w, 14); // floor band
    g.fillRect(0, 0, 8, h);
    g.fillRect(w / 2 - 3, 14, 6, h);
  });
}

// Far-building facade (for skyline) 1 tile = 4 floors
export function farFacadeTex(key = 'far') {
  return make(key, 128, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(40,70,100,0.30)';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) g.fillRect(x * 32 + 7, y * 32 + 9, 18, 16);
  });
}

// Hazard stripes (yellow/black) 1m
export function hazardTex(a = '#f5c518', b = '#26282c', key = 'hazard') {
  return make(key + a + b, 128, (g, w, h) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.fillStyle = b;
    for (let i = -2; i < 6; i++) {
      g.beginPath();
      g.moveTo(i * 32, 0); g.lineTo(i * 32 + 16, 0); g.lineTo(i * 32 + 16 + h, h); g.lineTo(i * 32 + h, h);
      g.fill();
    }
  });
}

// Window: frame + glass panes (single texture used on window quads)
export function windowTex(frame = '#f4ead6', glass = '#6fc3e8', key = 'win') {
  return make(key + frame + glass, 128, (g, w, h) => {
    g.fillStyle = frame;
    g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, shade(glass, 1.3));
    grd.addColorStop(1, shade(glass, 0.7));
    g.fillStyle = grd;
    g.fillRect(12, 12, w / 2 - 16, h - 24);
    g.fillRect(w / 2 + 4, 12, w / 2 - 16, h - 24);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(16, 16, 8, h - 32);
    g.fillRect(w / 2 + 8, 16, 8, h - 32);
  }, { h: 160 });
}

// Awning stripes (red/white)
export function awningTex(a = '#e3404a', b = '#fff4e8', key = 'awning') {
  return make(key + a + b, 128, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? b : a;
      g.fillRect((i * w) / 8, 0, w / 8, h);
    }
  });
}

// Sky gradient strip (used by sky dome as vertical lookup)
export function gradientTex(stops, key) {
  return make('grad' + key, 4, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    for (const [t, c] of stops) grd.addColorStop(t, c);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  }, { h: 256 });
}

// Simple text sign texture
export function signTex(text, bg = '#1d2b3a', fg = '#ffd23f', key) {
  return make('sign' + text + bg + fg + (key || ''), 512, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.font = `bold ${h * 0.62}px "Lilita One", Impact, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + h * 0.04);
  }, { h: 128 });
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

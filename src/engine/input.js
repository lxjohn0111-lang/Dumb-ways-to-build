// Keyboard / mouse (pointer lock) / touch input
import { ctx } from './ctx.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered actions
    this.mouse = { dx: 0, dy: 0, left: false, right: false, wheel: 0 };
    this.locked = false;
    this.freeMouse = false; // fallback when the page can't lock the pointer (some embeds)
    this.cursor = { x: 0.5, y: 0.5, inside: false };
    this.sens = 1;
    this.invertY = false;
    this.move = { x: 0, y: 0 };
    this.touchLook = { dx: 0, dy: 0 };
    this.enabled = true;
    const bind = {
      KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
      Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyE: 'interact', KeyF: 'interact', KeyQ: 'throw', KeyR: 'rotate', KeyT: 'flip',
      Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Digit5: 'slot5', Digit6: 'slot6', Digit7: 'slot7',
      Escape: 'pause', KeyP: 'pause', KeyC: 'photo',
    };
    this.bind = bind;
    addEventListener('keydown', (e) => {
      const a = bind[e.code];
      if (!a) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(a)) this.pressed.add(a);
      this.keys.add(a);
    });
    addEventListener('keyup', (e) => {
      const a = bind[e.code];
      if (a) this.keys.delete(a);
    });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (ctx.mobile) return;
      if (!this.locked && !(this.freeMouse && this.enabled)) return;
      if (e.button === 0) { this.mouse.left = true; this.pressed.add('fire'); }
      if (e.button === 2) { this.mouse.right = true; this.pressed.add('grab'); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) { this.mouse.right = false; this.pressed.add('grabRelease'); }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      this.cursor.x = e.clientX / Math.max(1, innerWidth);
      this.cursor.y = e.clientY / Math.max(1, innerHeight);
      this.cursor.inside = true;
      if (!this.locked && !(this.freeMouse && this.enabled)) return;
      this.mouse.dx += e.movementX;
      this.mouse.dy += e.movementY;
    });
    document.addEventListener('mouseleave', () => { this.cursor.inside = false; });
    addEventListener('wheel', (e) => {
      if (!this.locked && !(this.freeMouse && this.enabled)) return;
      this.mouse.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked && this.onUnlock) this.onUnlock();
    });
  }
  // free-mouse mode: keep turning while the cursor rests near the left/right edge
  edgeTurn() {
    if (!this.freeMouse || !this.enabled || !this.cursor.inside || this.locked) return 0;
    const x = this.cursor.x, E = 0.1;
    if (x < E) return -(1 - x / E);
    if (x > 1 - E) return (x - (1 - E)) / E;
    return 0;
  }
  lock() {
    if (ctx.mobile || this.freeMouse) return;
    const c = this.canvas;
    const fail = () => document.dispatchEvent(new Event('pointerlockerror'));
    if (!c.requestPointerLock) return fail();
    const retry = () => {
      try {
        const p2 = c.requestPointerLock();
        if (p2 && p2.catch) p2.catch(() => {});
      } catch (e) { fail(); }
    };
    try {
      const p = c.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(retry);
    } catch (e) {
      retry();
    }
  }
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
  down(a) { return this.enabled && this.keys.has(a); }
  consume(a) {
    if (!this.enabled) return false;
    if (this.pressed.has(a)) { this.pressed.delete(a); return true; }
    return false;
  }
  peek(a) { return this.pressed.has(a); }
  endFrame() {
    this.pressed.clear();
    this.mouse.dx = this.mouse.dy = 0;
    this.mouse.wheel = 0;
    this.touchLook.dx = this.touchLook.dy = 0;
  }
  moveVector() {
    let x = 0, y = 0;
    if (this.down('fwd')) y += 1;
    if (this.down('back')) y -= 1;
    if (this.down('right')) x += 1;
    if (this.down('left')) x -= 1;
    x += this.move.x;
    y += this.move.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  fireHeld() { return this.enabled && (this.mouse.left || this.keys.has('fireTouch')); }

  // ---- touch controls -----------------------------------------------------
  setupTouch(root) {
    const stick = root.querySelector('#tStick');
    const knob = root.querySelector('#tKnob');
    let stickId = null, sx = 0, sy = 0;
    let lookId = null, lx = 0, ly = 0;
    let R = 55;
    const onStart = (e) => {
      for (const t of e.changedTouches) {
        const el = t.target;
        if (el.closest && el.closest('.tbtn')) continue;
        // tapping a hotbar slot picks that tool
        if (this.onHudTap && this.onHudTap(t.clientX, t.clientY)) continue;
        if (t.clientX < innerWidth * 0.4 && stickId === null) {
          stickId = t.identifier; sx = t.clientX; sy = t.clientY;
          const half = stick.offsetWidth / 2 || 70;
          R = half * 0.8;
          // keep the whole ring on screen even when the thumb lands near an edge
          const cx = Math.max(half + 4, Math.min(innerWidth - half - 4, sx)), cy = Math.max(half + 4, Math.min(innerHeight - half - 4, sy));
          stick.style.left = cx - half + 'px'; stick.style.top = cy - half + 'px';
          stick.style.bottom = 'auto';
          stick.classList.add('on');
        } else if (lookId === null) {
          lookId = t.identifier; lx = t.clientX; ly = t.clientY;
        }
      }
    };
    const onMove = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          let dx = t.clientX - sx, dy = t.clientY - sy;
          const l = Math.hypot(dx, dy);
          if (l > R) { dx *= R / l; dy *= R / l; }
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
          this.move.x = dx / R; this.move.y = -dy / R;
          if (l > R * 0.95) this.keys.add('sprint'); else this.keys.delete('sprint');
        } else if (t.identifier === lookId) {
          this.mouse.dx += (t.clientX - lx) * 1.6;
          this.mouse.dy += (t.clientY - ly) * 1.6;
          lx = t.clientX; ly = t.clientY;
        }
      }
      e.preventDefault();
    };
    const onEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          stickId = null; this.move.x = this.move.y = 0;
          knob.style.transform = ''; stick.classList.remove('on');
          stick.style.left = stick.style.top = stick.style.bottom = '';
          this.keys.delete('sprint');
        } else if (t.identifier === lookId) lookId = null;
      }
    };
    root.addEventListener('touchstart', onStart, { passive: false });
    root.addEventListener('touchmove', onMove, { passive: false });
    root.addEventListener('touchend', onEnd);
    root.addEventListener('touchcancel', onEnd);
    const btn = (id, action, hold) => {
      const b = root.querySelector(id);
      if (!b) return;
      b.addEventListener('touchstart', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.pressed.add(action);
        if (hold) this.keys.add(hold);
        b.classList.add('down');
      }, { passive: false });
      const up = (e) => { e.preventDefault(); if (hold) this.keys.delete(hold); b.classList.remove('down'); if (action === 'grab') this.pressed.add('grabRelease'); };
      b.addEventListener('touchend', up);
      b.addEventListener('touchcancel', up);
    };
    btn('#tJump', 'jump', 'jump');
    btn('#tFire', 'fire', 'fireTouch');
    btn('#tGrab', 'interactTouch');
    btn('#tRot', 'rotate');
    btn('#tThrow', 'throw');
    btn('#tPause', 'pause');
    btn('#tPhoto', 'photo');
  }
}

// Hard Hat Havoc - entry point: boot, renderer, fixed-step loop, pause/resume, CrazyGames lifecycle.
import '@fontsource/lilita-one/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './ui/style.css';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ctx } from './engine/ctx.js';
import { Physics } from './engine/physics.js';
import { Input } from './engine/input.js';
import { FX } from './engine/fx.js';
import { Audio } from './engine/audio.js';
import { CGSDK } from './engine/sdk.js';
import * as TX from './engine/textures.js';
import { Environment } from './world/environment.js';
import { buildToolGeos, propGeos } from './models/props.js';
import { getBody, getFPArmGeo, getFPOpenHandGeo } from './models/characters.js';
import { Player } from './game/player.js';
import { Crew } from './game/crew.js';
import { Events } from './game/events.js';
import { Game } from './game/game.js';
import { Save } from './game/save.js';
import { UI } from './ui/ui.js';
import { CREW } from './game/data.js';

const STEP = 1 / 60;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

class Main {
  constructor() {
    ctx.main = this;
    this.debug = /[?&]debug/.test(location.search);
    if (this.debug) window.ctx = ctx;
    this.acc = 0;
    this.last = performance.now();
    this.fpsSamples = [];
    this.qualityLevel = 2;
  }

  async boot() {
    ctx.mobile = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window && navigator.maxTouchPoints > 0;
    if (ctx.mobile) document.body.classList.add('mobile');
    const ui = (ctx.ui = new UI());
    ui.setLoading(0.04, 'Pouring the concrete...');
    const sdk = (ctx.sdk = new CGSDK());
    const sdkReady = sdk.init().then(() => sdk.loadingStart());
    await RAPIER.init();
    ctx.RAPIER = RAPIER;
    ui.setLoading(0.15, 'Unloading the truck...');
    await nextFrame();

    // renderer
    const canvas = document.getElementById('c');
    const renderer = (ctx.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    TX.setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    const scene = (ctx.scene = new THREE.Scene());
    const camera = (ctx.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 1800));
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    // models (sculpted SDF meshes take a moment)
    ui.setLoading(0.22, 'Sharpening the nail guns...');
    await nextFrame();
    buildToolGeos();
    ui.setLoading(0.32, 'Stacking planks...');
    await nextFrame();
    propGeos();
    ui.setLoading(0.45, 'Waking up the crew...');
    await nextFrame();
    getBody('regular');
    getFPArmGeo();
    getFPOpenHandGeo();
    ui.setLoading(0.58, 'Ironing the hi-vis vests...');
    await nextFrame();

    await sdkReady;
    const save = (ctx.save = new Save());
    save.load();
    for (const id of save.data.crewActive) {
      const c = CREW.find((x) => x.id === id);
      if (c) getBody(c.look.body);
    }
    getBody(save.data.look.body);
    ui.setLoading(0.7, 'Building the city...');
    await nextFrame();

    // systems
    ctx.physics = new Physics(RAPIER);
    ctx.input = new Input(canvas);
    ctx.audio = new Audio();
    ctx.fx = new FX(scene);
    const env = (this.env = new Environment(scene));
    ctx.player = new Player(camera);
    ctx.crew = new Crew();
    ctx.events = new Events();
    const game = (ctx.game = new Game(env));
    ui.makeIcons();
    this.applySettings();
    if (ctx.mobile) {
      ctx.input.onHudTap = (x, y) => ui.hudTap(x, y);
      ctx.input.setupTouch(document.getElementById('touch'));
    }
    const slotBtn = document.getElementById('tSlot');
    if (slotBtn) slotBtn.addEventListener('touchstart', (e) => { e.preventDefault(); const p = ctx.player; if (p.tools.length) p.selectTool((p.toolIdx + 1) % p.tools.length); }, { passive: false });

    // first job: straight into gameplay
    const d = save.data;
    const jobId = d.firstPlay ? 1 : game.nextJobId() || d.lastJob || 1;
    ui.setLoading(0.82, 'Clocking in...');
    await nextFrame();
    game.startJob(game.jobSpec(jobId));
    ctx.paused = true;
    this.resize();
    addEventListener('resize', () => this.resize());
    // warm up: render a couple of frames so shaders compile behind the loading screen
    ctx.player.updateCamera(0.016, 1);
    renderer.compile(scene, camera);
    this.render();
    ui.setLoading(1, 'Ready!');
    await nextFrame();
    sdk.loadingStop();
    ui.hideLoading();
    ui.resumePrompt(true);

    // input lifecycle
    ctx.input.onUnlock = () => {
      if (ctx.game.state === 'play' && !ctx.paused) this.pause();
    };
    // if this page isn't allowed to lock the pointer (some embeds), play with a free cursor instead
    document.addEventListener('pointerlockerror', () => this.useFreeMouse());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && ctx.game.state === 'play' && !ctx.paused) this.pause();
    });
    sdk.onSettings((s) => ctx.audio.setMuted(!!s.muteAudio));
    if (sdk.settings.muteAudio) ctx.audio.setMuted(true);
    requestAnimationFrame((t) => this.loop(t));
  }

  // the CrazyGames account changed (login/logout): show that player's progress
  onSaveReloaded() {
    const ui = ctx.ui;
    this.applySettings();
    ui.updateCash();
    ui.updateTowerChip();
    const reopen = { pause: 'pauseMenu', jobs: 'jobBoard', locker: 'locker', crew: 'crewScreen', shop: 'shop', tower: 'towerScreen', settings: 'settings' }[ui.screen];
    if (reopen) ui[reopen]();
  }
  applySettings() {
    const s = ctx.save.data.settings;
    const inp = ctx.input;
    inp.sens = s.sens;
    inp.invertY = s.invertY;
    ctx.player.baseFov = s.fov;
    ctx.audio.volume.master = s.volume;
    ctx.audio.musicOn = s.music;
    ctx.audio.applyVolumes();
    let q = s.quality;
    if (q === 'auto') q = ['low', 'medium', 'high'][this.qualityLevel];
    this.setQuality(q);
  }
  setQuality(q) {
    const r = ctx.renderer;
    ctx.quality = q;
    const dpr = devicePixelRatio || 1;
    const pr = q === 'high' ? Math.min(dpr, ctx.mobile ? 1.5 : 1.75) : q === 'medium' ? Math.min(dpr, 1.15) : Math.min(dpr, 0.85);
    r.setPixelRatio(pr);
    const sun = this.env && this.env.sun;
    if (sun) {
      const size = q === 'high' ? 2048 : q === 'medium' ? 1536 : 1024;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    }
    r.shadowMap.type = THREE.PCFShadowMap;
    if (this.env) this.env.sun.shadow.radius = q === 'low' ? 1 : 3;
    this.resize();
  }
  resize() {
    const r = ctx.renderer;
    if (!r) return;
    r.setSize(innerWidth, innerHeight, false);
    ctx.camera.aspect = innerWidth / innerHeight;
    ctx.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ pause / play
  play() {
    ctx.audio.init();
    if (ctx.save.data.firstPlay) { ctx.save.data.firstPlay = false; ctx.save.save(); }
    if (ctx.game.state !== 'play') return;
    ctx.ui.hideMenus();
    ctx.input.keys.clear();
    ctx.input.pressed.clear();
    if (!ctx.mobile && !this.debug) ctx.input.lock();
    ctx.paused = false;
    this.last = performance.now();
    ctx.sdk.gameplayStart();
    ctx.audio.setMusicMode('job');
  }
  useFreeMouse() {
    if (ctx.input.freeMouse || ctx.mobile) return;
    ctx.input.freeMouse = true;
    ctx.renderer.domElement.style.cursor = 'crosshair';
    if (ctx.game.state === 'play' && !ctx.paused) ctx.ui.toast('Mouse lock unavailable here: move the mouse to look, rest it at the edge to keep turning');
  }
  pause(noMenu = false) {
    ctx.paused = true;
    ctx.sdk.gameplayStop();
    ctx.input.unlock();
    ctx.audio.setMusicMode('menu');
    if (noMenu) ctx.ui.resumePrompt();
    else ctx.ui.pauseMenu();
  }

  // ------------------------------------------------------------ loop
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) dt = 0.001;
    ctx.time += dt;
    ctx.dt = dt;
    const g = ctx.game;
    const pl = ctx.player;
    const L = ctx.level;
    const inp = ctx.input;
    inp.enabled = g.state === 'play' && !ctx.paused;
    const simulate = !ctx.paused && (g.state === 'play' || g.state === 'results' || g.state === 'fired');
    if (simulate && L) {
      if (inp.consume('pause') && g.state === 'play') { this.pause(); }
      if (inp.consume('photo')) g.photo();
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 5) {
        g.fixedUpdate(STEP);
        pl.fixedUpdate(STEP);
        ctx.crew.fixedUpdate(STEP);
        L.fixedUpdate(STEP);
        pl.balloonForces(STEP);
        ctx.physics.step();
        this.acc -= STEP;
        steps++;
      }
      if (steps >= 5) this.acc = 0;
      g.alpha = this.acc / STEP;
      ctx.physics.sync(g.alpha);
      L.update(dt);
      if (pl.alive) L.updateCheckpoints(pl);
      pl.update(dt);
      ctx.crew.update(dt, g.alpha);
      ctx.events.update(dt);
      g.update(dt);
    } else if (L) {
      ctx.crew.update(dt, 1);
    }
    ctx.fx.update(dt);
    this.env.update(dt, ctx.camera.position);
    this.updateOutline();
    ctx.ui.update(dt);
    this.render();
    if (g.wantPhoto) {
      g.wantPhoto = false;
      try {
        const url = ctx.renderer.domElement.toDataURL('image/jpeg', 0.7);
        ctx.ui.lastShot = url;
        ctx.ui.showPhoto(url);
      } catch (e) { /* tainted or unsupported */ }
    }
    inp.endFrame();
    this.autoQuality(dt, simulate);
  }

  render() {
    const r = ctx.renderer;
    const pl = ctx.player;
    r.autoClear = true;
    r.render(ctx.scene, ctx.camera);
    if (pl && pl.vm && pl.vm.root.visible && ctx.game.state !== 'results') {
      r.autoClear = false;
      r.clearDepth();
      if (pl.vm.cam.aspect !== ctx.camera.aspect) { pl.vm.cam.aspect = ctx.camera.aspect; pl.vm.cam.updateProjectionMatrix(); }
      r.render(pl.vm.scene, pl.vm.cam);
      r.autoClear = true;
    }
  }

  // white outline around whatever you're aiming at or holding
  updateOutline() {
    const pl = ctx.player;
    let target = null;
    if (pl && pl.alive && !ctx.paused) {
      const o = pl.holding || (pl.hover && pl.hover.kind !== 'crew' && pl.hover.obj);
      if (o && o.mesh && o.mesh.isMesh) target = o.mesh;
    }
    if (target === this.outlined) return;
    if (this.outlineMesh) { this.outlineMesh.parent && this.outlineMesh.parent.remove(this.outlineMesh); this.outlineMesh = null; }
    this.outlined = target;
    if (!target) return;
    if (!this.outlineMat) {
      this.outlineMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.BackSide, fog: false });
      this.outlineMat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * 0.028;');
      };
    }
    const m = new THREE.Mesh(target.geometry, this.outlineMat);
    m.raycast = () => {};
    target.add(m);
    this.outlineMesh = m;
  }

  // drop resolution / shadows if the machine struggles
  autoQuality(dt, simulate) {
    if (ctx.save.data.settings.quality !== 'auto' || !simulate) return;
    this.fpsSamples.push(dt);
    if (this.fpsSamples.length < 180) return;
    const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
    this.fpsSamples = [];
    const fps = 1 / avg;
    if (fps < 40 && this.qualityLevel > 0) { this.qualityLevel--; this.applySettings(); }
    else if (fps > 58 && this.qualityLevel < 2 && this.upgradedOnce !== true) { this.qualityLevel++; this.upgradedOnce = true; this.applySettings(); }
  }
}

new Main().boot().catch((e) => {
  console.error(e);
  const l = document.querySelector('.ld-text');
  if (l) l.textContent = 'Something went wrong while loading. Please refresh the page.';
});

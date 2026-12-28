// Infinity Drift — application bootstrap, game loop, cameras, input and rendering.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  VEHICLES, VEHICLE_LIST, PRESETS, PRESET_ORDER, GRAPHICS_DEFAULTS, defaultParts, defaultTuning, computeMods,
  formatNumber, pick, I18N,
} from './config.js';
import { CarPhysics } from './physics.js';
import { VehicleVisual, makeEnvMap } from './vehicles.js';
import { World } from './world.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';

const SAVE_KEY = 'infinity-drift-save-v1';
const SEG_HALF = 12;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const touchDevice = (('ontouchstart' in window) || navigator.maxTouchPoints > 0);
const coarsePointer = touchDevice || (window.matchMedia && matchMedia('(pointer: coarse)').matches);

const EdgeBlurShader = {
  uniforms: { tDiffuse: { value: null }, uStrength: { value: 0 }, uAspect: { value: 1.7 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uStrength, uAspect; varying vec2 vUv;
    void main(){
      vec2 p = vUv - 0.5;
      float r = length(p * vec2(min(uAspect, 1.9), 1.0));
      float edge = smoothstep(0.26, 0.72, r);
      float amt = uStrength * edge;
      vec2 dir = normalize(p + 1e-5) * amt * 0.055;
      vec3 col = vec3(0.0); float wsum = 0.0;
      for (int i = 0; i < 7; i++) {
        float f = (float(i) - 3.0) / 3.0;
        float w = 1.0 - abs(f) * 0.55;
        col += texture2D(tDiffuse, vUv + dir * f).rgb * w; wsum += w;
      }
      col /= wsum;
      float vig = 1.0 - smoothstep(0.55, 1.05, r) * 0.3;
      gl_FragColor = vec4(col * vig, 1.0);
    }`,
};

class App {
  constructor() {
    this.state = 'boot';
    this.driveMode = 'free';
    this.basePreset = 'medium';
    this.dynScale = 1;
    this.adaptCooldown = 0; this.badTime = 0; this.goodTime = 0; this.ftAvg = 16; this.adaptEvents = 0;
    this.frame = 0; this.elapsed = 0; this.lastNow = 0; this.fps = 60;
    this.hours = 8.5;
    this.nitroFuel = 1; this.nitroActive = 0; this.driftBanked = 0; this.bestDrift = 0;
    this.currentSurface = 'asphalt'; this.autoLightsOn = false;
    this.lights = 0; this.indicator = 0; this.hazards = false; this.wipers = 0; this.blinkPhase = false;
    this.autoBox = true;
    this.camMode = 'chase';
    this.lookYaw = 0; this.lookPitch = 0; this.lookReturn = true; this.dragging = false;
    this.lookHintShown = false;
    this.touch = { left: false, right: false, gas: false, brake: false, handbrake: false, nitro: false, horn: false };
    this.keys = new Set();
    this.input = { horn: false };
    this.photo = { active: false, yaw: 0, pitch: 0.3, dist: 6.6, returnTo: 'drive' };
    this.garageView = { yaw: 0.7, pitch: 0.25, dist: 8.6, dragging: false, lastX: 0, lastY: 0, idle: 0 };
    this.tiltValue = 0; this.tiltEnabled = false; this.gamepadIndex = null;
    this.audio = new AudioEngine();
    this.audioReady = false;
    this.installPromptDismissed = false;
    this.fpsLabel = '';
    this._vec = new THREE.Vector3(); this._vec2 = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this.ui = new UI(this);
    this.loadSave();
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.deferredPrompt = e; if (this.ui && this.state !== 'boot') this.ui.updateInstallStatus(); });
    window.addEventListener('appinstalled', () => { this.deferredPrompt = null; this.standalone = true; this.ui.updateInstallStatus(); this.ui.toast(this.ui.L('installed')); });
    this.standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  // ---- Persistence ---------------------------------------------------------
  defaultSettings() {
    return {
      lang: 'fa', quality: null, renderScale: null, pixelRatioCap: null, graphics: null,
      timeOfDay: 8.5, timeFlow: 1, weather: 'auto', traffic: 'light', controlMode: 'auto', gearbox: 'auto',
      steeringSens: 1, tiltSens: 1, lookSens: 1, master: 0.8, engineVol: 0.85, ambience: 0.7, uiVol: 0.7, muted: false,
      units: 'metric', showMinimap: true, showHud: true, installSeen: false,
    };
  }
  defaultGarage() {
    const g = {};
    for (const id of VEHICLE_LIST) g[id] = { parts: defaultParts(id), tuning: { ...defaultTuning() } };
    return g;
  }
  loadSave() {
    const def = this.defaultSettings();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { saved = {}; }
    this.settings = { ...def, ...(saved.settings || {}) };
    this.garage = { ...this.defaultGarage(), ...(saved.garage || {}) };
    for (const id of VEHICLE_LIST) {
      if (!this.garage[id]) this.garage[id] = { parts: defaultParts(id), tuning: { ...defaultTuning() } };
      this.garage[id].parts = { ...defaultParts(id), ...(this.garage[id].parts || {}) };
      this.garage[id].tuning = { ...defaultTuning(), ...(this.garage[id].tuning || {}) };
    }
    this.selectedVehicle = saved.selectedVehicle && VEHICLES[saved.selectedVehicle] ? saved.selectedVehicle : 'supercar';
    this.bestDrift = Math.max(0, +saved.bestDrift || 0);
    this.hours = this.settings.timeOfDay;
    // Initial quality: phones Low, weak phones Battery Saver, desktops Medium. Never High automatically.
    const forcedAuto = saved.settings && saved.settings.quality;
    this.basePreset = forcedAuto && PRESETS[forcedAuto] ? forcedAuto : this.detectPreset();
    if (!this.settings.graphics) this.settings.graphics = { ...PRESETS[this.basePreset] };
    for (const k of Object.keys(GRAPHICS_DEFAULTS)) if (this.settings.graphics[k] === undefined) this.settings.graphics[k] = PRESETS[this.basePreset][k];
    if (this.settings.quality == null) this.settings.quality = null;
  }
  detectPreset() {
    if (!coarsePointer) return 'medium';
    const cores = navigator.hardwareConcurrency || 4; const mem = navigator.deviceMemory || 4;
    if (cores <= 4 || mem <= 2) return 'battery';
    return 'low';
  }
  saveDebounced() { clearTimeout(this._saveT); this._saveT = setTimeout(() => this.save(), 250); }
  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        settings: this.settings, garage: this.garage, selectedVehicle: this.selectedVehicle, bestDrift: Math.round(this.bestDrift),
      }));
    } catch (e) { /* storage may be unavailable in private mode */ }
  }
  getParts(id) { return this.garage[id]?.parts || defaultParts(id); }
  getTuning(id) { return this.garage[id]?.tuning || defaultTuning(); }

  // ---- Boot -----------------------------------------------------------------
  async boot() {
    const loadingBar = document.getElementById('loading-bar');
    const setProgress = (p) => { if (loadingBar) loadingBar.style.width = Math.round(clamp(p, 0, 1) * 100) + '%'; };
    if (coarsePointer) document.body.classList.add('is-touch');
    if (this.settings.controlMode === 'touch') document.body.classList.add('force-touch');

    const canvas = document.getElementById('game-canvas');
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !(this.basePreset === 'battery' || this.basePreset === 'low'), powerPreference: 'high-performance', alpha: false, stencil: false });
    } catch (e) {
      document.getElementById('loading-screen').classList.add('hidden');
      document.getElementById('fatal').classList.remove('hidden');
      document.getElementById('fatal-text').textContent = 'WebGL is not available on this device.';
      return;
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setClearColor(0x071426, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(63, innerWidth / innerHeight, 0.04, 950);
    this.camera.layers.set(0);
    this.scene.environment = makeEnvMap(this.renderer);
    this.scene.environmentIntensity = 0.8;

    setProgress(0.08);
    this.quality = this.currentQuality();
    this.world = new World(this.scene, this.renderer, { lang: this.settings.lang, quality: this.currentQuality(), seed: 20261228 });
    await this.world.init((p) => setProgress(0.08 + p * 0.62));
    this.world.onThunder = () => this.audio.thunder();
    this.world.setWeather(this.settings.weather);
    this.world.setTraffic(this.settings.traffic);
    this.world.applyLang(this.settings.lang);

    setProgress(0.78);
    this.physics = new CarPhysics(this.selectedVehicle, this.getParts(this.selectedVehicle), this.getTuning(this.selectedVehicle));
    this.physics.setAuto(this.settings.gearbox !== 'manual');
    this.physics.autoBox = this.settings.gearbox !== 'manual';
    this.physics.reset(24, 2.25, 0);
    this.syncMainVehicle();
    this.audio.setVehicle(this.selectedVehicle);
    this.audio.setVolumes({ master: this.settings.master, engine: this.settings.engineVol, ambience: this.settings.ambience, ui: this.settings.uiVol });
    this.audio.setMuted(this.settings.muted);

    // Attract-mode start: build the first stretch synchronously.
    this.world.ensureAround(this.physics.s, true);
    this.syncCarTransform();
    this.setupMirrors();
    this.initSparks();
    this.world.ensureReflectionTarget();

    setProgress(0.9);
    this.rebuildPost();
    this.resize();
    this.ui.init();
    this.bindInput();
    this.ui.updateHeroBest();
    setProgress(1);
    this.state = 'menu';
    document.getElementById('loading-screen').classList.add('hidden');
    this.ui.showMenu();
    // First launch install guide.
    if (!this.settings.installSeen && !this.standalone && !new URLSearchParams(location.search).has('notour')) {
      setTimeout(() => { if (this.state === 'menu') this.ui.showInstall(true); }, 450);
    }
    this.registerServiceWorker();
    this.lastNow = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'drive') this.pause(); } });
    this.ready = true;
    window.__INFINITY__ = this;
  }

  registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return;
    const start = () => navigator.serviceWorker.register('sw.js').then((reg) => {
      this.swReg = reg;
      navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'CACHED') this.cacheReady = true; });
    }).catch((e) => console.warn('SW registration failed', e));
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
    if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'PING' });
  }

  // ---- Quality / rendering setup --------------------------------------------
  currentQuality() {
    const base = PRESETS[this.basePreset] || PRESETS.medium;
    const q = { ...base, ...(this.settings.graphics || {}) };
    if (this.settings.renderScale != null) q.renderScale = clamp(+this.settings.renderScale, 0.4, 1.5);
    if (this.settings.pixelRatioCap != null) q.pixelRatioCap = clamp(+this.settings.pixelRatioCap, 0.6, 2.5);
    return q;
  }

  setQualityPreset(preset) {
    if (!PRESETS[preset]) return;
    this.basePreset = preset;
    this.settings.quality = preset;
    this.settings.graphics = { ...PRESETS[preset] };
    for (const k of Object.keys(GRAPHICS_DEFAULTS)) this.settings.graphics[k] = PRESETS[preset][k];
    this.settings.renderScale = null; this.settings.pixelRatioCap = null;
    this.dynScale = 1; this.badTime = 0; this.goodTime = 0; this.adaptEvents = 0;
    this.applyQuality();
    this.save();
    this.ui.renderSettings();
  }

  applyQuality() {
    this.quality = this.currentQuality();
    const q = this.quality;
    if (this.world) this.world.applyQuality(q);
    if (this.carVisual) this.carVisual.setQuality(q);
    if (this.garageCar) this.garageCar.setQuality(q);
    if (this.renderer) {
      this.renderer.toneMapping = q.acestm ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      this.renderer.shadowMap.enabled = q.shadow > 0;
      const wantType = q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
      if (this.renderer.shadowMap.type !== wantType) this.renderer.shadowMap.type = wantType;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.rebuildPost();
    this.resize();
    this.saveDebounced();
  }

  rebuildPost() {
    if (!this.renderer) return;
    const q = this.quality || this.currentQuality();
    const want = !!(q.post && (q.bloom || q.motionBlur));
    if (!want) { this.useComposer = false; return; }
    if (!this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.renderPass);
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.55, 0.82);
      this.composer.addPass(this.bloomPass);
      this.blurPass = new ShaderPass(EdgeBlurShader);
      this.composer.addPass(this.blurPass);
      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);
    }
    this.bloomPass.enabled = !!q.bloom;
    this.blurPass.enabled = !!q.motionBlur;
    this.useComposer = true;
    const pr = Math.min(devicePixelRatio || 1, q.pixelRatioCap) * q.renderScale * this.dynScale;
    this.composer.setPixelRatio(pr);
    this.composer.setSize(innerWidth, innerHeight);
  }

  resize() {
    if (!this.renderer) return;
    const q = this.quality || this.currentQuality();
    const w = innerWidth, h = innerHeight;
    const pr = Math.max(0.35, Math.min(devicePixelRatio || 1, q.pixelRatioCap) * q.renderScale * this.dynScale);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); }
    if (this.blurPass) this.blurPass.uniforms.uAspect.value = w / h;
    if (this.world) { this.world.roadMaterial.uniforms.uResolution.value.set(Math.round(w * pr), Math.round(h * pr)); }
    if (this.state === 'garage') this.resizeGarage();
  }

  // ---- Vehicle sync ----------------------------------------------------------
  syncMainVehicle() {
    const id = this.selectedVehicle;
    const parts = this.getParts(id), tuning = this.getTuning(id);
    this.physics.setup(id, parts, tuning);
    this.physics.autoBox = this.settings.gearbox !== 'manual';
    if (this.carVisual) { this.scene.remove(this.carVisual.group); this.carVisual.disposeGroup(this.carVisual.group); }
    this.carVisual = new VehicleVisual(id, parts, this.currentQuality());
    this.carVisual.setEnvironment(this.scene.environment);
    this.scene.add(this.carVisual.group);
    this.carVisual.setInteriorMode(false);
    this.carVisual.attachMirrorMaterials(this.mirror?.center.rt.texture, this.mirror?.left.rt.texture, this.mirror?.right.rt.texture);
    this.audio.setVehicle(id);
  }

  syncCarTransform() {
    const p = this.physics;
    const pt = this.world.sample(p.s, this._roadPt || (this._roadPt = {}));
    if (!pt) return;
    p.roadHeading = pt.h;
    const g = this.carVisual.group;
    g.position.set(pt.x + pt.rx * p.d, pt.y, pt.z + pt.rz * p.d);
    g.rotation.order = 'YXZ';
    g.rotation.y = pt.h + p.yaw;
    g.rotation.x = clamp(-Math.atan(pt.slope || 0) * 0.75, -0.12, 0.12);
    g.updateMatrixWorld(true);
    this.carPos = g.position; this.carHeading = pt.h; this.roadSlope = pt.slope || 0;
    this.currentSurface = this.world.roadSurfaceAt(p.s);
  }

  // ---- Input -----------------------------------------------------------------
  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); return; }
      this.ensureAudio();
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (this.state === 'drive') {
        if (e.code === 'Escape') { this.pause(); return; }
        if (e.code === 'KeyC') this.cycleCamera();
        else if (e.code === 'KeyN') { /* held */ }
        else if (e.code === 'KeyH') this.input.horn = true;
        else if (e.code === 'KeyL') this.cycleLights();
        else if (e.code === 'KeyF') this.toggleHazards();
        else if (e.code === 'KeyQ') this.toggleIndicator(-1);
        else if (e.code === 'KeyE') this.toggleIndicator(1);
        else if (e.code === 'KeyM') this.cycleWipers();
        else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.physics.requestShift(1);
        else if (e.code === 'ControlLeft' || e.code === 'ControlRight') { e.preventDefault(); this.physics.requestShift(-1); }
        else if (e.code === 'KeyR') this.physics.requestShift(-1);
        else if (e.code === 'KeyP') this.enterPhoto();
      } else if (this.state === 'photo' && e.code === 'Escape') this.exitPhoto();
      else if (this.state === 'paused' && e.code === 'Escape') this.resume();
      else if (this.state === 'garage' && e.code === 'Escape') this.closeGarage();
      else if (this.state === 'menu' && e.code === 'Escape') {
        if (!document.getElementById('settings').classList.contains('hidden')) this.ui.closeModal('settings');
        else if (!document.getElementById('about').classList.contains('hidden')) this.ui.closeModal('about');
        else if (!document.getElementById('install').classList.contains('hidden')) this.ui.closeModal('install');
      }
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyH') this.input.horn = false; });
    window.addEventListener('blur', () => { this.keys.clear(); this.input.horn = false; for (const k of Object.keys(this.touch)) this.touch[k] = false; document.querySelectorAll('.steer-btn,.pedal,.aux-btn,.nitro-btn').forEach((b) => b.classList.remove('active')); });
    window.addEventListener('pointerdown', () => this.ensureAudio(), { once: true });
    window.addEventListener('gamepadconnected', () => { this.ui.toast(this.ui.L('gamepadConnected')); });
    window.addEventListener('gamepaddisconnected', () => { this.ui.toast(this.ui.L('gamepadDisconnected')); });

    // Touch driving buttons (with pointer capture so multi-touch works).
    const bindHold = (id, key) => {
      const el = document.getElementById(id); if (!el) return;
      const down = (e) => { e.preventDefault(); this.ensureAudio(); this.touch[key] = true; el.classList.add('active'); try { el.setPointerCapture(e.pointerId); } catch (err) {} };
      const up = (e) => { this.touch[key] = false; el.classList.remove('active'); };
      el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    };
    bindHold('touch-left', 'left'); bindHold('touch-right', 'right'); bindHold('touch-gas', 'gas'); bindHold('touch-brake', 'brake');
    bindHold('touch-handbrake', 'handbrake'); bindHold('touch-nitro', 'nitro'); bindHold('touch-horn', 'horn');

    // Drag-to-look on the main canvas.
    const canvas = document.getElementById('game-canvas');
    let dragId = null, lastX = 0, lastY = 0, moved = 0;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.state !== 'drive' && this.state !== 'photo') return;
      if (this.state === 'drive' && (e.pointerType === 'touch')) {
        // On touch screens the HUD has its own buttons; a drag on the open scene looks around.
      }
      dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; moved = 0; this.dragging = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging || e.pointerId !== dragId) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      const sens = this.settings.lookSens || 1;
      if (this.state === 'photo') {
        this.photo.yaw -= dx * 0.008 * sens; this.photo.pitch = clamp(this.photo.pitch + dy * 0.005 * sens, 0.02, 1.2);
      } else if (this.state === 'drive') {
        this.lookYaw = clamp(this.lookYaw + dx * 0.0062 * sens, -Math.PI * 2, Math.PI * 2);
        this.lookPitch = clamp(this.lookPitch - dy * 0.0042 * sens, -0.65, 0.7);
        this.lookReturn = false;
        if (Math.abs(this.lookYaw) > Math.PI * 1.5) this.lookYaw = Math.sign(this.lookYaw) * Math.PI * 2;
      }
    });
    const endDrag = (e) => { if (e.pointerId !== dragId) return; this.dragging = false; dragId = null; this.lookReturn = true; };
    canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', (e) => { if (this.state === 'photo') { e.preventDefault(); this.photo.dist = clamp(this.photo.dist * (1 + Math.sign(e.deltaY) * 0.08), 3.2, 16); } }, { passive: false });

    // Garage orbit controls.
    const gcanvas = document.getElementById('garage-canvas');
    let gId = null, glx = 0, gly = 0;
    gcanvas.addEventListener('pointerdown', (e) => { gId = e.pointerId; glx = e.clientX; gly = e.clientY; this.garageView.dragging = true; this.garageView.idle = 0; try { gcanvas.setPointerCapture(e.pointerId); } catch (err) {} });
    gcanvas.addEventListener('pointermove', (e) => {
      if (!this.garageView.dragging || e.pointerId !== gId) return;
      const dx = e.clientX - glx, dy = e.clientY - gly; glx = e.clientX; gly = e.clientY;
      this.garageView.yaw += dx * 0.009; this.garageView.pitch = clamp(this.garageView.pitch + dy * 0.004, -0.05, 0.7); this.garageView.idle = 0;
    });
    const gEnd = (e) => { if (e.pointerId !== gId) return; this.garageView.dragging = false; gId = null; };
    gcanvas.addEventListener('pointerup', gEnd); gcanvas.addEventListener('pointercancel', gEnd);
    gcanvas.addEventListener('wheel', (e) => { e.preventDefault(); this.garageView.dist = clamp(this.garageView.dist * (1 + Math.sign(e.deltaY) * 0.08), 5.4, 12); }, { passive: false });
  }

  ensureAudio() {
    if (!this.audio.ready) {
      this.audio.init().then(() => {
        this.audioReady = this.audio.ready;
        if (this.audio.ready) {
          this.audio.setVehicle(this.selectedVehicle);
          this.audio.setVolumes({ master: this.settings.master, engine: this.settings.engineVol, ambience: this.settings.ambience, ui: this.settings.uiVol });
          this.audio.setMuted(this.settings.muted);
        }
      });
    }
  }
  applyAudioVolumes() {
    this.audio.setVolumes({ master: this.settings.master, engine: this.settings.engineVol, ambience: this.settings.ambience, ui: this.settings.uiVol });
    this.audio.setMuted(this.settings.muted);
  }

  applyControlMode() {
    const m = this.settings.controlMode;
    document.body.classList.toggle('force-touch', m === 'touch' || (m === 'auto' && touchDevice));
    if (m === 'tilt') this.enableTilt(); else if (m === 'keyboard' || m === 'gamepad') this.tiltEnabled = false;
    this.save();
  }

  async enableTilt() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') { this.ui.toast(this.ui.L('tiltDenied')); return; }
      }
      window.addEventListener('deviceorientation', (e) => {
        if (e.gamma == null) return;
        this.tiltValue = clamp(e.gamma / 24, -1, 1);
      });
      this.tiltEnabled = true;
      this.settings.controlMode = 'tilt';
      this.applyControlMode();
      this.ui.renderSettings();
      this.ui.toast(this.ui.L('on'));
    } catch (e) { this.ui.toast(this.ui.L('tiltDenied')); }
  }

  // ---- Language / install / settings actions ---------------------------------
  setLanguage(lang) {
    this.settings.lang = lang === 'en' ? 'en' : 'fa';
    this.world.applyLang(this.settings.lang);
    this.ui.applyI18n();
    this.ui.updateHeroBest();
    this.save();
  }
  async installApp() {
    if (this.deferredPrompt) {
      this.deferredPrompt.prompt();
      try { await this.deferredPrompt.userChoice; } catch (e) {}
      this.deferredPrompt = null; this.ui.updateInstallStatus();
    } else {
      this.ui.updateInstallStatus();
      this.ui.toast(this.ui.L('installUnavailable'));
    }
  }

  // ---- State transitions ------------------------------------------------------
  surfaceLabel(surf, lang) {
    const w = this.world ? this.world.weather : null;
    const names = { asphalt: ['آسفالت', 'ASPHALT'], dirt: ['خاکی', 'DIRT'], snow: ['برفی', 'SNOW'], gravel: ['شنی', 'GRAVEL'] };
    let base = (names[surf] || names.asphalt)[lang === 'fa' ? 0 : 1];
    if (w && w.wetness > 0.25) base += lang === 'fa' ? ' • خیس' : ' • WET';
    return base;
  }
  resetRun(s = 24, d = 2.25) {
    this.physics.reset(s, d, 0);
    this.driftBanked = 0; this.nitroFuel = 1; this.nitroActive = 0;
    this.driftComboStart = performance.now();
    this.lights = 0; this.indicator = 0; this.hazards = false; this.wipers = 0;
    this.lookYaw = 0; this.lookPitch = 0; this.lookReturn = true;
    this.syncCarTransform();
    this.camInit = false;
    this.touch = { left: false, right: false, gas: false, brake: false, handbrake: false, nitro: false, horn: false };
    this.keys.clear();
  }
  startDrive(mode = 'free') {
    this.ui.closeModal('install');
    this.ensureAudio();
    this.driveMode = mode === 'drift' ? 'drift' : 'free';
    this.ui.hideMenu(); this.ui.hidePause();
    this.world.setWeather(this.settings.weather);
    this.world.setTraffic(this.settings.traffic);
    this.resetRun(24, 2.25);
    this.state = 'drive';
    if (this.settings.traffic !== 'off') { this.world.traffic = []; for (const t of Array.from(this.world.trafficGroup.children)) this.world.trafficGroup.remove(t); this.world._spawnTraffic(this.physics); this.world._spawnTraffic(this.physics); }
    this.ui.showHud();
    document.getElementById('drift-panel').classList.toggle('hidden', this.driveMode !== 'drift');
    this.ui.applyI18nExtras();
    this.ui.bigMessage(mode === 'drift' ? this.ui.L('driftMode') : this.ui.L('drivingMode'), 1700);
    this.save();
  }
  restart() { this.ui.hidePause(); this.startDrive(this.driveMode); }
  pause() {
    if (this.state !== 'drive') return;
    this.state = 'paused';
    this.clearTouch();
    const km = (this.physics.s / 1000).toFixed(1);
    const parts = [this.ui.L('distance') + ': ' + (this.settings.lang === 'fa' ? km.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]) : km) + ' ' + this.ui.L('km')];
    if (this.driveMode === 'drift') parts.push(this.ui.L('score') + ': ' + formatNumber(this.driftBanked + this.physics.pendingScore, this.settings.lang));
    parts.push(this.ui.L('best') + ': ' + formatNumber(this.bestDrift, this.settings.lang));
    this.ui.showPause(parts.join(' • '));
  }
  resume() {
    if (this.state !== 'paused') return;
    this.ui.hidePause(); this.state = 'drive'; this.lastNow = performance.now();
  }
  clearTouch() {
    for (const k of Object.keys(this.touch)) this.touch[k] = false;
    this.input.horn = false;
    document.querySelectorAll('.steer-btn,.pedal,.aux-btn,.nitro-btn').forEach((b) => b.classList.remove('active'));
  }
  backToMenu() {
    this.ui.closeModal('settings'); this.ui.closeModal('about');
    this.ui.hidePause(); this.ui.hideHud();
    this.resetRun(24, 2.25);
    this.carVisual.setInteriorMode(false);
    this.state = 'menu';
    this.ui.showMenu();
  }
  enterPhoto() {
    if (this.state !== 'drive' && this.state !== 'paused') return;
    this.photo.returnTo = this.state === 'paused' ? 'paused' : 'drive';
    if (this.state === 'paused') this.ui.hidePause();
    this.state = 'photo';
    this.clearTouch();
    const rel = this._vec.copy(this.camera.position).sub(this.carPos);
    this.photo.yaw = Math.atan2(rel.x, rel.z); this.photo.pitch = 0.24; this.photo.dist = 6.4;
    this.ui.hideHud(); this.ui.showPhotoBar(true);
    this.carVisual.setInteriorMode(false);
  }
  exitPhoto() {
    if (this.state !== 'photo') return;
    this.ui.showPhotoBar(false);
    this.ui.showHud();
    if (this.photo.returnTo === 'paused') {
      this.state = 'paused'; this.ui.showPause(document.getElementById('pause-stats').textContent || '');
    } else {
      this.state = 'drive'; this.camInit = false;
    }
    this.camInit = false;
  }
  downloadPhoto() {
    try {
      this.renderMain(1 / 60, true);
      const url = this.renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a'); a.href = url; a.download = 'infinity-drift-photo.png'; a.click();
      this.ui.toast(this.ui.L('photoSaved'));
    } catch (e) { console.warn('photo failed', e); }
  }
  toggleDriftMode() {
    if (this.state !== 'drive') return;
    this.driveMode = this.driveMode === 'drift' ? 'free' : 'drift';
    this.driftBanked = 0; this.physics.pendingScore = 0;
    document.getElementById('drift-panel').classList.toggle('hidden', this.driveMode !== 'drift');
    document.getElementById('hud-mode-text').textContent = this.ui.L(this.driveMode === 'drift' ? 'driftMode' : 'drivingMode');
    this.ui.bigMessage(this.ui.L(this.driveMode === 'drift' ? 'driftMode' : 'drivingMode'), 1500);
  }

  // ---- Driving aids -----------------------------------------------------------
  cycleCamera() {
    const modes = ['cockpit', 'hood', 'chase', 'far'];
    this.camMode = modes[(modes.indexOf(this.camMode) + 1) % modes.length];
    this.camInit = false; this.lookYaw = 0; this.lookPitch = 0; this.lookReturn = true;
    if (this.mirror) { this.mirror.frame = 0; this.mirror.force = 2; }
    this.ui.bigMessage(this.ui.L('camera') + ': ' + this.ui.L('camera_' + this.camMode), 1200);
  }
  cycleLights() { this.lights = (this.lights + 1) % 3; this.ui.bigMessage(this.ui.L(this.lights === 0 ? 'lightsOff' : this.lights === 1 ? 'lightsOn' : 'lightsAuto'), 1100); }
  toggleIndicator(dir) {
    if (dir == null) this.indicator = this.indicator === 0 ? 1 : this.indicator === 1 ? -1 : 0;
    else this.indicator = this.indicator === dir ? 0 : dir;
    this.ui.bigMessage(this.ui.L('indicator'), 900);
  }
  toggleHazards() { this.hazards = !this.hazards; this.ui.bigMessage(this.ui.L('hazards'), 900); }
  cycleWipers() { this.wipers = (this.wipers + 1) % 3; this.ui.bigMessage(this.ui.L(this.wipers === 0 ? 'wipersOff' : this.wipers === 1 ? 'wipersLow' : 'wipersHigh'), 1000); }

  // ---- Garage -----------------------------------------------------------------
  openGarage() {
    this.ensureAudio();
    this.garageReturn = this.state === 'paused' ? 'paused' : 'menu';
    this.ui.hidePause(); this.ui.hideMenu();
    this.state = 'garage';
    document.getElementById('garage').classList.remove('hidden');
    this.initGarage();
    this.ui.renderGarage();
    this.garageView.yaw = 0.7; this.garageView.pitch = 0.2; this.garageView.dist = 8.6; this.garageView.idle = 0;
  }
  closeGarage() {
    document.getElementById('garage').classList.add('hidden');
    this.syncMainVehicle();
    this.physics.reset(24, 2.25, 0);
    this.syncCarTransform();
    if (this.garageReturn === 'paused') {
      this.state = 'paused';
      this.ui.showPause(document.getElementById('pause-stats').textContent || '');
    } else {
      this.state = 'menu';
      this.ui.showMenu();
    }
    this.camInit = false;
    this.save();
  }
  initGarage() {
    if (this.garageRenderer) { this.buildGarageCar(); this.resizeGarage(); return; }
    const canvas = document.getElementById('garage-canvas');
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setClearColor(0x000000, 0); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.garageRenderer = r;
    const scene = new THREE.Scene();
    scene.environment = this.scene.environment; scene.environmentIntensity = 1.0;
    const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.garageScene = scene; this.garageCam = cam;
    const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x16304e, 1.5); scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.8); key.position.set(4, 7, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -5; key.shadow.camera.right = 5; key.shadow.camera.top = 5; key.shadow.camera.bottom = -5; key.shadow.bias = -0.0006; scene.add(key);
    const rim = new THREE.DirectionalLight(0x4aa8ff, 3.2); rim.position.set(-6, 3.5, -5); scene.add(rim);
    const fill = new THREE.PointLight(0x4aa8ff, 45, 18, 2); fill.position.set(-3.5, 2.4, 5); scene.add(fill);
    const front = new THREE.PointLight(0xffffff, 28, 14, 2); front.position.set(2.5, 1.8, 5.5); scene.add(front);
    // Stage floor
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5.4, 64), new THREE.MeshStandardMaterial({ color: 0x0a1f3a, roughness: 0.28, metalness: 0.65, envMapIntensity: 0.8 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.0; floor.receiveShadow = true; scene.add(floor);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x3aa6ff, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.022, 8, 96), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; scene.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(4.7, 0.012, 8, 96), ringMat); ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.012; scene.add(ring2);
    // soft backdrop disc gradient
    const bgGeo = new THREE.PlaneGeometry(24, 12); const bgMat = new THREE.ShaderMaterial({
      depthWrite: false, uniforms: {},
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; void main(){ float d = length((vUv - vec2(0.5, 0.42)) * vec2(1.2, 2.0)); vec3 c = mix(vec3(0.045, 0.18, 0.38), vec3(0.01, 0.035, 0.08), smoothstep(0.0, 0.75, d)); gl_FragColor = vec4(c, 1.0); }`,
    });
    const bg = new THREE.Mesh(bgGeo, bgMat); bg.position.set(0, 3.2, -8); scene.add(bg);
    this.buildGarageCar();
    this.resizeGarage();
  }
  buildGarageCar() {
    if (this.garageCar) { this.garageScene.remove(this.garageCar.group); this.garageCar.disposeGroup(this.garageCar.group); }
    const id = this.selectedVehicle;
    this.garageCar = new VehicleVisual(id, this.getParts(id), this.currentQuality());
    this.garageCar.setEnvironment(this.garageScene.environment);
    this.garageCar.setInteriorMode(false);
    this.garageScene.add(this.garageCar.group);
    this.garageCar.setQuality({ ...this.currentQuality(), shadow: this.currentQuality().shadow > 0 || 1024 });
    if (this.garageCar.exterior) {
      this.garageCar.exterior.traverse((o) => { if (o.isMesh && o.name !== 'blobShadow') { o.castShadow = true; } if (o.name === 'blobShadow') o.visible = false; });
    }
    this.garageCar.setInteriorMode(false);
  }
  resizeGarage() {
    if (!this.garageRenderer) return;
    const canvas = document.getElementById('garage-canvas');
    const w = Math.max(2, canvas.clientWidth), h = Math.max(2, canvas.clientHeight);
    const pr = Math.min(devicePixelRatio || 1, 1.5);
    this.garageRenderer.setPixelRatio(pr); this.garageRenderer.setSize(w, h, false);
    this.garageCam.aspect = w / h; this.garageCam.updateProjectionMatrix();
    this.garageSize = { w, h, pr };
  }
  renderGarage(dt) {
    if (!this.garageRenderer) return;
    const canvas = document.getElementById('garage-canvas');
    const w = Math.max(2, canvas.clientWidth), h = Math.max(2, canvas.clientHeight);
    if (!this.garageSize || this.garageSize.w !== w || this.garageSize.h !== h) this.resizeGarage();
    const gv = this.garageView;
    if (!gv.dragging) { gv.idle += dt; if (gv.idle > 1.6) gv.yaw += dt * 0.18; }
    if (this.garageCar) this.garageCar.group.rotation.y = gv.yaw;
    const cam = this.garageCam;
    cam.position.set(0, 1.95 + gv.pitch * 3.2, gv.dist);
    cam.lookAt(0, 0.62, 0);
    cam.fov = 35;
    cam.updateProjectionMatrix();
    this.garageRenderer.render(this.garageScene, cam);
  }
  selectVehicle(id) {
    if (!VEHICLES[id]) return;
    this.selectedVehicle = id;
    this.save();
    this.buildGarageCar();
    this.ui.renderGarage();
  }
  refreshGarage() {
    this.buildGarageCar();
    this.ui.renderGarage();
    this.garageView.idle = 0;
  }
  setPart(key, val) {
    const g = this.garage[this.selectedVehicle]; if (!g || g.parts[key] === val) return;
    g.parts[key] = val;
    this.save(); this.refreshGarage();
  }
  setPaint(color) {
    const g = this.garage[this.selectedVehicle]; if (!g) return;
    g.parts.paint = color; this.save(); this.refreshGarage();
  }
  setTuning(key, val, fromInput = false) {
    const g = this.garage[this.selectedVehicle]; if (!g) return;
    g.tuning[key] = clamp(val, 0, 2); this.saveDebounced();
    if (fromInput) {
      const r = document.querySelector(`#garage-tab-tuning input[data-tune="${key}"]`);
      if (r) {
        const min = parseFloat(r.min), max = parseFloat(r.max); r.style.setProperty('--p', ((val - min) / (max - min)) * 100 + '%');
        const lbl = r.closest('.tune-row')?.querySelector('.part-head span:last-child');
        if (lbl) lbl.textContent = key === 'finalDrive' ? '×' + (+val).toFixed(2) : Math.round(val * 100) + '%';
      }
    }
    this.physics.setup(this.selectedVehicle, this.getParts(this.selectedVehicle), this.getTuning(this.selectedVehicle));
    if (this.garageCar) this.buildGarageCar();
  }
  resetCar() {
    this.garage[this.selectedVehicle] = { parts: defaultParts(this.selectedVehicle), tuning: { ...defaultTuning() } };
    this.save(); this.refreshGarage(); this.ui.toast(this.ui.L('resetToast'));
  }
  resetTuning() {
    this.garage[this.selectedVehicle].tuning = { ...defaultTuning() };
    this.save(); this.refreshGarage();
  }

  // ---- Camera ------------------------------------------------------------------
  setupMirrors() {
    const mk = (w, h) => ({ rt: new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }), cam: new THREE.PerspectiveCamera(24, w / h, 0.3, 260) });
    this.mirror = { center: mk(320, 96), left: mk(128, 96), right: mk(128, 96), frame: 0, force: 2 };
    for (const m of Object.values({ c: this.mirror.center, l: this.mirror.left, r: this.mirror.right })) m.cam.layers.set(0);
    if (this.carVisual) this.carVisual.attachMirrorMaterials(this.mirror.center.rt.texture, this.mirror.left.rt.texture, this.mirror.right.rt.texture);
  }

  updateCamera(dt) {
    const cam = this.camera, p = this.physics, v = this.carVisual, car = this.carVisual.group;
    const roadH = this.carHeading || 0;
    const yawW = roadH + p.yaw;
    if (!this.lookReturn && !this.dragging) this.lookReturn = true;
    if (this.lookReturn) {
      const k = 1 - Math.exp(-dt * 4.8);
      this.lookYaw = lerp(this.lookYaw, 0, k); this.lookPitch = lerp(this.lookPitch, 0, k);
      if (Math.abs(this.lookYaw) < 0.001 && Math.abs(this.lookPitch) < 0.001) { this.lookYaw = 0; this.lookPitch = 0; }
    }
    if (this.state === 'menu') {
      v.setInteriorMode(false);
      const sway = Math.sin(this.elapsed * 0.16) * 0.55;
      const fs = p.s + 5.4 + sway; const bp = this.world.sample(fs, this._menuPt || (this._menuPt = {}));
      const cp = this.carPos;
      if (bp) cam.position.set(bp.x + bp.rx * (-2.4 + sway * 0.7), bp.y + 1.55 + Math.sin(this.elapsed * 0.22) * 0.08, bp.z + bp.rz * (-2.4 + sway * 0.7));
      cam.fov = 46; cam.updateProjectionMatrix();
      cam.lookAt(cp.x, cp.y + 0.62, cp.z);
      return;
    }
    if (this.state === 'photo') {
      v.setInteriorMode(false);
      const cp = this.carPos; const ph = this.photo;
      const cy = Math.cos(ph.pitch) * ph.dist;
      cam.position.set(cp.x + Math.sin(roadH + ph.yaw) * cy, cp.y + 0.55 + Math.sin(ph.pitch) * ph.dist, cp.z + Math.cos(roadH + ph.yaw) * cy);
      cam.fov = 42; cam.updateProjectionMatrix(); cam.lookAt(cp.x, cp.y + 0.62, cp.z);
      return;
    }
    const speedNorm = clamp(p.speed / 75, 0, 1);
    const mode = this.camMode;
    document.getElementById('hud').classList.toggle('cockpit', mode === 'cockpit');
    if (mode === 'cockpit') {
      v.setInteriorMode(true);
      const vd = VEHICLES[this.vehicleId || this.selectedVehicle];
      const eye = this._vec.set(-0.31, vd.eyeHeight, vd.eyeZ);
      car.localToWorld(eye);
      cam.position.copy(eye);
      const pitchBase = -0.055 - (this.roadSlope || 0) * 0.55 + this.lookPitch;
      const yaw = roadH + p.yaw + this.lookYaw;
      const cp = Math.cos(pitchBase);
      cam.lookAt(eye.x + Math.sin(yaw) * cp * 10, eye.y + Math.sin(pitchBase) * 10, eye.z + Math.cos(yaw) * cp * 10);
      cam.fov = 69 + speedNorm * 5 + (this.nitroActive > 0.1 ? 3 : 0);
      cam.near = 0.035;
      cam.updateProjectionMatrix();
      this.camInit = true;
      return;
    }
    v.setInteriorMode(false);
    cam.near = 0.08;
    if (mode === 'hood') {
      const vd = VEHICLES[this.selectedVehicle];
      const hp = this._vec.set(0, vd.height + 0.27, vd.length * 0.2);
      car.localToWorld(hp);
      cam.position.copy(hp);
      const pitchBase = -0.04 - (this.roadSlope || 0) * 0.6 + this.lookPitch;
      const yaw = roadH + p.yaw + this.lookYaw; const cp = Math.cos(pitchBase);
      cam.lookAt(hp.x + Math.sin(yaw) * cp * 10, hp.y + Math.sin(pitchBase) * 10, hp.z + Math.cos(yaw) * cp * 10);
      cam.fov = 66 + speedNorm * 6; cam.updateProjectionMatrix(); this.camInit = true;
      return;
    }
    // Chase / far
    const far = mode === 'far';
    const portraitK = clamp(1.0 / Math.max(0.35, cam.aspect), 1, 1.7);
    const dist = (far ? 9.8 : 6.2) * portraitK; const height = (far ? 3.35 : 2.05) * (0.75 + 0.25 * portraitK);
    const followYaw = roadH + p.yaw * 0.62 + this.lookYaw;
    const cp = this.carPos;
    const ph = clamp(this.lookPitch, -0.45, 0.55);
    const tx = cp.x - Math.sin(followYaw) * dist * Math.cos(ph);
    const tz = cp.z - Math.cos(followYaw) * dist * Math.cos(ph);
    const ty = cp.y + height + Math.sin(ph) * dist + (this.roadSlope || 0) * 0.5;
    const targetX = cp.x + Math.sin(roadH + p.yaw) * 2.2, targetY = cp.y + 0.95, targetZ = cp.z + Math.cos(roadH + p.yaw) * 2.2;
    if (!this.camInit) {
      cam.position.set(tx, ty, tz); this._camT = new THREE.Vector3(targetX, targetY, targetZ); this.camInit = true;
    } else {
      const k = 1 - Math.exp(-dt * 7.5);
      cam.position.x = lerp(cam.position.x, tx, k); cam.position.y = lerp(cam.position.y, ty, k); cam.position.z = lerp(cam.position.z, tz, k);
      this._camT = this._camT || new THREE.Vector3(targetX, targetY, targetZ);
      this._camT.x = lerp(this._camT.x, targetX, 1 - Math.exp(-dt * 9));
      this._camT.y = lerp(this._camT.y, targetY, 1 - Math.exp(-dt * 9));
      this._camT.z = lerp(this._camT.z, targetZ, 1 - Math.exp(-dt * 9));
    }
    cam.lookAt(this._camT);
    cam.fov = (far ? 58 : 63) + speedNorm * 7 + (this.nitroActive > 0.1 ? 2.5 : 0);
    cam.updateProjectionMatrix();
  }

  // ---- Input assembly and simulation -------------------------------------------
  readGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) return null;
    const dz = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);
    return {
      steer: dz(gp.axes[0] || 0), throttle: gp.buttons[7]?.value || 0, brake: gp.buttons[6]?.value || 0,
      handbrake: !!(gp.buttons[0]?.pressed || gp.buttons[1]?.pressed), nitro: !!gp.buttons[2]?.pressed,
      shiftUp: gp.buttons[5]?.pressed, shiftDown: gp.buttons[4]?.pressed, start: gp.buttons[9]?.pressed,
    };
  }

  buildInput(dt) {
    let throttle = 0, brake = 0, steer = 0, handbrake = false, nitro = false, horn = false, clutch = false;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) throttle = 1;
    if (k.has('KeyS') || k.has('ArrowDown')) brake = 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) steer -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) steer += 1;
    if (k.has('Space')) handbrake = true;
    if (k.has('KeyN')) nitro = true;
    if (k.has('KeyZ')) clutch = true;
    if (k.has('KeyH')) horn = true;
    const mode = this.settings.controlMode;
    const touchAllowed = mode === 'auto' || mode === 'touch';
    if (touchAllowed) {
      const t = this.touch;
      if (t.left) steer -= 1; if (t.right) steer += 1;
      if (t.gas) throttle = 1; if (t.brake) brake = 1;
      if (t.handbrake) handbrake = true; if (t.nitro) nitro = true; if (t.horn) horn = true;
    }
    if ((mode === 'tilt' || (mode === 'auto' && this.tiltEnabled)) && this.tiltEnabled) steer += this.tiltValue * (this.settings.tiltSens || 1);
    // Using tilt steering should not double-count touch steering; touch tilt users can still use pedals.
    if (mode === 'tilt' && this.tiltEnabled) { const t = this.touch; if (t.gas) throttle = 1; if (t.brake) brake = 1; if (t.handbrake) handbrake = true; if (t.nitro) nitro = true; }
    const gp = this.readGamepad();
    if (gp) {
      steer += gp.steer; throttle = Math.max(throttle, gp.throttle); brake = Math.max(brake, gp.brake);
      handbrake = handbrake || gp.handbrake; nitro = nitro || gp.nitro;
      if (gp.shiftUp) { if (this._gpUp !== true) this.physics.requestShift(1); this._gpUp = true; } else this._gpUp = false;
      if (gp.shiftDown) { if (this._gpDn !== true) this.physics.requestShift(-1); this._gpDn = true; } else this._gpDn = false;
      if (gp.start) { if (this._gpStart !== true) { this.pause(); } this._gpStart = true; } else this._gpStart = false;
    }
    if (horn) horn = true; else horn = this.input.horn || this.touch.horn;
    steer = clamp(steer * (this.settings.steeringSens || 1), -1, 1);
    return { throttle, brake, steer, handbrake, nitro, horn, clutch };
  }

  stepDrive(dt) {
    const p = this.physics;
    const inp = this.buildInput(dt);
    this.inputBraking = inp.brake > 0.05;
    // Nitro bar.
    const wantNitro = inp.nitro && this.nitroFuel > 0.015 && (p.throttleSm > 0.1 || inp.throttle > 0.1) && !p.isReverse;
    if (wantNitro) this.nitroFuel = Math.max(0, this.nitroFuel - dt * 0.26);
    else this.nitroFuel = Math.min(1, this.nitroFuel + dt * 0.075);
    this.nitroActive = lerp(this.nitroActive, wantNitro ? 1 : 0, 1 - Math.exp(-dt * 9));
    inp.nitro = wantNitro; inp.nitroFuel = this.nitroFuel;

    // Hold brake at a standstill to back up in automatic cars.
    if (p.autoBox) {
      if (inp.brake > 0.5 && p.speed < 1.0 && !p.reverseReq && inp.throttle < 0.1) this._revHold = (this._revHold || 0) + dt;
      else this._revHold = 0;
      if (this._revHold > 0.85) { p.requestShift(-1); this._revHold = 0; }
    }
    const pt = this.world.sample(p.s, this._simPt || (this._simPt = {}));
    if (!pt) { this.physics.vx *= 0.9; return; }
    const surface = this.world.roadSurfaceAt(p.s);
    const env = { surface, grip: this.world.surfaceGrip(surface), limit: 3.84, slope: pt.slope || 0, minS: this.world.minS() + 1 };
    p.update(dt, inp, env);
    // Guardrail sparks only on stretches that actually have a rail.
    if (p.onWall && p.speed > 5) {
      const ch = this.world.road.chunks.get(Math.floor(p.s / 96));
      const hasRail = ch && (p.onWallSide > 0 ? ch.guardR : ch.guardL);
      if (hasRail) { this.sparkAcc += dt * (10 + p.speed * 0.9); while (this.sparkAcc >= 1) { this.sparkAcc -= 1; this.emitSparks(p.onWallSide, 2); } }
    }
    // Never drive past what has been generated.
    const maxS = this.world.maxBuiltS() - 12;
    if (p.s > maxS) { p.s = maxS; p.vx = Math.min(0, p.vx); }
    const minS = this.world.minS() + 1;
    if (p.s < minS) { p.s = minS; p.vx = Math.max(0, p.vx); }
    this.input.horn = inp.horn;
    const ev = p.events;
    if (ev.blowOff) this.audio.blowOff();
    if (ev.backfire) this.audio.backfire();
    if (ev.impact > 1.8) { this.audio.thud(clamp(ev.impact / 9, 0.25, 1)); if (ev.impact > 4) this.ui.bigMessage(this.ui.L('clash'), 800); }
    // Traffic soft collisions.
    if (this.world.lastTrafficCollision && this.world.lastTrafficCollision.t > (this._lastTrafficHeard || -1)) {
      this._lastTrafficHeard = this.world.lastTrafficCollision.t;
      this.audio.thud(clamp(this.world.lastTrafficCollision.impact / 20, 0.2, 0.7));
    }
    if (this.driveMode === 'drift') {
      if (ev.banked) {
        this.driftBanked += ev.bankedScore;
        if (this.driftBanked > this.bestDrift) { this.bestDrift = this.driftBanked; this.save(); }
        this.ui.bankFlash('+' + formatNumber(ev.bankedScore, this.settings.lang));
        this.audio.chime();
      } else if (ev.lost) {
        this.ui.bankFlash(this.ui.L('comboLost'));
      }
    }
    p.roadHeading = pt.h;
    this.syncCarTransform();
  }

  initSparks() {
    const N = 90; this.sparkMax = N; this.sparkData = [];
    for (let i = 0; i < N; i++) this.sparkData.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const mat = new THREE.PointsMaterial({ map: this.world.tex.dot, color: 0xffb24a, size: 0.2, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true });
    this.sparks = new THREE.Points(geo, mat); this.sparks.frustumCulled = false; this.sparks.visible = false; this.scene.add(this.sparks);
    this.sparkCursor = 0; this.sparkAcc = 0;
  }
  emitSparks(side, count = 4) {
    if (!this.sparks) return;
    const cp = this.carPos, p = this.physics;
    const h = this.carHeading + p.yaw;
    // contact point on the guardrail side
    const rx = Math.cos(h), rz = -Math.sin(h);
    const bx = cp.x + rx * side * 1.05, bz = cp.z + rz * side * 1.05, by = cp.y + 0.45;
    const fx = Math.sin(h), fz = Math.cos(h);
    for (let i = 0; i < count; i++) {
      const d = this.sparkData[this.sparkCursor]; this.sparkCursor = (this.sparkCursor + 1) % this.sparkMax;
      d.x = bx + (Math.random() - 0.5) * 0.3; d.y = by + Math.random() * 0.25; d.z = bz + (Math.random() - 0.5) * 0.3;
      const sp = 2.5 + Math.random() * 5 + Math.abs(p.vx) * 0.12;
      d.vx = -fx * sp * 0.55 + rx * side * (0.6 + Math.random() * 1.8) + (Math.random() - 0.5) * 1.5;
      d.vy = 1.2 + Math.random() * 2.6;
      d.vz = -fz * sp * 0.55 + rz * side * (0.6 + Math.random() * 1.8) + (Math.random() - 0.5) * 1.5;
      d.life = 0.25 + Math.random() * 0.35;
    }
  }
  updateSparks(dt) {
    if (!this.sparks) return;
    const arr = this.sparks.geometry.attributes.position.array; let any = false;
    for (let i = 0; i < this.sparkMax; i++) {
      const d = this.sparkData[i];
      if (d.life > 0) {
        d.life -= dt; d.vy -= 11 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        if (d.y < this.carPos.y + 0.03) { d.y = this.carPos.y + 0.03; d.vy *= -0.3; d.vx *= 0.6; d.vz *= 0.6; }
        arr[i * 3] = d.x; arr[i * 3 + 1] = d.y; arr[i * 3 + 2] = d.z; any = true;
      } else { arr[i * 3 + 1] = -999; }
    }
    this.sparks.visible = any; this.sparks.geometry.attributes.position.needsUpdate = true;
  }

  updateVisualAndAudio(dt) {
    const p = this.physics;
    const w = this.world.weather;
    const lightsOn = this.lights === 1 || (this.lights === 2 && this.autoLightsOn);
    this.currentLightsOn = lightsOn;
    const rainish = Math.max(w.rain, w.storm * 0.8);
    const wiperLevel = this.wipers || (rainish > 0.35 ? 1 : 0);
    this.blinkPhase = (this.elapsed % 0.9) < 0.46;
    this.wiperPhase = (this.elapsed * (wiperLevel === 2 ? 1.7 : 1.0)) % 1;
    const driving = this.state === 'drive';
    const vstate = {
      headlights: lightsOn, braking: driving && this.inputBraking, hazards: this.hazards, blink: false, blinkPhase: this.blinkPhase,
      indicator: this.indicator, nitro: this.nitroActive, wipers: wiperLevel, wiperPhase: this.wiperPhase, fps: this.fps,
    };
    if (this.carVisual) this.carVisual.update(dt, p, vstate);
    this.world.headlights = lightsOn ? 1 : 0;
    // Audio update
    if (this.audio.ready) {
      const slip = Math.max(0, Math.abs(p.slipR || 0) - 0.12) * 2.2 + Math.max(0, Math.abs(p.slipF || 0) - 0.14) * 1.2;
      const speedN = clamp(p.speed / 6, 0, 1);
      this.audio.update(dt, {
        vehicleId: this.selectedVehicle, rpm: p.rpm, rpmNorm: p.rpmNorm, throttle: p.throttleSm, boost: p.boost,
        slip: clamp(slip, 0, 1.2) * speedN, wheelspin: p.wheelspin * speedN, scrape: driving ? (p.events.scrape || 0) : 0,
        speed: p.speed, nitro: this.nitroActive, horn: this.input.horn && driving, rain: w.rain + w.storm * 0.6, snow: w.snow, wind: w.wind,
        dayF: this.world.dayF ?? 1, paused: this.state === 'paused' || this.state === 'garage', offroad: this.currentSurface === 'dirt' ? 1 : 0,
      });
    }
  }

  // ---- Per-frame environment step ------------------------------------------------
  updateWorld(dt) {
    this.world.update(dt, {
      camera: this.camera, renderer: this.renderer, car: this.carVisual.group, physics: this.physics, quality: this.quality, hour: this.hours,
    });
    this.scene.environmentIntensity = 0.32 + (this.world.dayF ?? 1) * 0.68;
    this.autoLightsOn = (this.world.dayF ?? 1) < 0.42 || this.world.weather.cloud > 0.72 || this.world.weather.fog > 0.004;
  }

  // ---- Rendering -----------------------------------------------------------------
  renderMirrors(dt) {
    if (!this.mirror || !this.carVisual) return;
    const v = VEHICLES[this.selectedVehicle], car = this.carVisual.group;
    const r = this.carVisual;
    // Center rear view: camera sits at the rear of the car looking back.
    const setups = [
      ['center', [0, v.eyeHeight + 0.3, -v.length / 2 + 0.15], [0, v.eyeHeight - 0.15, -v.length / 2 - 12], 20],
      ['left', [-(v.width / 2 + 0.15), v.eyeHeight + 0.05, v.eyeZ + 0.08], [-(v.width / 2 + 1.3), v.eyeHeight - 0.45, v.eyeZ - 10], 25],
      ['right', [(v.width / 2 + 0.15), v.eyeHeight + 0.05, v.eyeZ + 0.08], [(v.width / 2 + 1.3), v.eyeHeight - 0.45, v.eyeZ - 10], 25],
    ];
    const prevTarget = this.renderer.getRenderTarget();
    for (const [key, lp, lt, fov] of setups) {
      const m = this.mirror[key]; const cam = m.cam;
      cam.fov = fov; cam.updateProjectionMatrix();
      const wp = this._vec.set(lp[0], lp[1], lp[2]); car.localToWorld(wp);
      const wt = this._vec2.set(lt[0], lt[1], lt[2]); car.localToWorld(wt);
      cam.position.copy(wp); cam.up.set(0, 1, 0); cam.lookAt(wt);
      cam.updateMatrixWorld(true);
      this.renderer.setRenderTarget(m.rt);
      this.renderer.clear();
      this.renderer.render(this.scene, cam);
    }
    this.renderer.setRenderTarget(prevTarget);
  }

  renderMain(dt, forceNow = false) {
    const q = this.quality;
    const cockpit = this.camMode === 'cockpit' && (this.state === 'drive' || this.state === 'paused') && !forceNow ? true : (this.camMode === 'cockpit' && this.state === 'paused');
    // We decide interior mode from the camera logic in updateCamera via state; here just mirror if cockpit is active.
    const inCockpit = this.carVisual.cockpit;
    const frame = this.frame;
    if (inCockpit && this.carVisual) {
      // Mirror cameras need the exterior body, which is hidden in cockpit view.
      this.carVisual.setInteriorMode(false);
      this.mirror.frame++;
      const rate = Math.max(1, q.mirrorRate || 2);
      if (this.mirror.force > 0 || this.mirror.frame % rate === 0) { this.renderMirrors(dt); if (this.mirror.force > 0) this.mirror.force--; }
      if (q.wetReflect && frame % 3 === 0) this.world.renderReflection(this.camera, this.carVisual.group);
      this.carVisual.setInteriorMode(true);
    } else if (q.wetReflect && frame % 3 === 0 && (this.state === 'drive' || this.state === 'paused')) {
      this.world.renderReflection(this.camera, this.carVisual.group);
    }
    // Lower-rate shadow updates keep frame time stable.
    if (q.shadow > 0) {
      const rate = q.shadowSize >= 2048 ? 2 : 3;
      this.renderer.shadowMap.needsUpdate = forceNow || (frame % rate === 0);
    }
    if (this.blurPass) this.blurPass.uniforms.uStrength.value = clamp((this.physics.speed - 16) / 65, 0, 1) * (this.nitroActive > 0.1 ? 1.35 : 1);
    if (this.useComposer && this.composer) {
      this.composer.render(dt);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  // ---- Adaptive resolution ---------------------------------------------------------
  adaptQuality(dt) {
    const url = new URLSearchParams(location.search);
    if (url.has('adapt') && url.get('adapt') === '0') return;
    const ms = dt * 1000;
    this.ftAvg = this.ftAvg * 0.9 + ms * 0.1;
    this.fps = 1000 / Math.max(1, this.ftAvg);
    const now = performance.now();
    if (this.ftAvg > 22.5) {
      this.badTime += dt; this.goodTime = 0;
    } else if (this.ftAvg < 13.2) {
      this.goodTime += dt; this.badTime = Math.max(0, this.badTime - dt * 0.6);
    } else { this.badTime = Math.max(0, this.badTime - dt * 0.3); this.goodTime = 0; }
    if (this.badTime > 0.75 && this.dynScale > 0.55 && now > this.adaptCooldown) {
      this.dynScale = Math.max(0.55, this.dynScale * 0.86);
      this.badTime = 0; this.goodTime = 0; this.adaptCooldown = now + 2200; this.adaptEvents++;
      this.resize();
    } else if (this.goodTime > 5.0 && this.dynScale < 1 && now > this.adaptCooldown) {
      this.dynScale = Math.min(1, this.dynScale * 1.05);
      this.goodTime = 0; this.adaptCooldown = now + 3500;
      this.resize();
    }
  }

  // ---- Main loop -------------------------------------------------------------------
  loop(now) {
    requestAnimationFrame(this.loop);
    if (!this.ready) return;
    let dt = (now - this.lastNow) / 1000; this.lastNow = now;
    if (!(dt > 0)) dt = 1 / 60;
    dt = Math.min(dt, 0.05);
    if (document.hidden) return;
    this.frame++; this.elapsed += dt;

    if (this.state === 'garage') {
      if (!this._lastGarageNow) this._lastGarageNow = now;
      const gdt = Math.min(0.05, (now - this._lastGarageNow) / 1000 || dt); this._lastGarageNow = now;
      this.renderGarage(gdt);
      return;
    }
    this._lastGarageNow = 0;

    // Clock: menu, drive and photo (frozen while paused).
    if ((this.state === 'drive' || this.state === 'menu') && this.settings.timeFlow > 0) {
      this.hours = (this.hours + dt * (24 / 420) * this.settings.timeFlow) % 24;
    }

    if (this.state === 'drive') {
      this.stepDrive(dt);
      this.ui.updateHud(dt);
    } else if (this.state === 'menu') {
      // Idle car, engine off; keep it sitting still.
      this.physics.vx = 0; this.physics.vy = 0; this.physics.yawRate = 0; this.physics.throttleSm *= 0.9;
      this.physics.smoothed = null;
    } else if (this.state === 'paused' || this.state === 'photo') {
      this.physics.vx *= 0.0; this.physics.vy *= 0.0; this.physics.throttleSm *= 0.8;
    }
    this.syncCarTransform();
    this.updateVisualAndAudio(dt);
    this.updateCamera(dt);
    this.updateWorld(dt);
    this.updateSparks(dt);
    if (this.state === 'drive' && this.quality.fog !== undefined) { /* road uniforms are updated inside world */ }
    this.renderMain(dt);
    this.adaptQuality(dt);
    if (this.frame % 20 === 0) { this.fpsLabel = Math.round(this.fps) + ' FPS · ' + Math.round(this.quality.renderScale * 100 * this.dynScale) + '% · ' + this.world.chunkObjects.size + ' chunks'; if (this.ui && this.settingsTab === 'general' && !document.getElementById('settings').classList.contains('hidden')) { const ge = document.querySelector('#stab-general .setting-desc:last-child'); if (ge) ge.textContent = this.fpsLabel; } }
  }

  // ---- Debug/testing helpers ---------------------------------------------------------
  debugDrive(distanceM, opts = {}) {
    // Fast deterministic simulation for streaming tests: no rendering, synchronous.
    const p = this.physics; const dt = 1 / 60; let steps = 0; const startS = p.s;
    const wasState = this.state; this.state = 'drive'; this.driveMode = 'free';
    const snapshots = []; const biomes = new Set(); const hashes = new Set(); let maxChunks = 0, minChunks = 999;
    while (p.s - startS < distanceM && steps < 60 * 60 * 8) {
      const pt = this.world.sample(p.s) || {};
      const surface = this.world.roadSurfaceAt(p.s);
      const inp = { throttle: opts.throttle ?? 0.82, brake: 0, steer: opts.steer ?? 0, handbrake: false, nitro: opts.nitro ?? false, clutch: false, nitroFuel: this.nitroFuel };
      if (inp.nitro) this.nitroFuel = Math.max(0, this.nitroFuel - dt * 0.26); else this.nitroFuel = Math.min(1, this.nitroFuel + dt * 0.075);
      p.update(dt, inp, { surface, grip: this.world.surfaceGrip(surface), limit: 3.84, slope: pt.slope || 0 });
      this.world.ensureAround(p.s, false);
      this.world._buildPending(9999, Infinity);
      this.world.updateWeather(dt, { surface });
      steps++;
      if (steps % 120 === 0) {
        snapshots.push({ s: Math.round(p.s), chunks: this.world.chunkObjects.size, pending: this.world.pending.length });
        maxChunks = Math.max(maxChunks, this.world.chunkObjects.size); minChunks = Math.min(minChunks, this.world.chunkObjects.size);
        biomes.add(this.world.biomeAt(p.s));
        const c = this.world.road.chunks.get(Math.floor(p.s / 96));
        if (c) { const q = c.samples[SEG_HALF]; hashes.add(`${q.x.toFixed(2)},${q.z.toFixed(2)},${q.h.toFixed(4)},${q.curv.toFixed(5)},${q.y.toFixed(2)}`); }
      }
    }
    this.state = wasState;
    const mem = { geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures };
    return { steps, s: p.s, distance: p.s - startS, chunks: this.world.chunkObjects.size, pending: this.world.pending.length, removed: this.world.removedChunks || 0, generated: this.world.road.state.chunkCount, snapshots, mem, stats: this.world.stats(), biomes: Array.from(biomes), hashes: hashes.size, maxChunks, minChunks };
  }
}

const app = new App();
app.boot().catch((e) => {
  console.error('Boot failed', e);
  const ls = document.getElementById('loading-screen'); if (ls) ls.classList.add('hidden');
  const f = document.getElementById('fatal'); if (f) { f.classList.remove('hidden'); document.getElementById('fatal-text').textContent = String(e && e.message || e); }
});

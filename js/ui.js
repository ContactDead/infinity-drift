// DOM interface: bilingual menu, HUD, settings, garage editor and modals.
import {
  I18N, t, pick, formatNumber, VEHICLES, VEHICLE_LIST, CAR_OPTIONS, PART_ORDER, PRESET_ORDER, PRESET_LABEL,
  GRAPHICS_LABEL, WEATHER_STATES, computeMods, defaultParts, isRTL,
} from './config.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(app) {
    this.app = app;
    this.toastTimer = null;
    this.bigMsgTimer = null;
    this.speedDisplay = 0;
    this.textTimer = 0;
    this.mapTimer = 0;
    this.garageTab = 'parts';
    this.settingsTab = 'graphics';
    this.bound = false;
  }

  L(key) { return t(this.app.settings.lang, key); }

  init() {
    this.bindStatic();
    this.applyI18n();
    this.renderSettings();
    this.renderGarage();
  }

  bindStatic() {
    if (this.bound) return; this.bound = true;
    const app = this.app;
    const click = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', (e) => { e.preventDefault(); app.ensureAudio(); app.audio.click(); fn(e); }); };
    click('btn-play', () => app.startDrive('free'));
    click('btn-drift', () => app.startDrive('drift'));
    click('btn-garage', () => app.openGarage());
    click('btn-settings', () => this.openSettings('graphics'));
    click('btn-about', () => this.showModal('about'));
    click('menu-install-btn', () => this.showModal('install'));
    click('menu-lang-btn', () => app.setLanguage(app.settings.lang === 'fa' ? 'en' : 'fa'));
    click('btn-pause', () => app.pause());
    click('pause-resume', () => app.resume());
    click('pause-restart', () => app.restart());
    click('pause-photo', () => app.enterPhoto());
    click('pause-garage', () => app.openGarage());
    click('pause-settings', () => this.openSettings('graphics'));
    click('pause-menu', () => app.backToMenu());
    click('btn-camera', () => app.cycleCamera());
    click('btn-lights', () => app.cycleLights());
    click('btn-indicator', () => app.toggleIndicator(1));
    click('btn-hazard', () => app.toggleHazards());
    click('btn-horn', () => {});
    click('btn-wipers', () => app.cycleWipers());
    click('btn-drift-toggle', () => app.toggleDriftMode());
    click('photo-exit', () => app.exitPhoto());
    click('photo-download', () => app.downloadPhoto());
    click('garage-close', () => app.closeGarage());
    click('garage-reset', () => app.resetCar());
    click('install-now', () => app.installApp());

    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { app.audio.click(); this.closeModal(b.dataset.close); }));

    // Horn: press & hold.
    const hornBtn = $('btn-horn');
    if (hornBtn) {
      const down = (e) => { e.preventDefault(); app.ensureAudio(); app.input.horn = true; hornBtn.classList.add('on'); };
      const up = (e) => { app.input.horn = false; hornBtn.classList.remove('on'); };
      hornBtn.addEventListener('pointerdown', down); hornBtn.addEventListener('pointerup', up); hornBtn.addEventListener('pointercancel', up); hornBtn.addEventListener('pointerleave', up);
    }

    $('settings-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-stab]'); if (!b) return; app.audio.click(); this.settingsTab = b.dataset.stab; this.renderSettings(); });
    $('garage-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-gtab]'); if (!b) return; app.audio.click(); this.garageTab = b.dataset.gtab; this.renderGarageTab(); });
    $('vehicle-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-vid]'); if (!b) return; app.audio.click(); app.selectVehicle(b.dataset.vid); });

    // Close modal when clicking the dark backdrop.
    for (const id of ['settings', 'about', 'install']) {
      const m = $(id); if (!m) continue;
      m.addEventListener('pointerdown', (e) => { if (e.target === m) this.closeModal(id); });
    }
    // HUD quick listeners for dynamic garage/settings elements.
    $('garage-tab-parts').addEventListener('click', (e) => { const b = e.target.closest('[data-part]'); if (!b) return; app.audio.click(); app.setPart(b.dataset.part, b.dataset.val); });
    $('garage-tab-paint').addEventListener('click', (e) => { const b = e.target.closest('[data-paint]'); if (b) { app.audio.click(); app.setPaint(b.dataset.paint); return; } const f = e.target.closest('[data-finish]'); if (f) { app.audio.click(); app.setPart('finish', f.dataset.finish); } });
    $('garage-tab-tuning').addEventListener('input', (e) => { const r = e.target.closest('[data-tune]'); if (r) app.setTuning(r.dataset.tune, parseFloat(r.value), true); });
    $('stab-graphics').addEventListener('click', (e) => this.onSettingsClick(e));
    $('stab-graphics').addEventListener('input', (e) => this.onSettingsInput(e));
    $('stab-controls').addEventListener('click', (e) => this.onSettingsClick(e));
    $('stab-controls').addEventListener('input', (e) => this.onSettingsInput(e));
    $('stab-audio').addEventListener('input', (e) => this.onSettingsInput(e));
    $('stab-audio').addEventListener('click', (e) => this.onSettingsClick(e));
    $('stab-general').addEventListener('click', (e) => this.onSettingsClick(e));
    $('stab-general').addEventListener('input', (e) => this.onSettingsInput(e));

    // Modal tab clicks inside garage.
    $('garage-tab-tuning').addEventListener('click', (e) => { const b = e.target.closest('[data-reset-tuning]'); if (b) app.resetTuning(); });
  }

  // ---- i18n ----------------------------------------------------------------
  applyI18n() {
    const lang = this.app.settings.lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = isRTL(lang) ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = this.L(el.dataset.i18n); });
    const lb = $('menu-lang-btn'); if (lb) lb.textContent = lang === 'fa' ? 'EN | English' : 'فا | فارسی';
    document.title = lang === 'fa' ? 'دریفت بی‌نهایت | Infinity Drift' : 'Infinity Drift | دریفت بی‌نهایت';
    $('loading-text') && ($('loading-text').textContent = this.L('loading'));
    this.applyI18nExtras();
  }

  applyI18nExtras() {
    const lang = this.app.settings.lang;
    const set = (id, key) => { const el = $(id); if (el) el.textContent = this.L(key); };
    set('hud-mode-text', this.app.driveMode === 'drift' ? 'driftMode' : 'drivingMode');
    $('touch-left')?.setAttribute('aria-label', this.L('steerL'));
    $('touch-right')?.setAttribute('aria-label', this.L('steerR'));
    this.renderSettings();
    this.renderGarage();
  }

  // ---- Modals --------------------------------------------------------------
  showModal(name) { const el = $(name); if (el) el.classList.remove('hidden'); }
  closeModal(name) {
    const el = $(name); if (el) el.classList.add('hidden');
    if (name === 'install') {
      this.app.settings.installSeen = true;
      this.app.save();
    }
  }
  openSettings(tab) {
    this.settingsTab = tab || this.settingsTab || 'graphics';
    this.renderSettings();
    this.showModal('settings');
  }
  hideSettings() { $('settings').classList.add('hidden'); }

  showInstall(first = false) {
    const lang = this.app.settings.lang;
    $('install-welcome').textContent = first ? this.L('firstText') : this.L('welcomeInstall') || this.L('firstText');
    $('install-welcome').style.display = 'block';
    this.updateInstallStatus();
    this.showModal('install');
  }
  updateInstallStatus() {
    const st = $('install-status');
    if (!st) return;
    const a = this.app;
    if (a.standalone) st.textContent = this.L('installed');
    else if (a.deferredPrompt) st.textContent = this.L('installReady');
    else st.textContent = this.L('installUnavailable');
  }

  toast(msg) {
    const wrap = $('toast-wrap'); const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
    wrap.appendChild(d); setTimeout(() => d.remove(), 2900);
  }
  bigMessage(text, ms = 1700) {
    const el = $('hud-big-msg'); if (!el) return; el.textContent = text; el.classList.add('show');
    clearTimeout(this.bigMsgTimer); this.bigMsgTimer = setTimeout(() => el.classList.remove('show'), ms);
  }
  bankFlash(text) {
    const el = $('drift-bank'); if (!el) return; el.textContent = text; el.classList.add('show');
    clearTimeout(this.bankTimer); this.bankTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }

  // ---- HUD visibility -------------------------------------------------------
  showMenu() { $('menu').classList.remove('hidden'); $('hud').classList.add('hidden'); $('photo-bar').classList.add('hidden'); this.updateHeroBest(); }
  hideMenu() { $('menu').classList.add('hidden'); }
  showHud() { $('hud').classList.remove('hidden'); $('photo-bar').classList.add('hidden'); }
  hideHud() { $('hud').classList.add('hidden'); }
  showPause(statsLine) {
    $('pause-stats').textContent = statsLine || '';
    $('pause').classList.remove('hidden');
  }
  hidePause() { $('pause').classList.add('hidden'); }
  showPhotoBar(on) { $('photo-bar').classList.toggle('hidden', !on); }
  updateHeroBest() {
    const el = $('hero-best'); if (!el) return;
    const best = Math.round(this.app.bestDrift || 0);
    if (best > 0) {
      el.innerHTML = `<span>✦</span><span>${this.L('bestScore')}: <b>${formatNumber(best, this.app.settings.lang)}</b></span>`;
    } else { el.innerHTML = `<span>✦</span><span>${this.L('sub')}</span>`; }
  }

  // ---- Settings rendering ---------------------------------------------------
  renderSettings() {
    const app = this.app, s = app.settings, lang = s.lang, L = (k) => t(lang, k);
    document.querySelectorAll('.s-tab').forEach((b) => b.classList.toggle('active', b.dataset.stab === this.settingsTab));
    for (const k of ['graphics', 'controls', 'audio', 'general']) $('stab-' + k).classList.toggle('hidden', k !== this.settingsTab);
    const preset = app.basePreset;
    const q = app.currentQuality();
    const g = $('stab-graphics');
    const gfxKeys = Object.keys(GRAPHICS_LABEL);
    const autoNote = this.L('dirAutoHint');
    let html = '';
    html += `<div class="section-title">${L('quality')}</div><div class="quality-cards">`;
    for (const p of PRESET_ORDER) html += `<button class="q-card ${p === preset ? 'active' : ''}" data-quality="${p}">${pick(lang, PRESET_LABEL[p])}</button>`;
    html += `</div><div class="setting-desc" style="margin:0 2px 8px">${L('effectsHint')}</div>`;
    html += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('renderScale')}</div><div class="setting-desc">${Math.round((q.renderScale) * 100)}%</div></div><div class="setting-control"><input type="range" min="0.5" max="1.25" step="0.05" value="${q.renderScale}" data-set="renderScale" style="--p:${((q.renderScale - 0.5) / 0.75) * 100}%"></div></div>`;
    html += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('pixelRatio')}</div><div class="setting-desc">${q.pixelRatioCap.toFixed(2)}×</div></div><div class="setting-control"><input type="range" min="0.75" max="2" step="0.05" value="${q.pixelRatioCap}" data-set="pixelRatioCap" style="--p:${((q.pixelRatioCap - 0.75) / 1.25) * 100}%"></div></div>`;
    html += `<div class="section-title">${L('time')} & ${L('weather')}</div>`;
    html += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('timeOfDay')}</div><div class="setting-desc">${this.clock(app.hours)}</div></div><div class="setting-control"><input type="range" min="0" max="24" step="0.5" value="${app.hours}" data-set="timeOfDay" style="--p:${(app.hours / 24) * 100}%"></div></div>`;
    html += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('timeFlow')}</div><div class="setting-desc">×${(+s.timeFlow).toFixed(2)}</div></div><div class="setting-control"><input type="range" min="0" max="4" step="0.25" value="${s.timeFlow}" data-set="timeFlow" style="--p:${(s.timeFlow / 4) * 100}%"></div></div>`;
    html += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('weather')}</div></div><div class="setting-control"><div class="segmented">`;
    for (const w of ['auto', ...WEATHER_STATES]) html += `<button class="${s.weather === w ? 'active' : ''}" data-set-weather="${w}">${w === 'auto' ? L('weatherAuto') : L('weather' + w[0].toUpperCase() + w.slice(1))}</button>`;
    html += `</div></div></div>`;
    html += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('traffic')}</div></div><div class="setting-control"><div class="segmented">`;
    for (const tr of ['off', 'light', 'normal']) html += `<button class="${s.traffic === tr ? 'active' : ''}" data-set-traffic="${tr}">${L(tr)}</button>`;
    html += `</div></div></div>`;
    html += `<div class="section-title">${L('effects')}</div>`;
    for (const k of gfxKeys) {
      html += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${pick(lang, GRAPHICS_LABEL[k])}</div></div><div class="setting-control"><button class="switch ${s.graphics[k] ? 'on' : ''}" data-gfx="${k}" role="switch" aria-checked="${!!s.graphics[k]}" aria-label="${pick(lang, GRAPHICS_LABEL[k])}"></button></div></div>`;
    }
    g.innerHTML = html;

    // ---- Controls ----
    const c = $('stab-controls');
    let ch = `<div class="section-title">${L('settingsControls')}</div>`;
    ch += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('controlMode')}</div><div class="setting-desc">${autoNote}</div></div><div class="setting-control"><div class="segmented">`;
    for (const m of ['auto', 'touch', 'tilt', 'keyboard', 'gamepad']) ch += `<button class="${s.controlMode === m ? 'active' : ''}" data-ctrl-mode="${m}">${L(m)}</button>`;
    ch += `</div></div></div>`;
    ch += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('gearbox')}</div></div><div class="setting-control"><div class="segmented"><button class="${app.physics.autoBox ? 'active' : ''}" data-gearbox="auto">${L('autoBox')}</button><button class="${!app.physics.autoBox ? 'active' : ''}" data-gearbox="manual">${L('manualBox')}</button></div></div></div>`;
    const sliderRow = (key, min, max, step, val, label, fmt) => `<div class="setting-row"><div class="setting-info"><div class="setting-label">${label}</div><div class="setting-desc">${fmt ? fmt(val) : (+val).toFixed(2)}</div></div><div class="setting-control"><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-set="${key}" style="--p:${((val - min) / (max - min)) * 100}%"></div></div>`;
    ch += sliderRow('steeringSens', 0.5, 1.5, 0.05, s.steeringSens, L('steering'), (v) => '×' + (+v).toFixed(2));
    ch += sliderRow('tiltSens', 0.4, 2, 0.05, s.tiltSens, L('tiltSens'), (v) => '×' + (+v).toFixed(2));
    ch += sliderRow('lookSens', 0.4, 1.8, 0.05, s.lookSens, L('lookSens'), (v) => '×' + (+v).toFixed(2));
    if (typeof DeviceOrientationEvent !== 'undefined') ch += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('tilt')}</div><div class="setting-desc">${app.tiltEnabled ? L('on') : L('off')}</div></div><div class="setting-control"><button class="btn small" data-enable-tilt="1">${L('tiltPermission')}</button></div></div>`;
    ch += `<div class="section-title">${L('controlsHelp')}</div><div class="help-grid">`;
    const helps = [['kDrive', 'W S / ↑ ↓'], ['kSteer', 'A D / ← →'], ['kHand', 'Space'], ['kNitro', 'N'], ['kShift', 'Shift / Ctrl'], ['kClutch', 'Z'], ['kReverse', 'R'], ['kLook', L('kLook')], ['kCam', 'C'], ['kPause', 'Esc'], ['kLights', 'L'], ['kIndicators', 'Q / E'], ['kHazard', 'F'], ['kHorn', 'H'], ['kWipers', 'M']];
    for (const [k, v] of helps) ch += `<div class="help-row"><span>${L(k)}</span><kbd>${v}</kbd></div>`;
    ch += `</div>`;
    c.innerHTML = ch;

    // ---- Audio ----
    const a = $('stab-audio');
    let ah = `<div class="section-title">${L('settingsAudio')}</div>`;
    const av = (key, label) => sliderRow(key, 0, 1, 0.05, s[key], label, (v) => Math.round(v * 100) + '%');
    ah += av('master', L('master')) + av('engineVol', L('engineVol')) + av('ambience', L('ambience')) + av('uiVol', L('uiVol'));
    ah += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('mute')}</div></div><div class="setting-control"><button class="switch ${s.muted ? 'on' : ''}" data-audio-mute="1" role="switch"></button></div></div>`;
    ah += `<div class="setting-desc" style="margin-top:8px">${L('creditsText')}</div>`;
    a.innerHTML = ah;

    // ---- General / units ----
    const ge = $('stab-general');
    let gh = `<div class="section-title">${L('language')}</div><div class="setting-row"><div class="setting-info"><div class="setting-label">${L('language')}</div></div><div class="setting-control"><div class="segmented"><button class="${lang === 'fa' ? 'active' : ''}" data-lang="fa">فارسی</button><button class="${lang === 'en' ? 'active' : ''}" data-lang="en">English</button></div></div></div>`;
    gh += `<div class="section-title">${L('settingsUnits')}</div><div class="setting-row"><div class="setting-info"><div class="setting-label">${L('unitsMetric')} / ${L('unitsImperial')}</div></div><div class="setting-control"><div class="segmented"><button class="${s.units === 'metric' ? 'active' : ''}" data-units="metric">km/h</button><button class="${s.units === 'imperial' ? 'active' : ''}" data-units="imperial">mph</button></div></div></div>`;
    gh += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('showMinimap')}</div></div><div class="setting-control"><button class="switch ${s.showMinimap ? 'on' : ''}" data-toggle="showMinimap" role="switch"></button></div></div>`;
    gh += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('showHud')}</div></div><div class="setting-control"><button class="switch ${s.showHud ? 'on' : ''}" data-toggle="showHud" role="switch"></button></div></div>`;
    gh += `<div class="setting-row"><div class="setting-info"><div class="setting-label">${L('install')}</div></div><div class="setting-control"><button class="btn small primary" data-open-install="1">${L('installNow')}</button></div></div>`;
    gh += `<div class="setting-desc" style="margin-top:10px">${app.fpsLabel || ''}</div>`;
    ge.innerHTML = gh;
  }

  onSettingsClick(e) {
    const app = this.app, s = app.settings;
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.quality) { app.audio.click(); app.setQualityPreset(b.dataset.quality); this.toast(this.L('qualityChanged')); return; }
    if (b.dataset.gfx) { app.audio.click(); s.graphics[b.dataset.gfx] = !s.graphics[b.dataset.gfx]; b.classList.toggle('on', s.graphics[b.dataset.gfx]); b.setAttribute('aria-checked', String(!!s.graphics[b.dataset.gfx])); app.applyQuality(); app.save(); return; }
    if (b.dataset.setWeather) { app.audio.click(); s.weather = b.dataset.setWeather; app.world.setWeather(s.weather); app.save(); this.renderSettings(); return; }
    if (b.dataset.setTraffic) { app.audio.click(); s.traffic = b.dataset.setTraffic; app.world.setTraffic(s.traffic); app.save(); this.renderSettings(); return; }
    if (b.dataset.ctrlMode) { app.audio.click(); s.controlMode = b.dataset.ctrlMode; app.applyControlMode(); app.save(); this.renderSettings(); return; }
    if (b.dataset.gearbox) { app.audio.click(); s.gearbox = b.dataset.gearbox; app.physics.setAuto(s.gearbox === 'auto'); app.save(); this.renderSettings(); return; }
    if (b.dataset.enableTilt) { app.enableTilt(); return; }
    if (b.dataset.audioMute) { s.muted = !s.muted; b.classList.toggle('on', s.muted); app.audio.setMuted(s.muted); app.save(); return; }
    if (b.dataset.lang) { app.setLanguage(b.dataset.lang); return; }
    if (b.dataset.units) { s.units = b.dataset.units; app.save(); this.renderSettings(); return; }
    if (b.dataset.toggle) { s[b.dataset.toggle] = !s[b.dataset.toggle]; b.classList.toggle('on', s[b.dataset.toggle]); if (b.dataset.toggle === 'showMinimap') $('minimap-wrap').style.display = s.showMinimap ? '' : 'none'; app.save(); return; }
    if (b.dataset.openInstall) { this.closeModal('settings'); this.showInstall(false); return; }
  }

  onSettingsInput(e) {
    const app = this.app, s = app.settings;
    const r = e.target.closest('input[type=range]'); if (!r) return;
    const key = r.dataset.set; const value = parseFloat(r.value);
    if (key === 'renderScale') { s.renderScale = value; }
    else if (key === 'pixelRatioCap') { s.pixelRatioCap = value; }
    else if (key === 'timeOfDay') { app.hours = value; s.timeOfDay = value; }
    else if (key === 'timeFlow') { s.timeFlow = value; }
    else if (key === 'steeringSens' || key === 'tiltSens' || key === 'lookSens') { s[key] = value; }
    else if (['master', 'engineVol', 'ambience', 'uiVol'].includes(key)) { s[key] = value; app.applyAudioVolumes(); }
    // Paint the fill and update its label immediately.
    const p = r.min !== '' ? ((value - parseFloat(r.min)) / (parseFloat(r.max) - parseFloat(r.min))) * 100 : 50;
    r.style.setProperty('--p', p + '%');
    const desc = r.closest('.setting-row')?.querySelector('.setting-desc');
    if (desc) {
      if (key === 'timeOfDay') desc.textContent = this.clock(value);
      else if (key === 'timeFlow') desc.textContent = '×' + value.toFixed(2);
      else if (key === 'renderScale') desc.textContent = Math.round(value * 100) + '%';
      else if (key === 'pixelRatioCap') desc.textContent = value.toFixed(2) + '×';
      else if (key === 'steeringSens' || key === 'tiltSens' || key === 'lookSens') desc.textContent = '×' + value.toFixed(2);
      else desc.textContent = Math.round(value * 100) + '%';
    }
    if (key === 'renderScale' || key === 'pixelRatioCap') app.applyQuality();
    app.saveDebounced();
  }

  // ---- Garage rendering -----------------------------------------------------
  renderGarage() {
    const app = this.app, lang = app.settings.lang, L = (k) => t(lang, k);
    const vid = app.selectedVehicle; const v = VEHICLES[vid];
    const tabs = $('vehicle-tabs'); if (!tabs) return;
    tabs.innerHTML = VEHICLE_LIST.map((id) => `<button class="v-tab ${id === vid ? 'active' : ''}" data-vid="${id}"><b>${pick(lang, { fa: VEHICLES[id].fa, en: VEHICLES[id].en })}</b><small>${VEHICLES[id].badge}</small></button>`).join('');
    document.querySelectorAll('#garage-tabs .gp-tab').forEach((b) => b.classList.toggle('active', b.dataset.gtab === this.garageTab));
    $('garage-hint').textContent = L('garageHint');
    const mods = computeMods(vid, app.getParts(vid), app.getTuning(vid));
    const hp = Math.round(v.torque * v.maxRpm * 0.72 / 9549 * mods.engineMul * (1 + mods.turbo * 0.35));
    const zeroTo100 = Math.max(2.1, (mods.mass / Math.max(120, hp)) * 1.5 / (mods.drive === 'awd' ? 0.92 : 1)).toFixed(1);
    $('garage-stats').innerHTML = `<div class="gstat"><b>${hp}</b><span>${L('power')} (hp)</span></div><div class="gstat"><b>${Math.round(mods.mass)}</b><span>${L('weight')} (kg)</span></div><div class="gstat"><b>${(mods.grip).toFixed(2)}</b><span>${L('gripLabel')}</span></div><div class="gstat"><b>${zeroTo100}s</b><span>0–100</span></div>`;
    $('garage-caption').innerHTML = `<div class="vname">${pick(lang, { fa: v.fa, en: v.en })} <span style="color:#63c2ff;font-size:.55em">${v.badge}</span></div><div class="vdesc">${pick(lang, { fa: v.faDesc, en: v.enDesc })}</div>`;
    $('vehicle-card').innerHTML = pick(lang, { fa: v.faDesc, en: v.enDesc });
    this.renderGarageTab();
  }

  renderGarageTab() {
    const app = this.app, lang = app.settings.lang, L = (k) => t(lang, k);
    for (const k of ['parts', 'paint', 'tuning']) $('garage-tab-' + k).classList.toggle('hidden', k !== this.garageTab);
    document.querySelectorAll('#garage-tabs .gp-tab').forEach((b) => b.classList.toggle('active', b.dataset.gtab === this.garageTab));
    const vid = app.selectedVehicle, parts = app.getParts(vid), tuning = app.getTuning(vid);
    if (this.garageTab === 'parts') {
      let h = '';
      for (const key of PART_ORDER) {
        const opts = CAR_OPTIONS[key]; if (!opts) continue;
        const cur = parts[key];
        const curLabel = pick(lang, opts.find((o) => o.v === String(cur)) || opts[0]);
        h += `<div class="part-block"><div class="part-head"><span style="font-size:12px;color:#d7eaff;font-weight:800">${this.partLabel(key)}</span><span>${curLabel}</span></div><div class="opt-row">`;
        for (const o of opts) h += `<button class="opt-btn ${String(cur) === String(o.v) ? 'active' : ''}" data-part="${key}" data-val="${o.v}">${pick(lang, o)}</button>`;
        h += `</div></div>`;
      }
      $('garage-tab-parts').innerHTML = h;
    } else if (this.garageTab === 'paint') {
      const v = VEHICLES[vid];
      const palette = Array.from(new Set([parts.paint, ...v.palette]));
      let h = `<div class="part-head"><span style="font-size:12px;color:#d7eaff;font-weight:800">${L('paintColor')}</span></div><div class="swatches">`;
      for (const c of palette) h += `<button class="swatch ${c.toLowerCase() === String(parts.paint).toLowerCase() ? 'active' : ''}" data-paint="${c}" style="background:${c}" aria-label="${c}"></button>`;
      h += `</div><div class="part-block"><div class="part-head"><span style="font-size:12px;color:#d7eaff;font-weight:800">${this.partLabel('finish')}</span><span>${pick(lang, CAR_OPTIONS.finish.find((o) => o.v === parts.finish) || CAR_OPTIONS.finish[0])}</span></div><div class="opt-row">`;
      for (const o of CAR_OPTIONS.finish) h += `<button class="opt-btn ${parts.finish === o.v ? 'active' : ''}" data-finish="${o.v}">${pick(lang, o)}</button>`;
      h += `</div></div><div class="setting-desc" style="margin-top:8px">${L('garageHint')}</div>`;
      $('garage-tab-paint').innerHTML = h;
    } else {
      const rows = [
        ['finalDrive', 0.8, 1.2, 0.01, '×', 'finalDriveLabel', 'finalDriveDesc'],
        ['brakeBias', 0.45, 0.8, 0.01, '', 'brakeBiasLabel', 'brakeBiasDesc'],
        ['suspension', 0, 1, 0.01, '', 'suspensionLabel', 'suspensionDesc'],
        ['steering', 0, 1, 0.01, '', 'steerTuneLabel', 'steerTuneDesc'],
      ];
      let h = '';
      for (const [key, min, max, step, suffix, lk, dk] of rows) {
        const val = tuning[key];
        h += `<div class="tune-row"><div class="part-head"><span style="font-size:12px;color:#d7eaff;font-weight:800">${this.partLabel(lk)}</span><span>${suffix === '×' ? '×' + (+val).toFixed(2) : Math.round(val * 100) + '%'}</span></div><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-tune="${key}" style="--p:${((val - min) / (max - min)) * 100}%"><div class="setting-desc">${this.partLabel(dk)}</div></div>`;
      }
      h += `<div class="gp-footer" style="justify-content:flex-start;margin-top:4px"><button class="btn small ghost" data-reset-tuning="1">${L('resetTuning')}</button></div>`;
      $('garage-tab-tuning').innerHTML = h;
    }
  }

  partLabel(key) {
    const labels = {
      engine: ['موتور', 'Engine'], turbo: ['توربو', 'Turbo'], tyres: ['لاستیک', 'Tyres'], spoiler: ['بال عقب', 'Spoiler'], bonnet: ['کاپوت', 'Bonnet'],
      carbon: ['قطعات کربن', 'Carbon Parts'], widebody: ['بدنه پهن', 'Wide Body'], frontBumper: ['سپر جلو', 'Front Bumper'], rearBumper: ['سپر عقب', 'Rear Bumper'],
      roof: ['تجهیزات سقف', 'Roof Items'], rims: ['طرح رینگ', 'Rim Style'], rimSize: ['اندازه رینگ', 'Rim Size'], finish: ['جلای رنگ', 'Paint Finish'],
      finalDriveLabel: ['نسبت دیفرانسیل', 'Final Drive'], finalDriveDesc: ['شتاب در برابر سرعت نهایی', 'Acceleration vs top speed'],
      brakeBiasLabel: ['توازن ترمز', 'Brake Bias'], brakeBiasDesc: ['سهم بیشتر برای محور جلو یا عقب', 'More braking to the front or rear axle'],
      suspensionLabel: ['سختی سیستم تعلیق', 'Suspension Stiffness'], suspensionDesc: ['تعادل بدنه و چسبندگی', 'Body control and grip'],
      steerTuneLabel: ['پاسخ فرمان', 'Steering Response'], steerTuneDesc: ['تیزی چرخش فرمان', 'How quickly the car turns in'],
    };
    const x = labels[key] || [key, key];
    return this.app.settings.lang === 'fa' ? x[0] : x[1];
  }

  clock(hours) {
    const h = ((hours % 24) + 24) % 24;
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    const s = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
    return this.app.settings.lang === 'fa' ? s.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]) : s;
  }

  // ---- HUD per-frame ---------------------------------------------------------
  updateHud(dt) {
    const app = this.app, p = app.physics, s = app.settings, lang = s.lang;
    if (!s.showHud) return;
    const kmh = p.speedKmh * (s.units === 'imperial' ? 0.621371 : 1);
    this.speedDisplay += (kmh - this.speedDisplay) * Math.min(1, dt * 14);
    // Smooth speed and RPM ring every frame.
    const speedEl = $('speed-value'); if (speedEl) speedEl.textContent = formatNumber(this.speedDisplay, lang);
    const ring = $('rpm-ring');
    if (ring) {
      const r = Math.min(1.02, p.rpmNorm || 0);
      const c = 2 * Math.PI * 66; // 414.7
      const len = c * 0.75 * Math.min(1, r);
      ring.style.strokeDasharray = `${len.toFixed(1)} ${c.toFixed(1)}`;
      ring.style.stroke = r > 0.86 ? '#ff6a3a' : (app.nitroActive > 0.1 ? '#62e0ff' : '#3da4ff');
    }
    const nitroFill = $('nitro-fill'); if (nitroFill) nitroFill.style.width = `${Math.round(app.nitroFuel * 100)}%`;
    const gb = $('gear-badge'); if (gb) gb.textContent = p.gearLabel;
    // Drift panel uses live numbers but is cheap enough to update each frame.
    if (app.driveMode === 'drift') {
      const scoreEl = $('drift-score'); if (scoreEl) scoreEl.textContent = formatNumber(app.driftBanked + p.pendingScore, lang);
      const comboEl = $('drift-combo'); if (comboEl) comboEl.textContent = '×' + (lang === 'fa' ? p.combo.toFixed(1).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]).replace('.', '٫') : p.combo.toFixed(1));
      const bestEl = $('drift-best'); if (bestEl) bestEl.textContent = formatNumber(app.bestDrift, lang);
      const fill = $('drift-bar-fill'); if (fill) fill.style.width = Math.min(100, (p.pendingScore / 45)) + '%';
    }
    this.textTimer -= dt; this.mapTimer -= dt;
    if (this.textTimer <= 0) {
      this.textTimer = 0.1;
      const unitEl = $('speed-unit'); if (unitEl) unitEl.textContent = s.units === 'imperial' ? 'mph' : L_short(lang);
      const gm = $('gearbox-mode'); if (gm) gm.textContent = (p.autoBox ? this.L('autoLabel') : this.L('manual')) + (app.nitroActive > 0.1 ? ' • NITRO' : '');
      const st = $('surface-tag');
      if (st) { const surf = app.currentSurface; st.textContent = app.surfaceLabel(surf, lang); }
      const b = app.world.biomeAt(p.s);
      const bi = $('hud-biome-text'); if (bi) bi.textContent = this.L('biome' + b[0].toUpperCase() + b.slice(1));
      const wt = app.world.weather.targetName;
      const we = $('hud-weather-text'); if (we) we.textContent = this.L('weather' + wt[0].toUpperCase() + wt.slice(1));
      const hc = $('hud-clock'); if (hc) hc.textContent = this.clock(app.hours);
      // Quick button state.
      $('btn-lights')?.classList.toggle('on', app.lights === 1 || app.lights === 2 && app.autoLightsOn);
      $('btn-hazard')?.classList.toggle('on', app.hazards);
      $('btn-indicator')?.classList.toggle('on', app.indicator !== 0);
      $('btn-wipers')?.classList.toggle('on', app.wipers > 0);
      const mm = $('minimap-wrap'); if (mm) mm.style.display = s.showMinimap ? '' : 'none';
      const nw = document.querySelector('.nitro-wrap'); if (nw) nw.style.visibility = s.showHud ? '' : 'hidden';
    }
    if (this.mapTimer <= 0) { this.mapTimer = 0.085; if (s.showMinimap) this.drawMinimap(); }
  }

  drawMinimap() {
    const app = this.app, world = app.world, p = app.physics;
    const c = $('minimap'); if (!c) return; const g = c.getContext('2d'); const w = c.width, h = c.height;
    g.clearRect(0, 0, w, h);
    const center = world.sample(p.s, {}); if (!center) return;
    g.save();
    g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); g.clip();
    const grad = g.createRadialGradient(w / 2, h * 0.45, 4, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(20, 66, 122, 0.7)'); grad.addColorStop(1, 'rgba(3, 12, 28, 0.92)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // faint grid
    g.strokeStyle = 'rgba(110, 170, 255, 0.08)'; g.lineWidth = 1;
    for (let i = 0; i < w; i += 22) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    const scale = 0.94; const cx = w / 2, cy = h * 0.66;
    const project = (pt, d = 0) => { const wx = pt.x + pt.rx * d, wz = pt.z + pt.rz * d; const dx = wx - (center.x + center.rx * p.d), dz = wz - (center.z + center.rz * p.d); const sx = dx * center.rx + dz * center.rz; const sy = dx * center.tx + dz * center.tz; return [cx + sx * scale, cy - sy * scale]; };
    const pts = [];
    for (let s = p.s - 26; s <= p.s + 130; s += 4) { const pt = world.sample(s, {}); if (pt) pts.push(pt); }
    if (pts.length > 1) {
      // Road body
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = 'rgba(2, 8, 18, 0.8)'; g.lineWidth = 16; g.beginPath(); pts.forEach((pt, i) => { const [x, y] = project(pt, 0); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      g.strokeStyle = '#40526e'; g.lineWidth = 11; g.stroke();
      g.strokeStyle = 'rgba(160, 205, 255, 0.5)'; g.lineWidth = 1; g.setLineDash([6, 7]); g.stroke(); g.setLineDash([]);
    }
    // Traffic dots
    for (const tr of world.traffic) { const pt = world.sample(tr.s, {}); if (!pt) continue; const [x, y] = project(pt, tr.d); g.fillStyle = tr.dir < 0 ? '#ffb54a' : '#5fe1ff'; g.beginPath(); g.arc(x, y, 3.4, 0, Math.PI * 2); g.fill(); }
    // Player arrow at centre
    const [px, py] = project(center, p.d);
    g.save(); g.translate(px, py); g.rotate(p.yaw); // road tangent is "up"; yaw>0 points right (clockwise)
    g.fillStyle = '#ffffff'; g.strokeStyle = '#1365d8'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // Heading tick N at top
    g.restore();
    // Rim glow
    g.strokeStyle = 'rgba(110, 190, 255, 0.55)'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); g.stroke();
    // Accent arc at top
    g.strokeStyle = '#5fd4ff'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, -Math.PI / 2 - 0.28, -Math.PI / 2 + 0.28); g.stroke();
  }
}

function L_short(lang) { return lang === 'fa' ? 'کیلومتر/ساعت' : 'km/h'; }

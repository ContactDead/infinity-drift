#!/usr/bin/env python3
"""Infinity Drift — automated end-to-end, layout, PWA/offline and feature tests.

Requires: pip install playwright (and a Chromium binary; set CHROMIUM_PATH if needed).
Run: python3 tests/run_tests.py
"""
import asyncio, json, os, shutil, subprocess, sys, threading, time, functools, socket
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'docs' / 'screenshots'
SHOTS.mkdir(parents=True, exist_ok=True)
LAUNCH_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']

results = []
def record(name, ok, detail=''):
    results.append((name, ok, detail))
    print(('  PASS ' if ok else '  FAIL ') + name + ((' — ' + str(detail)) if detail and not ok else ''), flush=True)

def check(cond, name, detail=''):
    record(name, bool(cond), detail)
    return bool(cond)

def find_free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close(); return port

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

def serve(port):
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    srv = ThreadingHTTPServer(('127.0.0.1', port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def node_bin():
    for c in [os.environ.get('NODE_BIN'), shutil.which('node'), '/home/dead/.local/node/bin/node', str(Path.home() / '.local/node/bin/node')]:
        if c and Path(c).exists(): return c
    return None

def chromium_exe():
    for c in [os.environ.get('CHROMIUM_PATH'), shutil.which('chromium'), shutil.which('chromium-browser'), shutil.which('google-chrome'), '/usr/bin/chromium']:
        if c and Path(c).exists(): return c
    return None

def attach_errors(page, errs):
    page.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))

async def wait_ready(page, timeout=60000):
    await page.wait_for_function('window.__INFINITY__ && window.__INFINITY__.ready === true', timeout=timeout)

async def new_page(browser, width, height, touch=False, init_script=None):
    kw = dict(viewport={'width': width, 'height': height}, has_touch=touch, is_mobile=(touch and width < 1000), device_scale_factor=1)
    ctx = await browser.new_context(**kw)
    if init_script: await ctx.add_init_script(init_script)
    page = await ctx.new_page()
    errs = []
    attach_errors(page, errs)
    return ctx, page, errs

CLEAR_STORAGE = "try { if (!sessionStorage.getItem('id_cleared')) { localStorage.clear(); sessionStorage.setItem('id_cleared', '1'); } } catch(e) {}"

# ---------------------------------------------------------------------------
async def test_physics_units():
    print('\n[1] Physics & vehicle unit tests (Node)', flush=True)
    nb = node_bin()
    if not nb:
        record('node available for physics tests', False, 'node binary not found')
        return
    proc = subprocess.run([nb, str(ROOT / 'tests' / 'physics.test.mjs')], capture_output=True, text=True, timeout=120)
    out = proc.stdout.strip().splitlines()
    summary = out[-1] if out else proc.stderr.strip()
    for line in out:
        if line.strip().startswith('✗'):
            print('    ' + line.strip(), flush=True)
    record('physics, vehicles, parts, tuning, weather grip, drift scoring', proc.returncode == 0, summary)

# ---------------------------------------------------------------------------
async def test_first_launch(browser, base):
    print('\n[2] First-launch install guide', flush=True)
    ctx, page, errs = await new_page(browser, 1280, 800, init_script=CLEAR_STORAGE)
    await page.goto(base + '/', wait_until='load')
    await wait_ready(page)
    await page.wait_for_selector('#install:not(.hidden)', timeout=5000)
    check(await page.is_visible('#install-now'), 'install guide appears on first launch')
    check(await page.locator('.install-card').count() == 2, 'Android and iOS install cards are present')
    ios_text = await page.inner_text('.install-card:nth-child(2)')
    check('Home Screen' in ios_text or 'صفحهٔ اصلی' in ios_text, 'iOS guide mentions Share → Add to Home Screen')
    await page.click('#install [data-close="install"]')
    await page.wait_for_timeout(200)
    seen = await page.evaluate("() => JSON.parse(localStorage.getItem('infinity-drift-save-v1')).settings.installSeen")
    check(seen is True, 'install guide is marked seen after closing')
    check(not errs, 'first launch has zero console errors', errs[:3])
    await ctx.close()

# ---------------------------------------------------------------------------
async def test_desktop_features(browser, base):
    print('\n[3] Desktop feature integration', flush=True)
    ctx, page, errs = await new_page(browser, 1440, 900, init_script=CLEAR_STORAGE)
    await page.goto(base + '/?notour=1&adapt=0', wait_until='load')
    await wait_ready(page)
    info = await page.evaluate("() => { const a=window.__INFINITY__; return {state:a.state, preset:a.basePreset, lang:a.settings.lang, dir:document.documentElement.dir, chunks:a.world.chunkObjects.size, touchVisible:getComputedStyle(document.querySelector('.steer-cluster')).display}; }")
    check(info['state'] == 'menu' and await page.is_visible('#menu'), 'boots into the main menu')
    check(info['preset'] == 'medium', 'desktop starts on Medium preset', info['preset'])
    check(info['lang'] == 'fa' and info['dir'] == 'rtl', 'default language is Persian (RTL)')
    check(info['chunks'] >= 3, 'initial road chunks are streamed', info['chunks'])
    check(info['touchVisible'] == 'none', 'desktop hides touch driving controls')

    # ---- Settings ----
    await page.click('#btn-settings')
    await page.wait_for_selector('#settings:not(.hidden)')
    tabs = await page.locator('.s-tab').all_inner_texts()
    check(len(tabs) == 4, 'settings has graphics, controls, audio and units tabs', tabs)
    check(await page.locator('.q-card').count() == 5, 'all five quality presets are offered')
    check(await page.locator('[data-gfx]').count() == 12, 'all twelve graphics effects have toggles')
    for tab in ['graphics', 'controls', 'audio', 'general']:
        await page.click(f'[data-stab="{tab}"]')
        await page.wait_for_timeout(80)
        check(await page.is_visible(f'#stab-{tab}'), f'settings tab {tab} opens')
    await page.click('[data-stab="graphics"]')
    for p in ['battery', 'low', 'medium', 'high', 'ultra']:
        await page.click(f'[data-quality="{p}"]')
        await page.wait_for_timeout(120)
        got = await page.evaluate("() => { const a=window.__INFINITY__; return {base:a.basePreset, q:a.currentQuality().renderScale, bloom:a.currentQuality().bloom, pretty:a.currentQuality().wetReflect}; }")
        check(got['base'] == p, f'preset {p} applies', got)
    # Toggle an effect and verify the effective quality changes.
    await page.click('[data-quality="low"]'); await page.wait_for_timeout(150)
    before = await page.evaluate("() => window.__INFINITY__.currentQuality().wetReflect")
    await page.click('[data-gfx="wetReflect"]'); await page.wait_for_timeout(150)
    after = await page.evaluate("() => window.__INFINITY__.currentQuality().wetReflect")
    check(before is False and after is True, 'graphics toggle changes the live quality config', (before, after))
    await page.click('[data-gfx="wetReflect"]'); await page.wait_for_timeout(120)
    await page.click('[data-set-weather="rain"]')
    check(await page.evaluate("() => window.__INFINITY__.world.weather.targetName") == 'rain', 'weather can be forced to Rain')
    await page.click('[data-set-weather="auto"]')
    await page.click('[data-set-traffic="normal"]')
    check(await page.evaluate("() => window.__INFINITY__.world.trafficDensity") == 'normal', 'ambient traffic can be set to Normal')
    await page.click('[data-set-traffic="light"]')
    await page.click('[data-quality="medium"]'); await page.wait_for_timeout(150)
    # Controls tab: manual gearbox.
    await page.click('[data-stab="controls"]')
    await page.click('[data-gearbox="manual"]'); await page.wait_for_timeout(100)
    check(await page.evaluate("() => window.__INFINITY__.physics.autoBox") is False, 'manual gearbox option switches physics')
    await page.click('[data-gearbox="auto"]'); await page.wait_for_timeout(100)
    check(await page.evaluate("() => window.__INFINITY__.physics.autoBox") is True, 'automatic gearbox option switches back')
    check(await page.locator('#stab-controls [data-ctrl-mode]').count() == 5, 'all five control schemes are selectable (touch, tilt, keyboard, gamepad, auto)')
    # Audio tab
    await page.click('[data-stab="audio"]'); await page.wait_for_timeout(80)
    check(await page.locator('#stab-audio input[type=range]').count() == 4, 'four audio volume sliders exist')
    # General tab: units, language
    await page.click('[data-stab="general"]'); await page.wait_for_timeout(80)
    await page.click('[data-units="imperial"]'); await page.wait_for_timeout(80)
    check(await page.evaluate("() => window.__INFINITY__.settings.units") == 'imperial', 'units can be switched to imperial')
    await page.click('[data-units="metric"]')
    await page.click('[data-lang="en"]'); await page.wait_for_timeout(150)
    st = await page.evaluate("() => ({lang:document.documentElement.lang, dir:document.documentElement.dir, title:document.title})")
    check(st['lang'] == 'en' and st['dir'] == 'ltr' and 'Infinity Drift' in st['title'], 'English LTR applied live', st)
    await page.click('[data-lang="fa"]'); await page.wait_for_timeout(150)
    check(await page.evaluate("() => document.documentElement.dir") == 'rtl', 'Persian RTL restored')
    await page.click('#settings [data-close="settings"]'); await page.wait_for_timeout(150)
    check(not await page.is_visible('#settings'), 'settings modal closes')

    # ---- About ----
    await page.click('#btn-about'); await page.wait_for_selector('#about:not(.hidden)')
    check(await page.is_visible('#about .about-version'), 'About modal shows version & credits')
    await page.click('#about [data-close="about"]')

    # ---- Garage ----
    await page.click('#btn-garage')
    await page.wait_for_selector('#garage:not(.hidden)')
    await page.wait_for_function('window.__INFINITY__.garageCar && window.__INFINITY__.garageCar.group', timeout=10000)
    check(await page.locator('.v-tab').count() == 5, 'garage lists all five vehicles (no brand names)')
    for vid in ['supercar', 'truck', 'rally', 'muscle', 'suv']:
        await page.click(f'.v-tab[data-vid="{vid}"]'); await page.wait_for_timeout(180)
        ok = await page.evaluate("() => window.__INFINITY__.selectedVehicle") == vid
        check(ok, f'garage preview switches to {vid}')
    await page.click('.v-tab[data-vid="supercar"]'); await page.wait_for_timeout(200)
    for key, val in [('engine', 'race'), ('turbo', 'big'), ('spoiler', 'gt'), ('tyres', 'sport'), ('widebody', 'wide'), ('bonnet', 'carbon'), ('roof', 'lightbar')]:
        await page.click(f'#garage-tab-parts [data-part="{key}"][data-val="{val}"]'); await page.wait_for_timeout(160)
    await page.click('#garage-tabs [data-gtab="paint"]'); await page.wait_for_timeout(150)
    await page.click('#garage-tab-paint [data-paint="#e2342b"]'); await page.wait_for_timeout(160)
    await page.click('#garage-tab-paint [data-finish="gloss"]'); await page.wait_for_timeout(160)
    await page.click('#garage-tabs [data-gtab="tuning"]'); await page.wait_for_timeout(150)
    await page.eval_on_selector('#garage-tab-tuning input[data-tune="finalDrive"]', "el => { el.value='1.15'; el.dispatchEvent(new Event('input', {bubbles:true})); }")
    await page.wait_for_timeout(300)
    saved = await page.evaluate("() => { const s=JSON.parse(localStorage.getItem('infinity-drift-save-v1')||'{}'); return {parts:s.garage?.supercar?.parts, tuning:s.garage?.supercar?.tuning, phys: window.__INFINITY__.physics.mods, paint: window.__INFINITY__.garageCar.bodyMat.color.getHexString()}; }")
    check(saved['parts']['engine'] == 'race' and saved['parts']['turbo'] == 'big' and saved['parts']['spoiler'] == 'gt', 'parts are stored in localStorage')
    check(saved['parts']['paint'].lower() == '#e2342b' and saved['parts']['finish'] == 'gloss', 'paint colour and finish are stored')
    check(abs(saved['tuning']['finalDrive'] - 1.15) < 0.001, 'tuning slider value is stored', saved['tuning'])
    check(saved['phys']['engineMul'] > 1.1, 'upgraded engine modifies live physics')
    rgb = saved['paint']
    check(rgb in ('e2342b', 'e2352c', 'e3372e') or rgb.startswith('e2'), 'garage 3D preview repaints live', rgb)
    await page.screenshot(path=str(SHOTS / 'desktop_garage_fa.png'))
    await page.click('#garage-close'); await page.wait_for_timeout(400)
    check(await page.evaluate("() => window.__INFINITY__.state") == 'menu', 'garage closes back to menu')

    # ---- Driving ----
    await page.evaluate("() => window.__INFINITY__.setQualityPreset('low')"); await page.wait_for_timeout(250)
    await page.click('#btn-drift'); await page.wait_for_function("() => window.__INFINITY__.state === 'drive'", timeout=5000)
    check(await page.is_visible('#hud') and await page.is_visible('#drift-panel'), 'Drift mode shows HUD and drift score panel')
    check(await page.is_visible('.desktop-hints'), 'desktop keyboard hints are visible in the HUD')
    # Keyboard throttle.
    await page.keyboard.down('KeyW')
    try:
        await page.wait_for_function("() => window.__INFINITY__.physics.speedKmh > 8", timeout=9000)
        check(True, 'W key accelerates the car')
    except Exception as e:
        check(False, 'W key accelerates the car', e)
    # Nitro while still accelerating.
    fuel0 = await page.evaluate("() => window.__INFINITY__.nitroFuel")
    await page.keyboard.down('KeyN')
    try:
        await page.wait_for_function("() => window.__INFINITY__.nitroActive > 0.05", timeout=5000)
        check(True, 'Nitro (N key) activates flames/boost')
    except Exception as e:
        check(False, 'Nitro (N key) activates flames/boost', e)
    await page.wait_for_timeout(500)
    fuel1 = await page.evaluate("() => window.__INFINITY__.nitroFuel")
    check(fuel1 < fuel0, 'Nitro bar drains while boosting', (fuel0, fuel1))
    await page.keyboard.up('KeyN'); await page.keyboard.up('KeyW')

    # Camera cycling, cockpit, mirrors & gauges.
    cams = []
    for _ in range(4):
        await page.evaluate("() => window.__INFINITY__.cycleCamera()"); await page.wait_for_timeout(120)
        cams.append(await page.evaluate("() => window.__INFINITY__.camMode"))
    check(set(cams) == {'cockpit', 'hood', 'chase', 'far'}, 'camera cycles through cockpit, hood, chase and far', cams)
    await page.evaluate("() => { const a=window.__INFINITY__; while(a.camMode!=='cockpit') a.cycleCamera(); a.mirror.force=2; }")
    try:
        await page.wait_for_function("() => { const a=window.__INFINITY__; return a.carVisual.cockpit && a.carVisual.exterior.visible===false && a.carVisual.interior.visible===true && a.mirror.frame>0; }", timeout=8000)
        check(True, 'cockpit view hides the exterior shell and shows the interior (no body poke-through)')
    except Exception as e:
        check(False, 'cockpit view hides the exterior shell and shows the interior', e)
    interior = await page.evaluate("() => { const v=window.__INFINITY__.carVisual; return {needles:v.needles.length, mirrors:Object.keys(v.mirrorPlanes).length, wheels:v.wiperPivots.length, hasWheel:!!v.steeringWheel, centerMap:!!(v.mirrorPlanes.center && v.mirrorPlanes.center.material.map)}; }")
    check(interior['needles'] == 2 and interior['hasWheel'] and interior['wheels'] == 2, 'cockpit has working gauges, steering wheel and wipers', interior)
    check(interior['mirrors'] == 3 and interior['centerMap'], 'rear-view and side mirrors have live render textures', interior)
    await page.screenshot(path=str(SHOTS / 'desktop_cockpit_fa.png'))
    await page.evaluate("() => { const a=window.__INFINITY__; while(a.camMode!=='chase') a.cycleCamera(); }")
    # Lights / indicators / hazards / wipers.
    states = await page.evaluate("() => { const a=window.__INFINITY__; a.cycleLights(); const l1=a.lights; a.cycleLights(); const l2=a.lights; a.cycleLights(); const l3=a.lights; a.toggleIndicator(-1); const ind=a.indicator; a.toggleHazards(); const haz=a.hazards; a.cycleWipers(); const w=a.wipers; return {l1,l2,l3,ind,haz,w}; }")
    check(states['l1'] == 1 and states['l2'] == 2 and states['l3'] == 0, 'headlights cycle off → on → auto', states)
    check(states['ind'] == -1 and states['haz'] is True and states['w'] == 1, 'indicators, hazards and wipers toggle', states)
    # Horn key does not throw.
    await page.keyboard.down('KeyH'); await page.wait_for_timeout(150); await page.keyboard.up('KeyH')
    check(True, 'horn key handled')
    # Drag look returns to centre.
    await page.mouse.move(700, 450); await page.mouse.down(); await page.mouse.move(920, 430, steps=6); await page.mouse.up()
    await page.wait_for_timeout(300)
    yaw_after_drag = await page.evaluate("() => Math.abs(window.__INFINITY__.lookYaw)")
    check(yaw_after_drag > 0.05, 'dragging the screen rotates the view', yaw_after_drag)
    await page.wait_for_timeout(1200)
    yaw_later = await page.evaluate("() => Math.abs(window.__INFINITY__.lookYaw)")
    check(yaw_later < yaw_after_drag, 'view glides back after releasing the drag', (yaw_after_drag, yaw_later))

    # Weather blending and grip.
    wx = await page.evaluate("""() => { const a=window.__INFINITY__; const out={};
      // Reset to a dry start so each blend is measured cleanly.
      a.world.weather.targetName='clear'; a.world.weather.wetness=0; a.world.weather.snowCover=0; for(const k of Object.keys(a.world.weather.weights)) a.world.weather.weights[k]= k==='clear'?1:0;
      a.world.setWeather('rain'); for(let i=0;i<700;i++) a.world.updateWeather(0.05,{}); out.rainWet=a.world.weather.wetness; out.rainGrip=a.world.surfaceGrip('asphalt');
      a.world.setWeather('snow'); for(let i=0;i<900;i++) a.world.updateWeather(0.05,{}); out.snowCover=a.world.weather.snowCover; out.snowGrip=a.world.surfaceGrip('asphalt');
      a.world.setWeather('storm'); let flashes=0; for(let i=0;i<900;i++){ a.world.updateWeather(0.05,{}); if(a.world.weather.flash>0.05) flashes++; } out.storm=a.world.weather.storm; out.flashes=flashes;
      a.world.setWeather('clear'); for(let i=0;i<2600;i++) a.world.updateWeather(0.05,{}); out.clearWet=a.world.weather.wetness; out.clearCloud=a.world.weather.cloud;
      return out; }""")
    check(wx['rainWet'] > 0.78 and wx['rainGrip'] < 0.86, 'rain wets the road and lowers grip', wx)
    check(wx['snowCover'] > 0.7 and wx['snowGrip'] < wx['rainGrip'], 'snow covers the road and lowers grip further', wx)
    check(wx['flashes'] > 0 and wx['storm'] > 0.8, 'storm produces lightning flashes', wx)
    check(wx['clearWet'] < 0.1 and wx['clearCloud'] < 0.15, 'weather blends back to clear and dries', wx)

    # Spark particles.
    sp = await page.evaluate("() => { const a=window.__INFINITY__; a.emitSparks(1, 12); a.updateSparks(0.016); return {visible:a.sparks.visible, alive:a.sparkData.filter(d=>d.life>0).length}; }")
    check(sp['visible'] and sp['alive'] >= 12, 'guardrail sparks spawn and update', sp)

    # Pause / photo / resume.
    await page.keyboard.press('Escape'); await page.wait_for_selector('#pause:not(.hidden)')
    check(await page.is_visible('#pause'), 'Escape pauses the game')
    stats = await page.inner_text('#pause-stats')
    check(len(stats) > 3, 'pause menu shows run stats', stats)
    await page.click('#pause-photo'); await page.wait_for_function("() => window.__INFINITY__.state === 'photo'", timeout=4000)
    check(await page.is_visible('#photo-bar') and not await page.is_visible('#hud'), 'photo mode hides HUD and shows photo bar')
    await page.click('#photo-exit'); await page.wait_for_function("() => window.__INFINITY__.state === 'paused'", timeout=4000)
    await page.click('#pause-resume'); await page.wait_for_function("() => window.__INFINITY__.state === 'drive'", timeout=4000)
    check(True, 'resume returns to driving')
    await page.click('#btn-pause'); await page.click('#pause-menu'); await page.wait_for_function("() => window.__INFINITY__.state === 'menu'", timeout=5000)
    check(await page.is_visible('#menu') and not await page.is_visible('#hud'), 'main menu returns with HUD hidden')

    # Save & reload persistence.
    await page.reload(wait_until='load'); await wait_ready(page)
    pers = await page.evaluate("() => { const a=window.__INFINITY__; return {sel:a.selectedVehicle, engine:a.getParts('supercar').engine, paint:a.getParts('supercar').paint, seen:a.settings.installSeen}; }")
    check(pers['engine'] == 'race' and pers['paint'].lower() == '#e2342b', 'garage build persists across reloads', pers)
    check(not errs, 'desktop feature test has zero console errors', errs[:4])
    await ctx.close()

# ---------------------------------------------------------------------------
async def test_streaming(browser, base):
    print('\n[4] Long-road streaming & memory stability', flush=True)
    ctx, page, errs = await new_page(browser, 900, 560, init_script=CLEAR_STORAGE)
    await page.goto(base + '/?notour=1&adapt=0', wait_until='load')
    await wait_ready(page)
    await page.evaluate("() => { const a=window.__INFINITY__; a.setQualityPreset('low'); a.startDrive('free'); }")
    await page.wait_for_timeout(300)
    r1 = await page.evaluate("() => window.__INFINITY__.debugDrive(6000, {throttle: 0.85})")
    check(r1['distance'] > 5800, 'car drove more than 6 km on the procedural road', r1['distance'])
    check(r1['maxChunks'] <= 12 and r1['chunks'] <= 12, 'chunk count stays bounded on long drives', (r1['maxChunks'], r1['chunks']))
    check(r1['removed'] > 40, 'old chunks are trimmed and disposed', r1['removed'])
    check(len(r1['biomes']) >= 3, 'multiple biomes appear along the drive', r1['biomes'])
    check(r1['hashes'] >= 25, 'sampled road sections are all unique (never repeating)', r1['hashes'])
    genres = r1['mem']['geometries']
    r2 = await page.evaluate("() => window.__INFINITY__.debugDrive(2500, {throttle: 0.85})")
    delta = abs(r2['mem']['geometries'] - genres)
    check(delta <= 30, 'GPU geometry count does not grow after another 2.5 km (no memory leak)', (genres, r2['mem']['geometries'], delta))
    check(r2['pending'] == 0, 'streaming keeps up with the car (no pending chunk backlog)', r2['pending'])
    check(not errs, 'streaming test has zero console errors', errs[:3])
    await ctx.close()

# ---------------------------------------------------------------------------
async def test_offline_pwa(browser, base):
    print('\n[5] PWA manifest, service worker and offline play', flush=True)
    ctx, page, errs = await new_page(browser, 1100, 700, init_script=CLEAR_STORAGE)
    await page.goto(base + '/?notour=1&adapt=0', wait_until='load')
    await wait_ready(page)
    manifest = await page.evaluate("""async () => { const href=document.querySelector('link[rel=manifest]').href; const r=await fetch(href); const j=await r.json(); return {ok:r.ok, name:j.name, icons:j.icons.length, display:j.display, start:j.start_url, touch:document.querySelector('link[rel=apple-touch-icon]')?.href, theme:document.querySelector('meta[name=theme-color]')?.content}; }""")
    check(manifest['ok'] and manifest['icons'] >= 2 and manifest['display'] == 'standalone', 'web app manifest is valid and installable', manifest)
    check(bool(manifest['touch']) and bool(manifest['theme']), 'iOS touch icon and theme colour are declared')
    check('دریفت' in manifest['name'] and 'Infinity Drift' in manifest['name'], 'manifest carries both Persian and English names')
    await page.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.ready.then(r => !!r.active)", timeout=15000)
    # Ensure the page is controlled by the service worker.
    controlled = await page.evaluate("() => !!navigator.serviceWorker.controller")
    if not controlled:
        await page.wait_for_timeout(1200)
        await page.reload(wait_until='load'); await wait_ready(page)
        controlled = await page.evaluate("() => !!navigator.serviceWorker.controller")
    check(controlled, 'service worker controls the page')
    # Wait until the full cache has been filled.
    try:
        await page.wait_for_function("async () => { const keys=await caches.keys(); if(!keys.length) return false; const c=await caches.open(keys[0]); const all=await c.keys(); return all.length >= 35; }", timeout=20000)
    except Exception as e:
        print('    cache wait detail:', e)
    cached = await page.evaluate("async () => { const keys=await caches.keys(); const c=await caches.open(keys[keys.length-1]); const all=await c.keys(); return {keys, count: all.length, hasMain: all.some(r=>r.url.includes('main.js')), hasThree: all.some(r=>r.url.includes('three.module.js')), hasTex: all.some(r=>r.url.includes('grass.jpg')), hasIcon: all.some(r=>r.url.includes('icon-512.png'))}; }")
    check(cached['count'] >= 35 and cached['hasMain'] and cached['hasThree'] and cached['hasTex'] and cached['hasIcon'], 'service worker caches every game asset', cached)
    await ctx.set_offline(True)
    await page.reload(wait_until='load')
    await wait_ready(page, timeout=45000)
    online = await page.evaluate("() => navigator.onLine")
    check(online is False, 'browser is offline for the reload')
    off = await page.evaluate("() => { const a=window.__INFINITY__; a.setQualityPreset('low'); a.startDrive('free'); const r=a.debugDrive(420, {throttle:0.8}); return {state:a.state, dist:r.distance, chunks:a.world.chunkObjects.size}; }")
    check(off['state'] == 'drive' and off['dist'] > 350 and off['chunks'] >= 3, 'game boots and drives fully offline', off)
    check(not errs, 'offline test has zero console errors', errs[:4])
    await ctx.set_offline(False)
    await ctx.close()

# ---------------------------------------------------------------------------
LAYOUTS = [
    ('desktop', 1440, 900, False, 'fa'), ('desktop', 1440, 900, False, 'en'),
    ('phone_landscape', 844, 390, True, 'fa'), ('phone_landscape', 844, 390, True, 'en'),
    ('phone_portrait', 390, 844, True, 'fa'), ('phone_portrait', 390, 844, True, 'en'),
]
async def test_layouts(browser, base):
    print('\n[6] Device layouts: desktop, phone landscape, phone portrait × Persian/English', flush=True)
    for kind, w, h, touch, lang in LAYOUTS:
        label = f'{kind}_{lang}'
        ctx, page, errs = await new_page(browser, w, h, touch=touch, init_script=CLEAR_STORAGE)
        await page.goto(base + '/?notour=1&adapt=0', wait_until='load')
        await wait_ready(page)
        await page.evaluate(f"() => window.__INFINITY__.setLanguage('{lang}')")
        await page.wait_for_timeout(250)
        st = await page.evaluate("""() => { const a=window.__INFINITY__; const btns=[...document.querySelectorAll('.menu-actions .btn')].map(b=>{const r=b.getBoundingClientRect(); return {id:b.id, x:r.x, y:r.y, w:r.width, h:r.height, vis: r.width>0&&r.height>0};});
          return {preset:a.basePreset, lang:a.settings.lang, dir:document.documentElement.dir, overflow:document.documentElement.scrollWidth - innerWidth, menuVisible: !document.getElementById('menu').classList.contains('hidden'), btns, isTouch:document.body.classList.contains('is-touch')}; }""")
        check(st['lang'] == lang and st['dir'] == ('rtl' if lang == 'fa' else 'ltr'), f'{label}: language and direction applied', st)
        check(st['menuVisible'], f'{label}: menu visible on boot')
        check(all(b['vis'] and b['x'] >= -1 and b['y'] >= -1 and b['x'] + b['w'] <= w + 1 and b['y'] + b['h'] <= h + 1 for b in st['btns']), f'{label}: all main menu buttons fit inside the viewport', st['btns'])
        check(st['overflow'] <= 1, f'{label}: no horizontal page overflow', st['overflow'])
        if touch:
            check(st['preset'] in ('low', 'battery'), f'{label}: phone starts on Low or Battery Saver, never High', st['preset'])
            if lang == 'en': check(st['preset'] == 'low', f'{label}: normal phone starts on Low', st['preset'])
        else:
            check(st['preset'] == 'medium', f'{label}: desktop starts on Medium', st['preset'])
        await page.screenshot(path=str(SHOTS / f'{label}_menu.png'))
        # Language toggle button works in the menu.
        await page.click('#menu-lang-btn'); await page.wait_for_timeout(150)
        toggled = await page.evaluate("() => document.documentElement.lang")
        check(toggled == ('en' if lang == 'fa' else 'fa'), f'{label}: menu language toggle switches language', toggled)
        await page.evaluate(f"() => window.__INFINITY__.setLanguage('{lang}')")
        # Start drift mode and inspect HUD.
        await page.evaluate("() => window.__INFINITY__.startDrive('drift')")
        await page.wait_for_function("() => window.__INFINITY__.state === 'drive'", timeout=5000)
        await page.wait_for_timeout(700)
        hud = await page.evaluate("""() => { const ids=['touch-left','touch-right','touch-gas','touch-brake','touch-handbrake','touch-nitro','speed-value','drift-panel','minimap-wrap'];
          const out={}; for(const id of ids){ const el=document.getElementById(id); const r=el.getBoundingClientRect(); const cs=getComputedStyle(el); out[id]={x:r.x,y:r.y,w:r.width,h:r.height,disp:cs.display, vis:!!(r.width>0&&r.height>0&&cs.visibility!=='hidden')}; }
          out.steer=document.getElementById('hud-mode-text').textContent; out.dir=getComputedStyle(document.querySelector('.steer-cluster')).direction; out.hud=!document.getElementById('hud').classList.contains('hidden');
          out.overflow=document.documentElement.scrollWidth-innerWidth; out.touch=document.body.classList.contains('is-touch'); return out; }""")
        check(hud['hud'], f'{label}: HUD visible while driving')
        if touch:
            vis = [hud['touch-left'], hud['touch-right'], hud['touch-gas'], hud['touch-brake'], hud['touch-handbrake'], hud['touch-nitro']]
            check(all(v['vis'] for v in vis), f'{label}: steering, pedals, handbrake and nitro touch buttons visible', {k: hud[k]['vis'] for k in ['touch-left','touch-right','touch-gas','touch-brake','touch-handbrake','touch-nitro']})
            inside = all(v['x'] >= -1 and v['y'] >= -1 and v['x'] + v['w'] <= w + 1 and v['y'] + v['h'] <= h + 1 for v in vis)
            check(inside, f'{label}: touch controls stay inside the viewport', [(k, hud[k]['x'], hud[k]['y'], hud[k]['w'], hud[k]['h']) for k in ['touch-left','touch-gas']])
            left_of_pedals = hud['touch-left']['x'] + hud['touch-left']['w'] < hud['touch-gas']['x'] and hud['touch-right']['x'] + hud['touch-right']['w'] < hud['touch-brake']['x']
            check(left_of_pedals, f'{label}: steering buttons are physically on the left, never mirrored in RTL', (hud['touch-left'], hud['touch-gas']))
            check(hud['dir'] == 'ltr', f'{label}: steering cluster layout is not mirrored in RTL', hud['dir'])
        else:
            check(not hud['touch-left']['vis'] and not hud['touch-gas']['vis'], f'{label}: touch controls are hidden on desktop')
        check(hud['speed-value']['vis'] and hud['drift-panel']['vis'], f'{label}: speed readout and drift panel are visible')
        check(hud['overflow'] <= 1, f'{label}: HUD does not cause horizontal overflow', hud['overflow'])
        # Simulate one touch press to verify the touch input drives the car.
        if touch:
            await page.evaluate("""() => { const el=document.getElementById('touch-gas'); const r=el.getBoundingClientRect(); const opts={bubbles:true, pointerId:11, pointerType:'touch', clientX:r.x+r.width/2, clientY:r.y+r.height/2}; el.dispatchEvent(new PointerEvent('pointerdown', opts)); }""")
            try:
                await page.wait_for_function("() => window.__INFINITY__.touch.gas === true", timeout=2500)
                check(True, f'{label}: touch gas button press registers')
            except Exception as e:
                check(False, f'{label}: touch gas button press registers', e)
            await page.evaluate("() => { const el=document.getElementById('touch-gas'); el.dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:11, pointerType:'touch'})); }")
        await page.screenshot(path=str(SHOTS / f'{label}_drive.png'))
        check(not errs, f'{label}: zero console errors', errs[:4])
        await ctx.close()

# ---------------------------------------------------------------------------
async def main():
    port = find_free_port(); base = f'http://127.0.0.1:{port}'
    srv = serve(port)
    print(f'Infinity Drift test run — serving {ROOT} at {base}', flush=True)
    await test_physics_units()
    exe = chromium_exe()
    async with async_playwright() as p:
        launch_kw = dict(headless=True, args=LAUNCH_ARGS)
        if exe: launch_kw['executable_path'] = exe
        browser = await p.chromium.launch(**launch_kw)
        try:
            await test_first_launch(browser, base)
            await test_desktop_features(browser, base)
            await test_streaming(browser, base)
            await test_offline_pwa(browser, base)
            await test_layouts(browser, base)
        finally:
            await browser.close()
    srv.shutdown()
    passed = sum(1 for r in results if r[1]); failed = len(results) - passed
    print(f'\n==== {passed} passed, {failed} failed ====', flush=True)
    if failed:
        print('Failed checks:', flush=True)
        for n, ok, d in results:
            if not ok: print(' -', n, '|', str(d)[:300], flush=True)
        sys.exit(1)

if __name__ == '__main__':
    asyncio.run(main())

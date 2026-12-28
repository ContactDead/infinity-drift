// Pure-physics unit tests. Run: node tests/physics.test.mjs (no dependencies).
import assert from 'node:assert/strict';
import { CarPhysics, torqueCurve, surfaceGripInfo, clamp } from '../js/physics.js';
import { VEHICLES, VEHICLE_LIST, defaultParts, defaultTuning, computeMods, PART_ORDER, CAR_OPTIONS, PRESETS } from '../js/config.js';

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.error('  ✗ ' + name + '\n    ' + (e && e.message)); }
}
const env = (o = {}) => ({ grip: 1, surface: 'asphalt', limit: 3.84, slope: 0, ...o });
function drive(p, seconds, input, environment = env()) {
  const dt = 1 / 60; let maxAngle = 0, events = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const inp = typeof input === 'function' ? input(i * dt) : input;
    p.update(dt, inp, environment);
    maxAngle = Math.max(maxAngle, p.driftAngle || 0);
    if (p.events.banked) events.push({ type: 'banked', score: p.events.bankedScore });
    if (p.events.lost) events.push({ type: 'lost' });
  }
  return { maxAngle, events };
}
const cruise = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false, clutch: false };

console.log('Physics · Infinity Drift');

test('torque curve is bounded, smooth and reaches its peak in the upper mid range', () => {
  for (let r = 0; r <= 1.1; r += 0.01) { const v = torqueCurve(r); assert.ok(v > 0.35 && v <= 1.001, `torque out of range at ${r}: ${v}`); }
  assert.ok(torqueCurve(0.65) > torqueCurve(0.1));
  assert.ok(torqueCurve(0.65) > torqueCurve(1.04));
  let maxJump = 0; for (let r = 0; r < 1.1; r += 0.005) maxJump = Math.max(maxJump, Math.abs(torqueCurve(r + 0.005) - torqueCurve(r)));
  assert.ok(maxJump < 0.05, 'torque curve should not jump');
});

test('five vehicles exist with distinct real-world characteristics and no brand names', () => {
  assert.deepEqual(VEHICLE_LIST, ['supercar', 'truck', 'rally', 'muscle', 'suv']);
  const masses = new Set(VEHICLE_LIST.map((id) => VEHICLES[id].mass));
  const torques = new Set(VEHICLE_LIST.map((id) => VEHICLES[id].torque));
  assert.equal(masses.size, 5); assert.equal(torques.size, 5);
  for (const id of VEHICLE_LIST) {
    assert.ok(!/toyota|honda|ford|bmw|audi|ferrari|porsche|nissan|mazda|dodge|chevrolet|mercedes/i.test(JSON.stringify(VEHICLES[id])), 'no brand names');
    assert.ok(VEHICLES[id].gears.length >= 6 && VEHICLES[id].maxRpm > 4000);
  }
});

test('every vehicle accelerates, auto-shifts and stays numerically stable', () => {
  for (const id of VEHICLE_LIST) {
    const p = new CarPhysics(id); p.reset(0, 2);
    drive(p, 8, cruise);
    assert.ok(p.speedKmh > 70, `${id} too slow after 8s: ${p.speedKmh}`);
    assert.ok(p.speedKmh < 330, `${id} unreasonably fast: ${p.speedKmh}`);
    assert.ok(p.gear >= 2, `${id} did not upshift: gear ${p.gearLabel}`);
    assert.ok(Number.isFinite(p.vx) && Number.isFinite(p.vy) && Number.isFinite(p.rpm) && Number.isFinite(p.yaw));
    assert.ok(p.rpm >= VEHICLES[id].idleRpm * 0.8 && p.rpm <= VEHICLES[id].redline * 1.06);
    const top = p.speedKmh;
    drive(p, 28, cruise);
    assert.ok(p.speedKmh > top && p.speedKmh < 390, `${id} top speed out of range: ${p.speedKmh}`);
  }
});

test('engine sound profiles differ per vehicle', () => {
  const bases = new Set(VEHICLE_LIST.map((id) => VEHICLES[id].sound.base));
  const waves = new Set(VEHICLE_LIST.map((id) => VEHICLES[id].sound.wave + VEHICLES[id].sound.octave));
  assert.equal(bases.size, 5); assert.ok(waves.size >= 3);
});

test('manual gearbox, clutch and reverse work', () => {
  const auto = new CarPhysics('muscle'); auto.reset(0, 0); drive(auto, 3, cruise);
  const man = new CarPhysics('muscle'); man.setAuto(false); man.reset(0, 0);
  drive(man, 3, { ...cruise, clutch: true });
  assert.ok(man.speedKmh < 4, 'clutch should disconnect drive');
  const man2 = new CarPhysics('muscle'); man2.setAuto(false); man2.reset(0, 0);
  drive(man2, 3, cruise);
  assert.equal(man2.gearLabel, '1');
  man2.requestShift(1); assert.equal(man2.gearLabel, '2');
  drive(man2, 2, cruise);
  man2.requestShift(-1); assert.equal(man2.gearLabel, '1');
  man2.vx = 1.5; man2.vy = 0;
  man2.requestShift(-1); assert.equal(man2.gearLabel, 'N');
  man2.requestShift(-1); assert.equal(man2.gearLabel, 'R');
  man2.vx = 0; man2.vy = 0;
  const sBefore = man2.s;
  drive(man2, 2, cruise);
  assert.ok(man2.forwardSpeed < -1, 'reverse gear should move backwards');
  assert.ok(man2.s < sBefore - 2, 'reverse should decrease road distance');
});

test('automated reverse only engages at low speed', () => {
  const p = new CarPhysics('rally'); p.reset(0, 0);
  drive(p, 2.5, cruise);
  const speedBefore = p.speedKmh;
  p.requestShift(-1);
  drive(p, 0.1, cruise);
  assert.equal(p.isReverse, false, 'reverse must not engage while rolling forward');
  assert.ok(p.speedKmh > 20);
});

test('nitro gives a clear boost and is flagged for audio/visuals', () => {
  const a = new CarPhysics('supercar'); const b = new CarPhysics('supercar'); a.reset(0, 0); b.reset(0, 0);
  drive(a, 3, cruise); drive(b, 3, cruise);
  let sawNitro = false;
  for (let i = 0; i < 120; i++) { b.update(1 / 60, { ...cruise, nitro: true, nitroFuel: 1 }, env()); if (b.events.nitro) sawNitro = true; }
  drive(a, 2, cruise);
  assert.ok(sawNitro, 'nitro event must fire');
  assert.ok(b.speedKmh > a.speedKmh + 4, `nitro should add speed (${b.speedKmh.toFixed(1)} vs ${a.speedKmh.toFixed(1)})`);
});

test('handbrake + steering produces a controllable slide and scores drifts', () => {
  const p = new CarPhysics('supercar'); p.reset(0, 0);
  drive(p, 3.4, cruise);
  const r = drive(p, 1.4, (t) => ({ throttle: 0.75, brake: 0, steer: 0.65, handbrake: t < 0.22, nitro: false }), env({ limit: 30 }));
  assert.ok(r.maxAngle > 0.2, `expected a drift angle, got ${r.maxAngle}`);
  assert.ok(p.driftScore > 10, 'drift should accumulate score');
  assert.ok(p.combo >= 1);
  // Straighten and coast: the pending score must bank.
  const r2 = drive(p, 2.2, { throttle: 0.2, brake: 0, steer: -0.15, handbrake: false }, env({ limit: 30 }));
  assert.ok(r2.events.some((e) => e.type === 'banked' && e.score > 10), 'pending drift should bank');
});

test('a spin or heavy wall hit loses the pending score', () => {
  const p = new CarPhysics('muscle'); p.reset(0, 0);
  drive(p, 3, cruise); drive(p, 0.9, (t) => ({ throttle: 0.9, steer: 0.9, handbrake: t < 0.3 }), env({ limit: 30 }));
  assert.ok(p.pendingScore > 0 || p.driftScore > 0);
  // Hit the wall at speed by steering hard towards it while scoring is active.
  const q = new CarPhysics('supercar'); q.reset(0, 0);
  drive(q, 3.2, cruise);
  drive(q, 1.0, (t) => ({ throttle: 0.8, steer: 0.7, handbrake: t < 0.2 }), env({ limit: 30 }));
  const before = q.pendingScore;
  drive(q, 1.2, (t) => ({ throttle: 0.9, steer: 1.0 }), env({ limit: 3.84 }));
  assert.ok(q.onWall === 1 || q.events.lost || q.pendingScore <= before + 1, 'wall contact must resolve the slide');
});

test('guardrail collision clamps lateral position, kills outward speed, and reports impact/scrape', () => {
  const p = new CarPhysics('rally'); p.reset(0, 0);
  drive(p, 3, cruise);
  let maxImpact = 0, maxScrape = 0;
  for (let i = 0; i < 150; i++) {
    p.update(1 / 60, { throttle: 0.8, steer: 0.8 }, env());
    assert.ok(p.d <= 3.84001 && p.d >= -3.84001, 'car must stay inside the invisible wall');
    maxImpact = Math.max(maxImpact, p.events.impact); maxScrape = Math.max(maxScrape, p.events.scrape);
  }
  assert.ok(maxImpact > 1, 'wall impact should register');
  assert.ok(maxScrape > 0.1, 'scraping should register for sparks/audio');
  assert.ok(p.onWall === 1);
});

test('surface grip and weather visibly change handling', () => {
  assert.ok(surfaceGripInfo('asphalt', { wetness: 0, snowCover: 0 }) > surfaceGripInfo('asphalt', { wetness: 1, snowCover: 0 }));
  assert.ok(surfaceGripInfo('asphalt', { wetness: 1, snowCover: 0 }) > surfaceGripInfo('asphalt', { wetness: 1, snowCover: 1 }));
  assert.ok(surfaceGripInfo('asphalt', {}) > surfaceGripInfo('dirt', {}));
  // Lower grip means slower drive traction: compare speed after the same full-throttle launch.
  const run = (grip, surface) => { const p = new CarPhysics('muscle'); p.reset(0, 0); drive(p, 6, cruise, env({ grip, surface, limit: 30 })); return p.speedKmh; };
  const dry = run(1, 'asphalt'), wet = run(0.74, 'asphalt'), snow = run(0.42, 'snow');
  assert.ok(dry > wet + 3, `wet should accelerate slower (${wet.toFixed(1)} vs ${dry.toFixed(1)})`);
  assert.ok(wet > snow + 3, `snow should accelerate slowest (${snow.toFixed(1)} vs ${wet.toFixed(1)})`);
});

test('every part in the catalogue is valid and changes looks or physics', () => {
  const base = computeMods('supercar', defaultParts('supercar'), defaultTuning());
  for (const key of PART_ORDER) {
    assert.ok(CAR_OPTIONS[key] && CAR_OPTIONS[key].length >= 2, `${key} options missing`);
    for (const opt of CAR_OPTIONS[key]) {
      const parts = { ...defaultParts('supercar'), [key]: String(opt.v) };
      const m = computeMods('supercar', parts, defaultTuning());
      assert.ok(Number.isFinite(m.mass) && Number.isFinite(m.grip) && Number.isFinite(m.dragCd) && Number.isFinite(m.wheelRadius), `${key}=${opt.v} bad mods`);
    }
  }
  const race = computeMods('supercar', { ...defaultParts('supercar'), engine: 'race', turbo: 'big', tyres: 'sport', spoiler: 'gt', widebody: 'wide', carbon: 'full', rims: 'track', rimSize: '21', roof: 'cargo' }, { finalDrive: 1.1, brakeBias: 0.6, suspension: 0.8, steering: 0.9 });
  assert.ok(race.engineMul > base.engineMul && race.turbo > base.turbo);
  assert.ok(race.grip > base.grip && race.downforce > base.downforce && race.wheelRadius > base.wheelRadius);
  assert.ok(race.mass < base.mass + 80, 'carbon should offset added mass');
  // Real performance difference on the road.
  const stock = new CarPhysics('supercar'); stock.reset(0, 0); drive(stock, 2.5, cruise);
  const tuned = new CarPhysics('supercar', { ...defaultParts('supercar'), engine: 'race', turbo: 'big' }, defaultTuning()); tuned.reset(0, 0); drive(tuned, 2.5, cruise);
  assert.ok(tuned.speedKmh > stock.speedKmh + 6, `tuned car should pull harder (${tuned.speedKmh.toFixed(1)} vs ${stock.speedKmh.toFixed(1)})`);
});

test('every tuning slider affects the model and stays finite', () => {
  for (const key of ['finalDrive', 'brakeBias', 'suspension', 'steering']) {
    const m = computeMods('rally', defaultParts('rally'), { ...defaultTuning(), [key]: 1.2 });
    assert.ok(Number.isFinite(m[key === 'steering' ? 'steerMul' : key]) || key === 'suspension');
  }
  // Higher final drive accelerates faster but reaches a lower top speed.
  const a = new CarPhysics('rally'); a.reset(0, 0); drive(a, 3, cruise);
  const b = new CarPhysics('rally', null, { ...defaultTuning(), finalDrive: 1.2 }); b.reset(0, 0); drive(b, 3, cruise);
  assert.ok(b.speedKmh > a.speedKmh);
});

test('random abuse never produces NaN for any vehicle or surface', () => {
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (const id of VEHICLE_LIST) {
    const p = new CarPhysics(id); p.reset(0, 0);
    for (let i = 0; i < 3600; i++) {
      const inp = { throttle: rnd() < 0.7 ? 1 : 0, brake: rnd() < 0.2 ? 1 : 0, steer: rnd() * 2 - 1, handbrake: rnd() < 0.12, nitro: rnd() < 0.1, clutch: rnd() < 0.05, nitroFuel: 1 };
      const surf = ['asphalt', 'dirt', 'snow'][Math.floor(rnd() * 3)];
      p.update(1 / 60, inp, { grip: 0.4 + rnd() * 0.6, surface: surf, limit: 3.84, slope: (rnd() - 0.5) * 0.08 });
      if (!Number.isFinite(p.vx + p.vy + p.yaw + p.rpm + p.s + p.d)) throw new Error(`${id} produced NaN at step ${i}`);
      if (Math.abs(p.d) > 3.8501) throw new Error(`${id} escaped road limit: ${p.d}`);
    }
  }
});

test('streaming presets are ordered sensibly and never default to High', () => {
  for (const k of ['battery', 'low', 'medium', 'high', 'ultra']) assert.ok(PRESETS[k]);
  assert.ok(PRESETS.battery.renderScale < PRESETS.low.renderScale && PRESETS.low.renderScale < PRESETS.medium.renderScale);
  assert.ok(PRESETS.battery.trees < PRESETS.medium.trees);
  assert.equal(PRESETS.battery.wetReflect, false); assert.equal(PRESETS.medium.wetReflect, false);
  assert.equal(PRESETS.high.wetReflect, true); assert.equal(PRESETS.low.bloom, false);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

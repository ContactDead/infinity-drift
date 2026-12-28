// Pure vehicle dynamics for Infinity Drift. No DOM or Three.js imports so it can be unit-tested in Node.
import { VEHICLES, defaultParts, defaultTuning, computeMods } from './config.js';

export const G = 9.81;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const moveTowards = (cur, target, maxDelta) => {
  if (Math.abs(target - cur) <= maxDelta) return target;
  return cur + Math.sign(target - cur) * maxDelta;
};
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export function torqueCurve(rpmNorm) {
  const x = clamp(rpmNorm, 0, 1.05);
  const bell = Math.sin(clamp((x - 0.1) / 0.82, 0, 1) * Math.PI);
  const limiter = 1 - clamp((x - 0.97) / 0.1, 0, 0.34);
  return clamp(0.58 + 0.44 * bell, 0.4, 1.0) * limiter;
}

export class CarPhysics {
  constructor(vehicleId = 'supercar', parts = null, tuning = null) {
    this.vehicleId = vehicleId;
    this.setup(vehicleId, parts, tuning);
    this.reset(0, 0);
    this.driftScore = 0;
    this.bestCombo = 1;
    this.pendingScore = 0;
    this.combo = 1;
    this.driftActive = false;
    this.driftTimer = 0;
    this.noDriftTimer = 0;
  }

  setup(vehicleId, parts, tuning) {
    const prevParts = this.parts || defaultParts(vehicleId);
    this.vehicleId = vehicleId;
    this.v = VEHICLES[vehicleId];
    this.parts = parts || defaultParts(vehicleId);
    this.tuning = tuning || defaultTuning();
    // keep paint when only physics is rebuilt
    if (!parts) this.parts.paint = prevParts.paint || this.v.defaultPaint;
    this.mods = computeMods(vehicleId, this.parts, this.tuning);
    // Upgraded engines and turbos add a power surplus on top of the traction-limited base force.
    const baseMods = computeMods(vehicleId, defaultParts(vehicleId), this.tuning);
    const powerScore = (m) => m.engineMul * (1 + m.turbo * 0.5);
    this.mods.extraPower = Math.max(0, powerScore(this.mods) - powerScore(baseMods));
    this.mass = this.mods.mass;
    this.wheelRadius = this.mods.wheelRadius;
  }

  reset(s = 0, d = 0, heading = 0) {
    this.s = s; this.d = d; this.yaw = heading;
    this.vx = 0; this.vy = 0; this.yawRate = 0;
    this.gear = 1; this.reverseReq = false;
    if (this.autoBox === undefined) this.autoBox = true;
    this.currentGear = 1; // 2 = reverse, 1 = neutral, 0 = drive
    this.rpm = this.v.idleRpm; this.boost = 0; this.throttleSm = 0; this.brakeSm = 0;
    this.steerSm = 0; this.handbrakeSm = 0;
    this.shiftTimer = 0; this.autoShiftCooldown = 0.6; this.clutchSm = 0; this.clutchTarget = 0;
    this.wheelspin = 0; this.slipF = 0; this.slipR = 0; this.ax = 0; this.ay = 0;
    this.engineTorque = 0; this.power = 0; this.drifting = false; this.driftAngle = 0;
    this.pendingScore = 0; this.combo = 1; this.driftTimer = 0; this.noDriftTimer = 0; this.driftActive = false;
    this.events = { blowOff: false, shifted: false, banked: false, bankedScore: 0, lost: false, scrape: 0, impact: 0, wheelspin: 0, backfire: false, nitro: false };
    this.onWall = 0; this.onWallSide = 0;
  }

  get speed() { return Math.hypot(this.vx, this.vy); }
  get speedKmh() { return this.speed * 3.6; }
  get forwardSpeed() { return this.vx * Math.cos(this.yaw) + this.vy * Math.sin(this.yaw); }
  get lateralSpeed() { return -this.vx * Math.sin(this.yaw) + this.vy * Math.cos(this.yaw); }
  get rpmNorm() { return clamp(this.rpm / this.v.maxRpm, 0, 1.1); }
  get gearLabel() {
    if (!this.autoBox) return this.gear < 0 ? 'R' : this.gear === 0 ? 'N' : String(this.gear);
    return this.currentGear === 2 ? 'R' : this.currentGear === 1 ? 'N' : String(this.gear);
  }
  get isReverse() { return this.autoBox ? this.currentGear === 2 : this.gear < 0; }
  get gearRatio() {
    if (this.isReverse) return -3.3;
    const g = this.autoBox ? Math.max(1, this.gear) : this.gear;
    return this.v.gears[clamp(g - 1, 0, this.v.gears.length - 1)] || 1;
  }

  setAuto(isAuto) {
    if (this.autoBox === isAuto) return;
    this.autoBox = isAuto;
    this.gear = Math.max(1, Math.abs(this.gear));
    this.currentGear = 0;
    this.autoShiftCooldown = 0.3;
  }

  requestShift(dir) {
    // dir +1 = up, -1 = down
    if (this.autoBox) {
      if (dir < 0) {
        this.reverseReq = !this.reverseReq;
        if (this.reverseReq && this.forwardSpeed > 1.5) this.reverseReq = false;
      } else {
        this.reverseReq = false;
      }
      return;
    }
    if (this.clutchSm < 0.3) {
      // still allow an aggressive shift, with a little jolt
      this.shiftTimer = 0.16;
    }
    let g = this.gear + dir;
    if (g > this.v.gears.length) g = this.v.gears.length;
    if (g < -1) g = -1;
    if (g === -1 && this.forwardSpeed > 2.5) return; // do not grind reverse while moving forward
    if (g === 1 && this.forwardSpeed < -2.5) return;
    this.gear = g;
    if (g >= 1) this.reverseReq = false;
    this.shiftTimer = 0.14;
    this.events.shifted = true;
  }

  update(dt, input, env = {}) {
    dt = clamp(dt, 0.0005, 0.04);
    const ev = this.events;
    ev.blowOff = false; ev.shifted = false; ev.banked = false; ev.bankedScore = 0; ev.lost = false;
    ev.scrape = 0; ev.impact = 0; ev.wheelspin = 0; ev.backfire = false; ev.nitro = false;

    const v = this.v, mods = this.mods, m = this.mass;
    const halfLimit = env.limit ?? 3.84;
    const gripMul = env.grip ?? 1;
    const surface = env.surface || 'asphalt';
    const nitroInput = input.nitro && (input.nitroFuel ?? 1) > 0.01;

    // Smooth driver inputs so keyboard/touch feels analogue.
    this.throttleSm = moveTowards(this.throttleSm, clamp(input.throttle || 0, 0, 1), dt * 5.5);
    this.brakeSm = moveTowards(this.brakeSm, clamp(input.brake || 0, 0, 1), dt * 8);
    this.handbrakeSm = moveTowards(this.handbrakeSm, input.handbrake ? 1 : 0, dt * 9);
    this.clutchTarget = input.clutch ? 1 : 0;
    this.clutchSm = moveTowards(this.clutchSm, this.clutchTarget, dt * 7);
    const steerInput = clamp(input.steer || 0, -1, 1);
    const steerSpeed = Math.abs(steerInput) < Math.abs(this.steerSm) || Math.sign(steerInput) !== Math.sign(this.steerSm) ? 5.5 : 3.4;
    this.steerSm = moveTowards(this.steerSm, steerInput, dt * steerSpeed);
    // Less steering lock at high speed for stability.
    const speedSteer = lerp(1.0, 0.32, clamp(this.speed / 68, 0, 1));
    const steerAngle = this.steerSm * v.steerLock * (mods.steerMul || 1) * speedSteer;
    this.steerAngle = steerAngle;

    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.autoShiftCooldown = Math.max(0, this.autoShiftCooldown - dt);

    // Gear logic.
    if (this.autoBox) {
      if (this.reverseReq) {
        if (this.forwardSpeed < 0.8) { this.currentGear = 2; }
        else { this.reverseReq = false; this.currentGear = 0; }
      } else if (this.currentGear === 2) {
        if (this.throttleSm > 0.25 && this.forwardSpeed > -0.8) { this.currentGear = 0; this.gear = 1; this.autoShiftCooldown = 0.3; }
      } else {
        this.currentGear = 0;
        if (this.forwardSpeed < -0.5) { this.currentGear = 2; }
      }
      if (this.currentGear !== 2) {
        const ratioRpm = Math.abs(this.forwardSpeed) / this.wheelRadius * this.v.gears[this.gear - 1] * v.finalDrive * (mods.finalDrive || 1) * 60 / (2 * Math.PI);
        if (this.autoShiftCooldown <= 0) {
          const upAt = v.redline * 0.9;
          const downAt = v.redline * 0.34;
          if (ratioRpm > upAt && this.gear < v.gears.length) {
            this.gear++; this.autoShiftCooldown = 0.38; this.shiftTimer = 0.13; ev.shifted = true;
            if (this.throttleSm > 0.6) ev.backfire = true;
          } else if (ratioRpm < downAt && this.gear > 1) {
            this.gear--; this.autoShiftCooldown = 0.42; this.shiftTimer = 0.1; ev.shifted = true;
          }
        }
      }
    }

    const reverse = this.isReverse;
    const gearAbs = this.gearRatio;
    const ratio = Math.abs(gearAbs);
    const driveFactor = this.autoBox ? 1 : lerp(1, 0.0, this.clutchSm);
    const inGear = this.autoBox ? (this.currentGear === 0 ? 1 : 0) : (this.gear !== 0 ? 1 : 0);

    // Engine speed follows wheel speed through the drivetrain (or free revs with clutch).
    const wheelRpm = this.speed / this.wheelRadius * ratio * (v.finalDrive * (mods.finalDrive || 1)) * 60 / (2 * Math.PI);
    let targetRpm = Math.max(v.idleRpm, wheelRpm);
    if (this.autoBox && (this.currentGear === 1 || this.shiftTimer > 0)) targetRpm = v.idleRpm + this.throttleSm * (v.redline - v.idleRpm) * 0.55;
    if (!this.autoBox && (this.gear === 0 || this.clutchSm > 0.4)) targetRpm = v.idleRpm + this.throttleSm * (v.redline - v.idleRpm) * 0.85;
    if (wheelRpm > v.redline) targetRpm = Math.min(wheelRpm, v.redline * 1.03);
    this.rpm = lerp(this.rpm, clamp(targetRpm, v.idleRpm * 0.9, v.redline * 1.04), clamp(dt * 13, 0, 1));

    // Turbo spool and blow-off.
    const spool = clamp((this.rpm / v.maxRpm - 0.18) / 0.5, 0, 1);
    const boostTarget = mods.turbo > 0 ? this.throttleSm * mods.turbo * spool : 0;
    const prevBoost = this.boost;
    const boostRate = boostTarget > this.boost ? 2.4 + 3.2 * spool : 5.5;
    this.boost = moveTowards(this.boost, boostTarget, dt * boostRate);
    if (prevBoost > 0.22 && this.boost < prevBoost - 0.12 && this.throttleSm < 0.3 && mods.turbo > 0) ev.blowOff = true;

    // Forces in the car frame.
    const cosY = Math.cos(this.yaw), sinY = Math.sin(this.yaw);
    let vf = this.vx * cosY + this.vy * sinY;
    let vl = -this.vx * sinY + this.vy * cosY;
    const speed = Math.hypot(vf, vl);
    const eps = 0.6;

    const curve = torqueCurve(this.rpm / v.maxRpm);
    const boostMul = 1 + this.boost * 0.7 + (nitroInput ? 0.9 * (v.nitro || 1) : 0);
    const shiftCut = this.shiftTimer > 0 ? 0.25 : 1;
    let torque = v.torque * mods.engineMul * curve * boostMul * this.throttleSm * driveFactor * inGear * shiftCut;
    if (nitroInput && this.throttleSm > 0.1) { torque += v.torque * 0.6 * mods.engineMul * (v.nitro || 1); ev.nitro = true; }
    if (reverse) torque = -torque;
    const gearRatioEffective = reversalSafe(reverse, ratio, mods.finalDrive || 1, v.finalDrive);
    const driveForceWheel = torque * gearRatioEffective * v.gearEff / this.wheelRadius;
    this.engineTorque = torque;
    this.power = torque * this.rpm * Math.PI / 30 / 1000;

    // Surface friction coefficient.
    const baseMu = mods.grip * gripMul * (surface === 'dirt' ? (mods.dirtGrip || 1) * 0.86 : surface === 'snow' ? 0.84 : 1);
    const mu = clamp(baseMu, 0.2, 2.0);

    // Weight transfer (uses previous acceleration).
    const L = v.wheelBase;
    const a = clamp(-v.rearAxle, 0.1, 10), b = clamp(v.frontAxle, 0.1, 10);
    const hCg = v.cg;
    const transfer = clamp(m * this.ax * hCg / L, -m * G * 0.35, m * G * 0.35);
    const downforce = 0.5 * 1.2 * mods.downforce * v.area * speed * speed * 0.35;
    let loadF = Math.max(m * G * 0.12, m * G * v.frontWeight - transfer * 0.82) + downforce * 0.45;
    let loadR = Math.max(m * G * 0.12, m * G * (1 - v.frontWeight) + transfer * 0.82) + downforce * 0.55;
    const frontLimit = mu * loadF;
    const rearLimit = mu * loadR * mods.rearGripMul;

    // Split the drive force across the axles.
    let fDriveF = 0, fDriveR = 0;
    if (v.drive === 'awd') { fDriveF = driveForceWheel * 0.42; fDriveR = driveForceWheel * 0.58; }
    else if (v.drive === 'fwd') { fDriveF = driveForceWheel; }
    else { fDriveR = driveForceWheel; }

    // Longitudinal tyre forces with traction limits; overflow becomes wheelspin.
    const wheelspinThreshold = 0.9;
    let wheelspin = 0;
    if (Math.abs(fDriveR) > rearLimit * wheelspinThreshold) {
      wheelspin = (Math.abs(fDriveR) - rearLimit * wheelspinThreshold) / Math.max(1, rearLimit);
      fDriveR = Math.sign(fDriveR) * rearLimit * wheelspinThreshold;
    }
    if (Math.abs(fDriveF) > frontLimit * wheelspinThreshold) fDriveF = Math.sign(fDriveF) * frontLimit * wheelspinThreshold;
    this.wheelspin = lerp(this.wheelspin, clamp(wheelspin, 0, 1.5), clamp(dt * 10, 0, 1));
    ev.wheelspin = this.wheelspin;

    // Brakes and handbrake.
    const brakeInput = this.brakeSm;
    const bias = mods.brakeBias ?? 0.62;
    const totalBrake = brakeInput * m * 12.5;
    const brakeF = totalBrake * bias;
    const brakeR = totalBrake * (1 - bias);
    const hb = this.handbrakeSm * m * 5.4;
    const rollK = (0.014 + (surface === 'dirt' ? 0.02 : 0) + (surface === 'snow' ? 0.03 : 0)) * mods.rollRes;
    let fx = fDriveF + fDriveR;
    if (nitroInput) fx += 0.22 * m * G * (v.nitro || 1);
    if (mods.extraPower > 0) fx += mods.extraPower * m * 4.2 * this.throttleSm * clamp(1 - speed / 135, 0, 1) * inGear * driveFactor;

    // Longitudinal tyre grip circle approximate: scrub speed against brake forces.
    const dirVf = Math.sign(vf);
    const brakeOppose = (f) => -dirVf * Math.min(f, Math.abs(vf) * m / dt * 0.9);
    fx += brakeOppose(brakeF) + brakeOppose(brakeR) + brakeOppose(hb);
    // Engine braking off throttle.
    if (inGear && this.throttleSm < 0.15 && Math.abs(vf) > 0.5) {
      fx += -dirVf * (v.maxRpm - this.rpm) * 0.006 * ratio * inGear * (this.autoBox ? 1 : driveFactor);
    }
    // Aerodynamic drag, rolling resistance, slope.
    fx += -0.5 * 1.2 * mods.dragCd * v.area * vf * Math.abs(vf);
    fx += -dirVf * rollK * m * G * (Math.abs(vf) > 0.15 ? 1 : 0);
    if (env.slope) fx += -m * G * Math.sin(env.slope);

    // Slip angles and lateral tyre forces.
    const slipFront = Math.atan2(vl + this.yawRate * a, Math.abs(vf) + eps) - steerAngle * Math.sign(reverse ? -1 : 1);
    const slipRear = Math.atan2(vl - this.yawRate * b, Math.abs(vf) + eps);
    this.slipF = slipFront; this.slipR = slipRear;

    let rearGripScale = 1;
    // Power oversteer: spinning rears lose lateral authority.
    rearGripScale *= 1 - clamp(this.wheelspin, 0, 1) * 0.38;
    // Handbrake locks the rear axle.
    rearGripScale *= 1 - hb / (m * 5.4) * 0.84;
    // Throttle-induced rear breakaway gives controllable drift even before full wheelspin.
    if (v.drive === 'rwd' && this.throttleSm > 0.5 && Math.abs(vf) > 4) rearGripScale *= 1 - 0.24 * (this.throttleSm - 0.5) / 0.5;
    const frontPeak = mu * loadF;
    const rearPeak = mu * loadR * mods.rearGripMul * rearGripScale;
    const cornerStiffF = 6.4, cornerStiffR = 5.4;
    let fyF = -frontPeak * Math.tanh(slipFront * cornerStiffF);
    let fyR = -rearPeak * Math.tanh(slipRear * cornerStiffR);
    // Combined slip: longitudinal force uses up some of the friction circle.
    const longUseF = clamp(Math.abs(fDriveF + brakeF * Math.sign(vf)) / Math.max(1, frontLimit), 0, 1);
    const longUseR = clamp(Math.abs(fDriveR + (brakeR + hb) * Math.sign(vf)) / Math.max(1, mu * loadR), 0, 1);
    fyF *= Math.sqrt(Math.max(0.15, 1 - longUseF * longUseF * 0.55));
    fyR *= Math.sqrt(Math.max(0.12, 1 - longUseR * longUseR * 0.5));

    // Very low speed: lateral forces should not push a parked car sideways.
    const lowSpeed = clamp(speed / 1.2, 0, 1);
    fyF *= lowSpeed; fyR *= lowSpeed;
    const lateralDamp = speed < 1.5 ? -vl * m * 2.2 : 0;
    const fy = fyF * Math.cos(steerAngle) + fyR + lateralDamp;

    // Yaw moment.
    const inertia = m * (v.length * v.length + v.width * v.width) / 12 * 0.9;
    let yawMoment = a * fyF * Math.cos(steerAngle) - b * fyR;
    // Self-aligning damping, gentler while drifting so slides hold.
    yawMoment -= this.yawRate * (Math.abs(vf) > 3 ? 260 : 900) * (this.handbrakeSm > 0.2 ? 0.22 : 1);
    let yawAccel = yawMoment / inertia;
    // Prevent a stationary car from spinning like a top.
    if (speed < 0.8 && this.throttleSm < 0.05) { yawAccel *= 0.1; fyF = 0; fyR = 0; }

    // Forces act in the car frame at the current heading. Add the resulting velocity change to the
    // world/road velocity WITHOUT rotating existing momentum with the car: that is what allows a
    // car to slide while its nose is already pointing into the corner.
    const dVf = fx / m * dt, dVl = fy / m * dt;
    this.vx += dVf * cosY - dVl * sinY;
    this.vy += dVf * sinY + dVl * cosY;

    // Stop creeping due to rolling resistance at rest.
    if (Math.hypot(this.vx, this.vy) < 0.04 && this.throttleSm < 0.03) { this.vx *= 0.8; this.vy *= 0.8; }

    this.yawRate += yawAccel * dt;
    this.yawRate *= Math.exp(-dt * 0.9);
    this.yawRate = clamp(this.yawRate, -3.4, 3.4);
    this.yaw += this.yawRate * dt;
    this.yaw = wrapAngle(this.yaw);

    this.ax = lerp(this.ax, clamp(fx / m, -25, 25), clamp(dt * 8, 0, 1));
    this.ay = lerp(this.ay, clamp(fy / m, -25, 25), clamp(dt * 8, 0, 1));

    // Integrate road coordinates.
    this.s += this.vx * dt;
    this.d += this.vy * dt;

    // Wall collision / guardrail scrape.
    this.onWall = 0; this.onWallSide = 0;
    if (halfLimit > 0) {
      if (this.d > halfLimit) {
        this.d = halfLimit; this.onWall = 1; this.onWallSide = 1;
        if (this.vy > 0) {
          ev.impact = Math.max(ev.impact, this.vy);
          this.vy = -this.vy * 0.26;
          this.vx *= 0.975; this.yawRate *= 0.45;
        }
      } else if (this.d < -halfLimit) {
        this.d = -halfLimit; this.onWall = 1; this.onWallSide = -1;
        if (this.vy < 0) {
          ev.impact = Math.max(ev.impact, -this.vy);
          this.vy = -this.vy * 0.26;
          this.vx *= 0.975; this.yawRate *= 0.45;
        }
      }
      if (this.onWall) {
        // Friction along the barrier and a watchable scrape value.
        const sideVel = this.vy * this.onWallSide;
        ev.scrape = clamp(Math.abs(this.vx) / 30, 0, 1) * clamp(1 - sideVel / 4, 0.3, 1) * (Math.abs(this.vx) > 1.5 ? 1 : 0.2);
        this.vx *= Math.exp(-dt * 0.55);
        // Pull heading gently parallel when grinding along.
        this.yaw *= Math.exp(-dt * 1.3);
        this.yawRate *= Math.exp(-dt * 2.2);
      }
    }

    // Speed limiter for reverse.
    const fwd2 = this.vx * Math.cos(this.yaw) + this.vy * Math.sin(this.yaw);
    if (this.isReverse && fwd2 < 0) {
      const lim = -14; // m/s
      if (fwd2 < lim) { const k = lim / fwd2; this.vx *= k; this.vy *= k; }
    }

    // Drift scoring.
    const fwd = this.vx * Math.cos(this.yaw) + this.vy * Math.sin(this.yaw);
    const lat = -this.vx * Math.sin(this.yaw) + this.vy * Math.cos(this.yaw);
    this.driftAngle = Math.abs(Math.atan2(lat, Math.abs(fwd) + 0.25));
    const sp = Math.hypot(this.vx, this.vy);
    const isDrift = sp > 6.5 && this.driftAngle > 0.17 && Math.abs(fwd) > 1.2 && this.onWall === 0;
    if (isDrift) {
      this.driftActive = true; this.noDriftTimer = 0; this.driftTimer += dt;
      this.combo = 1 + Math.min(4, Math.floor(this.driftTimer / 1.4) * 0.5);
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this.pendingScore += sp * (this.driftAngle - 0.12) * 16 * this.combo * dt;
      this.driftScore += sp * (this.driftAngle - 0.12) * 16 * this.combo * dt;
    } else {
      if (this.driftActive) {
        this.noDriftTimer += dt;
        // Spin-out or hard impact loses the pending bank.
        if (Math.abs(wrapAngle(this.yaw + Math.atan2(lat, Math.max(0.1, Math.abs(fwd))))) > 2.3 || ev.impact > 4.5) {
          this.pendingScore = 0; this.driftActive = false; this.driftTimer = 0; this.combo = 1; ev.lost = true;
        } else if (this.noDriftTimer > 0.85) {
          this.driftActive = false; ev.banked = true; ev.bankedScore = this.pendingScore; this.pendingScore = 0; this.driftTimer = 0; this.combo = 1;
        }
      }
    }

    return this;
  }
}

function reversalSafe(reverse, ratio, tuningFinal, baseFinal) {
  // torque already carries the reverse sign via gearRatio; this returns positive ratio.
  return ratio * (tuningFinal || 1) * baseFinal;
}

export function surfaceGripInfo(surface, weather) {
  // weather: {wetness, snowCover}
  const wet = clamp(weather?.wetness || 0, 0, 1);
  const snow = clamp(weather?.snowCover || 0, 0, 1);
  let g = 1;
  if (surface === 'dirt') g *= 0.86;
  if (surface === 'snow') g *= 0.85;
  g *= 1 - wet * 0.24;
  g *= 1 - snow * 0.42;
  if (surface === 'snow') g *= 1 - snow * 0.1;
  return clamp(g, 0.32, 1.05);
}

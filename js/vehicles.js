// Procedural vehicles: exterior, wheels, parts and detailed cockpit interiors.
import * as THREE from 'three';
import { VEHICLES, computeMods, defaultParts, pick } from './config.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------------------
// Shared helpers

let _carbonTex = null;
function carbonTexture() {
  if (_carbonTex) return _carbonTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#15171b'; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) {
    const on = ((x + y) / 8) % 2 === 0;
    g.fillStyle = on ? '#2b2f36' : '#0d0f12'; g.fillRect(x, y, 8, 8);
    g.fillStyle = on ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)'; g.fillRect(x, y, 4, 8);
  }
  _carbonTex = new THREE.CanvasTexture(c); _carbonTex.wrapS = _carbonTex.wrapT = THREE.RepeatWrapping; _carbonTex.repeat.set(4, 4); _carbonTex.colorSpace = THREE.SRGBColorSpace;
  return _carbonTex;
}

let _blobTex = null;
function blobTexture() {
  if (_blobTex) return _blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.92)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.85, 'rgba(0,0,0,0.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _blobTex = new THREE.CanvasTexture(c); return _blobTex;
}

let _envMap = null;
export function makeEnvMap(renderer) {
  if (_envMap) return _envMap;
  const w = 128, h = 64; const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1); // 0 bottom .. 1 top
    let r, g2, b;
    if (v > 0.5) {
      const t = (v - 0.5) * 2;
      r = lerp(190, 70, t); g2 = lerp(210, 130, t); b = lerp(235, 235, t);
      // sun spot
      const dx = (0.72 - 0.5) * 0.5;
      const sy = Math.exp(-Math.pow((v - 0.7) / 0.07, 2));
      r += 180 * sy; g2 += 150 * sy; b += 100 * sy;
    } else {
      const t = 0.5 - v;
      r = lerp(190, 70, Math.min(1, t * 3)); g2 = lerp(210, 68, Math.min(1, t * 3)); b = lerp(235, 62, Math.min(1, t * 3));
    }
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = clamp(r, 0, 255); data[i + 1] = clamp(g2, 0, 255); data[i + 2] = clamp(b, 0, 255); data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  _envMap = pmrem.fromEquirectangular(tex).texture;
  tex.dispose(); pmrem.dispose();
  return _envMap;
}

function finishLook(finish) {
  switch (finish) {
    case 'matte': return { metalness: 0.32, roughness: 0.74, clearcoat: 0.05, clearcoatRoughness: 0.6 };
    case 'satin': return { metalness: 0.5, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 };
    case 'pearl': return { metalness: 0.58, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.06 };
    case 'metallic': return { metalness: 0.78, roughness: 0.28, clearcoat: 1.0, clearcoatRoughness: 0.08 };
    case 'gloss':
    default: return { metalness: 0.36, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.05 };
  }
}

function setShadows(obj, cast) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = false; } });
}

// ---------------------------------------------------------------------------

export class VehicleVisual {
  constructor(vehicleId = 'supercar', parts = null, quality = { clearcoat: true, contactShadows: true, shadow: true, textures: true }) {
    this.group = new THREE.Group(); this.group.name = 'playerCar';
    this.vehicleId = vehicleId;
    this.quality = quality;
    this.parts = parts || defaultParts(vehicleId);
    this.cockpit = false;
    this.flames = [];
    this.wheels = [];
    this.needles = [];
    this.indicatorL = []; this.indicatorR = []; this.tailMats = []; this.headMats = [];
    this.wiperPivots = [];
    this.spin = 0;
    this.screenTimer = 0;
    this.mirrorPlanes = {};
    this._env = null;
    this.build();
  }

  setEnvironment(env) { this._env = env; if (this.bodyMat) { this.bodyMat.envMap = env; this.bodyMat.needsUpdate = true; } }

  disposeGroup(g) {
    g.traverse((o) => {
      if (o.isMesh) {
        if (o.geometry) o.geometry.dispose();
        if (o.userData.ownMaterial && o.material) {
          if (o.material.map && o.material.map.userData && o.material.map.userData.owned) o.material.map.dispose();
          o.material.dispose();
        }
      }
    });
    g.clear();
  }

  build() {
    while (this.group.children.length) { const c = this.group.children[0]; this.group.remove(c); this.disposeGroup(c); }
    this.flames = []; this.wheels = []; this.needles = []; this.indicatorL = []; this.indicatorR = []; this.tailMats = []; this.headMats = []; this.wiperPivots = []; this.mirrorPlanes = {};
    const v = VEHICLES[this.vehicleId];
    this.parts = this.parts || defaultParts(this.vehicleId);
    const mods = computeMods(this.vehicleId, this.parts, null);
    this.mods = mods;
    this.dims = { L: v.length, W: v.width, H: v.height, r: mods.wheelRadius, track: v.track, fz: v.frontAxle, rz: v.rearAxle };
    this.exterior = this._buildExterior(v, mods);
    this.interior = this._buildInterior(v, mods);
    this.group.add(this.exterior, this.interior);
    this.setInteriorMode(this.cockpit);
    this.setQuality(this.quality);
  }

  setQuality(q) {
    this.quality = q;
    if (this.bodyMat) {
      const lk = finishLook(this.parts.finish);
      this.bodyMat.clearcoat = q.clearcoat ? lk.clearcoat : 0;
      this.bodyMat.clearcoatRoughness = lk.clearcoatRoughness;
      this.bodyMat.needsUpdate = true;
    }
    if (this.exterior) {
      setShadows(this.exterior, !!q.shadow);
      this.exterior.traverse((o) => {
        if (o.userData && o.userData.noShadow) o.castShadow = false;
      });
      const blob = this.exterior.getObjectByName('blobShadow');
      if (blob) blob.visible = q.contactShadows !== false;
    }
    if (this.interior) this.interior.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  }

  setInteriorMode(on) {
    this.cockpit = !!on;
    if (this.exterior) this.exterior.visible = !on;
    if (this.interior) this.interior.visible = !!on;
  }

  attachMirrorMaterials(rtCenter, rtLeft, rtRight) {
    const set = (plane, tex) => { if (plane && tex) { plane.material.map = tex; plane.material.color.set(0xffffff); plane.material.needsUpdate = true; } };
    set(this.mirrorPlanes.center, rtCenter); set(this.mirrorPlanes.left, rtLeft); set(this.mirrorPlanes.right, rtRight);
  }

  // ---- Exterior ------------------------------------------------------------
  _makeBodyMaterial() {
    const p = this.parts;
    const lk = finishLook(p.finish);
    if (p.carbon === 'full') {
      return new THREE.MeshPhysicalMaterial({ color: 0x202328, map: carbonTexture(), metalness: 0.35, roughness: 0.22, clearcoat: this.quality.clearcoat ? 1 : 0, clearcoatRoughness: 0.05, envMap: this._env, envMapIntensity: 1.1 });
    }
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(p.paint || '#1268e8'), metalness: lk.metalness, roughness: lk.roughness,
      clearcoat: this.quality.clearcoat ? lk.clearcoat : 0, clearcoatRoughness: lk.clearcoatRoughness,
      envMap: this._env, envMapIntensity: 1.15, sheen: p.finish === 'pearl' ? 0.5 : 0, sheenColor: new THREE.Color(0x88bbff), sheenRoughness: 0.4,
    });
  }

  _buildExterior(v, mods) {
    const g = new THREE.Group(); g.name = 'exterior';
    const d = this.dims, L = d.L, W = d.W, H = d.H, r = d.r;
    const wide = { stock: 0, flares: 0.5, wide: 1 }[this.parts.widebody] || 0;
    const bodyW = W + wide * 0.13;
    const bodyMat = this._makeBodyMaterial(); this.bodyMat = bodyMat;
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.55, metalness: 0.35 });
    const carbonMat = new THREE.MeshPhysicalMaterial({ color: 0x2b3036, map: carbonTexture(), roughness: 0.24, metalness: 0.35, clearcoat: this.quality.clearcoat ? 0.9 : 0, envMap: this._env });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1722, roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.9, envMap: this._env, envMapIntensity: 1.4 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd6dbe2, roughness: 0.16, metalness: 0.95, envMap: this._env });
    const darkChrome = new THREE.MeshStandardMaterial({ color: 0x565e68, roughness: 0.28, metalness: 0.85, envMap: this._env });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xdfeaff, emissive: 0xfff1cc, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.3 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0x4a0808, emissive: 0xff1a10, emissiveIntensity: 0.8, roughness: 0.25 });
    this.headMats.push(headMat); this.tailMats.push(tailMat);
    const tyreMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9, metalness: 0.0 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe8edf4, roughness: 0.24, metalness: 0.62, envMap: this._env, envMapIntensity: 1.8, emissive: 0x10151d, emissiveIntensity: 0.4 });
    const rimDark = new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.35, metalness: 0.8, envMap: this._env });
    this.rimMat = rimMat;

    // Side silhouette in (z, y): z+ is the front of the car.
    const style = v.bodyStyle;
    const floor = 0.3;
    const roofY = H, belt = style === 'pickup' ? 1.02 : style === 'suv' ? 1.12 : style === 'muscle' ? 0.86 : style === 'hatch' ? 0.92 : 0.78;
    const pts = [];
    const rearBase = -L / 2, frontBase = L / 2;
    let roofRear, roofFront, hoodFrontZ, hoodFrontY;
    if (style === 'wedge') {
      roofRear = -0.82; roofFront = 0.22; hoodFrontZ = 1.12; hoodFrontY = belt + 0.02;
      pts.push([rearBase, floor], [rearBase, 0.56], [rearBase + 0.16, 0.78], [-0.95, 0.83], [roofRear - 0.12, roofY - 0.06], [roofRear + 0.16, roofY], [roofFront - 0.12, roofY], [roofFront + 0.28, belt + 0.03], [hoodFrontZ, hoodFrontY], [frontBase - 0.16, 0.56], [frontBase, 0.44], [frontBase, floor]);
    } else if (style === 'pickup') {
      roofRear = -0.25; roofFront = 0.42; hoodFrontZ = 1.45; hoodFrontY = 1.06;
      pts.push([rearBase, floor], [rearBase, 0.96], [-0.18, 0.96], [-0.22, 0.98], [roofRear + 0.08, roofY - 0.04], [roofRear + 0.24, roofY], [roofFront - 0.05, roofY], [roofFront + 0.32, 1.06], [hoodFrontZ, hoodFrontY], [frontBase - 0.08, 0.92], [frontBase, 0.74], [frontBase, floor]);
    } else if (style === 'hatch') {
      roofRear = -1.38; roofFront = 0.28; hoodFrontZ = 1.22; hoodFrontY = 0.95;
      pts.push([rearBase, floor], [rearBase, 0.72], [rearBase + 0.08, 0.9], [roofRear - 0.05, 0.94], [roofRear + 0.12, roofY - 0.02], [roofRear + 0.3, roofY], [roofFront, roofY], [roofFront + 0.38, 0.96], [hoodFrontZ, hoodFrontY], [frontBase - 0.08, 0.78], [frontBase, 0.6], [frontBase, floor]);
    } else if (style === 'muscle') {
      roofRear = -0.9; roofFront = -0.05; hoodFrontZ = 1.25; hoodFrontY = 0.9;
      pts.push([rearBase, floor], [rearBase, 0.72], [rearBase + 0.05, 0.87], [-0.95, 0.9], [roofRear - 0.08, roofY - 0.08], [roofRear + 0.16, roofY], [roofFront - 0.08, roofY], [roofFront + 0.34, 0.9], [hoodFrontZ, hoodFrontY], [frontBase - 0.06, 0.8], [frontBase, 0.66], [frontBase, floor]);
    } else { // suv
      roofRear = -1.72; roofFront = 0.45; hoodFrontZ = 1.42; hoodFrontY = 1.16;
      pts.push([rearBase, floor], [rearBase, 0.84], [rearBase + 0.06, 1.12], [roofRear - 0.05, 1.16], [roofRear + 0.14, roofY - 0.02], [roofRear + 0.32, roofY], [roofFront, roofY], [roofFront + 0.34, 1.16], [hoodFrontZ, hoodFrontY], [frontBase - 0.08, 0.98], [frontBase, 0.78], [frontBase, floor]);
    }
    this.cabin = { roofRear, roofFront, belt, roofY, hoodFrontZ, hoodFrontY };

    const shape = new THREE.Shape();
    pts.forEach(([z, y], i) => { if (i === 0) shape.moveTo(z, y); else shape.lineTo(z, y); });
    shape.closePath();
    const extrudeDepth = bodyW - 0.18;
    const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: extrudeDepth, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.055, bevelSegments: 3, curveSegments: 4 });
    bodyGeo.translate(0, 0, -extrudeDepth / 2);
    bodyGeo.rotateY(-Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, bodyMat); body.name = 'body';
    g.add(body);

    // Lower rocker / sill
    const sill = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.98, 0.13, L * 0.72), blackMat);
    sill.position.set(0, floor + 0.01, 0); g.add(sill);

    // Side windows (slightly proud of the body)
    const winShape = new THREE.Shape();
    const wb = belt + 0.1, wy = roofY - 0.13;
    const wz0 = roofRear + 0.25, wz1 = roofFront - 0.06;
    winShape.moveTo(wz0, wb); winShape.lineTo(roofRear + 0.34, wy); winShape.lineTo(roofFront - 0.16, wy); winShape.lineTo(wz1 + 0.12, wb); winShape.closePath();
    const winGeo = new THREE.ExtrudeGeometry(winShape, { depth: 0.025, bevelEnabled: false });
    winGeo.rotateY(-Math.PI / 2);
    for (const side of [-1, 1]) {
      const wm = new THREE.Mesh(winGeo, glassMat);
      wm.position.x = side * (bodyW / 2 + 0.042) + 0.0125;
      g.add(wm);
    }
    // Pillar divider (B pillar)
    const bpill = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.1, wy - wb + 0.02, 0.085), blackMat);
    bpill.position.set(0, (wy + wb) / 2, (wz0 + wz1) / 2 - (style === 'pickup' ? 0.05 : 0.1)); g.add(bpill);

    // Windshield and rear glass fitted on the sloped surfaces.
    const addSlopeGlass = (z0, y0, z1, y1, width, outward) => {
      const dz = z1 - z0, dy = y1 - y0; const len = Math.hypot(dz, dy);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, len, 0.028), glassMat);
      const ang = Math.atan2(dz, dy);
      mesh.rotation.x = ang;
      // normal of plane (after rotationX): (0, cos(ang), -sin(ang))? shift slightly outward
      const nx = 0, ny = Math.cos(ang) * outward, nz = -Math.sin(ang) * outward;
      mesh.position.set(0, (y0 + y1) / 2 + ny * 0.045, (z0 + z1) / 2 + nz * 0.045);
      g.add(mesh);
      return { len, ang, z: (z0 + z1) / 2, y: (y0 + y1) / 2 };
    };
    const windInfo = addSlopeGlass(roofFront - 0.03, roofY - 0.02, roofFront + 0.3, belt + 0.06, bodyW * 0.8, 1);
    addSlopeGlass(roofRear + 0.1, roofY - 0.02, roofRear - 0.02, belt + 0.08, bodyW * 0.78, -1);
    this.windInfo = windInfo;

    // Side air intakes behind the front wheels for a sportier stance.
    if (style === 'wedge' || style === 'hatch' || style === 'muscle') {
      for (const side of [-1, 1]) {
        const intake = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.13, 0.38), blackMat);
        intake.position.set(side * (bodyW / 2 + 0.02), belt - 0.12, roofRear + 0.28); g.add(intake);
      }
    }
    // Front grille + intakes + headlights
    const frontZ = frontBase + 0.015;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.48, H * 0.1, 0.06), blackMat);
    grille.position.set(0, style === 'pickup' || style === 'suv' ? 0.74 : 0.48, frontZ); g.add(grille);
    const grille2 = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.62, 0.11, 0.05), blackMat);
    grille2.position.set(0, 0.39, frontZ + 0.02); g.add(grille2);
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.2, style === 'wedge' ? 0.07 : 0.115, 0.07), headMat);
      hl.position.set(side * bodyW * 0.33, style === 'pickup' || style === 'suv' ? 0.84 : 0.56, frontZ + 0.01); hl.rotation.y = side * 0.12;
      hl.userData.ownMaterial = false; g.add(hl);
      const ind = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.1, 0.045, 0.075), new THREE.MeshStandardMaterial({ color: 0x6a4208, emissive: 0xff8a00, emissiveIntensity: 0.25, roughness: 0.3 }));
      ind.position.set(side * bodyW * 0.43, style === 'pickup' || style === 'suv' ? 0.72 : 0.48, frontZ + 0.015);
      (side < 0 ? this.indicatorL : this.indicatorR).push(ind); g.add(ind);
      // Fog lights
      const fog = new THREE.Mesh(new THREE.CircleGeometry(0.075, 10), headMat);
      fog.position.set(side * bodyW * 0.32, 0.37, frontZ + 0.046); g.add(fog);
    }
    // Front bumper variants
    const bumpMat = this.parts.frontBumper === 'aero' || this.parts.carbon !== 'none' ? carbonMat : bodyMat;
    const fb = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.98, 0.16, 0.22), bumpMat);
    fb.position.set(0, 0.34, frontBase - 0.05); g.add(fb);
    if (this.parts.frontBumper === 'sport') {
      const split = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.01, 0.055, 0.34), blackMat); split.position.set(0, 0.26, frontBase + 0.02); g.add(split);
    } else if (this.parts.frontBumper === 'aero') {
      const split = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.05, 0.035, 0.42), carbonMat); split.position.set(0, 0.25, frontBase + 0.08); g.add(split);
      for (const side of [-1, 1]) for (const yy of [0.36, 0.42]) {
        const canard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.22), carbonMat); canard.position.set(side * (bodyW / 2 + 0.07), yy, frontBase - 0.02); canard.rotation.z = -side * 0.22; g.add(canard);
      }
    }
    // Rear bumper + diffuser
    const rearZ = rearBase - 0.015;
    const rb = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.98, 0.17, 0.2), this.parts.rearBumper === 'diffuser' ? carbonMat : bodyMat);
    rb.position.set(0, 0.36, rearBase + 0.04); g.add(rb);
    if (this.parts.rearBumper !== 'stock') {
      const diff = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.72, 0.1, 0.26), blackMat); diff.position.set(0, 0.27, rearBase - 0.04); g.add(diff);
      for (let i = -2; i <= 2; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.3), carbonMat); fin.position.set(i * bodyW * 0.12, 0.27, rearBase - 0.06); g.add(fin);
      }
    }
    // Side skirts
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, L * 0.55), this.parts.carbon !== 'none' ? carbonMat : blackMat);
      skirt.position.set(side * (bodyW / 2 + 0.03), floor + 0.02, 0); g.add(skirt);
    }
    // Tail lights
    for (const side of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.26, style === 'wedge' ? 0.065 : 0.11, 0.06), tailMat);
      tl.position.set(side * bodyW * 0.31, style === 'pickup' ? 0.82 : style === 'suv' ? 0.95 : style === 'muscle' ? 0.76 : 0.62, rearZ - 0.005);
      g.add(tl);
      const ind = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.12, 0.045, 0.065), new THREE.MeshStandardMaterial({ color: 0x6a4208, emissive: 0xff8a00, emissiveIntensity: 0.25, roughness: 0.3 }));
      ind.position.set(side * bodyW * 0.42, style === 'pickup' ? 0.82 : style === 'suv' ? 0.95 : 0.63, rearZ - 0.006);
      (side < 0 ? this.indicatorL : this.indicatorR).push(ind); g.add(ind);
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.13, 0.025), new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.5 }));
    plate.position.set(0, 0.46, rearBase - 0.06); g.add(plate);

    // Mirrors
    for (const side of [-1, 1]) {
      const capMat = this.parts.carbon !== 'none' ? carbonMat : bodyMat;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.15), capMat);
      housing.position.set(side * (bodyW / 2 + 0.12), belt + 0.12, roofFront - 0.22); g.add(housing);
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.05), blackMat);
      stalk.position.set(side * (bodyW / 2 + 0.04), belt + 0.1, roofFront - 0.22); g.add(stalk);
    }

    // ---- Wheels ----
    const rimSize = parseInt(this.parts.rimSize || '18', 10);
    for (const z of [d.fz, d.rz]) for (const side of [-1, 1]) {
      const wheel = this._makeWheel(r, this.parts.tyres, this.parts.rims, rimSize, rimMat, rimDark, tyreMat, chromeMat);
      wheel.spinGroup.scale.x = side;
      const wx = side * (bodyW / 2 - 0.085 + wide * 0.018);
      wheel.pivot.position.set(wx, r, z);
      g.add(wheel.pivot);
      this.wheels.push({ pivot: wheel.pivot, spinGroup: wheel.spinGroup, front: z > 0, side, radius: r });
      // Rounded dark wheel well just inside the wheel so the arch reads as cut out of the body.
      const wellGeo = new THREE.CylinderGeometry(r * 1.14, r * 1.14, 0.03, 20);
      wellGeo.rotateZ(Math.PI / 2);
      const well = new THREE.Mesh(wellGeo, blackMat);
      well.position.set(side * (bodyW / 2 + 0.045), r, z); g.add(well);
      // Wide-body fender flares wrap over each wheel.
      if (wide > 0) {
        const flare = new THREE.Mesh(new THREE.TorusGeometry(r * 1.13, 0.05 + wide * 0.025, 7, 22, Math.PI), this.parts.carbon !== 'none' ? carbonMat : bodyMat);
        flare.rotation.y = Math.PI / 2; flare.rotation.z = 0;
        flare.position.set(side * (bodyW / 2 + 0.035 + wide * 0.025), r, z);
        g.add(flare);
      }
      // Small dark mudguard lip gives every car a defined arch.
      const lip = new THREE.Mesh(new THREE.TorusGeometry(r * 1.085, 0.032, 6, 20, Math.PI), blackMat);
      lip.rotation.y = Math.PI / 2; lip.position.set(side * (bodyW / 2 + 0.052 + wide * 0.02), r, z); g.add(lip);
    }

    // ---- Spoilers ----
    const deckY = style === 'wedge' ? 0.83 : style === 'muscle' ? 0.88 : style === 'hatch' ? 0.93 : style === 'pickup' ? 0.96 : 1.12;
    const spoilMat = this.parts.carbon !== 'none' ? carbonMat : bodyMat;
    if (this.parts.spoiler === 'lip') {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.78, 0.045, 0.19), spoilMat); lip.position.set(0, deckY + 0.055, rearBase + 0.16); lip.rotation.x = -0.14; g.add(lip);
    } else if (this.parts.spoiler === 'wing' || this.parts.spoiler === 'gt') {
      const gt = this.parts.spoiler === 'gt';
      const postH = gt ? 0.3 : 0.19, width = gt ? bodyW * 0.98 : bodyW * 0.84, chord = gt ? 0.36 : 0.25;
      const wz = rearBase + 0.2;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, postH, 0.13), carbonMat); post.position.set(side * bodyW * 0.3, deckY + postH / 2 + 0.02, wz); g.add(post);
      }
      const wing = new THREE.Mesh(new THREE.BoxGeometry(width, 0.045, chord), spoilMat); wing.position.set(0, deckY + postH + 0.02, wz - 0.04); wing.rotation.x = 0.17; g.add(wing);
      if (gt) for (const side of [-1, 1]) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, chord * 1.15), carbonMat); ep.position.set(side * width / 2, deckY + postH + 0.05, wz - 0.05); g.add(ep);
      }
    }

    // ---- Bonnet add-ons ----
    if (this.parts.bonnet === 'vented') {
      for (const side of [-1, 1]) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.16, 0.018, 0.26), blackMat);
        vent.position.set(side * bodyW * 0.19, d.hoodFrontY !== undefined ? 0 : this.cabin.belt + 0.1, d.fz - 0.12); vent.rotation.x = 0.085; g.add(vent);
      }
    } else if (this.parts.bonnet === 'carbon') {
      const hood = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.72, 0.026, 0.62), carbonMat);
      hood.position.set(0, this.cabin.belt + 0.085, d.fz - 0.02); hood.rotation.x = 0.085; g.add(hood);
    }

    // ---- Roof items ----
    if (this.parts.roof === 'rack') {
      const rz0 = (roofRear + roofFront) / 2;
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, 1.5), blackMat); rail.position.set(side * bodyW * 0.3, roofY + 0.055, rz0); g.add(rail);
      }
      for (let i = -1; i <= 1; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.68, 0.04, 0.06), darkChrome); bar.position.set(0, roofY + 0.1, rz0 + i * 0.55); g.add(bar);
      }
    } else if (this.parts.roof === 'lightbar') {
      const rz0 = roofFront - 0.26;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.64, 0.075, 0.14), blackMat); bar.position.set(0, roofY + 0.07, rz0); g.add(bar);
      for (let i = -2; i <= 2; i++) {
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.11, 12), headMat); lamp.rotation.x = Math.PI / 2; lamp.position.set(i * bodyW * 0.12, roofY + 0.075, rz0 + 0.1); g.add(lamp);
      }
    } else if (this.parts.roof === 'cargo') {
      const rz0 = (roofRear + roofFront) / 2;
      const box = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.62, 0.24, 1.25), new THREE.MeshStandardMaterial({ color: 0x2e3947, roughness: 0.6, metalness: 0.25 })); box.position.set(0, roofY + 0.15, rz0); box.rotation.x = 0.02; g.add(box);
      for (const side of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.25, 1.28), blackMat); strap.position.set(side * bodyW * 0.17, roofY + 0.15, rz0); g.add(strap);
      }
    }

    // ---- Exhausts + nitro flames ----
    const exhaustCount = this.vehicleId === 'supercar' || this.vehicleId === 'rally' ? 2 : 1;
    for (let i = 0; i < exhaustCount; i++) {
      const ex = exhaustCount === 1 ? 0 : (i === 0 ? -1 : 1) * bodyW * 0.21;
      const ey = this.vehicleId === 'truck' || this.vehicleId === 'suv' ? 0.34 : 0.33;
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.24, 12), darkChrome);
      pipe.rotation.x = Math.PI / 2; pipe.position.set(ex, ey, rearBase - 0.07); g.add(pipe);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.25, 12), blackMat);
      tip.rotation.x = Math.PI / 2; tip.position.set(ex, ey, rearBase - 0.075); g.add(tip);
      const flame = this._makeFlame();
      flame.position.set(ex, ey, rearBase - 0.2);
      flame.userData.noShadow = true;
      g.add(flame); this.flames.push(flame);
    }

    // ---- Contact shadow + AO under the car ----
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(bodyW * 1.55, L * 1.18), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.82, depthWrite: false, color: 0x000000 }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.035; blob.name = 'blobShadow'; blob.renderOrder = 1; blob.userData.noShadow = true;
    g.add(blob);

    return g;
  }

  _makeWheel(r, tyreType, rimStyle, rimSize, rimMat, rimDark, tyreMat, chromeMat) {
    const pivot = new THREE.Group(); const spinGroup = new THREE.Group();
    const width = this.vehicleId === 'truck' || this.vehicleId === 'suv' ? 0.32 : 0.27;
    const rimR = r * (0.68 + (rimSize - 18) * 0.014);
    const tread = tyreType === 'offroad' ? 0.055 : 0.035;
    const tyreGeo = new THREE.CylinderGeometry(r, r, width, 22, 1, false);
    tyreGeo.rotateZ(Math.PI / 2);
    const tyre = new THREE.Mesh(tyreGeo, tyreMat); spinGroup.add(tyre);
    // sidewall shoulders
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.TorusGeometry(r - 0.025, 0.035, 8, 22), tyreMat);
      shoulder.rotation.y = Math.PI / 2; shoulder.position.x = s * width / 2; spinGroup.add(shoulder);
    }
    // rim barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, width * 0.72, 20), rimDark); barrel.rotation.z = Math.PI / 2; spinGroup.add(barrel);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.022, 8, 24), rimMat); lip.rotation.y = Math.PI / 2; lip.position.x = width * 0.34; spinGroup.add(lip);
    const face = width * 0.36;
    const spokeCount = rimStyle === 'mesh' ? 10 : rimStyle === 'track' ? 6 : rimStyle === 'dish' ? 5 : 5;
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      if (rimStyle === 'mesh') {
        for (const off of [-0.11, 0.11]) {
          const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, rimR * 0.98, 0.055), rimMat);
          sp.position.set(face, Math.cos(a + off) * rimR * 0.48, Math.sin(a + off) * rimR * 0.48);
          sp.rotation.x = -(a + off); spinGroup.add(sp);
        }
      } else if (rimStyle === 'dish') {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.045, rimR * 0.92, 0.13), rimMat);
        sp.position.set(face - 0.02, Math.cos(a) * rimR * 0.46, Math.sin(a) * rimR * 0.46);
        sp.rotation.x = -a; spinGroup.add(sp);
      } else {
        for (const off of rimStyle === 'sport' ? [-0.06, 0.06] : [0]) {
          const sp = new THREE.Mesh(new THREE.BoxGeometry(0.045, rimR * 0.98, rimStyle === 'track' ? 0.085 : 0.065), rimMat);
          sp.position.set(face, Math.cos(a + off) * rimR * 0.48, Math.sin(a + off) * rimR * 0.48);
          sp.rotation.x = -(a + off); spinGroup.add(sp);
        }
      }
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rimStyle === 'dish' ? rimR * 0.54 : rimR * 0.28, rimStyle === 'dish' ? rimR * 0.5 : rimR * 0.26, 0.05, 16), rimStyle === 'dish' ? rimMat : chromeMat);
    cap.rotation.z = Math.PI / 2; cap.position.x = face + (rimStyle === 'dish' ? -0.015 : 0.02); spinGroup.add(cap);
    if (rimStyle === 'dish') {
      const lip2 = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.56, 0.016, 6, 20), chromeMat); lip2.rotation.y = Math.PI / 2; lip2.position.x = face + 0.015; spinGroup.add(lip2);
    }
    // Both sides are visible since wheels can be seen from either side; the rim face needs to be on the outside.
    pivot.add(spinGroup);
    // brake disc + caliper should not spin; skip for simplicity, rim fills the wheel.
    pivot.userData.spinGroup = spinGroup;
    return { pivot, spinGroup };
  }

  _makeFlame() {
    const geo = new THREE.ConeGeometry(0.13, 1.0, 10, 1, true);
    geo.translate(0, 0.5, 0); // base at origin, tip at +Y
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uPower: { value: 0 } },
      vertexShader: `varying vec2 vUv; uniform float uTime, uPower; void main(){ vUv = uv; vec3 p = position; p.x *= 0.7 + 0.5 * sin(uTime * 40.0 + p.y * 9.0) * uPower; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float uTime, uPower; void main(){ float core = smoothstep(0.55, 0.0, abs(vUv.x - 0.5)); float edge = smoothstep(1.0, 0.15, vUv.y); float a = edge * (0.35 + core * 0.9) * uPower; vec3 col = mix(vec3(0.15, 0.42, 1.0), vec3(1.0, 0.42, 0.06), smoothstep(0.05, 0.85, vUv.y)); col = mix(vec3(0.65,0.85,1.0), col, smoothstep(0.0, 0.25, vUv.y)); gl_FragColor = vec4(col * (1.6 + uPower), a); }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2; // cone points towards -Z, base at exhaust
    mesh.position.y = 0; mesh.visible = false;
    return mesh;
  }

  // ---- Interior ------------------------------------------------------------
  _buildInterior(v, mods) {
    const g = new THREE.Group(); g.name = 'interior';
    const L = v.length, W = v.width, H = v.height;
    const eyeH = v.eyeHeight, eyeZ = v.eyeZ;
    const dashMat = new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.86, metalness: 0.06 });
    const softMat = new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.9, metalness: 0.04 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3d4856, roughness: 0.4, metalness: 0.6 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x1f7cff, emissive: 0x0a3b8a, emissiveIntensity: 0.5, roughness: 0.45 });
    const carbonMat = new THREE.MeshStandardMaterial({ color: 0x262b32, map: carbonTexture(), roughness: 0.35, metalness: 0.3 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1c2129, roughness: 0.88 });
    const dx = -0.31;
    const dashY = eyeH - 0.35;           // top surface of the dashboard, low in the sightline
    const dashZ = eyeZ + 0.78;

    // Dashboard slab, cowl and console.
    const dash = new THREE.Mesh(new THREE.BoxGeometry(W - 0.12, 0.26, 0.5), dashMat);
    dash.position.set(0, dashY - 0.13, dashZ); g.add(dash);
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(W - 0.16, 0.05, 0.26), softMat);
    cowl.position.set(0, dashY + 0.02, dashZ + 0.22); cowl.rotation.x = 0.1; g.add(cowl);
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.72), dashMat);
    consoleBox.position.set(0.02, eyeH - 0.64, eyeZ + 0.38); g.add(consoleBox);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(W - 0.34, 0.022, 0.02), carbonMat);
    strip.position.set(0, dashY - 0.085, dashZ - 0.262); g.add(strip);
    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(W - 0.52, 0.011, 0.012), accentMat);
    glowStrip.position.set(0, dashY - 0.045, dashZ - 0.258); g.add(glowStrip);

    // Instrument binnacle with two live dials.
    const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.17), softMat);
    binnacle.position.set(dx, dashY + 0.02, dashZ - 0.11); g.add(binnacle);
    const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.03, 0.27), softMat);
    hoodTop.position.set(dx, dashY + 0.135, dashZ - 0.12); hoodTop.rotation.x = 0.06; g.add(hoodTop);
    const gaugeY = dashY + 0.05, gaugeZ = dashZ - 0.2;
    const makeDial = (radius, maxVal, label, redlineFrac) => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);
      const bg = ctx.createRadialGradient(128, 128, 10, 128, 128, 126); bg.addColorStop(0, '#101823'); bg.addColorStop(0.8, '#070b11'); bg.addColorStop(1, '#020407');
      ctx.beginPath(); ctx.arc(128, 128, 124, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill();
      ctx.strokeStyle = '#2a7dff'; ctx.lineWidth = 5; ctx.stroke();
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      for (let i = 0; i <= 20; i++) {
        const t = i / 20; const a = a0 + (a1 - a0) * t;
        const major = i % 2 === 0;
        const r1 = major ? 84 : 98, r2 = 112;
        ctx.strokeStyle = redlineFrac && t > redlineFrac ? '#ff3b30' : '#dfe9f7';
        ctx.lineWidth = major ? 7 : 3;
        ctx.beginPath(); ctx.moveTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1); ctx.lineTo(128 + Math.cos(a) * r2, 128 + Math.sin(a) * r2); ctx.stroke();
        if (major) {
          ctx.fillStyle = '#b9c8dc'; ctx.font = 'bold 27px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(Math.round((maxVal * i) / 20)), 128 + Math.cos(a) * 64, 128 + Math.sin(a) * 64);
        }
      }
      // inner accent ring
      ctx.strokeStyle = 'rgba(70, 160, 255, 0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(128, 128, 46, a0, a1); ctx.stroke();
      ctx.fillStyle = '#7f93ad'; ctx.font = 'bold 19px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(label, 128, 170);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.userData.owned = true;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide });
      const dial = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat); dial.rotation.y = Math.PI;
      dial.userData.ownMaterial = true;
      const needle = new THREE.Group();
      const nm = new THREE.Mesh(new THREE.BoxGeometry(0.009, radius * 0.82, 0.004), new THREE.MeshBasicMaterial({ color: 0xff5a2a, toneMapped: false }));
      nm.position.y = radius * 0.3; needle.add(nm);
      const hub = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.11, 12), new THREE.MeshBasicMaterial({ color: 0xdfe8f5, toneMapped: false, side: THREE.DoubleSide })); hub.position.z = 0.004; needle.add(hub);
      needle.rotation.y = Math.PI;
      return { dial, needle };
    };
    const tach = makeDial(0.094, 8, 'x1000 rpm', 0.78);
    tach.dial.position.set(dx - 0.102, gaugeY, gaugeZ); g.add(tach.dial);
    tach.needle.position.set(dx - 0.102, gaugeY, gaugeZ + 0.008); g.add(tach.needle);
    this.needles.push({ obj: tach.needle, kind: 'rpm', a0: Math.PI * 0.75, a1: Math.PI * 2.25 });
    const speedo = makeDial(0.094, v.maxRpm > 7800 ? 320 : v.maxRpm > 6000 ? 280 : 240, 'km/h', 0);
    speedo.dial.position.set(dx + 0.102, gaugeY, gaugeZ); g.add(speedo.dial);
    speedo.needle.position.set(dx + 0.102, gaugeY, gaugeZ + 0.008); g.add(speedo.needle);
    this.speedoMax = v.maxRpm > 7800 ? 320 : v.maxRpm > 6000 ? 280 : 240;
    this.needles.push({ obj: speedo.needle, kind: 'speed', a0: Math.PI * 0.75, a1: Math.PI * 2.25 });
    // thin blue rim light under the binnacle
    const binnacleLight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.009, 0.01), accentMat);
    binnacleLight.position.set(dx, gaugeY - 0.105, gaugeZ + 0.02); g.add(binnacleLight);

    // Centre touchscreen with live telemetry.
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256; this.screenCanvas = sc; this.screenCtx = sc.getContext('2d');
    const sTex = new THREE.CanvasTexture(sc); sTex.colorSpace = THREE.SRGBColorSpace; this.screenTex = sTex;
    const sMat = new THREE.MeshBasicMaterial({ map: sTex, toneMapped: false });
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.205, 0.02), softMat);
    bezel.position.set(0.15, dashY + 0.04, dashZ - 0.215); bezel.rotation.y = -0.18; g.add(bezel);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.345, 0.175), sMat);
    screen.position.set(0.15, dashY + 0.04, dashZ - 0.202); screen.rotation.y = -0.18; screen.rotation.x = -0.04; g.add(screen);

    // Steering wheel on a tilted column.
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(dx, eyeH - 0.245, eyeZ + 0.37);
    wheelPivot.rotation.x = -0.36;
    const wheelSpin = new THREE.Group(); wheelPivot.add(wheelSpin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.158, 0.019, 10, 34), new THREE.MeshStandardMaterial({ color: 0x14181e, roughness: 0.58, metalness: 0.12 }));
    wheelSpin.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.045, 20), softMat); hub.rotation.x = Math.PI / 2; wheelSpin.add(hub);
    const dirs = [[-1, 0], [1, 0], [0, -1]];
    for (const [ux, uy] of dirs) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.15, 0.02), trimMat);
      spoke.position.set(ux * 0.086, uy * 0.086, 0); spoke.rotation.z = uy !== 0 ? 0 : Math.PI / 2; wheelSpin.add(spoke);
    }
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.028, 18), accentMat); badge.position.z = 0.026; wheelSpin.add(badge);
    const paddleL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.08, 0.03), trimMat); paddleL.position.set(-0.1, -0.02, -0.05); wheelSpin.add(paddleL);
    const paddleR = paddleL.clone(); paddleR.position.x = 0.1; wheelSpin.add(paddleR);
    g.add(wheelPivot);
    this.steeringWheel = wheelSpin;
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.32, 10), softMat);
    column.rotation.x = Math.PI / 2 - 0.36; column.position.set(dx, eyeH - 0.31, eyeZ + 0.45); g.add(column);

    // A-pillars, header and roof lining. Kept slim and high so the road stays clear.
    for (const side of [-1, 1]) {
      const bottom = new THREE.Vector3(side * (W * 0.47), dashY + 0.04, dashZ + 0.36);
      const top = new THREE.Vector3(side * (W * 0.41), eyeH + 0.5, eyeZ + 0.72);
      const len = top.distanceTo(bottom);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, len, 8), pillarMat);
      pillar.position.copy(bottom).lerp(top, 0.5);
      pillar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bottom).normalize());
      g.add(pillar);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.95), softMat);
      door.position.set(side * (W / 2 - 0.12), eyeH - 0.28, eyeZ + 0.06); g.add(door);
      // Side-mirror housings near the base of the pillars.
      const mh = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.07, 0.05), softMat);
      mh.position.set(side * (W / 2 - 0.22), eyeH + 0.005, eyeZ + 0.625); g.add(mh);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.06, 0.13), pillarMat);
    header.position.set(0, eyeH + 0.52, eyeZ + 0.75); g.add(header);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.04, 1.15), softMat);
    roof.position.set(0, eyeH + 0.56, eyeZ - 0.02); g.add(roof);
    for (const side of [-1, 1]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.55, 0.14), new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.9 }));
      seat.position.set(side < 0 ? dx : 0.36, eyeH - 0.5, eyeZ - 0.46); seat.rotation.x = -0.15; g.add(seat);
    }

    // Rear-view mirror and side mirror glass (textures are attached once render targets exist).
    const mirrorMatC = new THREE.MeshBasicMaterial({ color: 0x22354d, toneMapped: false });
    const mirrorC = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.08), mirrorMatC);
    mirrorC.position.set(0, eyeH + 0.345, eyeZ + 0.68); mirrorC.rotation.y = Math.PI; g.add(mirrorC);
    const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.292, 0.1, 0.022), pillarMat); mirrorFrame.position.set(0, eyeH + 0.345, eyeZ + 0.694); g.add(mirrorFrame);
    this.mirrorPlanes.center = mirrorC;
    const mirrorMatL = new THREE.MeshBasicMaterial({ color: 0x2a4260, toneMapped: false });
    const mirrorMatR = mirrorMatL.clone();
    const mirrorL = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.058), mirrorMatL);
    mirrorL.position.set(-(W / 2 - 0.29), eyeH + 0.005, eyeZ + 0.603); mirrorL.rotation.y = Math.PI + 0.28; g.add(mirrorL);
    const mirrorR = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.058), mirrorMatR);
    mirrorR.position.set((W / 2 - 0.29), eyeH + 0.005, eyeZ + 0.603); mirrorR.rotation.y = Math.PI - 0.28; g.add(mirrorR);
    this.mirrorPlanes.left = mirrorL; this.mirrorPlanes.right = mirrorR;

    // Wipers resting at the cowl, just in view at the bottom of the windshield.
    const wiperMat = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.7 });
    for (const wx of [-0.3, 0.2]) {
      const pivot = new THREE.Group(); pivot.position.set(wx, eyeH - 0.33, dashZ + 0.38);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.022, 0.42), wiperMat); arm.position.z = 0.21; pivot.add(arm);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.04, 0.38), wiperMat); blade.position.set(0, 0.03, 0.25); pivot.add(blade);
      g.add(pivot); this.wiperPivots.push(pivot);
    }

    // A low bonnet bulge that hints at the car without ever blocking the road.
    const hood = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.04, 0.8), this.bodyMat);
    hood.position.set(0, eyeH - 0.42, dashZ + 0.68); hood.rotation.x = 0.075; g.add(hood);

    g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return g;
  }

  // ---- Per-frame update ----------------------------------------------------
  update(dt, physics, state = {}) {
    const d = this.dims;
    // Wheels: spin, steer, and keep the car grounded (visual squat/roll).
    const steerVis = clamp(physics.steerAngle || 0, -0.6, 0.6);
    this.spin += (physics.forwardSpeed / d.r) * dt;
    for (const w of this.wheels) {
      w.spinGroup.rotation.x = this.spin;
      if (w.front) w.pivot.rotation.y = steerVis;
    }
    // Body roll / pitch on the exterior group only (interior is anchored to the camera rig).
    if (this.exterior) {
      this.exterior.rotation.z = clamp(-(physics.ay || 0) * 0.006, -0.055, 0.055);
      this.exterior.rotation.x = clamp((physics.ax || 0) * 0.004, -0.04, 0.04);
    }
    if (this.interior) {
      this.interior.position.y = clamp(-(physics.ax || 0) * 0.0012, -0.02, 0.02);
    }
    // Gauges.
    const rpmNorm = clamp((physics.rpm || 0) / (VEHICLES[this.vehicleId].maxRpm || 8000), 0, 1.05);
    for (const n of this.needles) {
      let t;
      if (n.kind === 'rpm') t = clamp(rpmNorm, 0, 1.02);
      else t = clamp((physics.speedKmh || 0) / this.speedoMax, 0, 1.04);
      // The dial begins at 135° (bottom-left) and sweeps clockwise; both dial and needle meshes are flipped to face the driver.
      const a = n.a0 + (n.a1 - n.a0) * t;
      n.obj.rotation.z = a - Math.PI / 2;
    }
    if (this.steeringWheel) this.steeringWheel.rotation.z = clamp(-(physics.steerAngle || 0) * 2.9, -2.4, 2.4);
    // Flames.
    const nitro = clamp(state.nitro || 0, 0, 1);
    for (const f of this.flames) {
      f.visible = nitro > 0.03 && !this.cockpit;
      if (f.visible) {
        const flick = 0.85 + Math.random() * 0.3;
        f.material.uniforms.uTime.value += dt;
        f.material.uniforms.uPower.value = nitro * flick;
        f.scale.set(0.9 + nitro * 0.6, 1.0 + nitro * 1.9 * (this.vehicleId === 'supercar' ? 1.15 : 0.85), 0.9 + nitro * 0.6);
      }
    }
    // Lights.
    const lightsOn = !!state.headlights;
    for (const m of this.headMats) m.emissiveIntensity = lightsOn ? 2.2 : 0.7;
    for (const m of this.tailMats) m.emissiveIntensity = (state.braking ? 2.4 : 0.75) + (state.hazards ? 0.6 * state.blink : 0);
    const blinkOn = state.blink || state.hazards || (state.indicator === -1) ? (state.blinkPhase ? 1 : 0) : 0;
    const leftOn = state.hazards ? blinkOn : state.indicator === -1 && state.blinkPhase ? 1 : 0;
    const rightOn = state.hazards ? blinkOn : state.indicator === 1 && state.blinkPhase ? 1 : 0;
    for (const m of this.indicatorL) m.material.emissiveIntensity = leftOn ? 3.0 : 0.2;
    for (const m of this.indicatorR) m.material.emissiveIntensity = rightOn ? 3.0 : 0.2;
    // Wipers.
    const wp = state.wipers || 0;
    if (wp > 0) {
      const t = state.wiperPhase || 0;
      for (let i = 0; i < this.wiperPivots.length; i++) {
        const phase = t * Math.PI * 2 + i * 0.35;
        this.wiperPivots[i].rotation.y = Math.sin(phase) * 0.9 * wp;
      }
    } else {
      for (const w of this.wiperPivots) w.rotation.y = 0;
    }
    // Centre screen (throttled to 8 Hz).
    this.screenTimer -= dt;
    if (this.screenCanvas && this.screenTimer <= 0) {
      this.screenTimer = 0.125;
      const ctx = this.screenCtx, w = 512, h = 256;
      ctx.fillStyle = '#06101d'; ctx.fillRect(0, 0, w, h);
      const grad = ctx.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, '#0c3c7c'); grad.addColorStop(1, '#071a33'); ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#5fb5ff'; ctx.font = 'bold 28px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.fillText('INFINITY DRIFT', 22, 40);
      ctx.fillStyle = '#eaf5ff'; ctx.font = 'bold 112px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(String(Math.round(physics.speedKmh || 0)), 22, 158);
      ctx.fillStyle = '#7fc4ff'; ctx.font = 'bold 26px Arial, sans-serif'; ctx.fillText('km/h', 250, 152);
      // gear badge
      ctx.fillStyle = '#1478e8'; ctx.beginPath(); ctx.roundRect(410, 66, 78, 96, 14); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 78px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(physics.gearLabel || 'N', 449, 144);
      // rev bar
      for (let i = 0; i < 18; i++) {
        const on = i / 18 < rpmNorm;
        ctx.fillStyle = on ? (i > 14 ? '#ff5b3a' : '#2e9bff') : '#132b46';
        ctx.fillRect(22 + i * 26, 194, 20, 18);
      }
      ctx.fillStyle = physics.autoBox ? '#7fc4ff' : '#ffb44a'; ctx.font = 'bold 20px Arial, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(physics.autoBox ? 'AUTO' : 'MANUAL', 22, 240);
      ctx.fillStyle = '#ffce4a'; ctx.fillText(`BOOST ${(physics.boost || 0).toFixed(2)}`, 150, 240);
      ctx.fillStyle = '#8fb7e0'; ctx.fillText(`${Math.round(state.fps || 60)} FPS`, 390, 240);
      this.screenTex.needsUpdate = true;
    }
  }
}

export function vehicleLabel(lang, id) {
  const v = VEHICLES[id];
  return `${pick(lang, { fa: v.fa, en: v.en })}`;
}

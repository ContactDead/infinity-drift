// Procedural road generator and per-chunk scenery builder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHUNK_LEN, ROAD_HALF, SHOULDER, BIOMES, BIOME_CYCLE } from './config.js';

export const SEG = 24;
export const STEP = CHUNK_LEN / SEG;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleRoadInterp(chunk, s, out = {}) {
  const local = s - chunk.baseS;
  let f = local / STEP;
  f = f < 0 ? 0 : f > SEG ? SEG : f;
  const i = Math.min(SEG - 1, Math.floor(f));
  const t = f - i;
  const a = chunk.samples[i], b = chunk.samples[i + 1];
  out.s = s;
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  out.h = a.h + (b.h - a.h) * t;
  out.curv = a.curv + (b.curv - a.curv) * t;
  out.slope = a.slope + (b.slope - a.slope) * t;
  out.tx = Math.sin(out.h); out.tz = Math.cos(out.h);
  out.rx = Math.cos(out.h); out.rz = -Math.sin(out.h);
  out.chunk = chunk;
  return out;
}

export class RoadGenerator {
  constructor(seed = 20261228, startChunk = -2) {
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.chunks = new Map();
    this.nextIndex = startChunk;
    this.state = { s: startChunk * CHUNK_LEN, x: 0, y: 0, z: 0, h: 0, curv: 0.0006, slope: 0, biomeIdx: 1, biomeLeft: 0, biome: 'meadow', chunkCount: 0 };
    this._pt = {};
  }

  get firstS() { return this.nextIndex > 0 ? null : this.chunks.size ? Math.min(...this.chunks.keys()) * CHUNK_LEN : null; }

  ensureIndex(index) {
    while (this.nextIndex <= index) this._generateNext();
    return this.chunks.get(index);
  }

  removeIndex(index) {
    this.chunks.delete(index);
  }

  _generateNext() {
    const index = this.nextIndex++;
    const st = this.state;
    const rng = this.rng;
    const first = st.chunkCount === 0;
    if (st.biomeLeft <= 0) {
      // Advance through a shuffled biome cycle, skipping some so runs never feel scripted.
      let tries = 0;
      do {
        st.biomeIdx = (st.biomeIdx + 1 + Math.floor(rng() * 2)) % BIOME_CYCLE.length;
        tries++;
      } while (BIOME_CYCLE[st.biomeIdx] === st.biome && tries < 6);
      st.biome = BIOME_CYCLE[st.biomeIdx];
      st.biomeLeft = 2 + Math.floor(rng() * 3);
    }
    if (first) { st.biome = 'meadow'; st.biomeLeft = 4; st.biomeIdx = 1; }
    st.biomeLeft--;
    const biomeKey = st.biome;
    const biome = BIOMES[biomeKey];
    const isVillage = st.chunkCount > 0 && (biomeKey === 'meadow' || biomeKey === 'forest' || biomeKey === 'lake') && rng() < 0.34;
    const curvTarget = (rng() * 2 - 1) * (biomeKey === 'mountain' ? 1 / 145 : biomeKey === 'desert' ? 1 / 330 : 1 / 215);
    let slopeTarget = (rng() * 2 - 1) * (biomeKey === 'mountain' ? 0.065 : biomeKey === 'desert' ? 0.028 : 0.032);
    // Keep elevation within a comfortable band without flattening the road.
    if (st.y > 9) slopeTarget = -Math.abs(slopeTarget) * 0.8 - 0.008;
    if (st.y < -9) slopeTarget = Math.abs(slopeTarget) * 0.8 + 0.008;

    let guardL = biomeKey === 'mountain' ? rng() < 0.82 : rng() < 0.22;
    let guardR = biomeKey === 'mountain' ? rng() < 0.82 : rng() < 0.22;
    if (st.chunkCount < 2) { guardL = false; guardR = false; }
    const lakeSide = biomeKey === 'lake' && rng() < 0.65 ? (rng() < 0.5 ? -1 : 1) : 0;
    const ampL = (biome.hills + rng() * 4) * (lakeSide === -1 ? 1 : 0.75 + rng() * 0.5);
    const ampR = (biome.hills + rng() * 4) * (lakeSide === 1 ? 1 : 0.75 + rng() * 0.5);
    const chunk = {
      index, baseS: index * CHUNK_LEN, biomeKey, biome, village: isVillage, rng, samples: [],
      guardL, guardR, lakeSide,
      ampL, ampR, phaseL: rng() * 20, phaseR: rng() * 20,
      dropL: guardL ? (biomeKey === 'mountain' ? 1.2 + rng() * 1.8 : 0.5 + rng() * 0.8) : 0,
      dropR: guardR ? (biomeKey === 'mountain' ? 1.2 + rng() * 1.8 : 0.5 + rng() * 0.8) : 0,
      signText: isVillage ? 'village' : biomeKey,
      chunkCount: st.chunkCount,
    };
    chunk.terrainY = (side, sLocal, dist) => terrainRelY(chunk, side, sLocal, dist);

    const c0 = st.curv, s0 = st.slope;
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      const smooth = u * u * (3 - 2 * u);
      const curv = c0 + (curvTarget - c0) * smooth + Math.sin(u * Math.PI) * Math.sin(st.s * 0.021 + st.chunkCount) * 0.0012;
      const slope = s0 + (slopeTarget - s0) * smooth;
      chunk.samples.push({ s: st.s, x: st.x, y: st.y, z: st.z, h: st.h, curv, slope });
      if (i < SEG) {
        // integrate half a step for midpoint accuracy
        const hm = st.h + curv * STEP * 0.5;
        st.x += Math.sin(hm) * STEP;
        st.z += Math.cos(hm) * STEP;
        st.y += slope * STEP;
        st.h += curv * STEP;
        st.s += STEP;
      }
    }
    st.curv = curvTarget; st.slope = slopeTarget;
    // wrap heading softly into [-PI, PI] without a discontinuity (sin/cos are periodic)
    if (st.h > Math.PI * 2) st.h -= Math.PI * 2;
    if (st.h < -Math.PI * 2) st.h += Math.PI * 2;
    st.chunkCount++;
    this.chunks.set(index, chunk);
    return chunk;
  }
}

export function terrainRelY(chunk, side, sLocal, dist) {
  const amp = side < 0 ? chunk.ampL : chunk.ampR;
  const ph = side < 0 ? chunk.phaseL : chunk.phaseR;
  const profile = Math.pow(Math.min(1, Math.max(0, (dist - 1.2) / 34)), 1.25);
  let rel = amp * profile * (0.7 + 0.3 * Math.sin(sLocal * 0.05 + ph));
  rel += amp * 0.1 * Math.sin(dist * 0.27 + sLocal * 0.09 + ph) * Math.min(1, dist / 8);
  if (chunk.lakeSide === side && dist > 4) {
    const t = Math.min(1, (dist - 4) / 10);
    rel = rel * (1 - t * 0.6) - 3.4 * t * Math.min(1, (dist - 3) / 9);
    if (dist > 34) rel += (dist - 34) * 0.14;
  } else if (chunk.biomeKey === 'meadow' && dist > 9) {
    rel *= 0.55;
  }
  return rel;
}

// ---------------------------------------------------------------------------
// Chunk visuals

const TREE_BILLBOARD_COUNT = 34;

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.isMesh || o.isPoints || o.isLineSegments) {
      if (o.geometry) o.geometry.dispose();
      if (o.isInstancedMesh && o.dispose) o.dispose();
    }
  });
}

export function buildChunkObject(chunk, ctx) {
  const { shared, quality, treeTexture } = ctx;
  const group = new THREE.Group();
  group.name = `chunk_${chunk.index}`;
  const rng = mulberry32((chunk.index + 7919) * 2654435761 + 17);
  const samples = chunk.samples;
  const surfCode = chunk.biomeKey === 'desert' ? 1 : chunk.biomeKey === 'mountain' ? 2 : 0;
  let tris = 0;

  // ---- Road ribbon ----
  {
    const pos = [], uv = [], norm = [], aSurf = [], idx = [];
    for (let i = 0; i <= SEG; i++) {
      const p = samples[i];
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      for (let k = 0; k < 2; k++) {
        const d = k === 0 ? -ROAD_HALF : ROAD_HALF;
        pos.push(p.x + rx * d, p.y, p.z + rz * d);
        uv.push(k, (p.s - chunk.baseS) / 12);
        norm.push(0, 1, 0);
        aSurf.push(surfCode);
      }
    }
    for (let i = 0; i < SEG; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(aSurf, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const road = new THREE.Mesh(g, shared.roadMaterial);
    road.frustumCulled = false;
    road.userData.road = true;
    group.add(road);
    tris += SEG * 2;
  }

  // ---- Shoulders (gravel / snow / sand edge) ----
  for (const side of [-1, 1]) {
    const inner = ROAD_HALF, outer = ROAD_HALF + SHOULDER;
    const pos = [], uv = [], norm = [], idx = [];
    for (let i = 0; i <= SEG; i++) {
      const p = samples[i];
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      for (let k = 0; k < 2; k++) {
        const d = side * (k === 0 ? inner : outer);
        pos.push(p.x + rx * d, p.y - (k === 0 ? 0.02 : 0.06), p.z + rz * d);
        uv.push(k * 0.5, (p.s - chunk.baseS) / 3.5);
        norm.push(0, 1, 0);
      }
    }
    for (let i = 0; i < SEG; i++) {
      const a = i * 2;
      if (side > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, shared.shoulderMaterial(chunk.biome.ground));
    m.receiveShadow = !!quality.shadow;
    group.add(m);
    tris += SEG * 2;
  }

  // ---- Terrain strips ----
  const distCols = [ROAD_HALF + SHOULDER, 7.5, 12, 19, 30, 46, 66];
  for (const side of [-1, 1]) {
    const pos = [], uv = [], col = [], norm = [], idx = [];
    const nc = distCols.length;
    for (let i = 0; i <= SEG; i++) {
      const p = samples[i];
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      const sLocal = p.s - chunk.baseS;
      for (let k = 0; k < nc; k++) {
        const dist = distCols[k];
        let rel;
        if (k === 0 && side < 0 && chunk.guardL) rel = -chunk.dropL;
        else if (k === 0 && side > 0 && chunk.guardR) rel = -chunk.dropR;
        else if (k === 0) rel = 0.03;
        else if (k === 1 && ((side < 0 && chunk.guardL) || (side > 0 && chunk.guardR))) rel = -(side < 0 ? chunk.dropL : chunk.dropR) * 1.15;
        else rel = terrainRelY(chunk, side, sLocal, dist);
        const d = side * dist;
        pos.push(p.x + rx * d, p.y + rel, p.z + rz * d);
        uv.push(dist / 6.5, p.s / 6.5);
        // Ambient occlusion at the road edge and subtle large-scale variation.
        const ao = k === 0 ? 0.62 : k === 1 ? 0.8 : 0.92 + 0.08 * Math.sin(p.s * 0.03 + k);
        col.push(ao, ao, ao);
        norm.push(0, 1, 0);
      }
    }
    for (let i = 0; i < SEG; i++) {
      for (let k = 0; k < nc - 1; k++) {
        const a = i * nc + k, b = a + 1, c = a + nc, d2 = c + 1;
        if (side > 0) idx.push(a, c, b, b, c, d2);
        else idx.push(a, b, c, b, d2, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, shared.terrainMaterial(chunk.biome.ground));
    m.receiveShadow = false;
    group.add(m);
    tris += (nc - 1) * SEG * 2;
  }

  // ---- Lake water ----
  if (chunk.lakeSide) {
    const side = chunk.lakeSide;
    const pos = [], idx = [], uv = [];
    const waterY = samples[0].y - 1.35;
    for (let i = 0; i <= SEG; i += 2) {
      const p = samples[i];
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      for (let k = 0; k < 2; k++) {
        const d = side * (k === 0 ? ROAD_HALF + SHOULDER + 2.5 : 58);
        pos.push(p.x + rx * d, waterY, p.z + rz * d);
        uv.push(k, p.s / 20);
      }
    }
    const rows = Math.floor(SEG / 2) + 1;
    for (let i = 0; i < rows - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const water = new THREE.Mesh(g, shared.waterMaterial);
    water.renderOrder = 1;
    group.add(water);
    tris += (rows - 1) * 2;
  }

  // ---- Guardrails ----
  for (const side of [-1, 1]) {
    const has = side < 0 ? chunk.guardL : chunk.guardR;
    if (!has) continue;
    const d = side * (ROAD_HALF + 0.26);
    const pos = [], idx = [], uv = [], norm = [];
    const rows = [];
    for (let i = 0; i <= SEG; i++) {
      const p = samples[i];
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      rows.push([p.x + rx * d, p.y, p.z + rz * d]);
    }
    // Two ribbon strips: lower band and top lip for a corrugated look.
    const heights = [0.42, 0.62, 0.82];
    for (let i = 0; i <= SEG; i++) {
      for (let k = 0; k < heights.length; k++) {
        pos.push(rows[i][0], rows[i][1] + heights[k], rows[i][2]);
        uv.push((samples[i].s - chunk.baseS) / 3, k * 0.5);
        norm.push(-side * Math.cos(chunk.samples[i].h), 0, side * Math.sin(chunk.samples[i].h));
      }
    }
    for (let i = 0; i < SEG; i++) for (let k = 0; k < heights.length - 1; k++) {
      const a = i * heights.length + k, b = a + 1, c = a + heights.length, d2 = c + 1;
      if (side > 0) idx.push(a, c, b, b, c, d2); else idx.push(a, b, c, b, d2, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    g.setIndex(idx); g.computeBoundingSphere();
    const rail = new THREE.Mesh(g, shared.guardMaterial);
    rail.castShadow = !!quality.shadow && quality.shadow >= 1024;
    group.add(rail);
    // posts
    const pg = [];
    for (let i = 2; i < SEG; i += 3) {
      const p = rows[i];
      const box = new THREE.BoxGeometry(0.12, 0.9, 0.12);
      box.translate(p[0], p[1] + 0.35, p[2]);
      pg.push(box);
    }
    const posts = new THREE.Mesh(mergeGeometries(pg), shared.postMaterial);
    pg.forEach((x) => x.dispose());
    group.add(posts);
    tris += SEG * 4 + 20;
  }

  // ---- Reflector posts where there is no guardrail ----
  if (!chunk.village) {
    const whiteParts = [];
    for (const side of [-1, 1]) {
      const has = side < 0 ? chunk.guardL : chunk.guardR;
      if (has) continue;
      for (let i = 2; i < SEG; i += 3) {
        const p = samples[i];
        const rx = Math.cos(p.h), rz = -Math.sin(p.h);
        const d = side * (ROAD_HALF + 0.72);
        const bx = p.x + rx * d, bz = p.z + rz * d, by = p.y - 0.04;
        const body = new THREE.BoxGeometry(0.11, 0.86, 0.09);
        paintGeometry(body, 0xf2f5f8);
        body.translate(bx, by + 0.43, bz);
        const cap = new THREE.BoxGeometry(0.125, 0.14, 0.1);
        paintGeometry(cap, side > 0 ? 0xff5a2a : 0x2a7dff);
        cap.translate(bx, by + 0.76, bz);
        whiteParts.push(body, cap);
      }
    }
    if (whiteParts.length) {
      const geo = mergeGeometries(whiteParts);
      whiteParts.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(geo, shared.vertexBasicMaterial);
      group.add(mesh);
    }
  }

  // ---- Scenery scatter (trees, rocks, far billboards, mist) ----
  const treeFactor = quality.trees * (chunk.village ? 0.45 : 1);
  const pineCount = Math.round((chunk.biome.tree * 16 + chunk.biome.pine * 14) * treeFactor);
  const leafCount = Math.round(chunk.biome.tree * 18 * treeFactor * (1 - chunk.biome.pine * 0.6));
  const rockCount = Math.round((3 + chunk.biome.rocks * 11) * quality.trees);
  const farCount = Math.round(TREE_BILLBOARD_COUNT * quality.trees * Math.min(1, chunk.biome.tree + chunk.biome.pine * 0.6 + 0.12));

  const scatterPoint = (minD, maxD) => {
    const i = Math.floor(rng() * SEG);
    const p = samples[i];
    const side = rng() < 0.5 ? -1 : 1;
    const dist = minD + Math.pow(rng(), 1.25) * (maxD - minD);
    const rx = Math.cos(p.h), rz = -Math.sin(p.h);
    const sLocal = p.s - chunk.baseS;
    const rel = dist < ROAD_HALF + SHOULDER + 0.4 ? 0.1 : terrainRelY(chunk, side, sLocal, dist);
    return { x: p.x + rx * side * dist, y: p.y + rel, z: p.z + rz * side * dist, side, dist, sLocal, h: p.h, wy: p.y };
  };

  if (pineCount > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.11, 0.18, 1.4, 5); trunkGeo.translate(0, 0.7, 0);
    const conGeo = new THREE.ConeGeometry(1.05, 3.4, 7); conGeo.translate(0, 2.7, 0);
    const con2Geo = new THREE.ConeGeometry(0.78, 2.2, 7); con2Geo.translate(0, 4.0, 0);
    const foliage = mergeGeometries([conGeo, con2Geo]);
    conGeo.dispose(); con2Geo.dispose();
    const trunks = new THREE.InstancedMesh(trunkGeo, shared.barkMaterial, pineCount);
    const crowns = new THREE.InstancedMesh(foliage, shared.pineMaterial, pineCount);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler();
    const col = new THREE.Color();
    for (let i = 0; i < pineCount; i++) {
      const pt = scatterPoint(8, 42);
      const s = 1.1 + rng() * 1.8;
      pos.set(pt.x, pt.y - 0.15, pt.z); sc.set(s, s * (0.9 + rng() * 0.4), s);
      q.setFromEuler(e.set(0, rng() * 6.28, 0));
      m4.compose(pos, q, sc);
      trunks.setMatrixAt(i, m4); crowns.setMatrixAt(i, m4);
      const cold = chunk.biomeKey === 'mountain' ? 1 : 0;
      col.setRGB(0.16 + rng() * 0.08 + cold * 0.18, 0.36 + rng() * 0.14 + cold * 0.08, 0.2 + rng() * 0.06 + cold * 0.12);
      crowns.setColorAt(i, col);
    }
    trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.castShadow = false; crowns.castShadow = !!quality.shadow && quality.shadow >= 1024; crowns.receiveShadow = false;
    group.add(trunks, crowns);
    tris += pineCount * 38;
  }

  if (leafCount > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 6); trunkGeo.translate(0, 1.1, 0);
    const crownGeo = new THREE.IcosahedronGeometry(1.55, 1); crownGeo.scale(1, 0.95, 1); crownGeo.translate(0, 3.2, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, shared.barkMaterial, leafCount);
    const crowns = new THREE.InstancedMesh(crownGeo, shared.leafMaterial, leafCount);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color();
    for (let i = 0; i < leafCount; i++) {
      const pt = scatterPoint(8.5, 40);
      const s = 1.0 + rng() * 1.5;
      pos.set(pt.x, pt.y - 0.1, pt.z); sc.set(s * (0.85 + rng() * 0.3), s * (0.9 + rng() * 0.3), s);
      q.setFromEuler(e.set(0, rng() * 6.28, 0));
      m4.compose(pos, q, sc);
      trunks.setMatrixAt(i, m4); crowns.setMatrixAt(i, m4);
      const autumn = rng() < 0.16;
      if (autumn) col.setRGB(0.62 + rng() * 0.12, 0.36 + rng() * 0.1, 0.08);
      else col.setRGB(0.2 + rng() * 0.12, 0.42 + rng() * 0.16, 0.13 + rng() * 0.07);
      crowns.setColorAt(i, col);
    }
    trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    crowns.castShadow = !!quality.shadow && quality.shadow >= 1024;
    group.add(trunks, crowns);
    tris += leafCount * 90;
  }

  if (rockCount > 0) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const rocks = new THREE.InstancedMesh(geo, shared.rockMaterial, rockCount);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = 0; i < rockCount; i++) {
      const pt = scatterPoint(7.2, 36);
      const s = 0.35 + rng() * 1.5;
      pos.set(pt.x, pt.y + s * 0.12, pt.z); sc.set(s * (0.8 + rng() * 0.7), s * (0.55 + rng() * 0.5), s * (0.8 + rng() * 0.5));
      q.setFromEuler(e.set(rng() * 0.5, rng() * 6.28, rng() * 0.5));
      m4.compose(pos, q, sc); rocks.setMatrixAt(i, m4);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.castShadow = !!quality.shadow && quality.shadow >= 2048;
    group.add(rocks);
    tris += rockCount * 36;
  }

  // Distant tree billboards (impostors) — cheap single-quad trees at 44–82 m.
  if (farCount > 0 && quality.trees > 0.35) {
    const bgeo = new THREE.PlaneGeometry(6, 11);
    bgeo.translate(0, 5.5, 0);
    const bm = new THREE.InstancedMesh(bgeo, shared.billboardMaterial, farCount);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color();
    for (let i = 0; i < farCount; i++) {
      const pt = scatterPoint(44, 82);
      const s = 0.8 + rng() * 1.1;
      pos.set(pt.x, pt.y - 0.3, pt.z); sc.set(s, s, s);
      // Face towards the road roughly
      q.setFromEuler(e.set(0, pt.h + (pt.side < 0 ? Math.PI / 2 : -Math.PI / 2) + Math.PI / 2, 0));
      m4.compose(pos, q, sc); bm.setMatrixAt(i, m4);
      col.setRGB(0.45 + rng() * 0.2, 0.58 + rng() * 0.2, 0.42 + rng() * 0.16); bm.setColorAt(i, col);
    }
    bm.instanceMatrix.needsUpdate = true; if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
    bm.frustumCulled = false;
    group.add(bm);
    tris += farCount * 2;
  }

  // Mist sheets around the hills, only on presets that ask for them.
  if (quality.mist) {
    const mistGeo = new THREE.PlaneGeometry(110, 30);
    for (let k = 0; k < 2; k++) {
      const p = samples[k === 0 ? 4 : 18];
      const side = k === 0 ? (chunk.lakeSide || -1) : 1;
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      const d = side * (48 + (chunk.index % 3) * 9);
      const m = new THREE.Mesh(mistGeo, shared.mistMaterial);
      m.position.set(p.x + rx * d, p.y + 13 + (chunk.index % 2) * 5, p.z + rz * d);
      m.lookAt(p.x, p.y + 11, p.z);
      group.add(m);
    }
  }

  // ---- Fences ----
  if (!chunk.village && (chunk.biomeKey === 'meadow' || (chunk.biomeKey === 'forest' && rng() < 0.4)) && rng() < 0.72) {
    const parts = [];
    for (const side of [-1, 1]) {
      if (side < 0 ? chunk.guardL : chunk.guardR) continue;
      if (rng() < 0.25) continue;
      const d = side * (ROAD_HALF + 2.2);
      let prev = null;
      for (let i = 0; i <= SEG; i += 3) {
        const p = samples[i];
        const rx = Math.cos(p.h), rz = -Math.sin(p.h);
        const pt = new THREE.Vector3(p.x + rx * d, p.y + terrainRelY(chunk, side, p.s - chunk.baseS, Math.abs(d)), p.z + rz * d);
        const post = new THREE.BoxGeometry(0.14, 1.25, 0.14); paintGeometry(post, 0x8a6a48);
        post.translate(pt.x, pt.y + 0.62, pt.z); parts.push(post);
        if (prev) {
          for (const hh of [0.45, 0.9]) {
            const len = pt.distanceTo(prev);
            const rail = new THREE.BoxGeometry(0.07, 0.1, len + 0.5); paintGeometry(rail, 0x9a7a56);
            rail.rotateY(Math.atan2(pt.x - prev.x, pt.z - prev.z));
            rail.translate((pt.x + prev.x) / 2, (pt.y + prev.y) / 2 + hh, (pt.z + prev.z) / 2);
            parts.push(rail);
          }
        }
        prev = pt;
      }
    }
    if (parts.length) {
      const geo = mergeGeometries(parts); parts.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(geo, shared.vertexLambertMaterial);
      mesh.castShadow = !!quality.shadow && quality.shadow >= 1024;
      group.add(mesh);
    }
  }

  // ---- Villages: houses, lamps ----
  if (chunk.village) {
    const houseParts = [], glowParts = [];
    const sideCounts = { '-1': 0, '1': 0 };
    const wallColors = [0xe9dfcc, 0xdfe6ee, 0xd7c6a8, 0xf1e9dd, 0xb8c6d4, 0xcaa984];
    const roofColors = [0x8a3b2c, 0x3d4a5c, 0x7b4a34, 0x5b3a29, 0x36404c];
    for (let hsi = 0; hsi < 6; hsi++) {
      const i = 2 + Math.floor(rng() * (SEG - 3));
      const p = samples[i];
      const side = hsi % 2 === 0 ? -1 : 1;
      if (sideCounts[side] >= 3) continue;
      sideCounts[side]++;
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      const dist = 11 + rng() * 9;
      const sJit = (rng() - 0.5) * STEP * 1.2;
      const tx = Math.sin(p.h), tz = Math.cos(p.h);
      const bx = p.x + rx * side * dist + tx * sJit;
      const bz = p.z + rz * side * dist + tz * sJit;
      const by = p.y + terrainRelY(chunk, side, p.s - chunk.baseS + sJit, dist) - 0.25;
      const w = 4.4 + rng() * 2.4, d = 3.8 + rng() * 1.8, hgt = 2.8 + rng() * 1.3;
      const rot = p.h + (rng() - 0.5) * 0.3;
      const wallC = wallColors[Math.floor(rng() * wallColors.length)];
      const roofC = roofColors[Math.floor(rng() * roofColors.length)];
      const addBox = (geo, lx, ly, lz, color) => {
        paintGeometry(geo, color);
        geo.rotateY(rot); geo.translate(lx, ly, lz); houseParts.push(geo);
      };
      // House is oriented with its front (+Z local) towards the road.
      const cx = bx, cz = bz;
      addBox(new THREE.BoxGeometry(w, hgt, d), cx, by + hgt / 2, cz, wallC);
      // Hipped roof (four-sided pyramid) scaled to the house footprint.
      const roofH = 1.15 + rng() * 0.5;
      const roofGeo = new THREE.ConeGeometry(1, 1, 4);
      roofGeo.rotateY(Math.PI / 4);
      paintGeometry(roofGeo, roofC);
      roofGeo.scale((w + 0.7) / 2, roofH, (d + 0.8) / 2);
      roofGeo.rotateY(rot);
      roofGeo.translate(cx, by + hgt + roofH / 2, cz);
      houseParts.push(roofGeo);
      // Eaves overhang
      const eave = new THREE.BoxGeometry(w + 0.6, 0.12, d + 0.7);
      paintGeometry(eave, roofC); eave.rotateY(rot); eave.translate(cx, by + hgt + 0.04, cz); houseParts.push(eave);
      // Front door and windows on both long sides, local Z is across width (front faces road on X axis).

      const frontSign = -side; // direction towards the road in local X after rot
      for (let wnd = -1; wnd <= 1; wnd++) {
        const winW = 0.75, winH = 0.95;
        const lx = cx + Math.cos(rot) * frontSign * (w / 2 + 0.03) - Math.sin(rot) * wnd * 1.25;
        const lz = cz - Math.sin(rot) * frontSign * (w / 2 + 0.03) - Math.cos(rot) * wnd * 1.25;
        const isDoor = wnd === 0;
        if (!isDoor) {
          const win = new THREE.BoxGeometry(0.08, winH, winW);
          paintGeometry(win, 0x20324a);
          win.rotateY(rot);
          win.translate(lx, by + hgt * 0.58, lz);
          houseParts.push(win);
          // warm glow overlays
          if (rng() < 0.55) {
            const glow = new THREE.BoxGeometry(0.1, winH * 0.7, winW * 0.8);
            paintGeometry(glow, 0xffcf7a);
            glow.rotateY(rot); glow.translate(lx, by + hgt * 0.58, lz);
            glowParts.push(glow);
          }
        } else {
          const door = new THREE.BoxGeometry(0.1, 1.9, 0.95);
          paintGeometry(door, 0x4a3020);
          door.rotateY(rot); door.translate(lx, by + 0.96, lz);
          houseParts.push(door);
          const porch = new THREE.BoxGeometry(1.1, 0.12, 1.7);
          paintGeometry(porch, 0x8a8378);
          porch.rotateY(rot); porch.translate(cx + Math.cos(rot) * frontSign * (w / 2 + 0.5), by + 0.05, cz - Math.sin(rot) * frontSign * (w / 2 + 0.5));
          houseParts.push(porch);
        }
      }
      // back-side windows
      for (let wnd = -1; wnd <= 1; wnd += 2) {
        const lx = cx - Math.cos(rot) * frontSign * (w / 2 + 0.03) - Math.sin(rot) * wnd * 1.25;
        const lz = cz + Math.sin(rot) * frontSign * (w / 2 + 0.03) - Math.cos(rot) * wnd * 1.25;
        const win = new THREE.BoxGeometry(0.08, 0.85, 0.75); paintGeometry(win, 0x22344a); win.rotateY(rot); win.translate(lx, by + hgt * 0.58, lz); houseParts.push(win);
      }
    }
    // Street lamps by the road edge.
    for (let li = 1; li < SEG; li += 6) {
      const p = samples[li];
      const side = (li / 6) % 2 === 0 ? -1 : 1;
      const rx = Math.cos(p.h), rz = -Math.sin(p.h);
      const d = side * (ROAD_HALF + 1.2);
      const bx = p.x + rx * d, bz = p.z + rz * d;
      const pole = new THREE.CylinderGeometry(0.07, 0.1, 5.2, 5); paintGeometry(pole, 0x3a4350); pole.translate(bx, p.y + 2.6, bz); houseParts.push(pole);
      const arm = new THREE.BoxGeometry(1.2, 0.08, 0.08); paintGeometry(arm, 0x3a4350); arm.rotateY(p.h); arm.translate(bx - rx * side * 0.55, p.y + 5.15, bz - rz * side * 0.55); houseParts.push(arm);
      const bulb = new THREE.SphereGeometry(0.19, 6, 5); paintGeometry(bulb, 0xffd48a); bulb.translate(bx - rx * side * 1.05, p.y + 5.02, bz - rz * side * 1.05); glowParts.push(bulb);
    }
    if (houseParts.length) {
      const geo = mergeGeometries(houseParts); houseParts.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(geo, shared.vertexLambertMaterial);
      mesh.castShadow = !!quality.shadow && quality.shadow >= 1024;
      mesh.receiveShadow = false;
      group.add(mesh);
    }
    if (glowParts.length) {
      const geo = mergeGeometries(glowParts); glowParts.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(geo, shared.glowMaterial);
      group.add(mesh);
    }
  }

  // ---- Road signs ----
  const wantSign = chunk.chunkCount > 0 && chunk.chunkCount % 2 === 0;
  if (wantSign) {
    const sIdx = 3;
    const p = samples[sIdx];
    const side = chunk.chunkCount % 4 === 0 ? 1 : -1;
    const rx = Math.cos(p.h), rz = -Math.sin(p.h);
    const d = side * (ROAD_HALF + 1.55);
    const bx = p.x + rx * d, bz = p.z + rz * d;
    const texKey = chunk.village ? 'village' : chunk.biomeKey;
    const signTex = shared.getSignTexture(texKey);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.0), shared.signMaterial(signTex));
    const yaw = p.h + (side > 0 ? Math.PI : 0);
    board.position.set(bx, p.y + 2.45, bz);
    board.rotation.y = yaw;
    board.userData.ownedMaterial = true;
    group.add(board);
    const postG = new THREE.CylinderGeometry(0.055, 0.07, 2.15, 5); postG.translate(bx, p.y + 1.05, bz);
    const post = new THREE.Mesh(postG, shared.postMaterial); group.add(post);
    // Speed-limit disc on alternating signs.
    if (chunk.chunkCount % 4 === 2) {
      const limit = chunk.biomeKey === 'mountain' ? 60 : chunk.biomeKey === 'desert' ? 110 : chunk.biomeKey === 'forest' ? 80 : 90;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), shared.speedMaterial(limit));
      disc.position.set(bx - Math.sin(yaw) * 1.9, p.y + 2.45, bz - Math.cos(yaw) * 1.9);
      disc.rotation.y = yaw;
      group.add(disc);
    }
  }

  group.userData.tris = tris;
  group.userData.biome = chunk.biomeKey;
  return group;
}

export function paintGeometry(geo, hex) {
  const c = new THREE.Color(hex);
  // geometry colors live in linear space for vertex-colored materials
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

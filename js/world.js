// Environment, streaming, sky, weather, traffic and reflections for Infinity Drift.
import * as THREE from 'three';
import { CHUNK_LEN, ROAD_HALF, SHOULDER, BIOMES, WEATHER_STATES, pick } from './config.js';
import { RoadGenerator, SEG, STEP, sampleRoadInterp, buildChunkObject, disposeObject, mulberry32, paintGeometry } from './road.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const WEATHER_PRESETS = {
  clear: { cloud: 0.08, fog: 0.0014, rain: 0, snow: 0, storm: 0, wind: 0.3 },
  cloudy: { cloud: 0.62, fog: 0.0024, rain: 0, snow: 0, storm: 0, wind: 0.5 },
  fog: { cloud: 0.72, fog: 0.0085, rain: 0, snow: 0, storm: 0, wind: 0.2 },
  rain: { cloud: 0.9, fog: 0.0048, rain: 1, snow: 0, storm: 0.05, wind: 0.7 },
  snow: { cloud: 0.74, fog: 0.0058, rain: 0, snow: 1, storm: 0, wind: 0.45 },
  storm: { cloud: 1.0, fog: 0.0066, rain: 1, snow: 0, storm: 1, wind: 1.0 },
};

function canvasTexture(canvas, { repeat = false, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function makeRoadTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#3d4148'; g.fillRect(0, 0, 256, 1024);
  const rng = mulberry32(998);
  // Grain, aggregate and subtle patches.
  for (let i = 0; i < 26000; i++) {
    const x = rng() * 256, y = rng() * 1024, v = 40 + rng() * 55;
    g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.25 + rng() * 0.4})`;
    g.fillRect(x, y, 1 + rng() * 1.6, 1 + rng() * 1.6);
  }
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(20,22,26,${0.12 + rng() * 0.15})`; g.lineWidth = 1 + rng() * 2;
    g.beginPath(); let x = rng() * 256, y = rng() * 1024; g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (rng() - 0.5) * 40; y += rng() * 30; g.lineTo(x, y); }
    g.stroke();
  }
  // Tyre wear strips.
  for (const cx of [72, 184]) {
    const grad = g.createLinearGradient(cx - 26, 0, cx + 26, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(0.5, 'rgba(10,12,16,0.22)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(cx - 26, 0, 52, 1024);
  }
  // Edge lines.
  g.fillStyle = 'rgba(232,236,240,0.92)';
  g.fillRect(11, 0, 7, 1024); g.fillRect(238, 0, 7, 1024);
  // Dashed centre line (two dashes per 12 m tile).
  for (const y0 of [30, 512]) {
    g.fillStyle = 'rgba(244,246,248,0.9)'; g.fillRect(124, y0, 8, 300);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(126, y0, 2, 300);
  }
  // Worn line patches.
  for (let i = 0; i < 200; i++) {
    g.fillStyle = `rgba(56,60,68,${0.25 + rng() * 0.3})`;
    const x = [11, 238][Math.floor(rng() * 2)] + rng() * 7;
    g.fillRect(x, rng() * 1024, 2 + rng() * 3, 4 + rng() * 16);
  }
  return canvasTexture(c, { repeat: true });
}

function makePuddleTexture() {
  const size = 256; const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const rng = mulberry32(4411);
  const grid = new Float32Array(33 * 33).map(() => rng());
  const val = (x, y) => {
    const xi = Math.floor(x) % 32, yi = Math.floor(y) % 32, xf = x - Math.floor(x), yf = y - Math.floor(y);
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = grid[yi * 33 + xi], b = grid[yi * 33 + xi + 1], c2 = grid[(yi + 1) * 33 + xi], d = grid[(yi + 1) * 33 + xi + 1];
    return lerp(lerp(a, b, u), lerp(c2, d, u), v);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let f = 0, amp = 0.55, freq = 0.07;
    for (let o = 0; o < 3; o++) { f += val(x * freq, y * freq) * amp; amp *= 0.5; freq *= 2.1; }
    const n = clamp((f - 0.42) / 0.4, 0, 1);
    const v = Math.round(90 + n * 150);
    const i = (y * size + x) * 4; img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = canvasTexture(c, { repeat: true, srgb: false }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

function makeDotTexture(soft = true) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (soft) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
  else { gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); }
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return canvasTexture(c, { srgb: false });
}

function makeTreeBillboardTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 128);
  // pine silhouette layers + a hint of broadleaf so the tinted impostor reads as a tree
  g.fillStyle = 'rgba(70,48,32,1)'; g.fillRect(29, 86, 6, 42);
  const layers = [[32, 92, 26, 30], [32, 72, 22, 30], [32, 50, 17, 30], [32, 28, 11, 28]];
  for (const [x, y, rx, ry] of layers) {
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = 'rgba(128,160,110,1)'; g.fill();
  }
  g.beginPath(); g.ellipse(32, 50, 15, 26, 0, 0, Math.PI * 2); g.fillStyle = 'rgba(170,200,150,0.55)'; g.fill();
  return canvasTexture(c);
}

function makeMistTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 64);
  // fade left and right
  const gr2 = g.createLinearGradient(0, 0, 128, 0);
  gr2.addColorStop(0, 'rgba(0,0,0,1)'); gr2.addColorStop(0.25, 'rgba(0,0,0,0)'); gr2.addColorStop(0.75, 'rgba(0,0,0,0)'); gr2.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = gr2; g.fillRect(0, 0, 128, 64);
  return canvasTexture(c);
}

function makeRayTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.translate(128, 128);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,236,190,0.95)'); gr.addColorStop(0.15, 'rgba(255,210,140,0.55)'); gr.addColorStop(0.5, 'rgba(255,170,90,0.12)'); gr.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = gr; g.fillRect(-128, -128, 256, 256);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    g.save(); g.rotate((i / 16) * Math.PI * 2 + (i % 3) * 0.1);
    const rg = g.createLinearGradient(0, 0, 128, 0);
    rg.addColorStop(0, 'rgba(255,225,170,0.42)'); rg.addColorStop(1, 'rgba(255,180,90,0)');
    g.fillStyle = rg; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, -9 - (i % 4) * 3); g.lineTo(128, 9 + (i % 3) * 4); g.closePath(); g.fill(); g.restore();
  }
  return canvasTexture(c);
}

function makeSignCanvas(type, lang = 'fa') {
  const c = document.createElement('canvas'); c.width = 640; c.height = 196; const g = c.getContext('2d');
  g.fillStyle = '#0f4c9c'; g.fillRect(0, 0, 640, 196);
  g.strokeStyle = '#eaf3ff'; g.lineWidth = 7; g.strokeRect(8, 8, 624, 180);
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const texts = {
    forest: ['جنگل سرسبز', 'FOREST AHEAD'], mountain: ['کوه‌های برفی', 'SNOWY MOUNTAINS'], desert: ['کویر آرام', 'DESERT ROAD'],
    lake: ['دریاچه آبی', 'LAKESIDE'], meadow: ['دشت گل‌ها', 'MEADOWS'], village: ['روستای مهربان', 'VILLAGE WELCOME'],
  };
  const [fa, en] = texts[type] || texts.meadow;
  g.font = 'bold 74px Tahoma, "Vazirmatn", Arial, sans-serif';
  g.direction = 'rtl';
  g.fillText(fa, 320, 72);
  g.direction = 'ltr';
  g.font = 'bold 44px Arial, sans-serif';
  g.fillStyle = '#a9d2ff';
  g.fillText(en, 320, 145);
  return c;
}
function makeSpeedCanvas(limit) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.fillStyle = '#d92c2c'; g.fill();
  g.beginPath(); g.arc(128, 128, 86, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  g.fillStyle = '#101418'; g.font = 'bold 104px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(limit), 128, 136);
  return c;
}

// ---------------------------------------------------------------------------
// Sky shader

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const SKY_FRAG = `
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir, uMoonDir, uMoonRight, uMoonUp;
uniform float uTime, uDay, uSunset, uCloud, uStorm, uFlash, uMoonPhase, uStar;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return v;
}
void main(){
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float day = uDay;
  float sunDot = max(dot(dir, uSunDir), 0.0);
  vec3 zenDay = vec3(0.012, 0.075, 0.34), zenNight = vec3(0.002, 0.004, 0.018);
  vec3 horDay = vec3(0.19, 0.36, 0.68), horNight = vec3(0.012, 0.022, 0.055);
  vec3 zen = mix(zenNight, zenDay, day);
  vec3 hor = mix(horNight, horDay, day);
  hor = mix(hor, horDay * 1.25, 0.2 * day);
  float up = clamp(h, 0.0, 1.0);
  vec3 col = mix(hor, zen, pow(up, 0.48));
  // golden hour glow near the sun and along the horizon
  float horizonBand = exp(-max(h, 0.0) * 5.0);
  vec3 sunsetCol = vec3(1.0, 0.24, 0.045);
  col = mix(col, sunsetCol, uSunset * horizonBand * (0.25 + 0.75 * pow(sunDot, 2.5)));
  col += sunsetCol * uSunset * pow(sunDot, 10.0) * 0.35;
  // sun disc + halo
  float sunDisc = smoothstep(0.99955, 0.99985, sunDot) * day;
  float halo = pow(sunDot, 120.0) * (0.35 + 0.65 * uSunset) * day;
  col += vec3(1.0, 0.84, 0.6) * halo * 0.8 + vec3(1.0, 0.95, 0.82) * sunDisc * 4.0;
  // stars
  vec3 sp = dir * 190.0;
  vec3 cell = floor(sp);
  float starHash = hash3(cell);
  float star = step(0.9962, starHash) * smoothstep(0.62, 0.0, length(fract(sp) - 0.5));
  float tw = 0.65 + 0.35 * sin(uTime * (2.0 + starHash * 5.0) + starHash * 40.0);
  col += vec3(0.75, 0.85, 1.0) * star * tw * uStar * (1.0 - uCloud * 0.85) * smoothstep(0.0, 0.15, h);
  // moon with phases
  float md = dot(dir, uMoonDir);
  vec2 mp = vec2(dot(dir, uMoonRight), dot(dir, uMoonUp)) / 0.034;
  float mr = length(mp);
  float moonDisk = smoothstep(1.02, 0.94, mr) * step(0.0, md);
  float ph = uMoonPhase;
  float shift = ph < 0.5 ? ph * 4.0 : -(ph - 0.5) * 4.0;
  float darkR = length(mp - vec2(shift, 0.0));
  float lit = smoothstep(0.92, 1.06, darkR);
  float moonVis = (1.0 - day) * smoothstep(0.05, 0.25, 1.0 - uCloud * 0.8);
  col += vec3(0.82, 0.88, 1.0) * moonDisk * (0.06 + lit * 1.35) * moonVis;
  col += vec3(0.36, 0.48, 0.8) * pow(max(md, 0.0), 160.0) * 0.35 * (1.0 - day) * (1.0 - uCloud * 0.7);
  // clouds projected onto a virtual plane
  vec2 cuv = dir.xz / (abs(dir.y) + 0.19) * 0.55 + vec2(uTime * 0.006, uTime * 0.002);
  float f = fbm(cuv * 1.15 + 3.0);
  f = f * 0.72 + fbm(cuv * 2.7 + 17.0) * 0.28;
  float cov = smoothstep(0.62 - uCloud * 0.48, 0.86 - uCloud * 0.3, f) * smoothstep(-0.03, 0.12, h);
  float cloudShade = smoothstep(0.55, 0.95, f);
  vec3 cloudDay = mix(vec3(0.86, 0.85, 0.86), vec3(0.42, 0.5, 0.68), cloudShade);
  vec3 cloudCol = mix(vec3(0.025, 0.032, 0.06), cloudDay, day);
  cloudCol = mix(cloudCol, cloudCol * vec3(0.55, 0.57, 0.62), uStorm * 0.75);
  // warm underside at sunset
  cloudCol = mix(cloudCol, vec3(1.0, 0.48, 0.25), uSunset * 0.5 * (0.4 + 0.6 * sunDot));
  float alpha = clamp(cov * (0.55 + uCloud * 0.45), 0.0, 0.97);
  col = mix(col, cloudCol, alpha);
  // lightning lights up the clouds
  col += vec3(0.75, 0.82, 1.0) * uFlash * (0.22 + alpha * 0.85);
  // below horizon fade to a dark ground haze
  col = mix(col, mix(vec3(0.035, 0.05, 0.08), vec3(0.38, 0.45, 0.52), day), smoothstep(0.0, -0.22, h));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Road shader with wet puddles, snow cover, headlight pools and screen-space reflection.
const ROAD_VERT = `
attribute float aSurf;
varying vec2 vUv; varying vec3 vWorld; varying float vSurf;
void main(){
  vUv = uv; vSurf = aSurf;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const ROAD_FRAG = `
precision highp float;
varying vec2 vUv; varying vec3 vWorld; varying float vSurf;
uniform sampler2D uRoadTex, uDirtTex, uPuddleTex, uReflectTex;
uniform vec3 uSunDir, uSunColor, uAmbient, uFogColor, uCarPos, uCarDir;
uniform float uFogDensity, uWet, uSnow, uHeadlights, uTime, uReflectOn, uPuddleOn;
uniform vec2 uResolution;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
void main(){
  vec3 asphalt = texture2D(uRoadTex, vec2(vUv.x, vUv.y)).rgb;
  vec3 dirt = texture2D(uDirtTex, vWorld.xz * 0.11).rgb;
  // procedural asphalt grain + dirt pebbles layered on top of the maps
  float grain = noise(vWorld.xz * 5.5) * 0.6 + noise(vWorld.xz * 17.0) * 0.4;
  asphalt *= 0.82 + grain * 0.36;
  vec3 albedo = mix(asphalt, dirt * 0.88 + grain * 0.08, step(0.5, vSurf) * (1.0 - step(1.5, vSurf)));
  float n1, n2;
  #ifdef LOW_Q
    // Cheap path for Low / Battery Saver: two evals of a procedural value instead of extra texture reads.
    n1 = noise(vWorld.xz * 0.11); n2 = noise(vWorld.xz * 0.31 + 7.0);
  #else
    n1 = texture2D(uPuddleTex, vWorld.xz * 0.036).r;
    n2 = texture2D(uPuddleTex, vWorld.xz * 0.11 + 0.3).r;
  #endif
  float pn = n1 * 0.65 + n2 * 0.35;
  float puddle = smoothstep(0.52, 0.63, pn) * uWet * step(vSurf, 1.5) * uPuddleOn;
  float wetFilm = uWet * step(vSurf, 1.5) * (0.45 + 0.55 * n1);
  // snow cover builds up on everything, strongest outside tyre tracks.
  float snowNoise = smoothstep(0.3, 0.62, pn + 0.12);
  float snow = clamp(uSnow * (0.55 + 0.45 * snowNoise), 0.0, 0.96);
  albedo = mix(albedo, vec3(0.86, 0.9, 0.96) * (0.85 + grain * 0.2), snow);
  albedo *= mix(1.0, 0.52, wetFilm);
  albedo = mix(albedo, albedo * 0.38 + vec3(0.015, 0.03, 0.055), puddle * 0.85);
  // simple lighting
  vec3 N = normalize(vec3((n2 - 0.5) * puddle * 0.18, 1.0, (n1 - 0.5) * puddle * 0.18));
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  vec3 col = albedo * (uAmbient + uSunColor * ndl);
  // specular sheen on wet surfaces
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), mix(40.0, 220.0, puddle));
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  col += uSunColor * spec * (wetFilm * 0.35 + puddle * 1.4) * (1.0 - snow * 0.85);
  // wet reflection of the world & car (high presets)
  if (uReflectOn > 0.5 && uWet > 0.02) {
    vec2 uv = gl_FragCoord.xy / uResolution;
    vec2 ruv = vec2(uv.x, 1.0 - uv.y);
    vec2 dist = (vec2(n2, n1) - 0.5) * (0.016 + puddle * 0.028);
    vec3 refl = texture2D(uReflectTex, clamp(ruv + dist, 0.002, 0.998)).rgb;
    float k = (puddle * 0.62 + wetFilm * 0.16) * (0.35 + fres * 0.9) * (1.0 - snow * 0.9);
    col = mix(col, refl, clamp(k, 0.0, 0.72));
  }
  // headlight pool transported onto the road (carries at night and in fog)
  vec3 toFrag = vWorld - uCarPos;
  float fwd = dot(toFrag, uCarDir);
  float side = dot(toFrag, vec3(-uCarDir.z, 0.0, uCarDir.x));
  float beam = smoothstep(52.0, 2.0, fwd + abs(side) * 0.5) * smoothstep(11.0, 1.2, abs(side)) * smoothstep(-3.0, 5.0, fwd);
  vec3 lampCol = vec3(1.0, 0.9, 0.72);
  col += albedo * lampCol * beam * uHeadlights * (1.2 + puddle * 1.6 + snow * 0.3);
  col += lampCol * beam * uHeadlights * (0.06 + puddle * 0.12);
  // exponential fog
  float distFog = length(vWorld - cameraPosition);
  float fog = 1.0 - exp(-pow(distFog * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------------------

export class World {
  constructor(scene, renderer, opts = {}) {
    this.scene = scene; this.renderer = renderer;
    this.lang = opts.lang || 'fa';
    this.quality = opts.quality;
    this.seed = opts.seed || 20261228;
    this.road = new RoadGenerator(this.seed, -2);
    this.chunkObjects = new Map();
    this.pending = [];
    this.roadPoint = {};
    this.roadMeshes = [];
    this.time = 9.0;
    this.elapsed = 0;
    this.mapArray = new Float32Array(256 * 2);
    this.mapCount = 0;
    this.onThunder = null;
    this.carRef = null;
    this.traffic = [];
    this.trafficGroup = new THREE.Group(); this.trafficGroup.name = 'traffic';
    this.trafficDensity = 'light';
    this.trafficTimer = 2;
    this.trafficCooldown = 0;
    this.trafficGroup.visible = false;
    this.worldSeed = this.seed;
    this.isReady = false;

    this.weather = {
      mode: 'auto', targetName: 'clear', weights: {}, autoTimer: 34,
      wetness: 0, snowCover: 0, cloud: 0.08, fog: 0.0014, rain: 0, snow: 0, storm: 0, wind: 0.3, flash: 0, nextFlash: 5,
    };
    for (const k of WEATHER_STATES) this.weather.weights[k] = k === 'clear' ? 1 : 0;
    this.road.ensureIndex(1);
    this.tex = {}; this.texReady = false;
    this.snowUniform = { value: 0 };
  }

  async init(onProgress) {
    const loader = new THREE.TextureLoader();
    const names = ['grass', 'sand', 'dirt', 'gravel', 'rock', 'bark', 'rock_n', 'bark_n'];
    let done = 0;
    const load = (n) => new Promise((res) => {
      loader.load(`assets/textures/${n}.jpg`, (t) => {
        const isData = n.endsWith('_n');
        t.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        t.name = n;
        this.tex[n] = t; done++; onProgress && onProgress(done / (names.length + 2)); res(t);
      }, undefined, () => { done++; onProgress && onProgress(done / (names.length + 2)); res(null); });
    });
    await Promise.all(names.map(load));
    // UI assets & generated textures
    this.tex.road = makeRoadTexture();
    this.tex.puddle = makePuddleTexture();
    this.tex.dot = makeDotTexture(true);
    this.tex.blob = makeDotTexture(false);
    this.tex.tree = makeTreeBillboardTexture();
    this.tex.mist = makeMistTexture();
    this.tex.ray = makeRayTexture();
    this.tex.snow = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      g.fillStyle = '#dfe8f5'; g.fillRect(0, 0, 128, 128);
      const r = mulberry32(551);
      for (let i = 0; i < 900; i++) { const v = 210 + r() * 45; g.fillStyle = `rgba(${v},${v + 4},255,${0.25 + r() * 0.4})`; g.fillRect(r() * 128, r() * 128, 1 + r() * 3, 1 + r() * 3); }
      const t = canvasTexture(c, { repeat: true }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    onProgress && onProgress(0.95);
    this._initMaterials();
    this._initSky();
    this._initLights();
    this._initParticles();
    this.scene.add(this.trafficGroup);
    this.isReady = true;
    onProgress && onProgress(1);
  }

  _initMaterials() {
    const q = this.quality;
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const groundMap = (k) => (q.textures ? this.tex[k] : null);
    const terrainMats = {};
    const tintMap = { grass: 0xffffff, sand: 0xffffff, dirt: 0xffffff, gravel: 0xffffff, snow: 0xffffff, rock: 0xffffff };
    const makeTerrain = (kind) => {
      let mapKey = kind; let color = 0xffffff; let rough = 0.96;
      if (kind === 'snow') { mapKey = q.textures ? 'snow' : null; color = 0xf4f8ff; rough = 0.86; }
      const m = std({ map: kind === 'snow' ? this.tex.snow : groundMap(mapKey), color, roughness: rough, metalness: 0, vertexColors: true });
      m.userData.kind = kind; m.userData.mapKey = kind === 'snow' ? 'snow' : mapKey;
      return m;
    };
    for (const k of ['grass', 'sand', 'dirt', 'gravel', 'snow', 'rock']) terrainMats[k] = makeTerrain(k);
    const shoulderMats = {};
    for (const k of ['grass', 'sand', 'dirt', 'gravel', 'snow']) shoulderMats[k] = std({ map: k === 'snow' ? this.tex.snow : groundMap(k === 'grass' ? 'gravel' : k), color: k === 'snow' ? 0xeef4ff : k === 'sand' ? 0xd8c09a : 0xb0a898, roughness: 1 });

    const addSnowBlend = (m) => {
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uSnowAmt = this.snowUniform;
        shader.fragmentShader = 'uniform float uSnowAmt;\n' + shader.fragmentShader.replace('#include <map_fragment>',
          '#include <map_fragment>\n float snowCover = smoothstep(0.05, 0.72, uSnowAmt) * 0.92; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.87, 0.95), snowCover);');
      };
      m.customProgramCacheKey = () => 'snow-blend';
      return m;
    };
    for (const k of Object.keys(terrainMats)) addSnowBlend(terrainMats[k]);
    for (const k of Object.keys(shoulderMats)) addSnowBlend(shoulderMats[k]);

    const roadMaterial = new THREE.ShaderMaterial({
      vertexShader: ROAD_VERT, fragmentShader: ROAD_FRAG,
      uniforms: {
        uRoadTex: { value: this.tex.road }, uDirtTex: { value: this.tex.dirt }, uPuddleTex: { value: this.tex.puddle },
        uReflectTex: { value: null }, uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uSunColor: { value: new THREE.Color(2.4, 2.25, 2.0) },
        uAmbient: { value: new THREE.Color(0.5, 0.58, 0.7) }, uFogColor: { value: new THREE.Color(0.6, 0.75, 0.9) },
        uCarPos: { value: new THREE.Vector3() }, uCarDir: { value: new THREE.Vector3(0, 0, 1) },
        uFogDensity: { value: 0.002 }, uWet: { value: 0 }, uSnow: { value: 0 }, uHeadlights: { value: 0 }, uTime: { value: 0 },
        uReflectOn: { value: 0 }, uPuddleOn: { value: 1 }, uResolution: { value: new THREE.Vector2(1280, 720) },
      },
      toneMapped: true,
      defines: q.lowPath ? { LOW_Q: '' } : {},
    });
    this.roadMaterial = roadMaterial;
    this.roadMaterial.extensions = { derivatives: true };

    const signCache = new Map();
    const getSignTexture = (type) => {
      const key = type + '_' + this.lang;
      if (!signCache.has(key)) signCache.set(key, canvasTexture(makeSignCanvas(type, this.lang)));
      return signCache.get(key);
    };
    const speedCache = new Map();
    const speedMaterial = (limit) => {
      if (!speedCache.has(limit)) speedCache.set(limit, new THREE.MeshBasicMaterial({ map: canvasTexture(makeSpeedCanvas(limit)), transparent: true, side: THREE.DoubleSide, toneMapped: false }));
      return speedCache.get(limit);
    };
    const signMaterials = new Map();
    const signMaterial = (tex) => {
      if (!signMaterials.has(tex)) signMaterials.set(tex, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1, emissive: 0x112244, emissiveIntensity: 0.25 }));
      return signMaterials.get(tex);
    };

    this.billboardMaterial = new THREE.MeshBasicMaterial({ map: this.tex.tree, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, color: 0xffffff, fog: true });
    this.billboardMaterial.userData.keep = true;
    this.mistMaterial = new THREE.MeshBasicMaterial({ map: this.tex.mist, transparent: true, opacity: 0.5, depthWrite: false, color: 0xdfe9f7, fog: true, side: THREE.DoubleSide });
    this.waterMaterial = std({ color: 0x1f5f9e, roughness: 0.08, metalness: 0.45, transparent: true, opacity: 0.88, envMapIntensity: 1.2 });
    this.guardMaterial = std({ color: 0xb9c2cb, roughness: 0.34, metalness: 0.82, side: THREE.DoubleSide });
    this.postMaterial = std({ color: 0x8a95a1, roughness: 0.5, metalness: 0.7 });
    this.vertexBasicMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.vertexLambertMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.vertexLambertMaterial.userData.keep = true;
    this.glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.glowMaterial.color.setRGB(1.7, 1.45, 0.95);
    this.barkMaterial = std({ map: groundMap('bark'), roughness: 0.95, color: 0x9a8268 });
    this.pineMaterial = std({ color: 0xffffff, roughness: 0.92, flatShading: true });
    this.leafMaterial = std({ color: 0xffffff, roughness: 0.9, flatShading: true });
    this.rockMaterial = std({ map: groundMap('rock'), normalMap: q.normalMaps ? this.tex.rock_n : null, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.94, color: 0xc8c4be });

    this.shared = {
      roadMaterial, terrainMaterial: (k) => terrainMats[k === 'snow' ? 'snow' : k], shoulderMaterial: (k) => shoulderMats[k] || shoulderMats.gravel,
      waterMaterial: this.waterMaterial, guardMaterial: this.guardMaterial, postMaterial: this.postMaterial,
      vertexBasicMaterial: this.vertexBasicMaterial, vertexLambertMaterial: this.vertexLambertMaterial, glowMaterial: this.glowMaterial,
      barkMaterial: this.barkMaterial, pineMaterial: this.pineMaterial, leafMaterial: this.leafMaterial, rockMaterial: this.rockMaterial,
      billboardMaterial: this.billboardMaterial, mistMaterial: this.mistMaterial, signMaterial, getSignTexture, speedMaterial,
    };
  }

  _initSky() {
    const geo = new THREE.SphereGeometry(600, 32, 16);
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, uMoonDir: { value: new THREE.Vector3(-0.4, -0.7, -0.3) },
      uMoonRight: { value: new THREE.Vector3(1, 0, 0) }, uMoonUp: { value: new THREE.Vector3(0, 0, 1) },
      uTime: { value: 0 }, uDay: { value: 1 }, uSunset: { value: 0 }, uCloud: { value: 0.1 }, uStorm: { value: 0 }, uFlash: { value: 0 }, uMoonPhase: { value: 0.35 }, uStar: { value: 0 },
    };
    this.sky = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.skyUniforms, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -100;
    this.scene.add(this.sky);
    this.fog = new THREE.FogExp2(0x9bc2ea, 0.0016);
    this.scene.fog = this.fog;
    // sun rays sprite
    this.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.ray, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, opacity: 0.6, fog: false }));
    this.sunSprite.scale.set(150, 150, 1);
    this.sunSprite.renderOrder = -90;
    this.scene.add(this.sunSprite);
  }

  _initLights() {
    this.hemi = new THREE.HemisphereLight(0xbcd8ff, 0x4a4438, 1.1);
    this.scene.add(this.hemi);
    this.sunLight = new THREE.DirectionalLight(0xfff1dd, 2.6);
    this.sunLight.castShadow = false;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1; this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.camera.left = -28; this.sunLight.shadow.camera.right = 28;
    this.sunLight.shadow.camera.top = 28; this.sunLight.shadow.camera.bottom = -28;
    this.sunLight.shadow.bias = -0.0007; this.sunLight.shadow.normalBias = 0.05;
    this.scene.add(this.sunLight);
    this.sunLight.target = new THREE.Object3D();
    this.scene.add(this.sunLight.target);
  }

  _initParticles() {
    // Rain as line streaks.
    const RN = 900;
    this.rainMax = RN;
    const rp = new Float32Array(RN * 6);
    const rr = mulberry32(88);
    this.rainData = [];
    for (let i = 0; i < RN; i++) {
      this.rainData.push({ x: (rr() - 0.5) * 44, y: rr() * 22, z: (rr() - 0.5) * 44, s: 0.8 + rr() * 0.5 });
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xbfdcff, transparent: true, opacity: 0.42, depthWrite: false, fog: false }));
    this.rain.frustumCulled = false; this.rain.visible = false; this.scene.add(this.rain);
    // Snow points.
    const SN = 700; this.snowMax = SN;
    const sp = new Float32Array(SN * 3); this.snowData = [];
    for (let i = 0; i < SN; i++) this.snowData.push({ x: (rr() - 0.5) * 44, y: rr() * 18, z: (rr() - 0.5) * 44, s: 0.6 + rr() * 0.9, ph: rr() * 6.28 });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snowPts = new THREE.Points(sg, new THREE.PointsMaterial({ map: this.tex.dot, color: 0xffffff, size: 0.24, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true, fog: true }));
    this.snowPts.frustumCulled = false; this.snowPts.visible = false; this.scene.add(this.snowPts);
  }

  applyLang(lang) {
    this.lang = lang;
    // Signs created after a language switch pick up the new cache automatically; existing chunks keep working.
  }

  applyQuality(q) {
    this.quality = q;
    const wantLow = !!q.lowPath;
    const hasLow = this.roadMaterial.defines && this.roadMaterial.defines.LOW_Q !== undefined;
    if (wantLow !== hasLow) { this.roadMaterial.defines = wantLow ? { LOW_Q: '' } : {}; this.roadMaterial.needsUpdate = true; }
    this.roadMaterial.uniforms.uPuddleOn.value = q.puddleRough ? 1 : 0;
    this.rockMaterial.normalMap = q.normalMaps ? this.tex.rock_n : null;
    this.rockMaterial.needsUpdate = true;
    // Toggle textures with their own map presence.
    const mapNames = ['grass', 'sand', 'dirt', 'gravel', 'bark', 'rock'];
    for (const [k, m] of Object.entries({ grass: this.shared.terrainMaterial('grass'), sand: this.shared.terrainMaterial('sand'), dirt: this.shared.terrainMaterial('dirt'), gravel: this.shared.terrainMaterial('gravel') })) {
      if (!q.textures) { if (m.map) { m.userData._map = m.map; m.map = null; m.needsUpdate = true; } } else if (!m.map) { m.map = this.tex[k]; m.needsUpdate = true; }
    }
    if (!q.textures) { if (this.barkMaterial.map) { this.barkMaterial.userData._map = this.barkMaterial.map; this.barkMaterial.map = null; this.barkMaterial.needsUpdate = true; } }
    else if (!this.barkMaterial.map) { this.barkMaterial.map = this.tex.bark; this.barkMaterial.needsUpdate = true; }
    if (this.sunLight.castShadow) {
      const s = Math.min(q.shadowSize || 512, 2048);
      if (this.sunLight.shadow.mapSize.x !== s) {
        this.sunLight.shadow.mapSize.set(s, s);
        if (this.sunLight.shadow.map) { this.sunLight.shadow.map.dispose(); this.sunLight.shadow.map = null; }
      }
    }
    this.mistMaterial.visible = q.mist;
    this.mistMaterial.opacity = q.mist ? 0.5 : 0;
    this.billboardMaterial.opacity = 1;
    if (this.reflectionRT) { /* sized on next use */ }
  }

  // ---- Streaming -----------------------------------------------------------
  _chunkRange() {
    const q = this.quality; const ahead = q.viewAhead, behind = q.viewBehind;
    return { behind, ahead };
  }

  ensureAround(s, synchronous = false) {
    const ci = Math.floor(s / CHUNK_LEN);
    const { ahead, behind } = this._chunkRange();
    const lo = ci - behind, hi = ci + ahead;
    // Sequential generation: road generator extends forward, so create road data for everything up to hi first.
    for (let i = this.road.nextIndex; i <= hi; i++) this.road.ensureIndex(i);
    for (let i = lo; i <= hi; i++) {
      if (!this.chunkObjects.has(i)) {
        if (!this.pending.includes(i)) this.pending.push(i);
      }
    }
    // Trim far chunks.
    for (const [i, obj] of this.chunkObjects) {
      if (i < lo - 1 || i > hi + 1) this._removeChunk(i);
    }
    for (const i of Array.from(this.pending)) if (i < lo - 1 || i > hi + 1) this.pending.splice(this.pending.indexOf(i), 1);
    // Chunks removed from the generator only after their visual is gone.
    for (const key of Array.from(this.road.chunks.keys())) {
      if (key < lo - 2) this.road.chunks.delete(key); // generator never needs to go back this far
    }
    if (synchronous) this._buildPending(9999, Infinity);
  }

  _buildChunk(i) {
    const chunk = this.road.chunks.get(i);
    if (!chunk) return;
    const t0 = performance.now();
    const obj = buildChunkObject(chunk, { shared: this.shared, quality: this.quality, treeTexture: this.tex.tree });
    this.scene.add(obj);
    this.chunkObjects.set(i, obj);
    // Keep the chunk's road mesh list for temporary hiding during the wet reflection pass.
    obj.traverse((o) => { if (o.userData && o.userData.road) this.roadMeshes.push(o); });
    this.lastBuildMs = performance.now() - t0;
    const rr = obj.userData.roadRef;
  }

  _removeChunk(i) {
    const obj = this.chunkObjects.get(i);
    if (!obj) return;
    obj.traverse((o) => {
      if (o.userData.road) { const k = this.roadMeshes.indexOf(o); if (k >= 0) this.roadMeshes.splice(k, 1); }
      if (o.userData.ownedMaterial && o.material) o.material.dispose();
    });
    this.scene.remove(obj);
    disposeObject(obj);
    this.chunkObjects.delete(i);
    this.removedChunks = (this.removedChunks || 0) + 1;
  }

  _buildPending(budgetMs, maxCount) {
    const t0 = performance.now(); let built = 0;
    // Prioritise chunks in front of the player (pending is filled in order).
    while (this.pending.length && built < maxCount && (built === 0 || performance.now() - t0 < budgetMs)) {
      const i = this.pending.shift();
      if (!this.chunkObjects.has(i)) { this._buildChunk(i); built++; }
    }
  }

  // ---- Road sampling -------------------------------------------------------
  sample(s, out = this.roadPoint) {
    const ci = Math.floor(s / CHUNK_LEN);
    const c = this.road.chunks.get(ci);
    if (!c) return null;
    return sampleRoadInterp(c, s, out);
  }

  biomeAt(s) {
    const c = this.road.chunks.get(Math.floor(s / CHUNK_LEN));
    return c ? c.biomeKey : 'meadow';
  }

  roadSurfaceAt(s) {
    const c = this.road.chunks.get(Math.floor(s / CHUNK_LEN));
    return c ? c.biome.road : 'asphalt';
  }

  minS() {
    const keys = this.chunkObjects.keys();
    let m = Infinity; for (const k of keys) if (k < m) m = k;
    return Number.isFinite(m) ? m * CHUNK_LEN + 2 : -Infinity;
  }

  maxBuiltS() {
    return this.road.nextIndex * CHUNK_LEN - 1;
  }

  // ---- Weather -------------------------------------------------------------
  setWeather(name) {
    if (name === 'auto') { this.weather.mode = 'auto'; return; }
    this.weather.mode = name;
    this._queueWeather(name);
  }

  _queueWeather(name) {
    this.weather.targetName = WEATHER_PRESETS[name] ? name : 'clear';
  }

  _autoWeather() {
    const b = this.biomeAt(this.carS || 0);
    const options = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm', 'clear', 'cloudy', 'clear'];
    if (b === 'mountain') options.push('snow', 'snow');
    if (b === 'desert') options.push('clear', 'clear');
    let next = options[Math.floor(Math.random() * options.length)];
    if (next === this.weather.targetName) next = options[(options.indexOf(next) + 1) % options.length];
    this._queueWeather(next);
  }

  updateWeather(dt, env) {
    const w = this.weather;
    if (w.mode === 'auto') {
      w.autoTimer -= dt;
      if (w.autoTimer <= 0) { w.autoTimer = 46 + Math.random() * 40; this._autoWeather(); }
    }
    const target = WEATHER_PRESETS[w.targetName];
    // Smooth blending between weather states.
    const rate = dt * 0.085;
    for (const k of WEATHER_STATES) {
      const want = w.targetName === k ? 1 : 0;
      w.weights[k] += (want - w.weights[k]) * Math.min(1, rate * (k === w.targetName ? 2.2 : 1.4));
    }
    let cloud = 0, fog = 0, rain = 0, snow = 0, storm = 0, wind = 0;
    for (const k of WEATHER_STATES) { const p = WEATHER_PRESETS[k], x = w.weights[k]; cloud += p.cloud * x; fog += p.fog * x; rain += p.rain * x; snow += p.snow * x; storm += p.storm * x; wind += p.wind * x; }
    w.cloud = cloud; w.fog = fog; w.rain = rain; w.snow = snow; w.storm = storm; w.wind = wind;
    // Wetness and snow accumulate/clear gradually.
    if (rain > 0.08) w.wetness = Math.min(1, w.wetness + dt * 0.045 * rain);
    else if (snow > 0.08) w.wetness = Math.min(1, w.wetness + dt * 0.02 * snow);
    else w.wetness = Math.max(0, w.wetness - dt * (cloud > 0.4 ? 0.012 : 0.028));
    if (snow > 0.08) w.snowCover = Math.min(1, w.snowCover + dt * 0.035 * snow);
    else w.snowCover = Math.max(0, w.snowCover - dt * 0.03);
    // Lightning in storms.
    if (storm > 0.5) {
      w.nextFlash -= dt;
      if (w.nextFlash <= 0) {
        w.nextFlash = 3.5 + Math.random() * 7;
        w.flash = 0.85 + Math.random() * 0.4;
        w.thunderPending = 0.5 + Math.random() * 1.3;
        if (this.onLightning) this.onLightning();
      }
    }
    if (w.flash > 0.001) w.flash *= Math.exp(-dt * 7.5); else w.flash = 0;
    if (w.thunderPending > 0) {
      w.thunderPending -= dt;
      if (w.thunderPending <= 0) { w.thunderPending = 0; this.onThunder && this.onThunder(); }
    }
    env.grip = this.surfaceGrip(env.surface);
    return w;
  }

  surfaceGrip(surface) {
    const w = this.weather;
    let g = 1;
    if (surface === 'dirt') g *= 0.87;
    if (surface === 'snow') g *= 0.84;
    g *= 1 - w.wetness * 0.24;
    g *= 1 - w.snowCover * 0.42;
    if (surface === 'snow') g *= 1 - w.snowCover * 0.12;
    return clamp(g, 0.3, 1.03);
  }

  // ---- Main update ---------------------------------------------------------
  update(dt, { camera, renderer, car, physics, quality, hour }) {
    this.elapsed += dt;
    this.carRef = car;
    this.carS = physics ? physics.s : (this.carS || 0);
    if (hour != null) this.time = hour;
    const q = quality || this.quality;
    this.quality = q;

    this.ensureAround(this.carS, false);
    this._buildPending(performance.now() % 2 < 1 ? 1.6 : 2.6, 1);
    // Build any initial backlog synchronously if we are falling behind the player.
    const needAhead = Math.floor(this.carS / CHUNK_LEN) + 2;
    let guard = 0;
    while (this.chunkObjects.size <= 2 && guard++ < 4) this._buildPending(999, Infinity);

    const w = this.updateWeather(dt, { surface: physics ? this.roadSurfaceAt(physics.s) : 'asphalt' });

    // ---- Sun & moon ----
    const a = (this.time - 6) / 24 * Math.PI * 2;
    const sunDir = this._sunDir || (this._sunDir = new THREE.Vector3());
    sunDir.set(Math.cos(a) * 0.92, Math.sin(a), Math.cos(a) * 0.24 + 0.12).normalize();
    const ma = a + Math.PI + 0.32 * Math.sin(this.elapsed * 0.01 + 1.0);
    const moonDir = this._moonDir || (this._moonDir = new THREE.Vector3());
    moonDir.set(Math.cos(ma) * 0.9, Math.sin(ma), 0.36 + Math.cos(ma) * 0.2).normalize();
    const dayF = smoothstep(-0.1, 0.14, sunDir.y);
    const sunUp = smoothstep(-0.16, 0.05, sunDir.y);
    const sunset = clamp(Math.exp(-Math.pow((sunDir.y - 0.04) / 0.16, 2)) * (1 - w.cloud * 0.55), 0, 1);
    const moonVis = smoothstep(-0.03, 0.16, moonDir.y) * (1 - dayF);
    const flash = w.flash;
    this.dayF = dayF;

    // Moon phase: synodic cycle with a fixed starting phase so a crescent welcomes the first night.
    const phase = (((this.elapsed / 240) + 0.22) % 1 + 1) % 1;
    const su = this.skyUniforms;
    su.uSunDir.value.copy(sunDir); su.uMoonDir.value.copy(moonDir); su.uTime.value = this.elapsed;
    su.uDay.value = dayF; su.uSunset.value = sunset; su.uCloud.value = clamp(w.cloud, 0, 1); su.uStorm.value = w.storm; su.uFlash.value = flash;
    su.uMoonPhase.value = phase; su.uStar.value = clamp(1 - dayF * 1.5, 0, 1);
    const mr = this._tempV1 || (this._tempV1 = new THREE.Vector3());
    mr.set(0, 1, 0).cross(moonDir).normalize(); su.uMoonRight.value.copy(mr);
    su.uMoonUp.value.copy(mr).cross(moonDir).normalize();
    this.sky.position.copy(camera.position);

    // Colors: sky horizon, fog, light.
    const fogCol = this._fogColor || (this._fogColor = new THREE.Color());
    const dayFog = new THREE.Color(0x8fbbe8), nightFog = new THREE.Color(0x0a1324), greyFog = new THREE.Color(w.cloud > 0.5 ? 0x8793a3 : 0x9aa8b8);
    fogCol.copy(nightFog).lerp(dayFog, dayF);
    fogCol.lerp(greyFog, clamp(w.cloud * 0.72, 0, 0.85) * (0.35 + 0.65 * dayF));
    if (sunset > 0.02) fogCol.lerp(new THREE.Color(0xc87952), sunset * 0.35 * (1 - w.cloud * 0.5));
    if (flash > 0.01) fogCol.lerp(new THREE.Color(0xbfd0ff), Math.min(0.7, flash * 0.6));
    const fogDensity = w.fog;
    this.fog.color.copy(fogCol); this.fog.density = fogDensity;
    this.scene.fog = q.fog ? this.fog : null;

    // Directional light acts as the sun in the day and the moon at night, so shadows always have a clean source.
    const useMoon = sunDir.y < -0.02;
    const lightDir = useMoon ? moonDir : sunDir;
    const sunFactor = clamp(sunUp * (1 - w.cloud * 0.72), 0, 1);
    const moonFactor = moonVis * (1 - w.cloud * 0.65) * 0.22;
    const lightI = (sunFactor * 2.9 + moonFactor) * (1 - w.storm * 0.45);
    this.sunLight.intensity = lightI + flash * 2.2;
    if (useMoon) this.sunLight.color.setRGB(0.56, 0.68, 1.0); else this.sunLight.color.setRGB(1.0, 0.95 - sunset * 0.16, 0.86 - sunset * 0.3);
    if (flash > 0.02) this.sunLight.color.lerp(new THREE.Color(0.82, 0.88, 1.0), Math.min(0.7, flash * 0.5));
    const px = car ? car.position.x : 0, py = car ? car.position.y : 0, pz = car ? car.position.z : 0;
    this.sunLight.position.set(px + lightDir.x * 70, py + lightDir.y * 70 + 6, pz + lightDir.z * 70);
    this.sunLight.target.position.set(px, py, pz);
    this.sunLight.target.updateMatrixWorld();
    const wantShadow = q.shadow > 0 && q.softShadows !== false || (q.shadow > 0 && q.softShadows === false);
    if (q.shadow > 0) {
      if (!this.sunLight.castShadow) { this.sunLight.castShadow = true; this.renderer.shadowMap.needsUpdate = true; }
      const ms = Math.min(2048, q.shadowSize || 512);
      if (this.sunLight.shadow.mapSize.x !== ms) {
        this.sunLight.shadow.mapSize.set(ms, ms);
        if (this.sunLight.shadow.map) { this.sunLight.shadow.map.dispose(); this.sunLight.shadow.map = null; }
      }
      if (lightI < 0.06) { this.sunLight.intensity = 0.55 + flash * 2.2; }
    } else if (this.sunLight.castShadow) { this.sunLight.castShadow = false; }

    this.hemi.intensity = (0.22 + dayF * 1.02) * (1 - w.storm * 0.3) + flash * 1.6 * (1 - dayF * 0.6);
    this.hemi.color.setRGB(lerp(0.28, 0.7, dayF), lerp(0.36, 0.82, dayF), lerp(0.62, 1.0, dayF));
    this.hemi.groundColor.setRGB(lerp(0.08, 0.3, dayF), lerp(0.09, 0.27, dayF), lerp(0.12, 0.2, dayF));

    // Renderer mapping / exposure.
    this.renderer.toneMappingExposure = q.acestm ? (0.92 + dayF * 0.16 + flash * 0.25) : 1.0;

    // Sun ray sprite.
    const sunSprite = this.sunSprite;
    sunSprite.visible = !!q.sunRays && sunDir.y > -0.04 && w.cloud < 0.85;
    if (sunSprite.visible) {
      this._rayDir = this._rayDir || new THREE.Vector3();
      this._rayDir.copy(sunDir).multiplyScalar(460).add(camera.position);
      sunSprite.position.copy(this._rayDir);
      const sz = 130 + sunset * 120;
      sunSprite.scale.set(sz, sz, 1);
      sunSprite.material.opacity = (0.28 + sunset * 0.55) * (1 - dayF * 0.35) * (1 - w.cloud * 0.7) * clamp((sunDir.y + 0.08) * 6, 0, 1);
      sunSprite.material.color.setRGB(1.0, 0.72 + sunset * 0.1, 0.45 + sunset * 0.1);
    }

    // Road shader uniforms.
    const ru = this.roadMaterial.uniforms;
    ru.uSunDir.value.copy(sunDir.y > 0.02 ? sunDir : moonDir);
    ru.uSunColor.value.setRGB(
      (lightI * 0.72 + 0.05) * (sunset > 0.05 ? 1.0 : 1.0),
      (lightI * 0.68 + 0.055) * (useMoon ? 0.85 : 1.0 - sunset * 0.12),
      (lightI * 0.6 + 0.07) * (useMoon ? 1.05 : 1.0 - sunset * 0.25));
    ru.uAmbient.value.setRGB(this.hemi.color.r * this.hemi.intensity * 0.68, this.hemi.color.g * this.hemi.intensity * 0.68, this.hemi.color.b * this.hemi.intensity * 0.68);
    ru.uFogColor.value.copy(fogCol); ru.uFogDensity.value = q.fog ? fogDensity : 0.0005;
    ru.uWet.value = w.wetness; ru.uSnow.value = Math.max(w.snowCover, physics && this.roadSurfaceAt(physics.s) === 'snow' ? 0.55 : 0);
    ru.uTime.value = this.elapsed;
    ru.uResolution.value.set(renderer.domElement.width, renderer.domElement.height);
    ru.uReflectOn.value = q.wetReflect && w.wetness > 0.04 && this.reflectionRT ? 1 : 0;
    if (physics) {
      const yawW = physics.roadHeading + physics.yaw;
      ru.uCarPos.value.set(px, py + 0.5, pz);
      ru.uCarDir.value.set(Math.sin(yawW), -0.05, Math.cos(yawW)).normalize();
      ru.uHeadlights.value = (this.headlights || 0) * (1 - dayF * 0.75);
    }
    // Mist opacity and tint.
    this.mistMaterial.opacity = q.mist ? (0.22 + w.cloud * 0.3 + w.fog * 35) * (0.5 + dayF * 0.5) : 0;
    this.mistMaterial.color.copy(fogCol).lerp(new THREE.Color(0xffffff), 0.35);

    this.snowUniform.value = w.snowCover;
    // Particles.
    this._updateParticles(dt, camera, q, w);
    // Traffic.
    if (q && physics) this._updateTraffic(dt, camera, physics, q);
    // Mirror sprite removed when world is culled by camera far.
    return w;
  }

  _updateParticles(dt, camera, q, w) {
    const amt = q.particles || 0.5;
    const rainVis = clamp(w.rain * amt, 0, 1);
    const snowVis = clamp(w.snow * amt, 0, 1);
    this.rain.visible = rainVis > 0.03;
    this.snowPts.visible = snowVis > 0.03;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    if (this.rain.visible) {
      const n = Math.floor(this.rainMax * rainVis);
      const attr = this.rain.geometry.attributes.position; const arr = attr.array;
      const wind = w.wind * 4.5;
      for (let i = 0; i < n; i++) {
        const p = this.rainData[i];
        p.y -= dt * (24 + p.s * 7);
        p.x += wind * dt;
        if (p.y < -4) { p.y += 22; p.x = ((p.x + 30) % 44) - 22; }
        // Keep particles centred around the camera.
        let x = p.x + Math.round((cx - p.x) / 44) * 44;
        let z = p.z + Math.round((cz - p.z) / 44) * 44;
        const yy = cy + p.y - 6;
        const k = i * 6;
        arr[k] = x; arr[k + 1] = yy; arr[k + 2] = z;
        arr[k + 3] = x + wind * 0.035; arr[k + 4] = yy - 0.75 - p.s * 0.3; arr[k + 5] = z;
      }
      attr.needsUpdate = true; this.rain.geometry.setDrawRange(0, n * 2);
      this.rain.material.opacity = 0.28 + rainVis * 0.2;
    }
    if (this.snowPts.visible) {
      const n = Math.floor(this.snowMax * snowVis);
      const attr = this.snowPts.geometry.attributes.position; const arr = attr.array;
      const wind = w.wind * 1.8;
      for (let i = 0; i < n; i++) {
        const p = this.snowData[i];
        p.y -= dt * (1.1 + p.s * 1.2);
        p.x += Math.sin(this.elapsed * 0.7 + p.ph) * dt * 0.9 + wind * dt;
        if (p.y < -3) { p.y += 18; }
        const x = p.x + Math.round((cx - p.x) / 44) * 44;
        const z = p.z + Math.round((cz - p.z) / 44) * 44;
        arr[i * 3] = x; arr[i * 3 + 1] = cy + p.y - 6; arr[i * 3 + 2] = z;
      }
      attr.needsUpdate = true; this.snowPts.geometry.setDrawRange(0, n);
      this.snowPts.material.size = 0.2 + q.particles * 0.08;
    }
  }

  // ---- Traffic -------------------------------------------------------------
  _makeTrafficCar(colorHex) {
    const g = new THREE.Group();
    const key = colorHex;
    if (!this._trafficMats) this._trafficMats = new Map();
    let mat = this._trafficMats.get(key);
    if (!mat) { mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.35 }); this._trafficMats.set(key, mat); }
    if (!this._trafficBodyGeo) {
      const parts = [];
      const add = (geo, x, y, z) => { geo.translate(x, y, z); parts.push(geo); };
      add(new THREE.BoxGeometry(1.82, 0.58, 4.1), 0, 0.6, 0);
      add(new THREE.BoxGeometry(1.66, 0.5, 2.0), 0, 1.08, -0.25);
      add(new THREE.BoxGeometry(1.7, 0.2, 0.5), 0, 0.52, 2.1);
      add(new THREE.BoxGeometry(1.7, 0.2, 0.5), 0, 0.52, -2.1);
      for (const [x, z] of [[-0.86, 1.32], [0.86, 1.32], [-0.86, -1.32], [0.86, -1.32]]) {
        const w = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10); w.rotateZ(Math.PI / 2); add(w, x, 0.34, z);
      }
      this._trafficBodyGeo = mergeGeometries(parts); parts.forEach((p) => p.dispose());
      // glass
      const glass = [];
      const fw = new THREE.BoxGeometry(1.5, 0.4, 0.06); fw.rotateX(-0.45); fw.translate(0, 1.1, 0.78); glass.push(paintGeometry(fw, 0x162536));
      const sw = new THREE.BoxGeometry(1.5, 0.36, 0.06); sw.rotateX(0.5); sw.translate(0, 1.1, -1.27); glass.push(paintGeometry(sw, 0x162536));
      const lw = new THREE.BoxGeometry(0.06, 0.34, 1.6); lw.translate(0.842, 1.1, -0.25); glass.push(paintGeometry(lw, 0x162536));
      const rw = new THREE.BoxGeometry(0.06, 0.34, 1.6); rw.translate(-0.842, 1.1, -0.25); glass.push(paintGeometry(rw, 0x162536));
      this._trafficGlassGeo = mergeGeometries(glass); glass.forEach((p) => p.dispose());
      // lights: white front, red rear merged with vertex colors
      const lights = [];
      for (const x of [-0.62, 0.62]) {
        const hl = new THREE.BoxGeometry(0.34, 0.14, 0.06); hl.translate(x, 0.7, 2.06); lights.push(paintGeometry(hl, 0xfff2cf));
        const tl = new THREE.BoxGeometry(0.36, 0.13, 0.06); tl.translate(x, 0.72, -2.06); lights.push(paintGeometry(tl, 0xff2a20));
      }
      this._trafficLightGeo = mergeGeometries(lights); lights.forEach((p) => p.dispose());
      this._trafficGlassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.5 });
      this._trafficLightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      this._trafficLightMat.color.setRGB(1.5, 1.4, 1.2);
    }
    g.add(new THREE.Mesh(this._trafficBodyGeo, mat));
    g.add(new THREE.Mesh(this._trafficGlassGeo, this._trafficGlassMat));
    g.add(new THREE.Mesh(this._trafficLightGeo, this._trafficLightMat));
    // contact shadow blob
    const blobMat = this._trafficBlobMat || (this._trafficBlobMat = new THREE.MeshBasicMaterial({ map: this.tex.blob, transparent: true, opacity: 0.55, depthWrite: false }));
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.0), blobMat); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.035; blob.userData.blob = true; g.add(blob);
    return g;
  }

  setTraffic(level) {
    this.trafficDensity = level;
    this.trafficGroup.visible = level !== 'off';
    if (level === 'off') {
      for (const t of this.traffic) { this.trafficGroup.remove(t.group); t.group.traverse((o) => { if (o.geometry && o.geometry.isPlaneGeometry) o.geometry.dispose(); }); }
      this.traffic.length = 0;
    }
  }

  _spawnTraffic(physics) {
    const max = this.trafficDensity === 'normal' ? 9 : this.trafficDensity === 'light' ? 5 : 0;
    if (this.traffic.length >= max) return;
    const colors = [0xd9dde2, 0x2c5fa8, 0xb5352c, 0x242a33, 0xe0b33a, 0x3f7a58, 0x8a8f99, 0x6a3fa0];
    const oncoming = Math.random() < 0.46;
    const lane = oncoming ? -2.35 : 2.35;
    const s = physics.s + 90 + Math.random() * 170;
    if (s > this.maxBuiltS() - 20) return;
    const color = colors[Math.floor(Math.random() * colors.length)];
    const group = this._makeTrafficCar(color);
    group.visible = true;
    this.trafficGroup.add(group);
    const t = { s, d: lane, dir: oncoming ? -1 : 1, speed: oncoming ? 20 + Math.random() * 9 : 21 + Math.random() * 12, group, hit: 0, color };
    this.traffic.push(t);
    this.trafficGroup.visible = true;
    group.traverse((o) => { if (o.userData.blob) o.visible = true; });
    this._placeTraffic(t);
  }

  _placeTraffic(t) {
    const p = this.sample(t.s, this._tp || (this._tp = {}));
    if (!p) return false;
    t.group.position.set(p.x + p.rx * t.d, p.y, p.z + p.rz * t.d);
    t.group.rotation.y = p.h + (t.dir < 0 ? Math.PI : 0) + Math.PI;
    // The traffic mesh faces +Z, road forward is +tangent; 180° correction because the car body was modelled with headlights at +Z (already +Z).
    t.group.rotation.y = p.h + (t.dir < 0 ? Math.PI : 0);
    return true;
  }

  _updateTraffic(dt, camera, physics, q) {
    if (this.trafficDensity === 'off') { this.trafficGroup.visible = false; return; }
    this.trafficGroup.visible = true;
    this.trafficTimer -= dt;
    const wantSpawn = this.trafficDensity === 'normal' ? 4.2 : 9;
    if (this.trafficTimer <= 0 && this.maxBuiltS() > physics.s + 100) { this.trafficTimer = wantSpawn; this._spawnTraffic(physics); }
    this.trafficCooldown = Math.max(0, this.trafficCooldown - dt);
    const showBlob = q.contactShadows !== false;
    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      t.s += t.dir * t.speed * dt;
      t.hit = Math.max(0, t.hit - dt);
      const rel = t.s - physics.s;
      if (rel > 330 || rel < -55) {
        this.trafficGroup.remove(t.group);
        t.group.traverse((o) => { if (o.userData.blob && o.geometry) o.geometry.dispose(); });
        this.traffic.splice(i, 1); continue;
      }
      if (!this._placeTraffic(t)) continue;
      // Soft collision with the player.
      if (this.trafficCooldown <= 0 && Math.abs(rel) < 4.4 && Math.abs(t.d - physics.d) < 1.85) {
        const side = physics.d >= t.d ? 1 : -1;
        const overlap = 1.9 - Math.abs(t.d - physics.d);
        physics.d += side * overlap;
        physics.vy += side * 3.0;
        physics.vx *= 0.86;
        physics.yaw += side * 0.035;
        t.s += t.dir * 1.2;
        t.hit = 0.5;
        this.trafficCooldown = 0.9;
        this.lastTrafficCollision = { impact: Math.hypot(physics.vx, physics.vy), t: this.elapsed };
      }
    }
  }

  // ---- Wet reflection pass --------------------------------------------------
  ensureReflectionTarget() {
    if (!this.reflectionRT) {
      this.reflectionRT = new THREE.WebGLRenderTarget(384, 192, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
      this.reflectionCamera = new THREE.PerspectiveCamera(55, 2, 0.1, 600);
      this.reflectionCamera.layers.set(0);
      this.roadMaterial.uniforms.uReflectTex.value = this.reflectionRT.texture;
    }
  }

  renderReflection(camera, car) {
    const q = this.quality;
    if (!q.wetReflect || this.weather.wetness < 0.05) return;
    this.ensureReflectionTarget();
    const rc = this.reflectionCamera;
    const planeY = car ? car.position.y : camera.position.y;
    rc.fov = camera.fov; rc.aspect = camera.aspect; rc.near = 0.1; rc.far = camera.far || 400;
    rc.updateProjectionMatrix();
    // Mirror the camera across the road plane and look at the mirrored target.
    const camPos = camera.position;
    rc.position.set(camPos.x, 2 * planeY - camPos.y + 0.05, camPos.z);
    const forward = this._reflDir || (this._reflDir = new THREE.Vector3());
    camera.getWorldDirection(forward);
    const lookAt = this._reflTarget || (this._reflTarget = new THREE.Vector3());
    const tx = camPos.x + forward.x * 20, ty = camPos.y + forward.y * 20, tz = camPos.z + forward.z * 20;
    lookAt.set(tx, 2 * planeY - ty + 0.05, tz);
    rc.up.set(0, 1, 0);
    rc.lookAt(lookAt);
    // Reflect camera orientation like a mirror (flip up) so screen-space sampling lines up.
    rc.scale.y = -1;
    rc.updateMatrixWorld();
    const prevTarget = this.renderer.getRenderTarget();
    const prevShadow = this.renderer.shadowMap.autoUpdate;
    const vis = [];
    for (const m of this.roadMeshes) { if (m.visible) { vis.push(m); m.visible = false; } }
    this.sky.material.uniforms.uReflect = null;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setRenderTarget(this.reflectionRT);
    this.renderer.clear();
    const prevXR = this.renderer.xr.enabled;
    this.renderer.render(this.scene, rc);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.shadowMap.autoUpdate = prevShadow;
    for (const m of vis) m.visible = true;
    rc.scale.y = 1;
  }

  // ---- Minimap / info -------------------------------------------------------
  getMinimapSamples(sFrom, sTo, step = 4) {
    let n = 0;
    for (let s = sFrom; s <= sTo && n < 128; s += step) {
      const p = this.sample(s, this._mp || (this._mp = {}));
      if (!p) continue;
      this.mapArray[n * 2] = p.x + p.rx * 0; this.mapArray[n * 2 + 1] = p.z;
      n++;
    }
    this.mapCount = n;
    return { arr: this.mapArray, count: n, from: sFrom, to: sFrom + (n - 1) * step };
  }

  worldToMap(s, d) {
    const p = this.sample(s, this._mp2 || (this._mp2 = {}));
    if (!p) return null;
    return { x: p.x + p.rx * d, z: p.z + p.rz * d, h: p.h };
  }

  stats() {
    let tris = 0; let drawables = 0;
    for (const o of this.chunkObjects.values()) { tris += o.userData.tris || 0; drawables += o.children.length; }
    return {
      chunks: this.chunkObjects.size, pending: this.pending.length, tris, drawables,
      generatedChunks: this.road.state.chunkCount, removedChunks: this.removedChunks || 0,
      biome: this.biomeAt(this.carS || 0), weather: this.weather.targetName,
      wetness: +this.weather.wetness.toFixed(2), snowCover: +this.weather.snowCover.toFixed(2),
      traffic: this.traffic.length, seeded: this.road.seed,
    };
  }

  dispose() {
    for (const i of Array.from(this.chunkObjects.keys())) this._removeChunk(i);
    for (const t of this.traffic) this.trafficGroup.remove(t.group);
    this.traffic.length = 0;
    if (this.reflectionRT) this.reflectionRT.dispose();
  }
}

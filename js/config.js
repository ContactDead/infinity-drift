// Infinity Drift — shared data, vehicles, parts, presets and translations.

export const CHUNK_LEN = 96;
export const ROAD_HALF = 4.7;
export const SHOULDER = 1.25;
export const WALL_HALF = ROAD_HALF - 0.86;

export const BIOMES = {
  forest: {
    key: 'forest', fa: 'جنگل', en: 'Forest', ground: 'grass', tint: 0x8fae62, road: 'asphalt',
    roughness: 0.95, tree: 1.0, pine: 0.55, rocks: 0.25, hills: 5, sky: 0x6da8e8,
  },
  mountain: {
    key: 'mountain', fa: 'کوه‌های برفی', en: 'Snowy Mountains', ground: 'snow', tint: 0xd9e6f4, road: 'snow',
    roughness: 0.88, tree: 0.5, pine: 1.0, rocks: 0.8, hills: 16, sky: 0x8fb4de,
  },
  desert: {
    key: 'desert', fa: 'کویر', en: 'Desert', ground: 'sand', tint: 0xd9b27c, road: 'dirt',
    roughness: 0.96, tree: 0.05, pine: 0.0, rocks: 0.7, hills: 9, sky: 0x7db5e8,
  },
  lake: {
    key: 'lake', fa: 'دریاچه', en: 'Lakes', ground: 'grass', tint: 0x86b07a, road: 'asphalt',
    roughness: 0.94, tree: 0.6, pine: 0.3, rocks: 0.3, hills: 4, sky: 0x67a7ea,
  },
  meadow: {
    key: 'meadow', fa: 'دشت', en: 'Meadows', ground: 'grass', tint: 0xa3bd63, road: 'asphalt',
    roughness: 0.95, tree: 0.22, pine: 0.1, rocks: 0.2, hills: 3, sky: 0x74b0ec,
  },
};
export const BIOME_CYCLE = ['forest', 'meadow', 'mountain', 'desert', 'lake', 'forest', 'meadow', 'mountain', 'lake', 'desert'];

export const WEATHER_STATES = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'];

export const VEHICLE_LIST = ['supercar', 'truck', 'rally', 'muscle', 'suv'];

export const VEHICLES = {
  supercar: {
    id: 'supercar', fa: 'سوپراسپرت', en: 'Supercar', badge: 'S1',
    faDesc: 'چابک، سریع و ساخته‌شده برای دریفت‌های دقیق.', enDesc: 'Agile, fast and built for precise drifts.',
    mass: 1380, wheelBase: 2.66, track: 1.66, cg: 0.40, length: 4.5, width: 1.94, height: 1.16,
    wheelRadius: 0.34, frontAxle: 1.36, rearAxle: -1.30, torque: 620, maxRpm: 8700, idleRpm: 950,
    gears: [3.1, 2.05, 1.48, 1.13, 0.9, 0.72], finalDrive: 3.7, drive: 'rwd', grip: 1.17,
    dragCd: 0.31, area: 1.9, brakeTorque: 3300, steerLock: 0.56, turboBase: 0.75, nitro: 1.0,
    frontWeight: 0.43, redline: 8200, gearEff: 0.92, bodyStyle: 'wedge', eyeHeight: 1.02, eyeZ: 0.12,
    sound: { base: 62, wave: 'sawtooth', rasp: 0.55, octave: 1.9, turbo: 0.7, loud: 0.68 },
    defaultPaint: '#1268e8', paintName: 'Blue Drift',
    palette: ['#1268e8', '#0b9fe8', '#10c7d8', '#e8eef6', '#111827', '#e2342b', '#f5a300', '#7a2be2', '#1aa05a', '#c8ccd4'],
  },
  truck: {
    id: 'truck', fa: 'پیکاپ', en: 'Truck', badge: 'T4',
    faDesc: 'پرقدرت و سنگین؛ لاستیک‌ها را دود کن.', enDesc: 'Heavy and torquey; light up the rear tyres.',
    mass: 2260, wheelBase: 3.32, track: 1.74, cg: 0.62, length: 5.35, width: 2.06, height: 1.86,
    wheelRadius: 0.43, frontAxle: 1.62, rearAxle: -1.62, torque: 760, maxRpm: 4900, idleRpm: 650,
    gears: [4.2, 2.6, 1.65, 1.2, 1.0, 0.82, 0.68], finalDrive: 3.95, drive: 'rwd', grip: 0.94,
    dragCd: 0.43, area: 3.0, brakeTorque: 3400, steerLock: 0.5, turboBase: 0.45, nitro: 0.85,
    frontWeight: 0.56, redline: 4500, gearEff: 0.87, bodyStyle: 'pickup', eyeHeight: 1.52, eyeZ: 0.35,
    sound: { base: 38, wave: 'square', rasp: 0.35, octave: 1.5, turbo: 0.45, loud: 0.6 },
    defaultPaint: '#c93a22', paintName: 'Canyon Red',
    palette: ['#c93a22', '#1e5bd8', '#e8e9ec', '#242a33', '#d8a020', '#497a55', '#7b3fb4', '#b9bdc6'],
  },
  rally: {
    id: 'rally', fa: 'رالی', en: 'Rally', badge: 'R2',
    faDesc: 'چهارچرخ‌محرک و چسبنده روی هر سطحی.', enDesc: 'All-wheel drive and glued to any surface.',
    mass: 1280, wheelBase: 2.58, track: 1.62, cg: 0.46, length: 4.15, width: 1.84, height: 1.42,
    wheelRadius: 0.335, frontAxle: 1.25, rearAxle: -1.27, torque: 490, maxRpm: 7800, idleRpm: 900,
    gears: [3.2, 2.1, 1.55, 1.2, 0.95, 0.78], finalDrive: 4.15, drive: 'awd', grip: 1.13,
    dragCd: 0.36, area: 2.15, brakeTorque: 2900, steerLock: 0.6, turboBase: 0.7, nitro: 0.95,
    frontWeight: 0.53, redline: 7300, gearEff: 0.9, bodyStyle: 'hatch', eyeHeight: 1.2, eyeZ: 0.1,
    sound: { base: 72, wave: 'sawtooth', rasp: 0.7, octave: 2.0, turbo: 0.8, loud: 0.62 },
    defaultPaint: '#0f7de0', paintName: 'Rally Blue',
    palette: ['#0f7de0', '#16b8d8', '#eef2f6', '#f0a000', '#d62828', '#1f2937', '#57b84a', '#7343c8'],
  },
  muscle: {
    id: 'muscle', fa: 'ماسل', en: 'Muscle', badge: 'M8',
    faDesc: 'موتور حجیم، صدای غرش و دریفت‌های بی‌پایان.', enDesc: 'Big V8 rumble and endless smoky drifts.',
    mass: 1680, wheelBase: 2.86, track: 1.66, cg: 0.5, length: 4.82, width: 1.94, height: 1.32,
    wheelRadius: 0.365, frontAxle: 1.42, rearAxle: -1.39, torque: 700, maxRpm: 6500, idleRpm: 780,
    gears: [2.9, 1.9, 1.38, 1.0, 0.78, 0.62], finalDrive: 3.55, drive: 'rwd', grip: 1.0,
    dragCd: 0.36, area: 2.05, brakeTorque: 3100, steerLock: 0.54, turboBase: 0.0, nitro: 1.0,
    frontWeight: 0.54, redline: 6200, gearEff: 0.9, bodyStyle: 'muscle', eyeHeight: 1.12, eyeZ: 0.25,
    sound: { base: 34, wave: 'sawtooth', rasp: 0.85, octave: 0.5, turbo: 0.0, loud: 0.74 },
    defaultPaint: '#f2b400', paintName: 'Sunburst',
    palette: ['#f2b400', '#e33a28', '#1867d8', '#181b21', '#f2f2f2', '#1f8a56', '#e05a1a', '#6b34b8'],
  },
  suv: {
    id: 'suv', fa: 'شاسی‌بلند', en: 'SUV', badge: 'X6',
    faDesc: 'بلندقامت و مطمئن با دید باز و تعادل بالا.', enDesc: 'Tall, confident and composed everywhere.',
    mass: 2150, wheelBase: 2.92, track: 1.7, cg: 0.64, length: 4.78, width: 2.0, height: 1.82,
    wheelRadius: 0.4, frontAxle: 1.43, rearAxle: -1.47, torque: 570, maxRpm: 6100, idleRpm: 750,
    gears: [3.6, 2.2, 1.5, 1.15, 0.9, 0.74], finalDrive: 3.9, drive: 'awd', grip: 1.05,
    dragCd: 0.43, area: 2.8, brakeTorque: 3500, steerLock: 0.53, turboBase: 0.5, nitro: 0.85,
    frontWeight: 0.55, redline: 5700, gearEff: 0.88, bodyStyle: 'suv', eyeHeight: 1.52, eyeZ: 0.28,
    sound: { base: 44, wave: 'square', rasp: 0.4, octave: 1.0, turbo: 0.5, loud: 0.6 },
    defaultPaint: '#1b2430', paintName: 'Midnight',
    palette: ['#1b2430', '#e6e8ec', '#2463c9', '#b33a2a', '#8a8f99', '#275c45', '#d29a1f', '#47397a'],
  },
};

export const CAR_OPTIONS = {
  engine: [
    { v: 'stock', fa: 'استاندارد', en: 'Stock' },
    { v: 'sport', fa: 'اسپرت', en: 'Sport' },
    { v: 'race', fa: 'مسابقه‌ای', en: 'Race' },
  ],
  turbo: [
    { v: 'none', fa: 'بدون توربو', en: 'None' },
    { v: 'small', fa: 'توربو کوچک', en: 'Small Turbo' },
    { v: 'big', fa: 'توربو بزرگ', en: 'Big Turbo' },
  ],
  tyres: [
    { v: 'street', fa: 'جاده‌ای', en: 'Street' },
    { v: 'sport', fa: 'اسپرت', en: 'Sport' },
    { v: 'drift', fa: 'دریفت', en: 'Drift' },
    { v: 'offroad', fa: 'آفرود', en: 'Off-road' },
  ],
  spoiler: [
    { v: 'none', fa: 'بدون بال', en: 'None' },
    { v: 'lip', fa: 'لیپ', en: 'Lip' },
    { v: 'wing', fa: 'بال', en: 'Wing' },
    { v: 'gt', fa: 'بال بزرگ', en: 'GT Wing' },
  ],
  bonnet: [
    { v: 'stock', fa: 'استاندارد', en: 'Stock' },
    { v: 'vented', fa: 'دریچه‌دار', en: 'Vented' },
    { v: 'carbon', fa: 'کربن', en: 'Carbon' },
  ],
  carbon: [
    { v: 'none', fa: 'بدون کربن', en: 'None' },
    { v: 'accents', fa: 'جزئی', en: 'Accents' },
    { v: 'full', fa: 'کامل', en: 'Full' },
  ],
  widebody: [
    { v: 'stock', fa: 'استاندارد', en: 'Stock' },
    { v: 'flares', fa: 'گلگیر پهن', en: 'Flares' },
    { v: 'wide', fa: 'بدنه پهن', en: 'Wide Body' },
  ],
  frontBumper: [
    { v: 'stock', fa: 'استاندارد', en: 'Stock' },
    { v: 'sport', fa: 'اسپرت', en: 'Sport' },
    { v: 'aero', fa: 'ایرو', en: 'Aero' },
  ],
  rearBumper: [
    { v: 'stock', fa: 'استاندارد', en: 'Stock' },
    { v: 'sport', fa: 'اسپرت', en: 'Sport' },
    { v: 'diffuser', fa: 'دیفیوزر', en: 'Diffuser' },
  ],
  roof: [
    { v: 'none', fa: 'بدون تجهیزات', en: 'None' },
    { v: 'rack', fa: 'باربند', en: 'Roof Rack' },
    { v: 'lightbar', fa: 'چراغ سقفی', en: 'Light Bar' },
    { v: 'cargo', fa: 'بار سقفی', en: 'Roof Cargo' },
  ],
  rims: [
    { v: 'sport', fa: 'اسپرت', en: 'Sport' },
    { v: 'mesh', fa: 'مش', en: 'Mesh' },
    { v: 'dish', fa: 'دیس', en: 'Dish' },
    { v: 'track', fa: 'پیست', en: 'Track' },
  ],
  rimSize: [
    { v: '17', fa: '۱۷ اینچ', en: '17"' },
    { v: '18', fa: '۱۸ اینچ', en: '18"' },
    { v: '19', fa: '۱۹ اینچ', en: '19"' },
    { v: '20', fa: '۲۰ اینچ', en: '20"' },
    { v: '21', fa: '۲۱ اینچ', en: '21"' },
  ],
  finish: [
    { v: 'gloss', fa: 'براق', en: 'Gloss' },
    { v: 'metallic', fa: 'متالیک', en: 'Metallic' },
    { v: 'matte', fa: 'مات', en: 'Matte' },
    { v: 'satin', fa: 'ساتن', en: 'Satin' },
    { v: 'pearl', fa: 'صدفی', en: 'Pearl' },
  ],
};

export const PART_ORDER = ['engine', 'turbo', 'tyres', 'spoiler', 'bonnet', 'carbon', 'widebody', 'frontBumper', 'rearBumper', 'roof', 'rims', 'rimSize', 'finish'];

export function defaultParts(vehicleId) {
  const v = VEHICLES[vehicleId];
  return {
    engine: 'stock', turbo: v.turboBase > 0 ? 'small' : 'none', tyres: 'street', spoiler: vehicleId === 'supercar' ? 'lip' : 'none',
    bonnet: 'stock', carbon: 'none', widebody: 'stock', frontBumper: 'stock', rearBumper: 'stock', roof: 'none',
    rims: 'sport', rimSize: vehicleId === 'truck' || vehicleId === 'suv' ? '19' : '18', finish: 'metallic',
    paint: v.defaultPaint,
  };
}
export const DEFAULT_TUNING = { finalDrive: 1.0, brakeBias: 0.62, suspension: 0.5, steering: 0.5 };
export function defaultTuning() { return { ...DEFAULT_TUNING }; }

export function computeMods(vehicleId, parts, tuning) {
  const v = VEHICLES[vehicleId];
  const p = { ...defaultParts(vehicleId), ...(parts || {}) };
  const t = { ...DEFAULT_TUNING, ...(tuning || {}) };
  const engineMul = { stock: 1, sport: 1.09, race: 1.2 }[p.engine] || 1;
  const turboAdd = p.turbo === 'big' ? 0.34 : p.turbo === 'small' ? 0.16 : 0;
  const hasTurbo = v.turboBase > 0 || p.turbo !== 'none';
  const turbo = hasTurbo ? (v.turboBase > 0 ? v.turboBase : 0.15) + turboAdd : 0;
  const tyre = {
    street: { grip: 1.0, rear: 1.0, roll: 1.0 },
    sport: { grip: 1.1, rear: 1.02, roll: 1.02 },
    drift: { grip: 1.03, rear: 0.82, roll: 1.0 },
    offroad: { grip: 1.02, rear: 1.0, roll: 1.08, dirt: 1.18 },
  }[p.tyres] || { grip: 1, rear: 1, roll: 1 };
  const spoiler = { none: { drag: 0, down: 0 }, lip: { drag: 0.015, down: 0.12 }, wing: { drag: 0.05, down: 0.32 }, gt: { drag: 0.09, down: 0.55 } }[p.spoiler];
  const fb = { stock: { drag: 0, down: 0 }, sport: { drag: 0.01, down: 0.08 }, aero: { drag: 0.02, down: 0.22 } }[p.frontBumper];
  const rb = { stock: { drag: 0, down: 0 }, sport: { drag: 0.01, down: 0.05 }, diffuser: { drag: 0.03, down: 0.2 } }[p.rearBumper];
  const wide = { stock: 0, flares: 0.5, wide: 1 }[p.widebody];
  const size = parseInt(p.rimSize || '18', 10);
  const baseSize = vehicleId === 'truck' || vehicleId === 'suv' ? 19 : 18;
  const rimDelta = (size - baseSize) * 0.006;
  const mass = Math.max(900, v.mass - (p.carbon === 'full' ? 65 : p.carbon === 'accents' ? 22 : 0) - (vehicleId === 'race' ? 0 : 0) + (p.roof === 'cargo' ? 35 : p.roof === 'rack' ? 14 : 0) + wide * 18);
  const suspensionStiff = 0.8 + (t.suspension ?? 0.5) * 0.5;
  return {
    mass, engineMul, turbo, hasTurbo, drive: v.drive,
    grip: v.grip * tyre.grip * (1 + wide * 0.035) * (0.97 + (t.suspension ?? 0.5) * 0.06),
    rearGripMul: tyre.rear * (p.tyres === 'drift' ? 0.92 : 1),
    dirtGrip: tyre.dirt || 1,
    rollRes: tyre.roll,
    dragCd: v.dragCd * (1 + spoiler.drag + fb.drag + rb.drag + wide * 0.02 + (p.roof === 'rack' || p.roof === 'cargo' ? 0.06 : p.roof === 'lightbar' ? 0.03 : 0)),
    downforce: 0.3 + spoiler.down + fb.down + rb.down + wide * 0.06,
    wheelRadius: v.wheelRadius + rimDelta,
    massAdd: mass - v.mass,
    finalDrive: t.finalDrive ?? 1.0,
    brakeBias: t.brakeBias ?? 0.62,
    steerMul: 0.8 + (t.steering ?? 0.5) * 0.4,
    suspensionStiff,
  };
}

export const PRESET_ORDER = ['battery', 'low', 'medium', 'high', 'ultra'];
export const GRAPHICS_DEFAULTS = {
  acestm: true, textures: true, normalMaps: true, puddleRough: true, contactShadows: true, softShadows: true,
  clearcoat: true, wetReflect: false, mist: true, sunRays: true, motionBlur: false, bloom: true, fog: true,
};
const G = (o) => ({ ...GRAPHICS_DEFAULTS, ...o });
export const PRESETS = {
  battery: {
    renderScale: 0.58, pixelRatioCap: 1.0, antialias: false, shadow: 0, shadowSize: 256, trees: 0.3, viewAhead: 4, viewBehind: 1,
    bloom: false, wetReflect: false, mist: false, sunRays: false, motionBlur: false, contactShadows: true, normalMaps: false,
    clearcoat: false, softShadows: false, mirrorRate: 20, post: false, particles: 0.3, far: 150, lowPath: true,
  },
  low: {
    renderScale: 0.72, pixelRatioCap: 1.25, antialias: false, shadow: 512, shadowSize: 512, trees: 0.5, viewAhead: 5, viewBehind: 2,
    bloom: false, wetReflect: false, mist: false, sunRays: false, motionBlur: false, contactShadows: true, normalMaps: true,
    clearcoat: false, softShadows: false, mirrorRate: 10, post: false, particles: 0.55, far: 195, lowPath: true,
  },
  medium: {
    renderScale: 0.92, pixelRatioCap: 1.5, antialias: true, shadow: 1024, shadowSize: 1024, trees: 0.8, viewAhead: 6, viewBehind: 2,
    bloom: true, wetReflect: false, mist: false, sunRays: false, motionBlur: false, contactShadows: true, normalMaps: true,
    clearcoat: true, softShadows: true, mirrorRate: 4, post: true, particles: 0.8, far: 235, lowPath: false,
  },
  high: {
    renderScale: 1.0, pixelRatioCap: 1.5, antialias: true, shadow: 2048, shadowSize: 2048, trees: 1.0, viewAhead: 7, viewBehind: 3,
    bloom: true, wetReflect: true, mist: true, sunRays: true, motionBlur: true, contactShadows: true, normalMaps: true,
    clearcoat: true, softShadows: true, mirrorRate: 2, post: true, particles: 1.0, far: 280, lowPath: false,
  },
  ultra: {
    renderScale: 1.08, pixelRatioCap: 2.0, antialias: true, shadow: 2048, shadowSize: 2048, trees: 1.0, viewAhead: 8, viewBehind: 3,
    bloom: true, wetReflect: true, mist: true, sunRays: true, motionBlur: true, contactShadows: true, normalMaps: true,
    clearcoat: true, softShadows: true, mirrorRate: 1, post: true, particles: 1.25, far: 320, lowPath: false,
  },
};
for (const k of PRESET_ORDER) PRESETS[k] = G(PRESETS[k]);
export const PRESET_LABEL = {
  battery: { fa: 'صرفه‌جویی باتری', en: 'Battery Saver' }, low: { fa: 'پایین', en: 'Low' },
  medium: { fa: 'متوسط', en: 'Medium' }, high: { fa: 'بالا', en: 'High' }, ultra: { fa: 'فوق‌العاده', en: 'Ultra' },
};
export const GRAPHICS_LABEL = {
  acestm: { fa: 'تن‌مپینگ فیلمی ACES', en: 'ACES Filmic Tone Mapping' },
  textures: { fa: 'بافت‌های عکس واقعی', en: 'Photo Textures' },
  normalMaps: { fa: 'نرمال‌مپ ترک سنگ‌ها', en: 'Normal-Mapped Cracks' },
  puddleRough: { fa: 'تفکیک زبری چاله‌ها و آسفالت', en: 'Puddle / Dry Roughness Split' },
  contactShadows: { fa: 'سایه تماس و AO', en: 'Contact Shadows & AO' },
  softShadows: { fa: 'سایه‌های نرم جهت‌دار', en: 'Soft Directional Shadows' },
  clearcoat: { fa: 'رنگ خودرو با کلیرکت', en: 'Clear-Coat Paint' },
  wetReflect: { fa: 'انعکاس خودرو روی جاده خیس', en: 'Wet Road Reflection' },
  mist: { fa: 'مه کوهستان', en: 'Mountain Mist' },
  sunRays: { fa: 'پرتوهای خورشید', en: 'Sun Rays' },
  motionBlur: { fa: 'محو حرکتی لبه‌ها', en: 'Edge Motion Blur' },
  bloom: { fa: 'درخشش نیترو و چراغ‌ها', en: 'Bloom & Glow' },
};

export const I18N = {
  en: {
    dir: 'ltr', title: 'INFINITY DRIFT', sub: 'Endless road. Pure drift.',
    play: 'Free Drive', drift: 'Drift Mode', garage: 'Garage', settings: 'Settings', about: 'About', install: 'Install App',
    resume: 'Resume', restart: 'Restart Route', photo: 'Photo Mode', mainMenu: 'Main Menu', pause: 'Paused',
    loading: 'Building the endless road…', loadingHint: 'Use WASD / arrows to drive. Space is the handbrake.',
    chooseCar: 'Choose Vehicle', paint: 'Paint', tuning: 'Tuning', parts: 'Parts', resetCar: 'Reset to Stock', saved: 'Saved',
    apply: 'Apply', back: 'Back', close: 'Close', on: 'On', off: 'Off', language: 'Language', english: 'English', persian: 'فارسی',
    kmh: 'km/h', km: 'km', score: 'SCORE', combo: 'COMBO', best: 'BEST', driftHint: 'Hold a slide to build the combo. The banked score is saved when you straighten out.',
    time: 'Time', speed: 'Speed', gear: 'Gear', camera: 'Camera', lights: 'Lights', indicator: 'Indicators', hazards: 'Hazards', horn: 'Horn', wipers: 'Wipers',
    nitro: 'NITRO', handbrake: 'HANDBRAKE', gas: 'GAS', brake: 'BRAKE', steerL: 'Steer left', steerR: 'Steer right',
    settingsGraphics: 'Graphics', settingsControls: 'Controls', settingsAudio: 'Audio', settingsUnits: 'Units', settingsGeneral: 'General',
    quality: 'Quality Preset', renderScale: 'Render Scale', pixelRatio: 'Pixel Ratio Cap', timeOfDay: 'Time of Day', timeFlow: 'Day/Night Flow',
    weather: 'Weather', weatherAuto: 'Auto (dynamic)', traffic: 'Ambient Traffic', off: 'Off', light: 'Light', normal: 'Normal',
    toggle: 'Toggle', effects: 'Visual Effects', effectsHint: 'Each effect can be switched on or off. High-only effects are enabled by the High and Ultra presets.',
    controlMode: 'Control Scheme', touch: 'Touch Buttons', tilt: 'Tilt Steering', keyboard: 'Keyboard', gamepad: 'Gamepad', auto: 'Automatic',
    steering: 'Steering', gearbox: 'Gearbox', autoBox: 'Automatic', manualBox: 'Manual + Clutch', tiltSens: 'Look Sensitivity', lookSens: 'Look Sensitivity',
    master: 'Master Volume', engineVol: 'Engine Volume', ambience: 'Ambience', uiVol: 'UI & Effects', mute: 'Mute All',
    unitsMetric: 'Metric (km/h)', unitsImperial: 'Imperial (mph)', showMinimap: 'Show Minimap', showHud: 'Show HUD',
    controlsHelp: 'Controls', kDrive: 'Throttle / Brake', kSteer: 'Steer', kHand: 'Handbrake', kNitro: 'Nitro',
    kShift: 'Shift up / down', kClutch: 'Clutch', kLook: 'Drag to look around', kCam: 'Change camera', kPause: 'Pause',
    kReverse: 'Reverse (auto box)', kLights: 'Lights', kIndicators: 'Indicators', kHazard: 'Hazards', kHorn: 'Horn', kWipers: 'Wipers',
    aboutTitle: 'About Infinity Drift', aboutText: 'A realistic, endless drift and driving simulator that runs entirely in your browser — online once, then fully offline. One procedural road, five machines, real weather and a living day/night cycle. Built with Three.js, no build step, no brand names.',
    credits: 'Credits', creditsText: 'Design, code, physics & audio: Infinity Drift studio. Built with Three.js (MIT). Photo textures from ambientCG (CC0). Sound is synthesized in real time with Web Audio.',
    installTitle: 'Install Infinity Drift', installAndroid: 'Android & Desktop', installAndroidText: 'Tap the button below and confirm Install. The game then opens full-screen from your home screen and works offline.',
    installIos: 'iPhone & iPad (Safari)', installIosText: 'Tap the Share button in Safari, then choose “Add to Home Screen” and tap Add. Launch it once while online so every road texture is cached.',
    installNow: 'Install Now', installReady: 'Ready', installUnavailable: 'Use your browser menu → Install app / Add to Home Screen.', skip: 'Maybe later', installed: 'Installed',
    firstTitle: 'Welcome to the endless road', firstText: 'Install the app for a full-screen, offline experience. On Android tap Install; on iPhone open Share → Add to Home Screen.',
    photoMode: 'PHOTO MODE', exitPhoto: 'Exit Photo Mode', takePhoto: 'Download Photo', dragOrbit: 'Drag to orbit • Scroll to zoom',
    steeringAngle: 'Steer angle', driftTip: 'Tip: flick the handbrake, then balance with throttle and counter-steer.',
    wipersOff: 'Wipers Off', wipersLow: 'Wipers Low', wipersHigh: 'Wipers Fast', lightsOff: 'Lights Off', lightsOn: 'Lights On', lightsAuto: 'Lights Auto',
    savedToast: 'Saved to garage', resetToast: 'Vehicle reset', photoSaved: 'Photo saved', offlineReady: 'Offline ready', offlineCached: 'Game cached — you can play offline.', noWebgl: 'WebGL is not available on this device.',
    biomeForest: 'Forest', biomeMountain: 'Snowy Mountains', biomeDesert: 'Desert', biomeLake: 'Lakes', biomeMeadow: 'Meadows',
    reverse: 'Reverse', neutral: 'Neutral', manual: 'MANUAL', autoLabel: 'AUTO',
    drivingMode: 'Free Drive', driftMode: 'Drift Mode', parking: 'Park', hornSound: 'Horn', clash: 'Collision', weatherClear: 'Clear', weatherCloudy: 'Cloudy', weatherFog: 'Fog', weatherRain: 'Rain', weatherSnow: 'Snow', weatherStorm: 'Storm',
    fps: 'FPS', vehicle: 'Vehicle', garageHint: 'Drag the car to orbit • Choose parts on the right, they change both look and physics.', paintColor: 'Paint Colour', current: 'Current',
    driftBanked: 'Banked!', comboLost: 'Combo lost', bestScore: 'Best Drift', muteShort: 'Mute', touchHint: 'Touch controls are ready — use steering on the left, pedals on the right.',
    tiltPermission: 'Enable Tilt', tiltDenied: 'Tilt permission was not granted', gamepadConnected: 'Gamepad connected', gamepadDisconnected: 'Gamepad disconnected',
    qualityChanged: 'Preset applied', resetTuning: 'Reset Tuning', yes: 'Yes', no: 'No', confirmReset: 'Reset all parts and tuning for this vehicle?', more: 'More', less: 'Less',
    low: 'LOW', overview: 'Overview', exhaust: 'Exhaust', steering: 'Steering', handling: 'Handling', power: 'Power', gripLabel: 'Grip', weight: 'Weight',
    hairpin: 'Corner ahead', slowDown: 'Reduce speed', welcome: 'Welcome to', speedLimit: 'Speed limit',
    englishShort: 'EN', persianShort: 'فا', hold: 'Hold', nitroEmpty: 'Nitro recharging…', offlineBadge: 'Offline',
    menuBlurb: 'One endless road, five vehicles, five biomes and a sky that never repeats itself.',
    chipRoad: 'Infinite Road', chipDay: 'Living Day & Night', chipWeather: 'Dynamic Weather', chipOffline: 'Fully Offline',
    menuKeys: 'WASD / Arrows to drive • Space handbrake • N nitro • C camera',
    iosShare: 'Share', iosAdd: 'Add to Home Screen', iosDone: 'Add',
    dirAutoHint: 'Auto picks the best scheme for this device.', sens: 'Sensitivity', onOff: 'Enabled', offLabel: 'Disabled',
    distance: 'Distance', welcomeInstall: 'Install Infinity Drift for full-screen offline play.',
    camera_cockpit: 'Cockpit', camera_hood: 'Hood', camera_chase: 'Chase', camera_far: 'Far Chase',
  },
  fa: {
    dir: 'rtl', title: 'دریفت بی‌نهایت', sub: 'جادهٔ بی‌پایان. دریفت ناب.',
    play: 'رانندگی آزاد', drift: 'حالت دریفت', garage: 'گاراژ', settings: 'تنظیمات', about: 'درباره', install: 'نصب برنامه',
    resume: 'ادامه', restart: 'شروع دوباره مسیر', photo: 'حالت عکاسی', mainMenu: 'منوی اصلی', pause: 'توقف',
    loading: 'در حال ساخت جادهٔ بی‌پایان…', loadingHint: 'با WASD یا کلیدهای جهت‌دار برانید. فاصله ترمز دستی است.',
    chooseCar: 'انتخاب خودرو', paint: 'رنگ', tuning: 'تیونینگ', parts: 'قطعات', resetCar: 'بازگشت به حالت کارخانه', saved: 'ذخیره شد',
    apply: 'اعمال', back: 'بازگشت', close: 'بستن', on: 'روشن', off: 'خاموش', language: 'زبان', english: 'English', persian: 'فارسی',
    kmh: 'کیلومتر/ساعت', km: 'کیلومتر', score: 'امتیاز', combo: 'ضریب', best: 'بهترین', driftHint: 'در دریفت بمانید تا ضریب بالا برود. با راست شدن، امتیاز ذخیره می‌شود.',
    time: 'زمان', speed: 'سرعت', gear: 'دنده', camera: 'دوربین', lights: 'چراغ‌ها', indicator: 'راهنما', hazards: 'چراغ خطر', horn: 'بوق', wipers: 'برف‌پاک‌کن',
    nitro: 'نیترو', handbrake: 'ترمز دستی', gas: 'گاز', brake: 'ترمز', steerL: 'چپ', steerR: 'راست',
    settingsGraphics: 'گرافیک', settingsControls: 'کنترل‌ها', settingsAudio: 'صدا', settingsUnits: 'یکاها', settingsGeneral: 'عمومی',
    quality: 'پیش‌تنظیم کیفیت', renderScale: 'مقیاس رندر', pixelRatio: 'سقف نسبت پیکسل', timeOfDay: 'ساعت روز', timeFlow: 'گذر شبانه‌روز',
    weather: 'آب‌وهوا', weatherAuto: 'خودکار (پویا)', traffic: 'ترافیک محیطی', off: 'خاموش', light: 'کم', normal: 'معمولی',
    toggle: 'فعال', effects: 'جلوه‌های تصویری', effectsHint: 'هر جلوه را می‌توانید روشن یا خاموش کنید. جلوه‌های ویژه در پیش‌تنظیم‌های بالا و فوق‌العاده فعال‌اند.',
    controlMode: 'نوع کنترل', touch: 'دکمه‌های لمسی', tilt: 'کنترل با شیب گوشی', keyboard: 'صفحه‌کلید', gamepad: 'دسته بازی', auto: 'خودکار',
    steering: 'فرمان', gearbox: 'گیربکس', autoBox: 'اتوماتیک', manualBox: 'دستی + کلاچ', tiltSens: 'حساسیت شیب', lookSens: 'حساسیت چرخش دید',
    master: 'صدای کل', engineVol: 'صدای موتور', ambience: 'صدای محیط', uiVol: 'رابط و جلوه‌ها', mute: 'قطع همه صداها',
    unitsMetric: 'متریک (کیلومتر/ساعت)', unitsImperial: 'امپراتوری (مایل/ساعت)', showMinimap: 'نمایش نقشه کوچک', showHud: 'نمایش نمایشگر',
    controlsHelp: 'کنترل‌ها', kDrive: 'گاز / ترمز', kSteer: 'فرمان', kHand: 'ترمز دستی', kNitro: 'نیترو',
    kShift: 'دنده بالا / پایین', kClutch: 'کلاچ', kLook: 'برای چرخش دید بکشید', kCam: 'تغییر دوربین', kPause: 'توقف',
    kReverse: 'دنده عقب (اتوماتیک)', kLights: 'چراغ‌ها', kIndicators: 'راهنما', kHazard: 'چراغ خطر', kHorn: 'بوق', kWipers: 'برف‌پاک‌کن',
    aboutTitle: 'دربارهٔ دریفت بی‌نهایت', aboutText: 'یک شبیه‌ساز واقع‌گرایانه و بی‌پایان رانندگی و دریفت که کاملاً در مرورگر شما اجرا می‌شود؛ یک بار آنلاین، بعد کاملاً آفلاین. یک جادهٔ رویه‌ای، پنج خودرو، آب‌وهوای واقعی و چرخهٔ زندهٔ شبانه‌روز. ساخته‌شده با Three.js، بدون مرحلهٔ بیلد و بدون هیچ نام تجاری.',
    credits: 'عوامل', creditsText: 'طراحی، کدنویسی، فیزیک و صدا: استودیوی دریفت بی‌نهایت. ساخته‌شده با Three.js (MIT). بافت‌های عکس از ambientCG (CC0). صداها به‌صورت زنده با Web Audio ساخته می‌شوند.',
    installTitle: 'نصب دریفت بی‌نهایت', installAndroid: 'اندروید و دسکتاپ', installAndroidText: 'روی دکمهٔ زیر بزنید و نصب را تأیید کنید. بازی تمام‌صفحه از صفحهٔ اصلی باز می‌شود و آفلاین کار می‌کند.',
    installIos: 'آیفون و آیپد (سافاری)', installIosText: 'در سافاری روی دکمهٔ اشتراک‌گذاری بزنید، سپس «افزودن به صفحهٔ اصلی» را انتخاب و روی افزودن بزنید. یک بار آنلاین اجرایش کنید تا همهٔ بافت‌ها ذخیره شوند.',
    installNow: 'همین حالا نصب کن', installReady: 'آماده', installUnavailable: 'از منوی مرورگر → «نصب برنامه» یا «افزودن به صفحهٔ اصلی» استفاده کنید.', skip: 'بعداً', installed: 'نصب شد',
    firstTitle: 'به جادهٔ بی‌پایان خوش آمدید', firstText: 'برای تجربهٔ تمام‌صفحه و آفلاین برنامه را نصب کنید. در اندروید «نصب» را بزنید؛ در آیفون از اشتراک‌گذاری → افزودن به صفحهٔ اصلی استفاده کنید.',
    photoMode: 'حالت عکاسی', exitPhoto: 'خروج از حالت عکاسی', takePhoto: 'دانلود عکس', dragOrbit: 'برای چرخش بکشید • برای بزرگ‌نمایی اسکرول کنید',
    steeringAngle: 'زاویهٔ فرمان', driftTip: 'نکته: ترمز دستی را بکشید، سپس با گاز و ضدفرمان تعادل را حفظ کنید.',
    wipersOff: 'برف‌پاک‌کن خاموش', wipersLow: 'برف‌پاک‌کن آرام', wipersHigh: 'برف‌پاک‌کن تند', lightsOff: 'چراغ‌ها خاموش', lightsOn: 'چراغ‌ها روشن', lightsAuto: 'چراغ خودکار',
    savedToast: 'در گاراژ ذخیره شد', resetToast: 'خودرو بازنشانی شد', photoSaved: 'عکس ذخیره شد', offlineReady: 'آمادهٔ آفلاین', offlineCached: 'بازی ذخیره شد — می‌توانید آفلاین بازی کنید.', noWebgl: 'WebGL روی این دستگاه در دسترس نیست.',
    biomeForest: 'جنگل', biomeMountain: 'کوه‌های برفی', biomeDesert: 'کویر', biomeLake: 'دریاچه', biomeMeadow: 'دشت',
    reverse: 'عقب', neutral: 'خلاص', manual: 'دستی', autoLabel: 'اتوماتیک',
    drivingMode: 'رانندگی آزاد', driftMode: 'حالت دریفت', parking: 'پارک', hornSound: 'بوق', clash: 'برخورد', weatherClear: 'صاف', weatherCloudy: 'ابری', weatherFog: 'مه', weatherRain: 'بارانی', weatherSnow: 'برفی', weatherStorm: 'طوفان',
    fps: 'فریم', vehicle: 'خودرو', garageHint: 'خودرو را بچرخانید • قطعات را از سمت راست انتخاب کنید؛ هم ظاهر و هم فیزیک تغییر می‌کند.', paintColor: 'رنگ بدنه', current: 'فعلی',
    driftBanked: 'ذخیره شد!', comboLost: 'ضریب از دست رفت', bestScore: 'بهترین دریفت', muteShort: 'بی‌صدا', touchHint: 'کنترل لمسی آماده است — فرمان سمت چپ، پدال‌ها سمت راست.',
    tiltPermission: 'فعال‌سازی شیب', tiltDenied: 'اجازهٔ دسترسی به حسگر داده نشد', gamepadConnected: 'دسته بازی متصل شد', gamepadDisconnected: 'دسته بازی جدا شد',
    qualityChanged: 'پیش‌تنظیم اعمال شد', resetTuning: 'بازنشانی تیونینگ', yes: 'بله', no: 'خیر', confirmReset: 'همهٔ قطعات و تیونینگ این خودرو بازنشانی شود؟', more: 'بیشتر', less: 'کمتر',
    low: 'پایین', overview: 'نمای کلی', exhaust: 'اگزوز', handling: 'فرمان‌پذیری', power: 'قدرت', gripLabel: 'چسبندگی', weight: 'وزن',
    hairpin: 'پیچ پیش رو', slowDown: 'سرعت را کم کنید', welcome: 'خوش آمدید به', speedLimit: 'محدودیت سرعت',
    englishShort: 'EN', persianShort: 'فا', hold: 'نگه دارید', nitroEmpty: 'نیترو در حال شارژ…', offlineBadge: 'آفلاین',
    menuBlurb: 'یک جاده، پنج خودرو، پنج اقلیم و آسمانی که هرگز تکرار نمی‌شود.',
    chipRoad: 'جادهٔ بی‌پایان', chipDay: 'شبانه‌روز زنده', chipWeather: 'آب‌وهوای پویا', chipOffline: 'کاملاً آفلاین',
    menuKeys: 'WASD / کلیدهای جهت‌دار رانندگی • فاصله ترمز دستی • N نیترو • C دوربین',
    iosShare: 'اشتراک‌گذاری', iosAdd: 'افزودن به صفحهٔ اصلی', iosDone: 'افزودن',
    dirAutoHint: 'حالت خودکار بهترین روش را برای این دستگاه انتخاب می‌کند.', sens: 'حساسیت', onOff: 'فعال', offLabel: 'غیرفعال',
    distance: 'مسافت', welcomeInstall: 'برای تجربهٔ تمام‌صفحه و آفلاین، دریفت بی‌نهایت را نصب کنید.',
    camera_cockpit: 'کابین', camera_hood: 'کاپوت', camera_chase: 'تعقیبی', camera_far: 'تعقیبی دور',
  },
};

export function isRTL(lang) { return lang === 'fa'; }
export function t(lang, key) { return (I18N[lang] && I18N[lang][key]) || (I18N.en[key] ?? key); }
export function pick(lang, obj) { return lang === 'fa' ? (obj.fa ?? obj.en) : (obj.en ?? obj.fa); }
export function formatNumber(n, lang) {
  const v = Math.round(n);
  const s = v.toLocaleString('en-US');
  return lang === 'fa' ? s.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]).replace(/,/g, '٬') : s;
}

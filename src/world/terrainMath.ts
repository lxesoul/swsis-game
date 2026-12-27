/**
 * Pure deterministic Swiss Alpine terrain mathematics.
 * Zero Three.js or DOM dependencies so it is fast and unit-testable via node:test.
 */

export const WORLD_SIZE = 1080;
export const WORLD_HALF = WORLD_SIZE / 2;
export const PLAYABLE_RADIUS = 375;
export const WATER_LEVEL = 0.0;
export const TARN_LEVEL = 15.8;
export const OESCHI_LEVEL = 10.6;
export const BASE_ALTITUDE_M = 1320; // Lake surface ~1,320m above sea level
export const METERS_PER_UNIT_Y = 12.5;

export interface Vec2 {
  x: number;
  z: number;
}

export interface SpawnPoint {
  x: number;
  z: number;
  yaw: number; // radians; 0 = facing +Z, Math.PI = facing -Z
}

export interface PeakDef {
  name: string;
  x: number;
  z: number;
  height: number;
  radius: number;
  sharpness: number; // >1 creates dramatic pyramidal/Matterhorn ridges
  ridgeAngle: number;
  ridgeFactor: number;
}

export interface ColliderCircle {
  x: number;
  z: number;
  radius: number;
  label?: string;
}

export type BiomeType =
  | 'water'
  | 'shore'
  | 'trail'
  | 'meadow'
  | 'forest'
  | 'rock'
  | 'snow';

// Player spawns on the sunlit meadow trail looking northwest across the crystal lake & snow peaks
export const PLAYER_SPAWN: SpawnPoint = {
  x: 16,
  z: 56,
  yaw: Math.PI + 0.34, // facing roughly (-0.33, -0.94) toward lake pier and Weisshorn peak
};

// Main glacial lake ellipse centers (composite kidney-shaped Swiss lake "Brienzersee")
export const LAKE_LOBES = [
  { x: -30, z: -12, rx: 40, rz: 36, depth: 7.4 },
  { x: -6, z: 10, rx: 24, rz: 22, depth: 5.2 },
  { x: -58, z: -30, rx: 24, rz: 26, depth: 6.4 },
  { x: 4, z: -14, rx: 20, rz: 18, depth: 3.6 },
];

// Second upper-west emerald glacial lake ("Oeschinensee") nestled inside a pine-ringed hanging valley
export const OESCHI_CENTER = { x: -162, z: 98, rx: 52, rz: 40, depth: 7.8 };
export const OESCHI_ISLET = { x: -172, z: 94, r: 9.5 };

// High mountain tarn pool feeding the creek
export const TARN_CENTER = { x: 44, z: -102, rx: 16, rz: 13, depth: 3.4 };

// Soaring cliffside waterfall ("Staubbach Falls") pouring from the northern Eiger headwall into the alpine tarn
export const FALLS_SPEC = {
  topX: 46,
  topZ: -154,
  topY: 48.0,
  baseX: 44,
  baseZ: -116,
  baseY: 16.0,
  width: 7.4,
};

// Whitewashed Swiss alpine chapel overlooking the southeast valley
export const CHAPEL_SITE = { x: 108, z: 122, yaw: -2.35, radius: 5.4, padY: 16.2 };

// Scenic timber viewing terrace overlooking Staubbach Falls
export const FALLS_DECK_SPEC = { x: 26, z: -96, yaw: 2.68 };

// Winding mountain creek spline from tarn pool to northeast lake cove
export const CREEK_POINTS: Vec2[] = [
  { x: 42, z: -92 },
  { x: 37, z: -74 },
  { x: 31, z: -57 },
  { x: 25, z: -42 },
  { x: 18, z: -29 },
  { x: 10, z: -19 },
  { x: 4, z: -13 },
];

// Winding Swiss Wanderweg dirt trail connecting all landmarks across the expanded valley
export const TRAIL_SEGMENTS: Vec2[][] = [
  // Main path: South Overlook -> Spawn -> Pier Junction
  [
    { x: 26, z: 96 },
    { x: 22, z: 76 },
    { x: 16, z: 56 },
    { x: 8, z: 40 },
    { x: 1, z: 32 },
  ],
  // Spur to wooden lake pier
  [
    { x: 1, z: 32 },
    { x: -7, z: 27 },
    { x: -13, z: 23 },
  ],
  // Path east from pier junction up past the chalet village toward stone bridge
  [
    { x: 8, z: 40 },
    { x: 24, z: 30 },
    { x: 38, z: 16 },
    { x: 46, z: 2 },
    { x: 42, z: -16 },
    { x: 35, z: -30 },
    { x: 25, z: -42 },
  ],
  // Path west of bridge over toward alpine tarn overlook
  [
    { x: 25, z: -42 },
    { x: 13, z: -52 },
    { x: -4, z: -60 },
    { x: -24, z: -66 },
    { x: -48, z: -68 },
  ],
  // Scenic western meadow trail loop along lakeshore back to south
  [
    { x: -48, z: -68 },
    { x: -76, z: -58 },
    { x: -88, z: -32 },
    { x: -86, z: -2 },
    { x: -74, z: 26 },
    { x: -48, z: 44 },
    { x: -18, z: 46 },
    { x: 8, z: 40 },
  ],
  // Spur climbing up toward the eastern edelweiss overlook ridge
  [
    { x: 46, z: 2 },
    { x: 68, z: -2 },
    { x: 88, z: -10 },
    { x: 102, z: -24 },
  ],
  // NEW: Grand northern trail from Stone Bridge up to Staubbach Falls viewing terrace
  [
    { x: 25, z: -42 },
    { x: 20, z: -58 },
    { x: 19, z: -76 },
    { x: 26, z: -96 },
  ],
  // NEW: Sweeping eastern high-ridge trail from Weisshorn Overlook to Furka Alpine Pass
  [
    { x: 102, z: -24 },
    { x: 128, z: -38 },
    { x: 156, z: -50 },
    { x: 185, z: -65 },
  ],
  // NEW: Western valley trail from lakeshore out to Oeschinensee hanging glacial lake
  [
    { x: -74, z: 26 },
    { x: -92, z: 48 },
    { x: -110, z: 68 },
    { x: -124, z: 82 },
  ],
  // NEW: Southern sunlit pasture trail from trailhead over to Alpenkapelle Ridge
  [
    { x: 26, z: 96 },
    { x: 52, z: 108 },
    { x: 80, z: 116 },
    { x: 102, z: 120 },
  ],
];

// Dramatic inner + colossal outer Alpine peaks ringing the expanded Swiss valley
export const ALPINE_PEAKS: PeakDef[] = [
  // Hero centerpiece visible right behind the lake from spawn
  { name: 'Weisshorn', x: -38, z: -248, height: 128, radius: 126, sharpness: 1.62, ridgeAngle: 0.42, ridgeFactor: 0.28 },
  // Flanking left snow giant
  { name: 'Jungfrau', x: -178, z: -232, height: 114, radius: 124, sharpness: 1.48, ridgeAngle: -0.5, ridgeFactor: 0.24 },
  // Flanking right Eiger wall (slightly east of Staubbach Falls cliff)
  { name: 'Eiger', x: 122, z: -244, height: 120, radius: 122, sharpness: 1.54, ridgeAngle: 0.15, ridgeFactor: 0.26 },
  // Far Northeast horn
  { name: 'Schreckhorn', x: 278, z: -168, height: 118, radius: 126, sharpness: 1.52, ridgeAngle: 0.88, ridgeFactor: 0.25 },
  // East ridge massif
  { name: 'Titlis', x: 342, z: 32, height: 112, radius: 132, sharpness: 1.38, ridgeAngle: 1.4, ridgeFactor: 0.22 },
  // Southeast high shoulder
  { name: 'Pilatus', x: 298, z: 242, height: 106, radius: 136, sharpness: 1.34, ridgeAngle: 0.7, ridgeFactor: 0.2 },
  // South backdrop ridge
  { name: 'Rigi', x: 45, z: 368, height: 104, radius: 148, sharpness: 1.28, ridgeAngle: 0.08, ridgeFactor: 0.18 },
  // Southwest cirque behind Oeschinensee
  { name: 'Blüemlisalp', x: -256, z: 238, height: 126, radius: 138, sharpness: 1.48, ridgeAngle: -0.45, ridgeFactor: 0.26 },
  // West soaring massif
  { name: 'Breithorn', x: -358, z: 72, height: 124, radius: 136, sharpness: 1.46, ridgeAngle: 1.25, ridgeFactor: 0.25 },
  // Northwest glacial peak
  { name: 'Mönch', x: -312, z: -118, height: 122, radius: 130, sharpness: 1.5, ridgeAngle: -0.95, ridgeFactor: 0.25 },

  // Outer colossal panoramic glacier giants (layered aerial perspective across 360° horizon)
  { name: 'Matterhorn Crest', x: -120, z: -435, height: 178, radius: 165, sharpness: 1.72, ridgeAngle: 0.3, ridgeFactor: 0.3 },
  { name: 'Monte Rosa', x: 52, z: -452, height: 186, radius: 175, sharpness: 1.56, ridgeAngle: -0.25, ridgeFactor: 0.26 },
  { name: 'Finsteraarhorn', x: 245, z: -385, height: 168, radius: 162, sharpness: 1.62, ridgeAngle: 0.6, ridgeFactor: 0.28 },
  { name: 'Bernina', x: 432, z: -215, height: 158, radius: 158, sharpness: 1.48, ridgeAngle: 1.1, ridgeFactor: 0.24 },
  { name: 'Dammastock', x: 458, z: 125, height: 148, radius: 162, sharpness: 1.42, ridgeAngle: 1.5, ridgeFactor: 0.22 },
  { name: 'Tödi', x: 356, z: 365, height: 146, radius: 168, sharpness: 1.38, ridgeAngle: 0.5, ridgeFactor: 0.2 },
  { name: 'Wildstrubel', x: -92, z: 455, height: 142, radius: 172, sharpness: 1.35, ridgeAngle: -0.35, ridgeFactor: 0.2 },
  { name: 'Doldenhorn', x: -395, z: 318, height: 164, radius: 165, sharpness: 1.52, ridgeAngle: -0.7, ridgeFactor: 0.26 },
  { name: 'Aletschhorn', x: -458, z: -42, height: 168, radius: 165, sharpness: 1.54, ridgeAngle: 1.2, ridgeFactor: 0.25 },
  { name: 'Dent Blanche', x: -358, z: -335, height: 172, radius: 162, sharpness: 1.64, ridgeAngle: -0.85, ridgeFactor: 0.28 },
];

// Chalet building pads (leveled gently on the hillside)
export const CHALET_SITES = [
  { x: 56, z: 18, yaw: -2.15, scale: 1.0, radius: 6.2 },
  { x: 64, z: -12, yaw: -1.85, scale: 0.92, radius: 5.8 },
  { x: 48, z: -26, yaw: -1.45, scale: 0.85, radius: 5.4 },
];

// Pier geometry coordinates (wooden jetty extending northwest into lake)
export const PIER_SPEC = {
  startX: -12,
  startZ: 24,
  endX: -24,
  endZ: 12,
  width: 3.1,
  deckY: 0.88,
};

// Stone arch bridge over the mountain creek
export const BRIDGE_SPEC = {
  x: 25,
  z: -42,
  yaw: 0.42, // perpendicular to creek direction
  length: 11.5,
  width: 3.6,
};

/** Deterministic hash in [0, 1] */
export function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smooth 2D value noise in [-1, 1] */
export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  const val = a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  return val * 2 - 1;
}

/** Seeded deterministic PRNG (Mulberry32) */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fractional Brownian Motion */
export function fbm(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise2D(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return value / norm;
}

/** Ridged multifractal noise [0, 1] for crisp Alpine granite ridges */
export function ridgedFbm(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(noise2D(x * freq, z * freq));
    value += n * n * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.12;
  }
  return value / norm;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq)) : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

export function getTrailDistance(x: number, z: number): number {
  let minD = Infinity;
  for (const seg of TRAIL_SEGMENTS) {
    for (let i = 0; i < seg.length - 1; i++) {
      const d = distToSegment(x, z, seg[i].x, seg[i].z, seg[i + 1].x, seg[i + 1].z);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

export function getCreekDistance(x: number, z: number): { dist: number; t: number } {
  let minD = Infinity;
  let bestT = 0;
  const count = CREEK_POINTS.length - 1;
  for (let i = 0; i < count; i++) {
    const a = CREEK_POINTS[i];
    const b = CREEK_POINTS[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const apx = x - a.x;
    const apz = z - a.z;
    const lenSq = abx * abx + abz * abz;
    const localT = lenSq > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq)) : 0;
    const cx = a.x + abx * localT;
    const cz = a.z + abz * localT;
    const d = Math.hypot(x - cx, z - cz);
    if (d < minD) {
      minD = d;
      bestT = (i + localT) / count;
    }
  }
  return { dist: minD, t: bestT };
}

/** Normalized signed lake basin factor: > 0 means inside the glacial lake water body */
export function getLakeDepthFactor(x: number, z: number): number {
  const warpX = fbm(x * 0.025 + 3.1, z * 0.025 - 1.7, 2) * 8.5;
  const warpZ = fbm(x * 0.025 - 5.2, z * 0.025 + 4.3, 2) * 8.5;
  let best = 0;
  for (const lobe of LAKE_LOBES) {
    const dx = (x + warpX - lobe.x) / lobe.rx;
    const dz = (z + warpZ - lobe.z) / lobe.rz;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 1.38) {
      const f = (1.0 - smoothstep(0.18, 1.05, d)) * lobe.depth;
      if (f > best) best = f;
    }
  }
  return best;
}

let activeErodedHeightmap: Float32Array | null = null;
let activeErodedSize = 0;

/** Bind a Web Worker eroded heightmap grid so physics, camera, and foliage stay grounded on eroded valleys */
export function setActiveHeightmap(data: Float32Array, size: number): void {
  activeErodedHeightmap = data;
  activeErodedSize = size;
}

export function clearActiveHeightmap(): void {
  activeErodedHeightmap = null;
  activeErodedSize = 0;
}

function sampleErodedHeightBilinear(x: number, z: number): number {
  const data = activeErodedHeightmap!;
  const size = activeErodedSize;
  const u = Math.max(0, Math.min(1, (x + WORLD_HALF) / WORLD_SIZE));
  const v = Math.max(0, Math.min(1, (z + WORLD_HALF) / WORLD_SIZE));
  const fx = u * (size - 1);
  const fz = v * (size - 1);
  const ix = Math.min(size - 2, Math.floor(fx));
  const iz = Math.min(size - 2, Math.floor(fz));
  const tx = fx - ix;
  const tz = fz - iz;
  const idx = iz * size + ix;
  const h00 = data[idx];
  const h10 = data[idx + 1];
  const h01 = data[idx + size];
  const h11 = data[idx + size + 1];
  return (
    h00 * (1 - tx) * (1 - tz) +
    h10 * tx * (1 - tz) +
    h01 * (1 - tx) * tz +
    h11 * tx * tz
  );
}

/** Normalized depth factor for the upper-west Oeschinensee hanging lake */
export function getOeschinenseeDepthFactor(x: number, z: number): number {
  const warpX = fbm(x * 0.022 + 9.4, z * 0.022 - 4.1, 2) * 7.2;
  const warpZ = fbm(x * 0.022 - 3.7, z * 0.022 + 6.8, 2) * 7.2;
  const dx = (x + warpX - OESCHI_CENTER.x) / OESCHI_CENTER.rx;
  const dz = (z + warpZ - OESCHI_CENTER.z) / OESCHI_CENTER.rz;
  const d = Math.hypot(dx, dz);
  if (d >= 1.32) return 0;
  return (1.0 - smoothstep(0.2, 1.04, d)) * OESCHI_CENTER.depth;
}

/** Analytical continuous heightfield without pier/bridge deck overrides */
export function getAnalyticalTerrainHeight(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // 1. Broad, rolling Swiss valley meadows expanding gently over a much larger amphitheater
  const macroRoll =
    fbm(x * 0.0062 + 1.2, z * 0.0062 - 0.8, 3) * 8.6 +
    fbm(x * 0.016 - 4.0, z * 0.016 + 2.5, 3) * 3.0 +
    fbm(x * 0.052 + 7.4, z * 0.052 - 3.3, 2) * 0.6;

  // Gently lift the wider valley perimeter into scenic rolling foothills and high alpine slopes
  const bowlRise =
    smoothstep(138, 335, distFromCenter) * 24 +
    smoothstep(290, 485, distFromCenter) * 36;

  // Slight natural hillside rise on the east side for the chalet village & overlook ridge
  const eastHill = smoothstep(16, 128, x) * (1.0 - smoothstep(150, 290, Math.abs(z))) * 15.5;

  // Base meadow ground slightly above lake level
  let h = 2.8 + macroRoll * (0.65 + smoothstep(65, 220, distFromCenter) * 1.0) + bowlRise + eastHill * 0.65;

  // 2. Gentle scenic valley flattening around south/central open meadow & spawn
  const meadowClear = 1.0 - smoothstep(12, 48, Math.hypot(x - 10, z - 56));
  h = h * (1 - meadowClear * 0.45) + 4.4 * (meadowClear * 0.45);

  // Level chalet building pads gently so timber foundations sit naturally on the hillside
  const chaletHeights = [7.6, 10.4, 9.2];
  for (let i = 0; i < CHALET_SITES.length; i++) {
    const c = CHALET_SITES[i];
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < 16) {
      const blend = 1.0 - smoothstep(5.5, 16, d);
      h = h * (1 - blend * 0.92) + chaletHeights[i] * (blend * 0.92);
    }
  }

  // Sunlit southern knoll pad for the whitewashed Alpenkapelle
  const chapelD = Math.hypot(x - CHAPEL_SITE.x, z - CHAPEL_SITE.z);
  if (chapelD < 34) {
    const knoll = 1.0 - smoothstep(8.5, 34, chapelD);
    h = h * (1 - knoll * 0.84) + CHAPEL_SITE.padY * (knoll * 0.84);
  }

  // 3. Dramatic Inner & Outer Alpine Peaks ring
  let peakTotal = 0;
  for (const p of ALPINE_PEAKS) {
    const dx = x - p.x;
    const dz = z - p.z;
    const ca = Math.cos(p.ridgeAngle);
    const sa = Math.sin(p.ridgeAngle);
    const rx = dx * ca - dz * sa;
    const rz = dx * sa + dz * ca;
    const dist = Math.hypot(rx * (1 - p.ridgeFactor), rz * (1 + p.ridgeFactor));
    if (dist < p.radius * 1.35) {
      const norm = 1.0 - Math.min(1, dist / p.radius);
      const ridgeShape = Math.pow(norm, p.sharpness);
      // Add sharp rock facets & glacial chutes
      const facet = ridgedFbm(x * 0.02 + p.x * 0.008, z * 0.02 + p.z * 0.008, 4);
      const fineCrag = fbm(x * 0.058, z * 0.058, 3) * 4.2;
      const contrib = p.height * ridgeShape * (0.72 + facet * 0.5) + fineCrag * norm;
      if (contrib > peakTotal) {
        peakTotal = Math.max(peakTotal, contrib);
      } else {
        peakTotal += contrib * 0.14;
      }
    }
  }
  h += peakTotal;

  // 4. Sculpt a natural wide, craggy cliff amphitheater headwall merging seamlessly into the northern peaks
  const cliffDx = (x - (FALLS_SPEC.topX + 4)) / 62;
  const cliffDz = (z - (FALLS_SPEC.topZ - 26)) / 54;
  const cliffD = Math.hypot(cliffDx, cliffDz);
  if (cliffD < 1.38) {
    const crag = ridgedFbm(x * 0.032 + 2.1, z * 0.032 - 1.7, 3);
    const broadNoise = fbm(x * 0.018 - 4.3, z * 0.018 + 3.2, 2);
    const shelf = 1.0 - smoothstep(0.32, 1.38, cliffD + broadNoise * 0.16);
    const dropFace = 1.0 - smoothstep(FALLS_SPEC.topZ - 10, FALLS_SPEC.baseZ + 6, z);
    const targetH = (FALLS_SPEC.topY - 2.0) + crag * 22.0 + smoothstep(-152, -205, z) * 28.0;
    const blend = Math.min(1, shelf * dropFace * 0.88);
    h = h + Math.max(0, targetH - h) * blend;
  }

  // Gently level viewing deck knoll so Staubbach timber deck sits cleanly above ground
  const deckD = Math.hypot(x - FALLS_DECK_SPEC.x, z - FALLS_DECK_SPEC.z);
  if (deckD < 11) {
    const deckPad = 1.0 - smoothstep(3.5, 11, deckD);
    h = h * (1 - deckPad * 0.72) + 19.2 * (deckPad * 0.72);
  }

  // 5. Carve high alpine tarn pool receiving Staubbach Falls
  const tarnDx = (x - TARN_CENTER.x) / TARN_CENTER.rx;
  const tarnDz = (z - TARN_CENTER.z) / TARN_CENTER.rz;
  const tarnD = Math.hypot(tarnDx, tarnDz);
  if (tarnD < 1.85) {
    const tarnShelf = 1.0 - smoothstep(0.95, 1.85, tarnD);
    const tarnCenter = 1.0 - smoothstep(0.15, 0.98, tarnD);
    h = h * (1 - tarnShelf * 0.76) + (TARN_LEVEL + 1.3) * (tarnShelf * 0.76);
    h -= tarnCenter * (TARN_CENTER.depth + 1.6);
  }

  // 6. Carve Oeschinensee hanging emerald glacial lake + tiny spruce islet
  const oeschiDepth = getOeschinenseeDepthFactor(x, z);
  const oDx = (x - OESCHI_CENTER.x) / (OESCHI_CENTER.rx * 1.48);
  const oDz = (z - OESCHI_CENTER.z) / (OESCHI_CENTER.rz * 1.48);
  const oDist = Math.hypot(oDx, oDz);
  if (oDist < 1.15) {
    const basinShelf = 1.0 - smoothstep(0.68, 1.15, oDist);
    h = h * (1 - basinShelf * 0.86) + (OESCHI_LEVEL + 2.1) * (basinShelf * 0.86);
  }
  if (oeschiDepth > 0) {
    const shoreMix = smoothstep(0.0, 1.75, oeschiDepth);
    const bedHeight = OESCHI_LEVEL - oeschiDepth + fbm(x * 0.1, z * 0.1, 2) * 0.28;
    h = h * (1 - shoreMix) + bedHeight * shoreMix;
  }
  // Tiny mossy pine islet emerging cleanly from Oeschinensee
  const isletDist = Math.hypot(x - OESCHI_ISLET.x, z - OESCHI_ISLET.z);
  if (isletDist < OESCHI_ISLET.r * 1.55) {
    const rise = 1.0 - smoothstep(0.2, 1.0, isletDist / (OESCHI_ISLET.r * 1.25));
    h = Math.max(h, OESCHI_LEVEL - 0.8 + rise * 4.4);
  }

  // 7. Carve crystal-clear main glacial lake basin (Brienzersee)
  const lakeDepth = getLakeDepthFactor(x, z);
  if (lakeDepth > 0) {
    const shoreMix = smoothstep(0.0, 1.85, lakeDepth);
    const bedHeight = -lakeDepth + fbm(x * 0.12, z * 0.12, 2) * 0.25;
    h = h * (1 - shoreMix) + bedHeight * shoreMix;
  }

  // Smooth the immediate shoreline ring so pebbles & shore sit cleanly near water
  const rawShore = getLakeDepthFactor(x * 0.98, z * 0.98);
  if (lakeDepth === 0 && rawShore > 0) {
    h = Math.min(h, Math.max(0.25, h * 0.8));
  }

  // 8. Carve gentle mountain creek bed from tarn down to lake
  const creek = getCreekDistance(x, z);
  if (creek.dist < 6.8) {
    const bank = 1.0 - smoothstep(1.8, 6.8, creek.dist);
    h -= bank * 1.45;
  }

  // 9. Subtle sunken smoothness along hiking trails so walking feels crisp
  const trailD = getTrailDistance(x, z);
  if (trailD < 3.6 && lakeDepth < 0.05 && oeschiDepth < 0.05) {
    const trailBlend = 1.0 - smoothstep(0.8, 3.6, trailD);
    const micro = fbm(x * 0.052 + 7.4, z * 0.052 - 3.3, 2) * 0.6;
    h -= micro * trailBlend * 0.55;
  }

  // Ensure walkable shoreline ramp near pier start
  const pierStartDist = Math.hypot(x - PIER_SPEC.startX, z - PIER_SPEC.startZ);
  if (pierStartDist < 6.5) {
    const b = 1.0 - smoothstep(1.5, 6.5, pierStartDist);
    h = h * (1 - b * 0.65) + 0.72 * (b * 0.65);
  }

  // Guard extreme edges so horizon never shows raw flat dropoff
  const edgeRise = smoothstep(455, WORLD_HALF - 4, distFromCenter) * 58;
  h += edgeRise;

  return h;
}

/** Primary height query: samples the eroded 512x512 Float32Array heightmap when ready, else analytical fallback */
export function getTerrainHeight(x: number, z: number): number {
  if (activeErodedHeightmap && activeErodedSize >= 2) {
    return sampleErodedHeightBilinear(x, z);
  }
  return getAnalyticalTerrainHeight(x, z);
}

/** Walking surface height including wooden lake pier & stone arch bridge decks */
export function getWalkableHeight(x: number, z: number): number {
  let y = getTerrainHeight(x, z);

  // Wooden pier deck check
  const pdx = PIER_SPEC.endX - PIER_SPEC.startX;
  const pdz = PIER_SPEC.endZ - PIER_SPEC.startZ;
  const plenSq = pdx * pdx + pdz * pdz;
  const pt = ((x - PIER_SPEC.startX) * pdx + (z - PIER_SPEC.startZ) * pdz) / plenSq;
  if (pt >= -0.05 && pt <= 1.04) {
    const px = PIER_SPEC.startX + pdx * Math.max(0, Math.min(1, pt));
    const pz = PIER_SPEC.startZ + pdz * Math.max(0, Math.min(1, pt));
    const perp = Math.hypot(x - px, z - pz);
    if (perp <= PIER_SPEC.width * 0.52) {
      if (PIER_SPEC.deckY > y) y = PIER_SPEC.deckY;
    }
  }

  // Stone arch bridge deck check
  const bdx = x - BRIDGE_SPEC.x;
  const bdz = z - BRIDGE_SPEC.z;
  const ca = Math.cos(-BRIDGE_SPEC.yaw);
  const sa = Math.sin(-BRIDGE_SPEC.yaw);
  const localX = bdx * ca - bdz * sa;
  const localZ = bdx * sa + bdz * ca;
  if (Math.abs(localX) <= BRIDGE_SPEC.length * 0.5 && Math.abs(localZ) <= BRIDGE_SPEC.width * 0.52) {
    const u = localX / (BRIDGE_SPEC.length * 0.5); // -1..1
    const archBase = Math.max(
      getTerrainHeight(
        BRIDGE_SPEC.x - Math.cos(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
        BRIDGE_SPEC.z - Math.sin(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
      ),
      getTerrainHeight(
        BRIDGE_SPEC.x + Math.cos(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
        BRIDGE_SPEC.z + Math.sin(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
      ),
    );
    const bridgeY = archBase + 0.15 + Math.max(0, 1 - u * u) * 1.45;
    if (bridgeY > y) y = bridgeY;
  }

  // Enterable Swiss chalet oak floors & granite front entry steps
  for (const c of CHALET_SITES) {
    const local = worldToChaletLocal(x, z, c);
    const groundPad = getTerrainHeight(c.x, c.z) - 0.15;
    const floorWorldY = groundPad + 0.28 * c.scale;
    // Inside chalet clear interior footprint
    if (Math.abs(local.lx) <= 3.82 && Math.abs(local.lz) <= 3.06) {
      if (floorWorldY > y) y = floorWorldY;
    } else if (Math.abs(local.lx) <= 1.45 && local.lz > 3.06 && local.lz <= 4.35) {
      // Smooth ramp/steps climbing from meadow trail up to front doorway
      const stepT = Math.max(0, Math.min(1, (4.35 - local.lz) / 1.29));
      const stepY = y + (floorWorldY - y) * stepT;
      if (stepY > y) y = stepY;
    }
  }

  return y;
}

export interface ChaletLocalPoint {
  lx: number;
  lz: number;
}

export function worldToChaletLocal(
  x: number,
  z: number,
  site: (typeof CHALET_SITES)[number],
): ChaletLocalPoint {
  const dx = x - site.x;
  const dz = z - site.z;
  const c = Math.cos(site.yaw);
  const s = Math.sin(site.yaw);
  return {
    lx: (dx * c - dz * s) / site.scale,
    lz: (dx * s + dz * c) / site.scale,
  };
}

export function chaletLocalToWorld(
  lx: number,
  lz: number,
  site: (typeof CHALET_SITES)[number],
): { x: number; z: number } {
  const c = Math.cos(site.yaw);
  const s = Math.sin(site.yaw);
  return {
    x: site.x + (lx * c + lz * s) * site.scale,
    z: site.z + (-lx * s + lz * c) * site.scale,
  };
}

/** Returns the chalet site if (x, z) is inside its clear ground-floor room bounds */
export function getChaletAt(x: number, z: number): (typeof CHALET_SITES)[number] | null {
  for (const c of CHALET_SITES) {
    const { lx, lz } = worldToChaletLocal(x, z, c);
    if (Math.abs(lx) < 3.78 && Math.abs(lz) < 3.02) {
      return c;
    }
  }
  return null;
}

export function isInsideChalet(x: number, z: number): boolean {
  return getChaletAt(x, z) !== null;
}

function pushCircleOutOfAabb(
  cx: number,
  cz: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): { x: number; z: number } {
  const closestX = Math.max(minX, Math.min(maxX, cx));
  const closestZ = Math.max(minZ, Math.min(maxZ, cz));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= r * r) return { x: cx, z: cz };
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    return { x: cx + (dx / dist) * push, z: cz + (dz / dist) * push };
  }
  // Center is inside box: push out along nearest edge
  const dLeft = cx - minX;
  const dRight = maxX - cx;
  const dTop = cz - minZ;
  const dBot = maxZ - cz;
  const minEdge = Math.min(dLeft, dRight, dTop, dBot);
  if (minEdge === dLeft) return { x: minX - r, z: cz };
  if (minEdge === dRight) return { x: maxX + r, z: cz };
  if (minEdge === dTop) return { x: cx, z: minZ - r };
  return { x: cx, z: maxZ + r };
}

/**
 * Resolve player circle collision against every enterable chalet's perimeter walls
 * while leaving the front south doorway (1.65m wide) unobstructed.
 */
export function resolveChaletWallCollision(
  x: number,
  z: number,
  radius: number,
): { x: number; z: number } {
  let outX = x;
  let outZ = z;
  const hw = 3.8;
  const hd = 3.0;
  const wt = 0.14;
  const doorHalf = 0.825;

  for (const c of CHALET_SITES) {
    if (Math.hypot(outX - c.x, outZ - c.z) > 9.5 * c.scale) continue;
    let { lx, lz } = worldToChaletLocal(outX, outZ, c);
    const lr = radius / c.scale;

    const walls: [number, number, number, number][] = [
      // North back wall
      [-hw - wt, hw + wt, -hd - wt, -hd + wt],
      // West side wall
      [-hw - wt, -hw + wt, -hd - wt, hd + wt],
      // East side wall
      [hw - wt, hw + wt, -hd - wt, hd + wt],
      // South front wall split cleanly around open 1.65m doorway
      [-hw - wt, -doorHalf, hd - wt, hd + wt],
      [doorHalf, hw + wt, hd - wt, hd + wt],
    ];

    let changed = false;
    for (const [minX, maxX, minZ, maxZ] of walls) {
      const res = pushCircleOutOfAabb(lx, lz, lr, minX, maxX, minZ, maxZ);
      if (res.x !== lx || res.z !== lz) {
        lx = res.x;
        lz = res.z;
        changed = true;
      }
    }
    if (changed) {
      const world = chaletLocalToWorld(lx, lz, c);
      outX = world.x;
      outZ = world.z;
    }
  }
  return { x: outX, z: outZ };
}

export function isOnWoodPier(x: number, z: number): boolean {
  const pdx = PIER_SPEC.endX - PIER_SPEC.startX;
  const pdz = PIER_SPEC.endZ - PIER_SPEC.startZ;
  const plenSq = pdx * pdx + pdz * pdz;
  const pt = ((x - PIER_SPEC.startX) * pdx + (z - PIER_SPEC.startZ) * pdz) / plenSq;
  if (pt < 0 || pt > 1.02) return false;
  const px = PIER_SPEC.startX + pdx * pt;
  const pz = PIER_SPEC.startZ + pdz * pt;
  return Math.hypot(x - px, z - pz) <= PIER_SPEC.width * 0.52;
}

export function getTerrainNormal(x: number, z: number, eps = 0.65): { x: number; y: number; z: number } {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function getTerrainSlope(x: number, z: number): number {
  const n = getTerrainNormal(x, z);
  return 1.0 - n.y; // 0 = flat, 1 = vertical cliff
}

export function isInWater(x: number, z: number): boolean {
  if (isOnWoodPier(x, z)) return false;
  const h = getTerrainHeight(x, z);
  if (h < WATER_LEVEL - 0.08) return true;
  if (getOeschinenseeDepthFactor(x, z) > 0.2 && h < OESCHI_LEVEL - 0.08) return true;
  return false;
}

export function getBiomeAt(x: number, z: number): BiomeType {
  const h = getTerrainHeight(x, z);
  const slope = getTerrainSlope(x, z);
  if (h < WATER_LEVEL - 0.08) return 'water';
  if (getOeschinenseeDepthFactor(x, z) > 0.2 && h < OESCHI_LEVEL - 0.08) return 'water';
  if (h < WATER_LEVEL + 0.95) return 'shore';
  if (getTrailDistance(x, z) < 1.9 && slope < 0.3) return 'trail';

  const snowNoise = fbm(x * 0.035, z * 0.035, 2) * 5.2;
  const snowLine = 42 + snowNoise + slope * 34;
  if (h > snowLine && slope < 0.54) return 'snow';
  if (slope > 0.28 || h > 36 + snowNoise) return 'rock';

  const forestNoise = fbm(x * 0.022 + 12.1, z * 0.022 - 8.4, 2);
  if (h > 10.5 && h < 34 && forestNoise > -0.05 && slope < 0.27) return 'forest';
  return 'meadow';
}

export function worldYToAltitudeMeters(y: number): number {
  return Math.round(BASE_ALTITUDE_M + Math.max(-8, y) * METERS_PER_UNIT_Y);
}

/** Static circular collision bounds for non-enterable buildings (chalets use wall-segment collision) */
export function getStaticColliders(): ColliderCircle[] {
  return [
    {
      x: CHAPEL_SITE.x,
      z: CHAPEL_SITE.z,
      radius: CHAPEL_SITE.radius * 0.85,
      label: 'alpenkapelle',
    },
  ];
}

import { createSeededRng } from './simplexNoise';

export interface ErosionParams {
  droplets: number; // e.g., 50_000 .. 120_000
  inertia: number; // 0..1 (direction smoothing)
  sedimentCapacityFactor: number; // multiplier for sediment carrying capacity
  minSedimentCapacity: number; // floor so flat valleys don't divide to zero
  erodeSpeed: number; // fraction of capacity deficit eroded per step
  depositSpeed: number; // fraction of excess sediment deposited per step
  evaporateSpeed: number; // water evaporation rate per step
  gravity: number; // downward acceleration affecting droplet speed
  brushRadius: number; // circular erosion brush radius in grid cells (1..8)
  maxDropletLifetime: number; // max steps per rain droplet
  initialWater: number;
  initialSpeed: number;
  seed: number;
}

export const DEFAULT_EROSION_PARAMS: ErosionParams = {
  droplets: 95000,
  inertia: 0.06,
  sedimentCapacityFactor: 4.6,
  minSedimentCapacity: 0.015,
  erodeSpeed: 0.34,
  depositSpeed: 0.32,
  evaporateSpeed: 0.018,
  gravity: 4.5,
  brushRadius: 3,
  maxDropletLifetime: 42,
  initialWater: 1.0,
  initialSpeed: 1.0,
  seed: 1337,
};

export interface ErosionBrush {
  size: number;
  radius: number;
  /** Flattened index offsets per cell? Instead store relative dx, dz & normalized weight for fast zero-GC iteration */
  offsetsX: Int32Array;
  offsetsZ: Int32Array;
  weights: Float32Array;
  count: number;
}

export interface ErosionResult {
  size: number;
  heightmap: Float32Array; // eroded world-space heightmap
  heightmap16: Uint16Array; // normalized 16-bit heightmap (0..65535) for compact GPU textures
  flowDataRgba: Uint8Array; // RGBA data map: R=water flow, G=sediment deposit, B=erosion depth, A=255
  minHeight: number;
  maxHeight: number;
  maxFlow: number;
  maxSediment: number;
  maxErosion: number;
  dropletsSimulated: number;
  durationMs: number;
}

/** Precompute circular erosion brush kernel with linear radial falloff normalized to sum = 1 */
export function createErosionBrush(size: number, radius: number): ErosionBrush {
  const r = Math.max(1, Math.min(8, Math.round(radius)));
  const tempX: number[] = [];
  const tempZ: number[] = [];
  const tempW: number[] = [];
  let weightSum = 0;

  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const dist = Math.hypot(dx, dz);
      if (dist <= r) {
        const w = Math.max(0.0001, r - dist);
        tempX.push(dx);
        tempZ.push(dz);
        tempW.push(w);
        weightSum += w;
      }
    }
  }

  const count = tempX.length;
  const offsetsX = new Int32Array(count);
  const offsetsZ = new Int32Array(count);
  const weights = new Float32Array(count);
  const invSum = weightSum > 0 ? 1 / weightSum : 1;

  for (let i = 0; i < count; i++) {
    offsetsX[i] = tempX[i];
    offsetsZ[i] = tempZ[i];
    weights[i] = tempW[i] * invSum;
  }

  return { size, radius: r, offsetsX, offsetsZ, weights, count };
}

/** Bilinear height & gradient lookup at continuous grid coordinates (posX, posZ) */
function sampleHeightAndGradient(
  heightmap: Float32Array,
  size: number,
  posX: number,
  posZ: number,
): { height: number; gradX: number; gradZ: number } {
  const coordX = Math.floor(posX);
  const coordZ = Math.floor(posZ);
  const x = posX - coordX;
  const z = posZ - coordZ;

  const idxNW = coordZ * size + coordX;
  const hNW = heightmap[idxNW];
  const hNE = heightmap[idxNW + 1];
  const hSW = heightmap[idxNW + size];
  const hSE = heightmap[idxNW + size + 1];

  const gradX = (hNE - hNW) * (1 - z) + (hSE - hSW) * z;
  const gradZ = (hSW - hNW) * (1 - x) + (hSE - hNE) * x;
  const height =
    hNW * (1 - x) * (1 - z) +
    hNE * x * (1 - z) +
    hSW * (1 - x) * z +
    hSE * x * z;

  return { height, gradX, gradZ };
}

/** Pack eroded float heights into an unsigned 16-bit normalized heightmap (0..65535) */
export function packHeightmap16(
  heightmap: Float32Array,
): { heightmap16: Uint16Array; minHeight: number; maxHeight: number } {
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  for (let i = 0; i < heightmap.length; i++) {
    const h = heightmap[i];
    if (h < minHeight) minHeight = h;
    if (h > maxHeight) maxHeight = h;
  }
  const range = Math.max(1e-5, maxHeight - minHeight);
  const invRange = 65535 / range;
  const heightmap16 = new Uint16Array(heightmap.length);
  for (let i = 0; i < heightmap.length; i++) {
    heightmap16[i] = Math.max(0, Math.min(65535, Math.round((heightmap[i] - minHeight) * invRange)));
  }
  return { heightmap16, minHeight, maxHeight };
}

/**
 * Particle-based hydraulic erosion simulator (Sebastian Lague / Hans Beyer style).
 * Mutates a copy of `baseHeightmap` and records water flow, deposited sediment, and eroded channels.
 */
export function runHydraulicErosion(
  baseHeightmap: Float32Array,
  size: number,
  params: ErosionParams,
  onProgress?: (progress: number) => void,
): ErosionResult {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const heightmap = new Float32Array(baseHeightmap);
  const count = size * size;

  const flowAccum = new Float32Array(count);
  const sedimentAccum = new Float32Array(count);
  const erosionAccum = new Float32Array(count);

  const brush = createErosionBrush(size, params.brushRadius);
  const rng = createSeededRng(params.seed ^ 0x51f15e);

  const totalDroplets = Math.max(1, Math.floor(params.droplets));
  const inertia = Math.max(0, Math.min(0.99, params.inertia));
  const capacityFactor = Math.max(0.1, params.sedimentCapacityFactor);
  const minCapacity = Math.max(0.0001, params.minSedimentCapacity);
  const erodeSpeed = Math.max(0.01, Math.min(1, params.erodeSpeed));
  const depositSpeed = Math.max(0.01, Math.min(1, params.depositSpeed));
  const evaporateSpeed = Math.max(0.001, Math.min(0.5, params.evaporateSpeed));
  const gravity = Math.max(0.1, params.gravity);
  const maxLife = Math.max(4, Math.min(120, Math.floor(params.maxDropletLifetime)));

  const progressInterval = Math.max(1000, Math.floor(totalDroplets / 20));
  const maxCoord = size - 2;

  for (let d = 0; d < totalDroplets; d++) {
    let posX = 1 + rng() * (size - 3);
    let posZ = 1 + rng() * (size - 3);
    let dirX = 0;
    let dirZ = 0;
    let speed = params.initialSpeed;
    let water = params.initialWater;
    let sediment = 0;

    for (let step = 0; step < maxLife; step++) {
      const nodeX = Math.floor(posX);
      const nodeZ = Math.floor(posZ);
      if (nodeX < 0 || nodeX >= maxCoord || nodeZ < 0 || nodeZ >= maxCoord) break;

      const dropletIdx = nodeZ * size + nodeX;
      const cellOffsetX = posX - nodeX;
      const cellOffsetZ = posZ - nodeZ;

      const hg = sampleHeightAndGradient(heightmap, size, posX, posZ);

      // Update direction with inertia blended toward downhill gradient
      dirX = dirX * inertia - hg.gradX * (1 - inertia);
      dirZ = dirZ * inertia - hg.gradZ * (1 - inertia);

      const len = Math.hypot(dirX, dirZ);
      if (len < 1e-6) {
        const a = rng() * Math.PI * 2;
        dirX = Math.cos(a);
        dirZ = Math.sin(a);
      } else {
        dirX /= len;
        dirZ /= len;
      }

      posX += dirX;
      posZ += dirZ;

      if (posX < 1 || posX >= size - 2 || posZ < 1 || posZ >= size - 2) break;

      // Record water flow footprint across bilinear neighbors
      const wNW = (1 - cellOffsetX) * (1 - cellOffsetZ) * water;
      const wNE = cellOffsetX * (1 - cellOffsetZ) * water;
      const wSW = (1 - cellOffsetX) * cellOffsetZ * water;
      const wSE = cellOffsetX * cellOffsetZ * water;
      flowAccum[dropletIdx] += wNW;
      flowAccum[dropletIdx + 1] += wNE;
      flowAccum[dropletIdx + size] += wSW;
      flowAccum[dropletIdx + size + 1] += wSE;

      const newH = sampleHeightAndGradient(heightmap, size, posX, posZ).height;
      const deltaHeight = newH - hg.height;

      // Calculate carrying capacity proportional to downhill slope, speed, and remaining water
      const sedimentCapacity = Math.max(-deltaHeight * speed * water * capacityFactor, minCapacity);

      if (sediment > sedimentCapacity || deltaHeight > 0) {
        // Deposit excess sediment (or fill upward pit gently)
        const amountToDeposit =
          deltaHeight > 0
            ? Math.min(deltaHeight, sediment)
            : (sediment - sedimentCapacity) * depositSpeed;
        sediment -= amountToDeposit;

        const dNW = amountToDeposit * (1 - cellOffsetX) * (1 - cellOffsetZ);
        const dNE = amountToDeposit * cellOffsetX * (1 - cellOffsetZ);
        const dSW = amountToDeposit * (1 - cellOffsetX) * cellOffsetZ;
        const dSE = amountToDeposit * cellOffsetX * cellOffsetZ;

        heightmap[dropletIdx] += dNW;
        heightmap[dropletIdx + 1] += dNE;
        heightmap[dropletIdx + size] += dSW;
        heightmap[dropletIdx + size + 1] += dSE;

        sedimentAccum[dropletIdx] += dNW;
        sedimentAccum[dropletIdx + 1] += dNE;
        sedimentAccum[dropletIdx + size] += dSW;
        sedimentAccum[dropletIdx + size + 1] += dSE;
      } else {
        // Erode along the precomputed circular erosion brush without carving pits deeper than deltaHeight
        const amountToErode = Math.min((sedimentCapacity - sediment) * erodeSpeed, -deltaHeight);
        if (amountToErode > 0) {
          let erodedTotal = 0;
          for (let b = 0; b < brush.count; b++) {
            const bx = nodeX + brush.offsetsX[b];
            const bz = nodeZ + brush.offsetsZ[b];
            if (bx < 0 || bx >= size || bz < 0 || bz >= size) continue;
            const bIdx = bz * size + bx;
            const weighedErode = amountToErode * brush.weights[b];
            const deltaSed = Math.min(weighedErode, Math.max(0, heightmap[bIdx] + 12));
            heightmap[bIdx] -= deltaSed;
            erosionAccum[bIdx] += deltaSed;
            erodedTotal += deltaSed;
          }
          sediment += erodedTotal;
        }
      }

      // Accelerate downhill under gravity and evaporate water
      const speedSq = speed * speed + deltaHeight * gravity;
      speed = Math.sqrt(Math.max(0.05, speedSq));
      water *= 1 - evaporateSpeed;
      if (water < 0.01) break;
    }

    if (onProgress && d > 0 && d % progressInterval === 0) {
      onProgress(d / totalDroplets);
    }
  }

  // Normalize flow/sediment/erosion maps cleanly into an RGBA Uint8Array data texture
  let maxFlow = 0;
  let maxSediment = 0;
  let maxErosion = 0;
  for (let i = 0; i < count; i++) {
    if (flowAccum[i] > maxFlow) maxFlow = flowAccum[i];
    if (sedimentAccum[i] > maxSediment) maxSediment = sedimentAccum[i];
    if (erosionAccum[i] > maxErosion) maxErosion = erosionAccum[i];
  }

  const flowDataRgba = new Uint8Array(count * 4);
  const flowLogDenom = Math.log1p(Math.max(1e-5, maxFlow));
  const sedLogDenom = Math.log1p(Math.max(1e-5, maxSediment));
  const eroLogDenom = Math.log1p(Math.max(1e-5, maxErosion));

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    // Logarithmic tone curve emphasizes braided alpine streams & valleys clearly for downstream shaders
    const fVal = Math.min(1, Math.pow(Math.log1p(flowAccum[i]) / flowLogDenom, 0.85));
    const sVal = Math.min(1, Math.pow(Math.log1p(sedimentAccum[i]) / sedLogDenom, 0.72));
    const eVal = Math.min(1, Math.pow(Math.log1p(erosionAccum[i]) / eroLogDenom, 0.78));

    flowDataRgba[o] = Math.round(fVal * 255); // R: water flow / riverbed channel
    flowDataRgba[o + 1] = Math.round(sVal * 255); // G: deposited fertile sediment
    flowDataRgba[o + 2] = Math.round(eVal * 255); // B: carved erosion depth
    flowDataRgba[o + 3] = 255;
  }

  const { heightmap16, minHeight, maxHeight } = packHeightmap16(heightmap);
  const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (onProgress) onProgress(1);

  return {
    size,
    heightmap,
    heightmap16,
    flowDataRgba,
    minHeight,
    maxHeight,
    maxFlow,
    maxSediment,
    maxErosion,
    dropletsSimulated: totalDroplets,
    durationMs: Math.round(endTime - startTime),
  };
}

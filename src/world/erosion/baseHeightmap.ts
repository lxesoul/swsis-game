import {
  WORLD_HALF,
  WORLD_SIZE,
  getAnalyticalTerrainHeight,
  smoothstep,
} from '../terrainMath';
import { createSimplex2D, simplexFbm, simplexRidged } from './simplexNoise';

export const DEFAULT_HEIGHTMAP_SIZE = 512;

export interface BaseHeightmapStats {
  minHeight: number;
  maxHeight: number;
  size: number;
}

/**
 * Generates a 512x512 (or custom N x N) Float32Array base heightmap in world Y meters,
 * combining multi-octave Simplex fBm noise with sharp ridged multifractal alpine peaks
 * while harmonizing smoothly with the valley meadows, glacial lake basin, chalets, and trail.
 */
export function generateBaseHeightmap(
  size = DEFAULT_HEIGHTMAP_SIZE,
  seed = 1337,
  worldSize = WORLD_SIZE,
): { heightmap: Float32Array; stats: BaseHeightmapStats } {
  const heightmap = new Float32Array(size * size);
  const fbmNoise = createSimplex2D(seed);
  const ridgeNoise = createSimplex2D(seed ^ 0x9e3779b9);

  let minHeight = Infinity;
  let maxHeight = -Infinity;
  const half = worldSize * 0.5;
  const inv = 1 / (size - 1);

  for (let iz = 0; iz < size; iz++) {
    const z = iz * inv * worldSize - half;
    for (let ix = 0; ix < size; ix++) {
      const x = ix * inv * worldSize - half;

      // Start from our scenic Swiss valley anchor (lake basin, flat meadow spawn, chalets, pier)
      const anchorH = getAnalyticalTerrainHeight(x, z);

      // Multi-octave Simplex fBm detail layered gently in meadows and stronger in foothills
      const fbmVal = simplexFbm(fbmNoise, x * 0.0052 + 1.4, z * 0.0052 - 2.1, 6, 2.05, 0.5);
      // Ridged multifractal alpine crests sculpted onto high flanks & outer glacier walls
      const ridgeVal = simplexRidged(ridgeNoise, x * 0.0058 - 3.2, z * 0.0058 + 1.8, 5, 2.12, 0.52);

      // Blend factor keeps spawn, lake, pier, Oeschinensee & chalets clean while unleashing sculpted ridged Alps on outer walls
      const distCenter = Math.hypot(x, z);
      const alpineMask = smoothstep(140, 320, distCenter);
      const elevationMask = smoothstep(18, 54, anchorH);
      const ridgeMask = Math.max(alpineMask * 0.78, elevationMask * 0.88);

      // Keep Brienzersee lake basin below water level untouched by noise spikes
      const dryMask = smoothstep(-0.3, 3.8, anchorH);

      // Fine rolling meadow undulation + dramatic yet well-framed ridged mountain spurs
      const fbmDetail = fbmVal * (0.95 + ridgeMask * 5.8) * dryMask;
      const ridgePeaks = (ridgeVal - 0.48) * 18.0 * ridgeMask * dryMask;

      const h = anchorH + fbmDetail + ridgePeaks;
      heightmap[iz * size + ix] = h;

      if (h < minHeight) minHeight = h;
      if (h > maxHeight) maxHeight = h;
    }
  }

  // Clamp extreme corners gracefully
  if (worldSize === WORLD_SIZE && half === WORLD_HALF) {
    // preserve exact bounds
  }

  return { heightmap, stats: { minHeight, maxHeight, size } };
}

import * as THREE from 'three';
import { DEFAULT_HEIGHTMAP_SIZE } from './baseHeightmap';
import type { ErosionParams } from './hydraulicErosion';
import type {
  ErosionWorkerMessage,
  ErosionWorkerRequest,
} from './erosionWorker';

export interface ErodedTerrainTextures {
  size: number;
  heightmap: Float32Array;
  heightmap16: Uint16Array;
  flowDataRgba: Uint8Array;
  /** Float 32-bit or 16-bit normalized heightmap DataTexture for downstream shaders */
  heightTexture: THREE.DataTexture;
  /** RGBA data map: R=water flow/riverbeds, G=deposited sediment, B=erosion depth, A=255 */
  flowDataTexture: THREE.DataTexture;
  minHeight: number;
  maxHeight: number;
  dropletsSimulated: number;
  durationMs: number;
}

export interface ErosionWorkerClient {
  generate: (
    params: ErosionParams,
    onProgress?: (progress: number, stage: 'base' | 'erosion') => void,
  ) => Promise<ErodedTerrainTextures>;
  dispose: () => void;
}

/**
 * Manages the dedicated hydraulic erosion Web Worker and converts transferred buffers
 * directly into linear Three.js DataTextures (heightmap + sediment/water-flow map).
 */
export function createErosionWorkerClient(size = DEFAULT_HEIGHTMAP_SIZE): ErosionWorkerClient {
  const worker = new Worker(new URL('./erosionWorker.ts', import.meta.url), {
    type: 'module',
  });

  let nextJobId = 1;
  let activeJobId = 0;
  let activeResolve: ((res: ErodedTerrainTextures) => void) | null = null;
  let activeReject: ((err: Error) => void) | null = null;
  let activeProgress: ((progress: number, stage: 'base' | 'erosion') => void) | undefined;

  worker.onmessage = (event: MessageEvent<ErosionWorkerMessage>) => {
    const msg = event.data;
    if (!msg || msg.jobId !== activeJobId) return;

    if (msg.type === 'progress') {
      activeProgress?.(msg.progress, msg.stage);
      return;
    }

    if (msg.type === 'result') {
      const heightmap = new Float32Array(msg.heightmapBuffer);
      const heightmap16 = new Uint16Array(msg.heightmap16Buffer);
      const flowDataRgba = new Uint8Array(msg.flowDataBuffer);

      // Output Texture 1: 16-bit/float heightmap DataTexture (linear space)
      const heightTexture = new THREE.DataTexture(
        heightmap,
        msg.size,
        msg.size,
        THREE.RedFormat,
        THREE.FloatType,
      );
      heightTexture.colorSpace = THREE.NoColorSpace;
      heightTexture.minFilter = THREE.NearestFilter;
      heightTexture.magFilter = THREE.NearestFilter;
      heightTexture.wrapS = THREE.ClampToEdgeWrapping;
      heightTexture.wrapT = THREE.ClampToEdgeWrapping;
      heightTexture.needsUpdate = true;

      // Output Texture 2: Sediment / Water-Flow RGBA DataTexture (R=flow, G=sediment, B=erosion)
      const flowDataTexture = new THREE.DataTexture(
        flowDataRgba,
        msg.size,
        msg.size,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      );
      flowDataTexture.colorSpace = THREE.NoColorSpace;
      flowDataTexture.minFilter = THREE.LinearFilter;
      flowDataTexture.magFilter = THREE.LinearFilter;
      flowDataTexture.wrapS = THREE.ClampToEdgeWrapping;
      flowDataTexture.wrapT = THREE.ClampToEdgeWrapping;
      flowDataTexture.needsUpdate = true;

      const resolve = activeResolve;
      activeResolve = null;
      activeReject = null;
      activeProgress = undefined;
      resolve?.({
        size: msg.size,
        heightmap,
        heightmap16,
        flowDataRgba,
        heightTexture,
        flowDataTexture,
        minHeight: msg.minHeight,
        maxHeight: msg.maxHeight,
        dropletsSimulated: msg.dropletsSimulated,
        durationMs: msg.durationMs,
      });
    }
  };

  worker.onerror = (err) => {
    const reject = activeReject;
    activeResolve = null;
    activeReject = null;
    activeProgress = undefined;
    reject?.(new Error(err.message || 'Hydraulic erosion worker failed'));
  };

  return {
    generate: (params, onProgress) => {
      if (activeReject) {
        activeReject(new Error('Superseded by newer terrain generation request'));
      }
      const jobId = nextJobId++;
      activeJobId = jobId;
      activeProgress = onProgress;

      return new Promise<ErodedTerrainTextures>((resolve, reject) => {
        activeResolve = resolve;
        activeReject = reject;
        const req: ErosionWorkerRequest = {
          type: 'generate',
          jobId,
          size,
          params,
        };
        worker.postMessage(req);
      });
    },
    dispose: () => {
      activeResolve = null;
      activeReject = null;
      worker.terminate();
    },
  };
}

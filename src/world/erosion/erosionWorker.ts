/// <reference lib="webworker" />
import { DEFAULT_HEIGHTMAP_SIZE, generateBaseHeightmap } from './baseHeightmap';
import { runHydraulicErosion, type ErosionParams } from './hydraulicErosion';

export interface ErosionWorkerRequest {
  type: 'generate';
  jobId: number;
  size?: number;
  params: ErosionParams;
}

export interface ErosionWorkerProgress {
  type: 'progress';
  jobId: number;
  stage: 'base' | 'erosion';
  progress: number; // 0..1
}

export interface ErosionWorkerResult {
  type: 'result';
  jobId: number;
  size: number;
  heightmapBuffer: ArrayBuffer;
  heightmap16Buffer: ArrayBuffer;
  flowDataBuffer: ArrayBuffer;
  minHeight: number;
  maxHeight: number;
  maxFlow: number;
  maxSediment: number;
  maxErosion: number;
  dropletsSimulated: number;
  durationMs: number;
}

export type ErosionWorkerMessage = ErosionWorkerProgress | ErosionWorkerResult;

self.onmessage = (event: MessageEvent<ErosionWorkerRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'generate') return;

  const size = msg.size ?? DEFAULT_HEIGHTMAP_SIZE;
  const { jobId, params } = msg;

  // Stage 1: Generate 512x512 Float32Array base heightmap (Simplex fBm + ridged multifractal peaks)
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({
    type: 'progress',
    jobId,
    stage: 'base',
    progress: 0.08,
  } satisfies ErosionWorkerProgress);

  const { heightmap: baseHeightmap } = generateBaseHeightmap(size, params.seed);

  (self as unknown as DedicatedWorkerGlobalScope).postMessage({
    type: 'progress',
    jobId,
    stage: 'erosion',
    progress: 0.16,
  } satisfies ErosionWorkerProgress);

  // Stage 2: Particle-based hydraulic erosion (50,000+ droplets) off main thread
  let lastReported = 0;
  const result = runHydraulicErosion(baseHeightmap, size, params, (p) => {
    const mapped = 0.16 + p * 0.84;
    if (mapped - lastReported >= 0.05 || p >= 1) {
      lastReported = mapped;
      (self as unknown as DedicatedWorkerGlobalScope).postMessage({
        type: 'progress',
        jobId,
        stage: 'erosion',
        progress: mapped,
      } satisfies ErosionWorkerProgress);
    }
  });

  // Zero-copy transfer of Float32 heightmap, 16-bit heightmap, and RGBA flow/sediment data map
  const heightmapBuffer = result.heightmap.buffer as ArrayBuffer;
  const heightmap16Buffer = result.heightmap16.buffer as ArrayBuffer;
  const flowDataBuffer = result.flowDataRgba.buffer as ArrayBuffer;

  const payload: ErosionWorkerResult = {
    type: 'result',
    jobId,
    size: result.size,
    heightmapBuffer,
    heightmap16Buffer,
    flowDataBuffer,
    minHeight: result.minHeight,
    maxHeight: result.maxHeight,
    maxFlow: result.maxFlow,
    maxSediment: result.maxSediment,
    maxErosion: result.maxErosion,
    dropletsSimulated: result.dropletsSimulated,
    durationMs: result.durationMs,
  };

  (self as unknown as DedicatedWorkerGlobalScope).postMessage(payload, [
    heightmapBuffer,
    heightmap16Buffer,
    flowDataBuffer,
  ]);
};

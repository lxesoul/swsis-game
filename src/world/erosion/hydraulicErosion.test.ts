import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimplex2D, simplexFbm, simplexRidged } from './simplexNoise';
import { generateBaseHeightmap } from './baseHeightmap';
import {
  DEFAULT_EROSION_PARAMS,
  createErosionBrush,
  packHeightmap16,
  runHydraulicErosion,
} from './hydraulicErosion';

test('2D Simplex noise, fBm, and ridged multifractal are deterministic and bounded', () => {
  const n1 = createSimplex2D(42);
  const n2 = createSimplex2D(42);
  for (let i = 0; i < 20; i++) {
    const x = i * 0.37 - 3.1;
    const y = i * 0.53 + 1.2;
    assert.equal(n1(x, y), n2(x, y));
    const f = simplexFbm(n1, x, y, 5);
    const r = simplexRidged(n1, x, y, 4);
    assert.ok(f >= -1.2 && f <= 1.2, `fBm out of range: ${f}`);
    assert.ok(r >= 0 && r <= 1, `ridged out of [0,1]: ${r}`);
  }
});

test('precomputed circular erosion brush weights sum to 1', () => {
  const brush = createErosionBrush(128, 3);
  assert.ok(brush.count > 20, 'radius 3 circular brush should cover multiple cells');
  let sum = 0;
  for (let i = 0; i < brush.count; i++) {
    sum += brush.weights[i];
    assert.ok(Math.hypot(brush.offsetsX[i], brush.offsetsZ[i]) <= 3.001);
  }
  assert.ok(Math.abs(sum - 1.0) < 1e-4, `brush weights should normalize to 1, got ${sum}`);
});

test('base heightmap produces finite terrain elevations with mountain relief', () => {
  const { heightmap, stats } = generateBaseHeightmap(64, 1337);
  assert.equal(heightmap.length, 64 * 64);
  assert.ok(Number.isFinite(stats.minHeight) && Number.isFinite(stats.maxHeight));
  assert.ok(stats.maxHeight - stats.minHeight > 40, 'alpine terrain should span strong relief');
});

test('particle hydraulic erosion records non-zero flow, sediment, and erosion without NaN', () => {
  const { heightmap: base } = generateBaseHeightmap(64, 1337);
  const result = runHydraulicErosion(base, 64, {
    ...DEFAULT_EROSION_PARAMS,
    droplets: 3500,
    brushRadius: 2,
  });

  assert.equal(result.heightmap.length, 64 * 64);
  assert.equal(result.heightmap16.length, 64 * 64);
  assert.equal(result.flowDataRgba.length, 64 * 64 * 4);
  assert.ok(result.maxFlow > 0, 'water flow must accumulate');
  assert.ok(result.maxSediment > 0, 'sediment deposition must occur');
  assert.ok(result.maxErosion > 0, 'erosion carving must occur');

  let changedCells = 0;
  for (let i = 0; i < base.length; i++) {
    assert.equal(Number.isFinite(result.heightmap[i]), true);
    if (Math.abs(result.heightmap[i] - base[i]) > 1e-5) changedCells++;
  }
  assert.ok(changedCells > 100, `expected erosion to modify terrain, changed=${changedCells}`);
});

test('16-bit heightmap packing spans 0..65535 accurately', () => {
  const arr = new Float32Array([-10, 0, 15, 40]);
  const packed = packHeightmap16(arr);
  assert.equal(packed.heightmap16[0], 0);
  assert.equal(packed.heightmap16[3], 65535);
  assert.ok(packed.heightmap16[1] > 12000 && packed.heightmap16[1] < 14000);
});

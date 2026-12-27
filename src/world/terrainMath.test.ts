import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALPINE_PEAKS,
  PLAYER_SPAWN,
  WATER_LEVEL,
  getBiomeAt,
  getLakeDepthFactor,
  getTerrainHeight,
  getTerrainSlope,
  getWalkableHeight,
  isInWater,
  worldYToAltitudeMeters,
} from './terrainMath';

test('terrain height is deterministic and finite across the world', () => {
  const samplePoints = [
    [0, 0],
    [PLAYER_SPAWN.x, PLAYER_SPAWN.z],
    [-30, -12],
    [56, 18],
    [200, -180],
    [-220, 120],
  ];
  for (const [x, z] of samplePoints) {
    const h1 = getTerrainHeight(x, z);
    const h2 = getTerrainHeight(x, z);
    assert.equal(Number.isFinite(h1), true, `height at (${x},${z}) must be finite`);
    assert.equal(h1, h2, `height at (${x},${z}) must be deterministic`);
  }
});

test('player spawns on dry, gently sloped meadow trail', () => {
  const h = getTerrainHeight(PLAYER_SPAWN.x, PLAYER_SPAWN.z);
  const slope = getTerrainSlope(PLAYER_SPAWN.x, PLAYER_SPAWN.z);
  assert.ok(h > WATER_LEVEL + 2.0, `spawn height ${h} should be dry above water`);
  assert.ok(slope < 0.22, `spawn slope ${slope} should be gentle and walkable`);
  assert.equal(isInWater(PLAYER_SPAWN.x, PLAYER_SPAWN.z), false);
});

test('glacial lake basin is submerged below water level', () => {
  const centerDepth = getLakeDepthFactor(-30, -12);
  const centerY = getTerrainHeight(-30, -12);
  assert.ok(centerDepth > 4.0, 'lake center should have deep basin');
  assert.ok(centerY < WATER_LEVEL - 2.0, `lake center y=${centerY} must be below WATER_LEVEL`);
  assert.equal(getBiomeAt(-30, -12), 'water');
  assert.equal(isInWater(-30, -12), true);
});

test('hero snow-capped alpine peaks rise sharply above the snow line', () => {
  const weisshorn = ALPINE_PEAKS[0];
  const peakY = getTerrainHeight(weisshorn.x, weisshorn.z);
  assert.ok(peakY > 95, `Weisshorn peak y=${peakY} should soar high above the valley`);
  assert.ok(worldYToAltitudeMeters(peakY) > 2500, 'peak altitude should exceed 2,500m');
});

test('walkable pier height sits above lake surface', () => {
  const midPierX = -18;
  const midPierZ = 18;
  const walkableY = getWalkableHeight(midPierX, midPierZ);
  assert.ok(walkableY > WATER_LEVEL + 0.7, 'pier deck must sit safely above water');
});

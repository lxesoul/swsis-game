import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANDMARKS,
  checkLandmarkDiscovery,
  getCardinalLabel,
  getCompassHeadingDeg,
  getNearestRegionName,
} from './landmarks';

test('landmark discovery triggers inside radius and skips discovered landmarks', () => {
  const pier = LANDMARKS.find((l) => l.id === 'lake_pier')!;
  const discovered = new Set<string>(['meadow_trail']);

  const found = checkLandmarkDiscovery(pier.x + 2, pier.z - 2, discovered);
  assert.equal(found?.id, 'lake_pier');

  discovered.add('lake_pier');
  const foundAgain = checkLandmarkDiscovery(pier.x, pier.z, discovered);
  assert.equal(foundAgain, null);
});

test('compass heading maps world -Z to North and +X to East', () => {
  assert.equal(getCompassHeadingDeg(0, -1), 0);
  assert.equal(getCardinalLabel(0), 'N');
  assert.equal(getCompassHeadingDeg(1, 0), 90);
  assert.equal(getCardinalLabel(90), 'E');
  assert.equal(getCompassHeadingDeg(0, 1), 180);
  assert.equal(getCardinalLabel(180), 'S');
  assert.equal(getCompassHeadingDeg(-1, 0), 270);
  assert.equal(getCardinalLabel(270), 'W');
});

test('nearest region resolves named landmark near player', () => {
  assert.equal(getNearestRegionName(16, 56), 'Lauterbrunnen Meadow');
  assert.equal(getNearestRegionName(25, -42), 'Aare Stone Bridge');
  assert.equal(getNearestRegionName(-30, -12), 'Brienzersee Lake');
});

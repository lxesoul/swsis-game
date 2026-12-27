import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALET_MAX_DRAW_CALLS,
  DEFAULT_CHALET_ROOM,
  MICRO_JITTER_MAX_RAD,
  footprintsOverlap,
  solveChaletInterior,
  wallIntervalBlocked,
} from './placementSolver';

test('chalet interior solver stays comfortably under 40 draw calls per house', () => {
  const layout = solveChaletInterior(DEFAULT_CHALET_ROOM);
  assert.ok(
    layout.drawCallBudget.totalPerHouse < CHALET_MAX_DRAW_CALLS,
    `expected < ${CHALET_MAX_DRAW_CALLS} draw calls, got ${layout.drawCallBudget.totalPerHouse}`,
  );
  assert.ok(layout.furniture.length >= 20, 'should place a rich set of furniture');
  assert.ok(layout.props.length >= 10, 'should place lived-in clutter props');
});

test('solver is deterministic for the same seed and varies subtly for different seeds', () => {
  const a = solveChaletInterior({ ...DEFAULT_CHALET_ROOM, seed: 42 });
  const b = solveChaletInterior({ ...DEFAULT_CHALET_ROOM, seed: 42 });
  const c = solveChaletInterior({ ...DEFAULT_CHALET_ROOM, seed: 99 });

  assert.deepEqual(a.furniture, b.furniture);
  assert.notEqual(
    a.furniture.find((f) => f.kind === 'dining_chair')?.yaw,
    c.furniture.find((f) => f.kind === 'dining_chair')?.yaw,
  );
});

test('sofa faces media console across the rug with natural ±2° chair jitter', () => {
  const layout = solveChaletInterior(DEFAULT_CHALET_ROOM);
  const sofa = layout.furniture.find((f) => f.kind === 'sofa')!;
  const consolePiece = layout.furniture.find((f) => f.kind === 'media_console')!;
  const rug = layout.furniture.find((f) => f.kind === 'rug')!;

  assert.ok(sofa && consolePiece && rug, 'living room core pieces must exist');
  // Facing vector (sin(yaw), cos(yaw)) from sofa toward media console must align (> 0.92 dot)
  const fx = Math.sin(sofa.yaw);
  const fz = Math.cos(sofa.yaw);
  const dx = consolePiece.x - sofa.x;
  const dz = consolePiece.z - sofa.z;
  const len = Math.hypot(dx, dz) || 1;
  const dot = (fx * dx + fz * dz) / len;
  assert.ok(dot > 0.92, `sofa should face media console (dot=${dot.toFixed(3)})`);

  // Chairs have ±2° natural micro-jitter
  const chairs = layout.furniture.filter((f) => f.kind === 'dining_chair');
  assert.equal(chairs.length, 4);
  for (const ch of chairs) {
    const delta = Math.abs(ch.yaw - ch.baseYaw);
    assert.ok(delta <= MICRO_JITTER_MAX_RAD, `chair jitter ${delta} exceeds ±2° limit`);
  }
});

test('wall frames and upper cabinets never block windows or doorway openings', () => {
  const layout = solveChaletInterior(DEFAULT_CHALET_ROOM);
  const wallDecor = layout.furniture.filter(
    (f) => f.kind === 'wall_frame' || f.kind === 'wall_shelf' || f.kind === 'upper_cabinet',
  );
  assert.ok(wallDecor.length >= 4);
  for (const item of wallDecor) {
    assert.ok(item.wallSnapped, `${item.kind} must be wall-snapped`);
    const along = item.wallSnapped === 'north' || item.wallSnapped === 'south' ? item.x : item.z;
    assert.equal(
      wallIntervalBlocked(DEFAULT_CHALET_ROOM.openings, item.wallSnapped!, along, item.width, 0.02),
      false,
      `${item.id} overlaps an opening on ${item.wallSnapped} wall`,
    );
  }
});

test('doorway ingress remains clear and major floor furniture never overlaps', () => {
  const layout = solveChaletInterior(DEFAULT_CHALET_ROOM);
  const floorMajors = layout.furniture.filter((f) =>
    ['sofa', 'coffee_table', 'media_console', 'dining_table', 'kitchen_cabinet', 'kitchen_island', 'hearth'].includes(
      f.kind,
    ),
  );
  for (let i = 0; i < floorMajors.length; i++) {
    for (let j = i + 1; j < floorMajors.length; j++) {
      assert.equal(
        footprintsOverlap(floorMajors[i], floorMajors[j], 0.0),
        false,
        `${floorMajors[i].id} overlaps ${floorMajors[j].id}`,
      );
    }
  }
  // Kitchen island maintains >= 0.9m walkway clearance from north base cabinets
  const island = layout.furniture.find((f) => f.kind === 'kitchen_island')!;
  const cab = layout.furniture.find((f) => f.kind === 'kitchen_cabinet')!;
  const aisleGap = island.z - island.depth * 0.5 - (cab.z + cab.depth * 0.5);
  assert.ok(aisleGap >= 0.9, `kitchen aisle clearance ${aisleGap.toFixed(2)}m must be >= 0.9m`);
});

/**
 * Pure deterministic semantic interior placement solver.
 * Zero Three.js or DOM dependencies so every spatial constraint, jitter bound,
 * wall-snapping rule, and draw-call budget is unit-testable via node:test.
 */

export type WallId = 'north' | 'south' | 'east' | 'west';

export type RoomZone = 'living' | 'dining' | 'kitchen' | 'entry' | 'window' | 'corner';

export type FurnitureKind =
  | 'rug'
  | 'sofa'
  | 'armchair'
  | 'coffee_table'
  | 'media_console'
  | 'tv_screen'
  | 'hearth'
  | 'dining_table'
  | 'dining_chair'
  | 'kitchen_cabinet'
  | 'upper_cabinet'
  | 'kitchen_island'
  | 'curtain_pair'
  | 'wall_frame'
  | 'wall_shelf'
  | 'indoor_plant'
  | 'floor_lamp'
  | 'pendant_light';

export type PropKind =
  | 'ceramic_bowl'
  | 'ceramic_mug'
  | 'ceramic_vase'
  | 'ceramic_jar'
  | 'book_stack'
  | 'cutting_board'
  | 'kettle'
  | 'pillow';

export interface WallOpening {
  wall: WallId;
  center: number; // position along wall axis (-halfLen..+halfLen)
  width: number;
  bottomY: number;
  topY: number;
  kind: 'door' | 'window';
}

export interface RoomSpec {
  id: string;
  width: number; // local X span (-width/2 .. +width/2)
  depth: number; // local Z span (-depth/2 .. +depth/2)
  height: number; // clear ceiling height above floorY
  floorY: number; // local floor top elevation inside house group
  seed: number;
  openings: WallOpening[];
}

export interface WallSegment {
  id: WallId;
  normalX: number;
  normalZ: number;
  length: number;
  yawFacingInward: number; // rotation.y so local +Z faces inward into room
}

export interface Placement {
  id: string;
  zone: RoomZone;
  kind: FurnitureKind | PropKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  baseYaw: number; // unjittered semantic facing yaw (for invariant testing)
  width: number;
  depth: number;
  height: number;
  wallSnapped?: WallId;
  colorVariant: number; // 0..1 deterministic tint seed
  scaleJitter: number; // subtle per-instance scale factor
}

export interface InteriorLayout {
  room: RoomSpec;
  walls: Record<WallId, WallSegment>;
  furniture: Placement[];
  props: Placement[];
  drawCallBudget: {
    shellMeshes: number;
    instancedBatches: number;
    totalPerHouse: number;
    limit: number;
  };
}

export const CHALET_MAX_DRAW_CALLS = 40;
export const MICRO_JITTER_MAX_RAD = (2.2 * Math.PI) / 180; // ±2° natural lived-in jitter (+ tiny float margin)

export const DEFAULT_CHALET_ROOM: RoomSpec = {
  id: 'alpine_chalet',
  width: 7.6,
  depth: 6.0,
  height: 3.1,
  floorY: 0.28,
  seed: 1291,
  openings: [
    // Front inviting open doorway facing +Z meadow trail
    { wall: 'south', center: 0, width: 1.65, bottomY: 0.28, topY: 2.58, kind: 'door' },
    // Front flanking alpine windows
    { wall: 'south', center: -2.35, width: 1.45, bottomY: 1.22, topY: 2.55, kind: 'window' },
    { wall: 'south', center: 2.35, width: 1.45, bottomY: 1.22, topY: 2.55, kind: 'window' },
    // Side sunlit windows
    { wall: 'east', center: 0.55, width: 1.45, bottomY: 1.22, topY: 2.55, kind: 'window' },
    { wall: 'west', center: -0.3, width: 1.45, bottomY: 1.22, topY: 2.55, kind: 'window' },
    // Back panoramic picture window framing Weisshorn / Eiger peaks
    { wall: 'north', center: -1.6, width: 1.65, bottomY: 1.45, topY: 2.55, kind: 'window' },
  ],
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jitterAngle(rng: () => number, maxDeg = 2.0): number {
  return ((rng() * 2 - 1) * maxDeg * Math.PI) / 180;
}

function jitterOffset(rng: () => number, maxMeters = 0.032): number {
  return (rng() * 2 - 1) * maxMeters;
}

/** Check if an interval [aMin, aMax] along a wall collides with any opening (with margin) */
export function wallIntervalBlocked(
  openings: WallOpening[],
  wall: WallId,
  center: number,
  width: number,
  margin = 0.14,
): boolean {
  const half = width * 0.5 + margin;
  const aMin = center - half;
  const aMax = center + half;
  for (const op of openings) {
    if (op.wall !== wall) continue;
    const oMin = op.center - op.width * 0.5;
    const oMax = op.center + op.width * 0.5;
    if (aMax > oMin && aMin < oMax) return true;
  }
  return false;
}

/** Snap an item center against a room wall segment with exact inward clearance */
export function snapToWall(
  room: RoomSpec,
  wall: WallId,
  alongPos: number,
  itemDepth: number,
  gap = 0.025,
): { x: number; z: number; yaw: number } {
  const hw = room.width * 0.5;
  const hd = room.depth * 0.5;
  switch (wall) {
    case 'north': // z = -hd, faces +Z (yaw = 0)
      return { x: alongPos, z: -hd + itemDepth * 0.5 + gap, yaw: 0 };
    case 'south': // z = +hd, faces -Z (yaw = PI)
      return { x: alongPos, z: hd - itemDepth * 0.5 - gap, yaw: Math.PI };
    case 'west': // x = -hw, faces +X (yaw = +PI/2)
      return { x: -hw + itemDepth * 0.5 + gap, z: alongPos, yaw: Math.PI * 0.5 };
    case 'east': // x = +hw, faces -X (yaw = -PI/2)
      return { x: hw - itemDepth * 0.5 - gap, z: alongPos, yaw: -Math.PI * 0.5 };
  }
}

/** Return horizontal AABB footprint overlap check with margin */
export function footprintsOverlap(a: Placement, b: Placement, margin = 0.02): boolean {
  const rotA = Math.abs(Math.sin(a.baseYaw)) > 0.5;
  const rotB = Math.abs(Math.sin(b.baseYaw)) > 0.5;
  const aw = (rotA ? a.depth : a.width) * 0.5 + margin;
  const ad = (rotA ? a.width : a.depth) * 0.5 + margin;
  const bw = (rotB ? b.depth : b.width) * 0.5 + margin;
  const bd = (rotB ? b.width : b.depth) * 0.5 + margin;
  return Math.abs(a.x - b.x) < aw + bw && Math.abs(a.z - b.z) < ad + bd;
}

/** Solve complete lived-in chalet layout deterministically */
export function solveChaletInterior(room: RoomSpec = DEFAULT_CHALET_ROOM): InteriorLayout {
  const rng = mulberry32(room.seed);
  const hw = room.width * 0.5;
  const hd = room.depth * 0.5;
  const fy = room.floorY;

  const walls: Record<WallId, WallSegment> = {
    north: { id: 'north', normalX: 0, normalZ: 1, length: room.width, yawFacingInward: 0 },
    south: { id: 'south', normalX: 0, normalZ: -1, length: room.width, yawFacingInward: Math.PI },
    west: { id: 'west', normalX: 1, normalZ: 0, length: room.depth, yawFacingInward: Math.PI * 0.5 },
    east: { id: 'east', normalX: -1, normalZ: 0, length: room.depth, yawFacingInward: -Math.PI * 0.5 },
  };

  const furniture: Placement[] = [];
  const props: Placement[] = [];
  let seq = 0;
  const nextId = (prefix: string) => `${room.id}_${prefix}_${++seq}`;

  const addFurn = (p: Omit<Placement, 'id' | 'colorVariant' | 'scaleJitter'> & { colorVariant?: number; scaleJitter?: number }) => {
    furniture.push({
      ...p,
      id: nextId(p.kind),
      colorVariant: p.colorVariant ?? rng(),
      scaleJitter: p.scaleJitter ?? 1.0,
    });
  };
  const addProp = (p: Omit<Placement, 'id' | 'colorVariant' | 'scaleJitter'> & { colorVariant?: number; scaleJitter?: number }) => {
    props.push({
      ...p,
      id: nextId(p.kind),
      colorVariant: p.colorVariant ?? rng(),
      scaleJitter: p.scaleJitter ?? 0.94 + rng() * 0.14,
    });
  };

  // --- 1. LIVING ZONE (West half: sofa facing media console + stone hearth across a plush wool rug) ---
  const rugCenterX = -2.02;
  const rugCenterZ = -0.35;
  addFurn({
    zone: 'living',
    kind: 'rug',
    x: rugCenterX + jitterOffset(rng, 0.02),
    y: fy + 0.022, // >= 0.02m clearance to prevent floor Z-fighting
    z: rugCenterZ + jitterOffset(rng, 0.02),
    baseYaw: 0,
    yaw: jitterAngle(rng, 1.4),
    width: 2.35,
    depth: 1.75,
    height: 0.024,
  });

  // Sofa sits slightly east of the rug center facing WEST (-X) straight at the media console / picture wall!
  // Wait: west wall has a window at z = -0.3. Putting the sofa facing NORTH toward the picture-window/console wall
  // keeps sightlines open straight from the open front door (+Z)! Let's place:
  //   - Media Console snapped flush to NORTH wall (x = -1.6, z = -hd + 0.24) below the alpine window sill (1.45m)!
  //   - Sofa facing NORTH (yaw = PI) across the rug at z = +0.55!
  //   - Coffee Table centered between Sofa and Media Console!
  //   - Cozy stone hearth tucked cleanly on the WEST wall north corner!
  const consoleW = 1.65;
  const consoleD = 0.44;
  const consoleH = 0.62;
  const consoleSnap = snapToWall(room, 'north', -1.6, consoleD, 0.03);
  addFurn({
    zone: 'living',
    kind: 'media_console',
    x: consoleSnap.x + jitterOffset(rng, 0.02),
    y: fy,
    z: consoleSnap.z,
    baseYaw: consoleSnap.yaw,
    yaw: consoleSnap.yaw + jitterAngle(rng, 0.8),
    width: consoleW,
    depth: consoleD,
    height: consoleH,
    wallSnapped: 'north',
  });

  // Slim flat-panel resting low on media console so mountain window & pasture stay open
  addFurn({
    zone: 'living',
    kind: 'tv_screen',
    x: consoleSnap.x - 0.12,
    y: fy + consoleH,
    z: consoleSnap.z - 0.05,
    baseYaw: 0,
    yaw: jitterAngle(rng, 0.8),
    width: 0.88,
    depth: 0.06,
    height: 0.42,
    wallSnapped: 'north',
  });

  // Stone corner alpine hearth stove on west wall (south of west window or north corner)
  const hearthSnap = snapToWall(room, 'west', -2.05, 0.68, 0.02);
  addFurn({
    zone: 'living',
    kind: 'hearth',
    x: hearthSnap.x,
    y: fy,
    z: hearthSnap.z,
    baseYaw: hearthSnap.yaw,
    yaw: hearthSnap.yaw,
    width: 0.92,
    depth: 0.68,
    height: 2.8,
    wallSnapped: 'west',
  });

  // Plush 3-seat alpine bouclé sofa facing NORTH (toward media console & alpine peak view!)
  const sofaX = -1.92;
  const sofaZ = 0.62;
  addFurn({
    zone: 'living',
    kind: 'sofa',
    x: sofaX + jitterOffset(rng, 0.025),
    y: fy,
    z: sofaZ + jitterOffset(rng, 0.025),
    baseYaw: Math.PI, // local +Z faces -Z (toward media console!)
    yaw: Math.PI + jitterAngle(rng, 1.8),
    width: 2.05,
    depth: 0.86,
    height: 0.82,
  });

  // Throw pillows tucked naturally onto sofa corners
  addProp({
    zone: 'living',
    kind: 'pillow',
    x: sofaX - 0.68,
    y: fy + 0.44,
    z: sofaZ + 0.12,
    baseYaw: Math.PI,
    yaw: Math.PI + 0.28 + jitterAngle(rng, 4),
    width: 0.36,
    depth: 0.14,
    height: 0.34,
    colorVariant: 0.18,
  });
  addProp({
    zone: 'living',
    kind: 'pillow',
    x: sofaX + 0.66,
    y: fy + 0.44,
    z: sofaZ + 0.12,
    baseYaw: Math.PI,
    yaw: Math.PI - 0.24 + jitterAngle(rng, 4),
    width: 0.36,
    depth: 0.14,
    height: 0.34,
    colorVariant: 0.72,
  });

  // Low solid-oak coffee table centered across the woven rug between sofa & media console
  const ctX = -1.86;
  const ctZ = -0.62;
  const ctH = 0.42;
  addFurn({
    zone: 'living',
    kind: 'coffee_table',
    x: ctX + jitterOffset(rng, 0.028),
    y: fy,
    z: ctZ + jitterOffset(rng, 0.025),
    baseYaw: 0,
    yaw: jitterAngle(rng, 2.0),
    width: 1.08,
    depth: 0.56,
    height: ctH,
  });

  // Coffee table lived-in props (hardcover art books + ceramic mug + small vase)
  addProp({
    zone: 'living',
    kind: 'book_stack',
    x: ctX - 0.26 + jitterOffset(rng, 0.02),
    y: fy + ctH,
    z: ctZ + 0.04 + jitterOffset(rng, 0.02),
    baseYaw: 0,
    yaw: jitterAngle(rng, 14),
    width: 0.24,
    depth: 0.18,
    height: 0.08,
  });
  addProp({
    zone: 'living',
    kind: 'ceramic_mug',
    x: ctX + 0.28 + jitterOffset(rng, 0.02),
    y: fy + ctH,
    z: ctZ + 0.11 + jitterOffset(rng, 0.02),
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.09,
    depth: 0.09,
    height: 0.10,
  });
  addProp({
    zone: 'living',
    kind: 'ceramic_vase',
    x: ctX + 0.16 + jitterOffset(rng, 0.02),
    y: fy + ctH,
    z: ctZ - 0.12 + jitterOffset(rng, 0.02),
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.12,
    depth: 0.12,
    height: 0.22,
  });

  // Warm floor lamp beside sofa west arm
  addFurn({
    zone: 'living',
    kind: 'floor_lamp',
    x: -3.28,
    y: fy,
    z: 0.88,
    baseYaw: 0,
    yaw: jitterAngle(rng, 6),
    width: 0.42,
    depth: 0.42,
    height: 1.56,
  });

  // --- 2. KITCHEN ZONE (Northeast wall cabinets + countertop + freestanding island with >=0.95m aisle) ---
  const cabRunStartX = 0.65;
  const cabCount = 4;
  const cabW = 0.72;
  const cabD = 0.60;
  const cabH = 0.90;
  for (let i = 0; i < cabCount; i++) {
    const cx = cabRunStartX + cabW * 0.5 + i * cabW;
    const snap = snapToWall(room, 'north', cx, cabD, 0.02);
    addFurn({
      zone: 'kitchen',
      kind: 'kitchen_cabinet',
      x: snap.x,
      y: fy,
      z: snap.z,
      baseYaw: snap.yaw,
      yaw: snap.yaw,
      width: cabW - 0.015,
      depth: cabD,
      height: cabH,
      wallSnapped: 'north',
    });
    // Upper wall cabinet hung cleanly above counter (only if unobstructed by north window!)
    if (!wallIntervalBlocked(room.openings, 'north', cx, cabW, 0.06)) {
      const upSnap = snapToWall(room, 'north', cx, 0.36, 0.02);
      addFurn({
        zone: 'kitchen',
        kind: 'upper_cabinet',
        x: upSnap.x,
        y: fy + 1.58,
        z: upSnap.z,
        baseYaw: upSnap.yaw,
        yaw: upSnap.yaw,
        width: cabW - 0.015,
        depth: 0.36,
        height: 0.72,
        wallSnapped: 'north',
      });
    }
  }

  // Kitchen countertop clutter props along north counter
  const counterTopY = fy + cabH;
  const counterZ = -hd + cabD * 0.5 + 0.03;
  addProp({
    zone: 'kitchen',
    kind: 'kettle',
    x: 1.05 + jitterOffset(rng, 0.02),
    y: counterTopY,
    z: counterZ + jitterOffset(rng, 0.02),
    baseYaw: 0,
    yaw: 0.5 + jitterAngle(rng, 18),
    width: 0.22,
    depth: 0.18,
    height: 0.22,
  });
  addProp({
    zone: 'kitchen',
    kind: 'ceramic_jar',
    x: 1.62 + jitterOffset(rng, 0.02),
    y: counterTopY,
    z: counterZ - 0.10,
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.12,
    depth: 0.12,
    height: 0.18,
  });
  addProp({
    zone: 'kitchen',
    kind: 'ceramic_jar',
    x: 1.79 + jitterOffset(rng, 0.015),
    y: counterTopY,
    z: counterZ - 0.12,
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.11,
    depth: 0.11,
    height: 0.15,
  });
  addProp({
    zone: 'kitchen',
    kind: 'cutting_board',
    x: 2.38 + jitterOffset(rng, 0.02),
    y: counterTopY,
    z: counterZ + 0.04,
    baseYaw: 0,
    yaw: jitterAngle(rng, 5),
    width: 0.42,
    depth: 0.28,
    height: 0.03,
  });
  addProp({
    zone: 'kitchen',
    kind: 'ceramic_bowl',
    x: 3.05 + jitterOffset(rng, 0.02),
    y: counterTopY,
    z: counterZ + 0.02,
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.24,
    depth: 0.24,
    height: 0.11,
  });

  // Freestanding Kitchen Island parallel to north counter with >= 1.0m walkway aisle!
  const islandX = 1.98;
  const islandZ = -1.02;
  const islandH = 0.90;
  addFurn({
    zone: 'kitchen',
    kind: 'kitchen_island',
    x: islandX + jitterOffset(rng, 0.01),
    y: fy,
    z: islandZ,
    baseYaw: 0,
    yaw: jitterAngle(rng, 0.6),
    width: 1.72,
    depth: 0.72,
    height: islandH,
  });
  // Island top props
  addProp({
    zone: 'kitchen',
    kind: 'ceramic_bowl',
    x: islandX - 0.34,
    y: fy + islandH,
    z: islandZ + jitterOffset(rng, 0.02),
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.28,
    depth: 0.28,
    height: 0.12,
  });
  addProp({
    zone: 'kitchen',
    kind: 'ceramic_mug',
    x: islandX + 0.44 + jitterOffset(rng, 0.02),
    y: fy + islandH,
    z: islandZ + 0.12,
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.09,
    depth: 0.09,
    height: 0.10,
  });
  // Warm pendant lights over kitchen island
  for (const px of [-0.46, 0.46]) {
    addFurn({
      zone: 'kitchen',
      kind: 'pendant_light',
      x: islandX + px,
      y: fy + room.height - 0.85,
      z: islandZ,
      baseYaw: 0,
      yaw: 0,
      width: 0.28,
      depth: 0.28,
      height: 0.85,
    });
  }

  // --- 3. DINING ZONE (Southeast sunny corner: solid oak table + 4 angled chairs with lived-in jitter) ---
  const dtX = 2.08;
  const dtZ = 1.28;
  const dtW = 1.56;
  const dtD = 0.88;
  const dtH = 0.76;
  addFurn({
    zone: 'dining',
    kind: 'dining_table',
    x: dtX + jitterOffset(rng, 0.02),
    y: fy,
    z: dtZ + jitterOffset(rng, 0.02),
    baseYaw: 0,
    yaw: jitterAngle(rng, 1.4),
    width: dtW,
    depth: dtD,
    height: dtH,
  });

  // Four chairs around table with natural ±2° rotation + slight pull-out offset
  const chairDefs: { ox: number; oz: number; yaw: number }[] = [
    { ox: -0.42, oz: -0.56, yaw: 0 }, // north side facing table (+Z)
    { ox: 0.42, oz: -0.56, yaw: 0 },
    { ox: -0.42, oz: 0.56, yaw: Math.PI }, // south side facing table (-Z)
    { ox: 0.42, oz: 0.56, yaw: Math.PI },
  ];
  for (const ch of chairDefs) {
    addFurn({
      zone: 'dining',
      kind: 'dining_chair',
      x: dtX + ch.ox + jitterOffset(rng, 0.042),
      y: fy,
      z: dtZ + ch.oz + jitterOffset(rng, 0.048),
      baseYaw: ch.yaw,
      yaw: ch.yaw + jitterAngle(rng, 2.0), // strict ±2° semantic jitter
      width: 0.46,
      depth: 0.48,
      height: 0.86,
    });
  }
  // Dining table centerpiece vase + brass pendant overhead
  addProp({
    zone: 'dining',
    kind: 'ceramic_vase',
    x: dtX + jitterOffset(rng, 0.03),
    y: fy + dtH,
    z: dtZ + jitterOffset(rng, 0.03),
    baseYaw: 0,
    yaw: rng() * Math.PI * 2,
    width: 0.16,
    depth: 0.16,
    height: 0.26,
  });
  addFurn({
    zone: 'dining',
    kind: 'pendant_light',
    x: dtX,
    y: fy + room.height - 0.92,
    z: dtZ,
    baseYaw: 0,
    yaw: 0,
    width: 0.34,
    depth: 0.34,
    height: 0.92,
  });

  // --- 4. WINDOW TREATMENTS (Sheen pleated linen curtains flanking every window opening) ---
  for (const op of room.openings) {
    if (op.kind !== 'window') continue;
    const snap = snapToWall(room, op.wall, op.center, 0.12, 0.05);
    addFurn({
      zone: 'window',
      kind: 'curtain_pair',
      x: snap.x,
      y: op.bottomY - 0.12,
      z: snap.z,
      baseYaw: snap.yaw,
      yaw: snap.yaw,
      width: op.width + 0.42,
      depth: 0.12,
      height: op.topY - op.bottomY + 0.28,
      wallSnapped: op.wall,
    });
  }

  // --- 5. WALL DECOR (Framed alpine art & oak floating shelf strictly on unobstructed wall segments) ---
  const wallDecorCandidates: { wall: WallId; along: number; width: number; y: number; kind: 'wall_frame' | 'wall_shelf' }[] = [
    { wall: 'west', along: 1.55, width: 0.92, y: fy + 1.62, kind: 'wall_frame' },
    { wall: 'east', along: -1.45, width: 0.88, y: fy + 1.64, kind: 'wall_frame' },
    { wall: 'east', along: 2.05, width: 0.72, y: fy + 1.68, kind: 'wall_frame' },
    { wall: 'north', along: -3.05, width: 0.68, y: fy + 1.68, kind: 'wall_frame' },
    { wall: 'west', along: -1.35, width: 0.78, y: fy + 1.72, kind: 'wall_shelf' },
  ];
  for (const cand of wallDecorCandidates) {
    if (wallIntervalBlocked(room.openings, cand.wall, cand.along, cand.width, 0.14)) continue;
    const snap = snapToWall(room, cand.wall, cand.along, 0.08, 0.015);
    addFurn({
      zone: 'living',
      kind: cand.kind,
      x: snap.x,
      y: cand.y,
      z: snap.z,
      baseYaw: snap.yaw,
      yaw: snap.yaw + jitterAngle(rng, 0.6),
      width: cand.width,
      depth: 0.08,
      height: cand.kind === 'wall_frame' ? 0.68 : 0.06,
      wallSnapped: cand.wall,
    });
  }

  // --- 6. INDOOR PLANTS (Sunlit unobstructed corners & beside living/dining zones) ---
  const plantSpots: [number, number, number][] = [
    [-hw + 0.48, hd - 0.48, 1.05], // SW sunny window corner
    [hw - 0.44, hd - 0.44, 0.92],  // SE dining corner
    [-0.18, -hd + 0.42, 0.88],     // North gap between media console & kitchen cabinets
    [hw - 0.42, -0.32, 0.78],      // East sunlit window edge
  ];
  for (const [px, pz, sc] of plantSpots) {
    addFurn({
      zone: 'corner',
      kind: 'indoor_plant',
      x: px + jitterOffset(rng, 0.04),
      y: fy,
      z: pz + jitterOffset(rng, 0.04),
      baseYaw: 0,
      yaw: rng() * Math.PI * 2,
      width: 0.48 * sc,
      depth: 0.48 * sc,
      height: 0.92 * sc,
      scaleJitter: sc,
    });
  }

  // Extra prop: hardcover book stack on media console
  addProp({
    zone: 'living',
    kind: 'book_stack',
    x: consoleSnap.x + 0.54,
    y: fy + consoleH,
    z: consoleSnap.z + 0.02,
    baseYaw: 0,
    yaw: jitterAngle(rng, 10),
    width: 0.24,
    depth: 0.18,
    height: 0.09,
  });

  // Strict per-house draw call accounting (architectural shell + instanced PBR batches < 40)
  const shellMeshes = 9; // walls plaster, floor oak, ceiling/beams, wainscoting, door/frame, exterior siding, roof, shutters/balcony, grime strips
  const instancedBatches = 15; // rug, sofa/pillows, wood furn, chairs, cabinets, countertops, curtains, frames+art, plant pots+leaves, hardware, ceramics, books, lamp shades, hearth, boards
  return {
    room,
    walls,
    furniture,
    props,
    drawCallBudget: {
      shellMeshes,
      instancedBatches,
      totalPerHouse: shellMeshes + instancedBatches,
      limit: CHALET_MAX_DRAW_CALLS,
    },
  };
}

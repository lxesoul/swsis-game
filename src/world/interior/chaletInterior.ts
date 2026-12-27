import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { InteriorMaterialPack } from './interiorMaterials';
import type { InteriorLayout, Placement, WallId } from './placementSolver';

export interface BuiltChaletInterior {
  group: THREE.Group;
  drawCalls: number;
  instancedMeshCount: number;
  warmLight: THREE.PointLight;
  dispose: () => void;
}

/** Normalize a BufferGeometry for clean non-indexed mergeGeometries (position, normal, uv) */
function prepForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Drop extraneous attributes so mergeGeometries never fails
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function mergeList(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepped = list.map(prepForMerge);
  const merged = mergeGeometries(prepped, false);
  for (const p of prepped) p.dispose();
  if (!merged) throw new Error('Failed to merge interior geometries');
  return merged;
}

/** Build a solid extruded wall slab with exact punched-out doorway & window holes */
function buildWallWithOpenings(
  length: number,
  height: number,
  thickness: number,
  floorY: number,
  openings: { center: number; width: number; bottomY: number; topY: number }[],
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hl = length * 0.5;
  shape.moveTo(-hl, floorY);
  shape.lineTo(hl, floorY);
  shape.lineTo(hl, floorY + height);
  shape.lineTo(-hl, floorY + height);
  shape.closePath();

  for (const op of openings) {
    const hole = new THREE.Path();
    const x0 = op.center - op.width * 0.5;
    const x1 = op.center + op.width * 0.5;
    const y0 = Math.max(floorY + 0.001, op.bottomY);
    const y1 = Math.min(floorY + height - 0.05, op.topY);
    // Door hits floor seamlessly by carving down to floorY
    const holeBottom = op.bottomY <= floorY + 0.02 ? floorY + 0.002 : y0;
    hole.moveTo(x0, holeBottom);
    hole.lineTo(x1, holeBottom);
    hole.lineTo(x1, y1);
    hole.lineTo(x0, y1);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -thickness * 0.5);
  // Normalize UVs in world meters so plaster texture tiles cleanly across all walls
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) * 0.35 + pos.getZ(i) * 0.35, pos.getY(i) * 0.38);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Composite 3-seat bouclé sofa template centered at bottom (0,0,0), facing +Z */
function buildSofaGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main lower frame plinth
  const base = new THREE.BoxGeometry(2.04, 0.24, 0.84);
  base.translate(0, 0.16, 0);
  parts.push(base);
  // 3 plump seat cushions
  for (const cx of [-0.60, 0, 0.60]) {
    const cush = new THREE.BoxGeometry(0.58, 0.19, 0.72);
    cush.translate(cx, 0.36, 0.04);
    parts.push(cush);
  }
  // Curved backrest
  const back = new THREE.BoxGeometry(2.04, 0.44, 0.18);
  back.translate(0, 0.58, -0.32);
  parts.push(back);
  // 3 plush back pillows angled slightly for lived-in softness
  for (const cx of [-0.60, 0, 0.60]) {
    const bp = new THREE.BoxGeometry(0.57, 0.38, 0.14);
    bp.rotateX(-0.14);
    bp.translate(cx, 0.56, -0.18);
    parts.push(bp);
  }
  // Rolled armrests
  for (const ax of [-0.94, 0.94]) {
    const arm = new THREE.BoxGeometry(0.18, 0.46, 0.84);
    arm.translate(ax, 0.44, 0);
    parts.push(arm);
  }
  return mergeList(parts);
}

/** Composite solid oak dining chair template centered at bottom (0,0,0), facing +Z */
function buildChairGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Seat cushion slab
  const seat = new THREE.BoxGeometry(0.45, 0.055, 0.44);
  seat.translate(0, 0.45, 0);
  parts.push(seat);
  // 4 slightly splayed tapered legs
  for (const lx of [-0.18, 0.18]) {
    for (const lz of [-0.17, 0.17]) {
      const leg = new THREE.CylinderGeometry(0.022, 0.016, 0.45, 6);
      leg.translate(lx, 0.225, lz);
      parts.push(leg);
    }
  }
  // Side backrest stiles
  for (const lx of [-0.18, 0.18]) {
    const stile = new THREE.BoxGeometry(0.036, 0.44, 0.036);
    stile.rotateX(-0.08);
    stile.translate(lx, 0.66, -0.19);
    parts.push(stile);
  }
  // Curved top crest rail + mid slat
  const crest = new THREE.BoxGeometry(0.42, 0.12, 0.034);
  crest.rotateX(-0.08);
  crest.translate(0, 0.80, -0.205);
  parts.push(crest);
  const mid = new THREE.BoxGeometry(0.36, 0.06, 0.028);
  mid.rotateX(-0.08);
  mid.translate(0, 0.64, -0.19);
  parts.push(mid);
  return mergeList(parts);
}

/** Pleated vertical-wave linen curtain pair flanking a unit window width = 1, height = 1 */
function buildCurtainPairGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const p = new THREE.PlaneGeometry(0.28, 1.0, 10, 4);
    const pos = p.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      // Natural vertical linen drapery folds expanding slightly toward bottom hem
      const flare = 1.0 + (0.5 - py) * 0.18;
      const pleat = Math.sin(px * 38.0) * 0.042;
      pos.setXYZ(i, px * flare + side * 0.39, py + 0.5, pleat + 0.02);
    }
    p.computeVertexNormals();
    parts.push(p);
  }
  return mergeList(parts);
}

/** Lush multi-frond indoor alpine plant leaf cluster template (base at pot rim y = 0.28) */
function buildPlantLeafClusterGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leafCount = 11;
  for (let i = 0; i < leafCount; i++) {
    const a = (i / leafCount) * Math.PI * 2 + (i % 3) * 0.18;
    const tilt = 0.38 + (i % 3) * 0.26;
    const len = 0.34 + (i % 4) * 0.08;
    const frond = new THREE.ConeGeometry(0.11, len, 4, 1);
    frond.scale(1.0, 1.0, 0.18);
    frond.translate(0, len * 0.5, 0);
    frond.rotateX(tilt);
    frond.rotateY(a);
    frond.translate(0, 0.28, 0);
    parts.push(frond);
  }
  return mergeList(parts);
}

/** Composite rounded ceramic bowl/pot/vase helper */
function buildVaseGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.04, 0.0),
    new THREE.Vector2(0.072, 0.05),
    new THREE.Vector2(0.078, 0.11),
    new THREE.Vector2(0.048, 0.17),
    new THREE.Vector2(0.036, 0.22),
    new THREE.Vector2(0.044, 0.24),
  ];
  return new THREE.LatheGeometry(pts, 12);
}

function addInstanceMatrices(
  group: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  transforms: { matrix: THREE.Matrix4; color?: THREE.Color }[],
  castShadow = false,
  receiveShadow = true,
): THREE.InstancedMesh | null {
  if (transforms.length === 0) {
    geo.dispose();
    return null;
  }
  const mesh = new THREE.InstancedMesh(geo, mat, transforms.length);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  for (let i = 0; i < transforms.length; i++) {
    mesh.setMatrixAt(i, transforms[i].matrix);
    if (transforms[i].color) {
      mesh.setColorAt(i, transforms[i].color!);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

export function buildChaletInterior(
  layout: InteriorLayout,
  mats: InteriorMaterialPack,
  castShadows = true,
): BuiltChaletInterior {
  const group = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const room = layout.room;
  const hw = room.width * 0.5;
  const hd = room.depth * 0.5;
  const fy = room.floorY;
  const wallThick = 0.22;
  let drawCalls = 0;
  let instancedMeshCount = 0;

  // --- 1. Architectural Shell: 4 Plaster Walls with Real Cutout Doorway & Window Holes (1 draw call) ---
  const wallParts: THREE.BufferGeometry[] = [];
  const wallMeta: { id: WallId; pos: [number, number, number]; rotY: number; len: number }[] = [
    { id: 'north', pos: [0, 0, -hd], rotY: 0, len: room.width + wallThick },
    { id: 'south', pos: [0, 0, hd], rotY: 0, len: room.width + wallThick },
    { id: 'west', pos: [-hw, 0, 0], rotY: -Math.PI / 2, len: room.depth },
    { id: 'east', pos: [hw, 0, 0], rotY: Math.PI / 2, len: room.depth },
  ];
  for (const wm of wallMeta) {
    const ops = room.openings
      .filter((o) => o.wall === wm.id)
      .map((o) => ({
        // When east wall rotates +PI/2 around Y, local X maps to -Z, so negate center
        center: wm.id === 'east' ? -o.center : wm.id === 'west' ? o.center : o.center,
        width: o.width,
        bottomY: o.bottomY,
        topY: o.topY,
      }));
    const wGeo = buildWallWithOpenings(wm.len, room.height, wallThick, fy, ops);
    if (wm.rotY !== 0) wGeo.rotateY(wm.rotY);
    wGeo.translate(wm.pos[0], wm.pos[1], wm.pos[2]);
    wallParts.push(wGeo);
  }
  const wallsMesh = new THREE.Mesh(trackGeo(mergeList(wallParts)), mats.plasterWallMat);
  for (const w of wallParts) w.dispose();
  wallsMesh.castShadow = castShadows;
  wallsMesh.receiveShadow = true;
  group.add(wallsMesh);
  drawCalls++;

  // --- 2. Hardwood Smoked Swiss Oak Floor (1 draw call, clearcoat + wood-grain roughness + edge grime shader) ---
  const floorGeo = trackGeo(new THREE.BoxGeometry(room.width + 0.1, 0.08, room.depth + 0.1));
  floorGeo.translate(0, fy - 0.04, 0);
  const floorMesh = new THREE.Mesh(floorGeo, mats.oakFloorMat);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  drawCalls++;

  // --- 3. Ceiling Slab, Exposed Timber Rafters, Baseboards, Door/Window Frames & Ajar Timber Door (1 draw call) ---
  const trimParts: THREE.BufferGeometry[] = [];
  const ceilSlab = new THREE.BoxGeometry(room.width + 0.25, 0.12, room.depth + 0.25);
  ceilSlab.translate(0, fy + room.height + 0.05, 0);
  trimParts.push(ceilSlab);

  for (let bx = -hw + 0.6; bx <= hw - 0.59; bx += 1.28) {
    const beam = new THREE.BoxGeometry(0.18, 0.22, room.depth + 0.04);
    beam.translate(bx, fy + room.height - 0.10, 0);
    trimParts.push(beam);
  }
  // Low baseboard molding along room perimeter (leaving doorway gap clear on south wall)
  const addBoard = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    trimParts.push(b);
  };
  addBoard(room.width, 0.14, 0.06, 0, fy + 0.07, -hd + 0.12);
  addBoard(0.06, 0.14, room.depth, -hw + 0.12, fy + 0.07, 0);
  addBoard(0.06, 0.14, room.depth, hw - 0.12, fy + 0.07, 0);
  addBoard(room.width * 0.5 - 0.84, 0.14, 0.06, -hw + (room.width * 0.5 - 0.84) * 0.5, fy + 0.07, hd - 0.12);
  addBoard(room.width * 0.5 - 0.84, 0.14, 0.06, hw - (room.width * 0.5 - 0.84) * 0.5, fy + 0.07, hd - 0.12);

  // Window casing frames + inviting open timber front door swung inward ~72°
  for (const op of room.openings) {
    const fW = op.width + 0.14;
    const fH = op.topY - op.bottomY + 0.1;
    const midY = (op.topY + op.bottomY) * 0.5;
    if (op.wall === 'north' || op.wall === 'south') {
      const z = op.wall === 'north' ? -hd : hd;
      addBoard(fW, 0.08, 0.28, op.center, op.topY + 0.04, z);
      if (op.kind === 'window') addBoard(fW + 0.06, 0.07, 0.34, op.center, op.bottomY - 0.02, z);
      addBoard(0.08, fH, 0.28, op.center - op.width * 0.5 - 0.04, midY, z);
      addBoard(0.08, fH, 0.28, op.center + op.width * 0.5 + 0.04, midY, z);
    } else {
      const x = op.wall === 'west' ? -hw : hw;
      addBoard(0.28, 0.08, fW, x, op.topY + 0.04, op.center);
      addBoard(0.34, 0.07, fW + 0.06, x, op.bottomY - 0.02, op.center);
      addBoard(0.28, fH, 0.08, x, midY, op.center - op.width * 0.5 - 0.04);
      addBoard(0.28, fH, 0.08, x, midY, op.center + op.width * 0.5 + 0.04);
    }
  }
  // Open front door leaf folded flat along left inside south wall so entry sightline stays completely open
  const doorLeaf = new THREE.BoxGeometry(1.12, 2.26, 0.07);
  doorLeaf.translate(-0.56, 0, 0);
  doorLeaf.rotateY(0.18); // folds flat along left interior wall instead of jutting into room center
  doorLeaf.translate(-0.82, fy + 1.13, hd - 0.15);
  trimParts.push(doorLeaf);

  const trimMesh = new THREE.Mesh(trackGeo(mergeList(trimParts)), mats.darkBeamMat);
  for (const t of trimParts) t.dispose();
  trimMesh.castShadow = castShadows;
  trimMesh.receiveShadow = true;
  group.add(trimMesh);
  drawCalls++;

  // --- 4. Procedural Floor-Edge Dust / Grime Decal Strips (1 draw call, polygonOffset prevents Z-fighting) ---
  const grimeParts: THREE.BufferGeometry[] = [];
  const mkStrip = (w: number, d: number, x: number, z: number, rotY: number) => {
    const p = new THREE.PlaneGeometry(w, d);
    p.rotateX(-Math.PI / 2);
    p.rotateY(rotY);
    p.translate(x, fy + 0.008, z);
    grimeParts.push(p);
  };
  mkStrip(room.width, 0.55, 0, -hd + 0.36, 0);
  mkStrip(room.depth, 0.55, -hw + 0.36, 0, Math.PI / 2);
  mkStrip(room.depth, 0.55, hw - 0.36, 0, -Math.PI / 2);
  mkStrip(room.width, 0.45, 0, hd - 0.32, Math.PI);
  const grimeMesh = new THREE.Mesh(trackGeo(mergeList(grimeParts)), mats.edgeGrimeDecalMat);
  for (const gp of grimeParts) gp.dispose();
  grimeMesh.renderOrder = 1;
  group.add(grimeMesh);
  drawCalls++;

  // --- 5. Clear Interior Window Panes (1 draw call) ---
  const glassParts: THREE.BufferGeometry[] = [];
  for (const op of room.openings) {
    if (op.kind !== 'window') continue;
    const g = new THREE.PlaneGeometry(op.width - 0.04, op.topY - op.bottomY - 0.04);
    const midY = (op.topY + op.bottomY) * 0.5;
    if (op.wall === 'north' || op.wall === 'south') {
      g.translate(op.center, midY, op.wall === 'north' ? -hd : hd);
    } else {
      g.rotateY(Math.PI / 2);
      g.translate(op.wall === 'west' ? -hw : hw, midY, op.center);
    }
    glassParts.push(g);
  }
  if (glassParts.length > 0) {
    const glassMesh = new THREE.Mesh(trackGeo(mergeList(glassParts)), mats.windowGlassMat);
    for (const gl of glassParts) gl.dispose();
    glassMesh.renderOrder = 2;
    group.add(glassMesh);
    drawCalls++;
  }

  // --- 6. Sort Solver Placements into Batched THREE.InstancedMesh Buckets ---
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  const makeMat = (x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1): THREE.Matrix4 => {
    pos.set(x, y, z);
    euler.set(0, yaw, 0);
    q.setFromEuler(euler);
    scl.set(sx, sy, sz);
    return m.clone().compose(pos, q, scl);
  };

  const rugT: { matrix: THREE.Matrix4 }[] = [];
  const sofaT: { matrix: THREE.Matrix4 }[] = [];
  const pillowT: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
  const chairT: { matrix: THREE.Matrix4 }[] = [];
  const woodBoxT: { matrix: THREE.Matrix4; color?: THREE.Color }[] = [];
  const cabinetT: { matrix: THREE.Matrix4; color?: THREE.Color }[] = [];
  const counterT: { matrix: THREE.Matrix4 }[] = [];
  const curtainT: { matrix: THREE.Matrix4 }[] = [];
  const frameT: { matrix: THREE.Matrix4 }[] = [];
  const artT: { matrix: THREE.Matrix4 }[] = [];
  const potT: { matrix: THREE.Matrix4 }[] = [];
  const leafT: { matrix: THREE.Matrix4; color?: THREE.Color }[] = [];
  const metalT: { matrix: THREE.Matrix4; color?: THREE.Color }[] = [];
  const ceramicT: { matrix: THREE.Matrix4; color?: THREE.Color }[] = [];
  const bookT: { matrix: THREE.Matrix4; color?: THREE.Color }[] = [];
  const shadeT: { matrix: THREE.Matrix4 }[] = [];
  const hearthT: { matrix: THREE.Matrix4 }[] = [];
  const tvT: { matrix: THREE.Matrix4 }[] = [];

  const allItems: Placement[] = [...layout.furniture, ...layout.props];
  let hearthPos: THREE.Vector3 | null = null;

  for (const item of allItems) {
    switch (item.kind) {
      case 'rug':
        rugT.push({ matrix: makeMat(item.x, item.y, item.z, item.yaw, item.width, 1, item.depth) });
        break;
      case 'sofa':
        sofaT.push({ matrix: makeMat(item.x, item.y, item.z, item.yaw) });
        break;
      case 'pillow':
        pillowT.push({
          matrix: makeMat(item.x, item.y, item.z, item.yaw, item.width, item.height, item.depth),
          color: new THREE.Color(item.colorVariant > 0.5 ? 0x9b4e3e : 0x566b5c),
        });
        break;
      case 'dining_chair':
        chairT.push({ matrix: makeMat(item.x, item.y, item.z, item.yaw) });
        break;
      case 'media_console': {
        // Console cabinet body + 4 slim brass legs
        woodBoxT.push({
          matrix: makeMat(item.x, item.y + item.height * 0.58, item.z, item.yaw, item.width, item.height * 0.68, item.depth),
        });
        counterT.push({
          matrix: makeMat(item.x, item.y + item.height - 0.02, item.z, item.yaw, item.width + 0.02, 0.04, item.depth + 0.02),
        });
        for (const lx of [-item.width * 0.42, item.width * 0.42]) {
          metalT.push({
            matrix: makeMat(item.x + lx, item.y + 0.12, item.z, item.yaw, 0.04, 0.24, 0.04),
            color: new THREE.Color(0x2d2e30),
          });
        }
        break;
      }
      case 'tv_screen':
        tvT.push({ matrix: makeMat(item.x, item.y + item.height * 0.54, item.z, item.yaw, item.width, item.height, item.depth) });
        metalT.push({
          matrix: makeMat(item.x, item.y + 0.03, item.z, item.yaw, 0.34, 0.06, 0.16),
          color: new THREE.Color(0x222426),
        });
        break;
      case 'hearth': {
        hearthPos = new THREE.Vector3(item.x, item.y, item.z);
        hearthT.push({
          matrix: makeMat(item.x, item.y + item.height * 0.5, item.z, item.yaw, item.width, item.height, item.depth),
        });
        break;
      }
      case 'coffee_table':
      case 'dining_table': {
        // Thick walnut/oak tabletop + 4 solid legs
        const topThick = 0.055;
        woodBoxT.push({
          matrix: makeMat(item.x, item.y + item.height - topThick * 0.5, item.z, item.yaw, item.width, topThick, item.depth),
        });
        const legH = item.height - topThick;
        const c = Math.cos(item.yaw);
        const s = Math.sin(item.yaw);
        for (const lx of [-item.width * 0.42, item.width * 0.42]) {
          for (const lz of [-item.depth * 0.38, item.depth * 0.38]) {
            const wx = item.x + lx * c + lz * s;
            const wz = item.z - lx * s + lz * c;
            woodBoxT.push({
              matrix: makeMat(wx, item.y + legH * 0.5, wz, item.yaw, 0.065, legH, 0.065),
            });
          }
        }
        break;
      }
      case 'kitchen_cabinet':
      case 'kitchen_island': {
        cabinetT.push({
          matrix: makeMat(item.x, item.y + (item.height - 0.045) * 0.5, item.z, item.yaw, item.width, item.height - 0.045, item.depth),
        });
        // Honed alpine slate clearcoat countertop overhanging slightly
        counterT.push({
          matrix: makeMat(item.x, item.y + item.height - 0.022, item.z, item.yaw, item.width + 0.05, 0.045, item.depth + 0.06),
        });
        // Brushed brass cabinet pull bar
        metalT.push({
          matrix: makeMat(
            item.x + Math.sin(item.yaw) * (item.depth * 0.5 + 0.02),
            item.y + item.height - 0.16,
            item.z + Math.cos(item.yaw) * (item.depth * 0.5 + 0.02),
            item.yaw,
            item.width * 0.24,
            0.018,
            0.024,
          ),
        });
        break;
      }
      case 'upper_cabinet':
        cabinetT.push({
          matrix: makeMat(item.x, item.y + item.height * 0.5, item.z, item.yaw, item.width, item.height, item.depth),
        });
        break;
      case 'curtain_pair': {
        curtainT.push({
          matrix: makeMat(item.x, item.y, item.z, item.yaw, item.width, item.height, 1.0),
        });
        // Brushed brass curtain rod above window
        metalT.push({
          matrix: makeMat(item.x, item.y + item.height + 0.02, item.z, item.yaw, item.width + 0.14, 0.032, 0.032),
        });
        break;
      }
      case 'wall_frame':
        frameT.push({ matrix: makeMat(item.x, item.y, item.z, item.yaw, item.width, item.height, 0.045) });
        artT.push({
          matrix: makeMat(
            item.x + Math.sin(item.yaw) * 0.026,
            item.y,
            item.z + Math.cos(item.yaw) * 0.026,
            item.yaw,
            item.width - 0.10,
            item.height - 0.10,
            1.0,
          ),
        });
        break;
      case 'wall_shelf':
        woodBoxT.push({ matrix: makeMat(item.x, item.y, item.z, item.yaw, item.width, item.height, 0.20) });
        break;
      case 'indoor_plant':
        potT.push({ matrix: makeMat(item.x, item.y + 0.15 * item.scaleJitter, item.z, item.yaw, item.scaleJitter, item.scaleJitter, item.scaleJitter) });
        leafT.push({
          matrix: makeMat(item.x, item.y, item.z, item.yaw, item.scaleJitter, item.scaleJitter, item.scaleJitter),
          color: new THREE.Color().setHSL(0.32 + (item.colorVariant - 0.5) * 0.05, 0.36, 0.26 + item.colorVariant * 0.08),
        });
        break;
      case 'floor_lamp':
        metalT.push({
          matrix: makeMat(item.x, item.y + 0.72, item.z, item.yaw, 0.032, 1.44, 0.032),
          color: new THREE.Color(0x2e2e30),
        });
        metalT.push({
          matrix: makeMat(item.x, item.y + 0.02, item.z, item.yaw, 0.30, 0.04, 0.30),
          color: new THREE.Color(0x2e2e30),
        });
        shadeT.push({ matrix: makeMat(item.x, item.y + 1.42, item.z, item.yaw, 1.05, 1.05, 1.05) });
        break;
      case 'pendant_light':
        metalT.push({
          matrix: makeMat(item.x, item.y + item.height * 0.5, item.z, item.yaw, 0.016, item.height, 0.016),
          color: new THREE.Color(0x282828),
        });
        shadeT.push({ matrix: makeMat(item.x, item.y, item.z, item.yaw, 0.78, 0.68, 0.78) });
        break;
      case 'ceramic_bowl':
        ceramicT.push({
          matrix: makeMat(item.x, item.y + 0.045, item.z, item.yaw, item.width / 0.14, 0.42, item.depth / 0.14),
          color: new THREE.Color(item.colorVariant > 0.5 ? 0xefe9dd : 0xc9d0c8),
        });
        break;
      case 'ceramic_mug':
        ceramicT.push({
          matrix: makeMat(item.x, item.y + 0.045, item.z, item.yaw, 0.62, 0.48, 0.62),
          color: new THREE.Color(item.colorVariant > 0.5 ? 0xd9cbb8 : 0x8ea09c),
        });
        break;
      case 'ceramic_vase':
        ceramicT.push({
          matrix: makeMat(item.x, item.y, item.z, item.yaw, item.scaleJitter, item.height / 0.24, item.scaleJitter),
          color: new THREE.Color(item.colorVariant > 0.5 ? 0xeae2d6 : 0xb57a62),
        });
        break;
      case 'ceramic_jar':
        ceramicT.push({
          matrix: makeMat(item.x, item.y, item.z, item.yaw, 0.85, item.height / 0.24, 0.85),
          color: new THREE.Color(0xdfd6c6),
        });
        break;
      case 'kettle':
        metalT.push({
          matrix: makeMat(item.x, item.y + 0.10, item.z, item.yaw, 0.18, 0.20, 0.18),
          color: new THREE.Color(0xbf8c50),
        });
        break;
      case 'cutting_board':
        woodBoxT.push({
          matrix: makeMat(item.x, item.y + 0.015, item.z, item.yaw, item.width, item.height, item.depth),
          color: new THREE.Color(0xc2925e),
        });
        break;
      case 'book_stack':
        bookT.push({
          matrix: makeMat(item.x, item.y + 0.02, item.z, item.yaw, item.width, 0.036, item.depth),
          color: new THREE.Color(0x6e352c),
        });
        bookT.push({
          matrix: makeMat(item.x + 0.01, item.y + 0.052, item.z - 0.01, item.yaw + 0.18, item.width * 0.9, 0.030, item.depth * 0.92),
          color: new THREE.Color(0x3a5248),
        });
        break;
    }
  }

  const pushInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    list: { matrix: THREE.Matrix4; color?: THREE.Color }[],
    cast = false,
  ) => {
    const inst = addInstanceMatrices(group, trackGeo(geo), mat, list, cast, true);
    if (inst) {
      drawCalls++;
      instancedMeshCount++;
    }
  };

  pushInst(new THREE.BoxGeometry(1, 0.024, 1), mats.rugMat, rugT, false);
  // Combine sofa + pillows in one sheen fabric draw call? Different template shapes, keep sofa & pillows separate (still only 22 total!)
  pushInst(buildSofaGeo(), mats.sofaFabricMat, sofaT, castShadows);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.sofaFabricMat, pillowT, false);
  pushInst(buildCurtainPairGeo(), mats.curtainMat, curtainT, false);
  pushInst(buildChairGeo(), mats.furnitureWoodMat, chairT, castShadows);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.furnitureWoodMat, woodBoxT, castShadows);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.cabinetMat, cabinetT, castShadows);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.countertopMat, counterT, false);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.frameWoodMat, frameT, false);
  pushInst(new THREE.PlaneGeometry(1, 1), mats.artCanvasMat, artT, false);
  pushInst(new THREE.CylinderGeometry(0.17, 0.125, 0.30, 12), mats.plantPotMat, potT, castShadows);
  pushInst(buildPlantLeafClusterGeo(), mats.plantLeafMat, leafT, false);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.metalMat, metalT, false);
  pushInst(buildVaseGeo(), mats.ceramicMat, ceramicT, false);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.bookMat, bookT, false);
  pushInst(new THREE.CylinderGeometry(0.14, 0.22, 0.24, 14, 1, true), mats.lampShadeMat, shadeT, false);
  pushInst(new THREE.BoxGeometry(1, 1, 1), mats.hearthStoneMat, hearthT, castShadows);
  // Merge dark TV matte panel into frame material bucket for zero extra draw calls
  if (tvT.length > 0) {
    pushInst(new THREE.BoxGeometry(1, 1, 1), mats.darkBeamMat, tvT, false);
  }

  // Hearth embers + cozy warm interior PointLight (non-shadow-casting so SwiftShader stays super fast)
  if (hearthPos) {
    const emberGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.42));
    const emberMesh = new THREE.Mesh(emberGeo, mats.hearthEmberMat);
    emberMesh.position.set(hearthPos.x + 0.30, hearthPos.y + 0.34, hearthPos.z);
    group.add(emberMesh);
    drawCalls++;
  }

  const warmLight = new THREE.PointLight(0xffc988, 3.6, 12.0, 1.5);
  warmLight.position.set(0.2, fy + room.height - 0.55, 0.1);
  group.add(warmLight);

  return {
    group,
    drawCalls,
    instancedMeshCount,
    warmLight,
    dispose: () => {
      for (const g of ownedGeos) g.dispose();
    },
  };
}

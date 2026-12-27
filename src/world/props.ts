import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BRIDGE_SPEC,
  CHALET_SITES,
  CHAPEL_SITE,
  FALLS_DECK_SPEC,
  FALLS_SPEC,
  OESCHI_LEVEL,
  PIER_SPEC,
  WATER_LEVEL,
  getTerrainHeight,
} from './terrainMath';
import type { ProceduralTexturePack } from './textures';
import { buildChaletInterior } from './interior/chaletInterior';
import { createInteriorMaterials } from './interior/interiorMaterials';
import {
  DEFAULT_CHALET_ROOM,
  solveChaletInterior,
} from './interior/placementSolver';

export interface PropsSystem {
  update: (time: number, dt: number) => void;
  setWarmLightsIntensity: (factor: number) => void;
  setSunLightHint: (dir: THREE.Vector3, color: THREE.Color) => void;
  drawCallsPerHouse: number[];
  dispose: () => void;
}

interface MistPuff {
  mesh: THREE.Sprite;
  origin: THREE.Vector3;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
}

interface SmokePuff {
  mesh: THREE.Sprite;
  origin: THREE.Vector3;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
}

function prepGeo(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function mergeBatch(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepped = parts.map(prepGeo);
  for (const p of parts) p.dispose();
  const merged = mergeGeometries(prepped, false);
  for (const p of prepped) p.dispose();
  if (!merged) throw new Error('Failed to merge chalet exterior geometries');
  return merged;
}

export function createSwissProps(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  maxAniso = 4,
  isSoftwareGl = false,
): PropsSystem {
  const warmLights: THREE.PointLight[] = [];
  const interiorLights: THREE.PointLight[] = [];
  const windowMats: THREE.MeshStandardMaterial[] = [];
  const smokePuffs: SmokePuff[] = [];
  const drawCallsPerHouse: number[] = [];
  const disposables: Array<() => void> = [];
  const interiorMats = createInteriorMaterials(maxAniso);
  disposables.push(() => interiorMats.dispose());

  // Shared PBR materials with calibrated roughness contrast
  const timberMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.timberColor,
    bumpMap: textures.timberBump,
    bumpScale: 0.18,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    color: 0x3f291b,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.15,
  });
  const shingleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.shingleColor,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.18,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.stoneColor,
    bumpMap: textures.stoneBump,
    bumpScale: 0.28,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const whitePlasterMat = new THREE.MeshStandardMaterial({
    color: 0xe6e0d2,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  const redShutterMat = new THREE.MeshStandardMaterial({
    color: 0x8f2424,
    roughness: 0.56,
    metalness: 0.04,
  });
  const greenFlowerMat = new THREE.MeshStandardMaterial({
    color: 0x2f5e2c,
    roughness: 0.85,
  });
  const geraniumMat = new THREE.MeshStandardMaterial({
    color: 0xd4374a,
    roughness: 0.65,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x2c3036,
    roughness: 0.28,
    metalness: 0.9,
    envMapIntensity: 1.25,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a44e,
    roughness: 0.2,
    metalness: 0.94,
    envMapIntensity: 1.35,
  });

  // --- 1. Enterable Traditional Swiss Timber Chalets (<40 draw calls per house) ---
  const upperWinMat = new THREE.MeshPhysicalMaterial({
    color: 0x6f94b8,
    emissive: 0xffa64d,
    emissiveIntensity: 0.08,
    roughness: 0.06,
    metalness: 0.18,
    reflectivity: 0.96,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.55,
  });
  windowMats.push(upperWinMat);
  disposables.push(() => upperWinMat.dispose());

  const buildChalet = (
    idx: number,
    x: number,
    z: number,
    yaw: number,
    scale: number,
    withSmoke: boolean,
  ) => {
    const groundY = getTerrainHeight(x, z);
    const chalet = new THREE.Group();
    chalet.position.set(x, groundY - 0.15, z);
    chalet.rotation.y = yaw;
    chalet.scale.setScalar(scale);

    // Build rule-based lived-in ground-floor interior (walls w/ cutout doorway & windows, oak floor, InstancedMesh furniture)
    const layout = solveChaletInterior({
      ...DEFAULT_CHALET_ROOM,
      id: `alpine_chalet_${idx}`,
      seed: 1291 + idx * 137,
    });
    const interior = buildChaletInterior(layout, interiorMats, !isSoftwareGl);
    chalet.add(interior.group);
    interiorLights.push(interior.warmLight);
    disposables.push(() => interior.dispose());

    // Batch exterior geometry by material so exterior adds only 8 draw calls per chalet
    const stoneParts: THREE.BufferGeometry[] = [];
    const timberParts: THREE.BufferGeometry[] = [];
    const darkParts: THREE.BufferGeometry[] = [];
    const shingleParts: THREE.BufferGeometry[] = [];
    const shutterParts: THREE.BufferGeometry[] = [];
    const winParts: THREE.BufferGeometry[] = [];
    const greenParts: THREE.BufferGeometry[] = [];
    const flowerParts: THREE.BufferGeometry[] = [];

    const addBox = (
      arr: THREE.BufferGeometry[],
      w: number,
      h: number,
      d: number,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
    ) => {
      const b = new THREE.BoxGeometry(w, h, d);
      if (rx !== 0) b.rotateX(rx);
      if (ry !== 0) b.rotateY(ry);
      b.translate(px, py, pz);
      arr.push(b);
    };

    // Deep underground stone foundation skirt (y = -2.32 .. 0.24) + 2 wide granite front entry steps
    addBox(stoneParts, 8.04, 2.56, 6.44, 0, -1.04, 0);
    // Front entry landing & granite steps leading cleanly up to doorway at floorY = 0.28
    addBox(stoneParts, 2.5, 0.44, 0.62, 0, 0.02, 3.38);
    addBox(stoneParts, 2.85, 0.36, 0.66, 0, -0.09, 3.96);

    // Stone chimney + cap rising above pitched roof
    addBox(stoneParts, 1.05, 3.6, 1.05, -2.35, 8.45, -1.2);
    addBox(stoneParts, 1.32, 0.22, 1.32, -2.35, 10.3, -1.2);

    // Upper aged larch timber cabin story seated right above ground ceiling (y = 3.38 .. 6.24)
    addBox(timberParts, 8.26, 2.86, 6.66, 0, 4.81, 0);

    // Triangular gable end walls under pitched roof
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-3.4, 0);
    gableShape.lineTo(0, 2.75);
    gableShape.lineTo(3.4, 0);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 8.26, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-4.13, 6.2, 0);
    timberParts.push(gableGeo);

    // Deep overhanging pitched alpine shingle roof + ridge beam
    addBox(shingleParts, 11.4, 0.3, 5.2, 0, 7.45, 2.1, 0.68, 0);
    addBox(shingleParts, 11.4, 0.3, 5.2, 0, 7.45, -2.1, -0.68, 0);
    addBox(darkParts, 11.55, 0.34, 0.42, 0, 9.18, 0);

    // Wraparound wooden balcony raised cleanly above front doorway (y = 3.45)
    addBox(darkParts, 8.8, 0.22, 1.55, 0, 3.45, 4.02);
    addBox(timberParts, 8.8, 0.14, 0.16, 0, 4.38, 4.72);
    addBox(timberParts, 0.16, 0.14, 1.55, -4.32, 4.38, 4.02);
    addBox(timberParts, 0.16, 0.14, 1.55, 4.32, 4.38, 4.02);
    for (let px = -4.15; px <= 4.16; px += 0.65) {
      addBox(darkParts, 0.14, 0.85, 0.08, px, 3.92, 4.72);
    }

    // Porch support timber brackets flanking front entry steps (clear of doorway!)
    addBox(darkParts, 0.18, 3.25, 0.18, -1.35, 1.82, 4.58);
    addBox(darkParts, 0.18, 3.25, 0.18, 1.35, 1.82, 4.58);

    // Geranium flower boxes draped across balcony rail
    for (const bx of [-2.4, 0, 2.4]) {
      addBox(darkParts, 1.5, 0.24, 0.3, bx, 4.42, 4.88);
      addBox(greenParts, 1.42, 0.22, 0.28, bx, 4.62, 4.88);
      for (let f = -0.5; f <= 0.51; f += 0.33) {
        const blossom = new THREE.DodecahedronGeometry(0.13, 0);
        blossom.translate(bx + f, 4.74 + Math.abs(f) * 0.06, 4.92);
        flowerParts.push(blossom);
      }
    }

    // Exterior red Swiss shutters flanking every REAL punched ground-floor window!
    for (const op of DEFAULT_CHALET_ROOM.openings) {
      if (op.kind !== 'window') continue;
      const midY = (op.bottomY + op.topY) * 0.5;
      const winH = op.topY - op.bottomY;
      const offset = op.width * 0.5 + 0.26;
      if (op.wall === 'south') {
        addBox(shutterParts, 0.42, winH, 0.07, op.center - offset, midY, 3.16);
        addBox(shutterParts, 0.42, winH, 0.07, op.center + offset, midY, 3.16);
      } else if (op.wall === 'north') {
        addBox(shutterParts, 0.42, winH, 0.07, op.center - offset, midY, -3.16);
        addBox(shutterParts, 0.42, winH, 0.07, op.center + offset, midY, -3.16);
      } else if (op.wall === 'east') {
        addBox(shutterParts, 0.07, winH, 0.42, 3.96, midY, op.center - offset);
        addBox(shutterParts, 0.07, winH, 0.42, 3.96, midY, op.center + offset);
      } else {
        addBox(shutterParts, 0.07, winH, 0.42, -3.96, midY, op.center - offset);
        addBox(shutterParts, 0.07, winH, 0.42, -3.96, midY, op.center + offset);
      }
    }

    // Upper-story cabin windows + shutters (merged!)
    const addUpperWin = (wx: number, wy: number, wz: number, rotY = 0) => {
      addBox(darkParts, 1.18, 1.18, 0.14, wx, wy, wz, 0, rotY);
      addBox(winParts, 0.96, 0.96, 0.16, wx, wy, wz, 0, rotY);
      const sx = Math.cos(rotY) * 0.78;
      const sz = -Math.sin(rotY) * 0.78;
      const nx = Math.sin(rotY) * 0.04;
      const nz = Math.cos(rotY) * 0.04;
      addBox(shutterParts, 0.42, 1.16, 0.08, wx - sx + nx, wy, wz - sz + nz, 0, rotY);
      addBox(shutterParts, 0.42, 1.16, 0.08, wx + sx + nx, wy, wz + sz + nz, 0, rotY);
    };
    addUpperWin(-2.45, 4.92, 3.34, 0);
    addUpperWin(0, 4.92, 3.34, 0);
    addUpperWin(2.45, 4.92, 3.34, 0);
    addUpperWin(0, 7.05, 3.34, 0);
    addUpperWin(4.14, 4.92, 0, Math.PI / 2);
    addUpperWin(-4.14, 4.92, 0, -Math.PI / 2);

    // Stacked firewood pile tucked neatly under the east eaves (outside the wall!)
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const log = new THREE.CylinderGeometry(0.11, 0.11, 0.68, 6);
        log.rotateZ(Math.PI / 2);
        log.translate(4.36, 0.24 + row * 0.2, -1.6 + col * 0.24);
        if (row % 2 === 0) timberParts.push(log);
        else darkParts.push(log);
      }
    }

    let exteriorDraws = 0;
    const addMerged = (
      parts: THREE.BufferGeometry[],
      mat: THREE.Material,
      castShadow: boolean,
      receiveShadow = true,
    ) => {
      if (parts.length === 0) return;
      const geo = mergeBatch(parts);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow && !isSoftwareGl;
      mesh.receiveShadow = receiveShadow;
      chalet.add(mesh);
      disposables.push(() => geo.dispose());
      exteriorDraws++;
    };

    addMerged(stoneParts, stoneMat, true, true);
    addMerged(timberParts, timberMat, true, true);
    addMerged(darkParts, darkTimberMat, true, true);
    addMerged(shingleParts, shingleMat, true, true);
    addMerged(shutterParts, redShutterMat, false, true);
    addMerged(winParts, upperWinMat, false, false);
    addMerged(greenParts, greenFlowerMat, false, false);
    addMerged(flowerParts, geraniumMat, false, false);

    drawCallsPerHouse.push(interior.drawCalls + exteriorDraws);
    scene.add(chalet);

    if (withSmoke) {
      const origin = new THREE.Vector3(-2.35, 10.55, -1.2).multiplyScalar(scale);
      origin.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      origin.add(chalet.position);
      for (let i = 0; i < 8; i++) {
        const sMat = new THREE.SpriteMaterial({
          map: textures.softPuff,
          color: 0xebeef2,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(sMat);
        sprite.position.copy(origin);
        scene.add(sprite);
        smokePuffs.push({
          mesh: sprite,
          origin: origin.clone(),
          age: (i / 8) * 6.0,
          life: 6.0,
          driftX: 0.8 + (i % 3) * 0.2,
          driftZ: -0.35 + (i % 2) * 0.3,
        });
      }
    }
  };

  buildChalet(0, CHALET_SITES[0].x, CHALET_SITES[0].z, CHALET_SITES[0].yaw, CHALET_SITES[0].scale, true);
  buildChalet(1, CHALET_SITES[1].x, CHALET_SITES[1].z, CHALET_SITES[1].yaw, CHALET_SITES[1].scale, true);
  buildChalet(2, CHALET_SITES[2].x, CHALET_SITES[2].z, CHALET_SITES[2].yaw, CHALET_SITES[2].scale, false);

  // --- 2. Wooden Lake Pier / Jetty + Hanging Lantern + Bobbing Rowboat ---
  const pierGroup = new THREE.Group();
  const pdx = PIER_SPEC.endX - PIER_SPEC.startX;
  const pdz = PIER_SPEC.endZ - PIER_SPEC.startZ;
  const pierLen = Math.hypot(pdx, pdz);
  const pierAngle = Math.atan2(pdx, pdz);
  pierGroup.position.set(PIER_SPEC.startX, PIER_SPEC.deckY, PIER_SPEC.startZ);
  pierGroup.rotation.y = pierAngle;

  // Individual wooden planks with small gaps
  const plankCount = Math.floor(pierLen / 0.44);
  const plankGeo = new THREE.BoxGeometry(PIER_SPEC.width, 0.14, 0.36);
  for (let i = 0; i < plankCount; i++) {
    const p = new THREE.Mesh(plankGeo, i % 3 === 0 ? darkTimberMat : timberMat);
    p.position.set(0, -0.05, i * 0.44 + 0.2);
    p.receiveShadow = true;
    p.castShadow = true;
    pierGroup.add(p);
  }
  // Longitudinal side stringers
  const beamGeo = new THREE.BoxGeometry(0.24, 0.26, pierLen);
  const beamL = new THREE.Mesh(beamGeo, darkTimberMat);
  beamL.position.set(-PIER_SPEC.width * 0.42, -0.22, pierLen * 0.5);
  const beamR = beamL.clone();
  beamR.position.x = PIER_SPEC.width * 0.42;
  pierGroup.add(beamL, beamR);

  // Sturdy cedar pilings driven deep into crystal lakebed
  const postGeo = new THREE.CylinderGeometry(0.16, 0.19, 5.2, 8);
  for (let z = 1.5; z <= pierLen + 0.1; z += 3.6) {
    for (const sx of [-PIER_SPEC.width * 0.46, PIER_SPEC.width * 0.46]) {
      const post = new THREE.Mesh(postGeo, darkTimberMat);
      post.position.set(sx, -1.7, z);
      post.castShadow = true;
      pierGroup.add(post);
    }
  }
  // Lantern post at tip of pier
  const lanternPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.5, 6), darkTimberMat);
  lanternPole.position.set(PIER_SPEC.width * 0.42, 1.25, pierLen - 0.5);
  pierGroup.add(lanternPole);
  const lanternArm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), ironMat);
  lanternArm.position.set(PIER_SPEC.width * 0.42 - 0.24, 2.38, pierLen - 0.5);
  pierGroup.add(lanternArm);
  const lanternBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4aa,
    emissive: 0xffaa44,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });
  windowMats.push(lanternBulbMat);
  const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.28, 6), lanternBulbMat);
  lanternGlass.position.set(PIER_SPEC.width * 0.42 - 0.48, 2.15, pierLen - 0.5);
  pierGroup.add(lanternGlass);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.14, 6), ironMat);
  lanternCap.position.set(PIER_SPEC.width * 0.42 - 0.48, 2.34, pierLen - 0.5);
  pierGroup.add(lanternCap);

  const pierLight = new THREE.PointLight(0xffb566, 2.2, 14, 2);
  pierLight.position.set(PIER_SPEC.width * 0.42 - 0.48, 2.1, pierLen - 0.5);
  pierGroup.add(pierLight);
  warmLights.push(pierLight);

  scene.add(pierGroup);

  // Gently bobbing Swiss wooden rowboat moored beside the pier
  const boat = new THREE.Group();
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, -2.0);
  hullShape.quadraticCurveTo(0.95, -0.9, 0.85, 1.5);
  hullShape.lineTo(0.55, 2.0);
  hullShape.lineTo(-0.55, 2.0);
  hullShape.lineTo(-0.85, 1.5);
  hullShape.quadraticCurveTo(-0.95, -0.9, 0, -2.0);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.56, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, timberMat);
  hull.position.y = 0.42;
  hull.castShadow = true;
  boat.add(hull);
  const seatGeo = new THREE.BoxGeometry(1.5, 0.09, 0.36);
  const seat1 = new THREE.Mesh(seatGeo, darkTimberMat);
  seat1.position.set(0, 0.36, -0.35);
  const seat2 = seat1.clone();
  seat2.position.set(0, 0.36, 0.65);
  boat.add(seat1, seat2);
  // Oars resting inside
  const oarShaft = new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6);
  oarShaft.rotateX(Math.PI / 2);
  const oarL = new THREE.Mesh(oarShaft, whitePlasterMat);
  oarL.position.set(-0.42, 0.48, 0.15);
  oarL.rotation.y = 0.12;
  const oarR = oarL.clone();
  oarR.position.x = 0.42;
  oarR.rotation.y = -0.12;
  boat.add(oarL, oarR);
  const boatBasePos = new THREE.Vector3(-23.2, WATER_LEVEL - 0.12, 16.5);
  boat.position.copy(boatBasePos);
  boat.rotation.y = 0.65;
  scene.add(boat);

  // --- 3. Aare Stone Arch Bridge over the mountain creek ---
  const bridgeGroup = new THREE.Group();
  const baseLeft = getTerrainHeight(
    BRIDGE_SPEC.x - Math.cos(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
    BRIDGE_SPEC.z - Math.sin(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
  );
  const baseRight = getTerrainHeight(
    BRIDGE_SPEC.x + Math.cos(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
    BRIDGE_SPEC.z + Math.sin(BRIDGE_SPEC.yaw) * BRIDGE_SPEC.length * 0.48,
  );
  const archBaseY = Math.max(baseLeft, baseRight);
  bridgeGroup.position.set(BRIDGE_SPEC.x, archBaseY, BRIDGE_SPEC.z);
  bridgeGroup.rotation.y = -BRIDGE_SPEC.yaw;

  const segs = 12;
  const segLen = BRIDGE_SPEC.length / segs;
  for (let i = 0; i < segs; i++) {
    const u = -1 + ((i + 0.5) / segs) * 2;
    const archY = Math.max(0, 1 - u * u) * 1.45;
    const slopeAng = Math.atan(-2 * u * 1.45 / (BRIDGE_SPEC.length * 0.5));
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.15, 0.72, BRIDGE_SPEC.width), stoneMat);
    slab.position.set(u * BRIDGE_SPEC.length * 0.5, archY - 0.22, 0);
    slab.rotation.z = slopeAng;
    slab.castShadow = true;
    slab.receiveShadow = true;
    bridgeGroup.add(slab);

    // Side granite parapets
    for (const side of [-1, 1]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.12, 0.75, 0.36), stoneMat);
      parapet.position.set(u * BRIDGE_SPEC.length * 0.5, archY + 0.46, side * (BRIDGE_SPEC.width * 0.5 - 0.18));
      parapet.rotation.z = slopeAng;
      parapet.castShadow = true;
      bridgeGroup.add(parapet);
    }
  }
  scene.add(bridgeGroup);

  // --- 4. Authentic Yellow Swiss Wanderweg Trail Signposts ---
  const addSignpost = (x: number, z: number, signs: { text: string; yaw: number; right: boolean }[]) => {
    const y = getTerrainHeight(x, z);
    const group = new THREE.Group();
    group.position.set(x, y - 0.1, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.55, 8), ironMat);
    pole.position.y = 1.25;
    pole.castShadow = true;
    group.add(pole);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), brassMat);
    finial.position.y = 2.58;
    group.add(finial);
    signs.forEach((s, idx) => {
      const tex = textures.signTexture(s.text, s.right);
      const bladeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        roughness: 0.42,
        metalness: 0.1,
      });
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.045), bladeMat);
      blade.position.set(Math.cos(s.yaw) * 0.56, 2.25 - idx * 0.34, Math.sin(s.yaw) * 0.56);
      blade.rotation.y = -s.yaw;
      blade.castShadow = true;
      group.add(blade);
    });
    scene.add(group);
  };

  addSignpost(11.5, 42.5, [
    { text: 'Brienzersee  5 min', yaw: 2.35, right: false },
    { text: 'Grindel Chalets', yaw: -0.65, right: true },
  ]);
  addSignpost(43.5, 5.2, [
    { text: 'Stone Bridge  8 min', yaw: 1.9, right: true },
    { text: 'Furka Pass  18 min', yaw: -0.25, right: true },
  ]);
  addSignpost(27.5, -45.5, [
    { text: 'Staubbach Falls', yaw: -1.48, right: true },
    { text: 'Edelweiss Cove', yaw: 3.1, right: false },
  ]);
  addSignpost(-71, 29, [
    { text: 'Oeschinensee 10m', yaw: 2.35, right: false },
    { text: 'Lake Pier', yaw: -0.35, right: true },
  ]);
  addSignpost(30, 96, [
    { text: 'Alpenkapelle 12m', yaw: 0.25, right: true },
    { text: 'Brienzersee', yaw: -1.8, right: false },
  ]);

  // --- 5. Fluttering Red-and-White Swiss Cross Flag near Main Chalet ---
  const flagGroup = new THREE.Group();
  const fx = 46.5;
  const fz = 21.5;
  flagGroup.position.set(fx, getTerrainHeight(fx, fz) - 0.1, fz);
  const fPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 7.6, 8), whitePlasterMat);
  fPole.position.y = 3.8;
  fPole.castShadow = true;
  flagGroup.add(fPole);
  const fTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), brassMat);
  fTip.position.y = 7.68;
  flagGroup.add(fTip);

  const flagGeo = new THREE.PlaneGeometry(1.9, 1.9, 10, 6);
  flagGeo.translate(0.95, 0, 0);
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.swissFlag,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(0.05, 6.5, 0);
  flagMesh.castShadow = true;
  flagGroup.add(flagMesh);
  scene.add(flagGroup);
  const flagBasePos = (flagGeo.attributes.position as THREE.BufferAttribute).array.slice() as Float32Array;

  // --- 6. Split-Rail Timber Pasture Fences lining the Trail & Chalet Meadow ---
  const buildFenceLine = (pts: [number, number][]) => {
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const y = getTerrainHeight(x, z);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.25, 0.18), darkTimberMat);
      post.position.set(x, y + 0.5, z);
      post.castShadow = true;
      scene.add(post);

      if (i < pts.length - 1) {
        const [nx, nz] = pts[i + 1];
        const ny = getTerrainHeight(nx, nz);
        const mx = (x + nx) * 0.5;
        const mz = (z + nz) * 0.5;
        const my = (y + ny) * 0.5;
        const len = Math.hypot(nx - x, nz - z);
        const ang = Math.atan2(nx - x, nz - z);
        const tilt = Math.atan2(ny - y, len);
        for (const ry of [0.46, 0.92]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, len + 0.15), timberMat);
          rail.position.set(mx, my + ry, mz);
          rail.rotation.order = 'YXZ';
          rail.rotation.y = ang;
          rail.rotation.x = -tilt;
          rail.castShadow = true;
          scene.add(rail);
        }
      }
    }
  };

  buildFenceLine([
    [22, 60],
    [20, 52],
    [16, 44],
    [22, 38],
    [30, 32],
    [38, 26],
  ]);
  buildFenceLine([
    [52, 29],
    [60, 29],
    [68, 25],
    [74, 18],
    [76, 8],
  ]);

  // --- 7. Scenic Wooden Viewing Bench overlooking Brienzersee & Weisshorn ---
  const addBench = (x: number, z: number, yaw: number) => {
    const y = getTerrainHeight(x, z);
    const bench = new THREE.Group();
    bench.position.set(x, y, z);
    bench.rotation.y = yaw;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.55), timberMat);
    seat.position.set(0, 0.48, 0);
    seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.08), timberMat);
    back.position.set(0, 0.84, -0.25);
    back.rotation.x = -0.18;
    back.castShadow = true;
    bench.add(seat, back);
    for (const lx of [-0.82, 0.82]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.48), ironMat);
      leg.position.set(lx, 0.24, 0);
      bench.add(leg);
    }
    scene.add(bench);
  };
  addBench(6.2, 38.2, Math.PI + 0.55);
  addBench(97.5, -20.5, Math.PI + 1.05);

  // --- 8. Stone Cairn Trail Markers along the high ridge ---
  const addCairn = (x: number, z: number) => {
    const y = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y - 0.05, z);
    const radii = [0.46, 0.36, 0.28, 0.2, 0.14];
    let cy = 0.14;
    for (const r of radii) {
      const s = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), stoneMat);
      s.scale.set(1.25, 0.55, 1.15);
      s.position.set(0, cy, 0);
      s.rotation.y = r * 9;
      s.castShadow = true;
      g.add(s);
      cy += r * 0.72;
    }
    scene.add(g);
  };
  addCairn(88, -10);
  addCairn(102, -23);
  addCairn(-48, -68);
  addCairn(148, -46);
  addCairn(176, -61);
  addCairn(189, -68);
  addCairn(183, -60);

  // --- 9. Warm Campfire Ring & Lantern Glow near Chalet Terrace ---
  const fireX = 45.2;
  const fireZ = 15.2;
  const fireY = getTerrainHeight(fireX, fireZ);
  const fireGroup = new THREE.Group();
  fireGroup.position.set(fireX, fireY, fireZ);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), stoneMat);
    st.scale.set(1.2, 0.7, 1.1);
    st.position.set(Math.cos(a) * 0.92, 0.1, Math.sin(a) * 0.92);
    fireGroup.add(st);
  }
  const embersMat = new THREE.MeshStandardMaterial({
    color: 0xff7b29,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.5,
    roughness: 0.9,
  });
  const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 6), embersMat);
  flameMesh.position.y = 0.36;
  fireGroup.add(flameMesh);
  const fireLight = new THREE.PointLight(0xff8e42, 3.0, 16, 2);
  fireLight.position.set(0, 0.85, 0);
  fireGroup.add(fireLight);
  warmLights.push(fireLight);
  scene.add(fireGroup);

  // --- 10. Staubbach Falls (Animated Multi-Strand Glacial Waterfall + Mist Plumes + Viewing Deck) ---
  const fallsUniforms = {
    uTime: { value: 0 },
    uSunColor: { value: new THREE.Color(0xfff5e4) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
  };
  const waterfallMat = new THREE.ShaderMaterial({
    uniforms: fallsUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float wHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i + vec2(0.0, 0.0)), wHash(i + vec2(1.0, 0.0)), u.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        // Fast falling streaks
        float t = uTime;
        float s1 = wNoise(vec2(vUv.x * 16.0, vUv.y * 5.0 + t * 2.4));
        float s2 = wNoise(vec2(vUv.x * 34.0 + 3.1, vUv.y * 9.5 + t * 3.8));
        float s3 = wNoise(vec2(vUv.x * 9.0 - 1.7, vUv.y * 2.6 + t * 1.4));
        float froth = clamp(s1 * 0.45 + s2 * 0.35 + s3 * 0.35, 0.0, 1.0);

        // Soft feathered horizontal silhouette with denser plunging core
        float edge = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 1.0, vUv.x));
        float sprayBase = smoothstep(0.0, 0.32, vUv.y);
        float topLip = 1.0 - smoothstep(0.90, 1.0, vUv.y);
        float alpha = edge * (0.48 + froth * 0.48) * mix(0.92, 0.55, 1.0 - sprayBase) * (0.65 + 0.35 * topLip);
        alpha = clamp(alpha, 0.0, 0.92);

        vec3 glacialCore = vec3(0.42, 0.72, 0.84);
        vec3 foamWhite = vec3(0.95, 0.98, 1.0);
        vec3 col = mix(glacialCore, foamWhite, smoothstep(0.32, 0.78, froth + (1.0 - vUv.y) * 0.25));
        // Subtle sunlit backlight glow through falling water mist
        col += uSunColor * pow(max(0.0, uSunDir.y * 0.65 + 0.35), 1.4) * 0.22 * froth;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const buildFallsRibbon = (offsetX: number, width: number, topOffsetY: number) => {
    const fH = FALLS_SPEC.topY - FALLS_SPEC.baseY + topOffsetY;
    const fGeo = new THREE.PlaneGeometry(width, fH, 8, 22);
    const fPos = fGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fPos.count; i++) {
      const py = fPos.getY(i);
      const u = (py + fH * 0.5) / fH; // 0 = bottom, 1 = top
      // Parabolic outward waterfall arc as it plunges off the cliff lip
      const archZ = Math.pow(1.0 - u, 1.35) * (FALLS_SPEC.baseZ - FALLS_SPEC.topZ);
      fPos.setZ(i, archZ + Math.sin(u * Math.PI) * 2.1);
      // Fan slightly wider near the misty base
      fPos.setX(i, fPos.getX(i) * (1.0 + (1.0 - u) * 0.42));
    }
    fGeo.computeVertexNormals();
    const mesh = new THREE.Mesh(fGeo, waterfallMat);
    mesh.position.set(
      FALLS_SPEC.topX + offsetX,
      FALLS_SPEC.baseY + fH * 0.5 - 0.5,
      FALLS_SPEC.topZ,
    );
    mesh.renderOrder = 3;
    scene.add(mesh);
  };
  buildFallsRibbon(0, FALLS_SPEC.width, 1.0);
  buildFallsRibbon(6.4, 3.6, -2.5);
  buildFallsRibbon(-6.1, 2.8, -1.5);

  // Rising spray mist clouds churning where Staubbach Falls hits the alpine tarn
  const mistPuffs: MistPuff[] = [];
  for (let i = 0; i < 16; i++) {
    const mMat = new THREE.SpriteMaterial({
      map: textures.softPuff,
      color: 0xf2f8fd,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mMat);
    const origin = new THREE.Vector3(
      FALLS_SPEC.baseX + ((i % 5) - 2) * 2.8,
      FALLS_SPEC.baseY + 0.8,
      FALLS_SPEC.baseZ + 1.5 + (i % 3) * 1.6,
    );
    sp.position.copy(origin);
    scene.add(sp);
    mistPuffs.push({
      mesh: sp,
      origin,
      age: (i / 16) * 5.0,
      life: 4.5 + (i % 3) * 0.8,
      driftX: ((i % 5) - 2) * 0.45,
      driftZ: 0.65 + (i % 3) * 0.25,
    });
  }

  // Timber viewing deck seated firmly on a stone terrace plinth facing Staubbach Falls
  const deckGroup = new THREE.Group();
  const deckGround = Math.min(
    getTerrainHeight(FALLS_DECK_SPEC.x, FALLS_DECK_SPEC.z),
    getTerrainHeight(FALLS_DECK_SPEC.x + 1.8, FALLS_DECK_SPEC.z),
    getTerrainHeight(FALLS_DECK_SPEC.x - 1.8, FALLS_DECK_SPEC.z),
  );
  const deckYaw = Math.atan2(
    FALLS_SPEC.baseX - FALLS_DECK_SPEC.x,
    FALLS_SPEC.baseZ - FALLS_DECK_SPEC.z,
  );
  deckGroup.position.set(FALLS_DECK_SPEC.x, deckGround + 0.18, FALLS_DECK_SPEC.z);
  deckGroup.rotation.y = deckYaw;

  const deckPlinth = new THREE.Mesh(new THREE.BoxGeometry(6.0, 3.2, 3.8), stoneMat);
  deckPlinth.position.set(0, -1.7, 0);
  deckPlinth.castShadow = true;
  deckPlinth.receiveShadow = true;
  deckGroup.add(deckPlinth);

  const deckFloor = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.26, 4.0), timberMat);
  deckFloor.castShadow = true;
  deckFloor.receiveShadow = true;
  deckGroup.add(deckFloor);
  for (const sx of [-2.75, 2.75]) {
    for (const sz of [-1.65, 1.65]) {
      const piling = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.8, 0.26), darkTimberMat);
      piling.position.set(sx, -2.4, sz);
      deckGroup.add(piling);
    }
  }
  const railFront = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 0.14), darkTimberMat);
  railFront.position.set(0, 0.96, 1.9);
  deckGroup.add(railFront);
  const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 4.0), darkTimberMat);
  railLeft.position.set(-3.0, 0.96, 0);
  const railRight = railLeft.clone();
  railRight.position.x = 3.0;
  deckGroup.add(railLeft, railRight);
  for (let rx = -2.9; rx <= 2.91; rx += 1.16) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), darkTimberMat);
    post.position.set(rx, 0.5, 1.9);
    deckGroup.add(post);
  }
  // Bench seated flush on the wooden viewing deck floor facing the waterfall
  const deckBench = new THREE.Group();
  deckBench.position.set(-1.3, 0.13, -0.55);
  const dbSeat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.52), timberMat);
  dbSeat.position.set(0, 0.46, 0);
  dbSeat.castShadow = true;
  const dbBack = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 0.08), timberMat);
  dbBack.position.set(0, 0.8, -0.24);
  dbBack.rotation.x = -0.18;
  dbBack.castShadow = true;
  deckBench.add(dbSeat, dbBack);
  for (const lx of [-0.78, 0.78]) {
    const dbLeg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.46), ironMat);
    dbLeg.position.set(lx, 0.24, 0);
    deckBench.add(dbLeg);
  }
  deckGroup.add(deckBench);
  scene.add(deckGroup);

  // --- 11. Whitewashed Swiss Alpine Chapel ("Alpenkapelle") overlooking southeast valley ---
  const chapel = new THREE.Group();
  const chY = getTerrainHeight(CHAPEL_SITE.x, CHAPEL_SITE.z);
  chapel.position.set(CHAPEL_SITE.x, chY - 0.35, CHAPEL_SITE.z);
  chapel.rotation.y = CHAPEL_SITE.yaw;

  const chPlinth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.8, 8.8), stoneMat);
  chPlinth.position.set(0, 0.2, 0);
  chPlinth.castShadow = true;
  chPlinth.receiveShadow = true;
  chapel.add(chPlinth);

  const nave = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.4, 8.0), whitePlasterMat);
  nave.position.set(0, 3.6, 0);
  nave.castShadow = true;
  nave.receiveShadow = true;
  chapel.add(nave);

  // Pitched nave roof
  const chRoofGeo = new THREE.BoxGeometry(3.65, 0.26, 9.2);
  const chRoofL = new THREE.Mesh(chRoofGeo, shingleMat);
  chRoofL.position.set(-1.52, 6.9, 0);
  chRoofL.rotation.z = 0.72;
  chRoofL.castShadow = true;
  const chRoofR = new THREE.Mesh(chRoofGeo, shingleMat);
  chRoofR.position.set(1.52, 6.9, 0);
  chRoofR.rotation.z = -0.72;
  chRoofR.castShadow = true;
  chapel.add(chRoofL, chRoofR);

  // Chapel gable end triangles
  const cgShape = new THREE.Shape();
  cgShape.moveTo(-2.65, 0);
  cgShape.lineTo(0, 2.45);
  cgShape.lineTo(2.65, 0);
  cgShape.closePath();
  const cgGeo = new THREE.ExtrudeGeometry(cgShape, { depth: 8.0, bevelEnabled: false });
  cgGeo.translate(0, 5.75, -4.0);
  const chGable = new THREE.Mesh(cgGeo, whitePlasterMat);
  chGable.castShadow = true;
  chapel.add(chGable);

  // Slender Alpine bell tower + dark shingled spire + brass bell & cross finial
  const tower = new THREE.Mesh(new THREE.BoxGeometry(2.15, 7.6, 2.15), whitePlasterMat);
  tower.position.set(0, 6.4, -3.2);
  tower.castShadow = true;
  tower.receiveShadow = true;
  chapel.add(tower);

  const belfryBell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 0.52, 10), brassMat);
  belfryBell.position.set(0, 9.45, -3.2);
  chapel.add(belfryBell);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.58, 5.2, 4), shingleMat);
  spire.position.set(0, 12.6, -3.2);
  spire.rotation.y = Math.PI / 4;
  spire.castShadow = true;
  chapel.add(spire);

  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.35, 0.1), brassMat);
  crossV.position.set(0, 15.65, -3.2);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.1), brassMat);
  crossH.position.set(0, 15.85, -3.2);
  chapel.add(crossV, crossH);

  // Arched timber portal door, stone entry steps, circular rose window & glowing lancet windows reflecting sky
  const chDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.78, 2.85, 0.16), stoneMat);
  chDoorFrame.position.set(0, 2.75, 4.02);
  const chDoor = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.55, 0.22), darkTimberMat);
  chDoor.position.set(0, 2.65, 4.03);
  const chStep1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 1.15), stoneMat);
  chStep1.position.set(0, 1.25, 4.58);
  const chStep2 = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.38, 1.55), stoneMat);
  chStep2.position.set(0, 0.85, 4.8);
  chapel.add(chDoorFrame, chDoor, chStep1, chStep2);
  const chWinMat = new THREE.MeshPhysicalMaterial({
    color: 0xdce8f4,
    emissive: 0xffb35c,
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.16,
    reflectivity: 0.95,
    clearcoat: 1.0,
    envMapIntensity: 1.5,
  });
  windowMats.push(chWinMat);
  const roseRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 8, 20), stoneMat);
  roseRing.position.set(0, 5.25, 4.05);
  const roseGlass = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), chWinMat);
  roseGlass.position.set(0, 5.25, 4.07);
  chapel.add(roseRing, roseGlass);
  for (const wz of [-1.3, 1.4]) {
    for (const sx of [-2.62, 2.62]) {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 0.72), chWinMat);
      wMesh.position.set(sx, 3.85, wz);
      chapel.add(wMesh);
    }
  }
  scene.add(chapel);

  // --- 12. Second Wooden Rowboat resting at Oeschinensee Shoreline ---
  const oeschiBoat = boat.clone();
  const oBoatBasePos = new THREE.Vector3(-126.5, OESCHI_LEVEL - 0.12, 92.5);
  oeschiBoat.position.copy(oBoatBasePos);
  oeschiBoat.rotation.y = -0.82;
  scene.add(oeschiBoat);

  const update = (time: number, dt: number) => {
    fallsUniforms.uTime.value = time;

    // Gentle lake rowboat bobbing (Brienzersee + Oeschinensee)
    boat.position.y = boatBasePos.y + Math.sin(time * 1.45) * 0.055;
    boat.rotation.z = Math.sin(time * 1.1) * 0.032;
    boat.rotation.x = Math.cos(time * 0.9) * 0.02;

    oeschiBoat.position.y = oBoatBasePos.y + Math.sin(time * 1.3 + 1.4) * 0.05;
    oeschiBoat.rotation.z = Math.sin(time * 1.0 + 0.8) * 0.028;

    // Fluttering Swiss cross flag vertex wave
    const pos = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const bx = flagBasePos[i * 3];
      const by = flagBasePos[i * 3 + 1];
      const pin = Math.min(1, bx / 1.9);
      const wave = Math.sin(time * 5.2 - bx * 3.1 + by * 0.9) * 0.22 * pin;
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;

    // Subtle hearth flame flicker
    flameMesh.scale.set(
      0.92 + Math.sin(time * 9.3) * 0.09,
      0.88 + Math.cos(time * 11.7) * 0.16,
      0.92 + Math.sin(time * 8.1) * 0.09,
    );
    fireLight.intensity = (2.8 + Math.sin(time * 7.8) * 0.45) * fireLightFactor;

    // Drifting chalet chimney smoke puffs
    for (const puff of smokePuffs) {
      puff.age += dt;
      if (puff.age >= puff.life) puff.age -= puff.life;
      const t = puff.age / puff.life;
      puff.mesh.position.set(
        puff.origin.x + t * t * 6.5 * puff.driftX + Math.sin(time * 0.8 + puff.driftX) * t * 0.7,
        puff.origin.y + t * 8.8,
        puff.origin.z + t * t * 4.2 * puff.driftZ,
      );
      const s = 0.75 + t * 3.6;
      puff.mesh.scale.set(s, s, 1);
      (puff.mesh.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.34;
    }

    // Churning mist clouds rising from Staubbach Falls plunge pool
    for (const mp of mistPuffs) {
      mp.age += dt;
      if (mp.age >= mp.life) mp.age -= mp.life;
      const t = mp.age / mp.life;
      mp.mesh.position.set(
        mp.origin.x + mp.driftX * t * 5.5 + Math.sin(time * 0.9 + mp.life) * t * 0.8,
        mp.origin.y + t * 8.2,
        mp.origin.z + mp.driftZ * t * 6.0,
      );
      const s = 3.2 + t * 9.5;
      mp.mesh.scale.set(s, s * 0.78, 1);
      (mp.mesh.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.42;
    }
  };

  let fireLightFactor = 0.4;
  const setWarmLightsIntensity = (factor: number) => {
    fireLightFactor = factor;
    for (const l of warmLights) {
      l.intensity = 3.0 * factor;
    }
    for (const il of interiorLights) {
      il.intensity = 2.6 + factor * 5.0;
    }
    for (const m of windowMats) {
      m.emissiveIntensity = 0.06 + factor * 1.15;
    }
  };

  const setSunLightHint = (dir: THREE.Vector3, color: THREE.Color) => {
    fallsUniforms.uSunDir.value.copy(dir);
    fallsUniforms.uSunColor.value.copy(color);
  };

  const dispose = () => {
    for (const fn of disposables) fn();
  };

  return { update, setWarmLightsIntensity, setSunLightHint, drawCallsPerHouse, dispose };
}

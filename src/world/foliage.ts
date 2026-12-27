import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CHALET_SITES,
  CHAPEL_SITE,
  FALLS_DECK_SPEC,
  OESCHI_CENTER,
  OESCHI_ISLET,
  OESCHI_LEVEL,
  PLAYER_SPAWN,
  WATER_LEVEL,
  createRng,
  fbm,
  getCreekDistance,
  getOeschinenseeDepthFactor,
  getTerrainHeight,
  getTerrainSlope,
  getTrailDistance,
} from './terrainMath';
import type { ProceduralTexturePack } from './textures';

export interface TreeCollider {
  x: number;
  z: number;
  radius: number;
}

export interface FoliageSystem {
  treeColliders: TreeCollider[];
  update: (time: number) => void;
  reground: () => void;
}

function createSpruceTrunkGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.11, 0.29, 4.4, 7, 2);
  trunk.translate(0, 2.2, 0);
  // Subtle organic taper twist
  const pos = trunk.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0.35) {
      const flare = 1.25 - y * 0.7;
      pos.setX(i, pos.getX(i) * flare);
      pos.setZ(i, pos.getZ(i) * flare);
    }
  }
  trunk.computeVertexNormals();
  return trunk;
}

/** Multi-tier drooping Alpine spruce boughs (8 overlapping irregular evergreen tiers) */
function createSpruceCanopyGeometry(): THREE.BufferGeometry {
  const tiers: THREE.BufferGeometry[] = [];
  const tierDefs = [
    { y: 1.5, r: 2.38, h: 2.0, segs: 11, droop: 0.42 },
    { y: 2.6, r: 2.12, h: 1.9, segs: 11, droop: 0.36 },
    { y: 3.65, r: 1.82, h: 1.85, segs: 10, droop: 0.31 },
    { y: 4.65, r: 1.5, h: 1.75, segs: 10, droop: 0.25 },
    { y: 5.6, r: 1.18, h: 1.65, segs: 9, droop: 0.2 },
    { y: 6.5, r: 0.88, h: 1.55, segs: 9, droop: 0.14 },
    { y: 7.35, r: 0.58, h: 1.4, segs: 8, droop: 0.09 },
    { y: 8.15, r: 0.28, h: 1.25, segs: 7, droop: 0.04 },
  ];

  const rng = createRng(7711);
  for (let t = 0; t < tierDefs.length; t++) {
    const def = tierDefs[t];
    const g = new THREE.ConeGeometry(def.r, def.h, def.segs, 2, false);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const baseRot = t * 0.72;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const rDist = Math.hypot(x, z);
      const angle = Math.atan2(z, x) + baseRot;
      if (y < 0.05) {
        // Organic feathery bough clusters dipping gently outward
        const lobe = 0.74 + 0.42 * Math.abs(Math.sin(angle * (def.segs * 0.5) + t * 1.1));
        const jitter = 0.88 + rng() * 0.22;
        x *= lobe * jitter;
        z *= lobe * jitter;
        y -= (rDist / Math.max(0.1, def.r)) * def.droop;
      }
      pos.setXYZ(i, x, y, z);
    }
    g.translate(0, def.y + def.h * 0.5, 0);
    g.rotateY(baseRot);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    // Remap radial bough UVs cleanly so needle sprays flow outward along each drooping tier
    const pAttr = nonIdx.attributes.position as THREE.BufferAttribute;
    const uvs = new Float32Array(pAttr.count * 2);
    for (let i = 0; i < pAttr.count; i++) {
      const px = pAttr.getX(i);
      const py = pAttr.getY(i);
      const pz = pAttr.getZ(i);
      const ang = Math.atan2(pz, px) / (Math.PI * 2) + 0.5;
      const rad = Math.hypot(px, pz) / Math.max(0.2, def.r);
      uvs[i * 2] = ang * 3.0;
      uvs[i * 2 + 1] = rad * 1.4 + (py - def.y) * 0.25;
    }
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    nonIdx.computeVertexNormals();
    tiers.push(nonIdx);
  }
  const merged = mergeGeometries(tiers, false);
  for (const t of tiers) t.dispose();
  if (!merged) throw new Error('Failed to merge spruce canopy geometry');
  return merged;
}

/** Graceful European Larch / Meadow birch cluster canopy */
function createLarchCanopyGeometry(): THREE.BufferGeometry {
  const puffs: THREE.BufferGeometry[] = [];
  const defs = [
    { x: 0, y: 4.5, z: 0, r: 1.55, sy: 1.35 },
    { x: 0.9, y: 3.9, z: 0.5, r: 1.15, sy: 1.05 },
    { x: -0.85, y: 4.1, z: -0.45, r: 1.1, sy: 1.1 },
    { x: 0.2, y: 5.5, z: -0.2, r: 1.05, sy: 1.25 },
    { x: -0.5, y: 3.6, z: 0.8, r: 0.95, sy: 0.9 },
  ];
  const rng = createRng(8821);
  for (const d of defs) {
    const g = new THREE.IcosahedronGeometry(d.r, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const s = 0.85 + rng() * 0.3;
      pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * d.sy * s, pos.getZ(i) * s);
    }
    g.translate(d.x, d.y, d.z);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    const pAttr = nonIdx.attributes.position as THREE.BufferAttribute;
    const uvs = new Float32Array(pAttr.count * 2);
    for (let i = 0; i < pAttr.count; i++) {
      uvs[i * 2] = (pAttr.getX(i) + pAttr.getZ(i)) * 0.35 + 0.5;
      uvs[i * 2 + 1] = (pAttr.getY(i) - 3.0) * 0.35;
    }
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    nonIdx.computeVertexNormals();
    puffs.push(nonIdx);
  }
  const merged = mergeGeometries(puffs, false);
  for (const p of puffs) p.dispose();
  if (!merged) throw new Error('Failed to merge larch canopy geometry');
  return merged;
}

/** Soft, natural low meadow grass tuft (slender curving blades that blend cleanly into terrain) */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const angles = [0, 0.78, 1.57, 2.35, 3.14, 3.92, 4.71, 5.5];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const h = 0.22 + (i % 3) * 0.08;
    const w = 0.032;
    const g = new THREE.BufferGeometry();
    const ox = Math.cos(a) * 0.14;
    const oz = Math.sin(a) * 0.14;
    const dx = -Math.sin(a) * w;
    const dz = Math.cos(a) * w;
    const leanX = Math.cos(a) * 0.14;
    const leanZ = Math.sin(a) * 0.14;
    const verts = new Float32Array([
      ox - dx, 0, oz - dz,
      ox + dx, 0, oz + dz,
      ox + leanX, h, oz + leanZ,
    ]);
    const normals = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]);
    // Deep root AO green at ground base fading softly to bright sunlit tip so tufts merge naturally with meadow splat texture
    const colors = new Float32Array([
      0.42, 0.52, 0.34,
      0.42, 0.52, 0.34,
      1.18, 1.24, 0.94,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    blades.push(g);
  }
  const merged = mergeGeometries(blades, false);
  for (const b of blades) b.dispose();
  if (!merged) throw new Error('Failed to merge grass tuft geometry');
  return merged;
}

/** Grounded cluster of alpine wildflower blossoms (small crisp petals seated tightly in grass) */
function createWildflowerGeometry(): THREE.BufferGeometry {
  const heads: THREE.BufferGeometry[] = [];
  const offsets = [
    [0, 0.22, 0, 0.068],
    [0.12, 0.17, 0.08, 0.052],
    [-0.1, 0.2, -0.06, 0.058],
    [0.04, 0.15, -0.12, 0.048],
  ];
  for (const [ox, oy, oz, r] of offsets) {
    const g = new THREE.OctahedronGeometry(r, 0);
    g.scale(1.15, 0.45, 1.15);
    g.translate(ox, oy, oz);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    nonIdx.deleteAttribute('uv');
    nonIdx.computeVertexNormals();
    heads.push(nonIdx);
  }
  const merged = mergeGeometries(heads, false);
  for (const h of heads) h.dispose();
  if (!merged) throw new Error('Failed to merge wildflower geometry');
  return merged;
}

export function createSwissFoliage(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
): FoliageSystem {
  const rng = createRng(42069);
  const treeColliders: TreeCollider[] = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Shared wind uniform injected into foliage & grass materials
  const windTime = { value: 0 };

  const injectWindSway = (mat: THREE.MeshStandardMaterial, amplitude: number, heightFactor: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windTime;
      shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        float hMask = clamp(position.y * ${heightFactor.toFixed(3)}, 0.0, 1.8);
        #ifdef USE_INSTANCING
          vec3 wOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 wOrigin = vec3(0.0);
        #endif
        float gust = sin(uWindTime * 1.45 + wOrigin.x * 0.14 + wOrigin.z * 0.11);
        float flutter = cos(uWindTime * 2.6 + wOrigin.z * 0.22 - wOrigin.x * 0.16) * 0.35;
        transformed.x += (gust + flutter) * ${amplitude.toFixed(4)} * hMask;
        transformed.z += (gust * 0.6 - flutter * 0.5) * ${amplitude.toFixed(4)} * hMask;
        `,
      );
    };
  };

  // --- 1. Gather tree placements (spruce groves flanking meadows, hills, shoreline clusters; clear sightline from spawn to lake & Weisshorn) ---
  const spruceMatrices: THREE.Matrix4[] = [];
  const spruceColors: THREE.Color[] = [];
  const larchMatrices: THREE.Matrix4[] = [];
  const larchColors: THREE.Color[] = [];

  const isNearBlockedZone = (x: number, z: number): boolean => {
    if (getTrailDistance(x, z) < 4.6) return true;
    if (getCreekDistance(x, z).dist < 5.5) return true;
    // Keep spawn meadow vista wide open toward lake & Weisshorn peak
    if (Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z) < 14) return true;
    // Clear viewing corridor directly in front of player to lake pier
    if (x > -24 && x < 26 && z > 10 && z < 60 && Math.hypot(x - 0, z - 34) < 20) return true;
    // Keep Staubbach Falls viewing terrace & plunge sightline clear
    if (Math.hypot(x - FALLS_DECK_SPEC.x, z - FALLS_DECK_SPEC.z) < 12) return true;
    // Keep Alpenkapelle chapel knoll uncluttered
    if (Math.hypot(x - CHAPEL_SITE.x, z - CHAPEL_SITE.z) < 12.5) return true;
    // Keep Oeschinensee water surface clear (islet handled explicitly below)
    if (getOeschinenseeDepthFactor(x, z) > 0.15 && Math.hypot(x - OESCHI_ISLET.x, z - OESCHI_ISLET.z) > OESCHI_ISLET.r * 0.9) return true;
    // Keep chalets clear
    for (const c of CHALET_SITES) {
      if (Math.hypot(x - c.x, z - c.z) < c.radius + 5.8) return true;
    }
    return false;
  };

  const sprucePalette = [
    0xddebe0, // light tint multipliers so rich needle texture stays vivid & naturally varied
    0xc8e0cd,
    0xbfd4c4,
    0xe4f0e0,
    0xd4e2c8,
  ];
  const larchPalette = [
    0xeaf0d4,
    0xf5eab8,
    0xe2d8a8,
    0xd8e8c8,
  ];

  // Hand-curated iconic pine cluster crowning the mossy Oeschinensee islet
  const isletTrees = [
    [0, 0, 1.25],
    [3.1, -1.8, 0.96],
    [-2.8, 2.2, 1.05],
    [-1.4, -3.2, 0.85],
  ];
  for (const [ox, oz, sc] of isletTrees) {
    const ix = OESCHI_ISLET.x + ox;
    const iz = OESCHI_ISLET.z + oz;
    const ih = getTerrainHeight(ix, iz);
    if (ih < OESCHI_LEVEL + 0.4) continue;
    dummy.position.set(ix, ih - 0.3, iz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    spruceMatrices.push(dummy.matrix.clone());
    color.setHex(0xd4e8d6);
    spruceColors.push(color.clone());
  }

  // Expansive spruce groves carpeting valley flanks, Oeschinensee hills & high alpine timberline
  for (let i = 0; i < 4200 && spruceMatrices.length < 920; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = 28 + Math.pow(rng(), 0.68) * 315;
    const x = Math.cos(angle) * rad + (rng() - 0.5) * 20;
    const z = Math.sin(angle) * rad + (rng() - 0.5) * 20;
    const h = getTerrainHeight(x, z);
    const slope = getTerrainSlope(x, z);
    if (h < WATER_LEVEL + 1.35 || h > 52 || slope > 0.28) continue;
    if (isNearBlockedZone(x, z)) continue;

    // Clump naturally via FBM forest density
    const grove = fbm(x * 0.022 + 6.4, z * 0.022 - 2.2, 2);
    // Higher elevation slopes get denser alpine timberline spruce forests
    const threshold = h > 14 ? -0.35 : 0.0;
    if (grove < threshold && rng() > 0.16) continue;

    // Slight spacing check against recent trees
    let tooClose = false;
    for (let k = Math.max(0, treeColliders.length - 90); k < treeColliders.length; k++) {
      const tc = treeColliders[k];
      if (Math.hypot(x - tc.x, z - tc.z) < 4.5) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const scale = 0.78 + rng() * 0.78;
    dummy.position.set(x, h - 0.28, z);
    dummy.rotation.set((rng() - 0.5) * 0.04, rng() * Math.PI * 2, (rng() - 0.5) * 0.04);
    dummy.scale.set(scale * (0.9 + rng() * 0.2), scale * (0.95 + rng() * 0.25), scale * (0.9 + rng() * 0.2));
    dummy.updateMatrix();
    spruceMatrices.push(dummy.matrix.clone());

    color.setHex(sprucePalette[Math.floor(rng() * sprucePalette.length)]);
    // Subtle sun-bleached warmth at higher altitude
    if (h > 30) color.lerp(new THREE.Color(0x4b6a4e), 0.28);
    spruceColors.push(color.clone());
    treeColliders.push({ x, z, radius: 0.52 * scale });
  }

  // Meadow Larch & golden autumn accent trees scattered across trails, chalets, Oeschinensee & chapel ridge
  for (let i = 0; i < 1100 && larchMatrices.length < 180; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = 32 + rng() * 235;
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    const h = getTerrainHeight(x, z);
    const slope = getTerrainSlope(x, z);
    if (h < WATER_LEVEL + 1.5 || h > 30 || slope > 0.24) continue;
    if (isNearBlockedZone(x, z)) continue;

    const scale = 0.78 + rng() * 0.5;
    dummy.position.set(x, h - 0.22, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    larchMatrices.push(dummy.matrix.clone());

    color.setHex(larchPalette[Math.floor(rng() * larchPalette.length)]);
    larchColors.push(color.clone());
    treeColliders.push({ x, z, radius: 0.42 * scale });
  }

  // Build Spruce InstancedMeshes with fissured bark & botanical needle sprays
  const trunkGeo = createSpruceTrunkGeometry();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.barkColor,
    bumpMap: textures.barkBump,
    bumpScale: 0.34,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });

  const spruceCanopyGeo = createSpruceCanopyGeometry();
  const spruceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.spruceNeedleColor,
    bumpMap: textures.spruceNeedleBump,
    bumpScale: 0.24,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  injectWindSway(spruceMat, 0.12, 0.11);

  let spTrunksRef: THREE.InstancedMesh | null = null;
  let spCrownsRef: THREE.InstancedMesh | null = null;
  if (spruceMatrices.length > 0) {
    const spTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spruceMatrices.length);
    const spCrowns = new THREE.InstancedMesh(spruceCanopyGeo, spruceMat, spruceMatrices.length);
    spTrunks.castShadow = true;
    spTrunks.receiveShadow = true;
    spCrowns.castShadow = true;
    spCrowns.receiveShadow = true;
    for (let i = 0; i < spruceMatrices.length; i++) {
      spTrunks.setMatrixAt(i, spruceMatrices[i]);
      spCrowns.setMatrixAt(i, spruceMatrices[i]);
      spCrowns.setColorAt(i, spruceColors[i]);
    }
    spTrunks.instanceMatrix.needsUpdate = true;
    spCrowns.instanceMatrix.needsUpdate = true;
    if (spCrowns.instanceColor) spCrowns.instanceColor.needsUpdate = true;
    spTrunks.computeBoundingSphere();
    spCrowns.computeBoundingSphere();
    scene.add(spTrunks, spCrowns);
    spTrunksRef = spTrunks;
    spCrownsRef = spCrowns;
  }

  // Build Larch InstancedMeshes with botanical feathery foliage texture
  const larchTrunkGeo = new THREE.CylinderGeometry(0.09, 0.22, 4.0, 6);
  larchTrunkGeo.translate(0, 2.0, 0);
  const larchCanopyGeo = createLarchCanopyGeometry();
  const larchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.larchLeafColor,
    bumpMap: textures.larchLeafBump,
    bumpScale: 0.20,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  injectWindSway(larchMat, 0.16, 0.13);

  let lrTrunksRef: THREE.InstancedMesh | null = null;
  let lrCrownsRef: THREE.InstancedMesh | null = null;
  if (larchMatrices.length > 0) {
    const lrTrunks = new THREE.InstancedMesh(larchTrunkGeo, trunkMat, larchMatrices.length);
    const lrCrowns = new THREE.InstancedMesh(larchCanopyGeo, larchMat, larchMatrices.length);
    lrTrunks.castShadow = true;
    lrCrowns.castShadow = true;
    lrCrowns.receiveShadow = true;
    for (let i = 0; i < larchMatrices.length; i++) {
      lrTrunks.setMatrixAt(i, larchMatrices[i]);
      lrCrowns.setMatrixAt(i, larchMatrices[i]);
      lrCrowns.setColorAt(i, larchColors[i]);
    }
    lrTrunks.instanceMatrix.needsUpdate = true;
    lrCrowns.instanceMatrix.needsUpdate = true;
    if (lrCrowns.instanceColor) lrCrowns.instanceColor.needsUpdate = true;
    lrTrunks.computeBoundingSphere();
    lrCrowns.computeBoundingSphere();
    scene.add(lrTrunks, lrCrowns);
    lrTrunksRef = lrTrunks;
    lrCrownsRef = lrCrowns;
  }

  // --- 2. Granite Boulders & Shoreline Stones (sealed position-hashed displacement — zero shattered triangles!) ---
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  const rockVertCache = new Map<string, [number, number, number]>();
  const hashCoord = (x: number, y: number, z: number, seed: number): number => {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.3) * 43758.5453123;
    return s - Math.floor(s);
  };
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const key = `${Math.round(vx * 1000)}_${Math.round(vy * 1000)}_${Math.round(vz * 1000)}`;
    let mapped = rockVertCache.get(key);
    if (!mapped) {
      const f = 0.80 + hashCoord(vx, vy, vz, 1.0) * 0.36;
      const fy = 0.56 + hashCoord(vx, vy, vz, 2.0) * 0.32;
      mapped = [vx * f, vy * fy, vz * f];
      rockVertCache.set(key, mapped);
    }
    rPos.setXYZ(i, mapped[0], mapped[1], mapped[2]);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: textures.stoneBump,
    bumpScale: 0.28,
    roughness: 0.91,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });

  const rockCount = 340;
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  let placedRocks = 0;
  for (let i = 0; i < 3200 && placedRocks < rockCount; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = 22 + rng() * 245;
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    // Keep spawn trail & hero lake viewing corridor free of intrusive boulders
    if (Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z) < 20) continue;
    if (x > -20 && x < 28 && z > 18 && z < 60) continue;
    if (Math.hypot(x - FALLS_DECK_SPEC.x, z - FALLS_DECK_SPEC.z) < 12) continue;
    if (Math.hypot(x - CHAPEL_SITE.x, z - CHAPEL_SITE.z) < 13) continue;
    if (getTrailDistance(x, z) < 3.6) continue;

    const h = getTerrainHeight(x, z);
    const slope = getTerrainSlope(x, z);
    // Avoid placing detached pebbles/boulders high up on steep snow slopes
    if (h > 34 || slope > 0.28) continue;

    const isShore =
      (h > WATER_LEVEL - 0.35 && h < WATER_LEVEL + 1.35) ||
      (Math.hypot(x - OESCHI_CENTER.x, z - OESCHI_CENTER.z) < 62 && h > OESCHI_LEVEL - 0.4 && h < OESCHI_LEVEL + 1.45);
    const isCreekBank = getCreekDistance(x, z).dist < 4.5 && getCreekDistance(x, z).dist > 1.7;
    const isFoothillRock = h > 16 && h <= 34 && slope > 0.12;
    if (!isShore && !isCreekBank && !isFoothillRock && rng() > 0.045) continue;

    const sx = isShore ? 0.55 + rng() * 1.1 : 0.85 + rng() * 1.75;
    const sy = sx * (0.48 + rng() * 0.38);
    const sz = sx * (0.75 + rng() * 0.45);
    dummy.position.set(x, h - sy * 0.42, z);
    dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(placedRocks, dummy.matrix);

    const tone = isShore ? 0.36 + rng() * 0.16 : 0.30 + rng() * 0.18;
    color.setRGB(tone, tone * 0.99, tone * 0.96);
    if (rng() > 0.55 && h > 1.0 && h < 24) {
      color.lerp(new THREE.Color(0x4a5e3c), 0.36);
    }
    rockMesh.setColorAt(placedRocks, color);
    if (sx > 1.25) {
      treeColliders.push({ x, z, radius: sx * 0.65 });
    }
    placedRocks++;
  }
  rockMesh.count = placedRocks;
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  rockMesh.computeBoundingSphere();
  scene.add(rockMesh);

  // --- 3. Lush Swaying Grass Tufts across the Open Meadows ---
  const grassGeo = createGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.14,
    side: THREE.DoubleSide,
  });
  injectWindSway(grassMat, 0.11, 2.2);

  const grassMax = 10500;
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassMax);
  grassMesh.receiveShadow = true;
  grassMesh.castShadow = false;
  let placedGrass = 0;
  const grassColors = [0x4c842e, 0x5d9637, 0x6ea33f, 0x4e8631, 0x3f7328];
  for (let i = 0; i < 30000 && placedGrass < grassMax; i++) {
    // Cluster 65% around core valley meadows & 35% near expanded Oeschinensee/chapel pastures
    const inCore = i < 20000;
    const angle = rng() * Math.PI * 2;
    const rad = inCore ? Math.pow(rng(), 0.72) * 145 : Math.pow(rng(), 0.65) * 115;
    const cx = inCore ? 8 : rng() > 0.45 ? OESCHI_CENTER.x : CHAPEL_SITE.x;
    const cz = inCore ? 26 : rng() > 0.45 ? OESCHI_CENTER.z : CHAPEL_SITE.z;
    const x = Math.cos(angle) * rad + cx;
    const z = Math.sin(angle) * rad + cz;
    const h = getTerrainHeight(x, z);
    const slope = getTerrainSlope(x, z);
    if (h < WATER_LEVEL + 0.72 || h > 30 || slope > 0.28) continue;
    if (getOeschinenseeDepthFactor(x, z) > 0.05) continue;
    if (getTrailDistance(x, z) < 1.55) continue;
    if (getCreekDistance(x, z).dist < 2.2) continue;

    let insideChalet = false;
    for (const ch of CHALET_SITES) {
      if (Math.hypot(x - ch.x, z - ch.z) < ch.radius + 1.2) {
        insideChalet = true;
        break;
      }
    }
    if (insideChalet || Math.hypot(x - CHAPEL_SITE.x, z - CHAPEL_SITE.z) < CHAPEL_SITE.radius + 1.5) continue;

    const sc = 0.8 + rng() * 0.95;
    dummy.position.set(x, h - 0.04, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.8 + rng() * 0.45), sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(placedGrass, dummy.matrix);
    color.setHex(grassColors[Math.floor(rng() * grassColors.length)]);
    grassMesh.setColorAt(placedGrass, color);
    placedGrass++;
  }
  grassMesh.count = placedGrass;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  scene.add(grassMesh);

  // --- 4. Alpine Wildflower Clusters ---
  const flowerGeo = createWildflowerGeometry();
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  injectWindSway(flowerMat, 0.1, 1.8);

  const flowerMax = 1850;
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerMax);
  flowerMesh.receiveShadow = false;
  flowerMesh.castShadow = false;
  const flowerPalette = [
    0xfaf9f2, // Edelweiss cream-white
    0xf5cf45, // Alpine buttercup gold
    0x3f75e0, // Gentian blue
    0xd95f83, // Alpine rose pink
    0xe8d9ef, // Pale crocus lavender
  ];
  let placedFlowers = 0;
  for (let i = 0; i < 9500 && placedFlowers < flowerMax; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.72) * 215;
    const x = Math.cos(angle) * rad + 6;
    const z = Math.sin(angle) * rad + 18;
    const h = getTerrainHeight(x, z);
    if (h < WATER_LEVEL + 1.0 || h > 29 || getTerrainSlope(x, z) > 0.24) continue;
    if (getOeschinenseeDepthFactor(x, z) > 0.05) continue;
    if (getTrailDistance(x, z) < 1.35) continue;
    if (getCreekDistance(x, z).dist < 2.6) continue;

    // Natural wildflower patch clumping
    const patch = fbm(x * 0.075 + 11.2, z * 0.075 - 4.7, 2);
    if (patch < -0.08) continue;

    const sc = 0.8 + rng() * 0.78;
    dummy.position.set(x, h - 0.02, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(placedFlowers, dummy.matrix);

    // Group color by patch so meadows look like real floral carpets
    const colorIdx = Math.abs(Math.floor((patch + 1.0) * 3.8 + x * 0.02)) % flowerPalette.length;
    color.setHex(flowerPalette[colorIdx]);
    flowerMesh.setColorAt(placedFlowers, color);
    placedFlowers++;
  }
  flowerMesh.count = placedFlowers;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.computeBoundingSphere();
  scene.add(flowerMesh);

  const regroundInstanced = (mesh: THREE.InstancedMesh | null, yOffset: number) => {
    if (!mesh) return;
    const arr = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < mesh.count; i++) {
      const base = i * 16;
      const x = arr[base + 12];
      const z = arr[base + 14];
      arr[base + 13] = getTerrainHeight(x, z) - yOffset;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  const reground = () => {
    regroundInstanced(spTrunksRef, 0.28);
    regroundInstanced(spCrownsRef, 0.28);
    regroundInstanced(lrTrunksRef, 0.22);
    regroundInstanced(lrCrownsRef, 0.22);
    regroundInstanced(rockMesh, 0.34);
    regroundInstanced(grassMesh, 0.04);
    regroundInstanced(flowerMesh, 0.02);
  };

  return {
    treeColliders,
    update: (time: number) => {
      windTime.value = time;
    },
    reground,
  };
}

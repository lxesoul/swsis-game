import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';

export interface PlayerAnimState {
  speed: number; // horizontal ground speed m/s
  isSprinting: boolean;
  isGrounded: boolean;
  vy: number;
  inWater: boolean;
  walkPhase: number; // distance-synced phase
  landSquash: number; // 0..1 decays after landing
}

export interface PlayerRig {
  group: THREE.Group;
  shadowDisc: THREE.Mesh;
  updateAnimation: (dt: number, time: number, state: PlayerAnimState) => void;
  setShadowPosition: (x: number, groundY: number, z: number, playerY: number) => void;
}

/** Generate subtle woven outdoor ripstop/canvas fabric bump texture */
function createFabricBumpTexture(size: number, scale: number, contrast: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const weaveA = Math.sin(x * scale) * 0.5 + 0.5;
      const weaveB = Math.sin(y * scale) * 0.5 + 0.5;
      const rip = x % 16 === 0 || y % 16 === 0 ? 0.14 : 0;
      const grain = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const n = (grain - Math.floor(grain)) * 0.18;
      const v = Math.max(
        0,
        Math.min(255, Math.round(128 + (weaveA * 0.45 + weaveB * 0.45 + rip + n - 0.55) * contrast)),
      );
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/** Procedural fabric albedo texture with soft tonal weave, vertical seam & natural fold variation */
function createFabricAlbedoTexture(
  baseHex: string,
  darkHex: string,
  highlightHex: string,
  addSeamLines = true,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, highlightHex);
  grad.addColorStop(0.55, baseHex);
  grad.addColorStop(1, darkHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Micro weave fibers & slight fabric tonal mottling
  for (let i = 0; i < 650; i++) {
    const px = (i * 29.3) % size;
    const py = (i * 47.7) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(px, py, 3, 2);
  }
  // Soft horizontal crease folds for organic outdoor cloth feel
  for (let y = 18; y < size; y += 26) {
    const f = ctx.createLinearGradient(0, y - 5, 0, y + 6);
    f.addColorStop(0, 'rgba(0,0,0,0)');
    f.addColorStop(0.45, 'rgba(0,0,0,0.08)');
    f.addColorStop(0.7, 'rgba(255,255,255,0.045)');
    f.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = f;
    ctx.fillRect(0, y - 5, size, 11);
  }
  if (addSeamLines) {
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.lineTo(32, size);
    ctx.moveTo(96, 0);
    ctx.lineTo(96, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Generate soft ribbed knit texture for the merino alpine beanie */
function createKnitBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 6) {
    const g = ctx.createLinearGradient(x, 0, x + 6, 0);
    g.addColorStop(0, '#484848');
    g.addColorStop(0.5, '#d0d0d0');
    g.addColorStop(1, '#484848');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 6, 128);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < 128; y += 5) {
    ctx.fillRect(0, y, 128, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1.5);
  tex.needsUpdate = true;
  return tex;
}

/** Subtle organic human hair strand texture */
function createHairTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#3a271b');
  bg.addColorStop(1, '#261910');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 240; i++) {
    const x = (i * 5.7) % 128;
    const tone = i % 4 === 0 ? '#664833' : i % 3 === 0 ? '#4d3524' : '#2a1c13';
    ctx.strokeStyle = tone;
    ctx.lineWidth = 1.0 + (i % 3) * 0.45;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + Math.sin(i * 0.7) * 5, 42, x - Math.cos(i * 0.6) * 5, 86, x + 1.5, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Realistic human skin albedo map with subtle natural tonal warmth & blush variation */
function createSkinTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#e5bfa6');
  grad.addColorStop(0.55, '#dcae91');
  grad.addColorStop(1, '#cc987a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) {
    const px = (i * 37.7) % 128;
    const py = (i * 53.3) % 128;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(180,105,82,0.055)' : 'rgba(255,228,206,0.05)';
    ctx.fillRect(px, py, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Tiny Swiss cross embroidered jacket shoulder patch */
function createSwissPatchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#a41e22';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#f2ede4';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 56, 56);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(25, 14, 14, 36);
  ctx.fillRect(14, 25, 36, 14);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Sculpt a smooth organic LatheGeometry from [radius, y] profile points */
function createLatheProfile(
  profile: [number, number][],
  radialSegments = 22,
  scaleX = 1,
  scaleZ = 1,
): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  if (scaleX !== 1 || scaleZ !== 1) {
    geo.scale(scaleX, 1, scaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createRealisticHiker(textures: ProceduralTexturePack): PlayerRig {
  const group = new THREE.Group();

  const ripstopBump = createFabricBumpTexture(128, 1.35, 38);
  const canvasBump = createFabricBumpTexture(128, 0.9, 52);
  const knitBump = createKnitBumpTexture();
  const hairTex = createHairTexture();
  const skinTex = createSkinTexture();
  const swissPatchTex = createSwissPatchTexture();

  const jacketAlbedo = createFabricAlbedoTexture('#9e2b29', '#751f1e', '#b83c39', true);
  const pantsAlbedo = createFabricAlbedoTexture('#4b5650', '#39423d', '#5d6861', true);
  const packAlbedo = createFabricAlbedoTexture('#465445', '#2e382e', '#566654', true);
  const beanieAlbedo = createFabricAlbedoTexture('#2b3847', '#1c2631', '#3b4a5c', false);

  // Calibrated realistic PBR outdoor hiking materials
  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: jacketAlbedo,
    bumpMap: ripstopBump,
    bumpScale: 0.015,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.28,
  });
  const jacketDarkMat = new THREE.MeshStandardMaterial({
    color: 0x262d34,
    bumpMap: ripstopBump,
    bumpScale: 0.016,
    roughness: 0.80,
    metalness: 0.03,
    envMapIntensity: 0.24,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x353c42,
    bumpMap: knitBump,
    bumpScale: 0.018,
    roughness: 0.94,
    metalness: 0.0,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pantsAlbedo,
    bumpMap: canvasBump,
    bumpScale: 0.016,
    roughness: 0.88,
    metalness: 0.01,
    envMapIntensity: 0.20,
  });
  const bootLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x563621, // oiled saddle-brown full-grain hiking leather
    bumpMap: canvasBump,
    bumpScale: 0.020,
    roughness: 0.56,
    metalness: 0.04,
    envMapIntensity: 0.30,
  });
  const bootCollarMat = new THREE.MeshStandardMaterial({
    color: 0x3a2c24,
    bumpMap: canvasBump,
    bumpScale: 0.012,
    roughness: 0.86,
  });
  const midsoleMat = new THREE.MeshStandardMaterial({
    color: 0xc2b39c, // subtle tan EVA midsole accent line
    roughness: 0.88,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0x191b1e,
    roughness: 0.94,
    envMapIntensity: 0.14,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: packAlbedo,
    bumpMap: canvasBump,
    bumpScale: 0.024,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.20,
  });
  const packAccentMat = new THREE.MeshStandardMaterial({
    color: 0x262c28,
    bumpMap: ripstopBump,
    bumpScale: 0.018,
    roughness: 0.86,
    metalness: 0.03,
  });
  const leatherStrapMat = new THREE.MeshStandardMaterial({
    color: 0x4b2e1b,
    roughness: 0.56,
    metalness: 0.04,
  });
  const fleeceRollMat = new THREE.MeshStandardMaterial({
    color: 0x9c8667, // natural oatmeal wool/fleece roll
    bumpMap: knitBump,
    bumpScale: 0.020,
    roughness: 0.95,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: skinTex,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xb67465,
    roughness: 0.58,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hairTex,
    bumpMap: hairTex,
    bumpScale: 0.018,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.28,
  });
  const beanieMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: beanieAlbedo,
    bumpMap: knitBump,
    bumpScale: 0.026,
    roughness: 0.95,
    envMapIntensity: 0.16,
  });
  const poleShaftMat = new THREE.MeshStandardMaterial({
    color: 0x2d333a, // matte carbon-graphite trekking shafts
    roughness: 0.36,
    metalness: 0.62,
    envMapIntensity: 0.65,
  });
  const poleMetalMat = new THREE.MeshStandardMaterial({
    color: 0x9aa6b2, // anodized brushed titanium tip/details
    roughness: 0.26,
    metalness: 0.88,
    envMapIntensity: 1.15,
  });
  const flaskMat = new THREE.MeshStandardMaterial({
    color: 0x3b4852, // muted slate anodized flask (tucked discreetly)
    roughness: 0.34,
    metalness: 0.78,
    envMapIntensity: 0.95,
  });
  const corkMat = new THREE.MeshStandardMaterial({
    color: 0xb78b5e,
    bumpMap: canvasBump,
    bumpScale: 0.02,
    roughness: 0.9,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4ad60,
    roughness: 0.24,
    metalness: 0.92,
    envMapIntensity: 1.3,
  });
  const patchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: swissPatchTex,
    roughness: 0.84,
  });
  const visorGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x101822,
    roughness: 0.06,
    metalness: 0.55,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.65,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0xb85838, // muted burnt-terracotta dynamic climbing rope
    bumpMap: knitBump,
    bumpScale: 0.022,
    roughness: 0.88,
  });

  // Master body pivot (squash-and-stretch & vertical bob)
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Hips / Pelvis (~0.94m above soles: thigh 0.42 + calf 0.40 + ankle-to-sole 0.12)
  const hips = new THREE.Group();
  hips.position.set(0, 0.94, 0);
  bodyPivot.add(hips);

  // Smooth sculpted anatomical pelvis & glute curve (no flat shelf underneath)
  const pelvisGeo = createLatheProfile(
    [
      [0.088, -0.105],
      [0.145, -0.055],
      [0.162, 0.0],
      [0.156, 0.065],
      [0.142, 0.11],
    ],
    24,
    1.08,
    0.84,
  );
  const pelvisMesh = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  hips.add(pelvisMesh);

  // Subtle organic glute fullness lobes so rear silhouette reads genuinely human
  for (const sx of [-1, 1]) {
    const glute = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), pantsMat);
    glute.scale.set(0.95, 1.02, 0.82);
    glute.position.set(sx * 0.068, -0.025, -0.058);
    glute.castShadow = true;
    glute.receiveShadow = true;
    hips.add(glute);
  }

  // Softly contoured leather waist belt with brushed brass buckle
  const beltGeo = new THREE.TorusGeometry(0.146, 0.020, 8, 28);
  beltGeo.rotateX(Math.PI / 2);
  beltGeo.scale(1.08, 1.0, 0.83);
  const belt = new THREE.Mesh(beltGeo, leatherStrapMat);
  belt.position.y = 0.088;
  hips.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.018), brassMat);
  buckle.position.set(0, 0.088, 0.128);
  hips.add(buckle);

  // --- Articulated Athletic Human Legs & Contoured Leather Hiking Boots ---
  const thighGeo = createLatheProfile(
    [
      [0.062, -0.42], // knee base
      [0.068, -0.35],
      [0.082, -0.22], // fuller quadriceps
      [0.094, -0.09],
      [0.097, -0.01], // upper thigh seam
      [0.089, 0.045],
    ],
    20,
    0.96,
    1.06,
  );
  const calfGeo = createLatheProfile(
    [
      [0.048, -0.40], // sturdy clothed boot-top ankle
      [0.051, -0.33],
      [0.060, -0.23],
      [0.072, -0.135], // natural gastrocnemius fullness
      [0.068, -0.055],
      [0.063, 0.0],
    ],
    20,
    0.95,
    1.06,
  );

  // Sculpted Italian leather hiking boot profile (sleeker width, natural heel counter & toe ramp)
  const bootShape = new THREE.Shape();
  bootShape.moveTo(-0.072, 0.008);
  bootShape.lineTo(0.138, 0.008);
  bootShape.quadraticCurveTo(0.188, 0.015, 0.186, 0.048);
  bootShape.quadraticCurveTo(0.175, 0.078, 0.105, 0.088);
  bootShape.lineTo(0.046, 0.130);
  bootShape.lineTo(-0.064, 0.128);
  bootShape.quadraticCurveTo(-0.082, 0.068, -0.072, 0.008);
  const bootUpperGeo = new THREE.ExtrudeGeometry(bootShape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 4,
  });
  bootUpperGeo.rotateY(-Math.PI / 2);
  bootUpperGeo.translate(0.036, -0.10, 0.0);
  bootUpperGeo.computeVertexNormals();

  // Subtle tan EVA midsole band
  const midShape = new THREE.Shape();
  midShape.moveTo(-0.078, -0.004);
  midShape.lineTo(0.148, -0.004);
  midShape.quadraticCurveTo(0.195, -0.002, 0.195, 0.012);
  midShape.lineTo(-0.078, 0.012);
  midShape.closePath();
  const midGeo = new THREE.ExtrudeGeometry(midShape, {
    depth: 0.082,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  midGeo.rotateY(-Math.PI / 2);
  midGeo.translate(0.041, -0.10, 0.0);

  // Deep lugged Vibram rubber outsole
  const soleShape = new THREE.Shape();
  soleShape.moveTo(-0.080, -0.022);
  soleShape.lineTo(0.150, -0.022);
  soleShape.quadraticCurveTo(0.198, -0.020, 0.198, -0.001);
  soleShape.lineTo(-0.080, -0.001);
  soleShape.closePath();
  const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.086,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  soleGeo.rotateY(-Math.PI / 2);
  soleGeo.translate(0.043, -0.10, 0.0);

  const createLeg = (side: -1 | 1) => {
    const hipJoint = new THREE.Group();
    hipJoint.position.set(side * 0.084, -0.025, 0);

    // Smooth hip socket sphere so upper thigh seamlessly joins pelvis
    const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.092, 16, 12), pantsMat);
    hipBall.scale.set(0.95, 1.0, 1.04);
    hipJoint.add(hipBall);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hipJoint.add(thigh);

    // Subtle side cargo pocket flap on outer thigh
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.12, 0.092), jacketDarkMat);
    pocket.position.set(side * 0.082, -0.19, 0.008);
    hipJoint.add(pocket);

    const kneeJoint = new THREE.Group();
    kneeJoint.position.set(0, -0.42, 0);
    hipJoint.add(kneeJoint);

    // Articulated matte abrasion knee patch
    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), jacketDarkMat);
    kneeCap.scale.set(0.96, 1.02, 1.06);
    kneeCap.position.set(0, -0.006, 0.008);
    kneeCap.castShadow = true;
    kneeJoint.add(kneeCap);

    const calf = new THREE.Mesh(calfGeo, pantsMat);
    calf.castShadow = true;
    calf.receiveShadow = true;
    kneeJoint.add(calf);

    const ankleJoint = new THREE.Group();
    ankleJoint.position.set(0, -0.40, 0);
    kneeJoint.add(ankleJoint);

    // Soft trouser cuff overlapping boot top (prevents exposed thin ankle gap)
    const hemCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.058, 0.06, 16), pantsMat);
    hemCuff.position.set(0, 0.042, 0.0);
    hemCuff.scale.set(0.96, 1.0, 1.08);
    ankleJoint.add(hemCuff);

    const boot = new THREE.Mesh(bootUpperGeo, bootLeatherMat);
    boot.castShadow = true;
    boot.receiveShadow = true;
    ankleJoint.add(boot);

    // Padded dark ankle collar around top of hiking boot
    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.016, 8, 18), bootCollarMat);
    collarRing.rotation.x = Math.PI / 2;
    collarRing.scale.set(0.96, 1.12, 1.0);
    collarRing.position.set(0, 0.022, 0.0);
    ankleJoint.add(collarRing);

    const midsole = new THREE.Mesh(midGeo, midsoleMat);
    ankleJoint.add(midsole);

    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.castShadow = true;
    ankleJoint.add(sole);

    // Brass lace hooks along top vamp
    for (let li = 0; li < 3; li++) {
      for (const sx of [-0.022, 0.022]) {
        const hook = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 6, 6), brassMat);
        hook.position.set(sx, 0.010 - li * 0.018, 0.066 + li * 0.024);
        ankleJoint.add(hook);
      }
    }

    hips.add(hipJoint);
    return { hipJoint, kneeJoint, ankleJoint };
  };

  const legL = createLeg(-1);
  const legR = createLeg(1);

  // --- Sculpted Human Torso & Tailored Alpine Shell Jacket ---
  const spine = new THREE.Group();
  spine.position.set(0, 0.075, 0);
  hips.add(spine);

  // Organic tapered torso (narrower waist -> fuller ribcage & chest -> sloped trapezius)
  const torsoGeo = createLatheProfile(
    [
      [0.136, -0.02], // hem hugging hips
      [0.142, 0.08],
      [0.144, 0.16],  // waist
      [0.160, 0.28],  // ribcage
      [0.178, 0.40],  // athletic chest & lats
      [0.184, 0.485], // rounded shoulders
      [0.148, 0.555], // natural trapezius slope
      [0.080, 0.60],  // neck opening
    ],
    26,
    1.13,
    0.79,
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, jacketMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  spine.add(torsoMesh);

  // Reinforced matte shoulder yoke wrapping smoothly across upper back & collarbone
  const yokeGeo = createLatheProfile(
    [
      [0.186, 0.47],
      [0.182, 0.515],
      [0.148, 0.56],
      [0.083, 0.602],
    ],
    24,
    1.14,
    0.80,
  );
  const yokeMesh = new THREE.Mesh(yokeGeo, jacketDarkMat);
  yokeMesh.scale.set(1.01, 1.0, 1.015);
  yokeMesh.castShadow = true;
  spine.add(yokeMesh);

  // Stand-up storm collar around base of neck
  const collarGeo = createLatheProfile(
    [
      [0.084, 0.57],
      [0.080, 0.62],
      [0.075, 0.65],
    ],
    20,
    1.04,
    0.98,
  );
  const collarMesh = new THREE.Mesh(collarGeo, jacketDarkMat);
  collarMesh.castShadow = true;
  spine.add(collarMesh);

  // Draped folded alpine hood resting naturally behind collar & neck (clearly readable from behind!)
  const hoodGeo = new THREE.SphereGeometry(0.118, 18, 12);
  hoodGeo.scale(1.18, 0.58, 0.88);
  const hoodMesh = new THREE.Mesh(hoodGeo, jacketMat);
  hoodMesh.position.set(0, 0.585, -0.088);
  hoodMesh.rotation.x = 0.24;
  hoodMesh.castShadow = true;
  spine.add(hoodMesh);

  // Front waterproof zipper storm placket
  const zipLine = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.56, 0.018), jacketDarkMat);
  zipLine.position.set(0, 0.30, 0.138);
  spine.add(zipLine);
  const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.032, 0.014), brassMat);
  zipPull.position.set(0, 0.54, 0.148);
  spine.add(zipPull);

  // Lower jacket hem drawcord rim
  const hemGeo = new THREE.TorusGeometry(0.138, 0.015, 8, 26);
  hemGeo.rotateX(Math.PI / 2);
  hemGeo.scale(1.13, 1.0, 0.80);
  const hemMesh = new THREE.Mesh(hemGeo, jacketDarkMat);
  hemMesh.position.y = -0.005;
  spine.add(hemMesh);

  // --- Contoured Alpine Daypack (Sleek, rounded, hugs the back without dominating silhouette) ---
  const pack = new THREE.Group();
  pack.position.set(0, 0.30, -0.185);

  // Rounded teardrop main shell (tapered inward toward shoulders & rounded laterally)
  const packBodyGeo = createLatheProfile(
    [
      [0.010, -0.22],
      [0.105, -0.20],
      [0.138, -0.13],
      [0.146, -0.02],
      [0.140, 0.11],
      [0.125, 0.20],
      [0.088, 0.245],
      [0.010, 0.258],
    ],
    22,
    1.04,
    0.72,
  );
  const packBody = new THREE.Mesh(packBodyGeo, packMat);
  packBody.castShadow = true;
  packBody.receiveShadow = true;
  pack.add(packBody);

  // Lower abrasion-resistant reinforced pack base panel
  const baseCapGeo = createLatheProfile(
    [
      [0.010, -0.225],
      [0.108, -0.205],
      [0.141, -0.135],
      [0.144, -0.095],
    ],
    20,
    1.05,
    0.73,
  );
  const baseCap = new THREE.Mesh(baseCapGeo, packAccentMat);
  baseCap.castShadow = true;
  pack.add(baseCap);

  // Contoured dark top storm lid pocket
  const lidGeo = new THREE.SphereGeometry(0.142, 18, 12);
  lidGeo.scale(1.02, 0.44, 0.78);
  const lidMesh = new THREE.Mesh(lidGeo, packAccentMat);
  lidMesh.position.set(0, 0.215, -0.008);
  lidMesh.castShadow = true;
  pack.add(lidMesh);

  // Compact tightly rolled camp blanket with rounded end caps (replaces sawed-off floating log!)
  const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 8, 16), fleeceRollMat);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, 0.285, -0.012);
  roll.castShadow = true;
  pack.add(roll);

  // Neatly coiled alpine climbing rope tucked compactly under the top lid (no flat bullseye!)
  const ropeCoil = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.014, 8, 18), ropeMat);
  ropeCoil.rotation.x = Math.PI / 2 - 0.18;
  ropeCoil.scale.set(1.22, 0.62, 1.0);
  ropeCoil.position.set(0, 0.242, -0.045);
  pack.add(ropeCoil);

  // Vertical center daisy-chain webbing strip + subtle stitched patch panel
  const daisy = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.30, 0.018), packAccentMat);
  daisy.position.set(0, 0.015, -0.104);
  pack.add(daisy);
  for (let di = 0; di < 4; di++) {
    const stitch = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.020), leatherStrapMat);
    stitch.position.set(0, -0.08 + di * 0.065, -0.106);
    pack.add(stitch);
  }

  // Dual leather compression straps with brass buckles cinching over top roll
  for (const sx of [-0.072, 0.072]) {
    const strapTop = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.009, 6, 14), leatherStrapMat);
    strapTop.rotation.y = Math.PI / 2;
    strapTop.position.set(sx, 0.285, -0.012);
    pack.add(strapTop);

    const vStrap = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.40, 0.016), leatherStrapMat);
    vStrap.position.set(sx, 0.03, -0.102);
    pack.add(vStrap);

    const buckleBox = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.028, 0.020), brassMat);
    buckleBox.position.set(sx, 0.15, -0.108);
    pack.add(buckleBox);

    // S-curved padded shoulder harness straps wrapping smoothly over jacket yoke
    const sCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 1.15, 0.21, 0.06),
      new THREE.Vector3(sx * 1.48, 0.25, 0.18),
      new THREE.Vector3(sx * 1.62, 0.10, 0.30),
      new THREE.Vector3(sx * 1.42, -0.14, 0.27),
    ]);
    const harnessTube = new THREE.Mesh(new THREE.TubeGeometry(sCurve, 12, 0.020, 8, false), packAccentMat);
    harnessTube.scale.set(1.18, 1.0, 0.65);
    pack.add(harnessTube);
  }

  // Padded hip belt wrapping around hips
  const hipBeltGeo = new THREE.TorusGeometry(0.148, 0.024, 8, 22, Math.PI * 1.25);
  hipBeltGeo.rotateX(Math.PI / 2);
  hipBeltGeo.rotateZ(-Math.PI * 0.125);
  hipBeltGeo.scale(1.10, 1.0, 0.85);
  const hipBelt = new THREE.Mesh(hipBeltGeo, packAccentMat);
  hipBelt.position.set(0, -0.185, 0.13);
  pack.add(hipBelt);

  // Side mesh sleeve with discreet muted-slate anodized flask
  const sidePocketR = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.030, 0.11, 10), packAccentMat);
  sidePocketR.position.set(0.148, -0.105, -0.005);
  pack.add(sidePocketR);
  const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.16, 12), flaskMat);
  flask.position.set(0.148, -0.06, -0.005);
  pack.add(flask);
  const flaskCap = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.034, 10), packAccentMat);
  flaskCap.position.set(0.148, 0.034, -0.005);
  pack.add(flaskCap);

  // Opposite-side streamlined zip pocket
  const sidePocketL = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.15, 0.085), packAccentMat);
  sidePocketL.position.set(-0.142, -0.08, -0.005);
  pack.add(sidePocketL);

  spine.add(pack);

  // --- Sculpted Human Neck, Gaiter Scarf, Head, Face, Hair & Merino Knit Beanie ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.61, 0.01);
  spine.add(headPivot);

  // Soft charcoal merino neck gaiter scarf bridging collar and neck naturally
  const gaiter = new THREE.Mesh(
    createLatheProfile(
      [
        [0.072, -0.015],
        [0.066, 0.035],
        [0.062, 0.065],
      ],
      18,
      0.98,
      1.04,
    ),
    scarfMat,
  );
  headPivot.add(gaiter);

  // Smooth organic neck
  const neckGeo = createLatheProfile(
    [
      [0.056, 0.02],
      [0.053, 0.065],
      [0.052, 0.105],
      [0.055, 0.13],
    ],
    18,
    0.96,
    1.04,
  );
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.castShadow = true;
  headPivot.add(neckMesh);

  // Slightly fuller realistically proportioned human head
  const headGeo = createLatheProfile(
    [
      [0.008, 0.065], // chin tip
      [0.058, 0.078], // jawline
      [0.090, 0.122], // cheeks
      [0.104, 0.172], // temples
      [0.109, 0.228], // cranium widest
      [0.100, 0.282],
      [0.071, 0.318],
      [0.008, 0.332], // crown
    ],
    24,
    0.95,
    1.06,
  );
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.set(0, 0.01, 0.014);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Subtle sculpted chin / jaw forward offset
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), skinMat);
  chin.scale.set(1.05, 0.72, 1.0);
  chin.position.set(0, 0.100, 0.086);
  headPivot.add(chin);

  // Sculpted human nose bridge
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.050, 8), skinMat);
  nose.rotation.x = 0.24;
  nose.scale.set(0.82, 1.0, 1.1);
  nose.position.set(0, 0.168, 0.120);
  headPivot.add(nose);

  // Subtle natural lips
  const lips = new THREE.Mesh(new THREE.SphereGeometry(0.023, 10, 8), lipMat);
  lips.scale.set(1.28, 0.32, 0.65);
  lips.position.set(0, 0.126, 0.111);
  headPivot.add(lips);

  // Sculpted left & right ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.027, 10, 8), skinMat);
    ear.scale.set(0.42, 1.12, 0.78);
    ear.position.set(sx * 0.100, 0.178, 0.008);
    headPivot.add(ear);
  }

  // Richer layered human chestnut-brown hair wrapping softly beneath beanie cuff & down nape
  const hairBackGeo = createLatheProfile(
    [
      [0.068, 0.068], // tapered natural nape wisps
      [0.092, 0.105],
      [0.106, 0.155],
      [0.113, 0.205],
      [0.110, 0.242],
    ],
    22,
    0.99,
    1.07,
  );
  const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
  hairBack.position.set(0, 0.0, -0.018);
  hairBack.castShadow = true;
  headPivot.add(hairBack);

  // Subtle layered hair taper resting over back neck collar
  const hairNape = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), hairMat);
  hairNape.scale.set(1.06, 0.78, 0.68);
  hairNape.position.set(0, 0.11, -0.068);
  headPivot.add(hairNape);

  for (const sx of [-1, 1]) {
    const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.064, 0.036), hairMat);
    sideburn.position.set(sx * 0.096, 0.180, 0.030);
    headPivot.add(sideburn);
  }

  // Sculpted eyebrows
  for (const sx of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.037, 0.008, 0.012), hairMat);
    brow.position.set(sx * 0.038, 0.212, 0.112);
    brow.rotation.z = sx * -0.08;
    headPivot.add(brow);
  }

  // Wrap-around mirrored glacier sunglasses reflecting live Rayleigh sky IBL
  const glassesBridge = new THREE.Mesh(new THREE.BoxGeometry(0.150, 0.035, 0.018), visorGlassMat);
  glassesBridge.position.set(0, 0.192, 0.118);
  headPivot.add(glassesBridge);
  for (const sx of [-1, 1]) {
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.009, 0.118), poleMetalMat);
    temple.position.set(sx * 0.085, 0.193, 0.060);
    headPivot.add(temple);
  }

  // Softly slouched merino knit beanie with folded ribbed cuff
  const beanieGeo = createLatheProfile(
    [
      [0.113, 0.210],
      [0.118, 0.252],
      [0.110, 0.298],
      [0.086, 0.334],
      [0.044, 0.354],
      [0.008, 0.360],
    ],
    24,
    0.98,
    1.10,
  );
  const beanieMesh = new THREE.Mesh(beanieGeo, beanieMat);
  beanieMesh.rotation.x = -0.15;
  beanieMesh.position.set(0, 0.01, 0.0);
  beanieMesh.castShadow = true;
  headPivot.add(beanieMesh);

  const cuffGeo = new THREE.TorusGeometry(0.114, 0.022, 10, 26);
  cuffGeo.rotateX(Math.PI / 2 - 0.15);
  cuffGeo.scale(0.98, 1.0, 1.09);
  const cuffMesh = new THREE.Mesh(cuffGeo, jacketDarkMat);
  cuffMesh.position.set(0, 0.228, 0.004);
  headPivot.add(cuffMesh);

  // --- Articulated Realistic Human Arms, Hands & Carbon Trekking Poles ---
  const upperArmGeo = createLatheProfile(
    [
      [0.056, -0.29], // natural sleeve volume into elbow
      [0.062, -0.20],
      [0.068, -0.09], // athletic bicep volume
      [0.074, -0.01],
      [0.064, 0.035],
    ],
    18,
    0.98,
    1.04,
  );
  const forearmGeo = createLatheProfile(
    [
      [0.038, -0.265], // wrist taper
      [0.044, -0.19],
      [0.054, -0.085], // clothed forearm fullness
      [0.053, -0.01],
    ],
    18,
    0.97,
    1.04,
  );

  const createArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.214, 0.485, 0.0);

    // Smooth rounded deltoid cap bridging torso yoke to upper arm seamlessly
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.078, 16, 12), jacketMat);
    deltoid.scale.set(0.96, 1.02, 1.0);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    // Tiny Swiss flag emblem embroidered neatly on left upper arm sleeve
    if (side === -1) {
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.046, 0.046), patchMat);
      badge.position.set(-0.068, -0.08, 0.0);
      shoulder.add(badge);
    }

    const upperArm = new THREE.Mesh(upperArmGeo, jacketMat);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.29, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.054, 14, 10), jacketDarkMat);
    elbow.add(elbowCap);

    const forearm = new THREE.Mesh(forearmGeo, jacketMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    // Tailored dark velcro sleeve cuff
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.040, 0.038, 12), jacketDarkMat);
    cuff.position.set(0, -0.255, 0);
    elbow.add(cuff);

    // Sculpted human hand gripping trekking pole cork handle
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.285, 0.006);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.064, 0.058), skinMat);
    palm.scale.set(0.90, 1.0, 1.0);
    handGroup.add(palm);
    const fingers = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.019, 0.056, 8), skinMat);
    fingers.rotation.x = Math.PI / 2;
    fingers.position.set(side * -0.015, -0.015, 0.016);
    handGroup.add(fingers);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.010, 0.028, 4, 6), skinMat);
    thumb.rotation.x = 0.65;
    thumb.rotation.z = side * 0.25;
    thumb.position.set(side * 0.014, 0.005, 0.028);
    handGroup.add(thumb);
    elbow.add(handGroup);

    // Matte carbon-graphite telescoping trekking pole with brushed titanium tip
    const poleGroup = new THREE.Group();
    poleGroup.position.set(side * 0.006, -0.295, 0.022);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.013, 0.145, 10), corkMat);
    grip.position.y = -0.005;
    poleGroup.add(grip);
    const gripCap = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), packAccentMat);
    gripCap.position.y = 0.070;
    poleGroup.add(gripCap);
    const shaftTop = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.56, 8), poleShaftMat);
    shaftTop.position.y = -0.34;
    shaftTop.castShadow = true;
    poleGroup.add(shaftTop);
    const lockCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.032, 8), brassMat);
    lockCollar.position.y = -0.62;
    poleGroup.add(lockCollar);
    const shaftLow = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.005, 0.48, 8), poleMetalMat);
    shaftLow.position.y = -0.86;
    shaftLow.castShadow = true;
    poleGroup.add(shaftLow);
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 12), soleMat);
    basket.position.y = -1.03;
    poleGroup.add(basket);
    elbow.add(poleGroup);

    spine.add(shoulder);
    return { shoulder, elbow, poleGroup };
  };

  const armL = createArm(-1);
  const armR = createArm(1);

  // Soft radial contact shadow disc grounded cleanly beneath the hiker
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.74, 28),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.renderOrder = 1;

  const updateAnimation = (dt: number, time: number, state: PlayerAnimState) => {
    const moveBlend = Math.min(1, state.speed / 3.8);
    const sprintBlend = state.isSprinting && state.speed > 4.2 ? Math.min(1, (state.speed - 4.2) / 3.6) : 0;

    // Gentle damped landing compression
    const squash = state.landSquash;
    const sx = 1 + squash * 0.10;
    const sy = 1 - squash * 0.13;
    bodyPivot.scale.set(sx, sy, sx);

    if (state.isGrounded) {
      const stride = Math.sin(state.walkPhase);
      const strideOpp = Math.sin(state.walkPhase + Math.PI);
      const strideCos = Math.cos(state.walkPhase);
      const strideCosOpp = Math.cos(state.walkPhase + Math.PI);

      // Realistic vertical gait rise/fall synced to double stride frequency + natural idle breath
      const walkBob = Math.abs(stride) * (0.042 + sprintBlend * 0.034) * moveBlend;
      const idleBreath = Math.sin(time * 1.9) * 0.011 * (1 - moveBlend);
      hips.position.y = 0.94 + walkBob + idleBreath;

      // Subtle natural human weight shift & pelvis/spine counter-rotation
      const idleSway = Math.sin(time * 0.65) * 0.016 * (1 - moveBlend);
      spine.rotation.x = 0.03 + moveBlend * 0.075 + sprintBlend * 0.13 + Math.sin(time * 1.9) * 0.008 * (1 - moveBlend);
      spine.rotation.y = stride * 0.095 * moveBlend;
      hips.rotation.y = -stride * 0.075 * moveBlend;
      hips.rotation.z = strideCos * 0.030 * moveBlend + idleSway;

      // Athletic knee flexion & heel-toe ankle roll
      const legAmp = 0.48 * moveBlend + 0.34 * sprintBlend;
      legL.hipJoint.rotation.x = -stride * legAmp;
      legR.hipJoint.rotation.x = -strideOpp * legAmp;
      legL.kneeJoint.rotation.x = Math.max(0, strideCos) * (0.62 * moveBlend + 0.44 * sprintBlend);
      legR.kneeJoint.rotation.x = Math.max(0, strideCosOpp) * (0.62 * moveBlend + 0.44 * sprintBlend);
      legL.ankleJoint.rotation.x = stride * 0.17 * moveBlend;
      legR.ankleJoint.rotation.x = strideOpp * 0.17 * moveBlend;

      // Relaxed natural arm swing & vertically planted trekking poles (no awkward outward splay!)
      const armAmp = 0.38 * moveBlend + 0.24 * sprintBlend;
      const shoulderSplay = 0.062 + idleBreath * 0.25;
      armL.shoulder.rotation.x = stride * armAmp;
      armR.shoulder.rotation.x = strideOpp * armAmp;
      armL.shoulder.rotation.z = -shoulderSplay;
      armR.shoulder.rotation.z = shoulderSplay;
      armL.elbow.rotation.x = -0.38 - Math.max(0, -stride) * 0.22 * moveBlend - sprintBlend * 0.30;
      armR.elbow.rotation.x = -0.38 - Math.max(0, -strideOpp) * 0.22 * moveBlend - sprintBlend * 0.30;
      // Counter-rotate pole Z so tips stay naturally straight alongside the boots
      armL.poleGroup.rotation.z = shoulderSplay * 0.92;
      armR.poleGroup.rotation.z = -shoulderSplay * 0.92;
      armL.poleGroup.rotation.x = 0.36 - stride * 0.18 * moveBlend;
      armR.poleGroup.rotation.x = 0.36 - strideOpp * 0.18 * moveBlend;

      // Gentle human head stabilization & occasional scenic valley glance when standing
      headPivot.rotation.x = -spine.rotation.x * 0.6 + Math.sin(time * 0.72) * 0.025 * (1 - moveBlend);
      headPivot.rotation.y = Math.sin(time * 0.42) * 0.11 * (1 - moveBlend);
    } else {
      // Airborne athletic jump pose
      const vyClamped = Math.max(-6, Math.min(6, state.vy));
      spine.rotation.x = 0.12;
      hips.position.y = 0.96;
      legL.hipJoint.rotation.x = -0.32;
      legR.hipJoint.rotation.x = 0.20;
      legL.kneeJoint.rotation.x = 0.54;
      legR.kneeJoint.rotation.x = 0.28;
      armL.shoulder.rotation.x = -0.36 - vyClamped * 0.03;
      armR.shoulder.rotation.x = -0.22 - vyClamped * 0.03;
      armL.shoulder.rotation.z = -0.18;
      armR.shoulder.rotation.z = 0.18;
      armL.elbow.rotation.x = -0.52;
      armR.elbow.rotation.x = -0.52;
      armL.poleGroup.rotation.z = 0.16;
      armR.poleGroup.rotation.z = -0.16;
    }

    if (state.inWater) {
      hips.position.y -= 0.04;
    }
    void dt;
  };

  const setShadowPosition = (x: number, groundY: number, z: number, playerY: number) => {
    const heightAbove = Math.max(0, playerY - groundY);
    shadowDisc.position.set(x, groundY + 0.03, z);
    const s = Math.max(0.55, 1.0 - heightAbove * 0.16);
    shadowDisc.scale.setScalar(s);
    (shadowDisc.material as THREE.MeshBasicMaterial).opacity = Math.max(0.14, 0.56 - heightAbove * 0.12);
  };

  return { group, shadowDisc, updateAnimation, setShadowPosition };
}

import * as THREE from 'three';
import { createRng, getTerrainHeight } from './terrainMath';
import type { ProceduralTexturePack } from './textures';

export interface WildlifeSystem {
  update: (time: number, dt: number, playerX: number, playerZ: number) => void;
  getNearestCowDistance: (x: number, z: number) => number;
}

interface BirdActor {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  baseY: number;
  speed: number;
  phase: number;
  flapRate: number;
}

interface ButterflyActor {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  homeX: number;
  homeZ: number;
  phase: number;
  speed: number;
}

interface CowActor {
  group: THREE.Group;
  head: THREE.Group;
  x: number;
  z: number;
  yaw: number;
  targetYaw: number;
  phase: number;
  grazing: boolean;
  timer: number;
}

export function createAlpineWildlife(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
): WildlifeSystem {
  const rng = createRng(5150);

  // --- 1. Flock of Soaring Alpine Eagles & Swallows with Articulated Flapping Wings ---
  const birds: BirdActor[] = [];
  const birdBodyMat = new THREE.MeshStandardMaterial({ color: 0x3b2e24, roughness: 0.72 });
  const birdWingMat = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.78, side: THREE.DoubleSide });
  const swallowMat = new THREE.MeshStandardMaterial({ color: 0x252c36, roughness: 0.65, side: THREE.DoubleSide });

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.14);
  wingShape.lineTo(0.85, 0.24);
  wingShape.lineTo(1.38, -0.04);
  wingShape.lineTo(0.9, -0.22);
  wingShape.lineTo(0, -0.18);
  wingShape.closePath();
  const wingGeo = new THREE.ShapeGeometry(wingShape);
  wingGeo.rotateX(-Math.PI / 2);

  for (let i = 0; i < 30; i++) {
    const isEagle = i < 12;
    const g = new THREE.Group();
    const scale = isEagle ? 1.2 + rng() * 0.55 : 0.45 + rng() * 0.22;
    g.scale.setScalar(scale);

    const body = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.85, 6),
      isEagle ? birdBodyMat : swallowMat,
    );
    body.rotation.x = Math.PI / 2;
    g.add(body);

    const tail = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.36),
      isEagle ? birdWingMat : swallowMat,
    );
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 0, -0.45);
    g.add(tail);

    const wingL = new THREE.Mesh(wingGeo, isEagle ? birdWingMat : swallowMat);
    const wingR = new THREE.Mesh(wingGeo, isEagle ? birdWingMat : swallowMat);
    wingR.scale.x = -1;
    g.add(wingL, wingR);

    scene.add(g);
    const zone = i % 3;
    const cx = isEagle
      ? zone === 0
        ? -22
        : zone === 1
          ? -160
          : 118
      : (rng() - 0.5) * 165;
    const cz = isEagle
      ? zone === 0
        ? -85
        : zone === 1
          ? 85
          : -55
      : (rng() - 0.5) * 155;
    birds.push({
      group: g,
      wingL,
      wingR,
      centerX: cx + (rng() - 0.5) * 44,
      centerZ: cz + (rng() - 0.5) * 44,
      radiusX: isEagle ? 34 + rng() * 52 : 16 + rng() * 28,
      radiusZ: isEagle ? 28 + rng() * 44 : 14 + rng() * 24,
      baseY: isEagle ? 38 + rng() * 38 : 12 + rng() * 16,
      speed: isEagle ? 0.12 + rng() * 0.08 : 0.4 + rng() * 0.24,
      phase: rng() * Math.PI * 2,
      flapRate: isEagle ? 2.4 + rng() * 0.8 : 7.5 + rng() * 2.2,
    });
  }

  // --- 2. Fluttering Wildflower Butterflies ---
  const butterflies: ButterflyActor[] = [];
  const bfPalette = [0xf6d34a, 0xffffff, 0x8cc8f5, 0xf28b50];
  const bfWingGeo = new THREE.CircleGeometry(0.11, 5);
  for (let i = 0; i < 42; i++) {
    const g = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({
      color: bfPalette[i % bfPalette.length],
      side: THREE.DoubleSide,
    });
    const wl = new THREE.Mesh(bfWingGeo, m);
    wl.position.x = 0.08;
    const wr = new THREE.Mesh(bfWingGeo, m);
    wr.position.x = -0.08;
    g.add(wl, wr);
    scene.add(g);
    const cluster = i < 24 ? [12, 34] : i < 33 ? [-118, 82] : [92, 114];
    butterflies.push({
      group: g,
      wingL: wl,
      wingR: wr,
      homeX: cluster[0] + (rng() - 0.5) * 54,
      homeZ: cluster[1] + (rng() - 0.5) * 54,
      phase: rng() * Math.PI * 2,
      speed: 0.7 + rng() * 0.6,
    });
  }

  // --- 3. Composite Swiss Alpine Cows (Simmental & Pied coats with hair-direction PBR hide maps + brass cowbells) ---
  const cows: CowActor[] = [];
  const cowSimmentalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.cowHideSimmentalColor,
    bumpMap: textures.cowHideBump,
    bumpScale: 0.032,
    roughnessMap: textures.cowHideRoughness,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const cowPiedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.cowHidePiedColor,
    bumpMap: textures.cowHideBump,
    bumpScale: 0.032,
    roughnessMap: textures.cowHideRoughness,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const cowCreamMat = new THREE.MeshStandardMaterial({
    color: 0xf1eadb,
    bumpMap: textures.cowHideBump,
    bumpScale: 0.022,
    roughness: 0.88,
    metalness: 0.0,
  });
  const cowDark = new THREE.MeshStandardMaterial({ color: 0x2a2019, roughness: 0.68 });
  const cowEyeMat = new THREE.MeshStandardMaterial({ color: 0x110e0c, roughness: 0.14, metalness: 0.05 });
  const cowSnoutMat = new THREE.MeshStandardMaterial({ color: 0xc99288, roughness: 0.56, metalness: 0.02 });
  const cowLeatherMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.62 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb2, roughness: 0.44 });
  const bellMat = new THREE.MeshStandardMaterial({
    color: 0xd4a144,
    roughness: 0.24,
    metalness: 0.90,
    envMapIntensity: 1.25,
  });

  const cowSpots: [number, number][] = [
    [32, 20],
    [39, 24],
    [28, 30],
    [66, 20],
    [-4, 48],
    [82, 112],
    [88, 120],
    [76, 122],
    [-98, 72],
  ];

  for (let i = 0; i < cowSpots.length; i++) {
    const [cx, cz] = cowSpots[i];
    const g = new THREE.Group();
    const y = getTerrainHeight(cx, cz);
    g.position.set(cx, y, cz);
    const hideMat = i % 3 === 1 ? cowPiedMat : cowSimmentalMat;

    // Organic rounded barrel body using full patterned Simmental / Pied hide PBR map
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.44, 0.96, 8, 16), hideMat);
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(1.02, 1.0, 1.06);
    torso.position.set(0, 1.15, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    g.add(torso);

    // Subtle udder detail beneath rear flank
    const udder = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), cowSnoutMat);
    udder.scale.set(1.05, 0.72, 1.12);
    udder.position.set(0, 0.78, -0.34);
    g.add(udder);

    // Four tapered legs with subtle patterned hocks and dark split hooves
    for (const lx of [-0.26, 0.26]) {
      for (const lz of [-0.54, 0.54]) {
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.095, 0.068, 0.84, 10),
          lz > 0 ? cowCreamMat : hideMat,
        );
        leg.position.set(lx, 0.42, lz);
        leg.castShadow = true;
        g.add(leg);
        const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.088, 0.12, 10), cowDark);
        hoof.position.set(lx, 0.06, lz);
        g.add(hoof);
      }
    }

    // Articulated head & neck group for grazing bob
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.24, 0.78);
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.28, 6, 12), hideMat);
    neck.rotation.x = Math.PI / 2 - 0.25;
    neck.position.set(0, 0.06, 0.16);
    headGroup.add(neck);
    const face = new THREE.Mesh(new THREE.CapsuleGeometry(0.205, 0.29, 6, 12), cowCreamMat);
    face.rotation.x = Math.PI / 2 + 0.18;
    face.position.set(0, 0.12, 0.44);
    headGroup.add(face);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10), cowSnoutMat);
    snout.scale.set(1.06, 0.76, 0.84);
    snout.position.set(0, 0.04, 0.68);
    headGroup.add(snout);
    // Nostrils & dark glossy eyes
    for (const sx of [-1, 1]) {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), cowDark);
      nostril.position.set(sx * 0.06, 0.05, 0.79);
      headGroup.add(nostril);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 8), cowEyeMat);
      eye.position.set(sx * 0.165, 0.20, 0.48);
      headGroup.add(eye);
      // Soft ears & curved horns
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), hideMat);
      ear.scale.set(1.5, 0.42, 0.65);
      ear.position.set(sx * 0.28, 0.29, 0.34);
      ear.rotation.z = sx * -0.25;
      headGroup.add(ear);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.24, 6), hornMat);
      horn.position.set(sx * 0.18, 0.42, 0.36);
      horn.rotation.z = sx * -0.5;
      headGroup.add(horn);
    }
    // Wide embroidered Swiss leather collar + hammered brass cowbell
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.048, 6, 14), cowLeatherMat);
    collar.position.set(0, 0.0, 0.22);
    headGroup.add(collar);
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.098, 0.19, 8), bellMat);
    bell.position.set(0, -0.32, 0.24);
    headGroup.add(bell);
    g.add(headGroup);

    // Tail + dark tufted brush tip
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.65, 6), hideMat);
    tail.position.set(0, 1.0, -0.92);
    tail.rotation.x = 0.18;
    g.add(tail);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 6), cowDark);
    tuft.rotation.x = Math.PI + 0.18;
    tuft.position.set(0, 0.64, -0.98);
    g.add(tuft);

    const startYaw = rng() * Math.PI * 2;
    g.rotation.y = startYaw;
    scene.add(g);

    cows.push({
      group: g,
      head: headGroup,
      x: cx,
      z: cz,
      yaw: startYaw,
      targetYaw: startYaw,
      phase: rng() * Math.PI * 2,
      grazing: i % 2 === 0,
      timer: 2 + rng() * 5,
    });
  }

  // --- 4. Floating Sunlit Alpine Pollen / Mist Motes ---
  const moteCount = 340;
  const motePos = new Float32Array(moteCount * 3);
  const moteBase = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const mx = (rng() - 0.5) * 90;
    const my = 1.2 + rng() * 14;
    const mz = (rng() - 0.5) * 90;
    motePos[i * 3] = mx;
    motePos[i * 3 + 1] = my;
    motePos[i * 3 + 2] = mz;
    moteBase[i * 3] = mx;
    moteBase[i * 3 + 1] = my;
    moteBase[i * 3 + 2] = mz;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xfff8df,
    size: 0.14,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const motePoints = new THREE.Points(moteGeo, moteMat);
  motePoints.frustumCulled = false;
  scene.add(motePoints);

  const update = (time: number, dt: number, playerX: number, playerZ: number) => {
    // Update soaring eagles & swallows
    for (const b of birds) {
      const a = time * b.speed + b.phase;
      const x = b.centerX + Math.cos(a) * b.radiusX;
      const z = b.centerZ + Math.sin(a) * b.radiusZ;
      const nx = b.centerX + Math.cos(a + 0.05) * b.radiusX;
      const nz = b.centerZ + Math.sin(a + 0.05) * b.radiusZ;
      const y = b.baseY + Math.sin(time * 0.4 + b.phase) * 3.8;
      b.group.position.set(x, y, z);
      b.group.lookAt(nx, y, nz);
      // Graceful banking tilt during turn
      b.group.rotateZ(-0.28);

      // Alternate soaring glide with bursts of wing beats
      const glideGate = Math.sin(time * 0.65 + b.phase) > -0.25 ? 1.0 : 0.12;
      const flap = Math.sin(time * b.flapRate + b.phase) * 0.52 * glideGate;
      b.wingL.rotation.z = flap;
      b.wingR.rotation.z = -flap;
    }

    // Update wildflower butterflies
    for (const bf of butterflies) {
      const t = time * bf.speed + bf.phase;
      const x = bf.homeX + Math.sin(t * 0.8) * 3.4 + Math.cos(t * 1.9) * 1.1;
      const z = bf.homeZ + Math.cos(t * 0.7) * 3.2 + Math.sin(t * 1.6) * 0.9;
      const y = Math.max(0.5, getTerrainHeight(x, z)) + 1.05 + Math.sin(t * 3.2) * 0.42;
      bf.group.position.set(x, y, z);
      bf.group.rotation.y = Math.cos(t * 0.8) * 2.2;
      const f = Math.sin(time * 18.0 + bf.phase) * 0.95;
      bf.wingL.rotation.y = f;
      bf.wingR.rotation.y = -f;
    }

    // Update grazing Swiss alpine cows
    for (const c of cows) {
      c.timer -= dt;
      if (c.timer <= 0) {
        c.grazing = !c.grazing;
        c.timer = c.grazing ? 4 + Math.random() * 5 : 2 + Math.random() * 3;
        if (!c.grazing) c.targetYaw = c.yaw + (Math.random() - 0.5) * 1.4;
      }
      c.yaw += (c.targetYaw - c.yaw) * Math.min(1, dt * 1.2);
      c.group.rotation.y = c.yaw;
      const targetPitch = c.grazing ? 0.58 + Math.sin(time * 2.4 + c.phase) * 0.08 : 0.04 + Math.sin(time * 0.9 + c.phase) * 0.05;
      c.head.rotation.x += (targetPitch - c.head.rotation.x) * Math.min(1, dt * 3.2);
      c.head.rotation.y = Math.sin(time * 0.7 + c.phase) * 0.16;
    }

    // Keep sunlit pollen motes anchored near the player
    const mArr = (moteGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const baseY = getTerrainHeight(playerX, playerZ);
    for (let i = 0; i < moteCount; i++) {
      mArr[i * 3] = playerX + ((moteBase[i * 3] + time * 0.45 + 45) % 90) - 45;
      mArr[i * 3 + 1] = Math.max(0.6, baseY + moteBase[i * 3 + 1] - 2.0 + Math.sin(time * 0.6 + i) * 0.8);
      mArr[i * 3 + 2] = playerZ + ((moteBase[i * 3 + 2] + Math.sin(time * 0.2 + i) * 4 + 45) % 90) - 45;
    }
    moteGeo.attributes.position.needsUpdate = true;
  };

  const getNearestCowDistance = (x: number, z: number): number => {
    let min = Infinity;
    for (const c of cows) {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < min) min = d;
    }
    return min;
  };

  return { update, getNearestCowDistance };
}

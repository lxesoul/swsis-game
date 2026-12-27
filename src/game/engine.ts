import * as THREE from 'three';
import {
  PLAYER_SPAWN,
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  chaletLocalToWorld,
  clearActiveHeightmap,
  getBiomeAt,
  getChaletAt,
  getStaticColliders,
  getTerrainHeight,
  getWalkableHeight,
  isInWater,
  isOnWoodPier,
  resolveChaletWallCollision,
  worldToChaletLocal,
  worldYToAltitudeMeters,
} from '../world/terrainMath';
import { createProceduralTextures } from '../world/textures';
import {
  DEFAULT_TERRAIN_SHADER_PARAMS,
  createTerrainAndAtmosphere,
  type TerrainShaderParams,
  type TerrainViewMode,
  type TimeOfDayPreset,
} from '../world/terrainMesh';
import { createAlpineAtmosphere } from '../world/atmosphere';
import {
  createErosionWorkerClient,
  type ErodedTerrainTextures,
} from '../world/erosion/erosionClient';
import {
  DEFAULT_EROSION_PARAMS,
  type ErosionParams,
} from '../world/erosion/hydraulicErosion';
import { createSwissFoliage } from '../world/foliage';
import { createSwissProps } from '../world/props';
import { createAlpineWildlife } from '../world/wildlife';
import { createRealisticHiker } from '../world/player';
import { AlpineAudio, type FootstepSurface } from './audio';
import {
  LANDMARKS,
  checkLandmarkDiscovery,
  getCardinalLabel,
  getCompassHeadingDeg,
  getNearestRegionName,
  loadDiscoveredLandmarks,
  saveDiscoveredLandmarks,
  type LandmarkDef,
} from './landmarks';

export type GameMode = 'title' | 'playing' | 'paused';

export interface HudSnapshot {
  mode: GameMode;
  regionName: string;
  altitudeM: number;
  headingDeg: number;
  cardinal: string;
  speedKmh: number;
  discoveredIds: string[];
  totalLandmarks: number;
  latestDiscovery: LandmarkDef | null;
  timeOfDay: TimeOfDayPreset;
  godRaysEnabled: boolean;
  terrainViewMode: TerrainViewMode;
  terrainShader: TerrainShaderParams;
  erosionStatus: 'idle' | 'running' | 'ready' | 'error';
  erosionProgress: number;
  erosionStage: 'base' | 'erosion';
  erosionStats: { size: number; droplets: number; durationMs: number } | null;
  muted: boolean;
  cameraDistance: number;
  playerX: number;
  playerZ: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onModeChange: (mode: GameMode) => void;
  onErosionTextures?: (textures: ErodedTerrainTextures) => void;
}

export interface EngineController {
  start: () => void;
  pause: () => void;
  resume: () => void;
  returnToTitle: () => void;
  restartAtSpawn: () => void;
  teleportToLandmark: (landmarkId: string) => void;
  setTimeOfDay: (preset: TimeOfDayPreset) => void;
  setGodRaysEnabled: (enabled: boolean) => void;
  setTerrainViewMode: (mode: TerrainViewMode) => void;
  setTerrainShaderParams: (params: Partial<TerrainShaderParams>) => void;
  regenerateErosion: (params: ErosionParams) => void;
  setCameraDistance: (dist: number) => void;
  toggleMute: () => void;
  setVirtualMove: (x: number, y: number) => void;
  triggerJump: () => void;
  setVirtualSprint: (active: boolean) => void;
  orbitBy: (dx: number, dy: number) => void;
  dispose: () => void;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createAlpineGameEngine(
  mountEl: HTMLDivElement,
  initialMode: GameMode,
  callbacks: EngineCallbacks,
): EngineController {
  const isSoftwareGl = detectSoftwareGl();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('data-testid', 'alpine-canvas');
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  // Dynamic Image-Based Lighting (PMREMGenerator baked directly from the live Rayleigh sky dome)
  // is owned and updated automatically by createTerrainAndAtmosphere whenever the sun angle shifts.

  const camera = new THREE.PerspectiveCamera(
    56,
    (mountEl.clientWidth || window.innerWidth) / Math.max(1, mountEl.clientHeight || window.innerHeight),
    0.25,
    3200,
  );

  // Build world modules
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures = createProceduralTextures(maxAniso);
  const terrain = createTerrainAndAtmosphere(scene, textures, renderer);
  const atmosphere = createAlpineAtmosphere(scene, renderer, textures, isSoftwareGl);
  const foliage = createSwissFoliage(scene, textures);
  const props = createSwissProps(scene, textures, maxAniso, isSoftwareGl);
  props.setSunLightHint(terrain.getSunDirection(), terrain.sunLight.color);
  const wildlife = createAlpineWildlife(scene, textures);
  const playerRig = createRealisticHiker(textures);
  scene.add(playerRig.group);
  scene.add(playerRig.shadowDisc);

  const staticColliders = [...getStaticColliders(), ...foliage.treeColliders];
  const audio = new AlpineAudio();

  // Pre-warm shaders once on hardware GPU
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // Mutable simulation state
  let mode: GameMode = initialMode;
  let timeOfDay: TimeOfDayPreset = 'noon';
  let terrainViewMode: TerrainViewMode = 'natural';
  let terrainShader: TerrainShaderParams = { ...DEFAULT_TERRAIN_SHADER_PARAMS };
  let erosionStatus: 'idle' | 'running' | 'ready' | 'error' = 'idle';
  let erosionProgress = 0;
  let erosionStage: 'base' | 'erosion' = 'base';
  let erosionStats: { size: number; droplets: number; durationMs: number } | null = null;
  let currentErodedTextures: ErodedTerrainTextures | null = null;
  const erosionClient = createErosionWorkerClient(512);
  let baseFov = 56;
  const discovered = new Set<string>(loadDiscoveredLandmarks());
  let latestDiscovery: LandmarkDef | null = null;
  let discoveryToastTimer = 0;

  let playerX = PLAYER_SPAWN.x;
  let playerZ = PLAYER_SPAWN.z;
  let playerY = getWalkableHeight(playerX, playerZ);
  let playerYaw = PLAYER_SPAWN.yaw;
  let velX = 0;
  let velZ = 0;
  let velY = 0;
  let isGrounded = true;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let walkPhase = 0;
  let lastStepHalf = 0;
  let landSquash = 0;

  // Camera orbit state
  let camYaw = PLAYER_SPAWN.yaw; // yaw behind player looking toward vista
  let camPitch = 0.11; // scenic low over-the-shoulder angle revealing lake, peaks, and crisp blue sky
  let camDistTarget = 6.0;
  let camDist = 6.0;
  const currentCamPos = new THREE.Vector3();
  const currentLookPos = new THREE.Vector3();
  let cameraInitialized = false;

  // Input state
  const keys = new Set<string>();
  let isTouchingLook = false;
  let hasLastPointer = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let virtualMoveX = 0;
  let virtualMoveY = 0;
  let virtualSprint = false;

  // Sync body state attribute
  const syncMode = (next: GameMode) => {
    mode = next;
    document.body.dataset.state = mode;
    callbacks.onModeChange(mode);
    if (mode !== 'playing') {
      keys.clear();
      isTouchingLook = false;
      hasLastPointer = false;
      virtualMoveX = 0;
      virtualMoveY = 0;
      document.exitPointerLock?.();
    } else {
      hasLastPointer = false;
    }
    pushHudSnapshot(true);
  };
  document.body.dataset.state = mode;

  const warmFactorForTime = (preset: TimeOfDayPreset): number => {
    if (preset === 'dusk') return 1.0;
    if (preset === 'golden') return 0.72;
    if (preset === 'morning') return 0.45;
    return 0.22;
  };
  props.setWarmLightsIntensity(warmFactorForTime(timeOfDay));

  const placePlayerAt = (x: number, z: number, yaw: number) => {
    playerX = x;
    playerZ = z;
    playerY = getWalkableHeight(x, z);
    playerYaw = yaw;
    camYaw = yaw;
    velX = 0;
    velZ = 0;
    velY = 0;
    isGrounded = true;
    cameraInitialized = false;
    playerRig.group.position.set(playerX, playerY, playerZ);
    playerRig.group.rotation.y = playerYaw;
  };
  placePlayerAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.yaw);

  let lastHudEmit = 0;
  const pushHudSnapshot = (force = false) => {
    const now = performance.now();
    if (!force && now - lastHudEmit < 130) return;
    lastHudEmit = now;

    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    const headingDeg = getCompassHeadingDeg(fx, fz);
    const speedMs = Math.hypot(velX, velZ);

    callbacks.onHudUpdate({
      mode,
      regionName: getNearestRegionName(playerX, playerZ),
      altitudeM: worldYToAltitudeMeters(playerY),
      headingDeg,
      cardinal: getCardinalLabel(headingDeg),
      speedKmh: Math.round(speedMs * 3.6),
      discoveredIds: Array.from(discovered),
      totalLandmarks: LANDMARKS.length,
      latestDiscovery: discoveryToastTimer > 0 ? latestDiscovery : null,
      timeOfDay,
      godRaysEnabled: atmosphere.isGodRaysEnabled(),
      terrainViewMode,
      terrainShader,
      erosionStatus,
      erosionProgress,
      erosionStage,
      erosionStats,
      muted: audio.isMuted(),
      cameraDistance: Number(camDistTarget.toFixed(1)),
      playerX: Math.round(playerX),
      playerZ: Math.round(playerZ),
    });
  };

  // --- Event Listeners ---
  const onKeyDown = (e: KeyboardEvent) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === 'KeyM' && !e.repeat) {
      audio.unlock();
      audio.setMuted(!audio.isMuted());
      pushHudSnapshot(true);
      return;
    }
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
      if (mode === 'playing') syncMode('paused');
      else if (mode === 'paused') syncMode('playing');
      return;
    }
    if (mode === 'title' && (e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      audio.unlock();
      syncMode('playing');
      return;
    }
    if (mode !== 'playing') return;

    if (e.code === 'Space' && !e.repeat) {
      jumpBufferTimer = 0.14;
    }
    if (e.code === 'KeyR' && !e.repeat) {
      placePlayerAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.yaw);
    }
    keys.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
    // Variable jump cut if releasing Space while ascending
    if (e.code === 'Space' && velY > 2.2) {
      velY *= 0.55;
    }
  };

  const onBlurOrHide = () => {
    keys.clear();
    isTouchingLook = false;
    hasLastPointer = false;
    virtualMoveX = 0;
    virtualMoveY = 0;
  };

  const canvas = renderer.domElement;
  const applyLookDelta = (dx: number, dy: number, sensitivity: number) => {
    camYaw -= dx * sensitivity;
    camPitch = THREE.MathUtils.clamp(camPitch + dy * (sensitivity * 0.85), -0.22, 0.96);
  };

  const onPointerEnter = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      hasLastPointer = true;
    }
  };
  const onPointerLeave = () => {
    hasLastPointer = false;
  };
  const onPointerDown = (e: PointerEvent) => {
    if (mode !== 'playing') return;
    audio.unlock();
    if (e.pointerType === 'touch') {
      isTouchingLook = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      hasLastPointer = true;
    } else if (e.pointerType === 'mouse' && e.button === 0 && e.target === canvas) {
      // Optional infinite 360° pointer lock on click (safely ignored if sandbox blocks it)
      if (document.pointerLockElement !== canvas && typeof canvas.requestPointerLock === 'function') {
        try {
          const maybePromise = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        } catch {
          // Hover mouse-move look continues working seamlessly without pointer lock
        }
      }
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (mode !== 'playing') return;

    // 1. Pointer-locked infinite 360° mouse look
    if (document.pointerLockElement === canvas && e.pointerType === 'mouse') {
      applyLookDelta(e.movementX, e.movementY, 0.0028);
      return;
    }

    // 2. Touch drag look
    if (e.pointerType === 'touch') {
      if (!isTouchingLook) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      applyLookDelta(dx, dy, 0.0052);
      return;
    }

    // 3. Free hover mouse-move look (NO button held required!)
    if (e.target !== canvas) {
      hasLastPointer = false;
      return;
    }
    if (!hasLastPointer) {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      hasLastPointer = true;
      return;
    }
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    // Guard against sudden jump when re-entering canvas edge
    if (Math.hypot(dx, dy) < 120) {
      applyLookDelta(dx, dy, 0.0044);
    }
  };
  const onPointerUp = () => {
    isTouchingLook = false;
  };
  const onWheel = (e: WheelEvent) => {
    if (mode !== 'playing') return;
    e.preventDefault();
    camDistTarget = THREE.MathUtils.clamp(camDistTarget + e.deltaY * 0.006, 3.2, 16.5);
    pushHudSnapshot(true);
  };
  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  const computeBaseFov = (w: number, h: number) => {
    const aspect = w / Math.max(1, h);
    if (aspect > 1.7) return 54;
    if (aspect < 1.0) return 64;
    return 56;
  };
  baseFov = computeBaseFov(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
  camera.fov = baseFov;
  camera.updateProjectionMatrix();

  const onResize = () => {
    const w = mountEl.clientWidth || window.innerWidth;
    const h = Math.max(1, mountEl.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    baseFov = computeBaseFov(w, h);
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    atmosphere.onResize(w, h);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlurOrHide);
  document.addEventListener('visibilitychange', onBlurOrHide);
  window.addEventListener('resize', onResize);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointerenter', onPointerEnter);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('webglcontextlost', onContextLost);

  // Surface lookup for footstep sound synthesis
  const getFootstepSurface = (): FootstepSurface => {
    if (isOnWoodPier(playerX, playerZ)) return 'wood';
    if (isInWater(playerX, playerZ)) return 'water';
    const b = getBiomeAt(playerX, playerZ);
    if (b === 'snow') return 'snow';
    if (b === 'rock') return 'stone';
    if (b === 'trail') return 'trail';
    return 'grass';
  };

  // --- Simulation Step ---
  const stepSimulation = (dt: number, elapsed: number) => {
    if (discoveryToastTimer > 0) {
      discoveryToastTimer = Math.max(0, discoveryToastTimer - dt);
      if (discoveryToastTimer === 0) pushHudSnapshot(true);
    }

    // Update living world environment continuously on Title & Playing
    const focusX = mode === 'title' ? -18 : playerX;
    const focusZ = mode === 'title' ? 0 : playerZ;
    terrain.update(elapsed, dt, focusX, focusZ);
    atmosphere.update(elapsed, camera, terrain.getSunDirection(), focusX, focusZ);
    foliage.update(elapsed);
    props.update(elapsed, dt);
    wildlife.update(elapsed, dt, playerX, playerZ);

    if (mode === 'title') {
      // Sweeping scenic flyover across the expanded Swiss valley, lakes, Staubbach Falls, and soaring Weisshorn peak
      const orbitA = elapsed * 0.068 + 0.36;
      const camX = -10 + Math.sin(orbitA) * 64;
      const camZ = 58 + Math.cos(orbitA) * 32;
      const groundAtCam = getTerrainHeight(camX, camZ);
      const camY = Math.max(groundAtCam + 7.5, 16.5 + Math.sin(elapsed * 0.12) * 3.8);

      camera.position.set(camX, camY, camZ);
      _lookGoal.set(-8 + Math.sin(elapsed * 0.05) * 10, 22 + Math.sin(elapsed * 0.08) * 2.0, -72);
      camera.lookAt(_lookGoal);

      // Keep player visible standing peacefully on the trail admiring the lake
      playerRig.group.position.set(playerX, playerY, playerZ);
      playerRig.group.rotation.y = playerYaw;
      playerRig.setShadowPosition(playerX, playerY, playerZ, playerY);
      playerRig.updateAnimation(dt, elapsed, {
        speed: 0,
        isSprinting: false,
        isGrounded: true,
        vy: 0,
        inWater: false,
        walkPhase: 0,
        landSquash: 0,
      });
      return;
    }

    if (mode === 'paused') {
      return;
    }

    // --- Playing Mode: Responsive Third-Person Player Physics ---
    let inputForward = 0;
    let inputRight = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) inputForward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inputForward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inputRight += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inputRight -= 1;

    // Combine touch joystick virtual input
    if (Math.abs(virtualMoveX) > 0.05 || Math.abs(virtualMoveY) > 0.05) {
      inputRight += virtualMoveX;
      inputForward += virtualMoveY;
    }

    // Camera-basis horizontal movement vector
    const fwdX = Math.sin(camYaw);
    const fwdZ = Math.cos(camYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    let moveX = fwdX * inputForward + rightX * inputRight;
    let moveZ = fwdZ * inputForward + rightZ * inputRight;
    const moveMag = Math.hypot(moveX, moveZ);
    if (moveMag > 1e-4) {
      const clampedMag = Math.min(1, moveMag);
      moveX = (moveX / moveMag) * clampedMag;
      moveZ = (moveZ / moveMag) * clampedMag;
    }

    const inShallowWater = isInWater(playerX, playerZ);
    const isSprinting = (keys.has('ShiftLeft') || keys.has('ShiftRight') || virtualSprint) && !inShallowWater;
    const maxSpeed = inShallowWater ? 3.2 : isSprinting ? 8.2 : 4.7;

    const targetVx = moveX * maxSpeed;
    const targetVz = moveZ * maxSpeed;
    const accelLambda = moveMag > 0.05 ? 11.5 : 14.0;
    velX = THREE.MathUtils.damp(velX, targetVx, accelLambda, dt);
    velZ = THREE.MathUtils.damp(velZ, targetVz, accelLambda, dt);

    let nextX = playerX + velX * dt;
    let nextZ = playerZ + velZ * dt;

    // Gentle natural mountain perimeter clamp (keeps player inside the valley amphitheater)
    const radialDist = Math.hypot(nextX, nextZ);
    if (radialDist > PLAYABLE_RADIUS) {
      const scale = PLAYABLE_RADIUS / radialDist;
      nextX *= scale;
      nextZ *= scale;
    }

    // Keep player from swimming too deep into the center of the glacial lake (allow knee-deep crystal shore wading!)
    const rawBed = getTerrainHeight(nextX, nextZ);
    if (!isOnWoodPier(nextX, nextZ) && rawBed < WATER_LEVEL - 1.15) {
      // Gently push back toward shallower water
      const curBed = getTerrainHeight(playerX, playerZ);
      if (rawBed < curBed) {
        nextX = playerX;
        nextZ = playerZ;
        velX *= 0.25;
        velZ *= 0.25;
      }
    }

    // Resolve circular collisions against chalets, spruce trunks, and large boulders
    const playerRadius = 0.44;
    for (let i = 0; i < staticColliders.length; i++) {
      const col = staticColliders[i];
      const dx = nextX - col.x;
      const dz = nextZ - col.z;
      const dist = Math.hypot(dx, dz);
      const minD = playerRadius + col.radius;
      if (dist < minD && dist > 1e-4) {
        const push = (minD - dist) / dist;
        nextX += dx * push;
        nextZ += dz * push;
      }
    }

    // Resolve enterable chalet perimeter walls (leaving 1.65m front doorway open)
    const wallRes = resolveChaletWallCollision(nextX, nextZ, playerRadius);
    nextX = wallRes.x;
    nextZ = wallRes.z;

    // Slope check prevents climbing sheer vertical rock faces
    const curWalkY = getWalkableHeight(playerX, playerZ);
    const nextWalkY = getWalkableHeight(nextX, nextZ);
    const stepDelta = Math.hypot(nextX - playerX, nextZ - playerZ);
    if (stepDelta > 1e-4 && nextWalkY - curWalkY > stepDelta * 1.45 && isGrounded) {
      nextX = playerX;
      nextZ = playerZ;
      velX *= 0.2;
      velZ *= 0.2;
    }

    playerX = nextX;
    playerZ = nextZ;
    const groundY = getWalkableHeight(playerX, playerZ);

    // Coyote time & buffered Jump physics
    if (isGrounded) coyoteTimer = 0.11;
    else coyoteTimer = Math.max(0, coyoteTimer - dt);
    jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);

    if (jumpBufferTimer > 0 && coyoteTimer > 0) {
      velY = 7.4;
      isGrounded = false;
      coyoteTimer = 0;
      jumpBufferTimer = 0;
      audio.playJump();
    }

    const wasGrounded = isGrounded;
    if (!isGrounded || velY > 0) {
      velY -= 19.6 * dt;
      playerY += velY * dt;
      if (playerY <= groundY) {
        playerY = groundY;
        if (!wasGrounded && velY < -3.0) {
          landSquash = Math.min(1, Math.abs(velY) / 11);
          audio.playFootstep(getFootstepSurface(), true);
        }
        velY = 0;
        isGrounded = true;
      }
    } else {
      // Smoothly hug terrain slopes when descending/ascending
      if (groundY < playerY - 0.55) {
        isGrounded = false;
      } else {
        playerY = THREE.MathUtils.damp(playerY, groundY, 24, dt);
      }
    }

    landSquash = THREE.MathUtils.damp(landSquash, 0, 11, dt);

    // Smoothly turn player to face travel direction
    const speed = Math.hypot(velX, velZ);
    if (speed > 0.35) {
      const targetYaw = Math.atan2(velX, velZ);
      let diff = targetYaw - playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerYaw += diff * (1 - Math.exp(-12.5 * dt));
    }

    // Distance-synced gait phase & footsteps (feet never skate!)
    if (isGrounded && speed > 0.35) {
      walkPhase += speed * dt * (isSprinting ? 2.15 : 2.55);
      const halfStep = Math.floor(walkPhase / Math.PI);
      if (halfStep !== lastStepHalf) {
        lastStepHalf = halfStep;
        audio.playFootstep(getFootstepSurface(), isSprinting);
      }
    }

    // Apply player transform & contact shadow
    playerRig.group.position.set(playerX, playerY, playerZ);
    playerRig.group.rotation.y = playerYaw;
    playerRig.setShadowPosition(playerX, groundY, playerZ, playerY);
    playerRig.updateAnimation(dt, elapsed, {
      speed,
      isSprinting,
      isGrounded,
      vy: velY,
      inWater: inShallowWater,
      walkPhase,
      landSquash,
    });

    // Subtle sprint FOV expansion for dynamic sense of speed
    const targetFov = isSprinting && speed > 5.0 ? baseFov + 5 : baseFov;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7.5, dt);
      camera.updateProjectionMatrix();
    }

    // Smooth third-person orbit camera with terrain + indoor chalet room containment
    camDist = THREE.MathUtils.damp(camDist, camDistTarget, 9, dt);
    const activeChalet = getChaletAt(playerX, playerZ);
    const effectiveCamDist = activeChalet ? Math.min(camDist, 2.75) : camDist;
    const horizontalDist = effectiveCamDist * Math.cos(camPitch);
    const verticalOffset = effectiveCamDist * Math.sin(camPitch) + (activeChalet ? 1.56 : 1.85);
    const shoulderX = activeChalet ? -Math.cos(camYaw) * 0.42 : 0;
    const shoulderZ = activeChalet ? Math.sin(camYaw) * 0.42 : 0;

    _lookGoal.set(playerX + shoulderX * 0.65, playerY + (activeChalet ? 1.18 : 1.48), playerZ + shoulderZ * 0.65);
    _camGoal.set(
      playerX - Math.sin(camYaw) * horizontalDist + shoulderX,
      playerY + verticalOffset,
      playerZ - Math.cos(camYaw) * horizontalDist + shoulderZ,
    );

    if (activeChalet) {
      // Clamp camera cleanly inside the chalet's plaster walls & beneath its timber ceiling rafters
      const localCam = worldToChaletLocal(_camGoal.x, _camGoal.z, activeChalet);
      const maxLX = 3.42;
      const maxLZ = 2.66;
      const clampedLX = THREE.MathUtils.clamp(localCam.lx, -maxLX, maxLX);
      const clampedLZ = THREE.MathUtils.clamp(localCam.lz, -maxLZ, maxLZ);
      const wCam = chaletLocalToWorld(clampedLX, clampedLZ, activeChalet);
      _camGoal.x = wCam.x;
      _camGoal.z = wCam.z;
      const chaletBaseY = getTerrainHeight(activeChalet.x, activeChalet.z) - 0.15;
      const floorWorldY = chaletBaseY + 0.28 * activeChalet.scale;
      const ceilWorldY = chaletBaseY + (0.28 + 3.1) * activeChalet.scale;
      _camGoal.y = THREE.MathUtils.clamp(_camGoal.y, floorWorldY + 0.72, ceilWorldY - 0.42);
    } else {
      // Keep camera safely above terrain surface so hills never clip the view
      const camGround = getTerrainHeight(_camGoal.x, _camGoal.z);
      if (_camGoal.y < camGround + 0.95) {
        _camGoal.y = camGround + 0.95;
      }
    }

    if (!cameraInitialized) {
      currentCamPos.copy(_camGoal);
      currentLookPos.copy(_lookGoal);
      cameraInitialized = true;
    } else {
      const k = 1 - Math.exp(-10.5 * dt);
      currentCamPos.lerp(_camGoal, k);
      currentLookPos.lerp(_lookGoal, k);
    }

    // Guard camera against slight terrain dips during damping (skip floor clamp above chalet floor)
    if (!activeChalet) {
      const curGround = getTerrainHeight(currentCamPos.x, currentCamPos.z);
      if (currentCamPos.y < curGround + 0.65) {
        currentCamPos.y = curGround + 0.65;
      }
    }

    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookPos);

    // Check landmark discoveries
    const newlyFound = checkLandmarkDiscovery(playerX, playerZ, discovered);
    if (newlyFound) {
      discovered.add(newlyFound.id);
      saveDiscoveredLandmarks(Array.from(discovered));
      latestDiscovery = newlyFound;
      discoveryToastTimer = 4.6;
      audio.playLandmarkChime();
      pushHudSnapshot(true);
    }

    // Update ambient alpine breeze / birdsong / cowbells
    audio.updateAmbience(dt, playerY, wildlife.getNearestCowDistance(playerX, playerZ));

    // Reuse scratch vectors to keep lint happy
    _vecA.set(playerX, playerY, playerZ);
    _vecB.set(velX, velY, velZ);

    pushHudSnapshot(false);
  };

  // --- Animation Loop (with software-WebGL afterDraw pacing!) ---
  let frameId = 0;
  let disposed = false;
  let elapsed = 0;
  let lastWallTime = performance.now();

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 85);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 6);
  };

  const tick = () => {
    if (disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0, (now - lastWallTime) / 1000);
    lastWallTime = now;
    const dt = Math.min(rawDt, 0.05);
    if (mode !== 'paused') {
      elapsed += dt;
    }

    stepSimulation(dt, elapsed);
    atmosphere.renderFrame(renderer, scene, camera);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  };

  const runErosion = (params: ErosionParams) => {
    if (disposed) return;
    erosionStatus = 'running';
    erosionProgress = 0;
    erosionStage = 'base';
    pushHudSnapshot(true);

    let lastEmit = 0;
    erosionClient
      .generate(params, (progress, stage) => {
        if (disposed) return;
        erosionProgress = progress;
        erosionStage = stage;
        const now = performance.now();
        if (now - lastEmit > 110 || progress >= 0.99) {
          lastEmit = now;
          pushHudSnapshot(true);
        }
      })
      .then((res) => {
        if (disposed) {
          res.heightTexture.dispose();
          res.flowDataTexture.dispose();
          return;
        }
        const prev = currentErodedTextures;
        currentErodedTextures = res;
        terrain.applyErodedTerrain(res);
        foliage.reground();
        if (prev) {
          prev.heightTexture.dispose();
          prev.flowDataTexture.dispose();
        }
        if (isGrounded) {
          playerY = getWalkableHeight(playerX, playerZ);
          playerRig.group.position.set(playerX, playerY, playerZ);
        }
        erosionStatus = 'ready';
        erosionProgress = 1;
        erosionStats = {
          size: res.size,
          droplets: res.dropletsSimulated,
          durationMs: Math.round(res.durationMs),
        };
        callbacks.onErosionTextures?.(res);
        pushHudSnapshot(true);
      })
      .catch((err: unknown) => {
        if (disposed) return;
        if (err instanceof Error && /Superseded/i.test(err.message)) return;
        erosionStatus = 'error';
        pushHudSnapshot(true);
      });
  };

  // Initial sync & kick off loop + non-blocking Web Worker hydraulic erosion
  pushHudSnapshot(true);
  runErosion(DEFAULT_EROSION_PARAMS);
  if (isSoftwareGl) {
    tick();
  } else {
    frameId = window.requestAnimationFrame(tick);
  }

  return {
    start: () => {
      audio.unlock();
      cameraInitialized = false;
      syncMode('playing');
      canvas.focus?.();
    },
    pause: () => syncMode('paused'),
    resume: () => {
      audio.unlock();
      syncMode('playing');
    },
    returnToTitle: () => {
      placePlayerAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.yaw);
      syncMode('title');
    },
    restartAtSpawn: () => {
      placePlayerAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.yaw);
      syncMode('playing');
    },
    teleportToLandmark: (landmarkId: string) => {
      const lm = LANDMARKS.find((l) => l.id === landmarkId);
      if (!lm) return;
      placePlayerAt(lm.x, lm.z, lm.spawnYaw);
      discovered.add(lm.id);
      saveDiscoveredLandmarks(Array.from(discovered));
      syncMode('playing');
    },
    setTimeOfDay: (preset: TimeOfDayPreset) => {
      timeOfDay = preset;
      terrain.applyTimePreset(preset, renderer, scene);
      atmosphere.applyTimePreset(preset);
      props.setSunLightHint(terrain.getSunDirection(), terrain.sunLight.color);
      props.setWarmLightsIntensity(warmFactorForTime(preset));
      pushHudSnapshot(true);
    },
    setGodRaysEnabled: (enabled: boolean) => {
      atmosphere.setGodRaysEnabled(enabled);
      pushHudSnapshot(true);
    },
    setTerrainViewMode: (nextMode: TerrainViewMode) => {
      terrainViewMode = nextMode;
      terrain.setTerrainViewMode(nextMode);
      pushHudSnapshot(true);
    },
    setTerrainShaderParams: (params: Partial<TerrainShaderParams>) => {
      terrainShader = { ...terrainShader, ...params };
      terrain.setTerrainShaderParams(params);
      pushHudSnapshot(true);
    },
    regenerateErosion: (params: ErosionParams) => {
      runErosion(params);
    },
    setCameraDistance: (dist: number) => {
      camDistTarget = THREE.MathUtils.clamp(dist, 3.2, 16.5);
      pushHudSnapshot(true);
    },
    toggleMute: () => {
      audio.unlock();
      audio.setMuted(!audio.isMuted());
      pushHudSnapshot(true);
    },
    setVirtualMove: (x: number, y: number) => {
      virtualMoveX = Math.max(-1, Math.min(1, x));
      virtualMoveY = Math.max(-1, Math.min(1, y));
    },
    triggerJump: () => {
      jumpBufferTimer = 0.14;
    },
    setVirtualSprint: (active: boolean) => {
      virtualSprint = active;
    },
    orbitBy: (dx: number, dy: number) => {
      camYaw -= dx * 0.0055;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0045, -0.22, 0.96);
    },
    dispose: () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      erosionClient.dispose();
      if (currentErodedTextures) {
        currentErodedTextures.heightTexture.dispose();
        currentErodedTextures.flowDataTexture.dispose();
        currentErodedTextures = null;
      }
      clearActiveHeightmap();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onBlurOrHide);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      props.dispose();
      textures.dispose();
      atmosphere.dispose();
      terrain.dispose();
      audio.dispose();
      renderer.dispose();
      if (canvas.parentElement === mountEl) {
        mountEl.removeChild(canvas);
      }
    },
  };
}

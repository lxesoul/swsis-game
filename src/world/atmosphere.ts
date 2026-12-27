import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ProceduralTexturePack } from './textures';
import type { TimeOfDayPreset } from './terrainMesh';
import { OESCHI_CENTER, OESCHI_LEVEL, TARN_CENTER, TARN_LEVEL, WATER_LEVEL } from './terrainMath';

export interface AtmosphereConfig {
  rayColor: number;
  rayStrength: number;
  sunFanStrength: number;
  mistColor: number;
  mistOpacity: number;
  screenRayWeight: number;
}

const ATMOSPHERE_PRESETS: Record<TimeOfDayPreset, AtmosphereConfig> = {
  morning: {
    rayColor: 0xffeacc,
    rayStrength: 0.20,
    sunFanStrength: 0.34,
    mistColor: 0xdcebf7,
    mistOpacity: 0.28,
    screenRayWeight: 0.26,
  },
  noon: {
    rayColor: 0xfff6de,
    rayStrength: 0.14,
    sunFanStrength: 0.22,
    mistColor: 0xd8eaf8,
    mistOpacity: 0.18,
    screenRayWeight: 0.14,
  },
  golden: {
    rayColor: 0xffd092,
    rayStrength: 0.26,
    sunFanStrength: 0.46,
    mistColor: 0xf0d6b8,
    mistOpacity: 0.28,
    screenRayWeight: 0.38,
  },
  dusk: {
    rayColor: 0xffac90,
    rayStrength: 0.18,
    sunFanStrength: 0.30,
    mistColor: 0x9aa2c4,
    mistOpacity: 0.24,
    screenRayWeight: 0.22,
  },
};

// Soft feathering shader for volumetric sun shafts: ZERO sharp edges, ZERO horizontal cutoffs
const GOD_RAY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GOD_RAY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform vec3 uColor;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    // Gaussian-like lateral bell curve dissolves card edges completely
    float across = sin(vUv.x * 3.14159265);
    float widthFade = pow(max(across, 0.0), 3.6);

    // Extra-long feathering at BOTH top (cloud/sun source) and bottom (valley fade)
    float topFade = smoothstep(1.0, 0.56, vUv.y);
    float bottomFade = smoothstep(0.0, 0.48, vUv.y);
    float lengthFade = pow(topFade * bottomFade, 1.25);

    // Organic crepuscular sub-rays shifting slowly inside the soft cone
    float s1 = 0.62 + 0.38 * sin(vUv.x * 16.0 + uPhase * 3.1 + uTime * 0.18);
    float s2 = 0.72 + 0.28 * cos(vUv.x * 29.0 - uPhase * 2.3 - uTime * 0.14);
    float streaks = s1 * s2;

    // Smooth edge-on fade so cards never slice harshly
    vec3 V = normalize(cameraPosition - vWorldPos);
    float viewDot = abs(dot(normalize(vWorldNormal), V));
    float angleFade = pow(smoothstep(0.08, 0.62, viewDot), 1.35);

    // Generous near-camera fade so player walks effortlessly beneath sunlit atmosphere
    float camDist = length(cameraPosition - vWorldPos);
    float nearFade = smoothstep(32.0, 95.0, camDist);

    float intensity = widthFade * lengthFade * streaks * angleFade * nearFade * uStrength;
    if (intensity < 0.002) discard;
    gl_FragColor = vec4(uColor * intensity, 1.0);
  }
`;

// Ethereal radial crepuscular fan anchored behind the mountain skyline around the live sun!
// Renders gorgeously on EVERY renderer (including headless software WebGL) when looking toward the sun.
const SUN_FAN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SUN_FAN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    // Centered coordinates (-1..1) on a huge sky-space billboard facing the camera
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0 || uStrength < 0.004) discard;

    float ang = atan(p.y, p.x);

    // Multi-frequency crepuscular rays fanning outward behind jagged alpine peaks
    float rayA = pow(max(0.0, 0.5 + 0.5 * sin(ang * 9.0 + uTime * 0.05)), 2.2);
    float rayB = pow(max(0.0, 0.5 + 0.5 * cos(ang * 15.0 - uTime * 0.035 + 1.2)), 3.0);
    float rayC = pow(max(0.0, 0.5 + 0.5 * sin(ang * 23.0 + uTime * 0.02 + 2.7)), 2.6);
    float spokes = 0.25 + 0.52 * rayA + 0.42 * rayB + 0.28 * rayC;

    // Soft core glow + gentle downward reach across valley ridges
    float radial = smoothstep(1.0, 0.14, r) * smoothstep(0.0, 0.10, r);
    float lowerFavor = mix(0.65, 1.15, smoothstep(0.55, -0.45, p.y));
    float intensity = radial * radial * spokes * lowerFavor * uStrength;

    if (intensity < 0.002) discard;
    gl_FragColor = vec4(uColor * intensity, 1.0);
  }
`;

// Screen-space radial crepuscular light-scattering shader (used inside EffectComposer on hardware GPUs)
const SCREEN_GOD_RAYS_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.75) },
    uSunVisibility: { value: 1.0 },
    uRayColor: { value: new THREE.Color(0xffdfa8) },
    uWeight: { value: 0.22 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisibility;
    uniform vec3 uRayColor;
    uniform float uWeight;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uSunVisibility <= 0.005 || uWeight <= 0.005) {
        gl_FragColor = base;
        return;
      }

      vec2 delta = (vUv - uSunScreenPos) * (0.92 / 24.0);
      vec2 sampleUv = vUv;
      float illuminationDecay = 1.0;
      vec3 acc = vec3(0.0);

      for (int i = 0; i < 24; i++) {
        sampleUv -= delta;
        vec2 clampedUv = clamp(sampleUv, vec2(0.0), vec2(1.0));
        vec3 s = texture2D(tDiffuse, clampedUv).rgb;
        float lum = dot(s, vec3(0.299, 0.587, 0.114));
        float bright = smoothstep(0.68, 1.15, lum);
        acc += s * bright * illuminationDecay;
        illuminationDecay *= 0.945;
      }

      vec3 rays = (acc / 24.0) * uRayColor * uWeight * uSunVisibility;
      float sunDist = length(vUv - uSunScreenPos);
      rays *= smoothstep(1.35, 0.08, sunDist);

      gl_FragColor = vec4(base.rgb + rays, base.a);
    }
  `,
};

export interface AtmosphereSystem {
  godRayGroup: THREE.Group;
  mistGroup: THREE.Group;
  applyTimePreset: (preset: TimeOfDayPreset) => void;
  setGodRaysEnabled: (enabled: boolean) => void;
  isGodRaysEnabled: () => boolean;
  update: (
    time: number,
    camera: THREE.PerspectiveCamera,
    sunDir: THREE.Vector3,
    playerX: number,
    playerZ: number,
  ) => void;
  renderFrame: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ) => void;
  onResize: (width: number, height: number) => void;
  dispose: () => void;
}

const _rayUp = new THREE.Vector3(0, 1, 0);
const _projVec = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _toCam = new THREE.Vector3();
const _sunWorldPos = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _sideNormal = new THREE.Vector3();

export function createAlpineAtmosphere(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
): AtmosphereSystem {
  let raysEnabled = true;
  let activePreset: TimeOfDayPreset = 'noon';

  const godRayGroup = new THREE.Group();

  // --- 1A. Sun-Centered Crepuscular Fan Billboard (gorgeous radial sunbeams slicing past peaks) ---
  const sunFanGeo = new THREE.PlaneGeometry(820, 820);
  const sunFanMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStrength: { value: 0.22 },
      uColor: { value: new THREE.Color(0xfff6de) },
    },
    vertexShader: SUN_FAN_VERTEX,
    fragmentShader: SUN_FAN_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const sunFanMesh = new THREE.Mesh(sunFanGeo, sunFanMat);
  sunFanMesh.renderOrder = 4;
  sunFanMesh.frustumCulled = false;
  godRayGroup.add(sunFanMesh);

  // --- 1B. Soft Cylindrical-Look Sun-Shafts Slicing into Key Alpine Valleys ---
  const rayMaterials: THREE.ShaderMaterial[] = [];

  interface RayAnchor {
    anchorX: number;
    anchorY: number;
    anchorZ: number;
    width: number;
    length: number;
    phase: number;
    weight: number;
  }

  // Tall, wide feathered shafts reaching smoothly from cloud deck past the peaks into distant valley haze
  const rayAnchors: RayAnchor[] = [
    { anchorX: -54, anchorY: 72, anchorZ: -155, width: 92, length: 280, phase: 0.2, weight: 0.95 },
    { anchorX: -12, anchorY: 82, anchorZ: -175, width: 108, length: 300, phase: 1.1, weight: 1.05 },
    { anchorX: 46, anchorY: 68, anchorZ: -145, width: 84, length: 260, phase: 2.0, weight: 0.95 },
    { anchorX: 112, anchorY: 76, anchorZ: -152, width: 96, length: 280, phase: 2.9, weight: 0.85 },
    { anchorX: -168, anchorY: 68, anchorZ: 92, width: 98, length: 270, phase: 4.5, weight: 0.9 },
    { anchorX: 175, anchorY: 72, anchorZ: -55, width: 96, length: 270, phase: 0.8, weight: 0.85 },
    { anchorX: -10, anchorY: 74, anchorZ: 215, width: 110, length: 290, phase: 3.3, weight: 0.75 },
  ];

  const rayGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const rayMeshes: { mesh: THREE.Mesh; anchor: RayAnchor }[] = [];

  for (const anchor of rayAnchors) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStrength: { value: 0.14 * anchor.weight },
        uColor: { value: new THREE.Color(0xfff6de) },
        uPhase: { value: anchor.phase },
      },
      vertexShader: GOD_RAY_VERTEX,
      fragmentShader: GOD_RAY_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    rayMaterials.push(mat);

    const m = new THREE.Mesh(rayGeo, mat);
    m.scale.set(anchor.width, anchor.length, 1);
    m.renderOrder = 5;
    m.frustumCulled = false;
    godRayGroup.add(m);
    rayMeshes.push({ mesh: m, anchor });
  }
  scene.add(godRayGroup);

  // --- 2. Low-Lying Drifting Alpine Valley Mist Layers (photographic aerial perspective) ---
  const mistGroup = new THREE.Group();
  const mistMat = new THREE.MeshBasicMaterial({
    map: textures.softCloud,
    color: 0xd8eaf8,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  const mistSpecs = [
    { x: -38, y: 24, z: -175, sx: 280, sy: 66, speed: 0.45 },
    { x: 96, y: 26, z: -168, sx: 240, sy: 58, speed: 0.38 },
    { x: -168, y: 34, z: -145, sx: 220, sy: 58, speed: 0.52 },
    { x: -168, y: OESCHI_LEVEL + 6.5, z: 98, sx: 155, sy: 36, speed: 0.32 },
    { x: -85, y: 58, z: -315, sx: 380, sy: 98, speed: 0.25 },
    { x: 145, y: 62, z: -295, sx: 360, sy: 92, speed: 0.28 },
    { x: 255, y: 48, z: 25, sx: 290, sy: 74, speed: 0.3 },
    { x: -255, y: 46, z: -20, sx: 290, sy: 74, speed: 0.33 },
    { x: TARN_CENTER.x + 2, y: TARN_LEVEL + 9.5, z: TARN_CENTER.z - 12, sx: 105, sy: 30, speed: 0.5 },
    { x: -42, y: WATER_LEVEL + 4.8, z: -48, sx: 130, sy: 24, speed: 0.35 },
  ];
  for (const s of mistSpecs) {
    const m = new THREE.Mesh(mistGeo, mistMat);
    m.position.set(s.x, s.y, s.z);
    m.scale.set(s.sx, s.sy, 1);
    m.renderOrder = 4;
    mistGroup.add(m);
  }
  scene.add(mistGroup);

  // --- 3. Optional Hardware-GPU EffectComposer Screen-Space God Rays ---
  let composer: EffectComposer | null = null;
  let screenRayPass: ShaderPass | null = null;
  if (!isSoftwareGl) {
    const w = renderer.domElement.clientWidth || window.innerWidth;
    const h = Math.max(1, renderer.domElement.clientHeight || window.innerHeight);
    composer = new EffectComposer(renderer);
    composer.setSize(w, h);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    composer.addPass(new RenderPass(scene, new THREE.PerspectiveCamera()));
    screenRayPass = new ShaderPass(SCREEN_GOD_RAYS_SHADER);
    composer.addPass(screenRayPass);
    composer.addPass(new OutputPass());
  }

  const applyTimePreset = (preset: TimeOfDayPreset) => {
    activePreset = preset;
    const cfg = ATMOSPHERE_PRESETS[preset];
    for (let i = 0; i < rayMaterials.length; i++) {
      const mat = rayMaterials[i];
      const anchor = rayAnchors[i];
      mat.uniforms.uColor.value.setHex(cfg.rayColor);
      mat.uniforms.uStrength.value = raysEnabled ? cfg.rayStrength * anchor.weight : 0;
    }
    sunFanMat.uniforms.uColor.value.setHex(cfg.rayColor);
    sunFanMat.uniforms.uStrength.value = raysEnabled ? cfg.sunFanStrength : 0;
    mistMat.color.setHex(cfg.mistColor);
    mistMat.opacity = cfg.mistOpacity;
    if (screenRayPass) {
      screenRayPass.uniforms.uRayColor.value.setHex(cfg.rayColor);
      screenRayPass.uniforms.uWeight.value = raysEnabled ? cfg.screenRayWeight : 0;
    }
  };

  const setGodRaysEnabled = (enabled: boolean) => {
    raysEnabled = enabled;
    godRayGroup.visible = enabled;
    applyTimePreset(activePreset);
  };

  applyTimePreset('noon');

  const update = (
    time: number,
    camera: THREE.PerspectiveCamera,
    sunDir: THREE.Vector3,
    playerX: number,
    playerZ: number,
  ) => {
    if (raysEnabled) {
      sunFanMat.uniforms.uTime.value = time;
      // Place sun crepuscular fan just in front of the outer glacier silhouette along sun direction
      sunFanMesh.position.copy(camera.position).addScaledVector(sunDir, 690);
      sunFanMesh.lookAt(camera.position);

      for (const m of rayMaterials) {
        m.uniforms.uTime.value = time;
      }
      // Cylindrical-billboard every valley shaft around the sun axis toward the active camera!
      // Eliminates harsh intersecting plane edges from any angle.
      for (const { mesh, anchor } of rayMeshes) {
        mesh.position.set(
          anchor.anchorX + Math.sin(time * 0.035 + anchor.phase) * 5.0,
          anchor.anchorY,
          anchor.anchorZ + Math.cos(time * 0.028 + anchor.phase) * 4.0,
        );
        _toCam.subVectors(camera.position, mesh.position);
        _rightVec.crossVectors(sunDir, _toCam);
        if (_rightVec.lengthSq() < 1e-4) {
          _rightVec.crossVectors(sunDir, _rayUp);
        }
        if (_rightVec.lengthSq() < 1e-4) _rightVec.set(1, 0, 0);
        else _rightVec.normalize();
        _sideNormal.crossVectors(_rightVec, sunDir).normalize();
        _basisMat.makeBasis(_rightVec, sunDir, _sideNormal);
        mesh.quaternion.setFromRotationMatrix(_basisMat);
      }
    }

    for (let i = 0; i < mistGroup.children.length; i++) {
      const m = mistGroup.children[i];
      const spec = mistSpecs[i];
      m.position.x = spec.x + Math.sin(time * 0.025 * spec.speed + i * 1.1) * 18;
      m.position.z = spec.z + Math.cos(time * 0.02 * spec.speed + i * 0.9) * 10;
      m.lookAt(playerX, m.position.y + 4, playerZ);
    }

    if (screenRayPass) {
      _sunWorldPos.copy(camera.position).addScaledVector(sunDir, 900);
      _projVec.copy(_sunWorldPos).project(camera);
      camera.getWorldDirection(_camForward);
      const forwardDot = _camForward.dot(sunDir);
      const vis = THREE.MathUtils.smoothstep(forwardDot, 0.02, 0.45);
      screenRayPass.uniforms.uSunScreenPos.value.set(
        (_projVec.x + 1) * 0.5,
        (_projVec.y + 1) * 0.5,
      );
      screenRayPass.uniforms.uSunVisibility.value = raysEnabled ? vis : 0;
    }
  };

  const renderFrame = (
    activeRenderer: THREE.WebGLRenderer,
    activeScene: THREE.Scene,
    activeCamera: THREE.PerspectiveCamera,
  ) => {
    if (composer && raysEnabled) {
      const renderPass = composer.passes[0] as RenderPass;
      renderPass.scene = activeScene;
      renderPass.camera = activeCamera;
      composer.render();
    } else {
      activeRenderer.render(activeScene, activeCamera);
    }
  };

  const onResize = (width: number, height: number) => {
    if (composer) {
      composer.setSize(width, Math.max(1, height));
    }
  };

  const dispose = () => {
    sunFanGeo.dispose();
    sunFanMat.dispose();
    rayGeo.dispose();
    mistGeo.dispose();
    mistMat.dispose();
    for (const m of rayMaterials) m.dispose();
    if (composer) {
      composer.dispose();
      composer = null;
    }
  };

  return {
    godRayGroup,
    mistGroup,
    applyTimePreset,
    setGodRaysEnabled,
    isGodRaysEnabled: () => raysEnabled,
    update,
    renderFrame,
    onResize,
    dispose,
  };
}

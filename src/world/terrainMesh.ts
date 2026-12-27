import * as THREE from 'three';
import {
  CREEK_POINTS,
  OESCHI_CENTER,
  OESCHI_LEVEL,
  TARN_CENTER,
  WATER_LEVEL,
  WORLD_SIZE,
  fbm,
  getTerrainHeight,
  getTrailDistance,
  setActiveHeightmap,
  smoothstep,
} from './terrainMath';
import type { ErodedTerrainTextures } from './erosion/erosionClient';
import type { ProceduralTexturePack } from './textures';

export type TimeOfDayPreset = 'morning' | 'noon' | 'golden' | 'dusk';
export type TerrainViewMode = 'natural' | 'flow' | 'sediment' | 'height';

export interface LightingConfig {
  label: string;
  elevationDeg: number;
  azimuthDeg: number;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  waterDeep: number;
  waterShallow: number;
  cloudTint: number;
  cloudOpacity: number;
}

export const TIME_PRESETS: Record<TimeOfDayPreset, LightingConfig> = {
  morning: {
    label: 'Morning',
    elevationDeg: 20,
    azimuthDeg: 132,
    skyTop: 0x357fd0,
    skyMid: 0x82bef0,
    skyHorizon: 0xe6eff6,
    sunColor: 0xffebd0,
    sunIntensity: 3.15,
    hemiSky: 0x92c8f4,
    hemiGround: 0x6f9154,
    hemiIntensity: 1.48,
    fogColor: 0xd8e8f4,
    fogDensity: 0.00084,
    exposure: 1.15,
    waterDeep: 0x0a6882,
    waterShallow: 0x34c2c8,
    cloudTint: 0xfff7f0,
    cloudOpacity: 0.80,
  },
  noon: {
    label: 'Noon',
    elevationDeg: 40,
    azimuthDeg: 148,
    skyTop: 0x1f6bc8,
    skyMid: 0x66b0ef,
    skyHorizon: 0xd4eaf9,
    sunColor: 0xfff8eb,
    sunIntensity: 3.3,
    hemiSky: 0x96ccf8,
    hemiGround: 0x6e9052,
    hemiIntensity: 1.58,
    fogColor: 0xcfe6f6,
    fogDensity: 0.00070,
    exposure: 1.15,
    waterDeep: 0x07607c,
    waterShallow: 0x2ab8c4,
    cloudTint: 0xffffff,
    cloudOpacity: 0.82,
  },
  golden: {
    label: 'Golden Hour',
    elevationDeg: 15,
    azimuthDeg: 212,
    skyTop: 0x30589c,
    skyMid: 0x9eb2d4,
    skyHorizon: 0xfad09c,
    sunColor: 0xffd292,
    sunIntensity: 3.45,
    hemiSky: 0xc4c6ea,
    hemiGround: 0x6e884e,
    hemiIntensity: 1.48,
    fogColor: 0xe6d4ba,
    fogDensity: 0.00082,
    exposure: 1.18,
    waterDeep: 0x0c5e78,
    waterShallow: 0x42b2ae,
    cloudTint: 0xffe8ca,
    cloudOpacity: 0.80,
  },
  dusk: {
    label: 'Alpine Dusk',
    elevationDeg: 7,
    azimuthDeg: 232,
    skyTop: 0x1f396e,
    skyMid: 0x6178b6,
    skyHorizon: 0xd99ca8,
    sunColor: 0xffa684,
    sunIntensity: 2.55,
    hemiSky: 0x86a2dc,
    hemiGround: 0x465d5a,
    hemiIntensity: 1.38,
    fogColor: 0x7c8cb2,
    fogDensity: 0.00090,
    exposure: 1.22,
    waterDeep: 0x0d3a58,
    waterShallow: 0x2e7590,
    cloudTint: 0xdfb2c6,
    cloudOpacity: 0.64,
  },
};

export interface TerrainShaderParams {
  snowlineAltitude: number;
  cliffAngleThreshold: number; // dot(worldNormal, up) threshold (0.55..0.95)
  tilingScale: number; // world-space repeats per meter
}

export const DEFAULT_TERRAIN_SHADER_PARAMS: TerrainShaderParams = {
  snowlineAltitude: 33.0,
  cliffAngleThreshold: 0.78,
  tilingScale: 0.085,
};

export interface TerrainSystem {
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  skyMesh: THREE.Mesh;
  cloudsGroup: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  fillLight: THREE.DirectionalLight;
  update: (time: number, dt: number, playerX: number, playerZ: number) => void;
  applyTimePreset: (preset: TimeOfDayPreset, renderer: THREE.WebGLRenderer, scene: THREE.Scene) => void;
  applyErodedTerrain: (eroded: ErodedTerrainTextures) => void;
  setTerrainViewMode: (mode: TerrainViewMode) => void;
  setTerrainShaderParams: (params: Partial<TerrainShaderParams>) => void;
  getSunDirection: () => THREE.Vector3;
  dispose: () => void;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundBounceColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 sDir = normalize(uSunDir);
    float h = max(dir.y, 0.0);

    // Rayleigh optical-depth sky gradient: deeper zenith scatter, brighter horizon air mass
    float rayleighZenith = pow(h, 0.52);
    vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.30, h));
    sky = mix(sky, uTopColor, smoothstep(0.16, 0.90, rayleighZenith));

    // Warm forward Mie scattering glow near the horizon when the sun sits low
    float sunDot = max(dot(dir, sDir), 0.0);
    float lowSunFactor = 1.0 - smoothstep(0.08, 0.55, max(sDir.y, 0.0));
    float horizonBand = exp(-h * 5.2);
    float miePhase = (1.0 + sunDot * sunDot) * 0.5;
    sky += uSunColor * horizonBand * lowSunFactor * pow(sunDot, 3.0) * 0.52;

    // Crisp solar aureole & disc (baked into PMREM cubemap for sharp metallic specular glints)
    float halo = pow(sunDot, 22.0) * (0.30 + 0.16 * miePhase);
    float disc = smoothstep(0.9991, 0.9997, sunDot) * 1.9;
    sky += uSunColor * (halo + disc) * smoothstep(-0.04, 0.08, dir.y);

    // Ground-bounce hemisphere below horizon so underside IBL reflections look natural, never pitch black
    if (dir.y < 0.0) {
      float gMix = smoothstep(0.0, -0.45, dir.y);
      sky = mix(uHorizonColor * 0.82, uGroundBounceColor, gMix);
    }
    gl_FragColor = vec4(sky, 1.0);
  }
`;

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.28 + uTime * 1.25) * cos(wp.z * 0.24 + uTime * 0.9) * 0.038;
    float w2 = sin((wp.x * 0.52 - wp.z * 0.42) + uTime * 1.85) * 0.018;
    wp.y += w1 + w2;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec2 uLakeCenter;
  uniform float uLakeRadius;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float rippleField(vec2 p, float t) {
    float n = 0.0;
    n += vnoise(p * 0.52 + vec2(t * 0.24, -t * 0.16)) * 0.52;
    n += vnoise(p * 1.35 - vec2(t * 0.34, t * 0.22)) * 0.32;
    n += vnoise(p * 2.85 + vec2(t * 0.16, t * 0.48)) * 0.16;
    return n;
  }

  void main() {
    float t = uTime;
    vec2 p = vWorldPos.xz;
    float e = 0.3;
    float hC = rippleField(p, t);
    float hX = rippleField(p + vec2(e, 0.0), t);
    float hZ = rippleField(p + vec2(0.0, e), t);
    vec3 N = normalize(vec3((hC - hX) * 0.72, 1.0, (hC - hZ) * 0.72));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    fresnel = clamp(0.14 + fresnel * 0.84, 0.0, 0.94);

    // Rich crystal turquoise glacial water body centered per lake basin
    float distCenter = length(p - uLakeCenter);
    float depthMask = smoothstep(uLakeRadius, uLakeRadius * 0.24, distCenter);
    vec3 waterBody = mix(uShallowColor, uDeepColor, clamp(depthMask * 0.85 + 0.15, 0.0, 1.0));

    // Crisp sky reflection + white snow mountain suggestion near horizon
    vec3 R = reflect(-V, N);
    vec3 skyRefl = mix(uFogColor * 1.02, uSkyColor * 1.08, smoothstep(0.0, 0.48, max(R.y, 0.0)));
    // Sparkling sun glints across the glacial lake ripples
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(N, H), 0.0), 220.0) * 1.85;
    float softSpec = pow(max(dot(N, H), 0.0), 28.0) * 0.2;

    vec3 col = mix(waterBody, skyRefl, fresnel) + uSunColor * (spec + softSpec);

    // Caustic turquoise shimmer near sunlit pebble shoals
    float caustic = smoothstep(0.62, 0.86, rippleField(p * 1.9, t * 1.3)) * (1.0 - depthMask);
    col += vec3(0.45, 0.78, 0.76) * caustic * 0.28;

    float fogDist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(fogDist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float alpha = mix(0.72, 0.93, clamp(fresnel * 0.65 + depthMask * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createTerrainAndAtmosphere(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  renderer: THREE.WebGLRenderer,
): TerrainSystem {
  const segs = 272;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const trailMask = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, getTerrainHeight(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();
  const normals = geo.attributes.normal as THREE.BufferAttribute;

  const computeBiomeMasks = () => {
    const norms = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norms.getY(i);
      const slope = 1.0 - Math.max(0, Math.min(1, ny));
      const nMicro = fbm(x * 0.095 - 5.1, z * 0.095 + 2.8, 2);

      // Trail mask feeds the dirt/gravel PBR layer inside the fragment shader
      let tMask = 0;
      const trailD = getTrailDistance(x, z);
      if (trailD < 2.8 && y > WATER_LEVEL + 0.2 && slope < 0.36) {
        tMask = 1.0 - smoothstep(0.55, 2.55, trailD + nMicro * 0.26);
      }
      trailMask[i] = tMask;
    }
  };

  void normals;
  computeBiomeMasks();
  const trailAttr = new THREE.BufferAttribute(trailMask, 1);
  geo.setAttribute('aTrailMask', trailAttr);

  // Fallback 1x1 black texture until the hydraulic erosion Web Worker completes
  const emptyFlowTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  emptyFlowTex.needsUpdate = true;

  const erosionUniforms = {
    uFlowDataMap: { value: emptyFlowTex as THREE.Texture },
    uUseFlowMap: { value: 0.0 },
    uViewMode: { value: 0.0 },
    uWorldSize: { value: WORLD_SIZE },
    uWorldHalf: { value: WORLD_SIZE * 0.5 },
    uMinHeight: { value: -8.0 },
    uMaxHeight: { value: 92.0 },
    uWaterLevel: { value: WATER_LEVEL },
    // Exposed splatting shader controls
    uSnowlineAltitude: { value: DEFAULT_TERRAIN_SHADER_PARAMS.snowlineAltitude },
    uCliffAngleThreshold: { value: DEFAULT_TERRAIN_SHADER_PARAMS.cliffAngleThreshold },
    uTilingScale: { value: DEFAULT_TERRAIN_SHADER_PARAMS.tilingScale },
    // Four seamless procedural PBR material layers
    uGrassMap: { value: textures.splatGrass as THREE.Texture },
    uDirtMap: { value: textures.splatDirt as THREE.Texture },
    uRockMap: { value: textures.splatRock as THREE.Texture },
    uSnowMap: { value: textures.splatSnow as THREE.Texture },
  };

  // Balanced envMapIntensity lets live Rayleigh sky IBL softly fill shadows while keeping meadows lush & luminous
  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.89,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });

  terrainMat.customProgramCacheKey = () => 'helvetia-triplanar-splat-v2';
  terrainMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, erosionUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aTrailMask;
         varying vec3 vTerrainWorldPos;
         varying vec3 vTerrainWorldNormal;
         varying float vTrailMask;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 tWp = modelMatrix * vec4(transformed, 1.0);
         vTerrainWorldPos = tWp.xyz;
         vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
         vTrailMask = aTrailMask;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uFlowDataMap;
         uniform float uUseFlowMap;
         uniform float uViewMode;
         uniform float uWorldSize;
         uniform float uWorldHalf;
         uniform float uMinHeight;
         uniform float uMaxHeight;
         uniform float uWaterLevel;
         uniform float uSnowlineAltitude;
         uniform float uCliffAngleThreshold;
         uniform float uTilingScale;
         uniform sampler2D uGrassMap;
         uniform sampler2D uDirtMap;
         uniform sampler2D uRockMap;
         uniform sampler2D uSnowMap;
         varying vec3 vTerrainWorldPos;
         varying vec3 vTerrainWorldNormal;
         varying float vTrailMask;

         // Fast deterministic 2D world-space value noise + 3-octave fBm for organic blend edges
         float tHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }
         float tNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(tHash(i + vec2(0.0, 0.0)), tHash(i + vec2(1.0, 0.0)), u.x),
             mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }
         float tFbm(vec2 p) {
           float v = 0.0;
           float a = 0.5;
           for (int i = 0; i < 3; i++) {
             v += a * (tNoise(p) * 2.0 - 1.0);
             p = p * 2.07 + vec2(17.1, 31.7);
             a *= 0.5;
           }
           return v;
         }
         // Decode sRGB procedural CanvasTexture fetched via custom sampler2D into linear PBR space
         vec3 tToLinear(vec3 srgb) {
           return pow(max(srgb, vec3(0.0)), vec3(2.2));
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec3 wN = normalize(vTerrainWorldNormal);
         float upDot = clamp(dot(wN, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
         float eSlope = 1.0 - upDot;
         float eAlt = clamp((vTerrainWorldPos.y - uMinHeight) / max(1.0, uMaxHeight - uMinHeight), 0.0, 1.0);

         vec2 eUv = clamp((vTerrainWorldPos.xz + uWorldHalf) / uWorldSize, 0.0, 1.0);
         vec3 eData = uUseFlowMap > 0.5 ? texture2D(uFlowDataMap, eUv).rgb : vec3(0.0);
         float eFlow = eData.r;
         float eSediment = eData.g;
         float eCarve = eData.b;

         if (uViewMode < 0.5) {
           // Low-frequency world-space noise breaks up horizontal elevation stripes organically
           float nMacro = tFbm(vTerrainWorldPos.xz * 0.018 + vec2(3.1, -2.4));
           float nMid = tFbm(vTerrainWorldPos.xz * 0.055 - vec2(4.7, 1.9));

           // --- Sample 4 PBR material layers ---
           vec2 planarUv = vTerrainWorldPos.xz * uTilingScale;
           // Subtle macro-scale break-up sample to eliminate any visible tiling repetition across big pastures
           vec3 grassNear = tToLinear(texture2D(uGrassMap, planarUv).rgb);
           vec3 grassFar = tToLinear(texture2D(uGrassMap, planarUv * 0.27 + vec2(0.37, 0.61)).rgb);
           vec3 colGrass = mix(grassNear, grassFar, 0.34) * mix(vec3(0.84, 0.94, 0.78), vec3(1.16, 1.12, 0.90), smoothstep(-0.55, 0.55, nMacro));
           // Richer lush moss/clover boost where eroded sediment settles in gentle meadows
           float fertBoost = smoothstep(0.10, 0.58, eSediment) * smoothstep(0.72, 0.94, upDot) * (1.0 - smoothstep(24.0, 38.0, vTerrainWorldPos.y));
           colGrass = mix(colGrass, colGrass * vec3(0.68, 1.08, 0.62), fertBoost * 0.42);

           vec3 dirtNear = tToLinear(texture2D(uDirtMap, planarUv * 1.15).rgb);
           vec3 dirtFar = tToLinear(texture2D(uDirtMap, planarUv * 0.31 - vec2(0.21, 0.43)).rgb);
           vec3 colDirt = mix(dirtNear, dirtFar, 0.35);

           // Triplanar projection for cliff rock on steep slopes — ZERO UV stretching on sheer cliffs!
           vec3 triW = pow(abs(wN), vec3(4.0));
           triW /= max(0.0001, triW.x + triW.y + triW.z);
           float rockScale = uTilingScale * 0.74;
           vec3 rockX = tToLinear(texture2D(uRockMap, vTerrainWorldPos.zy * rockScale).rgb);
           vec3 rockY = tToLinear(texture2D(uRockMap, vTerrainWorldPos.xz * rockScale).rgb);
           vec3 rockZ = tToLinear(texture2D(uRockMap, vTerrainWorldPos.xy * rockScale).rgb);
           vec3 colRock = rockX * triW.x + rockY * triW.y + rockZ * triW.z;
           // Natural gneiss strata color modulation lifted slightly so lower rock cliffs never turn muddy black
           float strata = 1.08 + 0.24 * sin(vTerrainWorldPos.y * 0.42 + nMacro * 3.8);
           colRock = colRock * strata * vec3(1.06, 1.08, 1.12);

           vec3 snowNear = tToLinear(texture2D(uSnowMap, planarUv * 0.72).rgb);
           vec3 snowFar = tToLinear(texture2D(uSnowMap, planarUv * 0.19 + vec2(0.11, 0.73)).rgb);
           vec3 colSnow = mix(snowNear, snowFar, 0.40);
           // Cool alpine glacial-blue shadow tint on north-facing snow slopes
           float northShade = smoothstep(-0.25, 0.65, -wN.z);
           colSnow = mix(colSnow, colSnow * vec3(0.76, 0.87, 1.04), northShade * 0.42);

           // --- Compute organic height-, slope-, and flow-based layer weights ---
           // 1. Base meadow grass vs high-altitude tundra darkening
           float wGrass = 1.0;

           // 2. Dirt / riverbed weight: hiking trail + shoreline pebbles + carved erosion water channels
           float shoreBand = 1.0 - smoothstep(uWaterLevel - 0.15, uWaterLevel + 1.45 + nMid * 0.45, vTerrainWorldPos.y);
           float riverMask = uUseFlowMap > 0.5
             ? smoothstep(0.22, 0.70, eFlow) * smoothstep(0.08, 0.24, eSlope + eCarve * 0.58)
             : 0.0;
           float wDirt = clamp(max(vTrailMask * 0.92, max(shoreBand * 0.95, riverMask * 0.88)), 0.0, 1.0);

           // Darken submerged glacial lakebed and wet carved riverbeds realistically
           float bedDepth = 1.0 - smoothstep(uWaterLevel - 4.4, uWaterLevel - 0.1, vTerrainWorldPos.y);
           colDirt = mix(colDirt, vec3(0.025, 0.11, 0.13), bedDepth * 0.82);
           colDirt = mix(colDirt, colDirt * vec3(0.42, 0.52, 0.55), riverMask * 0.65);

           // 3. Cliff rock weight: dot(worldNormal, up) against exposed uCliffAngleThreshold + noise + erosion carve
           float noisyCliffThresh = uCliffAngleThreshold + nMid * 0.075 + nMacro * 0.045;
           float cliffFromSlope = 1.0 - smoothstep(noisyCliffThresh - 0.16, noisyCliffThresh + 0.06, upDot);
           float rockFromAlt = smoothstep(uSnowlineAltitude - 10.0 + nMacro * 5.0, uSnowlineAltitude + 2.0 + nMacro * 6.0, vTerrainWorldPos.y);
           float rockFromCarve = uUseFlowMap > 0.5 ? smoothstep(0.16, 0.62, eCarve) * smoothstep(0.10, 0.30, eSlope) : 0.0;
           float wRock = clamp(max(cliffFromSlope, max(rockFromAlt * 0.90, rockFromCarve * 0.75)), 0.0, 1.0);

           // 4. Alpine snow weight: world elevation above uSnowlineAltitude, perturbed by noise, sheds off steep cliffs
           float snowStart = uSnowlineAltitude + nMacro * 8.5 + nMid * 2.8 + eSlope * 20.0;
           float snowAltMask = smoothstep(snowStart - 4.5, snowStart + 6.5, vTerrainWorldPos.y);
           float snowSlopeKeep = smoothstep(uCliffAngleThreshold - 0.24 + nMid * 0.06, uCliffAngleThreshold - 0.02 + nMid * 0.04, upDot);
           float summitHold = smoothstep(uSnowlineAltitude + 20.0 + nMacro * 6.0, uSnowlineAltitude + 34.0 + nMacro * 6.0, vTerrainWorldPos.y)
             * smoothstep(0.32, 0.56, upDot);
           float wSnow = clamp(max(snowAltMask * snowSlopeKeep, summitHold * 0.95), 0.0, 1.0);

           // Layered blend order: Grass -> Dirt/Riverbed -> Triplanar Cliff Rock -> Alpine Snow
           vec3 finalAlbedo = mix(colGrass, colDirt, wDirt);
           finalAlbedo = mix(finalAlbedo, colRock, wRock * (1.0 - wDirt * 0.30 * riverMask));
           finalAlbedo = mix(finalAlbedo, colSnow, wSnow);

           // Gentle crevice darkening inside carved alpine gullies for photographic depth
           float gullyAO = 1.0 - (uUseFlowMap > 0.5 ? smoothstep(0.14, 0.72, eCarve) * 0.22 : 0.0);
           diffuseColor.rgb = finalAlbedo * gullyAO;
         } else if (uViewMode < 1.5) {
           // Crisp linear-space water-flow & carved riverbed visualization
           vec3 base = vec3(0.014, 0.022, 0.036) + vec3(eAlt * 0.045, eAlt * 0.052, eAlt * 0.065);
           vec3 lowFlow = vec3(0.012, 0.18, 0.34);
           vec3 highFlow = vec3(0.06, 0.62, 0.72);
           vec3 fCol = mix(base, lowFlow, smoothstep(0.05, 0.34, eFlow));
           fCol = mix(fCol, highFlow, smoothstep(0.34, 0.78, eFlow));
           diffuseColor.rgb = fCol;
         } else if (uViewMode < 2.5) {
           // Crisp linear-space sediment deposit (emerald/amber) vs erosion carving (crimson/coral)
           vec3 neutral = vec3(0.020, 0.026, 0.032) + vec3(eAlt * 0.038);
           vec3 sCol = mix(neutral, vec3(0.035, 0.36, 0.10), smoothstep(0.06, 0.44, eSediment));
           sCol = mix(sCol, vec3(0.58, 0.40, 0.04), smoothstep(0.46, 0.86, eSediment));
           sCol = mix(sCol, vec3(0.52, 0.07, 0.05), smoothstep(0.14, 0.62, eCarve) * 0.85);
           diffuseColor.rgb = sCol;
         } else {
           // Deep linear-space hypsometric elevation ramp with topographic contours
           vec3 hCol = mix(vec3(0.012, 0.055, 0.14), vec3(0.03, 0.22, 0.10), smoothstep(0.0, 0.22, eAlt));
           hCol = mix(hCol, vec3(0.36, 0.30, 0.09), smoothstep(0.20, 0.46, eAlt));
           hCol = mix(hCol, vec3(0.16, 0.12, 0.14), smoothstep(0.46, 0.72, eAlt));
           hCol = mix(hCol, vec3(0.68, 0.74, 0.82), smoothstep(0.72, 0.95, eAlt));
           float contour = abs(fract(vTerrainWorldPos.y * 0.25) - 0.5);
           hCol *= mix(0.62, 1.0, smoothstep(0.03, 0.09, contour));
           diffuseColor.rgb = hCol;
         }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         if (uViewMode < 0.5) {
           vec3 rN = normalize(vTerrainWorldNormal);
           float rUp = clamp(dot(rN, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
           float rSlope = 1.0 - rUp;
           float rMacro = tFbm(vTerrainWorldPos.xz * 0.018 + vec2(3.1, -2.4));
           vec2 rUv = clamp((vTerrainWorldPos.xz + uWorldHalf) / uWorldSize, 0.0, 1.0);
           vec3 rData = uUseFlowMap > 0.5 ? texture2D(uFlowDataMap, rUv).rgb : vec3(0.0);
           float rChannel = uUseFlowMap > 0.5
             ? smoothstep(0.26, 0.74, rData.r) * smoothstep(0.09, 0.25, rSlope + rData.b * 0.55)
             : 0.0;
           float rRock = 1.0 - smoothstep(uCliffAngleThreshold - 0.16, uCliffAngleThreshold + 0.06, rUp);
           float rSnow = smoothstep(uSnowlineAltitude + rMacro * 8.5 + rSlope * 20.0 - 4.5, uSnowlineAltitude + rMacro * 8.5 + rSlope * 20.0 + 6.5, vTerrainWorldPos.y)
             * smoothstep(uCliffAngleThreshold - 0.24, uCliffAngleThreshold - 0.02, rUp);
           float rVal = mix(0.93, 0.85, max(vTrailMask, rChannel));
           rVal = mix(rVal, 0.86, rRock);
           rVal = mix(rVal, 0.56, rSnow);
           roughnessFactor = mix(rVal, 0.24, rChannel);
         }`,
      );
  };

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  scene.add(terrainMesh);

  // Crystal-clear glacial lake water surfaces (Brienzersee + upper-west Oeschinensee)
  const waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
    uSunColor: { value: new THREE.Color(0xfff8eb) },
    uDeepColor: { value: new THREE.Color(0x07607c) },
    uShallowColor: { value: new THREE.Color(0x2ab8c4) },
    uSkyColor: { value: new THREE.Color(0x66b0ef) },
    uFogColor: { value: new THREE.Color(0xcbe3f4) },
    uFogDensity: { value: 0.00072 },
    uLakeCenter: { value: new THREE.Vector2(-28.0, -12.0) },
    uLakeRadius: { value: 44.0 },
  };

  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });

  const lakeGeo = new THREE.PlaneGeometry(148, 126, 72, 64);
  lakeGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(lakeGeo, waterMat);
  waterMesh.position.set(-28, WATER_LEVEL, -12);
  waterMesh.renderOrder = 2;
  scene.add(waterMesh);

  // Second hanging glacial lake ("Oeschinensee") shaped organically to the carved basin so it never spills over dry shore
  const oeschiUniforms = {
    uTime: waterUniforms.uTime,
    uSunDir: waterUniforms.uSunDir,
    uSunColor: waterUniforms.uSunColor,
    uDeepColor: { value: new THREE.Color(0x065c64) },
    uShallowColor: { value: new THREE.Color(0x2cc2aa) },
    uSkyColor: waterUniforms.uSkyColor,
    uFogColor: waterUniforms.uFogColor,
    uFogDensity: waterUniforms.uFogDensity,
    uLakeCenter: { value: new THREE.Vector2(OESCHI_CENTER.x, OESCHI_CENTER.z) },
    uLakeRadius: { value: 44.0 },
  };
  const oeschiWaterMat = new THREE.ShaderMaterial({
    uniforms: oeschiUniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });
  const oeschiGeo = new THREE.CircleGeometry(1, 56);
  oeschiGeo.rotateX(-Math.PI / 2);
  oeschiGeo.scale(OESCHI_CENTER.rx * 0.96, 1, OESCHI_CENTER.rz * 0.96);
  const oeschiWaterMesh = new THREE.Mesh(oeschiGeo, oeschiWaterMat);
  oeschiWaterMesh.position.set(OESCHI_CENTER.x, OESCHI_LEVEL, OESCHI_CENTER.z);
  oeschiWaterMesh.renderOrder = 2;
  scene.add(oeschiWaterMesh);

  // Subtle recessed creek water stream nested right inside the carved bed (NO floating ramp!)
  const creekCurve = new THREE.CatmullRomCurve3(
    CREEK_POINTS.map((p, idx) => {
      const th = getTerrainHeight(p.x, p.z);
      const t = idx / (CREEK_POINTS.length - 1);
      // Tuck both ends smoothly below tarn/lake water surface so zero harsh polygon pokes through hillsides
      const y = (t < 0.08 || t > 0.86) ? th - 0.15 : Math.max(WATER_LEVEL + 0.04, th + 0.06);
      return new THREE.Vector3(p.x, y, p.z);
    }),
  );
  const creekSegs = 44;
  const creekPts = creekCurve.getPoints(creekSegs);
  const creekVerts: number[] = [];
  const creekIdx: number[] = [];
  const creekCols: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  for (let i = 0; i <= creekSegs; i++) {
    const u = i / creekSegs;
    creekCurve.getTangent(u, tangent);
    side.crossVectors(tangent, up).normalize();
    const w = 1.25 + u * 1.1;
    const pt = creekPts[i];
    const groundY = getTerrainHeight(pt.x, pt.z);
    const wy = (u < 0.08 || u > 0.86) ? groundY - 0.12 : Math.max(WATER_LEVEL + 0.03, groundY + 0.06);
    creekVerts.push(pt.x - side.x * w, wy, pt.z - side.z * w);
    creekVerts.push(pt.x + side.x * w, wy, pt.z + side.z * w);
    // Darker deep glacial blue-teal water tint matching main lake
    const foam = u < 0.35 ? 0.25 : 0.05;
    creekCols.push(0.18 + foam, 0.56 + foam * 0.5, 0.65 + foam * 0.4);
    creekCols.push(0.18 + foam, 0.56 + foam * 0.5, 0.65 + foam * 0.4);
    if (i < creekSegs) {
      const base = i * 2;
      creekIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const creekGeo = new THREE.BufferGeometry();
  creekGeo.setAttribute('position', new THREE.Float32BufferAttribute(creekVerts, 3));
  creekGeo.setAttribute('color', new THREE.Float32BufferAttribute(creekCols, 3));
  creekGeo.setIndex(creekIdx);
  creekGeo.computeVertexNormals();
  const creekMesh = new THREE.Mesh(
    creekGeo,
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.06,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );
  creekMesh.renderOrder = 2;
  scene.add(creekMesh);

  // Nested small alpine tarn tucked cleanly inside rock basin
  const tarnGeo = new THREE.CircleGeometry(8.5, 24);
  tarnGeo.rotateX(-Math.PI / 2);
  const tarnMesh = new THREE.Mesh(tarnGeo, waterMat);
  tarnMesh.position.set(TARN_CENTER.x, getTerrainHeight(TARN_CENTER.x, TARN_CENTER.z) + 1.4, TARN_CENTER.z);
  tarnMesh.renderOrder = 2;
  scene.add(tarnMesh);

  // Custom zero-warning Rayleigh + Mie Swiss Alpine Sky Dome shader (shared with PMREM IBL baker)
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x1c62b8) },
    uMidColor: { value: new THREE.Color(0x5ca4e4) },
    uHorizonColor: { value: new THREE.Color(0xcce4f6) },
    uGroundBounceColor: { value: new THREE.Color(0x4c623d) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
    uSunColor: { value: new THREE.Color(0xfff5e4) },
  };
  const skyDomeGeo = new THREE.SphereGeometry(1850, 32, 20);
  const skyDomeMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  scene.add(skyMesh);

  // Dedicated lightweight Rayleigh sky-IBL scene for dynamic THREE.PMREMGenerator cubemap baking
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const iblSkyScene = new THREE.Scene();
  const iblSkyGeo = new THREE.SphereGeometry(50, 24, 16);
  const iblSkyMesh = new THREE.Mesh(iblSkyGeo, skyDomeMat);
  iblSkyScene.add(iblSkyMesh);
  let activeEnvRT: THREE.WebGLRenderTarget | null = null;
  const lastBakedSunDir = new THREE.Vector3(99, 99, 99);
  const SUN_IBL_THRESHOLD_RAD = THREE.MathUtils.degToRad(2.0);

  const bakeSkyIbl = (activeScene: THREE.Scene, force = false) => {
    if (!force && lastBakedSunDir.lengthSq() < 4 && sunDir.angleTo(lastBakedSunDir) < SUN_IBL_THRESHOLD_RAD) {
      return;
    }
    const nextEnvRT = pmremGenerator.fromScene(iblSkyScene, 0.0, 0.1, 120);
    activeScene.environment = nextEnvRT.texture;
    if (activeEnvRT) {
      activeEnvRT.dispose();
    }
    activeEnvRT = nextEnvRT;
    lastBakedSunDir.copy(sunDir);
  };

  // Large, realistic billowing high-altitude cumulus clouds floating WELL ABOVE the outer giant snow peaks
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({
    map: textures.softCloud,
    color: 0xffffff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  const cloudSpecs: { x: number; y: number; z: number; sx: number; sy: number; speed: number }[] = [];
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2 + 0.15;
    const rad = 460 + (i % 3) * 85;
    const sx = 240 + (i % 4) * 70;
    const sy = 88 + (i % 3) * 26;
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    const y = 265 + (i % 4) * 32;
    const puff = new THREE.Mesh(cloudGeo, cloudMat);
    puff.position.set(x, y, z);
    puff.scale.set(sx, sy, 1);
    puff.lookAt(0, y - 15, 0);
    cloudsGroup.add(puff);
    cloudSpecs.push({ x, y, z, sx, sy, speed: 0.65 + (i % 3) * 0.35 });
  }
  scene.add(cloudsGroup);

  // Crisp sunlit Swiss daylight rig (warm directional key + luminous sky/meadow hemi + cool atmospheric rim fill)
  const sunLight = new THREE.DirectionalLight(0xfff8eb, 3.25);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  const sd = 98;
  sunLight.shadow.camera.left = -sd;
  sunLight.shadow.camera.right = sd;
  sunLight.shadow.camera.top = sd;
  sunLight.shadow.camera.bottom = -sd;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 480;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.04;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x94caf8, 0x6e8c52, 1.55);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight(0xaad0f4, 0.68);
  fillLight.position.set(-180, 95, -140);
  scene.add(fillLight);

  scene.fog = new THREE.FogExp2(0xcbe3f4, 0.00072);
  const sunDir = new THREE.Vector3();

  const applyTimePreset = (preset: TimeOfDayPreset, activeRenderer: THREE.WebGLRenderer, activeScene: THREE.Scene) => {
    const cfg = TIME_PRESETS[preset];
    const phi = THREE.MathUtils.degToRad(90 - cfg.elevationDeg);
    const theta = THREE.MathUtils.degToRad(cfg.azimuthDeg);
    sunDir.setFromSphericalCoords(1, phi, theta).normalize();

    skyUniforms.uTopColor.value.setHex(cfg.skyTop);
    skyUniforms.uMidColor.value.setHex(cfg.skyMid);
    skyUniforms.uHorizonColor.value.setHex(cfg.skyHorizon);
    skyUniforms.uGroundBounceColor.value.setHex(cfg.hemiGround);
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uSunColor.value.setHex(cfg.sunColor);

    sunLight.color.setHex(cfg.sunColor);
    sunLight.intensity = cfg.sunIntensity;
    // Sync HemisphereLight sky zenith & ground bounce directly to the live Rayleigh sky dome
    hemiLight.color.setHex(cfg.skyTop).lerp(new THREE.Color(cfg.skyMid), 0.42);
    hemiLight.groundColor.setHex(cfg.hemiGround);
    hemiLight.intensity = cfg.hemiIntensity;

    // Re-bake live PMREM environment cubemap from procedural Rayleigh sky when sun angle shifts significantly
    bakeSkyIbl(activeScene, true);

    const fog = activeScene.fog as THREE.FogExp2;
    if (fog) {
      fog.color.setHex(cfg.fogColor);
      fog.density = cfg.fogDensity;
    }
    activeScene.background = new THREE.Color(cfg.skyHorizon);
    activeRenderer.toneMappingExposure = cfg.exposure;

    waterUniforms.uSunDir.value.copy(sunDir);
    waterUniforms.uSunColor.value.setHex(cfg.sunColor);
    waterUniforms.uDeepColor.value.setHex(cfg.waterDeep);
    waterUniforms.uShallowColor.value.setHex(cfg.waterShallow);
    waterUniforms.uSkyColor.value.setHex(cfg.skyMid);
    waterUniforms.uFogColor.value.setHex(cfg.fogColor);
    waterUniforms.uFogDensity.value = cfg.fogDensity;

    cloudMat.color.setHex(cfg.cloudTint);
    cloudMat.opacity = cfg.cloudOpacity;
  };

  applyTimePreset('noon', renderer, scene);

  const update = (time: number, dt: number, playerX: number, playerZ: number) => {
    waterUniforms.uTime.value = time;
    skyMesh.position.set(playerX, 0, playerZ);

    sunLight.position.set(
      playerX + sunDir.x * 165,
      Math.max(30, sunDir.y * 165),
      playerZ + sunDir.z * 165,
    );
    sunLight.target.position.set(playerX, 4, playerZ);
    sunLight.target.updateMatrixWorld();

    for (let i = 0; i < cloudsGroup.children.length; i++) {
      const m = cloudsGroup.children[i];
      const spec = cloudSpecs[i];
      m.position.x = spec.x + Math.sin(time * 0.012 * spec.speed + i) * 24;
      m.position.z = spec.z + Math.cos(time * 0.01 * spec.speed + i * 0.7) * 18;
      m.lookAt(playerX, m.position.y - 12, playerZ);
    }

    void dt;
  };

  const viewModeToIndex: Record<TerrainViewMode, number> = {
    natural: 0.0,
    flow: 1.0,
    sediment: 2.0,
    height: 3.0,
  };

  const setTerrainViewMode = (mode: TerrainViewMode) => {
    erosionUniforms.uViewMode.value = viewModeToIndex[mode];
  };

  const setTerrainShaderParams = (params: Partial<TerrainShaderParams>) => {
    if (params.snowlineAltitude !== undefined) {
      erosionUniforms.uSnowlineAltitude.value = params.snowlineAltitude;
    }
    if (params.cliffAngleThreshold !== undefined) {
      erosionUniforms.uCliffAngleThreshold.value = params.cliffAngleThreshold;
    }
    if (params.tilingScale !== undefined) {
      erosionUniforms.uTilingScale.value = params.tilingScale;
    }
  };

  const applyErodedTerrain = (eroded: ErodedTerrainTextures) => {
    setActiveHeightmap(eroded.heightmap, eroded.size);

    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, getTerrainHeight(pos.getX(i), pos.getZ(i)));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    computeBiomeMasks();
    trailAttr.needsUpdate = true;
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    tarnMesh.position.set(
      TARN_CENTER.x,
      getTerrainHeight(TARN_CENTER.x, TARN_CENTER.z) + 1.4,
      TARN_CENTER.z,
    );

    const prevTex = erosionUniforms.uFlowDataMap.value;
    erosionUniforms.uFlowDataMap.value = eroded.flowDataTexture;
    erosionUniforms.uUseFlowMap.value = 1.0;
    erosionUniforms.uMinHeight.value = eroded.minHeight;
    erosionUniforms.uMaxHeight.value = eroded.maxHeight;
    if (prevTex && prevTex !== eroded.flowDataTexture && prevTex === emptyFlowTex) {
      prevTex.dispose();
    }
  };

  return {
    terrainMesh,
    waterMesh,
    skyMesh,
    cloudsGroup,
    sunLight,
    hemiLight,
    fillLight,
    update,
    applyTimePreset,
    applyErodedTerrain,
    setTerrainViewMode,
    setTerrainShaderParams,
    getSunDirection: () => sunDir,
    dispose: () => {
      if (activeEnvRT) {
        activeEnvRT.dispose();
        activeEnvRT = null;
      }
      oeschiGeo.dispose();
      oeschiWaterMat.dispose();
      iblSkyGeo.dispose();
      skyDomeGeo.dispose();
      skyDomeMat.dispose();
      pmremGenerator.dispose();
    },
  };
}

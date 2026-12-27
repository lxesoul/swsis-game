import * as THREE from 'three';
import { createRng } from '../terrainMath';

export interface InteriorMaterialPack {
  oakFloorMat: THREE.MeshPhysicalMaterial;
  plasterWallMat: THREE.MeshPhysicalMaterial;
  darkBeamMat: THREE.MeshPhysicalMaterial;
  furnitureWoodMat: THREE.MeshPhysicalMaterial;
  cabinetMat: THREE.MeshPhysicalMaterial;
  countertopMat: THREE.MeshPhysicalMaterial;
  sofaFabricMat: THREE.MeshPhysicalMaterial;
  curtainMat: THREE.MeshPhysicalMaterial;
  rugMat: THREE.MeshPhysicalMaterial;
  frameWoodMat: THREE.MeshPhysicalMaterial;
  artCanvasMat: THREE.MeshPhysicalMaterial;
  ceramicMat: THREE.MeshPhysicalMaterial;
  bookMat: THREE.MeshPhysicalMaterial;
  metalMat: THREE.MeshPhysicalMaterial;
  lampShadeMat: THREE.MeshPhysicalMaterial;
  hearthStoneMat: THREE.MeshPhysicalMaterial;
  hearthEmberMat: THREE.MeshStandardMaterial;
  plantPotMat: THREE.MeshPhysicalMaterial;
  plantLeafMat: THREE.MeshPhysicalMaterial;
  edgeGrimeDecalMat: THREE.MeshBasicMaterial;
  windowGlassMat: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

/** Convert grayscale height canvas into a true tangent-space RGB normal map */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      out[i] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAniso);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(
  w: number,
  h = w,
  willReadFrequently = true,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently })!];
}

function configCanvasTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  rx = 1,
  ry = 1,
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = Math.min(8, maxAniso);
  t.needsUpdate = true;
  return t;
}

/**
 * Inject subtle procedural edge-wear, room-corner ambient darkening, and baseboard dust/grime
 * directly into Three.js MeshPhysicalMaterial fragment shaders so no surface ever looks plastic.
 */
function injectProceduralGrime(
  mat: THREE.MeshPhysicalMaterial,
  opts: {
    mode: 'floor' | 'wall' | 'prop';
    grimeStrength: number;
    edgeWearStrength?: number;
    roomHalfW?: number;
    roomHalfD?: number;
    floorY?: number;
    ceilingY?: number;
  },
) {
  const rhw = (opts.roomHalfW ?? 3.8).toFixed(3);
  const rhd = (opts.roomHalfD ?? 3.0).toFixed(3);
  const fy = (opts.floorY ?? 0.28).toFixed(3);
  const cy = (opts.ceilingY ?? 3.38).toFixed(3);
  const gs = opts.grimeStrength.toFixed(3);
  const ew = (opts.edgeWearStrength ?? 0.08).toFixed(3);

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec3 vObjPos;\nvarying vec3 vObjNorm;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n  vObjPos = position;\n  vObjNorm = normalize(normal);\n`,
      );

    shader.fragmentShader =
      `varying vec3 vObjPos;\nvarying vec3 vObjNorm;\n` +
      `float gHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n` +
      `float gNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f); return mix(mix(gHash(i), gHash(i+vec2(1,0)), u.x), mix(gHash(i+vec2(0,1)), gHash(i+vec2(1,1)), u.x), u.y); }\n` +
      shader.fragmentShader;

    if (opts.mode === 'floor') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float dEdgeX = max(0.0, ${rhw} - abs(vObjPos.x));
        float dEdgeZ = max(0.0, ${rhd} - abs(vObjPos.z));
        float edgeDist = min(dEdgeX, dEdgeZ);
        float dustNoise = gNoise(vObjPos.xz * 2.8) * 0.65 + gNoise(vObjPos.xz * 7.5) * 0.35;
        float wallGrime = smoothstep(0.68, 0.0, edgeDist) * (0.55 + 0.45 * dustNoise);
        float scuff = smoothstep(0.55, 0.85, gNoise(vObjPos.xz * 1.65 + 4.1)) * 0.22;
        diffuseColor.rgb *= (1.0 - wallGrime * ${gs} - scuff * 0.25);
        `,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rEdge = min(max(0.0, ${rhw} - abs(vObjPos.x)), max(0.0, ${rhd} - abs(vObjPos.z)));
        roughnessFactor = clamp(roughnessFactor + smoothstep(0.75, 0.0, rEdge) * 0.24, 0.08, 0.98);
        `,
      );
    } else if (opts.mode === 'wall') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float hFromFloor = vObjPos.y - ${fy};
        float hFromCeil = ${cy} - vObjPos.y;
        float mNoise = gNoise(vec2(vObjPos.x + vObjPos.z, vObjPos.y) * 3.1);
        float baseGrime = smoothstep(0.46, 0.0, hFromFloor) * (0.58 + 0.42 * mNoise);
        float ceilAO = smoothstep(0.36, 0.0, hFromCeil) * 0.45;
        float cornerX = smoothstep(0.55, 0.0, ${rhw} - abs(vObjPos.x));
        float cornerZ = smoothstep(0.55, 0.0, ${rhd} - abs(vObjPos.z));
        float cornerAO = min(cornerX, cornerZ) * 0.72 + (cornerX + cornerZ) * 0.08;
        float totalDark = clamp((baseGrime + ceilAO + cornerAO) * ${gs}, 0.0, 0.46);
        diffuseColor.rgb *= (1.0 - totalDark);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.79, 0.72), baseGrime * 0.35);
        `,
      );
    } else {
      // Furniture / countertops / props: subtle bottom contact darkening + grazing bevel edge wear
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float pNoise = gNoise(vObjPos.xz * 6.2 + vObjPos.y * 4.5);
        float lowGrime = smoothstep(0.18, 0.0, vObjPos.y) * (0.45 + 0.55 * pNoise) * ${gs};
        float topWear = smoothstep(0.55, 0.92, abs(vObjNorm.y)) * smoothstep(0.58, 0.90, pNoise) * ${ew};
        diffuseColor.rgb = diffuseColor.rgb * (1.0 - lowGrime) + vec3(0.08, 0.06, 0.04) * topWear;
        `,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float wNoise = gNoise(vObjPos.xz * 8.0 + vObjPos.y * 5.0);
        roughnessFactor = clamp(roughnessFactor + (wNoise - 0.5) * 0.14 + smoothstep(0.14, 0.0, vObjPos.y) * 0.16, 0.08, 0.98);
        `,
      );
    }
  };
  mat.customProgramCacheKey = () => `chalet_grime_${opts.mode}_${gs}_${ew}`;
}

export function createInteriorMaterials(maxAniso: number): InteriorMaterialPack {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- 1. Hardwood Smoked Swiss Oak Floor (albedo + grain roughness + tangent-space normal + clearcoat) ---
  const [ofCol, ofCtx] = makeCanvas(512);
  const [ofHgt, ofHCtx] = makeCanvas(512);
  const [ofRgh, ofRCtx] = makeCanvas(512);
  const rngFloor = createRng(9101);
  ofCtx.fillStyle = '#6f4b2f';
  ofCtx.fillRect(0, 0, 512, 512);
  ofHCtx.fillStyle = '#909090';
  ofHCtx.fillRect(0, 0, 512, 512);
  ofRCtx.fillStyle = '#6a6a6a'; // waxed oak baseline ~0.41 roughness
  ofRCtx.fillRect(0, 0, 512, 512);

  const plankRows = 8;
  const pH = 512 / plankRows;
  for (let r = 0; r < plankRows; r++) {
    const y0 = r * pH;
    const jointX = Math.floor(rngFloor() * 240 + 130);
    for (let seg = 0; seg < 2; seg++) {
      const sx = seg === 0 ? 0 : jointX;
      const sw = seg === 0 ? jointX : 512 - jointX;
      const tone = (rngFloor() - 0.5) * 32;
      const cr = Math.max(70, Math.min(156, Math.round(124 + tone)));
      const cg = Math.max(46, Math.min(112, Math.round(86 + tone * 0.72)));
      const cb = Math.max(26, Math.min(72, Math.round(54 + tone * 0.52)));
      ofCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ofCtx.fillRect(sx, y0, sw, pH);
      const rBase = Math.round(92 + (rngFloor() - 0.5) * 34);
      ofRCtx.fillStyle = `rgb(${rBase},${rBase},${rBase})`;
      ofRCtx.fillRect(sx, y0, sw, pH);

      // Rich flowing oak wood grain fibers & knots
      for (let g = 0; g < 34; g++) {
        const gy = y0 + rngFloor() * pH;
        const dark = rngFloor() > 0.38;
        ofCtx.strokeStyle = dark ? 'rgba(42,24,12,0.28)' : 'rgba(188,142,96,0.18)';
        ofCtx.lineWidth = 0.8 + rngFloor() * 1.4;
        ofHCtx.strokeStyle = dark ? 'rgba(65,65,65,0.42)' : 'rgba(180,180,180,0.34)';
        ofRCtx.strokeStyle = dark ? 'rgba(176,176,176,0.52)' : 'rgba(66,66,66,0.36)'; // grain pores matte, ridges glossy!
        ofCtx.beginPath();
        ofHCtx.beginPath();
        ofRCtx.beginPath();
        for (let x = sx; x <= sx + sw; x += 24) {
          const wy = gy + Math.sin(x * 0.025 + g * 0.7) * 2.1;
          if (x === sx) {
            ofCtx.moveTo(x, wy);
            ofHCtx.moveTo(x, wy);
            ofRCtx.moveTo(x, wy);
          } else {
            ofCtx.lineTo(x, wy);
            ofHCtx.lineTo(x, wy);
            ofRCtx.lineTo(x, wy);
          }
        }
        ofCtx.stroke();
        ofHCtx.stroke();
        ofRCtx.stroke();
      }
      // End butt joint seam
      ofCtx.fillStyle = 'rgba(28,16,8,0.85)';
      ofCtx.fillRect(sx, y0, 2, pH);
      ofHCtx.fillStyle = '#181818';
      ofHCtx.fillRect(sx, y0, 2, pH);
    }
    // Beveled plank groove
    ofCtx.fillStyle = 'rgba(22,12,6,0.86)';
    ofCtx.fillRect(0, y0 + pH - 2, 512, 2.5);
    ofHCtx.fillStyle = '#101010';
    ofHCtx.fillRect(0, y0 + pH - 2, 512, 3);
    ofRCtx.fillStyle = '#e8e8e8'; // dusty matte groove
    ofRCtx.fillRect(0, y0 + pH - 2, 512, 3);
  }
  const oakColorTex = track(configCanvasTex(ofCol, true, maxAniso, 3, 3));
  const oakRoughTex = track(configCanvasTex(ofRgh, false, maxAniso, 3, 3));
  const oakNormalTex = track(heightCanvasToNormalTexture(ofHgt, 3.2, maxAniso, 3, 3));

  const oakFloorMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: oakColorTex,
      roughnessMap: oakRoughTex,
      normalMap: oakNormalTex,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 1.0,
      metalness: 0.0,
      clearcoat: 0.78,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.48,
    }),
  );
  injectProceduralGrime(oakFloorMat, { mode: 'floor', grimeStrength: 0.34, roomHalfW: 3.8, roomHalfD: 3.0 });

  // --- 2. Honed Alpine Slate Countertop (veined stone + crisp clearcoat + edge wear) ---
  const [ctCol, ctCtx] = makeCanvas(256);
  const [ctHgt, ctHCtx] = makeCanvas(256);
  const [ctRgh, ctRCtx] = makeCanvas(256);
  const rngCt = createRng(9202);
  ctCtx.fillStyle = '#2d3236';
  ctCtx.fillRect(0, 0, 256, 256);
  ctHCtx.fillStyle = '#828282';
  ctHCtx.fillRect(0, 0, 256, 256);
  ctRCtx.fillStyle = '#5a5a5a';
  ctRCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = rngCt() * 256;
    const y = rngCt() * 256;
    const r = 6 + rngCt() * 22;
    const dark = rngCt() > 0.48;
    ctCtx.fillStyle = dark ? 'rgba(26,30,34,0.22)' : 'rgba(92,98,104,0.16)';
    ctCtx.beginPath();
    ctCtx.arc(x, y, r, 0, Math.PI * 2);
    ctCtx.fill();
    const rv = dark ? 110 : 72;
    ctRCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    ctRCtx.beginPath();
    ctRCtx.arc(x, y, r, 0, Math.PI * 2);
    ctRCtx.fill();
  }
  // Delicate white-quartz veins
  for (let v = 0; v < 14; v++) {
    ctCtx.strokeStyle = 'rgba(218,220,218,0.22)';
    ctCtx.lineWidth = 0.8 + rngCt() * 1.4;
    ctCtx.beginPath();
    let vx = 0;
    let vy = rngCt() * 256;
    ctCtx.moveTo(vx, vy);
    while (vx < 256) {
      vx += 16;
      vy += (rngCt() - 0.5) * 18;
      ctCtx.lineTo(vx, vy);
    }
    ctCtx.stroke();
  }
  const countertopMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: track(configCanvasTex(ctCol, true, maxAniso, 2, 1)),
      roughnessMap: track(configCanvasTex(ctRgh, false, maxAniso, 2, 1)),
      normalMap: track(heightCanvasToNormalTexture(ctHgt, 1.8, maxAniso, 2, 1)),
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.9,
      metalness: 0.04,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.55,
    }),
  );
  injectProceduralGrime(countertopMat, { mode: 'prop', grimeStrength: 0.18, edgeWearStrength: 0.25 });

  // --- 3. Bouclé / Linen Woven Fabric Normal & Roughness (Sofa, Curtains, Rug) ---
  const [fbHgt, fbHCtx] = makeCanvas(256);
  const [fbRgh, fbRCtx] = makeCanvas(256);
  fbHCtx.fillStyle = '#808080';
  fbHCtx.fillRect(0, 0, 256, 256);
  fbRCtx.fillStyle = '#eaeaea'; // very matte ~0.92 fabric
  fbRCtx.fillRect(0, 0, 256, 256);
  const rngFb = createRng(9303);
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const checker = ((x >> 2) + (y >> 2)) & 1;
      const v = (checker ? 168 : 96) + Math.floor((rngFb() - 0.5) * 28);
      fbHCtx.fillStyle = `rgb(${v},${v},${v})`;
      fbHCtx.fillRect(x, y, 3, 3);
      const rv = checker ? 242 : 216;
      fbRCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      fbRCtx.fillRect(x, y, 3, 3);
    }
  }
  const fabricNormalTex = track(heightCanvasToNormalTexture(fbHgt, 3.0, maxAniso, 4, 4));
  const fabricRoughTex = track(configCanvasTex(fbRgh, false, maxAniso, 4, 4));

  const sofaFabricMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x8d8170, // warm taupe-oatmeal alpine bouclé (rich contrast against lime plaster)
      normalMap: fabricNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: fabricRoughTex,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.85,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xcfbeaa),
      envMapIntensity: 0.14,
    }),
  );
  injectProceduralGrime(sofaFabricMat, { mode: 'prop', grimeStrength: 0.26, edgeWearStrength: 0.12 });

  const curtainMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xbcae96, // unbleached natural flax linen with deep drapery folds
      normalMap: fabricNormalTex,
      normalScale: new THREE.Vector2(0.6, 0.95),
      roughnessMap: fabricRoughTex,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.8,
      sheenRoughness: 0.74,
      sheenColor: new THREE.Color(0xddd0bc),
      side: THREE.DoubleSide,
      envMapIntensity: 0.14,
    }),
  );

  // --- 4. Woven Alpine Wool Rug (geometric Swiss folk diamond-chevron pattern + sheen!) ---
  const [rgCol, rgCtx] = makeCanvas(512);
  rgCtx.fillStyle = '#c8b89b';
  rgCtx.fillRect(0, 0, 512, 512);
  // Subtle charcoal double border
  rgCtx.strokeStyle = '#383d3d';
  rgCtx.lineWidth = 18;
  rgCtx.strokeRect(24, 24, 464, 464);
  rgCtx.strokeStyle = '#924034';
  rgCtx.lineWidth = 6;
  rgCtx.strokeRect(48, 48, 416, 416);
  // Traditional geometric alpine diamonds across center field
  rgCtx.strokeStyle = '#525750';
  rgCtx.lineWidth = 7;
  for (let gx = 96; gx <= 416; gx += 106) {
    for (let gy = 96; gy <= 416; gy += 106) {
      rgCtx.beginPath();
      rgCtx.moveTo(gx, gy - 42);
      rgCtx.lineTo(gx + 42, gy);
      rgCtx.lineTo(gx, gy + 42);
      rgCtx.lineTo(gx - 42, gy);
      rgCtx.closePath();
      rgCtx.stroke();
      rgCtx.fillStyle = '#9b4a3d';
      rgCtx.beginPath();
      rgCtx.arc(gx, gy, 10, 0, Math.PI * 2);
      rgCtx.fill();
    }
  }
  const rngRg = createRng(9404);
  for (let i = 0; i < 6000; i++) {
    rgCtx.fillStyle = rngRg() > 0.5 ? 'rgba(255,250,240,0.10)' : 'rgba(30,22,14,0.10)';
    rgCtx.fillRect(rngRg() * 512, rngRg() * 512, 2, 4);
  }
  const rugMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: track(configCanvasTex(rgCol, true, maxAniso, 1, 1)),
      normalMap: fabricNormalTex,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: fabricRoughTex,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.95,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xebe0ce),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      envMapIntensity: 0.14,
    }),
  );

  // --- 5. Warm Lime Plaster Interior Walls (troweled normal + procedural floor-edge grime & corner AO!) ---
  const [plCol, plCtx] = makeCanvas(256);
  const [plHgt, plHCtx] = makeCanvas(256);
  const rngPl = createRng(9505);
  plCtx.fillStyle = '#d4c8b4';
  plCtx.fillRect(0, 0, 256, 256);
  plHCtx.fillStyle = '#808080';
  plHCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 360; i++) {
    const x = rngPl() * 256;
    const y = rngPl() * 256;
    const r = 10 + rngPl() * 28;
    plCtx.fillStyle = rngPl() > 0.5 ? 'rgba(196,182,162,0.22)' : 'rgba(232,224,208,0.18)';
    plCtx.beginPath();
    plCtx.arc(x, y, r, 0, Math.PI * 2);
    plCtx.fill();
    const hv = rngPl() > 0.5 ? 148 : 112;
    plHCtx.fillStyle = `rgba(${hv},${hv},${hv},0.22)`;
    plHCtx.beginPath();
    plHCtx.arc(x, y, r, 0, Math.PI * 2);
    plHCtx.fill();
  }
  const plasterWallMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: track(configCanvasTex(plCol, true, maxAniso, 3, 2)),
      normalMap: track(heightCanvasToNormalTexture(plHgt, 1.6, maxAniso, 3, 2)),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.14,
    }),
  );
  injectProceduralGrime(plasterWallMat, {
    mode: 'wall',
    grimeStrength: 0.42,
    roomHalfW: 3.8,
    roomHalfD: 3.0,
    floorY: 0.28,
    ceilingY: 3.38,
  });

  // --- 6. Oiled Walnut Furniture & Dark Timber Ceiling Beams ---
  const [wfCol, wfCtx] = makeCanvas(256);
  const [wfHgt, wfHCtx] = makeCanvas(256);
  const [wfRgh, wfRCtx] = makeCanvas(256);
  const rngWf = createRng(9606);
  wfCtx.fillStyle = '#5c3c26';
  wfCtx.fillRect(0, 0, 256, 256);
  wfHCtx.fillStyle = '#808080';
  wfHCtx.fillRect(0, 0, 256, 256);
  wfRCtx.fillStyle = '#7e7e7e';
  wfRCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const sy = rngWf() * 256;
    const dark = rngWf() > 0.4;
    wfCtx.strokeStyle = dark ? 'rgba(34,18,10,0.34)' : 'rgba(148,104,68,0.22)';
    wfCtx.lineWidth = 1.0 + rngWf() * 1.4;
    wfHCtx.strokeStyle = dark ? 'rgba(55,55,55,0.4)' : 'rgba(180,180,180,0.3)';
    wfRCtx.strokeStyle = dark ? 'rgba(165,165,165,0.45)' : 'rgba(84,84,84,0.35)';
    wfCtx.beginPath();
    wfHCtx.beginPath();
    wfRCtx.beginPath();
    wfCtx.moveTo(0, sy);
    wfHCtx.moveTo(0, sy);
    wfRCtx.moveTo(0, sy);
    for (let x = 0; x <= 256; x += 24) {
      const wy = sy + Math.sin(x * 0.035 + i) * 2.4;
      wfCtx.lineTo(x, wy);
      wfHCtx.lineTo(x, wy);
      wfRCtx.lineTo(x, wy);
    }
    wfCtx.stroke();
    wfHCtx.stroke();
    wfRCtx.stroke();
  }
  const woodNormal = track(heightCanvasToNormalTexture(wfHgt, 2.2, maxAniso, 1, 1));
  const woodRough = track(configCanvasTex(wfRgh, false, maxAniso, 1, 1));
  const furnitureWoodMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: track(configCanvasTex(wfCol, true, maxAniso, 1, 1)),
      normalMap: woodNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: woodRough,
      roughness: 1.0,
      metalness: 0.0,
      clearcoat: 0.42,
      clearcoatRoughness: 0.36,
      envMapIntensity: 0.32,
    }),
  );
  injectProceduralGrime(furnitureWoodMat, { mode: 'prop', grimeStrength: 0.22, edgeWearStrength: 0.16 });

  const darkBeamMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x452d1d,
      normalMap: woodNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  // --- 7. Satin-Lacquered Sage Kitchen Cabinetry ---
  const cabinetMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x526154,
      normalMap: woodNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: woodRough,
      roughness: 0.72,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.36,
    }),
  );
  injectProceduralGrime(cabinetMat, { mode: 'prop', grimeStrength: 0.26, edgeWearStrength: 0.14 });

  // --- 8. Alpine Landscape Artwork Atlas (framed wall prints) ---
  const [arCol, arCtx] = makeCanvas(512, 256);
  // Left artwork: sunny Weisshorn peak over turquoise lake
  const g1 = arCtx.createLinearGradient(0, 0, 0, 256);
  g1.addColorStop(0, '#4f86c6');
  g1.addColorStop(0.55, '#c6dff2');
  g1.addColorStop(1, '#266d7e');
  arCtx.fillStyle = g1;
  arCtx.fillRect(0, 0, 256, 256);
  arCtx.fillStyle = '#f2f6fa';
  arCtx.beginPath();
  arCtx.moveTo(0, 175);
  arCtx.lineTo(88, 66);
  arCtx.lineTo(148, 130);
  arCtx.lineTo(205, 84);
  arCtx.lineTo(256, 175);
  arCtx.closePath();
  arCtx.fill();
  arCtx.fillStyle = '#305434';
  arCtx.fillRect(0, 170, 256, 36);
  // Right artwork: golden sunset ridge
  const g2 = arCtx.createLinearGradient(256, 0, 256, 256);
  g2.addColorStop(0, '#3a4b78');
  g2.addColorStop(0.55, '#e8a87c');
  g2.addColorStop(1, '#4c3e3a');
  arCtx.fillStyle = g2;
  arCtx.fillRect(256, 0, 256, 256);
  arCtx.fillStyle = '#6e4e4a';
  arCtx.beginPath();
  arCtx.moveTo(256, 200);
  arCtx.lineTo(350, 95);
  arCtx.lineTo(425, 145);
  arCtx.lineTo(512, 82);
  arCtx.lineTo(512, 256);
  arCtx.lineTo(256, 256);
  arCtx.closePath();
  arCtx.fill();
  const artCanvasMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: track(configCanvasTex(arCol, true, maxAniso, 1, 1)),
      roughness: 0.72,
      metalness: 0.0,
      clearcoat: 0.25,
      clearcoatRoughness: 0.4,
    }),
  );

  // --- 9. Frame Wood, Glazed Ceramic, Books, Brushed Brass/Iron, Lamps, Hearth, Plants ---
  const frameWoodMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b2619,
      roughness: 0.62,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
    }),
  );
  const ceramicMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xebe4d8,
      roughness: 0.24,
      metalness: 0.0,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      envMapIntensity: 0.62,
    }),
  );
  const bookMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.0,
    }),
  );
  const metalMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xc2a162, // warm brushed brass (can be tinted dark iron per instance!)
      roughness: 0.24,
      metalness: 0.92,
      envMapIntensity: 1.25,
    }),
  );
  const lampShadeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf6e6c8,
      emissive: 0xffb35c,
      emissiveIntensity: 0.85,
      roughness: 0.85,
      sheen: 0.5,
      side: THREE.DoubleSide,
    }),
  );
  const hearthStoneMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x52524e,
      normalMap: track(heightCanvasToNormalTexture(ctHgt, 2.8, maxAniso, 1, 2)),
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.16,
    }),
  );
  injectProceduralGrime(hearthStoneMat, { mode: 'prop', grimeStrength: 0.32 });

  const hearthEmberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff7728,
      emissive: 0xff5a18,
      emissiveIntensity: 1.6,
      roughness: 0.9,
    }),
  );
  const plantPotMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xa45d42, // warm matte terracotta clay
      roughness: 0.90,
      metalness: 0.0,
    }),
  );
  const plantLeafMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x356436,
      roughness: 0.62,
      clearcoat: 0.28,
      clearcoatRoughness: 0.42,
      side: THREE.DoubleSide,
    }),
  );

  // Subtle floor-edge & corner dust/grime decal overlay strip (polygonOffset avoids Z-fighting)
  const [grCol, grCtx] = makeCanvas(128, 64);
  const grGrad = grCtx.createLinearGradient(0, 0, 0, 64);
  grGrad.addColorStop(0, 'rgba(22,16,10,0.44)');
  grGrad.addColorStop(0.35, 'rgba(26,20,14,0.20)');
  grGrad.addColorStop(1, 'rgba(26,20,14,0.0)');
  grCtx.fillStyle = grGrad;
  grCtx.fillRect(0, 0, 128, 64);
  const edgeGrimeDecalMat = track(
    new THREE.MeshBasicMaterial({
      map: track(configCanvasTex(grCol, true, maxAniso, 1, 1)),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const windowGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdcebf7,
      roughness: 0.06,
      metalness: 0.10,
      transparent: true,
      opacity: 0.24,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
      envMapIntensity: 1.3,
    }),
  );

  return {
    oakFloorMat,
    plasterWallMat,
    darkBeamMat,
    furnitureWoodMat,
    cabinetMat,
    countertopMat,
    sofaFabricMat,
    curtainMat,
    rugMat,
    frameWoodMat,
    artCanvasMat,
    ceramicMat,
    bookMat,
    metalMat,
    lampShadeMat,
    hearthStoneMat,
    hearthEmberMat,
    plantPotMat,
    plantLeafMat,
    edgeGrimeDecalMat,
    windowGlassMat,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

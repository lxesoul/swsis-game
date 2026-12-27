import * as THREE from 'three';
import { createRng } from './terrainMath';

export interface ProceduralTexturePack {
  terrainDetailColor: THREE.CanvasTexture;
  terrainDetailBump: THREE.CanvasTexture;
  terrainDetailRough: THREE.CanvasTexture;
  splatGrass: THREE.CanvasTexture;
  splatDirt: THREE.CanvasTexture;
  splatRock: THREE.CanvasTexture;
  splatSnow: THREE.CanvasTexture;
  timberColor: THREE.CanvasTexture;
  timberBump: THREE.CanvasTexture;
  shingleColor: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  barkColor: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  spruceNeedleColor: THREE.CanvasTexture;
  spruceNeedleBump: THREE.CanvasTexture;
  larchLeafColor: THREE.CanvasTexture;
  larchLeafBump: THREE.CanvasTexture;
  cowHideSimmentalColor: THREE.CanvasTexture;
  cowHidePiedColor: THREE.CanvasTexture;
  cowHideBump: THREE.CanvasTexture;
  cowHideRoughness: THREE.CanvasTexture;
  swissFlag: THREE.CanvasTexture;
  signTexture: (text: string, arrowRight: boolean) => THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softCloud: THREE.CanvasTexture;
  softPuff: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const disposable: THREE.Texture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    disposable.push(t);
    return t;
  };

  // 1. Rich high-frequency terrain micro-detail albedo (multiplied gently over vertex colors), bump & roughness
  // Kept bright near neutral white-gray so vertex colors (grass, rock, snow, trail) retain exact hue while gaining photographic grain!
  const [tcCanvas, tcCtx] = makeCanvas(512);
  const [tbCanvas, tbCtx] = makeCanvas(512);
  const [trCanvas, trCtx] = makeCanvas(512);

  tcCtx.fillStyle = '#e5e8e2';
  tcCtx.fillRect(0, 0, 512, 512);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 512, 512);
  trCtx.fillStyle = '#d4d4d4';
  trCtx.fillRect(0, 0, 512, 512);

  const rng1 = createRng(1042);
  // Broad organic soil/moss blotches
  for (let i = 0; i < 650; i++) {
    const x = rng1() * 512;
    const y = rng1() * 512;
    const r = 10 + rng1() * 28;
    const dark = rng1() > 0.45;
    tcCtx.fillStyle = dark ? 'rgba(130,140,122,0.14)' : 'rgba(255,255,245,0.14)';
    tcCtx.beginPath();
    tcCtx.arc(x, y, r, 0, Math.PI * 2);
    tcCtx.fill();

    const bv = dark ? 92 : 165;
    tbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.18)`;
    tbCtx.beginPath();
    tbCtx.arc(x, y, r * 0.75, 0, Math.PI * 2);
    tbCtx.fill();
  }
  // Thousands of fine grass/rock micro-flecks & blades for crisp close-up texture
  for (let i = 0; i < 12000; i++) {
    const x = rng1() * 512;
    const y = rng1() * 512;
    const w = 1 + rng1() * 2.2;
    const h = 2 + rng1() * 6.5;
    const v = rng1();
    if (v < 0.48) {
      tcCtx.fillStyle = 'rgba(98,112,88,0.22)';
      tbCtx.fillStyle = 'rgba(55,55,55,0.28)';
      trCtx.fillStyle = 'rgba(242,242,242,0.28)';
    } else if (v < 0.85) {
      tcCtx.fillStyle = 'rgba(242,248,232,0.2)';
      tbCtx.fillStyle = 'rgba(195,195,195,0.26)';
      trCtx.fillStyle = 'rgba(182,182,182,0.22)';
    } else {
      tcCtx.fillStyle = 'rgba(175,168,148,0.2)';
      tbCtx.fillStyle = 'rgba(220,220,220,0.28)';
      trCtx.fillStyle = 'rgba(210,210,210,0.2)';
    }
    tcCtx.fillRect(x, y, w, h);
    tbCtx.fillRect(x, y, w, h);
    trCtx.fillRect(x, y, w * 1.4, h * 0.8);
  }
  // Tiny subtle wildflower/pebble sparkles
  for (let i = 0; i < 1800; i++) {
    const x = rng1() * 512;
    const y = rng1() * 512;
    const r = 0.8 + rng1() * 1.8;
    const lum = Math.floor(195 + rng1() * 55);
    tcCtx.fillStyle = `rgba(${lum},${lum},${lum - 8},0.22)`;
    tcCtx.beginPath();
    tcCtx.arc(x, y, r, 0, Math.PI * 2);
    tcCtx.fill();
  }

  const terrainDetailColor = track(configureTexture(new THREE.CanvasTexture(tcCanvas), true, maxAnisotropy, 64, 64));
  const terrainDetailBump = track(configureTexture(new THREE.CanvasTexture(tbCanvas), false, maxAnisotropy, 64, 64));
  const terrainDetailRough = track(configureTexture(new THREE.CanvasTexture(trCanvas), false, maxAnisotropy, 64, 64));

  // 2. Aged Swiss Chalet Larch Timber planks
  const [wdCanvas, wdCtx] = makeCanvas(256);
  const [wbCanvas, wbCtx] = makeCanvas(256);
  const rng2 = createRng(2025);
  wdCtx.fillStyle = '#634128';
  wdCtx.fillRect(0, 0, 256, 256);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 256, 256);
  const plankCount = 8;
  const plankH = 256 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const shade = (rng2() - 0.5) * 28;
    const r = Math.max(48, Math.min(142, Math.round(104 + shade)));
    const g = Math.max(30, Math.min(106, Math.round(68 + shade * 0.72)));
    const b = Math.max(18, Math.min(72, Math.round(41 + shade * 0.5)));
    wdCtx.fillStyle = `rgb(${r},${g},${b})`;
    wdCtx.fillRect(0, y0, 256, plankH);

    for (let s = 0; s < 36; s++) {
      const sy = y0 + rng2() * plankH;
      const dark = rng2() > 0.45;
      wdCtx.strokeStyle = dark ? 'rgba(34,18,8,0.28)' : 'rgba(165,120,78,0.16)';
      wdCtx.lineWidth = 0.8 + rng2() * 1.4;
      wdCtx.beginPath();
      wdCtx.moveTo(0, sy);
      for (let x = 0; x <= 256; x += 32) {
        wdCtx.lineTo(x, sy + Math.sin(x * 0.04 + s) * 1.6);
      }
      wdCtx.stroke();

      wbCtx.strokeStyle = dark ? 'rgba(42,42,42,0.32)' : 'rgba(188,188,188,0.24)';
      wbCtx.lineWidth = 1;
      wbCtx.beginPath();
      wbCtx.moveTo(0, sy);
      wbCtx.lineTo(256, sy);
      wbCtx.stroke();
    }
    wdCtx.fillStyle = 'rgba(20,10,5,0.72)';
    wdCtx.fillRect(0, y0 + plankH - 2, 256, 2);
    wbCtx.fillStyle = '#141414';
    wbCtx.fillRect(0, y0 + plankH - 2, 256, 2);
  }
  const timberColor = track(configureTexture(new THREE.CanvasTexture(wdCanvas), true, maxAnisotropy, 2, 2));
  const timberBump = track(configureTexture(new THREE.CanvasTexture(wbCanvas), false, maxAnisotropy, 2, 2));

  // 3. Weathered alpine slate/wood roof shingles
  const [shCanvas, shCtx] = makeCanvas(256);
  shCtx.fillStyle = '#312c2a';
  shCtx.fillRect(0, 0, 256, 256);
  const rng3 = createRng(3301);
  const rows = 10;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 14;
    for (let x = -28; x < 280; x += 28) {
      const tone = 44 + Math.floor(rng3() * 34);
      const warm = Math.floor(rng3() * 10);
      shCtx.fillStyle = `rgb(${tone + warm},${tone + 2},${tone})`;
      shCtx.fillRect(x + offset + 1, r * rowH + 1, 26, rowH - 2);
      shCtx.fillStyle = 'rgba(255,255,255,0.06)';
      shCtx.fillRect(x + offset + 1, r * rowH + 1, 26, 2);
      shCtx.fillStyle = 'rgba(0,0,0,0.48)';
      shCtx.fillRect(x + offset + 1, (r + 1) * rowH - 3, 26, 3);
    }
  }
  const shingleColor = track(configureTexture(new THREE.CanvasTexture(shCanvas), true, maxAnisotropy, 3, 2));

  // 4. Dry-stacked Alpine granite stone masonry
  const [stCanvas, stCtx] = makeCanvas(256);
  const [sbCanvas, sbCtx] = makeCanvas(256);
  const rng4 = createRng(4099);
  stCtx.fillStyle = '#474642';
  stCtx.fillRect(0, 0, 256, 256);
  sbCtx.fillStyle = '#242424';
  sbCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const y = r * 32;
    let x = -Math.floor(rng4() * 24);
    while (x < 256) {
      const w = 28 + Math.floor(rng4() * 36);
      const base = 104 + Math.floor(rng4() * 52);
      const warm = Math.floor((rng4() - 0.35) * 14);
      stCtx.fillStyle = `rgb(${base + warm},${base + Math.floor(warm * 0.4)},${base - Math.floor(warm * 0.3)})`;
      stCtx.fillRect(x + 2, y + 2, w - 4, 28);
      sbCtx.fillStyle = `rgb(${155 + Math.floor(rng4() * 70)},${155 + Math.floor(rng4() * 70)},${155 + Math.floor(rng4() * 70)})`;
      sbCtx.fillRect(x + 2, y + 2, w - 4, 28);
      for (let k = 0; k < 24; k++) {
        const sx = x + 3 + rng4() * (w - 6);
        const sy = y + 3 + rng4() * 24;
        const dark = rng4() > 0.5;
        stCtx.fillStyle = dark ? 'rgba(26,24,20,0.25)' : 'rgba(232,228,218,0.18)';
        stCtx.fillRect(sx, sy, 2, 2);
      }
      x += w;
    }
  }
  const stoneColor = track(configureTexture(new THREE.CanvasTexture(stCanvas), true, maxAnisotropy, 3, 2));
  const stoneBump = track(configureTexture(new THREE.CanvasTexture(sbCanvas), false, maxAnisotropy, 3, 2));

  // 5. High-detail fissured alpine spruce bark (256x512 with vertical scaly plates, reddish inner crevices & lichen)
  const bkCanvas = document.createElement('canvas');
  bkCanvas.width = 256;
  bkCanvas.height = 512;
  const bkCtx = bkCanvas.getContext('2d')!;
  const bbCanvas = document.createElement('canvas');
  bbCanvas.width = 256;
  bbCanvas.height = 512;
  const bbCtx = bbCanvas.getContext('2d')!;
  const rng5 = createRng(5501);
  bkCtx.fillStyle = '#382518';
  bkCtx.fillRect(0, 0, 256, 512);
  bbCtx.fillStyle = '#3a3a3a';
  bbCtx.fillRect(0, 0, 256, 512);

  // Vertical bark furrows & layered flaky plates
  for (let i = 0; i < 650; i++) {
    const x = rng5() * 256;
    const y = rng5() * 512;
    const w = 4 + rng5() * 14;
    const h = 24 + rng5() * 68;
    const v = rng5();
    if (v < 0.28) {
      // Deep dark bark fissure
      bkCtx.fillStyle = 'rgba(20,12,7,0.72)';
      bbCtx.fillStyle = 'rgba(18,18,18,0.78)';
    } else if (v < 0.68) {
      // Warm weathered grey-brown plate
      const lum = Math.floor(66 + rng5() * 34);
      bkCtx.fillStyle = `rgba(${lum + 14},${lum},${lum - 14},0.65)`;
      const bv = Math.floor(135 + rng5() * 65);
      bbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.62)`;
    } else {
      // Subtle warm cinnamon-red inner spruce plate
      bkCtx.fillStyle = 'rgba(112,72,46,0.48)';
      bbCtx.fillStyle = 'rgba(208,208,208,0.52)';
    }
    bkCtx.fillRect(x, y, w, h);
    bbCtx.fillRect(x, y, w, h);
    // Crisp dark vertical shadow seam flanking plate
    bkCtx.fillStyle = 'rgba(16,10,6,0.45)';
    bkCtx.fillRect(x - 1, y, 2, h);
  }
  // Fine horizontal bark scale cracks
  for (let i = 0; i < 480; i++) {
    const x = rng5() * 256;
    const y = rng5() * 512;
    const w = 8 + rng5() * 18;
    bkCtx.fillStyle = 'rgba(22,14,8,0.34)';
    bkCtx.fillRect(x, y, w, 1.5);
    bbCtx.fillStyle = 'rgba(30,30,30,0.45)';
    bbCtx.fillRect(x, y, w, 2);
  }
  // Silvery-green alpine mountain lichen specks & moss patches
  for (let i = 0; i < 95; i++) {
    const x = rng5() * 256;
    const y = rng5() * 512;
    const r = 3 + rng5() * 9;
    bkCtx.fillStyle = rng5() > 0.4 ? 'rgba(120,136,102,0.28)' : 'rgba(72,96,52,0.32)';
    bkCtx.beginPath();
    bkCtx.ellipse(x, y, r, r * 0.65, rng5() * Math.PI, 0, Math.PI * 2);
    bkCtx.fill();
  }
  const barkColor = track(configureTexture(new THREE.CanvasTexture(bkCanvas), true, maxAnisotropy, 1, 2));
  const barkBump = track(configureTexture(new THREE.CanvasTexture(bbCanvas), false, maxAnisotropy, 1, 2));

  // 5b. Botanical Alpine Spruce Needle Spray Texture (512x512 color + bump)
  const [spnCanvas, spnCtx] = makeCanvas(512);
  const [spnbCanvas, spnbCtx] = makeCanvas(512);
  const rngSp = createRng(5811);
  spnCtx.fillStyle = '#1b3d24';
  spnCtx.fillRect(0, 0, 512, 512);
  spnbCtx.fillStyle = '#505050';
  spnbCtx.fillRect(0, 0, 512, 512);
  // Dark shadowed interior branch depth
  for (let i = 0; i < 160; i++) {
    const x = rngSp() * 512;
    const y = rngSp() * 512;
    const r = 20 + rngSp() * 44;
    spnCtx.fillStyle = 'rgba(14,34,18,0.42)';
    spnCtx.beginPath();
    spnCtx.arc(x, y, r, 0, Math.PI * 2);
    spnCtx.fill();
  }
  // Thousands of fanned overlapping evergreen needle twigs
  for (let i = 0; i < 2400; i++) {
    const cx = rngSp() * 512;
    const cy = rngSp() * 512;
    const baseA = Math.PI * 0.5 + (rngSp() - 0.5) * 1.4;
    const len = 14 + rngSp() * 20;
    const shade = rngSp();
    spnCtx.strokeStyle =
      shade < 0.25
        ? 'rgba(20,52,30,0.88)'
        : shade < 0.65
          ? 'rgba(42,96,52,0.82)'
          : shade < 0.88
            ? 'rgba(68,128,66,0.78)'
            : 'rgba(102,152,82,0.68)';
    const bv = shade < 0.3 ? 65 : shade < 0.7 ? 155 : 230;
    spnbCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.75)`;
    for (let n = -3; n <= 3; n++) {
      const a = baseA + n * 0.26;
      const ex = cx + Math.cos(a) * len * (1 - Math.abs(n) * 0.1);
      const ey = cy + Math.sin(a) * len * (1 - Math.abs(n) * 0.1);
      spnCtx.lineWidth = 1.6 + rngSp() * 1.4;
      spnCtx.beginPath();
      spnCtx.moveTo(cx, cy);
      spnCtx.lineTo(ex, ey);
      spnCtx.stroke();
      spnbCtx.lineWidth = 2.0;
      spnbCtx.beginPath();
      spnbCtx.moveTo(cx, cy);
      spnbCtx.lineTo(ex, ey);
      spnbCtx.stroke();
    }
  }
  const spruceNeedleColor = track(configureTexture(new THREE.CanvasTexture(spnCanvas), true, maxAnisotropy, 3, 2));
  const spruceNeedleBump = track(configureTexture(new THREE.CanvasTexture(spnbCanvas), false, maxAnisotropy, 3, 2));

  // 5c. Feathery European Larch / Meadow Foliage Texture (512x512 color + bump)
  const [lrnCanvas, lrnCtx] = makeCanvas(512);
  const [lrnbCanvas, lrnbCtx] = makeCanvas(512);
  const rngLr = createRng(5923);
  lrnCtx.fillStyle = '#5c7d2c';
  lrnCtx.fillRect(0, 0, 512, 512);
  lrnbCtx.fillStyle = '#707070';
  lrnbCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const cx = rngLr() * 512;
    const cy = rngLr() * 512;
    const r = 4 + rngLr() * 9;
    const v = rngLr();
    lrnCtx.fillStyle =
      v < 0.28
        ? 'rgba(56,82,26,0.68)'
        : v < 0.65
          ? 'rgba(116,154,50,0.68)'
          : v < 0.88
            ? 'rgba(156,178,64,0.65)'
            : 'rgba(186,184,78,0.58)';
    lrnCtx.beginPath();
    lrnCtx.ellipse(cx, cy, r * 1.4, r * 0.68, rngLr() * Math.PI, 0, Math.PI * 2);
    lrnCtx.fill();
    const bv = v < 0.3 ? 85 : v < 0.7 ? 165 : 228;
    lrnbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.62)`;
    lrnbCtx.beginPath();
    lrnbCtx.ellipse(cx, cy, r * 1.3, r * 0.62, rngLr() * Math.PI, 0, Math.PI * 2);
    lrnbCtx.fill();
  }
  const larchLeafColor = track(configureTexture(new THREE.CanvasTexture(lrnCanvas), true, maxAnisotropy, 2, 2));
  const larchLeafBump = track(configureTexture(new THREE.CanvasTexture(lrnbCanvas), false, maxAnisotropy, 2, 2));

  // 5d. Authentic Swiss Alpine Cow Hide PBR Maps (512x512 Simmental chestnut & Pied coats + directional hair bump & roughness)
  const buildCowHide = (seed: number, patchColorHex: string, secondaryHex: string, creamHex: string) => {
    const [cv, cx] = makeCanvas(512);
    const rngC = createRng(seed);
    // Warm ivory-cream coat base
    cx.fillStyle = creamHex;
    cx.fillRect(0, 0, 512, 512);
    // Subtle natural muscle/flank tonal gradient (warmer darker along dorsal spine, brighter cream belly)
    const flankGrad = cx.createLinearGradient(0, 0, 0, 512);
    flankGrad.addColorStop(0, 'rgba(140,122,102,0.16)');
    flankGrad.addColorStop(0.5, 'rgba(255,250,240,0.06)');
    flankGrad.addColorStop(1, 'rgba(250,242,226,0.22)');
    cx.fillStyle = flankGrad;
    cx.fillRect(0, 0, 512, 512);

    // Organic large irregular Simmental / Pied patches with soft feathered hair borders
    for (let p = 0; p < 16; p++) {
      const px = rngC() * 512;
      const py = rngC() * 440;
      const rx = 58 + rngC() * 88;
      const ry = 42 + rngC() * 72;
      const rot = (rngC() - 0.5) * 1.4;
      const useAlt = rngC() > 0.55;
      cx.save();
      cx.translate(px, py);
      cx.rotate(rot);
      // Outer feathered halo
      cx.fillStyle = useAlt ? secondaryHex : patchColorHex;
      cx.globalAlpha = 0.85;
      cx.beginPath();
      for (let a = 0; a < 20; a++) {
        const ang = (a / 20) * Math.PI * 2;
        const wob = 0.78 + Math.sin(ang * 3 + p * 1.7) * 0.16 + Math.cos(ang * 5 - p) * 0.12;
        const vx = Math.cos(ang) * rx * wob;
        const vy = Math.sin(ang) * ry * wob;
        if (a === 0) cx.moveTo(vx, vy);
        else cx.lineTo(vx, vy);
      }
      cx.closePath();
      cx.fill();
      cx.restore();
    }
    // Fine directional cattle coat hair strokes across entire hide
    cx.globalAlpha = 1.0;
    for (let i = 0; i < 11000; i++) {
      const x = rngC() * 512;
      const y = rngC() * 512;
      const len = 5 + rngC() * 9;
      cx.strokeStyle = rngC() > 0.5 ? 'rgba(255,248,236,0.12)' : 'rgba(32,20,12,0.14)';
      cx.lineWidth = 0.9;
      cx.beginPath();
      cx.moveTo(x, y);
      cx.lineTo(x + len * 0.82, y + len * 0.36 + (rngC() - 0.5) * 2.2);
      cx.stroke();
    }
    return track(configureTexture(new THREE.CanvasTexture(cv), true, maxAnisotropy, 1, 1));
  };

  const cowHideSimmentalColor = buildCowHide(7101, '#8c522a', '#6a391b', '#f2eadd');
  const cowHidePiedColor = buildCowHide(7209, '#322823', '#49392e', '#f3eee5');

  const [cbCanvas, cbCtx] = makeCanvas(256);
  const [crCanvas, crCtx] = makeCanvas(256);
  const rngCH = createRng(7313);
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 256, 256);
  crCtx.fillStyle = '#d8d8d8'; // matte velvety fur base ~0.85 roughness
  crCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const x = rngCH() * 256;
    const y = rngCH() * 256;
    const len = 4 + rngCH() * 7;
    const bv = rngCH() > 0.5 ? 168 : 88;
    cbCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.48)`;
    cbCtx.lineWidth = 1.0;
    cbCtx.beginPath();
    cbCtx.moveTo(x, y);
    cbCtx.lineTo(x + len * 0.85, y + len * 0.35);
    cbCtx.stroke();

    const rv = rngCH() > 0.45 ? 236 : 196;
    crCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.35)`;
    crCtx.beginPath();
    crCtx.moveTo(x, y);
    crCtx.lineTo(x + len * 0.85, y + len * 0.35);
    crCtx.stroke();
  }
  const cowHideBump = track(configureTexture(new THREE.CanvasTexture(cbCanvas), false, maxAnisotropy, 2, 2));
  const cowHideRoughness = track(configureTexture(new THREE.CanvasTexture(crCanvas), false, maxAnisotropy, 2, 2));

  // 6. Authentic Swiss flag texture
  const [flCanvas, flCtx] = makeCanvas(256);
  flCtx.fillStyle = '#cc2229';
  flCtx.fillRect(0, 0, 256, 256);
  flCtx.fillStyle = '#f8f8f5';
  flCtx.fillRect(104, 48, 48, 160);
  flCtx.fillRect(48, 104, 160, 48);
  flCtx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let y = 0; y < 256; y += 6) {
    flCtx.fillRect(0, y, 256, 1);
  }
  const swissFlag = track(configureTexture(new THREE.CanvasTexture(flCanvas), true, maxAnisotropy, 1, 1));
  swissFlag.wrapS = THREE.ClampToEdgeWrapping;
  swissFlag.wrapT = THREE.ClampToEdgeWrapping;

  // 7. Yellow Swiss Wanderweg signpost texture factory
  const signTexture = (text: string, arrowRight: boolean): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f2be1a';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#33280a';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 252, 60);
    const tipX = arrowRight ? 216 : 6;
    ctx.fillStyle = '#cc2229';
    ctx.fillRect(tipX, 14, 34, 36);
    ctx.fillStyle = '#f8f8f5';
    ctx.fillRect(tipX, 26, 34, 12);
    ctx.fillStyle = '#1b1710';
    ctx.font = 'bold 21px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = arrowRight ? 'left' : 'right';
    ctx.fillText(text, arrowRight ? 18 : 238, 33);
    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, maxAnisotropy);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  };

  // 8. Soft radial contact shadow disc
  const [csCanvas, csCtx] = makeCanvas(128);
  const csGrad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(8,14,10,0.58)');
  csGrad.addColorStop(0.55, 'rgba(8,14,10,0.24)');
  csGrad.addColorStop(1, 'rgba(8,14,10,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = track(configureTexture(new THREE.CanvasTexture(csCanvas), true, maxAnisotropy, 1, 1));
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Smooth organic cumulus cloud billboard (feathered multi-lobe puffs, ZERO hard edges!)
  const [clCanvas, clCtx] = makeCanvas(512);
  clCtx.clearRect(0, 0, 512, 512);
  const lobes = [
    { x: 256, y: 270, r: 155, a: 0.55 },
    { x: 165, y: 285, r: 120, a: 0.48 },
    { x: 350, y: 282, r: 125, a: 0.48 },
    { x: 215, y: 225, r: 105, a: 0.52 },
    { x: 300, y: 235, r: 100, a: 0.48 },
    { x: 112, y: 310, r: 80, a: 0.32 },
    { x: 400, y: 308, r: 85, a: 0.32 },
  ];
  for (const l of lobes) {
    const g = clCtx.createRadialGradient(l.x, l.y - 16, l.r * 0.1, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(255,255,255,${l.a})`);
    g.addColorStop(0.55, `rgba(244,248,255,${l.a * 0.42})`);
    g.addColorStop(1, 'rgba(232,242,255,0)');
    clCtx.fillStyle = g;
    clCtx.beginPath();
    clCtx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    clCtx.fill();
  }
  const softCloud = track(configureTexture(new THREE.CanvasTexture(clCanvas), true, maxAnisotropy, 1, 1));
  softCloud.wrapS = THREE.ClampToEdgeWrapping;
  softCloud.wrapT = THREE.ClampToEdgeWrapping;

  // 10. Soft smoke puff texture for chimney wisps
  const [pfCanvas, pfCtx] = makeCanvas(128);
  const pfGrad = pfCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  pfGrad.addColorStop(0, 'rgba(248,248,246,0.72)');
  pfGrad.addColorStop(0.45, 'rgba(238,242,245,0.34)');
  pfGrad.addColorStop(1, 'rgba(235,240,245,0)');
  pfCtx.fillStyle = pfGrad;
  pfCtx.fillRect(0, 0, 128, 128);
  const softPuff = track(configureTexture(new THREE.CanvasTexture(pfCanvas), true, maxAnisotropy, 1, 1));
  softPuff.wrapS = THREE.ClampToEdgeWrapping;
  softPuff.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Four seamless tileable PBR terrain splatting layers (256x256 wrap-around drawing)
  const drawWrappedCircle = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, size: number) => {
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const drawWrappedRect = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
  ) => {
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        if (x + ox + w < 0 || x + ox > size || y + oy + h < 0 || y + oy > size) continue;
        ctx.fillRect(x + ox, y + oy, w, h);
      }
    }
  };

  // Layer A: High-detail Lush Swiss Alpine Grass (512x512 seamless botanical meadow with clover, shadow depth & sunlit blades)
  const [sgCanvas, sgCtx] = makeCanvas(512);
  const sgRng = createRng(6101);
  sgCtx.fillStyle = '#477c2d';
  sgCtx.fillRect(0, 0, 512, 512);
  // Rich organic soil/moss & sunlit pasture mottling
  for (let i = 0; i < 480; i++) {
    const x = sgRng() * 512;
    const y = sgRng() * 512;
    const r = 14 + sgRng() * 34;
    const v = sgRng();
    sgCtx.fillStyle =
      v < 0.28
        ? 'rgba(46,84,26,0.28)'
        : v < 0.65
          ? 'rgba(84,136,44,0.24)'
          : v < 0.88
            ? 'rgba(116,158,56,0.22)'
            : 'rgba(102,94,58,0.16)';
    drawWrappedCircle(sgCtx, x, y, r, 512);
  }
  // Curved botanical grass blade clusters with base-to-tip tonal variation
  for (let i = 0; i < 16500; i++) {
    const x = sgRng() * 512;
    const y = sgRng() * 512;
    const lean = (sgRng() - 0.5) * 5.0;
    const h = 5 + sgRng() * 12;
    const v = sgRng();
    sgCtx.strokeStyle =
      v < 0.28
        ? 'rgba(34,68,20,0.48)'
        : v < 0.62
          ? 'rgba(76,128,38,0.42)'
          : v < 0.88
            ? 'rgba(124,174,60,0.38)'
            : 'rgba(166,192,76,0.34)';
    sgCtx.lineWidth = 0.9 + sgRng() * 1.15;
    for (let ox = -512; ox <= 512; ox += 512) {
      for (let oy = -512; oy <= 512; oy += 512) {
        if (x + ox + 14 < 0 || x + ox - 14 > 512 || y + oy + 14 < 0 || y + oy - 14 > 512) continue;
        sgCtx.beginPath();
        sgCtx.moveTo(x + ox, y + oy);
        sgCtx.quadraticCurveTo(x + ox + lean * 0.45, y + oy - h * 0.55, x + ox + lean, y + oy - h);
        sgCtx.stroke();
      }
    }
  }
  // Tiny sunlit alpine clover tri-leaves & subtle daisy specks
  for (let i = 0; i < 420; i++) {
    const x = sgRng() * 512;
    const y = sgRng() * 512;
    if (i < 260) {
      sgCtx.fillStyle = 'rgba(78,128,44,0.46)';
      drawWrappedCircle(sgCtx, x, y, 2.2, 512);
      drawWrappedCircle(sgCtx, x + 2.8, y + 1.4, 2.0, 512);
      drawWrappedCircle(sgCtx, x - 2.0, y + 2.2, 2.0, 512);
    } else {
      sgCtx.fillStyle = sgRng() > 0.35 ? 'rgba(246,244,226,0.42)' : 'rgba(244,210,88,0.38)';
      drawWrappedCircle(sgCtx, x, y, 1.3 + sgRng() * 1.1, 512);
    }
  }
  const splatGrass = track(configureTexture(new THREE.CanvasTexture(sgCanvas), true, maxAnisotropy, 1, 1));

  // Layer B: Dirt, Gravel Trail & Rounded Riverbed Pebbles
  const [sdCanvas, sdCtx] = makeCanvas(256);
  const sdRng = createRng(6202);
  sdCtx.fillStyle = '#6c5a44';
  sdCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 280; i++) {
    const x = sdRng() * 256;
    const y = sdRng() * 256;
    const r = 6 + sdRng() * 18;
    sdCtx.fillStyle = sdRng() > 0.45 ? 'rgba(84,68,48,0.28)' : 'rgba(134,118,92,0.26)';
    drawWrappedCircle(sdCtx, x, y, r, 256);
  }
  for (let i = 0; i < 2400; i++) {
    const x = sdRng() * 256;
    const y = sdRng() * 256;
    const r = 1.1 + sdRng() * 3.1;
    const lum = Math.floor(82 + sdRng() * 88);
    const warm = Math.floor((sdRng() - 0.3) * 18);
    sdCtx.fillStyle = `rgba(${lum + warm},${lum},${Math.max(40, lum - 14)},0.48)`;
    drawWrappedCircle(sdCtx, x, y, r, 256);
  }
  const splatDirt = track(configureTexture(new THREE.CanvasTexture(sdCanvas), true, maxAnisotropy, 1, 1));

  // Layer C: Stratified Swiss Granite / Slate Cliff Rock (ideal for triplanar projection)
  const [srCanvas, srCtx] = makeCanvas(256);
  const srRng = createRng(6303);
  srCtx.fillStyle = '#4f545a';
  srCtx.fillRect(0, 0, 256, 256);
  // Horizontal sedimentary / gneiss bedding planes
  for (let y = 0; y < 256; y += 4) {
    const band = Math.sin(y * 0.14) * 14 + Math.cos(y * 0.37) * 9 + (srRng() - 0.5) * 18;
    const lum = Math.max(46, Math.min(126, Math.round(80 + band)));
    srCtx.fillStyle = `rgba(${lum + 2},${lum + 4},${lum + 8},0.46)`;
    srCtx.fillRect(0, y, 256, 4 + srRng() * 4);
  }
  // Fractured angular rock blocks & deep crevice cracks
  for (let i = 0; i < 420; i++) {
    const x = srRng() * 256;
    const y = srRng() * 256;
    const w = 10 + srRng() * 30;
    const h = 4 + srRng() * 14;
    const dark = srRng() > 0.48;
    srCtx.fillStyle = dark ? 'rgba(32,36,42,0.34)' : 'rgba(136,138,134,0.28)';
    drawWrappedRect(srCtx, x, y, w, h, 256);
  }
  // Fine mineral grain & mica speckles
  for (let i = 0; i < 4800; i++) {
    const x = srRng() * 256;
    const y = srRng() * 256;
    const lum = Math.floor(42 + srRng() * 145);
    srCtx.fillStyle = `rgba(${lum},${lum + 2},${lum + 5},0.30)`;
    drawWrappedRect(srCtx, x, y, 1.5, 1.5, 256);
  }
  const splatRock = track(configureTexture(new THREE.CanvasTexture(srCanvas), true, maxAnisotropy, 1, 1));

  // Layer D: Crisp Alpine Snow with Subtle Glacial Blue Wind-Sastrugi & Ice Glints
  const [snCanvas, snCtx] = makeCanvas(256);
  const snRng = createRng(6404);
  snCtx.fillStyle = '#eff5fb';
  snCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    const x = snRng() * 256;
    const y = snRng() * 256;
    const w = 22 + snRng() * 58;
    const h = 8 + snRng() * 20;
    snCtx.fillStyle = snRng() > 0.42 ? 'rgba(196,218,240,0.26)' : 'rgba(255,255,255,0.45)';
    drawWrappedRect(snCtx, x, y, w, h, 256);
  }
  for (let i = 0; i < 3200; i++) {
    const x = snRng() * 256;
    const y = snRng() * 256;
    const lum = snRng() > 0.25 ? 255 : 210;
    snCtx.fillStyle = `rgba(${lum},${Math.min(255, lum + 3)},255,0.48)`;
    drawWrappedRect(snCtx, x, y, 1.4, 1.4, 256);
  }
  const splatSnow = track(configureTexture(new THREE.CanvasTexture(snCanvas), true, maxAnisotropy, 1, 1));

  return {
    terrainDetailColor,
    terrainDetailBump,
    terrainDetailRough,
    splatGrass,
    splatDirt,
    splatRock,
    splatSnow,
    timberColor,
    timberBump,
    shingleColor,
    stoneColor,
    stoneBump,
    barkColor,
    barkBump,
    spruceNeedleColor,
    spruceNeedleBump,
    larchLeafColor,
    larchLeafBump,
    cowHideSimmentalColor,
    cowHidePiedColor,
    cowHideBump,
    cowHideRoughness,
    swissFlag,
    signTexture,
    contactShadow,
    softCloud,
    softPuff,
    dispose: () => {
      for (const t of disposable) t.dispose();
    },
  };
}

import { useEffect, useRef, useState } from 'react';
import { RefreshCw, RotateCcw, X } from 'lucide-react';
import type { HudSnapshot } from '../game/engine';
import type { ErodedTerrainTextures } from '../world/erosion/erosionClient';
import {
  DEFAULT_EROSION_PARAMS,
  type ErosionParams,
} from '../world/erosion/hydraulicErosion';
import {
  DEFAULT_TERRAIN_SHADER_PARAMS,
  type TerrainShaderParams,
  type TerrainViewMode,
} from '../world/terrainMesh';

interface ErosionPanelProps {
  hud: HudSnapshot;
  erodedTextures: ErodedTerrainTextures | null;
  onClose: () => void;
  onViewModeChange: (mode: TerrainViewMode) => void;
  onTerrainShaderChange: (params: Partial<TerrainShaderParams>) => void;
  onRegenerate: (params: ErosionParams) => void;
}

const VIEW_MODES: { id: TerrainViewMode; label: string }[] = [
  { id: 'natural', label: 'Natural' },
  { id: 'flow', label: 'Flow' },
  { id: 'sediment', label: 'Sediment' },
  { id: 'height', label: 'Height' },
];

const PREVIEW_SIZE = 128;

export function ErosionPanel({
  hud,
  erodedTextures,
  onClose,
  onViewModeChange,
  onTerrainShaderChange,
  onRegenerate,
}: ErosionPanelProps) {
  const [params, setParams] = useState<ErosionParams>(DEFAULT_EROSION_PARAMS);
  const heightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const flowCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!erodedTextures) return;
    const { size, heightmap16, flowDataRgba } = erodedTextures;
    const step = size / PREVIEW_SIZE;

    // Preview 1: 16-bit/float heightmap
    const hCanvas = heightCanvasRef.current;
    if (hCanvas) {
      const ctx = hCanvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(PREVIEW_SIZE, PREVIEW_SIZE);
        for (let py = 0; py < PREVIEW_SIZE; py++) {
          const sy = Math.min(size - 1, Math.floor(py * step));
          for (let px = 0; px < PREVIEW_SIZE; px++) {
            const sx = Math.min(size - 1, Math.floor(px * step));
            const hNorm = heightmap16[sy * size + sx] / 65535;
            const idx = (py * PREVIEW_SIZE + px) * 4;
            // Subtle alpine hypsometric grayscale-blue tint
            img.data[idx] = Math.round(24 + hNorm * 224);
            img.data[idx + 1] = Math.round(36 + hNorm * 212);
            img.data[idx + 2] = Math.round(52 + hNorm * 198);
            img.data[idx + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      }
    }

    // Preview 2: Sediment / water-flow data map (R=cyan flow, G=emerald sediment, B=coral erosion)
    const fCanvas = flowCanvasRef.current;
    if (fCanvas) {
      const ctx = fCanvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(PREVIEW_SIZE, PREVIEW_SIZE);
        for (let py = 0; py < PREVIEW_SIZE; py++) {
          const sy = Math.min(size - 1, Math.floor(py * step));
          for (let px = 0; px < PREVIEW_SIZE; px++) {
            const sx = Math.min(size - 1, Math.floor(px * step));
            const srcIdx = (sy * size + sx) * 4;
            const flow = flowDataRgba[srcIdx] / 255;
            const sed = flowDataRgba[srcIdx + 1] / 255;
            const erode = flowDataRgba[srcIdx + 2] / 255;
            const dstIdx = (py * PREVIEW_SIZE + px) * 4;
            img.data[dstIdx] = Math.min(255, Math.round(18 + erode * 210 + sed * 40));
            img.data[dstIdx + 1] = Math.min(255, Math.round(26 + sed * 190 + flow * 185));
            img.data[dstIdx + 2] = Math.min(255, Math.round(34 + flow * 220 + erode * 35));
            img.data[dstIdx + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      }
    }
  }, [erodedTextures]);

  const updateParam = <K extends keyof ErosionParams>(key: K, value: ErosionParams[K]) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  const isRunning = hud.erosionStatus === 'running';
  const pct = Math.round(hud.erosionProgress * 100);

  return (
    <div
      className="pointer-events-auto w-[min(92vw,540px)] max-h-[68vh] sm:max-h-[72vh] overflow-y-auto text-white p-3.5"
      style={{
        backgroundColor: 'rgba(14, 24, 32, 0.90)',
        border: '1px solid rgba(255,255,255,0.18)',
        borderRadius: '2px',
      }}
      data-testid="erosion-panel"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/12">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e5b869]">
            Hydraulic Erosion
          </h2>
          <p className="text-[11px] text-white/65 tabular-nums mt-0.5">
            {isRunning
              ? `${hud.erosionStage === 'base' ? 'Building Simplex fBm' : 'Simulating droplets'} · ${pct}%`
              : hud.erosionStats
                ? `${hud.erosionStats.size}×${hud.erosionStats.size} · ${hud.erosionStats.droplets.toLocaleString()} drops · ${hud.erosionStats.durationMs} ms`
                : '512×512 Web Worker'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close erosion panel"
          className="w-7 h-7 flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
          style={{ borderRadius: '2px' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Shader Overlay Mode */}
      <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] text-white/70">Shader view</span>
        <div className="flex items-center gap-1">
          {VIEW_MODES.map((m) => {
            const active = hud.terrainViewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onViewModeChange(m.id)}
                className={`px-2.5 py-1 text-[11px] cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#f4efe4] text-[#142028] font-medium'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
                style={{ borderRadius: '2px' }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main grid: Miniature Texture Outputs + Parameter Sliders */}
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-3">
        {/* Dual Output Texture Previews */}
        <div className="flex sm:flex-col gap-2">
          <div className="flex-1">
            <canvas
              ref={heightCanvasRef}
              width={PREVIEW_SIZE}
              height={PREVIEW_SIZE}
              className="w-full aspect-square block border border-white/15 bg-[#101c26]"
              style={{ borderRadius: '2px' }}
            />
            <div className="text-[10px] text-white/65 mt-1">Heightmap (16-bit/float)</div>
          </div>
          <div className="flex-1">
            <canvas
              ref={flowCanvasRef}
              width={PREVIEW_SIZE}
              height={PREVIEW_SIZE}
              className="w-full aspect-square block border border-white/15 bg-[#101c26]"
              style={{ borderRadius: '2px' }}
            />
            <div className="text-[10px] text-white/65 mt-1">Flow / Sediment / Carve</div>
          </div>
        </div>

        {/* Configurable Hydraulic Erosion Parameters */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
          <SliderField
            label="Droplets"
            value={params.droplets}
            min={20000}
            max={120000}
            step={5000}
            display={params.droplets.toLocaleString()}
            onChange={(v) => updateParam('droplets', v)}
          />
          <SliderField
            label="Brush Radius"
            value={params.brushRadius}
            min={1}
            max={6}
            step={1}
            display={`${params.brushRadius} px`}
            onChange={(v) => updateParam('brushRadius', v)}
          />
          <SliderField
            label="Inertia"
            value={params.inertia}
            min={0}
            max={0.4}
            step={0.01}
            display={params.inertia.toFixed(2)}
            onChange={(v) => updateParam('inertia', v)}
          />
          <SliderField
            label="Capacity"
            value={params.sedimentCapacityFactor}
            min={1}
            max={10}
            step={0.2}
            display={params.sedimentCapacityFactor.toFixed(1)}
            onChange={(v) => updateParam('sedimentCapacityFactor', v)}
          />
          <SliderField
            label="Erode Speed"
            value={params.erodeSpeed}
            min={0.05}
            max={0.8}
            step={0.05}
            display={params.erodeSpeed.toFixed(2)}
            onChange={(v) => updateParam('erodeSpeed', v)}
          />
          <SliderField
            label="Deposit Speed"
            value={params.depositSpeed}
            min={0.05}
            max={0.8}
            step={0.05}
            display={params.depositSpeed.toFixed(2)}
            onChange={(v) => updateParam('depositSpeed', v)}
          />
          <SliderField
            label="Evaporate"
            value={params.evaporateSpeed}
            min={0.005}
            max={0.1}
            step={0.005}
            display={params.evaporateSpeed.toFixed(3)}
            onChange={(v) => updateParam('evaporateSpeed', v)}
          />
          <SliderField
            label="Gravity"
            value={params.gravity}
            min={1}
            max={10}
            step={0.2}
            display={params.gravity.toFixed(1)}
            onChange={(v) => updateParam('gravity', v)}
          />
        </div>
      </div>

      {/* Live Triplanar PBR Splatting Shader Uniforms */}
      <div className="mt-3 pt-2.5 border-t border-white/12">
        <div className="text-[10px] uppercase tracking-[0.14em] text-[#e5b869]/90 mb-2">
          Terrain Splat Shader (Live)
        </div>
        <div className="grid grid-cols-3 gap-x-3 text-[11px]">
          <SliderField
            label="Snowline"
            value={hud.terrainShader.snowlineAltitude}
            min={14}
            max={60}
            step={1}
            display={`${Math.round(hud.terrainShader.snowlineAltitude)} m`}
            onChange={(v) => onTerrainShaderChange({ snowlineAltitude: v })}
          />
          <SliderField
            label="Cliff Angle"
            value={hud.terrainShader.cliffAngleThreshold}
            min={0.55}
            max={0.95}
            step={0.01}
            display={hud.terrainShader.cliffAngleThreshold.toFixed(2)}
            onChange={(v) => onTerrainShaderChange({ cliffAngleThreshold: v })}
          />
          <SliderField
            label="Tiling"
            value={hud.terrainShader.tilingScale}
            min={0.03}
            max={0.2}
            step={0.005}
            display={hud.terrainShader.tilingScale.toFixed(3)}
            onChange={(v) => onTerrainShaderChange({ tilingScale: v })}
          />
        </div>
      </div>

      {/* Progress Bar + Action Buttons */}
      <div className="mt-3 pt-2.5 border-t border-white/12 flex items-center justify-between gap-2">
        <div className="flex-1 h-1.5 bg-white/10 overflow-hidden" style={{ borderRadius: '1px' }}>
          <div
            className="h-full bg-[#e5b869] transition-[width] duration-150"
            style={{ width: `${isRunning ? Math.max(4, pct) : hud.erosionStatus === 'ready' ? 100 : 0}%` }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setParams(DEFAULT_EROSION_PARAMS);
            onTerrainShaderChange(DEFAULT_TERRAIN_SHADER_PARAMS);
          }}
          aria-label="Reset erosion defaults"
          className="h-7 px-2 flex items-center gap-1 text-[11px] text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
          style={{ borderRadius: '2px' }}
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
        <button
          type="button"
          onClick={() => onRegenerate({ ...params, seed: params.seed })}
          className="h-7 px-3 flex items-center gap-1.5 text-[11px] font-medium bg-[#f4efe4] text-[#142028] hover:bg-white cursor-pointer whitespace-nowrap"
          style={{ borderRadius: '2px' }}
        >
          <RefreshCw className={`w-3 h-3 ${isRunning ? 'animate-spin' : ''}`} />
          <span>{isRunning ? 'Re-run' : 'Regenerate'}</span>
        </button>
      </div>
    </div>
  );
}

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}

function SliderField({ label, value, min, max, step, display, onChange }: SliderFieldProps) {
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-white/75">
        <span>{label}</span>
        <span className="tabular-nums text-white/95">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="alpine-slider w-full"
        aria-label={label}
      />
    </label>
  );
}

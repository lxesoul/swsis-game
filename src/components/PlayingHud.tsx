import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  MapPin,
  Pause,
  RotateCcw,
  RotateCw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { HudSnapshot } from '../game/engine';
import { TIME_PRESETS, type TimeOfDayPreset } from '../world/terrainMesh';

interface PlayingHudProps {
  hud: HudSnapshot;
  hudHidden: boolean;
  onToggleHudHidden: () => void;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onTimeChange: (preset: TimeOfDayPreset) => void;
  onCameraDistanceChange: (dist: number) => void;
  onOpenMap: () => void;
  onVirtualMove: (x: number, y: number) => void;
  onVirtualJump: () => void;
  onVirtualSprint: (active: boolean) => void;
}

const TIME_ORDER: TimeOfDayPreset[] = ['morning', 'noon', 'golden', 'dusk'];

export function PlayingHud({
  hud,
  hudHidden,
  onToggleHudHidden,
  onPause,
  onRestart,
  onToggleMute,
  onTimeChange,
  onCameraDistanceChange,
  onOpenMap,
  onVirtualMove,
  onVirtualJump,
  onVirtualSprint,
}: PlayingHudProps) {
  const [dockOpen, setDockOpen] = useState(true);
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [isNarrowPortrait, setIsNarrowPortrait] = useState(false);
  const padOrigin = useRef<{ x: number; y: number } | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const checkOrientation = () => {
      setIsNarrowPortrait(window.innerWidth < window.innerHeight && window.innerWidth < 600);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  const handlePadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    padOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updatePad(e.clientX, e.clientY);
  };

  const updatePad = (cx: number, cy: number) => {
    if (!padOrigin.current) return;
    const maxR = 32;
    let dx = cx - padOrigin.current.x;
    let dy = cy - padOrigin.current.y;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    onVirtualMove(dx / maxR, -dy / maxR);
  };

  const handlePadUp = () => {
    padOrigin.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onVirtualMove(0, 0);
  };

  if (hudHidden) {
    return (
      <div className="fixed bottom-5 right-5 z-20 pointer-events-auto">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleHudHidden();
          }}
          aria-label="Show HUD"
          className="flex items-center gap-2 px-3.5 py-2 text-xs text-white/90 hover:text-white cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[#e5b869]"
          style={{
            backgroundColor: 'rgba(18, 28, 36, 0.72)',
            border: '1px solid rgba(255,255,255,0.18)',
            borderRadius: '2px',
          }}
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">Show HUD [H]</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4 [@media(max-height:500px)]:p-2.5">
      {/* Gentle dismissible horizontal/landscape hint only on narrow portrait phones */}
      {isNarrowPortrait && !portraitDismissed && (
        <div
          className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-3 px-3.5 py-2 text-xs text-white max-w-[92vw]"
          style={{
            backgroundColor: 'rgba(16, 26, 34, 0.90)',
            border: '1px solid rgba(229, 184, 105, 0.45)',
            borderRadius: '2px',
          }}
        >
          <RotateCw className="w-4 h-4 text-[#e5b869] shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">Rotate horizontally for best view</span>
          <button
            type="button"
            onClick={() => setPortraitDismissed(true)}
            className="px-2 py-0.5 text-[11px] bg-[#f4efe4] text-[#142028] font-medium cursor-pointer"
            style={{ borderRadius: '2px' }}
          >
            Continue
          </button>
        </div>
      )}

      {/* Top Row: Compact Compass/Region (Left) + Utility Icons (Right) */}
      <div className="flex items-start justify-between gap-3">
        {/* Region & Altitude readout */}
        <div
          className="px-3 py-2 [@media(max-height:500px)]:py-1.5 text-white"
          style={{
            backgroundColor: 'rgba(16, 26, 34, 0.62)',
            border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: '2px',
          }}
        >
          <div className="text-sm [@media(max-height:500px)]:text-xs font-medium tracking-wide whitespace-nowrap">
            {hud.regionName}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] sm:text-xs text-white/80 tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Compass className="w-3 h-3 text-[#e5b869]" aria-hidden="true" />
              {hud.cardinal} {hud.headingDeg}°
            </span>
            <span aria-hidden="true">·</span>
            <span>{hud.altitudeM.toLocaleString()} m</span>
            {hud.speedKmh > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{hud.speedKmh} km/h</span>
              </>
            )}
            {hud.erosionStatus === 'running' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#e5b869]">
                  Eroding {Math.round(hud.erosionProgress * 100)}%
                </span>
              </>
            )}
          </div>
        </div>

        {/* Compact Utility Controls */}
        <div className="flex items-center gap-1.5 pointer-events-auto">

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenMap();
            }}
            aria-label="Open landmarks menu"
            className="h-9 [@media(max-height:500px)]:h-8 px-2.5 sm:px-3 flex items-center gap-1.5 text-xs text-white/95 hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'rgba(16, 26, 34, 0.62)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '2px',
            }}
          >
            <MapPin className="w-3.5 h-3.5 text-[#e5b869]" aria-hidden="true" />
            <span className="tabular-nums">
              {hud.discoveredIds.length}/{hud.totalLandmarks}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className="w-9 h-9 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 flex items-center justify-center text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            style={{
              backgroundColor: 'rgba(16, 26, 34, 0.62)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '2px',
            }}
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHudHidden();
            }}
            aria-label="Hide HUD"
            className="hidden sm:flex [@media(max-height:500px)]:hidden w-9 h-9 items-center justify-center text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            style={{
              backgroundColor: 'rgba(16, 26, 34, 0.62)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '2px',
            }}
          >
            <EyeOff className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Return to trailhead"
            className="hidden sm:flex [@media(max-height:500px)]:hidden w-9 h-9 items-center justify-center text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            style={{
              backgroundColor: 'rgba(16, 26, 34, 0.62)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '2px',
            }}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            className="w-9 h-9 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 flex items-center justify-center text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            style={{
              backgroundColor: 'rgba(16, 26, 34, 0.62)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '2px',
            }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Serene Landmark Discovery Banner (top-center, auto-dismisses) */}
      {hud.latestDiscovery && (
        <div
          className="fixed top-20 [@media(max-height:500px)]:top-12 left-1/2 -translate-x-1/2 text-center px-6 py-3 [@media(max-height:500px)]:py-1.5 pointer-events-none"
          style={{
            backgroundColor: 'rgba(16, 26, 34, 0.78)',
            border: '1px solid rgba(229, 184, 105, 0.45)',
            borderRadius: '2px',
          }}
        >
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#e5b869]">
            Landmark Discovered
          </div>
          <div className="font-display text-2xl [@media(max-height:500px)]:text-lg font-semibold text-white leading-tight mt-0.5">
            {hud.latestDiscovery.name}
          </div>
          <div className="text-xs text-white/75 mt-0.5">
            {hud.latestDiscovery.subtitle} · {hud.latestDiscovery.elevationM.toLocaleString()} m
          </div>
        </div>
      )}

      {/* Bottom Area: Touch Controls (mobile portrait & horizontal phone) + Collapsible World Controls Dock (desktop) */}
      <div className="flex flex-col items-center gap-2">
        {/* Touch controls shown on narrow screens OR short horizontal phone screens */}
        <div className="w-full flex items-end justify-between sm:hidden [@media(max-height:500px)]:flex pb-1 pointer-events-auto">
          <div
            onPointerDown={handlePadDown}
            onPointerMove={(e) => updatePad(e.clientX, e.clientY)}
            onPointerUp={handlePadUp}
            onPointerCancel={handlePadUp}
            className="w-22 h-22 [@media(max-height:500px)]:w-20 [@media(max-height:500px)]:h-20 rounded-full relative flex items-center justify-center touch-none"
            style={{
              backgroundColor: 'rgba(16, 26, 34, 0.48)',
              border: '1px solid rgba(255,255,255,0.22)',
            }}
            aria-label="Movement joystick"
          >
            <div
              className="w-8 h-8 rounded-full"
              style={{
                backgroundColor: 'rgba(244, 239, 228, 0.78)',
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={() => onVirtualSprint(true)}
              onPointerUp={() => onVirtualSprint(false)}
              onPointerCancel={() => onVirtualSprint(false)}
              className="w-12 h-12 rounded-full text-[11px] font-medium text-white touch-none"
              style={{
                backgroundColor: 'rgba(16, 26, 34, 0.58)',
                border: '1px solid rgba(255,255,255,0.24)',
              }}
            >
              Run
            </button>
            <button
              type="button"
              onPointerDown={onVirtualJump}
              className="w-14 h-14 [@media(max-height:500px)]:w-13 [@media(max-height:500px)]:h-13 rounded-full text-xs font-medium text-[#142028] touch-none"
              style={{
                backgroundColor: 'rgba(244, 239, 228, 0.88)',
                border: '1px solid rgba(255,255,255,0.35)',
              }}
            >
              Jump
            </button>
          </div>
        </div>

        {/* Desktop Collapsible Bottom Dock (hidden on short horizontal mobile viewports) */}
        <div className="hidden sm:flex [@media(max-height:500px)]:hidden flex-col items-center pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setDockOpen((v) => !v);
            }}
            className="flex items-center gap-1.5 px-3 py-1 text-[11px] text-white/80 hover:text-white cursor-pointer transition-colors"
            style={{
              backgroundColor: 'rgba(16, 26, 34, 0.58)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderBottom: dockOpen ? 'none' : '1px solid rgba(255,255,255,0.12)',
              borderRadius: '2px 2px 0 0',
            }}
          >
            {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            <span>{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
          </button>

          {dockOpen && (
            <div
              className="flex items-center gap-4 px-4 py-2 text-xs text-white/90"
              style={{
                backgroundColor: 'rgba(16, 26, 34, 0.7)',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: '2px',
              }}
            >
              {/* Time of Day switcher */}
              <div className="flex items-center gap-2">
                <Sun className="w-3.5 h-3.5 text-[#e5b869]" aria-hidden="true" />
                <div className="flex items-center gap-1">
                  {TIME_ORDER.map((preset) => {
                    const active = hud.timeOfDay === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onTimeChange(preset);
                        }}
                        className={`px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#f4efe4] text-[#142028] font-medium'
                            : 'text-white/80 hover:text-white hover:bg-white/10'
                        }`}
                        style={{ borderRadius: '2px' }}
                      >
                        {TIME_PRESETS[preset].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="h-4 w-px bg-white/15" aria-hidden="true" />

              {/* Camera distance slider */}
              <label className="flex items-center gap-2 whitespace-nowrap text-[11px] text-white/80">
                <span>Camera</span>
                <input
                  type="range"
                  min={3.2}
                  max={16.5}
                  step={0.2}
                  value={hud.cameraDistance}
                  onChange={(e) => onCameraDistanceChange(parseFloat(e.target.value))}
                  className="alpine-slider w-20"
                  aria-label="Camera distance"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { MapPin, Check } from 'lucide-react';
import { LANDMARKS } from '../game/landmarks';
import type { HudSnapshot } from '../game/engine';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onTravel: (landmarkId: string) => void;
}

export function PauseModal({ hud, onResume, onRestart, onTitle, onTravel }: PauseModalProps) {
  const discoveredSet = new Set(hud.discoveredIds);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(10, 18, 26, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div
        className="w-full max-w-xl text-white p-6 sm:p-7"
        style={{
          backgroundColor: 'rgba(20, 31, 40, 0.96)',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          borderRadius: '2px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.55)',
        }}
      >
        <div className="flex items-baseline justify-between gap-4 border-b border-white/12 pb-4">
          <div>
            <h2 id="pause-title" className="font-display text-3xl font-semibold tracking-wide">
              Paused
            </h2>
            <p className="text-xs text-white/70 mt-1 tabular-nums">
              {hud.regionName} · {hud.altitudeM.toLocaleString()} m · {hud.discoveredIds.length}/{hud.totalLandmarks} landmarks discovered
            </p>
          </div>

          <button
            type="button"
            onClick={onResume}
            className="px-5 py-2 text-xs font-medium tracking-[0.12em] uppercase text-[#142028] bg-[#f4efe4] hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
            style={{ borderRadius: '2px' }}
          >
            Resume
          </button>
        </div>

        {/* Landmarks & Scenic Fast Travel */}
        <div className="mt-5">
          <div className="text-xs uppercase tracking-[0.18em] text-[#e5b869] mb-3">
            Alpine Landmarks
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {LANDMARKS.map((lm) => {
              const found = discoveredSet.has(lm.id);
              return (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => onTravel(lm.id)}
                  className="text-left p-3 transition-colors cursor-pointer hover:bg-white/10"
                  style={{
                    backgroundColor: found ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.025)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '2px',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-white truncate">{lm.name}</span>
                    {found ? (
                      <Check className="w-3.5 h-3.5 text-[#88c88a] shrink-0" aria-label="Discovered" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-white/40 shrink-0" aria-label="Travel" />
                    )}
                  </div>
                  <div className="text-[11px] text-white/65 mt-0.5 tabular-nums">
                    {lm.elevationM.toLocaleString()} m
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Secondary actions */}
        <div className="mt-6 pt-4 border-t border-white/12 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onRestart}
            className="px-4 py-2 text-xs text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            style={{
              border: '1px solid rgba(255,255,255,0.18)',
              borderRadius: '2px',
            }}
          >
            Return to Trailhead
          </button>

          <button
            type="button"
            onClick={onTitle}
            className="px-4 py-2 text-xs text-white/75 hover:text-white transition-colors cursor-pointer"
          >
            Back to Title
          </button>
        </div>
      </div>
    </div>
  );
}

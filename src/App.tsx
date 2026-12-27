import { useEffect, useRef, useState } from 'react';
import {
  createAlpineGameEngine,
  type EngineController,
  type GameMode,
  type HudSnapshot,
} from './game/engine';
import { LANDMARKS } from './game/landmarks';
import { DEFAULT_TERRAIN_SHADER_PARAMS } from './world/terrainMesh';
import { TitleOverlay } from './components/TitleOverlay';
import { PlayingHud } from './components/PlayingHud';
import { PauseModal } from './components/PauseModal';

const INITIAL_HUD: HudSnapshot = {
  mode: 'title',
  regionName: 'Lauterbrunnen Meadow',
  altitudeM: 1375,
  headingDeg: 340,
  cardinal: 'NW',
  speedKmh: 0,
  discoveredIds: ['meadow_trail'],
  totalLandmarks: LANDMARKS.length,
  latestDiscovery: null,
  timeOfDay: 'noon',
  godRaysEnabled: true,
  terrainViewMode: 'natural',
  terrainShader: { ...DEFAULT_TERRAIN_SHADER_PARAMS },
  erosionStatus: 'idle',
  erosionProgress: 0,
  erosionStage: 'base',
  erosionStats: null,
  muted: false,
  cameraDistance: 6.2,
  playerX: 16,
  playerZ: 56,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EngineController | null>(null);

  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [mode, setMode] = useState<GameMode>(autostart ? 'playing' : 'title');
  const [hud, setHud] = useState<HudSnapshot>({
    ...INITIAL_HUD,
    mode: autostart ? 'playing' : 'title',
  });
  const [hudHidden, setHudHidden] = useState(false);

  // Mount Three.js WebGL scene strictly once; callbacks update React state at <= 8 Hz
  useEffect(() => {
    if (!mountRef.current) return;
    const engine = createAlpineGameEngine(mountRef.current, autostart ? 'playing' : 'title', {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onModeChange: (nextMode) => setMode(nextMode),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [autostart]);

  // Keyboard shortcut for photo/minimal HUD mode (`H`)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && !e.repeat && mode === 'playing') {
        setHudHidden((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#16222c]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {mode === 'title' && (
        <TitleOverlay onStart={() => engineRef.current?.start()} />
      )}

      {mode === 'playing' && (
        <PlayingHud
          hud={hud}
          hudHidden={hudHidden}
          onToggleHudHidden={() => setHudHidden((v) => !v)}
          onPause={() => engineRef.current?.pause()}
          onRestart={() => engineRef.current?.restartAtSpawn()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTimeChange={(preset) => engineRef.current?.setTimeOfDay(preset)}
          onCameraDistanceChange={(dist) => engineRef.current?.setCameraDistance(dist)}
          onOpenMap={() => engineRef.current?.pause()}
          onVirtualMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
          onVirtualJump={() => engineRef.current?.triggerJump()}
          onVirtualSprint={(active) => engineRef.current?.setVirtualSprint(active)}
        />
      )}

      {mode === 'paused' && (
        <PauseModal
          hud={hud}
          onResume={() => engineRef.current?.resume()}
          onRestart={() => engineRef.current?.restartAtSpawn()}
          onTitle={() => engineRef.current?.returnToTitle()}
          onTravel={(id) => engineRef.current?.teleportToLandmark(id)}
        />
      )}
    </main>
  );
}

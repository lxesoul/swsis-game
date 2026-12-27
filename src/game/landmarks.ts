import {
  CHALET_SITES,
  chaletLocalToWorld,
  getTerrainHeight,
  worldYToAltitudeMeters,
} from '../world/terrainMath';

export interface LandmarkDef {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  spawnYaw: number;
  elevationM: number;
}

export const LANDMARKS: LandmarkDef[] = [
  {
    id: 'meadow_trail',
    name: 'Lauterbrunnen Meadow',
    subtitle: 'Sunlit wildflower trail overlooking the glacial basin',
    x: 16,
    z: 56,
    radius: 14,
    spawnYaw: Math.PI + 0.34,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(16, 56)),
  },
  {
    id: 'lake_pier',
    name: 'Brienzersee Pier',
    subtitle: 'Crystal turquoise waters and cedar boathouse jetty',
    x: -16,
    z: 20,
    radius: 12,
    spawnYaw: Math.PI + 0.78,
    elevationM: worldYToAltitudeMeters(0.88),
  },
  {
    id: 'chalet_village',
    name: 'Grindel Timber Chalets',
    subtitle: 'Traditional alpine timber homes beside the grazing pasture',
    x: 46,
    z: 6,
    radius: 16,
    spawnYaw: 2.3,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(46, 6)),
  },
  {
    id: 'stone_bridge',
    name: 'Aare Stone Bridge',
    subtitle: 'Arched granite crossing over the snowmelt stream',
    x: 25,
    z: -42,
    radius: 13,
    spawnYaw: Math.PI + 0.25,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(25, -42)),
  },
  {
    id: 'west_shore',
    name: 'Edelweiss Cove',
    subtitle: 'Quiet western lakeshore framed by towering spruces',
    x: -74,
    z: -24,
    radius: 16,
    spawnYaw: 1.55,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(-74, -24)),
  },
  {
    id: 'overlook_ridge',
    name: 'Weisshorn Overlook',
    subtitle: 'High alpine ridge terrace with panoramic valley views',
    x: 98,
    z: -20,
    radius: 16,
    spawnYaw: Math.PI + 1.05,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(98, -20)),
  },
  {
    id: 'waterfall_falls',
    name: 'Staubbach Falls',
    subtitle: 'Glacial cascade plunging into the misty high tarn',
    x: 42,
    z: -48,
    radius: 24,
    spawnYaw: 3.12,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(42, -48)),
  },
  {
    id: 'oeschinensee',
    name: 'Oeschinensee',
    subtitle: 'Emerald hanging glacial lake with a pine-crowned islet',
    x: -108,
    z: 76,
    radius: 22,
    spawnYaw: -1.16,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(-108, 76)),
  },
  {
    id: 'high_pass',
    name: 'Furka Alpine Pass',
    subtitle: 'Wind-swept eastern saddle overlooking the twin glacial valleys',
    x: 185,
    z: -65,
    radius: 18,
    spawnYaw: Math.PI + 1.28,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(185, -65)),
  },
  {
    id: 'south_chapel',
    name: 'Alpenkapelle Ridge',
    subtitle: 'Whitewashed mountain chapel perched above the sunlit pastures',
    x: 92,
    z: 108,
    radius: 18,
    spawnYaw: 0.85,
    elevationM: worldYToAltitudeMeters(getTerrainHeight(92, 108)),
  },
  (() => {
    const site = CHALET_SITES[0];
    const p = chaletLocalToWorld(-0.1, 0.55, site);
    return {
      id: 'chalet_interior',
      name: 'Grindel Chalet Interior',
      subtitle: 'Smoked oak floors, linen sofa, slate kitchen & warm stone hearth',
      x: Number(p.x.toFixed(2)),
      z: Number(p.z.toFixed(2)),
      radius: 4.5,
      spawnYaw: site.yaw + Math.PI - 0.16,
      elevationM: worldYToAltitudeMeters(getTerrainHeight(site.x, site.z) + 0.13),
    };
  })(),
];

const STORAGE_KEY = 'helvetia_discovered_landmarks_v1';

export function checkLandmarkDiscovery(
  x: number,
  z: number,
  discovered: Set<string>,
): LandmarkDef | null {
  for (const lm of LANDMARKS) {
    if (discovered.has(lm.id)) continue;
    const dist = Math.hypot(x - lm.x, z - lm.z);
    if (dist <= lm.radius) {
      return lm;
    }
  }
  return null;
}

export function getNearestRegionName(x: number, z: number): string {
  let best = LANDMARKS[0];
  let bestD = Infinity;
  for (const lm of LANDMARKS) {
    const d = Math.hypot(x - lm.x, z - lm.z);
    if (d < bestD) {
      bestD = d;
      best = lm;
    }
  }
  const h = getTerrainHeight(x, z);
  if (h < -0.15) return 'Brienzersee Lake';
  if (Math.hypot(x + 162, z - 98) < 46) return 'Oeschinensee';
  if (bestD < 38) return best.name;
  if (h > 48) return 'Alpine Snowfield';
  if (h > 30) return 'Granite Foothills';
  if (z < -60) return 'Northern Glacial Valley';
  if (x < -90) return 'Western Hanging Valley';
  if (z > 90) return 'Southern Sunlit Pasture';
  return 'Swiss Alpine Valley';
}

/** Convert camera/player forward vector (fx, fz) to compass heading degrees (0=N, 90=E, 180=S, 270=W) */
export function getCompassHeadingDeg(forwardX: number, forwardZ: number): number {
  // -Z is North, +X is East
  const rad = Math.atan2(forwardX, -forwardZ);
  let deg = (rad * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return Math.round(deg) % 360;
}

export function getCardinalLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

export function loadDiscoveredLandmarks(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return ['meadow_trail'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === 'string');
    }
  } catch {
    // ignore storage errors
  }
  return ['meadow_trail'];
}

export function saveDiscoveredLandmarks(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

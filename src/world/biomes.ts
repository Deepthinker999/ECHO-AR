import { fbm, lerp, smoothstep } from './noise';
import { heightAt as verdantHeight, ISLAND_RADIUS, WATER_LEVEL } from './Terrain';
import type { BiomeId } from '../creatures/creatureData';

export type WeatherKind =
  | 'clear' | 'rain' | 'mist' | 'ash' | 'embers' | 'snow' | 'blizzard' | 'shards' | 'wind' | 'dust';

export type PropStyle = 'verdant' | 'ember' | 'frost' | 'crystal' | 'skyreach' | 'ancient';

export interface BiomeColors {
  sand: number;
  sandWet: number;
  grassDark: number;
  grassMid: number;
  grassLight: number;
  rock: number;
  rockDark: number;
  waterDeep: number;
  waterShallow: number;
  /** Fog color blended into the day/night horizon color. */
  fogTint: number;
  fogMix: number;
  /** Multiplier for sun and ambient light (lower = darker biome). */
  lightScale: number;
}

export interface BiomeDef {
  id: BiomeId;
  name: string;
  epithet: string;
  desc: string;
  tier: number;
  size: number;
  radius: number;
  waterLevel: number;
  start: { x: number; z: number };
  heightAt: (x: number, z: number) => number;
  colors: BiomeColors;
  style: PropStyle;
  propCounts: { trees: number; rocks: number; bushes: number; spires: number };
  spawns: { speciesId: string; count: number }[];
  weathers: WeatherKind[];
  uniqueResource: string;
  scriptures: { id: string; x: number; z: number }[];
}

function makeHeight(o: {
  seed: number; radius: number; base: number; hillAmp: number; freq: number;
  ridgeAmp: number; detailAmp: number; flatRadius: number;
}): (x: number, z: number) => number {
  return (x: number, z: number) => {
    const d = Math.hypot(x, z);
    const hills = fbm(x * o.freq + o.seed, z * o.freq - o.seed * 0.7, 4);
    const detail = fbm(x * 0.055 - o.seed * 0.3, z * 0.055 + o.seed, 3);
    const land = o.base + hills * o.hillAmp + Math.max(0, hills - 0.54) * o.ridgeAmp;
    const edge = smoothstep(o.radius * 0.48, o.radius, d + (detail - 0.5) * 15);
    let h = lerp(land, -8.5, edge);
    const flat = 1 - smoothstep(o.flatRadius * 0.32, o.flatRadius, d);
    h = lerp(h, o.base, flat);
    h += (detail - 0.5) * o.detailAmp * (1 - edge) * (1 - flat * 0.85);
    return h;
  };
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  verdant: {
    id: 'verdant', name: 'Verdant Wilds', epithet: 'Biome 01 · Meadow of First Echo',
    desc: 'Rolling green hills, forests and the ancient Echo Gate. A safe place for new keepers.',
    tier: 1, size: 224, radius: 108, waterLevel: WATER_LEVEL, start: { x: 0, z: 4 },
    heightAt: verdantHeight,
    colors: {
      sand: 0xd9c38f, sandWet: 0x8f8058, grassDark: 0x2c6b3f, grassMid: 0x4f9a4a, grassLight: 0x8cc45a,
      rock: 0x7d8177, rockDark: 0x5a6059, waterDeep: 0x0b4f6c, waterShallow: 0x2aa6b8,
      fogTint: 0xc9ecff, fogMix: 0.0, lightScale: 1.0,
    },
    style: 'verdant',
    propCounts: { trees: 340, rocks: 105, bushes: 300, spires: 0 },
    spawns: [{ speciesId: 'mossling', count: 3 }, { speciesId: 'spriggle', count: 3 }, { speciesId: 'fernback', count: 2 }],
    weathers: ['clear', 'rain', 'mist', 'clear'],
    uniqueResource: 'crystal',
    scriptures: [
      { id: 's-first-echo', x: 20, z: -27 },
      { id: 's-coins', x: -30, z: 17 },
    ],
  },
  ember: {
    id: 'ember', name: 'Emberlands', epithet: 'Biome 02 · Cinder Shore',
    desc: 'A hot land of dark rock and glowing rivers. Creatures here are bold and quick to charge.',
    tier: 2, size: 216, radius: 104, waterLevel: -0.75, start: { x: 0, z: 3 },
    heightAt: makeHeight({ seed: 71.3, radius: 104, base: 3.1, hillAmp: 7.4, freq: 0.018, ridgeAmp: 13, detailAmp: 1.5, flatRadius: 20 }),
    colors: {
      sand: 0x8f5a3c, sandWet: 0x3a241c, grassDark: 0x4a2620, grassMid: 0x7a3a24, grassLight: 0xb8682f,
      rock: 0x5a3a34, rockDark: 0x33221f, waterDeep: 0x5a1308, waterShallow: 0xff6a2a,
      fogTint: 0xff8a55, fogMix: 0.24, lightScale: 0.95,
    },
    style: 'ember',
    propCounts: { trees: 95, rocks: 130, bushes: 75, spires: 48 },
    spawns: [{ speciesId: 'cindermole', count: 3 }, { speciesId: 'ashen', count: 3 }, { speciesId: 'magmafin', count: 2 }],
    weathers: ['clear', 'embers', 'ash', 'clear'],
    uniqueResource: 'emberCore',
    scriptures: [{ id: 's-ember', x: 22, z: 19 }],
  },
  frost: {
    id: 'frost', name: 'Frostveil', epithet: 'Biome 03 · Quiet Snowfield',
    desc: 'Soft snow, blue pines and frozen ridges. Shy creatures listen for quiet footsteps.',
    tier: 3, size: 220, radius: 106, waterLevel: -0.6, start: { x: 0, z: 3 },
    heightAt: makeHeight({ seed: 142.6, radius: 106, base: 3.4, hillAmp: 8.6, freq: 0.017, ridgeAmp: 10, detailAmp: 1.1, flatRadius: 20 }),
    colors: {
      sand: 0xd8e6f2, sandWet: 0x8ea8bd, grassDark: 0xa9c6dd, grassMid: 0xd4e6f3, grassLight: 0xf6fbff,
      rock: 0x7d95ad, rockDark: 0x4d647d, waterDeep: 0x174a78, waterShallow: 0x7fd8f0,
      fogTint: 0xd8eeff, fogMix: 0.3, lightScale: 1.0,
    },
    style: 'frost',
    propCounts: { trees: 195, rocks: 90, bushes: 65, spires: 58 },
    spawns: [{ speciesId: 'frostkit', count: 3 }, { speciesId: 'snowlope', count: 3 }, { speciesId: 'glacierhorn', count: 2 }],
    weathers: ['snow', 'clear', 'blizzard', 'snow'],
    uniqueResource: 'frostBloom',
    scriptures: [{ id: 's-frost', x: -22, z: -24 }],
  },
  crystal: {
    id: 'crystal', name: 'Crystal Depths', epithet: 'Biome 04 · Singing Caverns',
    desc: 'A dim land of violet stone and giant singing crystals. Fractured coins can be mended here.',
    tier: 4, size: 208, radius: 100, waterLevel: -0.45, start: { x: 0, z: 3 },
    heightAt: makeHeight({ seed: 213.9, radius: 100, base: 2.5, hillAmp: 9.5, freq: 0.021, ridgeAmp: 15, detailAmp: 1.7, flatRadius: 19 }),
    colors: {
      sand: 0x5a4d86, sandWet: 0x2a2348, grassDark: 0x2c2350, grassMid: 0x453a7c, grassLight: 0x6a5cb0,
      rock: 0x4d4a82, rockDark: 0x241f47, waterDeep: 0x1c1a58, waterShallow: 0x7a5cff,
      fogTint: 0x6a5cff, fogMix: 0.34, lightScale: 0.78,
    },
    style: 'crystal',
    propCounts: { trees: 0, rocks: 85, bushes: 60, spires: 145 },
    spawns: [{ speciesId: 'crystalisk', count: 3 }, { speciesId: 'glimmerbat', count: 3 }, { speciesId: 'prismaw', count: 2 }],
    weathers: ['clear', 'shards', 'mist', 'clear'],
    uniqueResource: 'prismShard',
    scriptures: [{ id: 's-crystal', x: 19, z: -21 }],
  },
  skyreach: {
    id: 'skyreach', name: 'Skyreach', epithet: 'Biome 05 · The High Road',
    desc: 'Pale heights above the clouds, ringed with tall stone pillars and wind-carved trees.',
    tier: 5, size: 204, radius: 98, waterLevel: -14, start: { x: 0, z: 3 },
    heightAt: makeHeight({ seed: 287.1, radius: 98, base: 6.2, hillAmp: 5.6, freq: 0.019, ridgeAmp: 7, detailAmp: 1.0, flatRadius: 19 }),
    colors: {
      sand: 0xe8d9a8, sandWet: 0x9a8f78, grassDark: 0x5f8f6a, grassMid: 0x86b184, grassLight: 0xc8dba0,
      rock: 0xb0a58a, rockDark: 0x776d5a, waterDeep: 0x2a6a9a, waterShallow: 0x9fe3f5,
      fogTint: 0xf1f7ff, fogMix: 0.32, lightScale: 1.08,
    },
    style: 'skyreach',
    propCounts: { trees: 95, rocks: 75, bushes: 70, spires: 95 },
    spawns: [{ speciesId: 'skyfin', count: 3 }, { speciesId: 'galehopper', count: 3 }, { speciesId: 'stormquill', count: 2 }],
    weathers: ['clear', 'wind', 'clear', 'wind'],
    uniqueResource: 'windReed',
    scriptures: [{ id: 's-sky', x: -19, z: 22 }],
  },
  ancient: {
    id: 'ancient', name: 'Ancient Expanse', epithet: 'Biome 06 · Halls of the Keepers',
    desc: 'A wide ochre waste of broken halls, obelisks and waking guardians.',
    tier: 6, size: 228, radius: 110, waterLevel: -0.7, start: { x: 0, z: 3 },
    heightAt: makeHeight({ seed: 356.4, radius: 110, base: 2.9, hillAmp: 7.6, freq: 0.015, ridgeAmp: 14, detailAmp: 1.4, flatRadius: 21 }),
    colors: {
      sand: 0xd8bc80, sandWet: 0x8a744c, grassDark: 0x7d6a3f, grassMid: 0xb29458, grassLight: 0xdcc07a,
      rock: 0x9a8a6c, rockDark: 0x5f5340, waterDeep: 0x2b5060, waterShallow: 0x6fa0a0,
      fogTint: 0xf0d49a, fogMix: 0.26, lightScale: 1.0,
    },
    style: 'ancient',
    propCounts: { trees: 55, rocks: 110, bushes: 65, spires: 86 },
    spawns: [{ speciesId: 'runewyrm', count: 2 }, { speciesId: 'sandleek', count: 3 }, { speciesId: 'stonewarden', count: 2 }],
    weathers: ['clear', 'dust', 'clear', 'wind'],
    uniqueResource: 'runeFragment',
    scriptures: [
      { id: 's-ancient', x: 25, z: 22 },
      { id: 's-gate', x: -27, z: -25 },
    ],
  },
};

export const BIOME_ORDER: BiomeId[] = ['verdant', 'ember', 'frost', 'crystal', 'skyreach', 'ancient'];

export function biomeById(id: string): BiomeDef {
  return BIOMES[(id as BiomeId) in BIOMES ? (id as BiomeId) : 'verdant'];
}

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: 'Clear', rain: 'Rain', mist: 'Mist', ash: 'Ashfall', embers: 'Ember Wind',
  snow: 'Snow', blizzard: 'Blizzard', shards: 'Shard Drift', wind: 'High Wind', dust: 'Dust Storm',
};

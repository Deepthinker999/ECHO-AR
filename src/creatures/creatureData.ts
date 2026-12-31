/**
 * Creature registry: 18 original species, three for each of the six biomes.
 * Each species defines its look, temperament, habitat and base numbers.
 */

export type BiomeId = 'verdant' | 'ember' | 'frost' | 'crystal' | 'skyreach' | 'ancient';
export type CreatureShape = 'quad' | 'wing' | 'blob' | 'golem' | 'serpent';
export type Temper = 'passive' | 'skittish' | 'territorial' | 'aggressive';
export type CoinState = 'dormant' | 'awake' | 'fractured' | 'radiant';
export type Rarity = 'common' | 'uncommon' | 'rare';

export interface SpeciesDef {
  id: string;
  name: string;
  biome: BiomeId;
  shape: CreatureShape;
  temper: Temper;
  rarity: Rarity;
  /** Base size multiplier. */
  size: number;
  hp: number;
  speed: number;
  attack: number;
  /** Base capture ease added to the capture formula. */
  captureEase: number;
  colors: { body: number; belly: number; accent: number; glow: number };
  parts: { ears?: boolean; horns?: boolean; tail?: boolean; wings?: boolean; antenna?: boolean; spikes?: boolean };
  lore: string;
}

export const SPECIES: SpeciesDef[] = [
  {
    id: 'mossling', name: 'Mossling', biome: 'verdant', shape: 'quad', temper: 'passive', rarity: 'common',
    size: 0.9, hp: 42, speed: 2.1, attack: 3, captureEase: 0.12,
    colors: { body: 0x6fae54, belly: 0xd8e6a8, accent: 0x3f7a3c, glow: 0xb6ff8a },
    parts: { ears: true, tail: true },
    lore: 'A gentle grazer that carries a small garden of moss on its back. It walks toward calm travelers.',
  },
  {
    id: 'spriggle', name: 'Spriggle', biome: 'verdant', shape: 'blob', temper: 'skittish', rarity: 'common',
    size: 0.8, hp: 30, speed: 2.8, attack: 2, captureEase: 0.08,
    colors: { body: 0x8bd46a, belly: 0xf2ffd6, accent: 0x4e9b4a, glow: 0xd9ff9e },
    parts: { antenna: true },
    lore: 'A springy sprout spirit. It hops away at the first footstep, but cannot resist a glowing berry.',
  },
  {
    id: 'fernback', name: 'Fernback', biome: 'verdant', shape: 'quad', temper: 'territorial', rarity: 'uncommon',
    size: 1.25, hp: 68, speed: 3.1, attack: 7, captureEase: -0.02,
    colors: { body: 0x2f7d55, belly: 0x9fd08a, accent: 0x1d4f3c, glow: 0x7dffcf },
    parts: { horns: true, tail: true, spikes: true },
    lore: 'A proud forest guardian. It guards fern groves and charges anything that comes too close.',
  },
  {
    id: 'cindermole', name: 'Cindermole', biome: 'ember', shape: 'quad', temper: 'aggressive', rarity: 'common',
    size: 0.95, hp: 56, speed: 3.4, attack: 9, captureEase: 0,
    colors: { body: 0x7a3322, belly: 0xe08a4a, accent: 0x3d1b16, glow: 0xff8a3c },
    parts: { ears: true, tail: true },
    lore: 'It burrows through warm ash and charges at movement. Its claws leave glowing marks.',
  },
  {
    id: 'ashen', name: 'Ashen Hopper', biome: 'ember', shape: 'wing', temper: 'skittish', rarity: 'common',
    size: 0.8, hp: 34, speed: 3.6, attack: 4, captureEase: 0.1,
    colors: { body: 0x9b6a4c, belly: 0xf0c08c, accent: 0x5c3324, glow: 0xffc36b },
    parts: { wings: true, tail: true },
    lore: 'A dust-winged hopper that rides hot air above the cinder fields.',
  },
  {
    id: 'magmafin', name: 'Magmafin', biome: 'ember', shape: 'wing', temper: 'territorial', rarity: 'rare',
    size: 1.3, hp: 86, speed: 3.8, attack: 12, captureEase: -0.06,
    colors: { body: 0xb4441e, belly: 0xffb55a, accent: 0x5a1b12, glow: 0xff6a2a },
    parts: { wings: true, horns: true, tail: true },
    lore: 'A rare drake that glides over the lava shore. Its fins glow like molten glass.',
  },
  {
    id: 'frostkit', name: 'Frostkit', biome: 'frost', shape: 'quad', temper: 'passive', rarity: 'common',
    size: 0.8, hp: 40, speed: 2.6, attack: 3, captureEase: 0.12,
    colors: { body: 0xd8ecf7, belly: 0xffffff, accent: 0x8fb6cf, glow: 0xaee8ff },
    parts: { ears: true, tail: true },
    lore: 'A young snow fox that curls up in the frost blooms. Curious and quick to trust.',
  },
  {
    id: 'snowlope', name: 'Snowlope', biome: 'frost', shape: 'quad', temper: 'skittish', rarity: 'common',
    size: 0.95, hp: 44, speed: 3.9, attack: 4, captureEase: 0.08,
    colors: { body: 0xbfd9ea, belly: 0xf6fbff, accent: 0x6f95b0, glow: 0xd7f5ff },
    parts: { ears: true, horns: true, tail: true },
    lore: 'A long-eared leaper that bounds across the snowfields at great speed.',
  },
  {
    id: 'glacierhorn', name: 'Glacierhorn', biome: 'frost', shape: 'quad', temper: 'territorial', rarity: 'rare',
    size: 1.5, hp: 104, speed: 2.9, attack: 13, captureEase: -0.05,
    colors: { body: 0x8ab5d4, belly: 0xe8f6ff, accent: 0x41698a, glow: 0x9fe6ff },
    parts: { horns: true, tail: true, spikes: true },
    lore: 'A colossal ram with horns of blue ice. It guards the high drifts and does not back down.',
  },
  {
    id: 'crystalisk', name: 'Crystalisk', biome: 'crystal', shape: 'golem', temper: 'passive', rarity: 'common',
    size: 1.0, hp: 64, speed: 1.7, attack: 5, captureEase: 0.1,
    colors: { body: 0x3d5f8f, belly: 0xa7e9ff, accent: 0x27345f, glow: 0x6ff2ff },
    parts: { spikes: true },
    lore: 'A slow crystal shell that hums in harmony with the cavern walls. It is calm unless struck.',
  },
  {
    id: 'glimmerbat', name: 'Glimmerbat', biome: 'crystal', shape: 'wing', temper: 'skittish', rarity: 'common',
    size: 0.75, hp: 32, speed: 4.2, attack: 5, captureEase: 0.1,
    colors: { body: 0x4a3d85, belly: 0xc6b8ff, accent: 0x2b2458, glow: 0xc08cff },
    parts: { wings: true, ears: true, tail: true },
    lore: 'A small bat that glitters like broken glass when it flies.',
  },
  {
    id: 'prismaw', name: 'Prismaw', biome: 'crystal', shape: 'quad', temper: 'aggressive', rarity: 'rare',
    size: 1.35, hp: 96, speed: 3.6, attack: 14, captureEase: -0.08,
    colors: { body: 0x5a2f85, belly: 0xffb3f0, accent: 0x2a1748, glow: 0xff7ae6 },
    parts: { horns: true, tail: true, spikes: true },
    lore: 'A stalking predator with prism teeth. It splits light into sharp, dancing colors.',
  },
  {
    id: 'skyfin', name: 'Skyfin', biome: 'skyreach', shape: 'wing', temper: 'passive', rarity: 'common',
    size: 1.0, hp: 46, speed: 3.0, attack: 4, captureEase: 0.12,
    colors: { body: 0x6fb7d8, belly: 0xf1fbff, accent: 0x397a9e, glow: 0xc4f4ff },
    parts: { wings: true, tail: true },
    lore: 'A graceful glider that circles the high pillars of Skyreach on the wind.',
  },
  {
    id: 'galehopper', name: 'Galehopper', biome: 'skyreach', shape: 'blob', temper: 'skittish', rarity: 'common',
    size: 0.85, hp: 36, speed: 3.8, attack: 3, captureEase: 0.1,
    colors: { body: 0x8fd6b8, belly: 0xf0fff5, accent: 0x4c9a82, glow: 0xb8ffe1 },
    parts: { antenna: true },
    lore: 'A round wind spirit that bounces on air currents and giggles in the breeze.',
  },
  {
    id: 'stormquill', name: 'Stormquill', biome: 'skyreach', shape: 'wing', temper: 'territorial', rarity: 'rare',
    size: 1.4, hp: 92, speed: 4.0, attack: 14, captureEase: -0.06,
    colors: { body: 0x3e5b8f, belly: 0xffe27a, accent: 0x22304f, glow: 0xffe27a },
    parts: { wings: true, horns: true, tail: true, spikes: true },
    lore: 'A storm bird with golden quills. It dives at anything that enters its sky.',
  },
  {
    id: 'runewyrm', name: 'Runewyrm', biome: 'ancient', shape: 'serpent', temper: 'aggressive', rarity: 'rare',
    size: 1.35, hp: 94, speed: 3.8, attack: 15, captureEase: -0.1,
    colors: { body: 0xb08a4a, belly: 0xffe6a8, accent: 0x5c4323, glow: 0xffc95e },
    parts: { horns: true, tail: true, spikes: true },
    lore: 'A long serpent marked with old runes. It coils around obelisks and strikes without warning.',
  },
  {
    id: 'sandleek', name: 'Sandleek', biome: 'ancient', shape: 'serpent', temper: 'skittish', rarity: 'common',
    size: 0.9, hp: 40, speed: 3.4, attack: 5, captureEase: 0.12,
    colors: { body: 0xd8b878, belly: 0xfff0c8, accent: 0x94733d, glow: 0xffe9a8 },
    parts: { antenna: true, tail: true },
    lore: 'A shy sand swimmer that leaves thin, winding trails between the ruins.',
  },
  {
    id: 'stonewarden', name: 'Stonewarden', biome: 'ancient', shape: 'golem', temper: 'territorial', rarity: 'uncommon',
    size: 1.45, hp: 110, speed: 1.8, attack: 12, captureEase: 0.02,
    colors: { body: 0x8a7a62, belly: 0xd9c9a8, accent: 0x4e4434, glow: 0xffcf6a },
    parts: { spikes: true, horns: true },
    lore: 'A living statue that wakes when its broken rune circle is disturbed.',
  },
];

export const SPECIES_BY_ID: Record<string, SpeciesDef> = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

export function speciesById(id: string): SpeciesDef | undefined {
  return SPECIES_BY_ID[id];
}

export const RARITY_LABEL: Record<Rarity, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare' };

export const TEMPER_LABEL: Record<Temper, string> = {
  passive: 'Calm',
  skittish: 'Shy',
  territorial: 'Guardian',
  aggressive: 'Fierce',
};

export const COIN_LABEL: Record<CoinState, string> = {
  dormant: 'Dormant',
  awake: 'Awake',
  fractured: 'Fractured',
  radiant: 'Radiant',
};

export function isHostile(temper: Temper): boolean {
  return temper === 'aggressive' || temper === 'territorial';
}

/** Item registry. Every item is original to ECHO AR. */

export type ItemKind = 'resource' | 'consumable' | 'gear';

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  desc: string;
  stack: number;
  /** Market price in echoes. */
  value: number;
  /** Health restored when used from a quick slot. */
  heal?: number;
  /** Stamina restored when used from a quick slot. */
  stamina?: number;
  /** Extra capture chance while carried (0.15 = +15%). */
  captureBonus?: number;
  /** Passive effects while carried. */
  effect?: 'speed' | 'lantern' | 'calm';
  glyph: string;
}

export const ITEMS: Record<string, ItemDef> = {
  wood: { id: 'wood', name: 'Timber Branch', kind: 'resource', desc: 'Dry wood from a fallen branch. Used in tools and gear.', stack: 99, value: 4, glyph: 'Wd' },
  fiber: { id: 'fiber', name: 'Meadow Fiber', kind: 'resource', desc: 'Strong plant fiber. Ties gear and charms together.', stack: 99, value: 3, glyph: 'Fb' },
  stone: { id: 'stone', name: 'River Stone', kind: 'resource', desc: 'A smooth stone. Good for tools and weights.', stack: 99, value: 5, glyph: 'St' },
  crystal: { id: 'crystal', name: 'Echo Crystal', kind: 'resource', desc: 'A humming crystal. It powers prisms and repairs.', stack: 99, value: 14, glyph: 'Cr' },
  berry: { id: 'berry', name: 'Glowberry', kind: 'consumable', desc: 'A sweet berry. Restores 15 health.', stack: 99, value: 5, heal: 15, glyph: 'By' },
  emberCore: { id: 'emberCore', name: 'Ember Core', kind: 'resource', desc: 'A warm core from the Emberlands. Prized by healers.', stack: 99, value: 18, glyph: 'Em' },
  frostBloom: { id: 'frostBloom', name: 'Frost Bloom', kind: 'resource', desc: 'A cold blue flower from the Frostveil. Brews into tonics.', stack: 99, value: 16, glyph: 'Fr' },
  prismShard: { id: 'prismShard', name: 'Prism Shard', kind: 'resource', desc: 'A sharp shard from the Crystal Depths. Mends broken coins.', stack: 99, value: 20, glyph: 'Ps' },
  windReed: { id: 'windReed', name: 'Wind Reed', kind: 'resource', desc: 'A light reed from Skyreach. It carries sound well.', stack: 99, value: 12, glyph: 'Wr' },
  runeFragment: { id: 'runeFragment', name: 'Rune Fragment', kind: 'resource', desc: 'A carved stone piece from the Ancient Expanse.', stack: 99, value: 25, glyph: 'Rf' },
  prism: { id: 'prism', name: 'Echo Prism', kind: 'consumable', desc: 'Throw one at a scanned creature to capture its echo.', stack: 30, value: 28, glyph: 'Pr' },
  loaf: { id: 'loaf', name: 'Warm Loaf', kind: 'consumable', desc: 'Fresh baked bread. Restores 45 health.', stack: 20, value: 18, heal: 45, glyph: 'Lf' },
  tonic: { id: 'tonic', name: 'Frost Tonic', kind: 'consumable', desc: 'A cool, sharp drink. Restores 60 stamina.', stack: 20, value: 22, stamina: 60, glyph: 'Tn' },
  charm: { id: 'charm', name: 'Echo Charm', kind: 'gear', desc: 'Carried: echo pulses cost less stamina.', stack: 1, value: 60, effect: 'calm', glyph: 'Ch' },
  boots: { id: 'boots', name: 'Trail Boots', kind: 'gear', desc: 'Carried: you run faster and use less stamina.', stack: 1, value: 55, effect: 'speed', glyph: 'Bt' },
  lantern: { id: 'lantern', name: 'Echo Lantern', kind: 'gear', desc: 'Carried: lights the dark around you.', stack: 1, value: 50, effect: 'lantern', glyph: 'Ln' },
  resonator: { id: 'resonator', name: 'Echo Resonator', kind: 'gear', desc: 'Carried: +15% capture chance.', stack: 1, value: 90, captureBonus: 0.15, effect: undefined, glyph: 'Rs' },
};

export const ITEM_ORDER = Object.keys(ITEMS);

export function itemName(id: string): string {
  return ITEMS[id]?.name ?? id;
}

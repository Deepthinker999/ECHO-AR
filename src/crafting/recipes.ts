/** Master Tool Bench recipes. */

export interface Recipe {
  id: string;
  name: string;
  desc: string;
  cost: Record<string, number>;
  result: { item: string; qty: number } | null;
  xp: number;
}

export const RECIPES: Recipe[] = [
  {
    id: 'prism',
    name: 'Echo Prism',
    desc: 'A capture prism. Carry these to bind a creature echo to a coin.',
    cost: { crystal: 2, fiber: 1 },
    result: { item: 'prism', qty: 1 },
    xp: 8,
  },
  {
    id: 'loaf',
    name: 'Warm Loaf',
    desc: 'Food that restores 45 health when used from a quick slot.',
    cost: { berry: 3, fiber: 1 },
    result: { item: 'loaf', qty: 1 },
    xp: 6,
  },
  {
    id: 'tonic',
    name: 'Frost Tonic',
    desc: 'A drink that restores 60 stamina when used from a quick slot.',
    cost: { frostBloom: 1, berry: 2 },
    result: { item: 'tonic', qty: 1 },
    xp: 8,
  },
  {
    id: 'charm',
    name: 'Echo Charm',
    desc: 'Gear. While carried, echo pulses cost less stamina.',
    cost: { crystal: 1, fiber: 2, stone: 1 },
    result: { item: 'charm', qty: 1 },
    xp: 14,
  },
  {
    id: 'boots',
    name: 'Trail Boots',
    desc: 'Gear. While carried, you run faster and spend less stamina.',
    cost: { fiber: 3, wood: 2 },
    result: { item: 'boots', qty: 1 },
    xp: 14,
  },
  {
    id: 'lantern',
    name: 'Echo Lantern',
    desc: 'Gear. While carried, a soft light follows you in the dark.',
    cost: { crystal: 2, wood: 1, stone: 1 },
    result: { item: 'lantern', qty: 1 },
    xp: 12,
  },
  {
    id: 'resonator',
    name: 'Echo Resonator',
    desc: 'Gear. While carried, capture chance rises by 15%. Needs shards from the Crystal Depths.',
    cost: { prismShard: 2, crystal: 2, windReed: 1 },
    result: { item: 'resonator', qty: 1 },
    xp: 20,
  },
];

export function recipeById(id: string): Recipe | undefined {
  return RECIPES.find((r) => r.id === id);
}

/** Soul Repairer cost to mend one coin. */
export const REPAIR_COST: Record<string, number> = { crystal: 2, prismShard: 1 };

export const BENCH_STOCK = [
  { item: 'prism', price: 28 },
  { item: 'loaf', price: 16 },
  { item: 'tonic', price: 22 },
  { item: 'berry', price: 5 },
];

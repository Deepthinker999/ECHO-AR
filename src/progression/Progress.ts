import type { SaveData } from '../core/SaveSystem';

export interface QuestDef {
  id: string;
  title: string;
  desc: string;
  counter: string;
  goal: number;
  xp: number;
  echoes: number;
  /** Optional item reward. */
  item?: { id: string; qty: number };
}

export const QUESTS: QuestDef[] = [
  { id: 'q-scan', title: 'First Contact', desc: 'Scan a wild creature with the ECHO Watch.', counter: 'scans', goal: 1, xp: 30, echoes: 20 },
  { id: 'q-capture', title: 'A Coin in Hand', desc: 'Scan a creature, calm it with a pulse, then capture it with an Echo Prism.', counter: 'captures', goal: 1, xp: 60, echoes: 30, item: { id: 'prism', qty: 1 } },
  { id: 'q-summon', title: 'Answer the Call', desc: 'Summon a captured creature from the Creature Book or the SUMMON button.', counter: 'summons', goal: 1, xp: 50, echoes: 25 },
  { id: 'q-craft', title: 'Tools of the Trade', desc: 'Craft any item at the Master Tool Bench in the Verdant Wilds camp.', counter: 'crafts', goal: 1, xp: 40, echoes: 20 },
  { id: 'q-repair', title: 'Mend the Echo', desc: 'Repair a coin at the Soul Repairer in the Verdant Wilds camp.', counter: 'repairs', goal: 1, xp: 70, echoes: 40 },
  { id: 'q-scriptures', title: 'Words of the Ancients', desc: 'Find and read three lore scriptures in the biomes.', counter: 'scriptures', goal: 3, xp: 90, echoes: 50 },
  { id: 'q-travel', title: 'Beyond the Wilds', desc: 'Use the Waygate in camp to travel to a second biome.', counter: 'biomes', goal: 2, xp: 80, echoes: 40 },
  { id: 'q-wilds', title: 'Keeper of the Wilds', desc: 'Defeat or capture three wild creatures.', counter: 'wildResolved', goal: 3, xp: 120, echoes: 60, item: { id: 'prism', qty: 2 } },
];

export const COUNTER_KEYS = ['scans', 'captures', 'summons', 'crafts', 'repairs', 'scriptures', 'biomes', 'wildResolved', 'harvests', 'defeats'] as const;

export interface QuestState {
  def: QuestDef;
  progress: number;
  done: boolean;
  claimed: boolean;
}

/** XP, levels, quest counters, scriptures and claimed quest rewards. */
export class Progress {
  counters: Record<string, number> = {};
  claimed = new Set<string>();
  scriptures = new Set<string>();
  echoes = 0;
  level = 1;
  xp = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.counters = {};
    for (const key of COUNTER_KEYS) this.counters[key] = 0;
    this.claimed = new Set();
    this.scriptures = new Set();
    this.echoes = 40;
    this.level = 1;
    this.xp = 0;
  }

  xpToNext(): number {
    return 100 + (this.level - 1) * 85;
  }

  /** Add XP and return the number of levels gained. */
  addXp(amount: number): number {
    this.xp += Math.max(0, Math.round(amount));
    let gained = 0;
    while (this.xp >= this.xpToNext() && this.level < 30) {
      this.xp -= this.xpToNext();
      this.level += 1;
      gained += 1;
    }
    return gained;
  }

  addCounter(key: string, amount = 1): void {
    this.counters[key] = (this.counters[key] ?? 0) + amount;
  }

  addScripture(id: string): boolean {
    if (this.scriptures.has(id)) return false;
    this.scriptures.add(id);
    this.addCounter('scriptures');
    return true;
  }

  /** All quests with progress. A quest counts as done when its counter reaches the goal. */
  quests(): QuestState[] {
    return QUESTS.map((def) => {
      const progress = Math.min(this.counters[def.counter] ?? 0, def.goal);
      return { def, progress, done: progress >= def.goal, claimed: this.claimed.has(def.id) };
    });
  }

  /** Active quests for the HUD tracker: first two quests that are not claimed. */
  trackedQuests(): QuestState[] {
    return this.quests()
      .filter((q) => !q.claimed)
      .slice(0, 2);
  }

  load(data: Pick<SaveData, 'counters' | 'claimed' | 'scriptures' | 'echoes' | 'level' | 'xp'>): void {
    this.reset();
    this.counters = { ...this.counters, ...data.counters };
    this.claimed = new Set(data.claimed);
    this.scriptures = new Set(data.scriptures);
    this.echoes = Math.max(0, data.echoes | 0);
    this.level = Math.max(1, data.level | 0);
    this.xp = Math.max(0, data.xp | 0);
  }
}

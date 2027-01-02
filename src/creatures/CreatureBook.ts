import { speciesById, type CoinState, type SpeciesDef } from './creatureData';

/** One captured creature kept on an echo coin. */
export interface CapturedCreature {
  uid: string;
  speciesId: string;
  level: number;
  coin: CoinState;
  hp: number;
  maxHp: number;
  shaded: boolean;
  nickname?: string;
  /** Set once the Soul Repairer has raised this coin to Radiant. */
  mended?: boolean;
}

let uidCounter = 0;

export function makeUid(): string {
  uidCounter += 1;
  return `c${Date.now().toString(36)}${uidCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** The Creature Book: every captured creature, its coin state and discovery data. */
export class CreatureBook {
  captured: CapturedCreature[] = [];
  discovered = new Set<string>();

  /** Create a coin for a captured wild creature. */
  addCapture(species: SpeciesDef, level: number, shaded: boolean): CapturedCreature {
    const maxHp = Math.round(species.hp + level * species.hp * 0.14);
    const coin: CoinState = shaded ? 'fractured' : 'dormant';
    const c: CapturedCreature = {
      uid: makeUid(),
      speciesId: species.id,
      level,
      coin,
      hp: maxHp,
      maxHp,
      shaded,
    };
    this.captured.push(c);
    this.discovered.add(species.id);
    return c;
  }

  get(uid: string): CapturedCreature | undefined {
    return this.captured.find((c) => c.uid === uid);
  }

  speciesOf(c: CapturedCreature): SpeciesDef | undefined {
    return speciesById(c.speciesId);
  }

  /** Mark a coin as Awake the first time the creature is summoned. */
  markSummoned(c: CapturedCreature): void {
    if (c.coin === 'dormant') c.coin = 'awake';
  }

  /** Soul Repairer: mend a coin to Radiant and strengthen the creature. */
  mend(c: CapturedCreature): void {
    if (!c.mended) {
      c.mended = true;
      c.maxHp = Math.round(c.maxHp * 1.2);
      const species = this.speciesOf(c);
      if (species) c.nickname = c.nickname ?? `${species.name} of First Light`;
    }
    c.hp = c.maxHp;
    c.coin = 'radiant';
  }

  levelUp(c: CapturedCreature): void {
    c.level += 1;
    c.maxHp = Math.round(c.maxHp * 1.1);
    c.hp = c.maxHp;
  }

  discoveredCount(): number {
    return this.discovered.size;
  }

  reset(): void {
    this.captured = [];
    this.discovered = new Set();
  }
}

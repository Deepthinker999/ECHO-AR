import { ITEMS } from './items';
import type { Stack } from '../core/SaveSystem';

export const BAG_SLOTS = 36;
export const QUICK_SLOTS = 4;

/** 36-slot bag plus a 4-slot quick belt. Stacks merge and respect each item's stack size. */
export class Inventory {
  slots: (Stack | null)[] = [];
  quick: (Stack | null)[] = [];
  quickIndex = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.slots = Array.from({ length: BAG_SLOTS }, () => null);
    this.quick = Array.from({ length: QUICK_SLOTS }, () => null);
    this.quickIndex = 0;
    // Starter kit: enough to scan, pulse and try a first capture.
    this.add('berry', 2);
    this.add('loaf', 1);
    this.add('prism', 3);
    this.add('wood', 2);
    this.add('fiber', 3);
    this.add('stone', 1);
    this.add('crystal', 2);
    this.quick[0] = { item: 'berry', qty: 2 };
  }

  load(slots: (Stack | null)[], quick: (Stack | null)[], quickIndex: number): void {
    this.slots = Array.from({ length: BAG_SLOTS }, (_, i) => sanitize(slots[i]));
    this.quick = Array.from({ length: QUICK_SLOTS }, (_, i) => sanitize(quick[i]));
    this.quickIndex = Math.max(0, Math.min(QUICK_SLOTS - 1, quickIndex | 0));
  }

  /** Add items to the bag. Returns the amount that did not fit. */
  add(item: string, qty: number): number {
    const def = ITEMS[item];
    if (!def || qty <= 0) return qty;
    let left = qty;
    for (const stack of this.slots) {
      if (left <= 0) break;
      if (stack && stack.item === item && stack.qty < def.stack) {
        const room = def.stack - stack.qty;
        const move = Math.min(room, left);
        stack.qty += move;
        left -= move;
      }
    }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (!this.slots[i]) {
        const move = Math.min(def.stack, left);
        this.slots[i] = { item, qty: move };
        left -= move;
      }
    }
    return left;
  }

  count(item: string): number {
    let n = 0;
    for (const s of this.slots) if (s && s.item === item) n += s.qty;
    for (const s of this.quick) if (s && s.item === item) n += s.qty;
    return n;
  }

  /** True when the bag or belt holds every item in `cost`. */
  canAfford(cost: Record<string, number>): boolean {
    return Object.entries(cost).every(([id, qty]) => this.count(id) >= qty);
  }

  /** Remove items from bag first, then quick belt. */
  consume(cost: Record<string, number>): boolean {
    if (!this.canAfford(cost)) return false;
    for (const [id, qty] of Object.entries(cost)) this.remove(id, qty);
    return true;
  }

  remove(item: string, qty: number): number {
    let left = qty;
    const take = (arr: (Stack | null)[]): void => {
      for (let i = 0; i < arr.length && left > 0; i++) {
        const s = arr[i];
        if (!s || s.item !== item) continue;
        const move = Math.min(s.qty, left);
        s.qty -= move;
        left -= move;
        if (s.qty <= 0) arr[i] = null;
      }
    };
    take(this.slots);
    take(this.quick);
    return left;
  }

  /** Swap two bag slots, or move a stack into an empty one. */
  swapBag(a: number, b: number): void {
    if (a === b || a < 0 || b < 0 || a >= BAG_SLOTS || b >= BAG_SLOTS) return;
    const tmp = this.slots[a];
    this.slots[a] = this.slots[b];
    this.slots[b] = tmp;
  }

  /** Move a bag stack into a quick slot. Any stack already there returns to the bag. */
  assignQuick(bagIndex: number, quickIndex: number): boolean {
    if (bagIndex < 0 || bagIndex >= BAG_SLOTS || quickIndex < 0 || quickIndex >= QUICK_SLOTS) return false;
    const stack = this.slots[bagIndex];
    if (!stack) return false;
    const old = this.quick[quickIndex];
    this.quick[quickIndex] = stack;
    this.slots[bagIndex] = old;
    return true;
  }

  selectedQuick(): Stack | null {
    return this.quick[this.quickIndex] ?? null;
  }

  /** Use one item from the selected quick slot. Returns a short result message. */
  useSelectedQuick(onHeal: (amount: number) => void, onStamina: (amount: number) => void): string | null {
    const stack = this.quick[this.quickIndex];
    if (!stack) return null;
    const def = ITEMS[stack.item];
    if (!def) return null;
    if (def.heal) {
      onHeal(def.heal);
    } else if (def.stamina) {
      onStamina(def.stamina);
    } else {
      return `${def.name} is not a usable item.`;
    }
    stack.qty -= 1;
    if (stack.qty <= 0) this.quick[this.quickIndex] = null;
    return `Used ${def.name}.`;
  }

  hasEffect(effect: string): boolean {
    return this.slots.some((s) => s && ITEMS[s.item]?.effect === effect) || this.quick.some((s) => s && ITEMS[s.item]?.effect === effect);
  }

  captureBonus(): number {
    let bonus = 0;
    const check = (arr: (Stack | null)[]): void => {
      for (const s of arr) if (s) bonus += ITEMS[s.item]?.captureBonus ?? 0;
    };
    check(this.slots);
    check(this.quick);
    return bonus;
  }

  snapshot(): { slots: (Stack | null)[]; quick: (Stack | null)[]; quickIndex: number } {
    return {
      slots: this.slots.map((s) => (s ? { ...s } : null)),
      quick: this.quick.map((s) => (s ? { ...s } : null)),
      quickIndex: this.quickIndex,
    };
  }
}

function sanitize(v: unknown): Stack | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Stack;
  if (typeof s.item !== 'string' || !ITEMS[s.item] || typeof s.qty !== 'number' || s.qty <= 0) return null;
  return { item: s.item, qty: Math.min(Math.floor(s.qty), ITEMS[s.item].stack) };
}

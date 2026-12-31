import type { Stack } from '../core/SaveSystem';
import type { CapturedCreature } from '../creatures/CreatureBook';
import type { QuestState } from '../progression/Progress';
import { SCRIPTURES, SCRIPTURES_BY_ID } from '../progression/scriptures';
import { ITEMS, itemName } from '../inventory/items';
import {
  SPECIES, speciesById, COIN_LABEL, RARITY_LABEL, TEMPER_LABEL, type CoinState, type SpeciesDef,
} from '../creatures/creatureData';

export type PanelKind = 'inventory' | 'book' | 'bench' | 'repairer' | 'market' | 'travel' | 'quests' | 'pause';

export interface PanelHandlers {
  onClose: () => void;
  onPanelAction: (action: string, data: Record<string, string>) => void;
}

export interface RecipeView {
  id: string; name: string; desc: string; cost: Record<string, number>; result: { item: string; qty: number } | null; xp: number; canCraft: boolean;
}

export interface MarketView {
  item: string; price: number; owned: number;
}

export interface BiomeView {
  id: string; name: string; epithet: string; desc: string; tier: number; visited: boolean;
}

export interface PanelPayload {
  selectedIndex?: number | null;
  selectedSpecies?: string | null;
  selectedScripture?: string | null;
  bookTab?: 'creatures' | 'scriptures';
  echoes?: number;
  inventory?: { slots: (Stack | null)[]; quick: (Stack | null)[]; quickIndex: number };
  captured?: CapturedCreature[];
  companionUid?: string | null;
  discovered?: string[];
  scriptures?: string[];
  recipes?: RecipeView[];
  costOwned?: Record<string, number>;
  repairCost?: Record<string, number>;
  canRepair?: boolean;
  quests?: QuestState[];
  level?: number; xp?: number; xpNext?: number;
  currentBiome?: string;
  biomeList?: BiomeView[];
  buy?: MarketView[];
  sell?: MarketView[];
  savedAt?: string | null;
  view?: 'playing' | 'ar' | 'hand';
  viewAr?: boolean;
  viewHand?: boolean;
  viewArReason?: string;
  viewHandReason?: string;
}

const GLYPHS: Record<string, string> = Object.fromEntries(Object.values(ITEMS).map((i) => [i.id, i.glyph]));

const TITLES: Record<PanelKind, string> = {
  inventory: 'Satchel & Quick Belt',
  book: 'Creature Book',
  bench: 'Master Tool Bench',
  repairer: 'Soul Repairer',
  market: 'Market Stall',
  travel: 'Waygate',
  quests: 'Quest Log',
  pause: 'Paused',
};

const COIN_COLORS: Record<CoinState, string> = {
  dormant: '#9fb8c8', awake: '#5ef2ff', fractured: '#c08cff', radiant: '#ffd166',
};

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

/** All full-screen game panels: bag, book, bench, repairer, market, travel, quests and pause. */
export class Panels {
  private readonly wrap: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly handlers: PanelHandlers;

  kind: PanelKind | null = null;
  private payload: PanelPayload = {};

  constructor(root: HTMLElement, handlers: PanelHandlers) {
    this.handlers = handlers;
    const wrap = document.createElement('div');
    wrap.className = 'panel-wrap';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `
      <div class="panel">
        <header class="panel__head">
          <div>
            <span class="panel__tag">ECHO AR</span>
            <h2 class="panel__title" data-panel-title></h2>
          </div>
          <button class="panel__close" type="button" data-pa="close" aria-label="Close panel">&times;</button>
        </header>
        <div class="panel__body" data-panel-body></div>
      </div>
    `;
    root.appendChild(wrap);
    this.wrap = wrap;
    this.titleEl = wrap.querySelector('[data-panel-title]') as HTMLElement;
    this.bodyEl = wrap.querySelector('[data-panel-body]') as HTMLElement;

    wrap.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target === wrap) {
        this.handlers.onClose();
        return;
      }
      const btn = target.closest<HTMLElement>('[data-pa]');
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      const data: Record<string, string> = {};
      for (const [k, v] of Object.entries(btn.dataset)) if (k !== 'pa' && v !== undefined) data[k] = v;
      const action = btn.dataset.pa ?? '';
      if (action === 'close') this.handlers.onClose();
      else this.handlers.onPanelAction(action, data);
    });
  }

  get isOpen(): boolean {
    return this.kind !== null;
  }

  open(kind: PanelKind, payload: PanelPayload): void {
    this.kind = kind;
    this.payload = payload;
    this.titleEl.textContent = TITLES[kind];
    this.wrap.classList.add('is-open');
    this.render();
  }

  close(): void {
    this.kind = null;
    this.wrap.classList.remove('is-open');
  }

  private render(): void {
    if (!this.kind) return;
    switch (this.kind) {
      case 'inventory': this.bodyEl.innerHTML = this.renderInventory(); break;
      case 'book': this.bodyEl.innerHTML = this.renderBook(); break;
      case 'bench': this.bodyEl.innerHTML = this.renderBench(); break;
      case 'repairer': this.bodyEl.innerHTML = this.renderRepairer(); break;
      case 'market': this.bodyEl.innerHTML = this.renderMarket(); break;
      case 'travel': this.bodyEl.innerHTML = this.renderTravel(); break;
      case 'quests': this.bodyEl.innerHTML = this.renderQuests(); break;
      case 'pause': this.bodyEl.innerHTML = this.renderPause(); break;
    }
  }

  // ---------------------------------------------------------------- Inventory
  private renderInventory(): string {
    const p = this.payload;
    const inv = p.inventory;
    if (!inv) return '';
    const sel = p.selectedIndex ?? null;
    const slotHtml = inv.slots.map((stack, i) => {
      const def = stack ? ITEMS[stack.item] : null;
      return `
        <button class="slot${sel === i ? ' is-selected' : ''}${stack ? '' : ' is-empty'}" type="button"
          data-pa="slot" data-index="${i}" title="${def ? esc(def.name) : `Empty slot ${i + 1}`}">
          ${def ? `<span class="slot__glyph">${GLYPHS[def.id] ?? '•'}</span><span class="slot__qty">${stack!.qty}</span>` : `<span class="slot__index">${i + 1}</span>`}
        </button>`;
    }).join('');
    const quickHtml = inv.quick.map((stack, i) => {
      const def = stack ? ITEMS[stack.item] : null;
      return `
        <button class="quick quick--panel${i === inv.quickIndex ? ' is-active' : ''}${stack ? '' : ' is-empty'}" type="button" data-pa="quick-select" data-quick="${i}" title="${def ? esc(def.name) : 'Empty quick slot'}">
          <span class="quick__key">${i + 1}</span>
          <span class="quick__glyph">${def ? GLYPHS[def.id] ?? '•' : ''}</span>
          <span class="quick__qty">${stack ? stack.qty : ''}</span>
        </button>`;
    }).join('');

    let detail = `<p class="panel__note">Tap a bag slot to select it. Tap a second slot to swap the two stacks.</p>`;
    if (sel !== null && inv.slots[sel]) {
      const stack = inv.slots[sel]!;
      const def = ITEMS[stack.item];
      detail = `
        <div class="item-detail">
          <span class="item-detail__glyph">${GLYPHS[stockOf(stack)] ?? '•'}</span>
          <div>
            <h3>${esc(def.name)} <small>×${stack.qty}</small></h3>
            <span class="item-detail__kind">${esc(def.kind)} · sells for ${def.value} ✦</span>
            <p>${esc(def.desc)}</p>
            <button class="btn-small" type="button" data-pa="assign-quick" data-index="${sel}">
              Assign to quick slot ${inv.quickIndex + 1}
            </button>
          </div>
        </div>`;
    } else if (sel !== null) {
      detail = `<p class="panel__note">Empty slot selected. Pick a filled bag slot, or select another slot to move a stack here.</p>`;
    }

    return `
      <div class="inv">
        <div class="inv__main">
          <div class="panel__row"><strong>Bag</strong><span>36 slots</span></div>
          <div class="inv__grid">${slotHtml}</div>
        </div>
        <aside class="inv__side">
          <div class="panel__row"><strong>Quick belt</strong><span>Use with G</span></div>
          <div class="inv__quick">${quickHtml}
            <button class="btn-small" type="button" data-pa="use-quick">USE ${inv.quickIndex + 1}</button>
          </div>
          ${detail}
          <div class="inv__echoes">Echoes: <b>${p.echoes ?? 0} ✦</b></div>
          <p class="panel__note">Gear works while it is in the bag or on the belt. Food and tonics are used from the belt.</p>
        </aside>
      </div>`;
  }

  // --------------------------------------------------------------------- Book
  private renderBook(): string {
    const p = this.payload;
    const tab = p.bookTab ?? 'creatures';
    const discovered = new Set(p.discovered ?? []);
    const captured = p.captured ?? [];
    const scriptures = new Set(p.scriptures ?? []);

    const tabs = `
      <div class="tabs">
        <button class="tab${tab === 'creatures' ? ' is-active' : ''}" type="button" data-pa="book-tab" data-tab="creatures">Creatures ${discovered.size}/${SPECIES.length}</button>
        <button class="tab${tab === 'scriptures' ? ' is-active' : ''}" type="button" data-pa="book-tab" data-tab="scriptures">Scriptures ${scriptures.size}/${SCRIPTURES.length}</button>
      </div>`;

    if (tab === 'scriptures') {
      const cards = SCRIPTURES.map((s) => {
        const found = scriptures.has(s.id);
        return `
          <article class="lore-card${found ? '' : ' is-locked'}">
            <span class="lore-card__tag">${found ? 'SCRIPTURE' : 'UNDISCOVERED'}</span>
            <h3>${found ? esc(s.title) : '? ? ?'}</h3>
            <p>${found ? esc(s.text) : 'Find this lore tablet in the biomes to read it here.'}</p>
          </article>`;
      }).join('');
      return `${tabs}<div class="lore-list">${cards}</div>`;
    }

    const selectedId = p.selectedSpecies ?? 'mossling';
    const species = speciesById(selectedId) ?? SPECIES[0];
    const known = discovered.has(species.id);
    const listHtml = SPECIES.map((s) => {
      const seen = discovered.has(s.id);
      return `
        <button class="book-row${s.id === species.id ? ' is-selected' : ''}${seen ? '' : ' is-locked'}" type="button" data-pa="book-select" data-species="${s.id}">
          <span class="book-row__dot" style="background:${seen ? `#${s.colors.glow.toString(16).padStart(6, '0')}` : '#33414a'}"></span>
          <span class="book-row__name">${seen ? esc(s.name) : '? ? ?'}</span>
          <span class="book-row__meta">${seen ? RARITY_LABEL[s.rarity] : `Biome ${biomeTier(s.biome)}`}</span>
        </button>`;
    }).join('');

    const coins = captured.filter((c) => c.speciesId === species.id);
    const coinHtml = coins.length === 0
      ? `<p class="panel__note">No coins of this creature yet. Scan it, calm it with a pulse, then capture it with an Echo Prism.</p>`
      : coins.map((c) => {
          const active = p.companionUid === c.uid;
          return `
            <div class="coin-row">
              <span class="coin-badge" style="border-color:${COIN_COLORS[c.coin]};color:${COIN_COLORS[c.coin]}">${COIN_LABEL[c.coin]}</span>
              <span class="coin-row__info"><b>${esc(c.nickname ?? species.name)}</b><small>LV ${c.level} · HP ${Math.ceil(c.hp)}/${c.maxHp}${c.shaded ? ' · Shaded' : ''}</small></span>
              <button class="btn-small${active ? ' is-on' : ''}" type="button" data-pa="${active ? 'recall' : 'summon'}" data-uid="${c.uid}">${active ? 'RECALL' : 'SUMMON'}</button>
            </div>`;
        }).join('');

    return `
      ${tabs}
      <div class="book">
        <div class="book__list">${listHtml}</div>
        <div class="book__detail">
          <span class="panel__tag">${known ? `${RARITY_LABEL[species.rarity]} · ${TEMPER_LABEL[species.temper]}` : 'Unknown creature'}</span>
          <h3>${known ? esc(species.name) : '? ? ?'}</h3>
          <p class="book__lore">${known ? esc(species.lore) : 'Scan this creature with the ECHO Watch to add it to your book.'}</p>
          ${known ? `
            <div class="book__stats">
              <span>Base health <b>${species.hp}</b></span>
              <span>Speed <b>${species.speed}</b></span>
              <span>Attack <b>${species.attack}</b></span>
              <span>Capture ease <b>${species.captureEase >= 0 ? '+' : ''}${Math.round(species.captureEase * 100)}%</b></span>
              <span>Habitat <b>${esc(biomeName(species.biome))}</b></span>
              <span>Temper <b>${TEMPER_LABEL[species.temper]}</b></span>
            </div>` : ''}
          <h4 class="book__sub">Your coins (${coins.length})</h4>
          ${coinHtml}
          <p class="panel__note">Coins: Dormant (new) → Awake (summoned) → Radiant (mended at the Soul Repairer). Shaded captures start Fractured.</p>
        </div>
      </div>`;
  }

  // -------------------------------------------------------------------- Bench
  private renderBench(): string {
    const recipes = this.payload.recipes ?? [];
    const cards = recipes.map((r) => {
      const cost = Object.entries(r.cost).map(([id, qty]) => `<span class="cost">${esc(itemName(id))} ×${qty}</span>`).join('');
      const out = r.result ? `${esc(itemName(r.result.item))} ×${r.result.qty}` : '';
      return `
        <article class="recipe-card${r.canCraft ? ' is-ready' : ''}">
          <div class="recipe-card__glyph">${r.result ? GLYPHS[r.result.item] ?? '•' : '•'}</div>
          <div class="recipe-card__info">
            <h3>${esc(r.name)}</h3>
            <p>${esc(r.desc)}</p>
            <div class="recipe-card__cost">${cost}</div>
          </div>
          <div class="recipe-card__side">
            <span class="recipe-card__out">${out}</span>
            <span class="recipe-card__xp">+${r.xp} XP</span>
            <button class="btn-small" type="button" data-pa="craft" data-recipe="${r.id}" ${r.canCraft ? '' : 'disabled'}>CRAFT</button>
          </div>
        </article>`;
    }).join('');
    return `<p class="panel__note">Gather materials in the biomes. Crafted items go into your bag.</p><div class="recipe-list">${cards}</div>`;
  }

  // ----------------------------------------------------------------- Repairer
  private renderRepairer(): string {
    const p = this.payload;
    const captured = p.captured ?? [];
    const cost = p.repairCost ?? {};
    const owned = p.costOwned ?? {};
    const costText = Object.entries(cost).map(([id, qty]) =>
      `<span class="cost${(owned[id] ?? 0) >= qty ? ' is-ok' : ''}">${esc(itemName(id))} ${owned[id] ?? 0}/${qty}</span>`).join(' ');
    const rows = captured.length === 0
      ? `<p class="panel__note">You have no captured creatures yet. Capture one with an Echo Prism first.</p>`
      : captured.map((c) => {
          const species = speciesById(c.speciesId);
          const radiant = c.coin === 'radiant';
          return `
            <div class="coin-row">
              <span class="coin-badge" style="border-color:${COIN_COLORS[c.coin]};color:${COIN_COLORS[c.coin]}">${COIN_LABEL[c.coin]}</span>
              <span class="coin-row__info"><b>${esc(c.nickname ?? species?.name ?? c.speciesId)}</b><small>LV ${c.level} · HP ${Math.ceil(c.hp)}/${c.maxHp}${c.shaded ? ' · Shaded' : ''}</small></span>
              <button class="btn-small" type="button" data-pa="repair" data-uid="${c.uid}" ${radiant || !p.canRepair ? 'disabled' : ''}>${radiant ? 'RADIANT' : 'MEND'}</button>
            </div>`;
        }).join('');
    return `
      <p class="panel__note">The Soul Repairer mends one coin to <b>Radiant</b>, heals the creature and raises its health by 20%. Shaded coins must be mended here.</p>
      <div class="panel__costrow">Cost per mend: ${costText} ${p.canRepair ? '' : '<span class="cost is-bad">Not enough materials</span>'}</div>
      <div class="coin-list">${rows}</div>`;
  }

  // ------------------------------------------------------------------- Market
  private renderMarket(): string {
    const p = this.payload;
    const buy = p.buy ?? [];
    const sell = p.sell ?? [];
    const buyRows = buy.map((b) => {
      const def = ITEMS[b.item];
      return `
        <div class="market-row">
          <span class="market-row__glyph">${GLYPHS[b.item] ?? '•'}</span>
          <span class="market-row__info"><b>${esc(def?.name ?? b.item)}</b><small>You have ${b.owned}</small></span>
          <span class="market-row__price">${b.price} ✦</span>
          <button class="btn-small" type="button" data-pa="buy" data-item="${b.item}" ${(p.echoes ?? 0) >= b.price ? '' : 'disabled'}>BUY</button>
        </div>`;
    }).join('');
    const sellRows = sell.map((s) => `
        <div class="market-row">
          <span class="market-row__glyph">${GLYPHS[s.item] ?? '•'}</span>
          <span class="market-row__info"><b>${esc(itemName(s.item))}</b><small>You have ${s.owned}</small></span>
          <span class="market-row__price">${s.price} ✦</span>
          <button class="btn-small" type="button" data-pa="sell" data-item="${s.item}" ${s.owned > 0 ? '' : 'disabled'}>SELL 1</button>
        </div>`).join('');
    return `
      <div class="market__wallet">Your echoes: <b>${p.echoes ?? 0} ✦</b></div>
      <div class="market">
        <section><h3>Buy</h3>${buyRows || '<p class="panel__note">Nothing in stock.</p>'}</section>
        <section><h3>Sell resources</h3>${sellRows || '<p class="panel__note">You have nothing to sell.</p>'}</section>
      </div>`;
  }

  // ------------------------------------------------------------------- Travel
  private renderTravel(): string {
    const list = this.payload.biomeList ?? [];
    const cards = list.map((b) => {
      const current = b.id === this.payload.currentBiome;
      return `
        <article class="biome-card${current ? ' is-current' : ''}">
          <div class="biome-card__head">
            <span class="biome-card__tier">Biome 0${b.tier}</span>
            <h3>${esc(b.name)}</h3>
            <span class="biome-card__ep">${esc(b.epithet)}</span>
          </div>
          <p>${esc(b.desc)}</p>
          <div class="biome-card__foot">
            <span class="panel__tag">${b.visited ? 'Visited' : 'Not visited yet'}</span>
            <button class="btn-small" type="button" data-pa="travel" data-biome="${b.id}" ${current ? 'disabled' : ''}>${current ? 'YOU ARE HERE' : 'TRAVEL'}</button>
          </div>
        </article>`;
    }).join('');
    return `<p class="panel__note">The Waygate links all six biomes. Your companion returns to its coin when you travel. The world clock keeps running.</p><div class="biome-list">${cards}</div>`;
  }

  // ------------------------------------------------------------------- Quests
  private renderQuests(): string {
    const p = this.payload;
    const quests = p.quests ?? [];
    const rows = quests.map((q) => `
      <article class="quest-card${q.claimed ? ' is-claimed' : q.done ? ' is-done' : ''}">
        <div class="quest-card__head">
          <h3>${q.claimed ? '✓ ' : q.done ? '★ ' : ''}${esc(q.def.title)}</h3>
          <span class="quest-card__prog">${q.progress}/${q.def.goal}</span>
        </div>
        <p>${esc(q.def.desc)}</p>
        <div class="quest-card__bar"><i style="width:${(q.progress / q.def.goal) * 100}%"></i></div>
        <span class="quest-card__reward">Reward: ${q.def.xp} XP · ${q.def.echoes} ✦${q.def.item ? ` · ${itemName(q.def.item.id)} ×${q.def.item.qty}` : ''}${q.claimed ? ' · claimed' : q.done ? ' · ready' : ''}</span>
      </article>`).join('');
    const found = p.scriptures?.length ?? 0;
    return `
      <div class="quests__summary">
        <span>Level <b>${p.level ?? 1}</b></span>
        <span>XP <b>${p.xp ?? 0}/${p.xpNext ?? 100}</b></span>
        <span>Scriptures <b>${found}/${SCRIPTURES.length}</b></span>
      </div>
      <p class="panel__note">Quests finish on their own when you reach the goal, and rewards are added at once.</p>
      <div class="quest-list">${rows}</div>`;
  }

  // -------------------------------------------------------------------- Pause
  private renderPause(): string {
    const p = this.payload;
    return `
      <div class="pause">
        <p class="panel__note">${p.savedAt ? `Last saved: ${esc(p.savedAt)}` : 'Progress saves automatically every 12 seconds and at key moments.'}</p>
        <div class="pause__buttons">
          <button class="btn-panel btn-panel--primary" type="button" data-pa="close">RESUME</button>
          <button class="btn-panel" type="button" data-pa="save">SAVE NOW</button>
          <button class="btn-panel" type="button" data-pa="title">SAVE &amp; TITLE SCREEN</button>
        </div>
        <div class="pause__views">
          <span class="pause__views-label">VIEW</span>
          <button class="btn-panel${p.view === 'playing' ? ' is-on' : ''}" type="button" data-pa="view-3d" ${p.view === 'playing' ? 'disabled' : ''}>3D VIEW</button>
          <button class="btn-panel${p.view === 'ar' ? ' is-on' : ''}" type="button" data-pa="view-ar" title="${esc(p.viewArReason ?? 'AR view')}" ${p.view === 'ar' || !p.viewAr ? 'disabled' : ''}>AR VIEW</button>
          <button class="btn-panel${p.view === 'hand' ? ' is-on' : ''}" type="button" data-pa="view-hand" title="${esc(p.viewHandReason ?? 'Hand control')}" ${p.view === 'hand' || !p.viewHand ? 'disabled' : ''}>HAND CONTROL</button>
        </div>
        <p class="panel__note">AR view and hand control run the same live game as 3D view: creatures, scanning, bag, crafting, quests and saves all stay in sync. Your camera is used only while the mode is on.</p>
        <div class="pause__keys">
          <h3>Controls</h3>
          <p><b>Desktop:</b> WASD / arrows move · Shift sprint · Space jump · drag to look · wheel zoom · E interact · Q scan (hold) · R pulse · C capture · F summon / recall · 1–4 quick slot · G use item · V camera · B bag · N book · J quests · Esc pause.</p>
          <p><b>Touch:</b> joystick to move · drag the view to look · RUN / JUMP buttons · on-screen actions for SCAN, PULSE, CAPTURE, SUMMON, BAG, BOOK and USE.</p>
          <p><b>Hand control:</b> POINT at a creature to scan it · FIST walks forward · PINCH drags the view and a quick PINCH taps buttons, captures a scanned creature or interacts · hold PALM open for an echo pulse.</p>
        </div>
      </div>`;
  }
}

function stockOf(stack: Stack): string {
  return stack.item;
}

function biomeTier(id: string): number {
  return ['verdant', 'ember', 'frost', 'crystal', 'skyreach', 'ancient'].indexOf(id) + 1;
}

function biomeName(id: string): string {
  const names: Record<string, string> = {
    verdant: 'Verdant Wilds', ember: 'Emberlands', frost: 'Frostveil', crystal: 'Crystal Depths',
    skyreach: 'Skyreach', ancient: 'Ancient Expanse',
  };
  return names[id] ?? id;
}

/** Keep SpeciesDef referenced for callers that build payloads. */
export type { SpeciesDef };
export { SCRIPTURES_BY_ID };

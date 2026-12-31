import { ITEMS } from '../inventory/items';
import type { Stack } from '../core/SaveSystem';
import type { WatchSnapshot } from '../watch/Watch';

export type HudAction = 'menu' | 'interact' | 'pulse' | 'capture' | 'summon' | 'camera' | 'bag' | 'book' | 'quests' | 'use';

export interface HudHandlers {
  onAction: (action: HudAction) => void;
  onScanHold: (down: boolean) => void;
  onQuickSelect: (index: number) => void;
}

export interface HudQuest {
  title: string;
  desc: string;
  progress: number;
  goal: number;
  done: boolean;
}

export interface HudState {
  biome: string;
  epithet: string;
  weather: string;
  clock: string;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  level: number;
  xp: number;
  xpNext: number;
  echoes: number;
  quick: (Stack | null)[];
  quickIndex: number;
  quests: HudQuest[];
  companionName: string | null;
  summoning: boolean;
  watch: WatchSnapshot;
  interaction: string | null;
  prismCount: number;
}

const GLYPHS: Record<string, string> = Object.fromEntries(Object.values(ITEMS).map((i) => [i.id, i.glyph]));

/** In-game overlay for the full game: vitals, watch scanner, quests, quick belt and touch controls. */
export class Hud {
  readonly el: HTMLElement;
  private readonly q = <T extends HTMLElement>(sel: string): T => this.el.querySelector(sel) as T;

  private readonly areaName: HTMLElement;
  private readonly areaSub: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly echoesEl: HTMLElement;
  private readonly hpBar: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly stBar: HTMLElement;
  private readonly lvlEl: HTMLElement;
  private readonly xpBar: HTMLElement;
  private readonly questEl: HTMLElement;
  private readonly watchEl: HTMLElement;
  private readonly promptEl: HTMLButtonElement;
  private readonly promptText: HTMLElement;
  private readonly quickEl: HTMLElement;
  private readonly actionsEl: HTMLElement;
  private readonly toastsEl: HTMLElement;
  private readonly hintEl: HTMLElement;

  private last = {
    clock: '', echoes: -1, hp: -1, maxHp: -1, st: -1, maxSt: -1, lvl: -1, xp: -1, questKey: '', watchKey: '',
    prompt: null as string | null, quickKey: '', companionKey: '', prism: -1, area: '', weather: '',
  };

  constructor(root: HTMLElement, handlers: HudHandlers) {
    const el = document.createElement('div');
    el.className = 'hud';
    el.setAttribute('aria-label', 'Heads-up display');
    el.innerHTML = `
      <div class="hud__top">
        <div class="hud__area">
          <span class="hud__area-dot" aria-hidden="true"></span>
          <span class="hud__area-text">
            <strong data-area>VERDANT WILDS</strong>
            <small><span data-epithet>Biome 01</span> · <span data-weather>Clear</span></small>
          </span>
        </div>
        <div class="hud__topright">
          <span class="hud__pill hud__pill--echo" title="Echoes"><i>✦</i><b data-echoes>0</b></span>
          <span class="hud__pill hud__pill--time" title="World time"><i class="hud__clock-dot"></i><b data-clock>--:--</b></span>
          <button class="hud__icon-btn" type="button" data-action="camera" title="Switch camera (V)">CAM</button>
          <button class="hud__icon-btn" type="button" data-action="menu" title="Menu (Esc)">MENU</button>
        </div>
      </div>

      <div class="hud__vitals">
        <div class="hud__vital">
          <span class="hud__vital-label">HP</span>
          <span class="hud__vital-bar hud__vital-bar--hp"><i data-hp></i></span>
          <span class="hud__vital-num" data-hp-text>100</span>
        </div>
        <div class="hud__vital">
          <span class="hud__vital-label">ST</span>
          <span class="hud__vital-bar hud__vital-bar--st"><i data-st></i></span>
          <span class="hud__vital-num" data-lvl>LV 1</span>
        </div>
        <div class="hud__xp"><i data-xp></i></div>
      </div>

      <button class="hud__quest" type="button" data-action="quests" aria-label="Open quest log">
        <span class="hud__quest-tag">QUESTS</span>
        <span data-quests></span>
      </button>

      <div class="hud__watch" data-watch></div>
      <div class="hud__reticle" aria-hidden="true"></div>

      <button class="hud__prompt" type="button" data-action="interact" aria-label="Interact">
        <b>E</b><span data-prompt></span>
      </button>

      <div class="hud__toasts" data-toasts aria-live="polite"></div>

      <div class="hud__belt">
        <div class="hud__quick" data-quick aria-label="Quick belt"></div>
        <button class="hud__use" type="button" data-action="use" title="Use selected item (G)">USE</button>
      </div>

      <div class="hud__actions" aria-label="Actions">
        <button class="act act--scan" type="button" data-hold="scan"><b>SCAN</b><small>Q · hold</small></button>
        <button class="act" type="button" data-action="pulse"><b>PULSE</b><small>R · calm</small></button>
        <button class="act" type="button" data-action="capture"><b>CAPTURE</b><small>C · prism <span data-prism>0</span></small></button>
        <button class="act act--summon" type="button" data-action="summon"><b data-summon>SUMMON</b><small>F</small></button>
        <button class="act" type="button" data-action="bag"><b>BAG</b><small>B</small></button>
        <button class="act" type="button" data-action="book"><b>BOOK</b><small>N</small></button>
      </div>

      <div class="joy" aria-label="Movement joystick"><span class="joy__ring"></span><span class="joy__knob"></span></div>
      <button class="touch-btn touch-btn--jump" type="button" data-touch="jump">JUMP</button>
      <button class="touch-btn touch-btn--sprint" type="button" data-touch="sprint">RUN</button>

      <p class="hud__hint">WASD move · Shift sprint · Space jump · Drag look · E interact · Q scan · R pulse · C capture · F summon · B bag · N book · V camera</p>
    `;
    root.appendChild(el);
    this.el = el;

    this.areaName = this.q('[data-area]');
    this.areaSub = this.q('[data-epithet]');
    this.clockEl = this.q('[data-clock]');
    this.echoesEl = this.q('[data-echoes]');
    this.hpBar = this.q('[data-hp]');
    this.hpText = this.q('[data-hp-text]');
    this.stBar = this.q('[data-st]');
    this.lvlEl = this.q('[data-lvl]');
    this.xpBar = this.q('[data-xp]');
    this.questEl = this.q('[data-quests]');
    this.watchEl = this.q('[data-watch]');
    this.promptEl = this.q('[data-action="interact"]');
    this.promptText = this.q('[data-prompt]');
    this.quickEl = this.q('[data-quick]');
    this.actionsEl = this.q('.hud__actions');
    this.toastsEl = this.q('[data-toasts]');
    this.hintEl = this.q('.hud__hint');

    // Click actions.
    el.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => handlers.onAction(btn.dataset.action as HudAction));
    });

    // SCAN is a hold button on every device (and works as a tap to start on touch).
    const scanBtn = this.q<HTMLButtonElement>('[data-hold="scan"]');
    const scanDown = (e: Event): void => {
      e.preventDefault();
      handlers.onScanHold(true);
      scanBtn.classList.add('is-active');
    };
    const scanUp = (): void => {
      handlers.onScanHold(false);
      scanBtn.classList.remove('is-active');
    };
    scanBtn.addEventListener('pointerdown', scanDown);
    scanBtn.addEventListener('pointerup', scanUp);
    scanBtn.addEventListener('pointercancel', scanUp);
    scanBtn.addEventListener('pointerleave', scanUp);

    this.quickEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-quick-index]');
      if (btn) handlers.onQuickSelect(Number(btn.dataset.quickIndex));
    });
  }

  show(): void {
    this.el.classList.add('is-visible');
  }

  hide(): void {
    this.el.classList.remove('is-visible');
    this.el.querySelectorAll('.act.is-active, .hud__prompt.is-visible').forEach((b) => b.classList.remove('is-active', 'is-visible'));
  }

  /** Fade the keyboard hint after a while so it does not clutter the view. */
  fadeHint(): void {
    this.hintEl.classList.add('is-faded');
  }

  /** Show a short notification. Stacks up to four. */
  toast(message: string): void {
    const item = document.createElement('div');
    item.className = 'toast';
    item.textContent = message;
    this.toastsEl.appendChild(item);
    while (this.toastsEl.children.length > 4) this.toastsEl.firstElementChild?.remove();
    window.setTimeout(() => {
      item.classList.add('is-out');
      window.setTimeout(() => item.remove(), 320);
    }, 3400);
  }

  update(s: HudState): void {
    // Area and weather.
    if (this.last.area !== s.biome) {
      this.last.area = s.biome;
      this.areaName.textContent = s.biome.toUpperCase();
    }
    const areaKey = `${s.epithet}|${s.weather}`;
    if (this.last.weather !== areaKey) {
      this.last.weather = areaKey;
      this.areaSub.textContent = s.epithet;
      this.q('[data-weather]').textContent = s.weather;
    }
    if (this.last.clock !== s.clock) {
      this.last.clock = s.clock;
      this.clockEl.textContent = s.clock;
    }
    if (this.last.echoes !== s.echoes) {
      this.last.echoes = s.echoes;
      this.echoesEl.textContent = String(s.echoes);
    }

    const hp = Math.ceil(s.hp);
    if (this.last.hp !== hp || this.last.maxHp !== s.maxHp) {
      this.last.hp = hp; this.last.maxHp = s.maxHp;
      this.hpBar.style.width = `${Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100))}%`;
      this.hpText.textContent = `${hp}/${s.maxHp}`;
    }
    const st = Math.round(s.stamina);
    if (this.last.st !== st || this.last.maxSt !== s.maxStamina) {
      this.last.st = st; this.last.maxSt = s.maxStamina;
      this.stBar.style.width = `${Math.max(0, Math.min(100, (s.stamina / s.maxStamina) * 100))}%`;
    }
    if (this.last.lvl !== s.level) {
      this.last.lvl = s.level;
      this.lvlEl.textContent = `LV ${s.level}`;
    }
    const xpPct = Math.round((s.xp / Math.max(1, s.xpNext)) * 100);
    if (this.last.xp !== xpPct) {
      this.last.xp = xpPct;
      this.xpBar.style.width = `${Math.max(0, Math.min(100, xpPct))}%`;
    }

    // Quest tracker (first unclaimed quests).
    const questKey = s.quests.map((q) => `${q.title}:${q.progress}:${q.goal}:${q.done}`).join('|');
    if (questKey !== this.last.questKey) {
      this.last.questKey = questKey;
      this.questEl.innerHTML = s.quests.length === 0
        ? '<span class="hud__quest-all">All quests complete. Keep exploring!</span>'
        : s.quests.map((q) => `
            <span class="hud__quest-row${q.done ? ' is-done' : ''}">
              <span class="hud__quest-title">${q.done ? '✓ ' : ''}${escapeHtml(q.title)}</span>
              <span class="hud__quest-prog">${q.progress}/${q.goal}</span>
              <span class="hud__quest-bar"><i style="width:${(q.progress / q.goal) * 100}%"></i></span>
            </span>`).join('');
    }

    // Watch scanner card.
    const w = s.watch;
    const t = w.target;
    let watchKey: string;
    if (t) {
      watchKey = [t.name, t.scanned ? 1 : 0, t.scanned ? 1 : Math.round(w.scan * 100), Math.round(t.hp), Math.round(t.sanity), Math.round(t.chance * 100), w.scanning ? 1 : 0].join('|');
    } else {
      watchKey = w.scanning ? 'searching' : 'idle';
    }
    if (watchKey !== this.last.watchKey) {
      this.last.watchKey = watchKey;
      if (!t) {
        this.watchEl.innerHTML = `
          <span class="hud__watch-tag">ECHO WATCH</span>
          <p class="hud__watch-idle">${w.scanning ? 'Scanning… point the watch at a creature.' : 'Aim at a creature and hold SCAN to read it.'}</p>`;
        this.watchEl.classList.remove('is-target');
      } else {
        const hpPct = Math.round((t.hp / t.maxHp) * 100);
        const sanPct = Math.round((t.sanity / t.maxSanity) * 100);
        const chance = Math.round(t.chance * 100);
        this.watchEl.classList.add('is-target');
        if (!t.scanned) {
          this.watchEl.innerHTML = `
            <span class="hud__watch-tag">ECHO WATCH · UNKNOWN SIGNAL</span>
            <div class="hud__watch-head"><strong>Unidentified creature</strong><span>LV ${t.level}</span></div>
            <div class="hud__watch-scan"><i style="width:${Math.round(w.scan * 100)}%"></i></div>
            <p class="hud__watch-note">${w.scanning ? 'Scanning… keep it in view.' : 'Hold SCAN to identify this creature.'}</p>`;
        } else {
          this.watchEl.innerHTML = `
            <span class="hud__watch-tag">ECHO WATCH · ${t.shaded ? 'SHADED' : t.rarity.toUpperCase()}</span>
            <div class="hud__watch-head"><strong>${escapeHtml(t.name)}</strong><span>LV ${t.level}</span></div>
            <div class="hud__watch-stat"><span>Health</span><i class="is-hp" style="width:${hpPct}%"></i><b>${Math.ceil(t.hp)}/${t.maxHp}</b></div>
            <div class="hud__watch-stat"><span>Calm</span><i class="is-san" style="width:${sanPct}%"></i><b>${Math.ceil(t.sanity)}/${t.maxSanity}</b></div>
            <div class="hud__watch-foot">
              <span>Capture chance <b>${chance}%</b></span>
              <span class="hud__watch-ready${chance >= 60 ? ' is-good' : ''}">${w.scanning ? 'ready' : 'hold SCAN'}</span>
            </div>`;
        }
      }
    }

    // Interaction prompt.
    const prompt = s.interaction;
    if (prompt !== this.last.prompt) {
      this.last.prompt = prompt;
      if (prompt) {
        this.promptText.textContent = prompt;
        this.promptEl.classList.add('is-visible');
      } else {
        this.promptEl.classList.remove('is-visible');
      }
    }

    // Quick belt and summon label.
    const quickKey = `${s.quickIndex}|${s.quick.map((x) => (x ? `${x.item}x${x.qty}` : '-')).join(',')}`;
    if (quickKey !== this.last.quickKey) {
      this.last.quickKey = quickKey;
      this.quickEl.innerHTML = s.quick.map((stack, i) => {
        const def = stack ? ITEMS[stack.item] : undefined;
        return `
          <button class="quick${i === s.quickIndex ? ' is-active' : ''}" type="button" data-quick-index="${i}" title="${def ? escapeHtml(def.name) : 'Empty quick slot'}">
            <span class="quick__key">${i + 1}</span>
            <span class="quick__glyph">${def ? GLYPHS[stack!.item] ?? '•' : ''}</span>
            <span class="quick__qty">${stack ? stack.qty : ''}</span>
          </button>`;
      }).join('');
    }
    if (this.last.prism !== s.prismCount) {
      this.last.prism = s.prismCount;
      this.q('[data-prism]').textContent = String(s.prismCount);
    }
    const companionKey = `${s.companionName ?? ''}|${s.summoning ? 1 : 0}`;
    if (companionKey !== this.last.companionKey) {
      this.last.companionKey = companionKey;
      const label = this.q('[data-summon]');
      const btn = this.actionsEl.querySelector('[data-action="summon"]');
      label.textContent = s.companionName ? 'RECALL' : s.summoning ? 'OPENING…' : 'SUMMON';
      btn?.classList.toggle('is-on', Boolean(s.companionName));
    }
  }

  /** Keep the touch scan button pressed while the keyboard Q key is down. */
  setScanActive(active: boolean): void {
    const scanBtn = this.el.querySelector<HTMLButtonElement>('[data-hold="scan"]');
    scanBtn?.classList.toggle('is-active', active);
  }

  get element(): HTMLElement {
    return this.el;
  }

  get promptElement(): HTMLButtonElement {
    return this.promptEl;
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

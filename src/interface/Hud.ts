export interface HudHandlers {
  onMenu: () => void;
}

/** In-game overlay for the 3D preview: location, clock, Menu button and an honest preview note. */
export class Hud {
  private readonly el: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly dayEl: HTMLElement;
  private readonly noteEl: HTMLElement;
  private lastClock = '';

  constructor(root: HTMLElement, handlers: HudHandlers) {
    const el = document.createElement('div');
    el.className = 'hud';
    el.setAttribute('aria-label', 'Heads-up display');
    el.innerHTML = `
      <div class="hud__top">
        <div class="hud__chip hud__chip--area">
          <span class="hud__dot" aria-hidden="true"></span>
          <span class="hud__area-text">
            <strong>VERDANT WILDS</strong>
            <small>Biome 01 · Meadow of First Echo</small>
          </span>
        </div>
        <div class="hud__right">
          <div class="hud__chip hud__clock" aria-label="World time">
            <span class="hud__clock-dot" aria-hidden="true"></span>
            <span class="hud__clock-text"><span data-clock>--:--</span><span class="hud__day" data-day></span></span>
          </div>
          <button class="hud__btn" type="button" data-action="menu">MENU</button>
        </div>
      </div>
      <aside class="hud__note" aria-label="Preview note">
        <span class="hud__note-tag">PREVIEW BUILD</span>
        <p>
          <strong>Environment preview.</strong> Verdant Wilds and the Echo Gate are built.
          The player, creatures, watch, inventory and story (Milestones 2–10) are not built yet.
          Optional AR and hand tracking modes are on the title screen.
        </p>
        <button class="hud__note-close" type="button" data-action="dismiss" aria-label="Hide note">&times;</button>
      </aside>
    `;
    root.appendChild(el);

    this.el = el;
    this.clockEl = el.querySelector('[data-clock]') as HTMLElement;
    this.dayEl = el.querySelector('[data-day]') as HTMLElement;
    this.noteEl = el.querySelector('.hud__note') as HTMLElement;

    (el.querySelector('[data-action="menu"]') as HTMLButtonElement).addEventListener('click', () =>
      handlers.onMenu(),
    );
    (el.querySelector('[data-action="dismiss"]') as HTMLButtonElement).addEventListener('click', () => {
      this.noteEl.classList.add('is-hidden');
    });
  }

  show(): void {
    this.el.classList.add('is-visible');
  }

  hide(): void {
    this.el.classList.remove('is-visible');
  }

  /** `label` looks like "08:24 · Day 1". The day part is hidden on narrow screens by CSS. */
  setClock(label: string): void {
    if (label === this.lastClock) return;
    this.lastClock = label;
    const [time, day] = label.split(' · ');
    this.clockEl.textContent = time;
    this.dayEl.textContent = day ? ` · ${day}` : '';
  }
}

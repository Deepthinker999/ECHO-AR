import type { SupportResult } from '../ar/support';

export interface MainMenuHandlers {
  onPlay: () => void;
  onNewGame: () => void;
  onAr: () => void;
  onHand: () => void;
}

export type ModeKind = 'ar' | 'hand';

/** Title screen. Only working controls are shown. */
export class MainMenu {
  private readonly el: HTMLElement;
  private readonly modeButtons: Record<ModeKind, HTMLButtonElement>;
  private readonly modeSubs: Record<ModeKind, HTMLElement>;
  private readonly playLabel: HTMLElement;
  private readonly playSub: HTMLElement;
  private readonly newGameBtn: HTMLButtonElement;
  private readonly saveNote: HTMLElement;

  constructor(root: HTMLElement, handlers: MainMenuHandlers) {
    const el = document.createElement('section');
    el.className = 'menu';
    el.setAttribute('aria-label', 'Main menu');
    el.innerHTML = `
      <div class="menu__shade" aria-hidden="true"></div>
      <div class="menu__content">
        <div class="menu__sigil" aria-hidden="true">
          <span class="menu__orbit menu__orbit--outer"></span>
          <span class="menu__orbit menu__orbit--inner"></span>
          <span class="menu__coin"></span>
        </div>
        <p class="menu__eyebrow">The World Beyond Reality</p>
        <h1 class="menu__title">ECHO <span>AR</span></h1>
        <p class="menu__tagline">Step beyond the map. Scan the unknown. Carry a whole world inside your watch.</p>
        <div class="menu__actions">
          <div class="menu__primary-row">
            <button class="btn btn--primary" type="button" data-action="play">
              <span class="btn__label" data-play-label>PLAY</span>
              <span class="btn__sub" data-play-sub>Enter Verdant Wilds</span>
            </button>
            <button class="menu__new" type="button" data-action="new-game" hidden>NEW GAME</button>
          </div>
          <p class="menu__save-note" data-save-note hidden></p>
          <div class="menu__modes" aria-label="Optional modes">
            <button class="btn btn--mode" type="button" data-action="ar" disabled>
              <span class="btn__label">AR MODE</span>
              <span class="btn__sub" data-sub="ar">Checking support…</span>
            </button>
            <button class="btn btn--mode" type="button" data-action="hand" disabled>
              <span class="btn__label">HAND TRACKING</span>
              <span class="btn__sub" data-sub="hand">Checking support…</span>
            </button>
          </div>
        </div>
        <p class="menu__privacy">
          AR and hand tracking are optional and run the full game. PLAY never asks for camera access.
        </p>
        <ul class="menu__meta" aria-label="Game facts">
          <li>Single-player</li>
          <li>6 biomes · 18 creatures</li>
          <li>Milestones 1–11</li>
        </ul>
      </div>
      <p class="menu__footer">ECHO AR · An original open-world creature RPG · Runs in your browser</p>
    `;
    root.appendChild(el);
    this.el = el;

    (el.querySelector('[data-action="play"]') as HTMLButtonElement).addEventListener('click', () =>
      handlers.onPlay(),
    );
    this.playLabel = el.querySelector('[data-play-label]') as HTMLElement;
    this.playSub = el.querySelector('[data-play-sub]') as HTMLElement;
    this.newGameBtn = el.querySelector('[data-action="new-game"]') as HTMLButtonElement;
    this.saveNote = el.querySelector('[data-save-note]') as HTMLElement;
    this.newGameBtn.addEventListener('click', () => handlers.onNewGame());

    const arButton = el.querySelector('[data-action="ar"]') as HTMLButtonElement;
    const handButton = el.querySelector('[data-action="hand"]') as HTMLButtonElement;
    arButton.addEventListener('click', () => handlers.onAr());
    handButton.addEventListener('click', () => handlers.onHand());

    this.modeButtons = { ar: arButton, hand: handButton };
    this.modeSubs = {
      ar: el.querySelector('[data-sub="ar"]') as HTMLElement,
      hand: el.querySelector('[data-sub="hand"]') as HTMLElement,
    };
  }

  /** Enable or disable an optional mode button, based on the real device support. */
  setModeSupport(kind: ModeKind, result: SupportResult): void {
    const button = this.modeButtons[kind];
    const sub = this.modeSubs[kind];
    button.disabled = !result.supported;
    if (result.supported) {
      sub.textContent =
        kind === 'ar' ? 'Play the full game over your camera' : 'Play the full game with hand gestures';
    } else {
      sub.textContent = result.reason;
    }
  }

  /** Show CONTINUE and NEW GAME when a save exists on this device. */
  setSaveInfo(hasSave: boolean, level = 1, biome = 'Verdant Wilds', savedLabel = ''): void {
    this.playLabel.textContent = hasSave ? 'CONTINUE' : 'PLAY';
    this.playSub.textContent = hasSave ? `Level ${level} · ${biome}` : 'Enter Verdant Wilds';
    this.newGameBtn.hidden = !hasSave;
    this.saveNote.hidden = !hasSave;
    this.saveNote.textContent = hasSave ? `Saved journey found${savedLabel ? ` · ${savedLabel}` : ''}. PLAY continues it.` : '';
  }

  show(): void {
    this.el.classList.add('is-visible');
    this.el.removeAttribute('aria-hidden');
  }

  hide(): void {
    this.el.classList.remove('is-visible');
    this.el.setAttribute('aria-hidden', 'true');
  }
}

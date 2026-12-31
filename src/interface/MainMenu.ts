import type { SupportResult } from '../ar/support';

export interface MainMenuHandlers {
  onPlay: () => void;
  onAr: () => void;
  onHand: () => void;
}

export type ModeKind = 'ar' | 'hand';

/** Title screen. Only working controls are shown. */
export class MainMenu {
  private readonly el: HTMLElement;
  private readonly modeButtons: Record<ModeKind, HTMLButtonElement>;
  private readonly modeSubs: Record<ModeKind, HTMLElement>;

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
          <button class="btn btn--primary" type="button" data-action="play">
            <span class="btn__label">PLAY</span>
            <span class="btn__sub">Enter Verdant Wilds</span>
          </button>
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
          AR and hand tracking are optional. PLAY never asks for camera access.
        </p>
        <ul class="menu__meta" aria-label="Game facts">
          <li>Single-player</li>
          <li>Biome 01 · Verdant Wilds</li>
          <li>Preview build</li>
        </ul>
      </div>
      <p class="menu__footer">ECHO AR · An original open-world creature RPG · Runs in your browser</p>
    `;
    root.appendChild(el);
    this.el = el;

    (el.querySelector('[data-action="play"]') as HTMLButtonElement).addEventListener('click', () =>
      handlers.onPlay(),
    );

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
        kind === 'ar' ? 'Place the Echo Gate in your room' : 'Control the Echo Gate with your hand';
    } else {
      sub.textContent = result.reason;
    }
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

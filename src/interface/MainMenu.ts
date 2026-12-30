export interface MainMenuHandlers {
  onPlay: () => void;
}

/** Title screen. Only working controls are shown. */
export class MainMenu {
  private readonly el: HTMLElement;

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
        </div>
        <ul class="menu__meta" aria-label="Game facts">
          <li>Single-player</li>
          <li>Biome 01 · Verdant Wilds</li>
          <li>Milestone 1 preview</li>
        </ul>
      </div>
      <p class="menu__footer">ECHO AR · An original open-world creature RPG · Runs in your browser</p>
    `;
    root.appendChild(el);
    this.el = el;

    const playButton = el.querySelector('[data-action="play"]') as HTMLButtonElement;
    playButton.addEventListener('click', () => handlers.onPlay());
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

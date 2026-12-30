/** Full-screen fade layer used for loading and for menu <-> game transitions. */
export class ScreenFader {
  private readonly el: HTMLDivElement;
  private readonly labelEl: HTMLSpanElement;

  constructor(root: HTMLElement) {
    const el = document.createElement('div');
    el.className = 'fader';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="fader__inner">
        <span class="fader__ring"></span>
        <span class="fader__label"></span>
      </div>
    `;
    root.appendChild(el);

    this.el = el;
    this.labelEl = el.querySelector('.fader__label') as HTMLSpanElement;
  }

  setVisible(visible: boolean, label?: string): void {
    if (label !== undefined) this.labelEl.textContent = label;
    this.el.classList.toggle('is-visible', visible);
  }

  /** Fade in, run `mid` at full cover, then fade out. */
  async play(label: string, mid: () => void): Promise<void> {
    this.labelEl.textContent = label;
    this.el.classList.add('is-visible');
    await wait(360);
    mid();
    await wait(160);
    this.el.classList.remove('is-visible');
  }
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

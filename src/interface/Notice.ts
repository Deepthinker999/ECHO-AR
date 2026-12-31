/** Small dismissible message banner (for example, when a camera permission is denied). */
export class Notice {
  private readonly el: HTMLDivElement;
  private readonly textEl: HTMLParagraphElement;
  private timer = 0;

  constructor(root: HTMLElement) {
    const el = document.createElement('div');
    el.className = 'notice';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = `
      <p class="notice__text"></p>
      <button class="notice__close" type="button" aria-label="Close message">&times;</button>
    `;
    root.appendChild(el);

    this.el = el;
    this.textEl = el.querySelector('.notice__text') as HTMLParagraphElement;
    (el.querySelector('.notice__close') as HTMLButtonElement).addEventListener('click', () => this.hide());
  }

  show(message: string, ms = 7000): void {
    this.textEl.textContent = message;
    this.el.classList.add('is-visible');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), ms);
  }

  hide(): void {
    window.clearTimeout(this.timer);
    this.el.classList.remove('is-visible');
  }
}

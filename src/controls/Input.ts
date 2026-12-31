/**
 * All player input in one place: keyboard, mouse drag, wheel zoom, and touch
 * (left joystick, drag-to-look on the 3D view, jump and sprint buttons).
 * Touch is always the fallback; every action has an on-screen button.
 */

export type Action =
  | 'interact' | 'scan' | 'pulse' | 'capture' | 'summon' | 'camera' | 'bag' | 'book'
  | 'quests' | 'use' | 'jump' | 'sprint' | 'pause' | 'quick1' | 'quick2' | 'quick3' | 'quick4';

const KEY_ACTIONS: Record<string, Action> = {
  KeyE: 'interact',
  KeyQ: 'scan',
  KeyR: 'pulse',
  KeyC: 'capture',
  KeyF: 'summon',
  KeyV: 'camera',
  KeyB: 'bag',
  KeyN: 'book',
  KeyJ: 'quests',
  KeyG: 'use',
  Space: 'jump',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  Escape: 'pause',
  Digit1: 'quick1',
  Digit2: 'quick2',
  Digit3: 'quick3',
  Digit4: 'quick4',
};

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export interface LookDelta {
  dx: number;
  dy: number;
}

export class Input {
  private readonly keys = new Set<string>();
  private readonly edges = new Set<Action>();
  private readonly virtualHeld = new Set<Action>();

  private readonly joy = { x: 0, y: 0 };
  private joyPointer: number | null = null;
  private joyEl: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;

  private dragPointer: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private lookX = 0;
  private lookY = 0;
  private wheel = 0;

  private enabled = true;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const action = KEY_ACTIONS[e.code];
      if (action) {
        if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
        if (action === 'sprint') {
          this.keys.add(e.code);
          return;
        }
        if (action === 'jump') {
          if (!e.repeat) this.edges.add('jump');
          return;
        }
        if (action === 'pause') {
          if (!e.repeat) this.edges.add('pause');
          return;
        }
        if (e.repeat) return;
        this.edges.add(action);
        if (action === 'scan') this.virtualHeld.add('scan');
        return;
      }
      if (MOVE_KEYS.has(e.code) || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (e.code.startsWith('Arrow')) e.preventDefault();
        this.keys.add(e.code);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const action = KEY_ACTIONS[e.code];
      if (action === 'scan' && e.code === 'KeyQ') this.virtualHeld.delete('scan');
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.virtualHeld.delete('scan');
      this.virtualHeld.delete('sprint');
      this.joy.x = 0; this.joy.y = 0;
      this.joyPointer = null;
      this.dragPointer = null;
      this.updateKnob();
    });

    // Mouse / touch drag on the 3D view turns the camera.
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.dragPointer = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* not captured */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.dragPointer !== e.pointerId) return;
      this.lookX += e.clientX - this.lastX;
      this.lookY += e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    const endDrag = (e: PointerEvent): void => {
      if (this.dragPointer === e.pointerId) this.dragPointer = null;
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.wheel += e.deltaY;
    }, { passive: false });
  }

  /** Wire the joystick and touch buttons from the HUD. */
  bindTouch(root: HTMLElement): void {
    const joyEl = root.querySelector('.joy') as HTMLElement | null;
    const knob = root.querySelector('.joy__knob') as HTMLElement | null;
    this.joyEl = joyEl;
    this.joyKnob = knob;
    if (joyEl) {
      const update = (e: PointerEvent): void => {
        const rect = joyEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const radius = rect.width * 0.38;
        let dx = (e.clientX - cx) / radius;
        let dy = (e.clientY - cy) / radius;
        const len = Math.hypot(dx, dy);
        if (len > 1) { dx /= len; dy /= len; }
        this.joy.x = dx;
        this.joy.y = -dy;
        this.updateKnob();
      };
      joyEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.joyPointer = e.pointerId;
        try { joyEl.setPointerCapture(e.pointerId); } catch { /* not captured */ }
        update(e);
      });
      joyEl.addEventListener('pointermove', (e) => {
        if (this.joyPointer === e.pointerId) update(e);
      });
      const end = (e: PointerEvent): void => {
        if (this.joyPointer !== e.pointerId) return;
        this.joyPointer = null;
        this.joy.x = 0; this.joy.y = 0;
        this.updateKnob();
      };
      joyEl.addEventListener('pointerup', end);
      joyEl.addEventListener('pointercancel', end);
    }

    const buttons = root.querySelectorAll<HTMLElement>('[data-touch]');
    buttons.forEach((btn) => {
      const name = btn.dataset.touch as Action;
      if (name === 'jump') {
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.edges.add('jump'); });
      } else if (name === 'sprint') {
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.virtualHeld.add('sprint'); btn.classList.add('is-active'); });
        const off = (): void => { this.virtualHeld.delete('sprint'); btn.classList.remove('is-active'); };
        btn.addEventListener('pointerup', off);
        btn.addEventListener('pointercancel', off);
        btn.addEventListener('pointerleave', off);
      }
    });
  }

  private updateKnob(): void {
    if (this.joyKnob) {
      const x = this.joy.x * 34;
      const y = -this.joy.y * 34;
      this.joyKnob.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.lookX = 0; this.lookY = 0; this.wheel = 0;
      this.virtualHeld.delete('scan');
      this.virtualHeld.delete('sprint');
    }
  }

  /** Edge trigger for UI buttons and tests. */
  tap(action: Action): void {
    this.edges.add(action);
  }

  /** Hold state for UI buttons (scan and sprint are held, not tapped). */
  hold(action: Action, down: boolean): void {
    if (down) {
      if (!this.virtualHeld.has(action)) this.edges.add(action);
      this.virtualHeld.add(action);
    } else {
      this.virtualHeld.delete(action);
    }
  }

  consume(action: Action): boolean {
    if (!this.edges.has(action)) return false;
    this.edges.delete(action);
    return true;
  }

  isDown(action: Action): boolean {
    if (this.virtualHeld.has(action)) return true;
    if (action === 'scan') return false;
    if (action === 'sprint') return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    return false;
  }

  move(): { forward: number; strafe: number } {
    let forward = 0;
    let strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;
    forward += this.joy.y;
    strafe += this.joy.x;
    const len = Math.hypot(forward, strafe);
    if (len > 1) { forward /= len; strafe /= len; }
    return { forward, strafe };
  }

  consumeLook(): LookDelta {
    const d = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return d;
  }

  consumeZoom(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  clearEdges(): void {
    this.edges.clear();
  }

  /** Joystick position, for tests. */
  get joystick(): { x: number; y: number } {
    return { x: this.joy.x, y: this.joy.y };
  }

  get joystickElement(): HTMLElement | null {
    return this.joyEl;
  }
}

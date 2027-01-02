import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { classifyGesture, HAND_CONNECTIONS, type GestureName, type HandPoint } from './handGestures';

export interface HandModeCallbacks {
  /** EXIT button pressed. */
  onExit: () => void;
  /** Quick pinch released (tap at screen pixels), for HUD buttons, capture or interact. */
  onTap: (x: number, y: number) => void;
  /** Open palm held steady for HOLD_SECONDS. */
  onPulse: () => void;
}

/** A gesture must stay steady this long to count as a HOLD (palm = echo pulse). */
const HOLD_SECONDS = 0.9;
/** Pinch movement below this (normalized screen distance) counts as a tap, not a look drag. */
const TAP_MOVE_LIMIT = 0.055;
/** Camera look multiplier for pinch drags (screen pixels -> look pixels). */
const LOOK_SCALE = 1.6;

const DEFAULT_HINT = 'Show one hand to the camera.';

const GESTURE_LABELS: Record<GestureName, string> = {
  none: 'NO HAND',
  pinch: 'PINCH',
  palm: 'PALM',
  point: 'POINT',
  fist: 'FIST',
};

/**
 * Hand control for the full game.
 *
 * The front camera feed shows behind the transparent live game. One hand drives
 * the game through a cursor:
 * - POINT: aim the cursor (and the ECHO Watch) at a creature; keep pointing to scan it,
 * - FIST:  walk forward while the fist is held,
 * - PINCH: drag to turn the view; a quick pinch taps HUD/panel buttons, captures the
 *          scanned creature under the cursor, or interacts with a nearby station,
 * - PALM:  hold open for HOLD_SECONDS to send an echo pulse.
 *
 * Camera access is requested only inside `start()`, after the user selects this mode.
 */
export class HandMode {
  private readonly callbacks: HandModeCallbacks;
  private readonly assetBase: string;

  private readonly backEl: HTMLDivElement;
  private readonly video: HTMLVideoElement;
  private readonly cursorEl: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly frontEl: HTMLDivElement;
  private readonly gestureEl: HTMLElement;
  private readonly holdEl: HTMLElement;
  private readonly hintEl: HTMLElement;

  private stream: MediaStream | null = null;
  private landmarker: HandLandmarker | null = null;
  private active = false;

  private hand: readonly HandPoint[] | null = null;
  private gesture: GestureName = 'none';
  private holdTime = 0;
  private holdComplete = false;
  private elapsed = 0;

  private prevPinch: { x: number; y: number } | null = null;
  private pinchMoved = 0;
  private lastPinchPx: { x: number; y: number } | null = null;
  private lookX = 0;
  private lookY = 0;
  private aim: { x: number; y: number } | null = null;
  private cursorPx: { x: number; y: number } | null = null;

  private lastVideoTime = -1;
  private lastStamp = 0;

  private lastGestureLabel = '';
  private lastHoldPercent = -1;
  private lastHint = '';

  constructor(root: HTMLElement, callbacks: HandModeCallbacks) {
    this.callbacks = callbacks;
    this.assetBase = import.meta.env.BASE_URL;

    // Front camera feed (under the transparent game canvas).
    const back = document.createElement('div');
    back.className = 'hand-back';
    back.setAttribute('aria-hidden', 'true');
    back.innerHTML = '<video class="hand-back__video" muted playsinline autoplay></video>';
    root.appendChild(back);
    this.backEl = back;
    this.video = back.querySelector('video') as HTMLVideoElement;

    // Skeleton and cursor canvas (above the game canvas, below the HUD).
    const cursor = document.createElement('canvas');
    cursor.className = 'hand-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    root.appendChild(cursor);
    this.cursorEl = cursor;
    this.ctx = cursor.getContext('2d') as CanvasRenderingContext2D;

    // Compact status chip with the EXIT button.
    const front = document.createElement('div');
    front.className = 'hand-front';
    front.setAttribute('aria-label', 'Hand control');
    front.innerHTML = `
      <div class="mode-chip hand-chip">
        <div class="mode-chip__head">
          <span class="mode-chip__tag">HAND CONTROL</span>
          <button class="mode-chip__exit" type="button" data-action="exit-hand">EXIT</button>
        </div>
        <strong class="hand-front__gesture" data-gesture>NO HAND</strong>
        <span class="hand-front__hold" aria-hidden="true"><i data-hold></i></span>
        <p class="hand-front__hint" data-hand-hint>${DEFAULT_HINT}</p>
        <ul class="hand-front__legend">
          <li><b>POINT</b> aim &amp; scan</li>
          <li><b>FIST</b> walk forward</li>
          <li><b>PINCH</b> tap or turn view</li>
          <li><b>PALM</b> hold for pulse</li>
        </ul>
      </div>
    `;
    root.appendChild(front);
    this.frontEl = front;
    this.gestureEl = front.querySelector('[data-gesture]') as HTMLElement;
    this.holdEl = front.querySelector('[data-hold]') as HTMLElement;
    this.hintEl = front.querySelector('[data-hand-hint]') as HTMLElement;
    (front.querySelector('[data-action="exit-hand"]') as HTMLButtonElement).addEventListener('click', () => {
      this.callbacks.onExit();
    });
  }

  get isActive(): boolean {
    return this.active;
  }

  /**
   * Open the camera and load the hand landmark model.
   * Throws an Error with a user-facing message when the mode cannot start.
   */
  async start(): Promise<void> {
    if (this.active) return;
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      throw new Error('This browser cannot open a camera. You can play in standard 3D mode.');
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw new Error('Camera permission was denied. You can play in standard 3D mode.');
      }
      if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        throw new Error('No camera was found on this device. You can play in standard 3D mode.');
      }
      throw new Error('The camera could not be opened. You can play in standard 3D mode.');
    }

    this.stream = stream;
    this.video.srcObject = stream;
    this.backEl.classList.add('is-visible');
    this.frontEl.classList.add('is-visible');
    this.cursorEl.classList.add('is-visible');
    try {
      await this.video.play();
    } catch {
      // Muted inline video normally plays. If it does not, the first frame will start it.
    }

    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(`${this.assetBase}mediapipe/wasm`);
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: `${this.assetBase}models/hand_landmarker.task`,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    } catch {
      this.stop();
      throw new Error('The hand tracking model could not load. You can play in standard 3D mode.');
    }

    this.reset();
    this.active = true;
    this.showHint(DEFAULT_HINT);
  }

  /** Stop the camera and free the model. Keeps the DOM ready for the next entry. */
  stop(): void {
    this.active = false;

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    this.video.srcObject = null;

    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // The model may already be closed.
      }
      this.landmarker = null;
    }

    this.backEl.classList.remove('is-visible');
    this.frontEl.classList.remove('is-visible');
    this.cursorEl.classList.remove('is-visible');
    this.clearOverlay();
    this.reset();
    this.setGestureLabel(GESTURE_LABELS.none);
    this.setHold(0);
  }

  /** Call every frame before Game reads the hand state. */
  update(dt: number, nowMs: number): void {
    if (!this.active) return;
    this.elapsed += dt;

    // 1. Detect the hand on each new camera frame.
    const video = this.video;
    if (
      this.landmarker &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.currentTime !== this.lastVideoTime
    ) {
      this.lastVideoTime = video.currentTime;
      const stamp = Math.max(nowMs, this.lastStamp + 0.01);
      this.lastStamp = stamp;
      try {
        const result = this.landmarker.detectForVideo(video, stamp);
        this.hand = result.landmarks.length > 0 ? result.landmarks[0] : null;
      } catch {
        this.hand = null;
      }
    }

    // 2. Gesture state and hold timer. Leaving PINCH releases a tap.
    const classified = this.hand ? classifyGesture(this.hand) : null;
    const gesture: GestureName = classified ? classified.gesture : 'none';
    if (gesture !== this.gesture) {
      if (this.gesture === 'pinch') this.releasePinch();
      this.gesture = gesture;
      this.holdTime = 0;
      this.holdComplete = false;
      if (gesture === 'pinch') {
        this.prevPinch = null;
        this.pinchMoved = 0;
        this.lastPinchPx = null;
      }
    } else if (gesture !== 'none') {
      this.holdTime += dt;
    }
    const holdProgress = Math.min(1, this.holdTime / HOLD_SECONDS);
    const justCompleted = holdProgress >= 1 && !this.holdComplete;
    if (holdProgress < 1) this.holdComplete = false;
    if (justCompleted) {
      this.holdComplete = true;
      if (this.gesture === 'palm') this.callbacks.onPulse();
    }

    // 3. Overlay drawing, cursor, aim and pinch drag (mirrored front camera).
    const w = this.backEl.clientWidth;
    const h = this.backEl.clientHeight;
    const hand = this.hand;
    this.aim = null;
    this.cursorPx = null;

    if (w > 0 && h > 0) {
      const ctx = this.ctx;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.round(w * dpr);
      const ch = Math.round(h * dpr);
      if (this.cursorEl.width !== cw || this.cursorEl.height !== ch) {
        this.cursorEl.width = cw;
        this.cursorEl.height = ch;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (hand) {
        // Map video coordinates to the screen box, the same way `object-fit: cover` does.
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 480;
        const scale = Math.max(w / vw, h / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        const ox = (w - dw) / 2;
        const oy = (h - dh) / 2;
        const px = (p: HandPoint): { x: number; y: number } => ({ x: ox + (1 - p.x) * dw, y: oy + p.y * dh });

        const points = hand.map(px);

        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(110, 240, 255, 0.75)';
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          ctx.moveTo(points[a].x, points[a].y);
          ctx.lineTo(points[b].x, points[b].y);
        }
        ctx.stroke();

        ctx.fillStyle = 'rgba(205, 250, 255, 0.95)';
        for (const point of points) {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
          ctx.fill();
        }

        if (gesture === 'point') {
          this.cursorPx = points[8];
        } else if (gesture === 'pinch') {
          this.cursorPx = { x: (points[4].x + points[8].x) / 2, y: (points[4].y + points[8].y) / 2 };
        }

        if (this.cursorPx) {
          this.aim = {
            x: (this.cursorPx.x / w) * 2 - 1,
            y: -((this.cursorPx.y / h) * 2 - 1),
          };
        }

        if (gesture === 'pinch') {
          // Grabbing the view: move the hand to turn the camera.
          const midX = 1 - (hand[4].x + hand[8].x) / 2;
          const midY = (hand[4].y + hand[8].y) / 2;
          if (this.prevPinch) {
            const dx = midX - this.prevPinch.x;
            const dy = midY - this.prevPinch.y;
            this.pinchMoved += Math.hypot(dx, dy);
            this.lookX += dx * w * LOOK_SCALE;
            this.lookY += dy * h * LOOK_SCALE;
          }
          this.prevPinch = { x: midX, y: midY };
          if (this.cursorPx) this.lastPinchPx = { x: this.cursorPx.x, y: this.cursorPx.y };
        }
      }
    }

    if (gesture !== 'pinch') {
      this.prevPinch = null;
    }

    // 4. Cursor ring for POINT / PINCH.
    if (this.cursorPx && w > 0 && h > 0 && (gesture === 'point' || gesture === 'pinch')) {
      const ctx = this.ctx;
      const pulse = 1 + Math.sin(this.elapsed * 6) * 0.1;
      ctx.strokeStyle = gesture === 'pinch' ? 'rgba(255, 214, 110, 0.95)' : 'rgba(120, 240, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.cursorPx.x, this.cursorPx.y, (gesture === 'pinch' ? 18 : 13) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 5. UI text.
    if (hand) {
      this.setGestureLabel(GESTURE_LABELS[this.gesture]);
      this.setHold(holdProgress);
      if (this.gesture === 'point') {
        this.showHint('Point at a creature to scan it. Hold steady until the scan completes.');
      } else if (this.gesture === 'fist') {
        this.showHint('Walking forward. Drop your hand or open it to stop.');
      } else if (this.gesture === 'pinch') {
        this.showHint('Move your hand to turn the view. Let go quickly to tap.');
      } else if (this.gesture === 'palm') {
        this.showHint(
          holdProgress >= 1
            ? 'Echo pulse sent. Keep your palm open to charge another.'
            : 'Hold your palm open to send an echo pulse.',
        );
      } else {
        this.showHint('Make a point, fist, pinch or open palm.');
      }
    } else {
      this.setGestureLabel(GESTURE_LABELS.none);
      this.setHold(0);
      this.showHint(DEFAULT_HINT);
    }
  }

  /** Leave a pinch: a small movement is a tap; a large movement was a camera turn. */
  private releasePinch(): void {
    const px = this.lastPinchPx;
    const moved = this.pinchMoved;
    this.prevPinch = null;
    this.lastPinchPx = null;
    this.pinchMoved = 0;
    if (px && this.active && moved < TAP_MOVE_LIMIT) {
      this.callbacks.onTap(Math.round(px.x), Math.round(px.y));
    }
  }

  /** Camera look drag from the last frame (screen pixels); cleared after reading. */
  takeLook(): { dx: number; dy: number } {
    const out = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  /** POINT keeps the watch scanning while the finger stays up. */
  get scanHeld(): boolean {
    return this.active && this.gesture === 'point';
  }

  /** FIST walks the player forward. */
  get walkForward(): number {
    return this.active && this.gesture === 'fist' ? 1 : 0;
  }

  /** Aim point for the ECHO Watch (screen NDC), or null when no cursor is shown. */
  get aimNdc(): { x: number; y: number } | null {
    return this.aim;
  }

  private reset(): void {
    this.hand = null;
    this.gesture = 'none';
    this.holdTime = 0;
    this.holdComplete = false;
    this.elapsed = 0;
    this.prevPinch = null;
    this.pinchMoved = 0;
    this.lastPinchPx = null;
    this.lookX = 0;
    this.lookY = 0;
    this.aim = null;
    this.cursorPx = null;
    this.lastVideoTime = -1;
    this.lastStamp = 0;
  }

  private clearOverlay(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.cursorEl.width, this.cursorEl.height);
  }

  private setGestureLabel(label: string): void {
    if (label === this.lastGestureLabel) return;
    this.lastGestureLabel = label;
    this.gestureEl.textContent = label;
    this.gestureEl.dataset.gesture = label;
  }

  private setHold(progress: number): void {
    const percent = Math.round(progress * 100);
    if (percent === this.lastHoldPercent) return;
    this.lastHoldPercent = percent;
    this.holdEl.style.transform = `scaleX(${percent / 100})`;
  }

  private showHint(text: string): void {
    if (text === this.lastHint) return;
    this.lastHint = text;
    this.hintEl.textContent = text;
  }

  /** Read-only view of the interaction state, for the dev hook and tests. */
  get state(): {
    gesture: GestureName;
    hold: number;
    aiming: boolean;
    cursor: { x: number; y: number } | null;
    walking: boolean;
    scanHeld: boolean;
  } {
    return {
      gesture: this.gesture,
      hold: this.lastHoldPercent / 100,
      aiming: this.aim !== null,
      cursor: this.cursorPx ? { x: Math.round(this.cursorPx.x), y: Math.round(this.cursorPx.y) } : null,
      walking: this.walkForward > 0,
      scanHeld: this.scanHeld,
    };
  }
}

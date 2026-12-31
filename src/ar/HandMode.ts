import * as THREE from 'three';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { createEchoGateModel, type GateModel } from './gateModel';
import { classifyGesture, HAND_CONNECTIONS, type GestureName, type HandPoint } from './handGestures';

export interface HandModeCallbacks {
  onExit: () => void;
}

/** A gesture must stay steady this long to count as a HOLD. */
const HOLD_SECONDS = 0.9;

/** Model is about 4.9 units tall, so this makes it about 2.25 units tall in the scene. */
const GATE_SCALE = 0.46;

const DEFAULT_HINT = 'Show one hand to the camera.';

const GESTURE_LABELS: Record<GestureName, string> = {
  none: 'NO HAND',
  pinch: 'PINCH',
  palm: 'PALM',
  point: 'POINT',
};

/**
 * Optional hand tracking mode.
 *
 * The front camera feed is the background. A small 3D Echo Gate hologram floats
 * over it, and hand gestures steer the hologram:
 * - POINT aims at the gate (raycast highlight),
 * - PINCH and move rotates the gate,
 * - PALM held for HOLD_SECONDS fires an echo pulse,
 * - HOLD is any gesture kept steady for HOLD_SECONDS (shown as a progress bar).
 *
 * Camera access is requested only inside `start()`, after the user selects this mode.
 */
export class HandMode {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);

  private readonly callbacks: HandModeCallbacks;
  private readonly assetBase: string;

  private readonly backEl: HTMLDivElement;
  private readonly frontEl: HTMLDivElement;
  private readonly video: HTMLVideoElement;
  private readonly skeleton: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly gestureEl: HTMLElement;
  private readonly holdEl: HTMLElement;
  private readonly hintEl: HTMLElement;

  private readonly gateRoot = new THREE.Group();
  private readonly gate: GateModel;
  private readonly haloMaterial: THREE.MeshBasicMaterial;
  private readonly halo: THREE.Mesh;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private stream: MediaStream | null = null;
  private landmarker: HandLandmarker | null = null;
  private active = false;

  private hand: readonly HandPoint[] | null = null;
  private gesture: GestureName = 'none';
  private holdTime = 0;
  private holdComplete = false;
  private pulse = 0;
  private highlight = 0;
  private yaw = 0.3;
  private tilt = 0;
  private elapsed = 0;

  private prevPinch: { x: number; y: number } | null = null;
  private lastVideoTime = -1;
  private lastStamp = 0;

  private lastGestureLabel = '';
  private lastHoldPercent = -1;
  private lastHint = '';

  constructor(root: HTMLElement, callbacks: HandModeCallbacks) {
    this.callbacks = callbacks;
    this.assetBase = import.meta.env.BASE_URL;

    const back = document.createElement('div');
    back.className = 'hand-back';
    back.setAttribute('aria-hidden', 'true');
    back.innerHTML = `
      <video class="hand-back__video" muted playsinline autoplay></video>
      <canvas class="hand-back__skeleton"></canvas>
    `;
    root.appendChild(back);
    this.backEl = back;
    this.video = back.querySelector('video') as HTMLVideoElement;
    this.skeleton = back.querySelector('canvas') as HTMLCanvasElement;
    this.ctx = this.skeleton.getContext('2d') as CanvasRenderingContext2D;

    const front = document.createElement('div');
    front.className = 'hand-front';
    front.setAttribute('aria-label', 'Hand tracking controls');
    front.innerHTML = `
      <div class="hand-front__bar">
        <div class="hand-front__status">
          <span class="hand-front__tag">HAND TRACKING</span>
          <strong class="hand-front__gesture" data-gesture>NO HAND</strong>
          <span class="hand-front__hold" aria-hidden="true"><i data-hold></i></span>
        </div>
        <button class="hud__btn" type="button" data-action="exit-hand">EXIT</button>
      </div>
      <p class="hand-front__hint" data-hand-hint>${DEFAULT_HINT}</p>
      <ul class="hand-front__legend">
        <li><b>POINT</b> aim at the Echo Gate</li>
        <li><b>PINCH</b> move to rotate it</li>
        <li><b>PALM</b> hold to charge an echo pulse</li>
        <li><b>HOLD</b> keep a gesture steady for one second</li>
      </ul>
    `;
    root.appendChild(front);
    this.frontEl = front;
    this.gestureEl = front.querySelector('[data-gesture]') as HTMLElement;
    this.holdEl = front.querySelector('[data-hold]') as HTMLElement;
    this.hintEl = front.querySelector('[data-hand-hint]') as HTMLElement;
    (front.querySelector('[data-action="exit-hand"]') as HTMLButtonElement).addEventListener('click', () => {
      this.callbacks.onExit();
    });

    // Holo scene: lights, hologram pedestal, and the Echo Gate.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223038, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(1.5, 3, 4);
    this.scene.add(key);

    this.haloMaterial = new THREE.MeshBasicMaterial({
      color: 0x4fe6ff,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const haloGeometry = new THREE.RingGeometry(1.9, 2.08, 72);
    haloGeometry.rotateX(-Math.PI / 2);
    this.halo = new THREE.Mesh(haloGeometry, this.haloMaterial);
    this.scene.add(this.halo);

    this.gate = createEchoGateModel();
    this.gateRoot.add(this.gate.group);
    this.gateRoot.scale.setScalar(GATE_SCALE);
    this.scene.add(this.gateRoot);
  }

  /**
   * Open the camera and load the hand landmark model.
   * Throws an Error with a user-facing message when the mode cannot start.
   */
  async start(): Promise<void> {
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
    this.clearOverlay();
    this.reset();
    this.setGestureLabel(GESTURE_LABELS.none);
    this.setHold(0);
  }

  /** Fit the camera so the wide gate stays in view on portrait and landscape screens. */
  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfWidthNeeded = 2.5; // gate half width (4.8 * 0.46) plus a small margin
    const distance = Math.max(5.0, halfWidthNeeded / (Math.tan(halfFov) * Math.max(aspect, 0.2)));
    this.camera.position.set(0, 0.25 + distance * 0.02, distance);
    this.camera.lookAt(0, 0.1, 0);
  }

  /** Call every frame while the hand tracking mode is active. */
  update(dt: number, nowMs: number): void {
    if (!this.active) return;
    this.elapsed += dt;

    // 1. Detect hands on each new camera frame.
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

    // 2. Gesture state and hold timer.
    const classified = this.hand ? classifyGesture(this.hand) : null;
    const gesture: GestureName = classified ? classified.gesture : 'none';
    if (gesture !== this.gesture) {
      this.gesture = gesture;
      this.holdTime = 0;
      this.holdComplete = false;
    } else if (gesture !== 'none') {
      this.holdTime += dt;
    }
    const holdProgress = Math.min(1, this.holdTime / HOLD_SECONDS);
    const justCompleted = holdProgress >= 1 && !this.holdComplete;
    if (holdProgress < 1) this.holdComplete = false;
    if (justCompleted) {
      this.holdComplete = true;
      if (this.gesture === 'palm') this.pulse = 1;
    }
    this.pulse = Math.max(0, this.pulse - dt * 0.5);

    // 3. Overlay drawing and pointer math (mirrored front camera).
    const w = this.backEl.clientWidth;
    const h = this.backEl.clientHeight;
    const hand = this.hand;
    let aimX = 0;
    let aimY = 0;
    let hasAim = false;

    if (w > 0 && h > 0) {
      const ctx = this.ctx;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.round(w * dpr);
      const ch = Math.round(h * dpr);
      if (this.skeleton.width !== cw || this.skeleton.height !== ch) {
        this.skeleton.width = cw;
        this.skeleton.height = ch;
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
        ctx.strokeStyle = 'rgba(110, 240, 255, 0.8)';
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
          hasAim = true;
          aimX = points[8].x;
          aimY = points[8].y;
        }

        if (gesture === 'pinch') {
          // Rotate the gate by moving the pinch point. Mirrored x so it follows the hand.
          const midX = 1 - (hand[4].x + hand[8].x) / 2;
          const midY = (hand[4].y + hand[8].y) / 2;
          if (this.prevPinch) {
            this.yaw += (midX - this.prevPinch.x) * 5.0;
            this.tilt = Math.max(-0.45, Math.min(0.45, this.tilt + (midY - this.prevPinch.y) * 3.0));
          }
          this.prevPinch = { x: midX, y: midY };
        }
      }
    }

    if (gesture !== 'pinch') {
      this.prevPinch = null;
      this.tilt += (0 - this.tilt) * Math.min(1, dt * 3);
    }

    // 4. POINT aim: raycast from the camera through the index fingertip.
    let hover = false;
    if (hasAim && w > 0 && h > 0) {
      this.pointerNdc.set((aimX / w) * 2 - 1, -((aimY / h) * 2 - 1));
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      hover = this.raycaster.intersectObject(this.gate.group, true).length > 0;
    }

    // 5. Scene animation.
    const energy = Math.max(this.pulse, this.gesture === 'palm' ? holdProgress * 0.6 : 0);
    this.highlight += ((hover ? 1 : 0) - this.highlight) * Math.min(1, dt * 8);

    this.gateRoot.position.y = -1.05 + Math.sin(this.elapsed * 0.6) * 0.03;
    this.gateRoot.rotation.set(this.tilt, this.yaw, 0);
    this.gate.update(this.elapsed, energy, this.highlight);

    this.halo.position.y = this.gateRoot.position.y + 0.005;
    this.halo.scale.setScalar(0.9 + energy * 0.35 + Math.sin(this.elapsed * 2) * 0.02);
    this.haloMaterial.opacity = 0.24 + energy * 0.35 + this.highlight * 0.15;

    // 6. Draw the aim cursor on the overlay.
    if (this.active && hasAim && w > 0 && h > 0) {
      const ctx = this.ctx;
      const pulse = 1 + Math.sin(this.elapsed * 6) * 0.12;
      ctx.strokeStyle = hover ? 'rgba(255, 214, 110, 0.95)' : 'rgba(120, 240, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(aimX, aimY, (hover ? 20 : 13) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 7. UI text.
    if (hand) {
      this.setGestureLabel(GESTURE_LABELS[this.gesture]);
      this.setHold(holdProgress);
      if (this.gesture === 'pinch') {
        this.showHint('Move your hand left, right, up or down to turn the Echo Gate.');
      } else if (this.gesture === 'palm') {
        this.showHint(
          holdProgress >= 1
            ? 'Echo pulse sent. Keep your palm open to charge another.'
            : 'Hold your palm open to charge an echo pulse.',
        );
      } else if (this.gesture === 'point') {
        this.showHint(
          hover
            ? 'The Echo Gate is listening. Open your palm and hold to send an echo pulse.'
            : 'Aim your index finger at the Echo Gate.',
        );
      } else {
        this.showHint('Make a point, pinch, or open-palm gesture.');
      }
    } else {
      this.setGestureLabel(GESTURE_LABELS.none);
      this.setHold(0);
      this.showHint(DEFAULT_HINT);
    }
  }

  private reset(): void {
    this.hand = null;
    this.gesture = 'none';
    this.holdTime = 0;
    this.holdComplete = false;
    this.pulse = 0;
    this.highlight = 0;
    this.yaw = 0.3;
    this.tilt = 0;
    this.elapsed = 0;
    this.prevPinch = null;
    this.lastVideoTime = -1;
    this.lastStamp = 0;
  }

  private clearOverlay(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.skeleton.width, this.skeleton.height);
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
  get state(): { gesture: GestureName; hovering: boolean; hold: number } {
    return { gesture: this.gesture, hovering: this.highlight > 0.5, hold: this.lastHoldPercent / 100 };
  }
}

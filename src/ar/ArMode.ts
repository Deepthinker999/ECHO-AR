import * as THREE from 'three';

export type ArEndReason = 'exit' | 'error';
export type ArKind = 'xr' | 'camera';

export interface ArCallbacks {
  /** The AR view stopped (EXIT button, system end, or an error). */
  onEnd: (reason: ArEndReason, message?: string) => void;
  /** A screen tap that did not hit a button (XR select), for capture/interact. */
  onTap: (x: number | null, y: number | null) => void;
}

function errorName(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    return String((error as { name?: unknown }).name ?? '');
  }
  return '';
}

/**
 * AR view for the full game. It only supplies the camera background and the
 * XR session; the live game world (creatures, watch, HUD, panels) is drawn by
 * Game over it.
 *
 * Two ways to run:
 * - xr:     WebXR `immersive-ar` (Android Chrome + ARCore). The live world is drawn
 *           over the real camera with a transparent canvas, and the HUD/panels are
 *           part of the DOM overlay. Taps on empty space arrive as `select`.
 * - camera: rear camera video behind a transparent canvas on any device with a
 *           camera (iOS Safari, desktop). This is the fallback when WebXR AR is missing.
 *
 * Camera and AR permission are requested only inside `start()`, after the user
 * picks the AR button.
 */
export class ArMode {
  private readonly host: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly callbacks: ArCallbacks;
  private readonly overlay: HTMLDivElement;
  private readonly hintEl: HTMLElement;
  private readonly camEl: HTMLDivElement;
  private readonly video: HTMLVideoElement;

  private session: XRSession | null = null;
  private stream: MediaStream | null = null;
  private _kind: ArKind | null = null;
  private running = false;

  constructor(host: HTMLElement, renderer: THREE.WebGLRenderer, callbacks: ArCallbacks) {
    this.host = host;
    this.renderer = renderer;
    this.callbacks = callbacks;

    // Rear camera layer for the camera AR view (sits under the transparent 3D canvas).
    const cam = document.createElement('div');
    cam.className = 'ar-cam';
    cam.setAttribute('aria-hidden', 'true');
    cam.innerHTML = '<video class="ar-cam__video" muted playsinline autoplay></video>';
    host.appendChild(cam);
    this.camEl = cam;
    this.video = cam.querySelector('video') as HTMLVideoElement;

    // Compact chip with the EXIT button. It stays inside the HUD safe area.
    const overlay = document.createElement('div');
    overlay.className = 'ar-overlay mode-chip';
    overlay.setAttribute('aria-label', 'AR view controls');
    overlay.innerHTML = `
      <div class="mode-chip__head">
        <span class="mode-chip__tag">AR VIEW</span>
        <button class="mode-chip__exit" type="button" data-action="exit-ar">EXIT</button>
      </div>
      <p class="mode-chip__hint" data-ar-hint>Starting AR view…</p>
    `;
    host.appendChild(overlay);
    this.overlay = overlay;
    this.hintEl = overlay.querySelector('[data-ar-hint]') as HTMLElement;
    (overlay.querySelector('[data-action="exit-ar"]') as HTMLButtonElement).addEventListener('click', () => {
      void this.stop();
    });
  }

  get kind(): ArKind | null {
    return this._kind;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /**
   * Start the AR view: WebXR AR when available, else the camera AR view.
   * Throws an Error with a user-facing message when neither can start.
   * Called directly from the click, so the browser still sees the user gesture.
   */
  async start(): Promise<ArKind> {
    if (this.running) return this._kind ?? 'camera';

    this.overlay.classList.add('is-active');
    this.setHint('Starting AR view…');

    const xr = navigator.xr as XRSystem | undefined;
    if (xr) {
      let xrAvailable = false;
      try {
        xrAvailable = await xr.isSessionSupported('immersive-ar');
      } catch {
        xrAvailable = false;
      }
      if (xrAvailable) {
        try {
          await this.startXr(xr);
          this._kind = 'xr';
          this.running = true;
          this.setHint(
            'AR view active. The live world is around you. Move with the joystick or WASD. Tap the screen to interact. Press EXIT to return to 3D.',
          );
          return 'xr';
        } catch (error) {
          const name = errorName(error);
          await this.closeXr();
          if (name === 'NotAllowedError' || name === 'SecurityError') {
            this.resetUi();
            throw new Error('AR permission was denied. You can play in standard 3D mode.');
          }
          // WebXR AR is not usable here: fall through to the camera AR view.
        }
      }
    }

    await this.startCamera();
    this._kind = 'camera';
    this.running = true;
    this.setHint(
      'Camera AR view. Move with the joystick or WASD. Drag the view to look. Press EXIT to return to 3D.',
    );
    return 'camera';
  }

  /** End the AR view (EXIT button, mode switch, or leaving the game). Safe to call more than once. */
  async stop(): Promise<void> {
    if (!this.running) return;
    const session = this.session;
    if (session) {
      try {
        await session.end();
      } catch {
        this.finish('exit');
      }
      return;
    }
    this.finish('exit');
  }

  private async startXr(xr: XRSystem): Promise<void> {
    // Called before any await, so the browser still counts this as the user gesture.
    const session = await xr.requestSession('immersive-ar', {
      requiredFeatures: ['dom-overlay'],
      optionalFeatures: [],
      domOverlay: { root: this.host },
    });
    try {
      this.renderer.xr.enabled = true;
      this.renderer.xr.setReferenceSpaceType('local');
      await this.renderer.xr.setSession(session);
      // Make sure the session has a local reference space before the first frame.
      if (!this.renderer.xr.getReferenceSpace()) await session.requestReferenceSpace('local');
      this.session = session;
      session.addEventListener('end', this.onSessionEnd);
      session.addEventListener('select', this.onSelect);
    } catch (error) {
      session.removeEventListener('end', this.onSessionEnd);
      session.removeEventListener('select', this.onSelect);
      try {
        await session.end();
      } catch {
        // The session may already be gone.
      }
      throw error;
    }
  }

  private async closeXr(): Promise<void> {
    const session = this.session;
    this.session = null;
    if (session) {
      session.removeEventListener('end', this.onSessionEnd);
      session.removeEventListener('select', this.onSelect);
      try {
        await session.end();
      } catch {
        // The session may already be gone.
      }
    }
    this.renderer.xr.enabled = false;
  }

  private async startCamera(): Promise<void> {
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      this.resetUi();
      throw new Error('This browser cannot open a camera or run WebXR AR. You can play in standard 3D mode.');
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch (error) {
      this.resetUi();
      const name = errorName(error);
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw new Error('Camera permission was denied. You can play in standard 3D mode.');
      }
      if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        throw new Error('No camera was found on this device. You can play in standard 3D mode.');
      }
      throw new Error('The AR camera could not be opened. You can play in standard 3D mode.');
    }

    this.stream = stream;
    this.video.srcObject = stream;
    this.camEl.classList.add('is-visible');
    try {
      await this.video.play();
    } catch {
      // Muted inline video normally plays. If it does not, the first frame starts it.
    }
    stream.getVideoTracks()[0]?.addEventListener('ended', this.onCameraEnded);
  }

  private readonly onSelect = (): void => {
    if (!this.running || this._kind !== 'xr') return;
    this.callbacks.onTap(null, null);
  };

  private readonly onSessionEnd = (): void => {
    this.finish('exit');
  };

  private readonly onCameraEnded = (): void => {
    if (this.running && this._kind === 'camera') this.finish('error');
  };

  private finish(reason: ArEndReason): void {
    if (!this.running) return;
    this.running = false;

    const session = this.session;
    this.session = null;
    if (session) {
      session.removeEventListener('end', this.onSessionEnd);
      session.removeEventListener('select', this.onSelect);
    }
    this.renderer.xr.enabled = false;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.removeEventListener('ended', this.onCameraEnded);
        track.stop();
      }
      this.stream = null;
    }
    this.video.srcObject = null;
    this.camEl.classList.remove('is-visible');
    this._kind = null;
    this.resetUi();

    const message =
      reason === 'error'
        ? 'The AR camera stopped. You are back in standard 3D mode.'
        : undefined;
    this.callbacks.onEnd(reason, message);
  }

  private resetUi(): void {
    this.overlay.classList.remove('is-active');
  }

  private setHint(text: string): void {
    this.hintEl.textContent = text;
  }
}

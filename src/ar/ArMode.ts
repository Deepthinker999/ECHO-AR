import * as THREE from 'three';
import { createEchoGateModel, type GateModel } from './gateModel';

export type ArEndReason = 'exit' | 'error';

export interface ArModeCallbacks {
  onEnd: (reason: ArEndReason, message?: string) => void;
}

/** The model is about 4.9 units tall, so this makes a diorama about 0.66 m tall. */
const GATE_SCALE = 0.135;

function describeStartError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'AR permission was denied. You can play in standard 3D mode.';
  }
  if (name === 'NotSupportedError') {
    return 'This device cannot start an AR session. You can play in standard 3D mode.';
  }
  return 'AR could not start on this device. You can play in standard 3D mode.';
}

/**
 * Optional WebXR AR mode. The camera and AR permission are requested only when
 * `start()` runs (after the user picks AR MODE on the title screen).
 *
 * Flow: find real surfaces with WebXR hit-test, show a reticle, place the Echo
 * Gate on tap, and return to the standard 3D view when the session ends.
 */
export class ArMode {
  readonly scene = new THREE.Scene();
  /** Placeholder camera. WebXR supplies the real camera while the session runs. */
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);

  private readonly renderer: THREE.WebGLRenderer;
  private readonly callbacks: ArModeCallbacks;
  private readonly overlay: HTMLDivElement;
  private readonly hintEl: HTMLElement;
  private readonly gate: GateModel;
  private readonly placedRoot = new THREE.Group();
  private readonly reticle: THREE.Mesh;
  private readonly reticleMaterial: THREE.MeshBasicMaterial;

  private session: XRSession | null = null;
  private hitTestSource: XRHitTestSource | null = null;
  private referenceSpace: XRReferenceSpace | null = null;

  private running = false;
  private placed = false;
  private elapsed = 0;
  private energy = 0;
  private grow = 0;
  private endReason: ArEndReason = 'exit';

  private readonly tmpPosition = new THREE.Vector3();
  private readonly tmpQuaternion = new THREE.Quaternion();

  constructor(root: HTMLElement, renderer: THREE.WebGLRenderer, callbacks: ArModeCallbacks) {
    this.renderer = renderer;
    this.callbacks = callbacks;

    const overlay = document.createElement('div');
    overlay.className = 'ar-overlay';
    overlay.setAttribute('aria-label', 'AR mode controls');
    overlay.innerHTML = `
      <div class="ar-overlay__bar">
        <span class="ar-overlay__tag">AR MODE</span>
        <button class="hud__btn" type="button" data-action="exit-ar">EXIT AR</button>
      </div>
      <p class="ar-overlay__hint" data-ar-hint>
        Move your phone slowly to find a surface. Then tap the screen to place the Echo Gate.
      </p>
    `;
    root.appendChild(overlay);
    this.overlay = overlay;
    this.hintEl = overlay.querySelector('[data-ar-hint]') as HTMLElement;
    (overlay.querySelector('[data-action="exit-ar"]') as HTMLButtonElement).addEventListener('click', () => {
      void this.stop();
    });

    // Lights tuned for the transparent AR view.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x2a3038, 1.2));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(1.5, 3, 2);
    this.scene.add(key);

    this.gate = createEchoGateModel();
    this.placedRoot.visible = false;
    this.placedRoot.scale.setScalar(GATE_SCALE);
    this.placedRoot.add(this.gate.group);
    this.scene.add(this.placedRoot);

    this.reticleMaterial = new THREE.MeshBasicMaterial({
      color: 0x6ff2ff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const reticleGeometry = new THREE.RingGeometry(0.1, 0.13, 40);
    reticleGeometry.rotateX(-Math.PI / 2);
    this.reticle = new THREE.Mesh(reticleGeometry, this.reticleMaterial);
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
    this.scene.add(this.reticle);
  }

  /**
   * Request the AR session and set up hit-testing.
   * Throws an Error with a user-facing message when AR cannot start.
   */
  async start(): Promise<void> {
    const xr = navigator.xr as XRSystem | undefined;
    if (!xr) throw new Error('WebXR is not available in this browser. You can play in standard 3D mode.');

    this.overlay.classList.add('is-active');

    let session: XRSession;
    try {
      session = await xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay'],
        domOverlay: { root: this.overlay },
      });
    } catch (error) {
      this.overlay.classList.remove('is-active');
      throw new Error(describeStartError(error));
    }

    try {
      this.renderer.xr.enabled = true;
      this.renderer.xr.setReferenceSpaceType('local');
      await this.renderer.xr.setSession(session);

      const viewerSpace = await session.requestReferenceSpace('viewer');
      const requestHitTest = session.requestHitTestSource;
      if (typeof requestHitTest !== 'function') throw new Error('Hit test is not supported.');
      const source = await requestHitTest.call(session, { space: viewerSpace });
      if (!source) throw new Error('Hit test is not supported.');
      const referenceSpace = this.renderer.xr.getReferenceSpace();
      if (!referenceSpace) throw new Error('No AR reference space.');

      this.session = session;
      this.hitTestSource = source;
      this.referenceSpace = referenceSpace;
      this.endReason = 'exit';
      this.placed = false;
      this.grow = 0;
      this.energy = 0;
      this.elapsed = 0;
      this.placedRoot.visible = false;
      this.reticle.visible = false;
      this.hintEl.textContent =
        'Move your phone slowly to find a surface. Then tap the screen to place the Echo Gate.';

      session.addEventListener('select', this.onSelect);
      session.addEventListener('end', this.onSessionEnd);
      this.running = true;
    } catch (error) {
      session.removeEventListener('end', this.onSessionEnd);
      try {
        await session.end();
      } catch {
        // The session may already be gone.
      }
      this.overlay.classList.remove('is-active');
      const message =
        error instanceof Error && error.message === 'Hit test is not supported.'
          ? 'This device cannot find surfaces for AR. You can play in standard 3D mode.'
          : 'AR could not start on this device. You can play in standard 3D mode.';
      throw new Error(message);
    }
  }

  /** Call every animation frame while the AR session is active. */
  update(dt: number, frame?: XRFrame): void {
    if (!this.running) return;
    this.elapsed += dt;

    if (frame && this.hitTestSource && this.referenceSpace) {
      try {
        const results = frame.getHitTestResults(this.hitTestSource);
        const pose = results.length > 0 ? results[0].getPose(this.referenceSpace) : undefined;
        if (pose) {
          this.reticle.visible = true;
          this.reticle.matrix.fromArray(pose.transform.matrix);
        } else {
          this.reticle.visible = false;
        }
      } catch {
        this.endReason = 'error';
        void this.stop();
        return;
      }
    }

    this.energy = Math.max(0, this.energy - dt * 0.9);
    this.reticleMaterial.opacity = 0.7 + Math.sin(this.elapsed * 4) * 0.2;

    if (this.placedRoot.visible) {
      // Short pop-in when the gate is placed or moved.
      this.grow = Math.min(1, this.grow + dt / 0.32);
      const eased = 1 - Math.pow(1 - this.grow, 3);
      this.placedRoot.scale.setScalar(GATE_SCALE * (0.25 + 0.75 * eased));
    }

    this.gate.update(this.elapsed, this.energy, 0);
  }

  /** End the AR session. Safe to call more than once. */
  async stop(): Promise<void> {
    const session = this.session;
    if (!session) return;
    try {
      await session.end();
    } catch {
      this.finish();
    }
  }

  private readonly onSelect = (): void => {
    if (!this.running || !this.reticle.visible) return;

    this.tmpPosition.setFromMatrixPosition(this.reticle.matrix);
    this.tmpQuaternion.setFromRotationMatrix(this.reticle.matrix);
    this.placedRoot.position.copy(this.tmpPosition);
    this.placedRoot.quaternion.copy(this.tmpQuaternion);
    this.placedRoot.visible = true;
    this.grow = 0;
    this.energy = 1;

    if (!this.placed) {
      this.placed = true;
      this.hintEl.textContent = 'Echo Gate placed. Tap again to move it, or press EXIT AR to return to 3D.';
    }
  };

  private readonly onSessionEnd = (): void => {
    this.finish();
  };

  private finish(): void {
    if (!this.running) return;
    this.running = false;

    const session = this.session;
    this.session = null;
    session?.removeEventListener('select', this.onSelect);
    session?.removeEventListener('end', this.onSessionEnd);

    const source = this.hitTestSource;
    this.hitTestSource = null;
    if (source) {
      try {
        source.cancel();
      } catch {
        // The hit test source is already gone with the session.
      }
    }
    this.referenceSpace = null;

    this.reticle.visible = false;
    this.placedRoot.visible = false;
    this.overlay.classList.remove('is-active');

    const reason = this.endReason;
    const message =
      reason === 'error' ? 'The AR session stopped with an error. You are back in standard 3D mode.' : undefined;
    this.callbacks.onEnd(reason, message);
  }
}

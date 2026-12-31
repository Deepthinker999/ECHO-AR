import * as THREE from 'three';
import { VerdantWilds } from '../world/VerdantWilds';
import { MainMenu } from '../interface/MainMenu';
import { Hud } from '../interface/Hud';
import { Notice } from '../interface/Notice';
import { ScreenFader, wait } from '../interface/ScreenFader';
import { ArMode, type ArEndReason } from '../ar/ArMode';
import { HandMode } from '../ar/HandMode';
import { checkArSupport, checkHandSupport, errorMessage } from '../ar/support';
import { detectQuality, pixelRatioFor, type QualitySettings } from './quality';

type Mode = 'menu' | 'playing' | 'ar' | 'hand';

const MENU_ORBIT_RADIUS = 86;
const PLAY_ORBIT_RADIUS = 23;
const WORLD_CLEAR = 0x07131a;

/**
 * Owns the renderer, the world and the main loop.
 *
 * Modes:
 * - menu:    title screen over a slow orbit of the whole island.
 * - playing: standard 3D preview over the meadow (no camera permission needed).
 * - ar:      optional WebXR AR mode (ArMode).
 * - hand:    optional hand tracking mode (HandMode).
 */
export class Game {
  private readonly root: HTMLElement;
  private readonly quality: QualitySettings;

  private renderer!: THREE.WebGLRenderer;
  private world!: VerdantWilds;

  private readonly menuCamera: THREE.PerspectiveCamera;
  private readonly playCamera: THREE.PerspectiveCamera;
  private readonly clock = new THREE.Clock();
  private readonly lookTarget = new THREE.Vector3();

  private menu!: MainMenu;
  private hud!: Hud;
  private fader!: ScreenFader;
  private notice!: Notice;
  private arMode!: ArMode;
  private handMode!: HandMode;

  private mode: Mode = 'menu';
  private busy = false;
  private elapsed = 0;
  private modeElapsed = 0;
  private lastClockText = '';
  private started = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.quality = detectQuality();

    this.menuCamera = new THREE.PerspectiveCamera(52, 1, 0.5, 1200);
    this.playCamera = new THREE.PerspectiveCamera(56, 1, 0.1, 1200);
  }

  async init(): Promise<void> {
    this.fader = new ScreenFader(this.root);
    this.fader.setVisible(true, 'Calibrating ECHO Watch…');

    // Let the browser paint the loading label before the world is generated.
    await wait(30);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    if (!this.createRenderer()) return;

    this.world = new VerdantWilds(this.quality);

    this.menu = new MainMenu(this.root, {
      onPlay: () => void this.play(),
      onAr: () => void this.startAr(),
      onHand: () => void this.startHand(),
    });
    this.hud = new Hud(this.root, { onMenu: () => void this.toMenu() });
    this.notice = new Notice(this.root);
    this.arMode = new ArMode(this.root, this.renderer, {
      onEnd: (reason, message) => this.onArEnded(reason, message),
    });
    this.handMode = new HandMode(this.root, { onExit: () => void this.leaveHand() });

    this.bindEvents();
    this.resize();
    this.updateCameras(0);
    this.started = true;
    this.clock.start();
    this.renderer.setAnimationLoop(this.tick);

    // Reveal the menu after a short hold on the loading label.
    await wait(380);
    this.fader.setVisible(false);
    this.menu.show();

    // Check the optional modes in the background. This never asks for permissions.
    void this.refreshModeSupport();
  }

  private async refreshModeSupport(): Promise<void> {
    const ar = await checkArSupport();
    this.menu.setModeSupport('ar', ar);
    this.menu.setModeSupport('hand', checkHandSupport());
  }

  private createRenderer(): boolean {
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: this.quality.antialias,
        powerPreference: 'high-performance',
        // A transparent canvas lets the hand tracking camera feed show through.
        alpha: true,
        stencil: false,
      });
    } catch {
      this.showFatal('ECHO AR needs WebGL to draw its 3D world. Please open it in a browser with WebGL2 enabled.');
      return false;
    }

    this.renderer.setPixelRatio(pixelRatioFor(this.quality));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(WORLD_CLEAR, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    if (this.quality.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const viewport = document.createElement('div');
    viewport.className = 'viewport';
    viewport.appendChild(this.renderer.domElement);
    this.root.appendChild(viewport);
    return true;
  }

  private showFatal(message: string): void {
    const el = document.createElement('div');
    el.className = 'fatal';
    el.innerHTML = `
      <div class="fatal__card">
        <h1>Cannot start ECHO AR</h1>
        <p></p>
      </div>
    `;
    (el.querySelector('p') as HTMLParagraphElement).textContent = message;
    this.root.appendChild(el);
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.resize(), 120));
    document.addEventListener('visibilitychange', () => {
      // Avoid a huge time step after the tab was in the background.
      if (!document.hidden) this.clock.getDelta();
    });
    window.addEventListener('keydown', (event) => {
      if (event.code !== 'Escape') return;
      if (this.mode === 'playing') void this.toMenu();
      else if (this.mode === 'hand') void this.leaveHand();
    });
  }

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / Math.max(height, 1);

    this.renderer.setPixelRatio(pixelRatioFor(this.quality));
    this.renderer.setSize(width, height);

    for (const camera of [this.menuCamera, this.playCamera]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    this.handMode?.resize(aspect);
  }

  /** Fade to black, switch state, then fade back in. */
  private async play(): Promise<void> {
    if (this.busy || this.mode !== 'menu') return;
    this.busy = true;
    await this.fader.play('Entering Verdant Wilds…', () => {
      this.mode = 'playing';
      this.modeElapsed = 0;
      this.menu.hide();
      this.hud.show();
      this.hud.setClock(this.world.getClockLabel());
    });
    this.busy = false;
  }

  private async toMenu(): Promise<void> {
    if (this.busy || this.mode === 'menu') return;
    this.busy = true;
    await this.fader.play('Returning to the title screen…', () => {
      this.mode = 'menu';
      this.modeElapsed = 0;
      this.hud.hide();
      this.menu.show();
    });
    this.busy = false;
  }

  /**
   * Optional WebXR AR mode. The AR permission prompt appears only here, after
   * the user picks AR MODE. On denial or failure the game falls back to the
   * standard 3D title screen and shows the reason.
   */
  private async startAr(): Promise<void> {
    if (this.busy || this.mode !== 'menu') return;
    this.busy = true;
    this.menu.hide();
    this.fader.setVisible(true, 'Starting AR mode…');
    try {
      // Called directly from the click so the browser still sees the user gesture.
      await this.arMode.start();
      this.mode = 'ar';
      this.modeElapsed = 0;
    } catch (error) {
      this.mode = 'menu';
      this.menu.show();
      this.notice.show(errorMessage(error, 'AR could not start. You can play in standard 3D mode.'));
    } finally {
      this.fader.setVisible(false);
      this.busy = false;
    }
  }

  private onArEnded(reason: ArEndReason, message?: string): void {
    this.mode = 'menu';
    this.modeElapsed = 0;
    this.hud.hide();
    this.menu.show();
    this.resize();
    this.clock.getDelta();
    if (reason === 'error') {
      this.notice.show(message ?? 'The AR session stopped. You are back in standard 3D mode.');
    }
  }

  /**
   * Optional hand tracking mode. The camera permission prompt appears only here,
   * after the user picks HAND TRACKING. On denial or failure the game falls back
   * to the standard 3D title screen and shows the reason.
   */
  private async startHand(): Promise<void> {
    if (this.busy || this.mode !== 'menu') return;
    this.busy = true;
    this.menu.hide();
    this.fader.setVisible(true, 'Starting hand tracking…');
    let started = false;
    try {
      // Called directly from the click so the browser still sees the user gesture.
      await this.handMode.start();
      started = true;
      this.mode = 'hand';
      this.modeElapsed = 0;
      this.renderer.setClearColor(0x000000, 0);
      this.handMode.resize(window.innerWidth / Math.max(window.innerHeight, 1));
    } catch (error) {
      this.menu.show();
      this.notice.show(
        errorMessage(error, 'Hand tracking could not start. You can play in standard 3D mode.'),
      );
    } finally {
      this.fader.setVisible(false);
      this.busy = false;
      if (!started) this.renderer.setClearColor(WORLD_CLEAR, 1);
    }
  }

  private async leaveHand(): Promise<void> {
    if (this.busy || this.mode !== 'hand') return;
    this.busy = true;
    try {
      await this.fader.play('Leaving hand tracking…', () => {
        this.handMode.stop();
        this.mode = 'menu';
        this.modeElapsed = 0;
        this.renderer.setClearColor(WORLD_CLEAR, 1);
        this.menu.show();
      });
    } finally {
      this.fader.setVisible(false);
      this.busy = false;
    }
  }

  private tick = (time?: number, frame?: XRFrame): void => {
    if (!this.started) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    if (this.mode === 'ar') {
      this.arMode.update(dt, frame);
      this.renderer.render(this.arMode.scene, this.arMode.camera);
      return;
    }

    if (this.mode === 'hand') {
      this.handMode.update(dt, time ?? performance.now());
      this.renderer.render(this.handMode.scene, this.handMode.camera);
      return;
    }

    this.modeElapsed += dt;

    const camera = this.mode === 'menu' ? this.menuCamera : this.playCamera;
    this.updateCameras(dt);

    this.world.update(dt, this.elapsed, camera.position);

    if (this.mode === 'playing') {
      const text = this.world.getClockLabel();
      if (text !== this.lastClockText) {
        this.lastClockText = text;
        this.hud.setClock(text);
      }
    }

    this.renderer.render(this.world.scene, camera);
  };

  private updateCameras(_dt: number): void {
    // Title screen: high, slow orbit that shows the whole island.
    {
      const angle = -0.55 + this.elapsed * 0.026;
      const t = this.elapsed;
      this.menuCamera.position.set(
        Math.cos(angle) * MENU_ORBIT_RADIUS,
        29 + Math.sin(t * 0.07) * 3,
        Math.sin(angle) * MENU_ORBIT_RADIUS,
      );
      this.lookTarget.set(0, 4, 0);
      this.menuCamera.lookAt(this.lookTarget);
    }

    // In-game preview: lower orbit over the meadow, with the Echo Gate in view.
    {
      const t = this.modeElapsed;
      const angle = 0.86 + t * 0.017;
      this.playCamera.position.set(
        Math.cos(angle) * PLAY_ORBIT_RADIUS,
        8.2 + Math.sin(t * 0.12) * 0.9,
        Math.sin(angle) * PLAY_ORBIT_RADIUS,
      );
      this.lookTarget.set(-2.5, 3.6, -8);
      this.playCamera.lookAt(this.lookTarget);
    }
  }
}

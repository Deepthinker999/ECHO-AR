import * as THREE from 'three';
import { VerdantWilds } from '../world/VerdantWilds';
import { MainMenu } from '../interface/MainMenu';
import { Hud } from '../interface/Hud';
import { ScreenFader, wait } from '../interface/ScreenFader';
import { detectQuality, pixelRatioFor, type QualitySettings } from './quality';

type Mode = 'menu' | 'playing';

const MENU_ORBIT_RADIUS = 86;
const PLAY_ORBIT_RADIUS = 23;

/**
 * Owns the renderer, the world and the main loop.
 * For Milestone 1 the "playing" state uses a slow showcase camera over the meadow.
 * Milestone 2 will replace it with the real player and camera rigs.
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

    this.menu = new MainMenu(this.root, { onPlay: () => void this.play() });
    this.hud = new Hud(this.root, { onMenu: () => void this.toMenu() });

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
  }

  private createRenderer(): boolean {
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: this.quality.antialias,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      });
    } catch {
      this.showFatal('ECHO AR needs WebGL to draw its 3D world. Please open it in a browser with WebGL2 enabled.');
      return false;
    }

    this.renderer.setPixelRatio(pixelRatioFor(this.quality));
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
      if (event.code === 'Escape' && this.mode === 'playing') {
        void this.toMenu();
      }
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
  }

  /** Fade to black, switch state, then fade back in. */
  private async play(): Promise<void> {
    if (this.busy || this.mode === 'playing') return;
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

  private tick = (): void => {
    if (!this.started) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;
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

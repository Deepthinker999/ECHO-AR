import * as THREE from 'three';
import { BiomeWorld, type Interactable } from '../world/BiomeWorld';
import { VerdantWilds } from '../world/VerdantWilds';
import { BIOME_ORDER, biomeById } from '../world/biomes';
import { MainMenu } from '../interface/MainMenu';
import { Hud, type HudAction, type HudState } from '../interface/Hud';
import { Panels, type BiomeView, type PanelKind, type PanelPayload, type RecipeView } from '../interface/Panels';
import { Notice } from '../interface/Notice';
import { ScreenFader, wait } from '../interface/ScreenFader';
import { ArMode, type ArEndReason } from '../ar/ArMode';
import { HandMode } from '../ar/HandMode';
import { checkArSupport, checkHandSupport, errorMessage, type SupportResult } from '../ar/support';
import { detectQuality, pixelRatioFor, type QualitySettings } from './quality';
import { Player, initPhysics, type MoveInput } from '../player/Player';
import { CameraRig } from '../camera/CameraRig';
import { Input, type Action } from '../controls/Input';
import { Inventory } from '../inventory/Inventory';
import { ITEMS, itemName } from '../inventory/items';
import { CreatureBook, type CapturedCreature } from '../creatures/CreatureBook';
import { Progress } from '../progression/Progress';
import { SCRIPTURES_BY_ID } from '../progression/scriptures';
import {
  SPECIES_BY_ID, speciesById, COIN_LABEL, type CoinState, type SpeciesDef,
} from '../creatures/creatureData';
import { CreatureManager } from '../creatures/CreatureManager';
import { Effects } from '../creatures/Effects';
import { Watch } from '../watch/Watch';
import { RECIPES, recipeById, REPAIR_COST, BENCH_STOCK } from '../crafting/recipes';
import { SaveSystem, type SaveData, type CapturedSave } from './SaveSystem';
import type { Creature } from '../creatures/Creature';

type Mode = 'menu' | 'playing' | 'ar' | 'hand';

const MENU_ORBIT_RADIUS = 86;
const WORLD_CLEAR = 0x07131a;
const AUTOSAVE_SECONDS = 12;

const VALID_COINS: CoinState[] = ['dormant', 'awake', 'fractured', 'radiant'];

/**
 * Owns the renderer, all world scenes, the game state and the main loop.
 *
 * Modes:
 * - menu:    title screen over a slow orbit of Verdant Wilds.
 * - playing: the full game (Milestones 2-10) in one of six biomes.
 * - ar:      optional WebXR AR mode (Milestone 11, ArMode).
 * - hand:    optional hand tracking mode (Milestone 11, HandMode).
 */
export class Game {
  private readonly root: HTMLElement;
  private readonly quality: QualitySettings;

  private renderer!: THREE.WebGLRenderer;
  private readonly worlds = new Map<string, BiomeWorld>();
  private currentBiomeId = 'verdant';

  private readonly menuCamera: THREE.PerspectiveCamera;
  private readonly clock = new THREE.Clock();
  private readonly lookTarget = new THREE.Vector3();

  private menu!: MainMenu;
  private hud!: Hud;
  private panels!: Panels;
  private fader!: ScreenFader;
  private notice!: Notice;
  private arMode!: ArMode;
  private handMode!: HandMode;

  // Gameplay systems
  private player!: Player;
  private readonly cameraRig = new CameraRig();
  private input!: Input;
  private readonly inventory = new Inventory();
  private readonly book = new CreatureBook();
  private readonly progress = new Progress();
  private readonly watch = new Watch();
  private creatureManager!: CreatureManager;
  private effects!: Effects;
  private readonly saveSystem = new SaveSystem();
  private savedData: SaveData | null = null;

  private mode: Mode = 'menu';
  private busy = false;
  private elapsed = 0;
  private modeElapsed = 0;
  private started = false;

  // Session state
  private visited = new Set<string>(['verdant']);
  private activeCompanionUid: string | null = null;
  private nearInteractable: Interactable | null = null;
  private selectedBagIndex: number | null = null;
  private bookTab: 'creatures' | 'scriptures' = 'creatures';
  private selectedSpecies: string | null = null;
  private autosaveTimer = AUTOSAVE_SECONDS;
  private hintTimer = 18;
  private savedAtLabel = '';
  private hudClockText = '';
  private cameraBeforeView: 'third' | 'first' | null = null;
  private readonly viewTmp = new THREE.Vector3();
  private readonly support: { ar: SupportResult; hand: SupportResult } = {
    ar: { supported: false, reason: 'Checking support…' },
    hand: { supported: false, reason: 'Checking support…' },
  };
  private readonly moveInput: MoveInput = { forward: 0, strafe: 0, sprint: false, jump: false };
  private readonly gear = { boots: false, lantern: false, charm: false };
  private readonly noLook = { dx: 0, dy: 0 };

  constructor(root: HTMLElement) {
    this.root = root;
    this.quality = detectQuality();
    this.menuCamera = new THREE.PerspectiveCamera(52, 1, 0.5, 1200);
  }

  async init(): Promise<void> {
    this.fader = new ScreenFader(this.root);
    this.fader.setVisible(true, 'Calibrating ECHO Watch…');

    // Let the browser paint the loading label before the world is generated.
    await wait(30);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    if (!this.createRenderer()) return;

    // Rapier powers the player character and collisions.
    try {
      await initPhysics();
    } catch {
      this.showFatal('ECHO AR could not start its physics engine. Please reload the page or try another browser.');
      return;
    }

    this.loadWorld('verdant');

    this.menu = new MainMenu(this.root, {
      onPlay: () => void this.play(false),
      onNewGame: () => this.onNewGame(),
      onAr: () => void this.startMode('ar', true),
      onHand: () => void this.startMode('hand', true),
    });
    this.hud = new Hud(this.root, {
      onAction: (action) => this.handleAction(action),
      onScanHold: (down) => this.input?.hold('scan', down),
      onQuickSelect: (i) => {
        if (this.mode !== 'menu') this.inventory.quickIndex = i;
      },
    });
    this.panels = new Panels(this.root, {
      onClose: () => this.closePanel(),
      onPanelAction: (action, data) => this.onPanelAction(action, data),
    });
    this.notice = new Notice(this.root);
    this.arMode = new ArMode(this.root, this.renderer, {
      onEnd: (reason, message) => this.onArEnded(reason, message),
      onTap: (x, y) => this.handleViewTap(x, y),
    });
    this.handMode = new HandMode(this.root, {
      onExit: () => void this.exitViewMode(),
      onTap: (x, y) => this.handleViewTap(x, y),
      onPulse: () => this.handleViewPulse(),
    });

    // Touch devices get the joystick and touch buttons.
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (coarse || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0) {
      document.body.classList.add('is-touch');
    }

    const canvas = this.renderer.domElement;
    this.input = new Input(canvas);
    this.input.bindTouch(this.hud.element);

    // Player and creature systems start in the Verdant Wilds scene.
    const startWorld = this.worlds.get('verdant') as VerdantWilds;
    this.player = new Player(startWorld.scene, this.quality);
    this.player.root.visible = false;
    this.effects = new Effects(startWorld.scene);
    this.creatureManager = new CreatureManager(startWorld.scene, this.quality, this.effects, {
      onToast: (msg) => this.hud.toast(msg),
      onPlayerDamage: (amount, source) => this.onPlayerDamage(amount, source),
      onWildDefeated: (c, byCompanion) => this.onWildDefeated(c, byCompanion),
      onCompanionHp: (uid, hp) => this.onCompanionHp(uid, hp),
      onCompanionSummoned: (uid) => this.onCompanionSummoned(uid),
      onCompanionDown: (uid) => this.onCompanionDown(uid),
      onCompanionRecall: (uid) => this.onCompanionRecall(uid),
    });

    this.savedData = await this.saveSystem.load();
    if (this.savedData) {
      this.savedAtLabel = new Date(this.savedData.savedAt).toLocaleString();
    }
    this.refreshMenuSaveInfo();

    this.bindEvents();
    this.resize();
    this.updateMenuCamera();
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
    this.support.ar = await checkArSupport();
    this.support.hand = checkHandSupport();
    this.menu.setModeSupport('ar', this.support.ar);
    this.menu.setModeSupport('hand', this.support.hand);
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
      if (this.mode !== 'menu') {
        if (this.panels.isOpen) this.closePanel();
        else if (!this.busy) this.openPanel('pause');
      }
    });
  }

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / Math.max(height, 1);

    // While an immersive WebXR session runs, the browser owns the canvas size.
    if (!this.renderer.xr.isPresenting) {
      this.renderer.setPixelRatio(pixelRatioFor(this.quality));
      this.renderer.setSize(width, height);
    }

    for (const camera of [this.menuCamera, this.cameraRig.camera]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
  }

  // ------------------------------------------------------------------ Worlds

  private loadWorld(id: string): BiomeWorld {
    const existing = this.worlds.get(id);
    if (existing) return existing;
    const def = biomeById(id);
    const world = def.id === 'verdant' ? new VerdantWilds(this.quality) : new BiomeWorld(def, this.quality);
    this.worlds.set(def.id, world);
    return world;
  }

  private get world(): BiomeWorld {
    const w = this.worlds.get(this.currentBiomeId) ?? this.worlds.get('verdant');
    return w as BiomeWorld;
  }

  private biomeName(id: string): string {
    return biomeById(id).name;
  }

  // ------------------------------------------------------------ Menu and saves

  private refreshMenuSaveInfo(): void {
    const saved = this.savedData;
    if (!saved) {
      this.menu.setSaveInfo(false);
      return;
    }
    const savedAt = new Date(saved.savedAt);
    this.menu.setSaveInfo(
      true,
      saved.level,
      this.biomeName(saved.player.biome),
      Number.isNaN(savedAt.getTime()) ? '' : savedAt.toLocaleDateString(),
    );
  }

  private onNewGame(): void {
    if (this.busy || this.mode !== 'menu') return;
    const ok = window.confirm('Start a new game? Your saved journey on this device will be erased.');
    if (!ok) return;
    void this.play(true);
  }

  /** Fade to black, switch to the game, then fade back in. */
  private async play(fresh: boolean): Promise<void> {
    if (this.busy || this.mode !== 'menu') return;
    this.busy = true;
    const loadingSaved = !fresh && this.savedData !== null;
    await this.fader.play(
      loadingSaved ? 'Loading your journey…' : 'Entering Verdant Wilds…',
      () => this.beginGame(fresh),
    );
    this.busy = false;
  }

  private beginGame(fresh: boolean): void {
    this.mode = 'playing';
    this.modeElapsed = 0;
    this.menu.hide();
    this.hud.show();
    this.panels.close();
    this.clock.getDelta();
    this.cameraRig.mode = 'third';
    this.selectedBagIndex = null;
    this.selectedSpecies = null;
    this.bookTab = 'creatures';
    this.hintTimer = 18;
    this.autosaveTimer = AUTOSAVE_SECONDS;

    const data = fresh ? null : this.savedData;
    this.visited = new Set<string>();
    this.activeCompanionUid = null;
    this.creatureManager.clearAll();

    if (!data) {
      // New game.
      this.inventory.reset();
      this.book.reset();
      this.progress.reset();
      this.visited.add('verdant');
      this.progress.addCounter('biomes', 1);
      this.visited.add('verdant');
      this.savedData = null;
      this.savedAtLabel = '';
      this.enterBiome('verdant', 0, 4, 0, { time: this.world.time.time, day: this.world.time.day });
      this.hud.toast('Welcome, Wayfinder. Scan a creature with your ECHO Watch.');
    } else {
      // Continue a saved journey.
      this.inventory.load(data.inventory.slots, data.inventory.quick, data.inventory.quickIndex);
      this.book.captured = data.book.map((c) => this.sanitizeCaptured(c)).filter((c): c is CapturedCreature => c !== null);
      this.book.discovered = new Set<string>(data.discovered ?? []);
      for (const c of this.book.captured) this.book.discovered.add(c.speciesId);
      this.progress.load(data);
      this.visited = new Set<string>(data.visited?.length ? data.visited : ['verdant']);
      this.progress.counters.biomes = Math.max(this.progress.counters.biomes ?? 0, this.visited.size);
      this.progress.counters.biomes = this.visited.size;
      this.activeCompanionUid = data.companionUid;
      this.player.applyLevel(this.progress.level, true);
      this.player.setVitals(data.player.hp, data.player.stamina);
      const def = biomeById(data.player.biome);
      const clock = data.time ? { time: data.time.time, day: data.time.day } : undefined;
      this.enterBiome(def.id, data.player.x, data.player.z, data.player.yaw, clock);
      if (this.activeCompanionUid) {
        const c = this.book.get(this.activeCompanionUid);
        const species = c ? speciesById(c.speciesId) : undefined;
        if (c && species) {
          if (c.hp <= 0) c.hp = Math.max(1, Math.round(c.maxHp * 0.3));
          this.creatureManager.restoreCompanion(c, species, this.player.position);
        } else {
          this.activeCompanionUid = null;
        }
      }
      this.autosaveTimer = 0.2;
    }
    this.updateInteractable();
    this.refreshHud();
  }

  private sanitizeCaptured(c: CapturedSave): CapturedCreature | null {
    if (!c || typeof c.uid !== 'string' || !SPECIES_BY_ID[c.speciesId] || typeof c.level !== 'number') return null;
    const species = speciesById(c.speciesId) as SpeciesDef;
    const level = Math.max(1, Math.min(50, Math.floor(c.level)));
    const maxHp = Math.max(1, Math.round(typeof c.maxHp === 'number' && c.maxHp > 0 ? c.maxHp : species.hp));
    return {
      uid: c.uid,
      speciesId: c.speciesId,
      level,
      coin: VALID_COINS.includes(c.coin as CoinState) ? (c.coin as CoinState) : 'dormant',
      hp: Math.max(1, Math.min(maxHp, Math.round(typeof c.hp === 'number' ? c.hp : maxHp))),
      maxHp,
      shaded: Boolean(c.shaded),
      nickname: typeof c.nickname === 'string' ? c.nickname : undefined,
      mended: typeof (c as CapturedCreature).mended === 'boolean' ? (c as CapturedCreature).mended : undefined,
    };
  }

  /**
   * Move the player into a biome, rebuild physics and reset the watch and creatures.
   * `clock` keeps the world time when traveling, loading or starting.
   */
  private enterBiome(id: string, x: number, z: number, cameraYaw: number, clock?: { time: number; day: number }): void {
    const prevWorld = this.worlds.get(this.currentBiomeId);
    const time = clock ?? (prevWorld ? { time: prevWorld.time.time, day: prevWorld.time.day } : undefined);
    const def = biomeById(id);
    this.currentBiomeId = def.id;
    const world = this.loadWorld(def.id);
    if (time) world.time.setClock(time.time, time.day);

    world.scene.add(this.player.root);
    this.player.root.visible = true;
    if (this.mode === 'ar' || this.mode === 'hand') {
      world.setBackdrop(false);
      world.scene.position.set(0, 0, 0);
    }
    this.player.setBiome(world.heightAt, world.waterLevel, world.def.radius, world.staticColliders, x, z, cameraYaw + Math.PI);

    this.watch.clear(this.creatureManager);
    this.effects?.clear();
    this.effects = new Effects(world.scene);
    this.creatureManager.setBiome(world.def, world.scene, this.effects);
    for (const sid of this.progress.scriptures) world.setScriptureFound(sid, true);

    this.cameraRig.yaw = cameraYaw;
    this.cameraRig.pitch = 0.34;
    this.cameraRig.update(0, this.noLook, 0, this.player.position, world.heightAt);
    this.nearInteractable = null;
    this.hudClockText = '';

    if (!this.visited.has(def.id)) {
      this.visited.add(def.id);
      this.progress.addCounter('biomes', 1);
    }
    this.progress.counters.biomes = this.visited.size;
  }

  private buildSave(): SaveData {
    const w = this.world;
    // Keep the companion's live health on its coin before saving.
    if (this.creatureManager.companion) {
      const c = this.book.get(this.creatureManager.companion.uid);
      if (c) c.hp = Math.max(1, Math.round(this.creatureManager.companion.hp));
    }
    const book: CapturedSave[] = this.book.captured.map((c) => ({
      uid: c.uid, speciesId: c.speciesId, level: c.level, coin: c.coin, hp: c.hp, maxHp: c.maxHp,
      shaded: c.shaded, nickname: c.nickname, mended: c.mended,
    }));
    const companionUid = this.creatureManager.companion ? this.creatureManager.companion.uid : this.creatureManager.summoning ? null : this.activeCompanionUid;
    return {
      version: 1,
      savedAt: Date.now(),
      player: {
        biome: this.currentBiomeId,
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        yaw: this.cameraRig.yaw,
        hp: this.player.hp,
        stamina: this.player.stamina,
      },
      time: { time: w.time.time, day: w.time.day },
      inventory: this.inventory.snapshot(),
      book,
      discovered: Array.from(this.book.discovered),
      companionUid,
      counters: { ...this.progress.counters },
      claimed: Array.from(this.progress.claimed),
      visited: Array.from(this.visited),
      scriptures: Array.from(this.progress.scriptures),
      echoes: this.progress.echoes,
      level: this.progress.level,
      xp: this.progress.xp,
    };
  }

  private async saveGame(showToast = false): Promise<boolean> {
    if (this.mode === 'menu') return false;
    const data = this.buildSave();
    const ok = await this.saveSystem.save(data);
    if (ok) {
      this.savedData = data;
      this.savedAtLabel = new Date(data.savedAt).toLocaleString();
      this.refreshMenuSaveInfo();
      if (showToast) this.hud.toast('Journey saved.');
    } else if (showToast) {
      this.hud.toast('Could not save on this browser. Progress stays in this tab.');
    }
    return ok;
  }

  /** Close panels, stop the world loop and go back to the title screen. */
  private async toMenu(saveFirst = true): Promise<void> {
    if (this.busy || this.mode === 'menu') return;
    this.busy = true;
    this.panels.close();
    // Leave AR or hand control first so the camera and session stop before saving.
    if (this.mode === 'ar' || this.mode === 'hand') await this.stopCurrentView();
    if (saveFirst) await this.saveGame(false);
    if (this.mode !== 'playing') { this.busy = false; return; }
    await this.fader.play('Returning to the title screen…', () => {
      if (this.creatureManager.companion) {
        const c = this.book.get(this.creatureManager.companion.uid);
        if (c) c.hp = Math.max(1, Math.round(this.creatureManager.companion.hp));
      }
      this.watch.clear(this.creatureManager);
      this.creatureManager.clearAll();
      this.effects.clear();
      this.player.root.visible = false;
      for (const w of this.worlds.values()) {
        w.setBackdrop(true);
        w.scene.position.set(0, 0, 0);
      }
      this.mode = 'menu';
      this.modeElapsed = 0;
      this.hud.hide();
      this.menu.show();
      this.refreshMenuSaveInfo();
      this.clock.getDelta();
    });
    this.busy = false;
  }

  // ------------------------------------------------------- Optional AR/hand modes

  // ------------------------------------------------------- Gameplay view modes

  /**
   * Start AR view or hand control. From the title screen this also starts the game:
   * it CONTINUES an existing save, or begins a new journey. Permissions are
   * requested only here, after the user picks the mode.
   */
  private async startMode(kind: 'ar' | 'hand', fromMenu: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    await this.enterMode(kind, fromMenu);
    this.busy = false;
  }

  private async enterMode(kind: 'ar' | 'hand', fromMenu: boolean): Promise<void> {
    if (fromMenu) {
      if (this.mode !== 'menu') return;
      this.menu.hide();
    } else if (this.mode !== 'playing') {
      return;
    }

    this.fader.setVisible(true, kind === 'ar' ? 'Starting AR view…' : 'Starting hand control…');
    let started = false;
    try {
      // Called before any await, so the browser still sees the user gesture.
      if (kind === 'ar') await this.arMode.start();
      else await this.handMode.start();
      started = true;

      if (fromMenu) {
        // AR MODE and HAND TRACKING launch the full game directly.
        this.beginGame(!this.savedData);
      }
      this.panels.close();
      this.cameraBeforeView = kind === 'ar' ? this.cameraRig.mode : null;
      if (kind === 'ar') this.cameraRig.mode = 'first';
      this.mode = kind;
      this.modeElapsed = 0;
      this.world.setBackdrop(false);
      this.world.scene.position.set(0, 0, 0);
      this.renderer.setClearColor(0x000000, 0);
      this.hud.show();
      this.refreshHud();
      this.clock.getDelta();
      this.autosaveTimer = Math.min(this.autosaveTimer, 6);
      if (kind === 'ar') {
        this.hud.toast(
          this.arMode.kind === 'xr'
            ? 'AR view active. The live world is around you.'
            : 'Camera AR view active. The live world is over your camera.',
        );
      } else {
        this.hud.toast('Hand control active. POINT scans, FIST walks, PINCH taps and turns, PALM sends a pulse.');
      }
    } catch (error) {
      if (started) {
        if (this.arMode.isRunning) {
          this.mode = 'menu';
          void this.arMode.stop();
        }
        if (this.handMode.isActive) this.handMode.stop();
      }
      if (fromMenu) {
        this.mode = 'menu';
        this.hud.hide();
        this.menu.show();
      }
      this.notice.show(
        errorMessage(
          error,
          kind === 'ar'
            ? 'AR view could not start. You can play in standard 3D mode.'
            : 'Hand control could not start. You can play in standard 3D mode.',
        ),
      );
    } finally {
      this.fader.setVisible(false);
    }
  }

  /** Leave AR/hand and return to the standard 3D view. Does nothing in 3D. */
  private async stopCurrentView(): Promise<void> {
    const was = this.mode;
    if (was !== 'ar' && was !== 'hand') return;
    this.mode = 'playing';
    if (was === 'ar') {
      await this.arMode.stop();
    } else {
      this.handMode.stop();
    }
    this.restoreFromView();
  }

  private restoreFromView(): void {
    for (const w of this.worlds.values()) {
      w.setBackdrop(true);
      w.scene.position.set(0, 0, 0);
    }
    if (this.cameraBeforeView) this.cameraRig.mode = this.cameraBeforeView;
    this.cameraBeforeView = null;
    this.renderer.setClearColor(WORLD_CLEAR, 1);
    this.player.root.visible = !this.cameraRig.firstPerson;
    this.hud.show();
    this.clock.getDelta();
  }

  private async exitViewMode(): Promise<void> {
    if (this.busy || (this.mode !== 'ar' && this.mode !== 'hand')) return;
    this.busy = true;
    try {
      await this.stopCurrentView();
      this.hud.toast('Back in standard 3D view.');
    } finally {
      this.busy = false;
    }
  }

  /** Switch between 3D, AR and hand from the pause panel. */
  private async switchView(target: 'ar' | 'hand'): Promise<void> {
    if (this.busy || this.mode === 'menu' || this.mode === target) return;
    this.busy = true;
    try {
      await this.stopCurrentView();
      await this.enterMode(target, false);
    } finally {
      this.busy = false;
    }
  }

  /** AR view stopped by EXIT, a system end or a mode switch (ignored while switching). */
  private onArEnded(reason: ArEndReason, message?: string): void {
    if (this.mode !== 'ar') return;
    this.mode = 'playing';
    this.restoreFromView();
    if (reason === 'error') {
      this.notice.show(message ?? 'The AR session stopped. You are back in standard 3D mode.');
    } else {
      this.hud.toast('Back in standard 3D view.');
    }
  }

  /** Open palm held in hand mode: send an echo pulse with the normal rules and stamina cost. */
  private handleViewPulse(): void {
    if (this.busy || this.panels.isOpen || this.mode !== 'hand' || !this.handMode.isActive) return;
    this.doPulse();
  }

  /**
   * Tap from hand PINCH or XR select. With a screen point it first taps the HUD or
   * panel button under the cursor. Otherwise it captures the scanned creature in the
   * watch, interacts with the nearby station/node/scripture, or shows a hint.
   */
  private handleViewTap(x: number | null, y: number | null): void {
    if (this.busy || (this.mode !== 'hand' && this.mode !== 'ar')) return;

    if (x !== null && y !== null) {
      const under = document.elementFromPoint(x, y) as HTMLElement | null;
      const btn = under?.closest<HTMLElement>('button, [data-pa], [data-quick-index], [data-hold], [data-action]');
      if (btn) {
        if (btn.dataset.hold === 'scan') {
          // A tap on the hold-to-scan button keeps the scan running for one full scan.
          btn.classList.add('is-active');
          this.input.hold('scan', true);
          window.setTimeout(() => {
            this.input.hold('scan', false);
            btn.classList.remove('is-active');
          }, 1600);
        } else {
          btn.click();
        }
        return;
      }
    }
    if (this.panels.isOpen) return;

    const target = this.watch.target;
    if (target && target.scanned && this.creatureManager.aliveWild().includes(target)) {
      this.doCapture();
      return;
    }
    if (this.nearInteractable) {
      this.handleInteract();
      return;
    }
    if (x !== null) {
      this.hud.toast('Point at a scanned creature to capture, or stand near a station to interact.');
    }
  }

  /** Draw the live world: opaque in 3D, transparent over the camera in AR and hand views. */
  private renderPlayfield(): void {
    const renderer = this.renderer;
    if (this.mode === 'playing') {
      renderer.setClearColor(WORLD_CLEAR, 1);
      renderer.render(this.world.scene, this.cameraRig.camera);
      return;
    }

    renderer.setClearColor(0x000000, 0);
    if (this.mode === 'ar' && this.arMode.kind === 'xr') {
      // Put the player's eye at the XR head pose; the physical phone supplies the look direction.
      const xrCam = renderer.xr.getCamera();
      xrCam.getWorldPosition(this.viewTmp);
      this.viewTmp.sub(this.player.eyePosition);
      this.world.scene.position.copy(this.viewTmp);
    }
    renderer.render(this.world.scene, this.cameraRig.camera);
  }

  /** In WebXR, walking follows the direction the phone faces. */
  private syncXrHeading(): void {
    const xrCam = this.renderer.xr.getCamera();
    xrCam.getWorldDirection(this.viewTmp);
    const len = Math.hypot(this.viewTmp.x, this.viewTmp.z);
    if (len > 0.05) this.cameraRig.yaw = Math.atan2(-this.viewTmp.x / len, -this.viewTmp.z / len);
    this.cameraRig.pitch = 0.06;
  }

  /**
   * Optional hand tracking mode. The camera permission prompt appears only here,
   * after the user picks HAND TRACKING. On denial or failure the game falls back
   * to the standard 3D title screen and shows the reason.
   */
  // ------------------------------------------------------------------ Main loop

  private tick = (time?: number, frame?: XRFrame): void => {
    if (!this.started) return;
    void frame;

    if (this.mode === 'menu') {
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;
      this.modeElapsed += dt;
      this.updateMenuCamera();
      const world = this.loadWorld('verdant');
      world.setBackdrop(true);
      world.update(dt, this.elapsed, this.menuCamera.position);
      this.renderer.setClearColor(WORLD_CLEAR, 1);
      this.renderer.render(world.scene, this.menuCamera);
      return;
    }

    // Playing, AR view or hand control. Panels pause the simulation but keep the last frame.
    if (this.panels.isOpen) {
      this.input.clearEdges();
      const pausedDt = Math.min(this.clock.getDelta(), 0.05);
      // Hand tracking keeps running while a panel is open so PINCH can tap panel buttons or EXIT.
      if (this.mode === 'hand') {
        this.handMode.update(pausedDt, time ?? performance.now());
        this.handMode.takeLook();
      }
      this.renderPlayfield();
      return;
    }

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;
    this.modeElapsed += dt;

    // Hand tracking updates first so its cursor, look, walk, tap and pulse reach the game this frame.
    if (this.mode === 'hand') {
      this.handMode.update(dt, time ?? performance.now());
      if (this.panels.isOpen) {
        this.renderPlayfield();
        return;
      }
    }
    this.tickPlaying(dt);
  };

  private tickPlaying(dt: number): void {
    const world = this.world;
    const input = this.input;

    // --- Early inputs: quick belt, camera, panels, item use ---
    for (let i = 0; i < 4; i++) {
      if (input.consume(`quick${i + 1}` as Action)) this.inventory.quickIndex = i;
    }
    if (input.consume('camera')) {
      if (this.mode === 'ar') this.hud.toast('AR view uses the first-person view.');
      else this.toggleCamera();
    }
    if (input.consume('use')) this.useQuick();
    if (input.consume('bag')) { this.openPanel('inventory'); return; }
    if (input.consume('book')) { this.openPanel('book'); return; }
    if (input.consume('quests')) { this.openPanel('quests'); return; }

    // --- Camera look and player movement ---
    const look = input.consumeLook();
    if (this.mode === 'hand') {
      const handLook = this.handMode.takeLook();
      look.dx += handLook.dx;
      look.dy += handLook.dy;
    }
    const zoom = input.consumeZoom();
    const jumping = input.consume('jump');
    const move = input.move();
    if (this.mode === 'hand') {
      const walk = this.handMode.walkForward;
      if (walk > 0) move.forward = Math.max(-1, Math.min(1, move.forward + walk));
    }
    this.moveInput.forward = move.forward;
    this.moveInput.strafe = move.strafe;
    this.moveInput.sprint = input.isDown('sprint');
    this.moveInput.jump = jumping;

    this.cameraRig.update(dt, look, zoom, this.player.position, world.heightAt);
    if (this.mode === 'ar' && this.arMode.kind === 'xr') this.syncXrHeading();
    this.gear.boots = this.inventory.hasEffect('speed');
    this.gear.lantern = this.inventory.hasEffect('lantern');
    this.gear.charm = this.inventory.hasEffect('calm');
    this.player.update(dt, this.moveInput, this.cameraRig.yaw, this.gear, this.cameraRig.firstPerson);
    // Snap the camera to the new player position (no extra look applied).
    this.cameraRig.update(0, this.noLook, 0, this.player.position, world.heightAt);

    // --- World, effects, creatures and the watch ---
    world.update(dt, this.elapsed, this.cameraRig.camera.position);
    this.effects.update(dt);
    this.creatureManager.update(dt, this.elapsed, this.player.position);

    const scanHeld = input.isDown('scan') || (this.mode === 'hand' && this.handMode.scanHeld);
    const aimNdc = this.mode === 'hand' ? this.handMode.aimNdc : null;
    const watchUpdate = this.watch.update(dt, this.cameraRig.camera, this.creatureManager, scanHeld, this.inventory.captureBonus(), aimNdc ?? undefined);
    this.hud.setScanActive(scanHeld);
    if (watchUpdate.newlyScanned) this.onScanned(watchUpdate.newlyScanned);

    this.updateInteractable();

    // --- Discrete gameplay actions ---
    if (input.consume('interact')) { this.handleInteract(); return; }
    if (input.consume('pulse')) this.doPulse();
    if (input.consume('capture')) this.doCapture();
    if (input.consume('summon')) this.toggleSummon();

    // --- Autosave and HUD ---
    this.autosaveTimer -= dt;
    if (this.autosaveTimer <= 0) {
      this.autosaveTimer = AUTOSAVE_SECONDS;
      void this.saveGame(false);
    }
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hud.fadeHint();
    }
    this.refreshHud();
    this.renderPlayfield();
  }

  private refreshHud(): void {
    const world = this.world;
    const clock = world.clockLabel;
    const [timeText] = clock.split(' · ');
    const weather = world.weatherLabel;
    if (this.hudClockText !== `${timeText}|${weather}`) {
      this.hudClockText = `${timeText}|${weather}`;
    }
    const watch = this.watch.snapshot(this.creatureManager);
    const quests = this.progress.trackedQuests().map((q) => ({
      title: q.def.title, desc: q.def.desc, progress: q.progress, goal: q.def.goal, done: q.done,
    }));
    let companionName: string | null = null;
    if (this.creatureManager.companion) {
      const c = this.book.get(this.creatureManager.companion.uid);
      companionName = c?.nickname ?? this.creatureManager.companion.species.name;
    }
    const state: HudState = {
      biome: world.name,
      epithet: world.def.epithet,
      weather,
      clock: timeText,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      stamina: this.player.stamina,
      maxStamina: this.player.maxStamina,
      level: this.progress.level,
      xp: this.progress.xp,
      xpNext: this.progress.xpToNext(),
      echoes: this.progress.echoes,
      quick: this.inventory.quick,
      quickIndex: this.inventory.quickIndex,
      quests,
      companionName,
      summoning: this.creatureManager.summoning,
      watch,
      interaction: this.nearInteractable ? this.nearInteractable.label : null,
      prismCount: this.inventory.count('prism'),
    };
    this.hud.update(state);
  }

  private updateMenuCamera(): void {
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

  // ------------------------------------------------------------------ Actions

  private toggleCamera(): void {
    const mode = this.cameraRig.toggle();
    this.hud.toast(mode === 'first' ? 'First-person camera.' : 'Third-person camera.');
  }

  private handleAction(action: HudAction): void {
    if (this.busy || this.mode === 'menu' || this.panels.isOpen) return;
    switch (action) {
      case 'menu': this.openPanel('pause'); break;
      case 'interact': this.handleInteract(); break;
      case 'pulse': this.doPulse(); break;
      case 'capture': this.doCapture(); break;
      case 'summon': this.toggleSummon(); break;
      case 'camera': this.toggleCamera(); break;
      case 'bag': this.openPanel('inventory'); break;
      case 'book': this.openPanel('book'); break;
      case 'quests': this.openPanel('quests'); break;
      case 'use': this.useQuick(); break;
    }
  }

  private updateInteractable(): void {
    const world = this.world;
    let best: Interactable | null = null;
    let bestScore = Infinity;
    for (const it of world.interactables) {
      if (!it.active) continue;
      const d = Math.hypot(this.player.position.x - it.position.x, this.player.position.z - it.position.z);
      if (d > it.radius) continue;
      const score = d - it.radius;
      if (score < bestScore) { bestScore = score; best = it; }
    }
    this.nearInteractable = best;
  }

  private handleInteract(): void {
    const it = this.nearInteractable;
    if (!it || !it.active) return;
    const world = this.world;
    switch (it.kind) {
      case 'node': {
        const item = it.itemId ?? 'wood';
        const amount = it.amount ?? 1;
        const left = this.inventory.add(item, amount);
        if (left >= amount) {
          this.hud.toast('Your bag is full.');
          return;
        }
        const got = amount - left;
        world.setInteractableVisible(it, false);
        it.respawn = it.maxRespawn ?? 45;
        this.progress.addCounter('harvests');
        this.hud.toast(`+${got} ${itemName(item)}`);
        this.autosaveTimer = Math.min(this.autosaveTimer, 4);
        this.updateInteractable();
        break;
      }
      case 'scripture': {
        const id = it.scriptureId ?? '';
        if (this.progress.addScripture(id)) {
          world.setScriptureFound(id, true);
          const title = SCRIPTURES_BY_ID[id]?.title ?? 'Unknown scripture';
          this.hud.toast(`Scripture recorded: ${title}. Read it in your Book (N).`);
          this.grantXp(35);
          this.checkQuests();
          this.autosaveTimer = Math.min(this.autosaveTimer, 2);
        }
        this.updateInteractable();
        break;
      }
      case 'bench': this.openPanel('bench'); break;
      case 'repairer': this.openPanel('repairer'); break;
      case 'market': this.openPanel('market'); break;
      case 'travel': this.openPanel('travel'); break;
    }
  }

  private useQuick(): void {
    const message = this.inventory.useSelectedQuick(
      (amount) => this.player.heal(amount),
      (amount) => this.player.restoreStamina(amount),
    );
    if (message) this.hud.toast(message);
  }

  private doPulse(): void {
    const cost = this.gear.charm ? 8 : 16;
    if (this.player.stamina < cost) {
      this.hud.toast('Not enough stamina for an echo pulse.');
      return;
    }
    this.player.stamina = Math.max(0, this.player.stamina - cost);
    const center = this.player.center;
    this.effects.pulse(center, 0x5ef2ff, 7);
    const calmed = this.creatureManager.calmArea(this.player.position, 7, 22);
    if (calmed > 0) {
      this.hud.toast(`Echo pulse calmed ${calmed} creature${calmed === 1 ? '' : 's'}.`);
    }
  }

  private doCapture(): void {
    const target = this.watch.target;
    if (!target || !this.creatureManager.aliveWild().includes(target)) {
      this.hud.toast('Aim the ECHO Watch at a creature first.');
      return;
    }
    if (!target.scanned) {
      this.hud.toast('Scan it first. Hold SCAN (Q) while aiming at the creature.');
      return;
    }
    if (this.inventory.count('prism') < 1) {
      this.hud.toast('You need an Echo Prism. Craft one at the Master Tool Bench or buy one at the market.');
      return;
    }
    this.inventory.remove('prism', 1);
    const chance = this.watch.chanceFor(target);
    const pos = new THREE.Vector3(target.position.x, target.position.y + 0.4, target.position.z);
    if (Math.random() <= chance) {
      const species = target.species;
      const level = target.level;
      const shaded = target.shaded;
      const name = target.displayName;
      this.effects.burst(pos, shaded ? 0xb388ff : 0xffd166, 26);
      this.creatureManager.removeCaptured(target);
      this.watch.clear(this.creatureManager);
      const captured = this.book.addCapture(species, level, shaded);
      this.progress.addCounter('captures');
      this.progress.addCounter('wildResolved');
      const echoes = 8 + level * 2;
      this.progress.echoes += echoes;
      this.hud.toast(`${name} captured! ${COIN_LABEL[captured.coin]} coin added · +${echoes} ✦`);
      this.grantXp(30 + level * 8);
      this.checkQuests();
      this.autosaveTimer = Math.min(this.autosaveTimer, 2);
    } else {
      this.effects.burst(pos, 0xff7a6a, 10);
      target.calm(-10);
      target.sanity = Math.min(target.maxSanity, target.sanity + 12);
      this.hud.toast('The prism broke. Calm it with PULSE (R) and try again.');
    }
    this.updateInteractable();
  }

  private onScanned(c: Creature): void {
    const species = c.species;
    const isNewSpecies = !this.book.discovered.has(species.id);
    if (isNewSpecies) this.book.discovered.add(species.id);
    this.progress.addCounter('scans');
    if (isNewSpecies) {
      this.hud.toast(`New species scanned: ${species.name}. +18 XP`);
      this.grantXp(18);
    } else {
      this.hud.toast(`${c.displayName} scanned · capture chance ${Math.round(this.watch.chanceFor(c) * 100)}%`);
    }
    this.checkQuests();
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private syncCompanionHp(): void {
    if (this.creatureManager.companion) {
      const c = this.book.get(this.creatureManager.companion.uid);
      if (c) c.hp = Math.max(1, Math.round(this.creatureManager.companion.hp));
    }
  }

  private toggleSummon(): void {
    if (this.creatureManager.summoning) {
      this.hud.toast('The portal is already opening.');
      return;
    }
    if (this.creatureManager.companion) {
      this.creatureManager.recall();
      this.hud.toast('Companion returned to its coin.');
      return;
    }
    if (this.book.captured.length === 0) {
      this.hud.toast('No captured creatures yet. Scan and capture one first.');
      return;
    }
    const rank: Record<CoinState, number> = { radiant: 3, awake: 2, dormant: 1, fractured: 0 };
    const sorted = [...this.book.captured].sort((a, b) => b.level - a.level || rank[b.coin] - rank[a.coin]);
    const pick = sorted[0];
    this.summonByUid(pick.uid);
    if (this.book.captured.length > 1) {
      const species = speciesById(pick.speciesId);
      this.hud.toast(`Summoning ${species?.name ?? 'creature'}. Open BOOK (N) to choose another.`);
    }
  }

  private summonByUid(uid: string): void {
    const c = this.book.get(uid);
    const species = c ? speciesById(c.speciesId) : undefined;
    if (!c || !species) return;
    const fx = -Math.sin(this.cameraRig.yaw);
    const fz = -Math.cos(this.cameraRig.yaw);
    const px = this.player.position.x + fx * 2.8;
    const pz = this.player.position.z + fz * 2.8;
    const portal = new THREE.Vector3(px, this.world.heightAt(px, pz), pz);
    const started = this.creatureManager.summon(c, species, portal);
    if (started) {
      this.hud.toast(`Opening a portal for ${c.nickname ?? species.name}…`);
      this.autosaveTimer = Math.min(this.autosaveTimer, 5);
    }
  }

  private grantXp(amount: number): void {
    const gained = this.progress.addXp(amount);
    if (gained > 0) {
      this.player.applyLevel(this.progress.level, false);
      this.hud.toast(`Level up! You reached level ${this.progress.level}. Health and stamina rose.`);
    }
  }

  private checkQuests(): void {
    for (const q of this.progress.quests()) {
      if (!q.done || q.claimed) continue;
      this.progress.claimed.add(q.def.id);
      this.progress.echoes += q.def.echoes;
      if (q.def.item) {
        const left = this.inventory.add(q.def.item.id, q.def.item.qty);
        if (left > 0) this.progress.echoes += q.def.item.qty * 5;
      }
      this.hud.toast(`Quest complete: ${q.def.title} · +${q.def.xp} XP, +${q.def.echoes} ✦`);
      this.grantXp(q.def.xp);
      this.autosaveTimer = Math.min(this.autosaveTimer, 2);
    }
  }

  // ---------------------------------------------------------- Creature callbacks

  private onPlayerDamage(amount: number, source: Creature): void {
    if (this.mode === 'menu' || this.player.defeated) return;
    if (!this.player.hurt(amount)) return;
    const app = this.root.querySelector('.viewport');
    app?.classList.remove('is-hurt');
    // Restart the flash animation.
    void (app as HTMLElement | null)?.offsetWidth;
    app?.classList.add('is-hurt');
    if (this.player.defeated) {
      this.handlePlayerDefeat(source);
    } else if (this.player.hp < this.player.maxHp * 0.3) {
      this.hud.toast('Health is low! Use a Glowberry or Warm Loaf from your quick belt (G).');
    }
  }

  private handlePlayerDefeat(source: Creature): void {
    const lost = Math.floor(this.progress.echoes * 0.1);
    this.progress.echoes = Math.max(0, this.progress.echoes - lost);
    const def = this.world.def;
    this.player.heal(this.player.maxHp);
    this.player.restoreStamina(this.player.maxStamina);
    this.player.teleport(def.start.x, def.start.z + 1.5, Math.PI);
    this.cameraRig.yaw = 0;
    this.cameraRig.pitch = 0.34;
    this.hud.toast(`${source.displayName} knocked you down. You wake at the camp${lost > 0 ? ` and lose ${lost} echoes` : ''}.`);
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private onWildDefeated(c: Creature, byCompanion: boolean): void {
    const xp = 12 + c.level * 4;
    const echoes = 3 + c.level;
    this.progress.addCounter('defeats');
    this.progress.addCounter('wildResolved');
    this.progress.echoes += echoes;
    const who = byCompanion && this.creatureManager.companion ? this.creatureManager.companion.species.name : '';
    this.hud.toast(who ? `${who} defeated ${c.displayName}. +${xp} XP` : `${c.displayName} faded. +${xp} XP, +${echoes} ✦`);
    this.grantXp(xp);
    this.checkQuests();
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private onCompanionHp(uid: string, hp: number): void {
    const c = this.book.get(uid);
    if (c && hp > 0) c.hp = Math.max(1, Math.round(hp));
  }

  private onCompanionSummoned(uid: string): void {
    const c = this.book.get(uid);
    const species = c ? speciesById(c.speciesId) : undefined;
    if (!c || !species) return;
    this.activeCompanionUid = uid;
    this.book.markSummoned(c);
    this.progress.addCounter('summons');
    this.hud.toast(`${species.name} answers the call!`);
    this.grantXp(10);
    this.checkQuests();
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private onCompanionDown(uid: string): void {
    const c = this.book.get(uid);
    if (c) {
      c.hp = Math.max(1, Math.round(c.maxHp * 0.3));
      if (c.coin !== 'fractured') c.coin = 'fractured';
      this.hud.toast(`${c.nickname ?? speciesById(c.speciesId)?.name ?? 'Your companion'} is hurt and returns to its coin. Mend it at the Soul Repairer.`);
    }
    if (this.activeCompanionUid === uid) this.activeCompanionUid = null;
    this.autosaveTimer = Math.min(this.autosaveTimer, 2);
  }

  private onCompanionRecall(uid: string): void {
    if (this.activeCompanionUid === uid) this.activeCompanionUid = null;
  }

  // -------------------------------------------------------------------- Panels

  private closePanel(): void {
    if (!this.panels.isOpen) return;
    this.panels.close();
    this.input.clearEdges();
    this.clock.getDelta();
  }

  private openPanel(kind: PanelKind): void {
    const base: PanelPayload = { echoes: this.progress.echoes, savedAt: this.savedAtLabel };
    switch (kind) {
      case 'inventory':
        base.inventory = this.inventory.snapshot();
        base.selectedIndex = this.selectedBagIndex;
        break;
      case 'book':
        base.bookTab = this.bookTab;
        base.discovered = Array.from(this.book.discovered);
        base.captured = this.book.captured;
        base.companionUid = this.creatureManager.companion?.uid ?? null;
        base.scriptures = Array.from(this.progress.scriptures);
        base.selectedSpecies = this.selectedSpecies ?? this.book.captured[0]?.speciesId ?? 'mossling';
        break;
      case 'bench': {
        const recipes: RecipeView[] = RECIPES.map((r) => ({
          id: r.id, name: r.name, desc: r.desc, cost: r.cost, result: r.result, xp: r.xp,
          canCraft: this.inventory.canAfford(r.cost),
        }));
        base.recipes = recipes;
        break;
      }
      case 'repairer':
        base.captured = this.book.captured;
        base.repairCost = REPAIR_COST;
        base.costOwned = { crystal: this.inventory.count('crystal'), prismShard: this.inventory.count('prismShard') };
        base.canRepair = this.inventory.canAfford(REPAIR_COST);
        break;
      case 'market': {
        const sellIds = ['wood', 'fiber', 'stone', 'crystal', 'berry', 'emberCore', 'frostBloom', 'prismShard', 'windReed', 'runeFragment'];
        base.buy = BENCH_STOCK.map((b) => ({ item: b.item, price: b.price, owned: this.inventory.count(b.item) }));
        base.sell = sellIds.map((id) => ({ item: id, price: ITEMS[id]?.value ?? 1, owned: this.inventory.count(id) }));
        break;
      }
      case 'travel': {
        const list: BiomeView[] = BIOME_ORDER.map((id) => {
          const d = biomeById(id);
          return { id: d.id, name: d.name, epithet: d.epithet, desc: d.desc, tier: d.tier, visited: this.visited.has(d.id) };
        });
        base.biomeList = list;
        base.currentBiome = this.currentBiomeId;
        break;
      }
      case 'quests':
        base.quests = this.progress.quests();
        base.scriptures = Array.from(this.progress.scriptures);
        base.level = this.progress.level;
        base.xp = this.progress.xp;
        base.xpNext = this.progress.xpToNext();
        break;
      case 'pause':
        base.savedAt = this.savedAtLabel || null;
        base.view = this.mode === 'menu' ? 'playing' : this.mode;
        base.viewAr = this.support.ar.supported;
        base.viewHand = this.support.hand.supported;
        base.viewArReason = this.support.ar.reason || 'AR view';
        base.viewHandReason = this.support.hand.reason || 'Hand control';
        break;
    }
    this.input.clearEdges();
    this.panels.open(kind, base);
  }

  private onPanelAction(action: string, data: Record<string, string>): void {
    if (this.mode === 'menu') return;
    switch (action) {
      case 'view-3d':
        this.closePanel();
        void this.exitViewMode();
        break;
      case 'view-ar':
      case 'view-hand': {
        const target = action === 'view-ar' ? 'ar' : 'hand';
        this.closePanel();
        void this.switchView(target);
        break;
      }
      case 'slot': {
        const index = Number(data.index);
        if (this.selectedBagIndex === null) this.selectedBagIndex = index;
        else if (this.selectedBagIndex === index) this.selectedBagIndex = null;
        else {
          this.inventory.swapBag(this.selectedBagIndex, index);
          this.selectedBagIndex = null;
        }
        this.openPanel('inventory');
        break;
      }
      case 'quick-select':
        this.inventory.quickIndex = Math.max(0, Math.min(3, Number(data.quick)));
        this.openPanel('inventory');
        break;
      case 'assign-quick': {
        const index = Number(data.index);
        if (this.inventory.assignQuick(index, this.inventory.quickIndex)) {
          this.selectedBagIndex = null;
          this.hud.toast(`Quick slot ${this.inventory.quickIndex + 1} updated.`);
        }
        this.openPanel('inventory');
        break;
      }
      case 'use-quick':
        this.useQuick();
        this.openPanel('inventory');
        break;
      case 'book-tab':
        this.bookTab = data.tab === 'scriptures' ? 'scriptures' : 'creatures';
        this.openPanel('book');
        break;
      case 'book-select':
        this.selectedSpecies = data.species ?? null;
        this.openPanel('book');
        break;
      case 'summon':
        this.closePanel();
        this.summonByUid(data.uid ?? '');
        break;
      case 'recall':
        this.closePanel();
        if (this.creatureManager.recall()) this.hud.toast('Companion returned to its coin.');
        break;
      case 'craft':
        this.craftRecipe(data.recipe ?? '');
        this.openPanel('bench');
        break;
      case 'repair':
        this.repairCoin(data.uid ?? '');
        this.openPanel('repairer');
        break;
      case 'buy':
        this.buyItem(data.item ?? '');
        this.openPanel('market');
        break;
      case 'sell':
        this.sellItem(data.item ?? '');
        this.openPanel('market');
        break;
      case 'travel':
        this.closePanel();
        void this.travelTo(data.biome ?? 'verdant');
        break;
      case 'save':
        void this.saveGame(true).then(() => {
          if (this.panels.kind === 'pause') this.openPanel('pause');
        });
        break;
      case 'title':
        this.closePanel();
        void this.toMenu(true);
        break;
    }
  }

  private craftRecipe(recipeId: string): void {
    const recipe = recipeById(recipeId);
    if (!recipe) return;
    if (!this.inventory.consume(recipe.cost)) {
      this.hud.toast('Not enough materials for that recipe.');
      return;
    }
    const result = recipe.result;
    let leftover = 0;
    if (result) leftover = this.inventory.add(result.item, result.qty);
    if (result && leftover > 0) {
      // Refund the materials when the bag has no room for the result.
      this.inventory.remove(result.item, result.qty - leftover);
      for (const [id, qty] of Object.entries(recipe.cost)) this.inventory.add(id, qty);
      this.hud.toast('Your bag is full.');
      return;
    }
    this.progress.addCounter('crafts');
    this.hud.toast(`Crafted ${recipe.name}. +${recipe.xp} XP`);
    this.grantXp(recipe.xp);
    this.checkQuests();
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private repairCoin(uid: string): void {
    const c = this.book.get(uid);
    if (!c) return;
    if (c.coin === 'radiant') {
      this.hud.toast('This coin is already Radiant.');
      return;
    }
    if (!this.inventory.consume(REPAIR_COST)) {
      this.hud.toast('Not enough materials. The Soul Repairer needs 2 Echo Crystals and 1 Prism Shard.');
      return;
    }
    const species = speciesById(c.speciesId);
    this.book.mend(c);
    if (this.creatureManager.companion && this.creatureManager.companion.uid === uid) {
      this.creatureManager.companion.maxHp = c.maxHp;
      this.creatureManager.companion.hp = c.maxHp;
    }
    this.progress.addCounter('repairs');
    this.hud.toast(`${c.nickname ?? species?.name ?? 'Creature'} is now Radiant. +25 XP`);
    this.grantXp(25);
    this.checkQuests();
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private buyItem(item: string): void {
    const stock = BENCH_STOCK.find((b) => b.item === item);
    if (!stock) return;
    if (this.progress.echoes < stock.price) {
      this.hud.toast('Not enough echoes.');
      return;
    }
    const leftover = this.inventory.add(item, 1);
    if (leftover > 0) {
      this.inventory.remove(item, 1 - leftover + 1);
      this.hud.toast('Your bag is full.');
      return;
    }
    this.progress.echoes -= stock.price;
    this.hud.toast(`Bought ${itemName(item)} for ${stock.price} echoes.`);
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private sellItem(item: string): void {
    const def = ITEMS[item];
    if (!def || this.inventory.count(item) < 1) return;
    this.inventory.remove(item, 1);
    this.progress.echoes += def.value;
    this.hud.toast(`Sold ${def.name} for ${def.value} echoes.`);
    this.autosaveTimer = Math.min(this.autosaveTimer, 3);
  }

  private async travelTo(biomeId: string): Promise<void> {
    if (this.busy || this.mode === 'menu') return;
    if (biomeId === this.currentBiomeId || !BIOME_ORDER.includes(biomeId as never)) return;
    this.busy = true;
    const dest = biomeById(biomeId);
    // The companion returns to its coin before the journey.
    this.syncCompanionHp();
    if (this.creatureManager.companion || this.creatureManager.summoning) this.creatureManager.recall();
    await this.fader.play(`Traveling to ${dest.name}…`, () => {
      this.enterBiome(dest.id, dest.start.x, dest.start.z, 0);
      this.hud.toast(`Welcome to ${dest.name}. ${dest.epithet}.`);
      this.checkQuests();
    });
    this.autosaveTimer = 0.5;
    this.busy = false;
  }
}

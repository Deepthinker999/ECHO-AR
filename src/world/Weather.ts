import * as THREE from 'three';
import type { WeatherKind } from './biomes';

interface WeatherConfig {
  color: number;
  size: number;
  opacity: number;
  fall: number;
  driftX: number;
  driftZ: number;
  /** Fog density added at full strength. */
  fog: number;
  /** Sun light multiplier (1 = no change). */
  light: number;
  /** Relative particle count (1 = full). */
  density: number;
}

const CONFIG: Record<WeatherKind, WeatherConfig> = {
  clear: { color: 0xffffff, size: 0.05, opacity: 0, fall: 0, driftX: 0, driftZ: 0, fog: 0, light: 1, density: 0 },
  mist: { color: 0xd8f0ff, size: 0.3, opacity: 0.16, fall: -0.2, driftX: 0.6, driftZ: 0.3, fog: 0.005, light: 0.9, density: 0.35 },
  rain: { color: 0xa9dcff, size: 0.075, opacity: 0.62, fall: -22, driftX: 2.4, driftZ: -4, fog: 0.0035, light: 0.72, density: 1 },
  snow: { color: 0xffffff, size: 0.13, opacity: 0.85, fall: -2.2, driftX: 0.9, driftZ: 0.5, fog: 0.0025, light: 0.9, density: 1 },
  blizzard: { color: 0xffffff, size: 0.16, opacity: 0.9, fall: -6.5, driftX: -11, driftZ: 3, fog: 0.007, light: 0.68, density: 1 },
  ash: { color: 0xb8a59a, size: 0.11, opacity: 0.55, fall: -1.1, driftX: 1.8, driftZ: 0.8, fog: 0.004, light: 0.8, density: 0.8 },
  embers: { color: 0xff8a3c, size: 0.1, opacity: 0.9, fall: 1.7, driftX: 2.6, driftZ: -1.2, fog: 0.002, light: 0.9, density: 0.7 },
  shards: { color: 0xc08cff, size: 0.13, opacity: 0.8, fall: -1.0, driftX: 1.2, driftZ: 1.4, fog: 0.0025, light: 0.9, density: 0.75 },
  wind: { color: 0xf1fbff, size: 0.065, opacity: 0.45, fall: 0.2, driftX: 13, driftZ: -3, fog: 0.0015, light: 1, density: 0.7 },
  dust: { color: 0xe8c88a, size: 0.14, opacity: 0.52, fall: -0.3, driftX: 7, driftZ: 2.2, fog: 0.006, light: 0.78, density: 1 },
};

const BOX = 26;

/** Local weather particles that follow the camera. Fog and light changes are applied by BiomeWorld. */
export class Weather {
  kind: WeatherKind = 'clear';
  private previous: WeatherKind = 'clear';
  private configured: WeatherKind = 'clear';
  intensity = 0;
  private blend = 1;
  private readonly points: THREE.Points;
  private readonly material: THREE.PointsMaterial;
  private readonly count: number;
  private readonly offsets: Float32Array;
  private readonly seeds: Float32Array;
  private readonly positionAttr: THREE.BufferAttribute;

  constructor(scene: THREE.Scene, count: number) {
    this.count = count;
    this.offsets = new Float32Array(count * 3);
    this.seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.offsets[i * 3] = (Math.random() - 0.5) * BOX;
      this.offsets[i * 3 + 1] = (Math.random() - 0.5) * BOX;
      this.offsets[i * 3 + 2] = (Math.random() - 0.5) * BOX;
      this.seeds[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.positionAttr);
    this.material = new THREE.PointsMaterial({
      color: 0xffffff, size: 0.1, sizeAttenuation: true, transparent: true, opacity: 0,
      depthWrite: false, fog: false, toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  setKind(kind: WeatherKind): void {
    if (kind === this.kind) return;
    this.previous = this.kind;
    this.kind = kind;
    this.blend = 0;
  }

  /** Call every frame with the active camera position. */
  update(dt: number, cameraPosition: THREE.Vector3, elapsed: number): void {
    const target = this.kind === 'clear' ? 0 : 1;
    this.intensity += (target - this.intensity) * Math.min(1, dt * 0.7);
    if (this.intensity < 0.01 && this.kind === 'clear') {
      this.intensity = 0;
      this.points.visible = false;
      return;
    }
    this.points.visible = true;

    // During a change, fade out the old weather, then switch the particle settings.
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt * 0.6);
      if (this.blend >= 0.5 && this.configured !== this.kind) {
        this.configure(this.kind);
      }
      if (this.blend >= 1) this.configure(this.kind);
    } else if (this.configured !== this.kind) {
      this.configure(this.kind);
    }

    const cfg = CONFIG[this.configured];
    const speedScale = this.blend < 0.5 ? 1 - this.blend * 1.6 : (this.blend - 0.5) * 2;
    const strength = Math.max(0, Math.min(1, this.intensity * speedScale));
    const active = Math.floor(this.count * Math.min(1, cfg.density || 1));
    const pos = this.positionAttr.array as Float32Array;
    const dtc = Math.min(dt, 0.05);
    const half = BOX / 2;

    for (let i = 0; i < active; i++) {
      const ix = i * 3;
      const seed = this.seeds[i];
      const sway = Math.sin(elapsed * 1.3 + seed) * 0.8;
      this.offsets[ix] += (cfg.driftX + sway) * dtc;
      this.offsets[ix + 1] += cfg.fall * dtc;
      this.offsets[ix + 2] += (cfg.driftZ + Math.cos(elapsed + seed) * 0.5) * dtc;

      // Wrap inside a box around the camera.
      for (let a = 0; a < 3; a++) {
        const v = this.offsets[ix + a];
        if (v > half) this.offsets[ix + a] = v - BOX;
        else if (v < -half) this.offsets[ix + a] = v + BOX;
      }
      pos[ix] = cameraPosition.x + this.offsets[ix];
      pos[ix + 1] = cameraPosition.y + this.offsets[ix + 1];
      pos[ix + 2] = cameraPosition.z + this.offsets[ix + 2];
    }
    // Push unused particles far away so they are not drawn.
    for (let i = active; i < this.count; i++) {
      pos[i * 3] = 0;
      pos[i * 3 + 1] = -9999;
      pos[i * 3 + 2] = 0;
    }
    this.positionAttr.needsUpdate = true;
    this.material.opacity = cfg.opacity * strength;
  }

  private configure(kind: WeatherKind): void {
    const cfg = CONFIG[kind];
    this.configured = kind;
    this.material.color.setHex(cfg.color);
    this.material.size = cfg.size;
  }

  /** Fog density added by the current weather. */
  fogAdd(): number {
    return CONFIG[this.configured].fog * this.intensity * (this.blend < 0.5 ? 1 - this.blend * 1.6 : (this.blend - 0.5) * 2);
  }

  /** Light multiplier from the current weather. */
  lightScale(): number {
    return 1 + (CONFIG[this.configured].light - 1) * Math.min(1, this.intensity);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }

  /** Keep the old weather name referenced for save/load extensions. */
  get previousKind(): WeatherKind {
    return this.previous;
  }
}

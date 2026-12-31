import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './noise';

/**
 * Day/night cycle clock. Time 0.0 is sunrise (06:00), 0.25 is noon, 0.5 is sunset,
 * 0.75 is midnight. It also derives sky colors, sun direction and light levels,
 * so the sky, fog, water and lights always agree with each other.
 */

export interface SkyState {
  top: THREE.Color;
  horizon: THREE.Color;
  lower: THREE.Color;
  sunColor: THREE.Color;
  sunDir: THREE.Vector3;
  dayFactor: number;
  nightFactor: number;
  duskFactor: number;
}

const DAY_TOP = new THREE.Color(0x2a74cc);
const DAY_HORIZON = new THREE.Color(0xc9ecff);
const DAY_LOWER = new THREE.Color(0x4b8fb5);

const DUSK_TOP = new THREE.Color(0x2b2f72);
const DUSK_HORIZON = new THREE.Color(0xff8a52);

const NIGHT_TOP = new THREE.Color(0x030817);
const NIGHT_HORIZON = new THREE.Color(0x0f1a3c);
const NIGHT_LOWER = new THREE.Color(0x060d17);

const DAY_SUN = new THREE.Color(0xfff1cf);
const DUSK_SUN = new THREE.Color(0xff7a3a);
const NIGHT_SUN = new THREE.Color(0x9fb4ff);

export class TimeOfDay {
  /** Length of one full day in seconds. */
  readonly cycleSeconds: number;
  /** Cycle position in [0, 1). Starts mid-morning. */
  time = 0.1;
  /** 1-based day counter. */
  day = 1;
  private total = 0;

  readonly state: SkyState = {
    top: new THREE.Color(),
    horizon: new THREE.Color(),
    lower: new THREE.Color(),
    sunColor: new THREE.Color(),
    sunDir: new THREE.Vector3(0, 1, 0),
    dayFactor: 1,
    nightFactor: 0,
    duskFactor: 0,
  };

  constructor(cycleSeconds = 300) {
    this.cycleSeconds = cycleSeconds;
    this.update(0);
  }

  /** Jump to a saved clock position without changing the day counter formula. */
  setClock(time: number, day: number): void {
    this.day = Math.max(1, Math.floor(day));
    this.time = ((time % 1) + 1) % 1;
    this.total = (this.day - 1) * this.cycleSeconds + this.time * this.cycleSeconds;
    this.update(0);
  }

  update(dt: number): void {
    this.total += dt;
    this.time = (this.time + dt / this.cycleSeconds) % 1;
    this.day = 1 + Math.floor(this.total / this.cycleSeconds);

    const angle = this.time * Math.PI * 2;
    const elevation = Math.sin(angle);
    const s = this.state;

    s.sunDir.set(Math.cos(angle) * 0.72, elevation, 0.42).normalize();

    const day = smoothstep(-0.1, 0.2, elevation);
    const night = 1 - smoothstep(-0.18, 0.02, elevation);
    const dusk = clamp(1 - Math.abs(elevation) / 0.32, 0, 1);

    s.dayFactor = day;
    s.nightFactor = night;
    s.duskFactor = dusk;

    s.top.copy(NIGHT_TOP).lerp(DAY_TOP, day).lerp(DUSK_TOP, dusk * 0.55);
    s.horizon.copy(NIGHT_HORIZON).lerp(DAY_HORIZON, day).lerp(DUSK_HORIZON, dusk * 0.9);
    s.lower.copy(NIGHT_LOWER).lerp(DAY_LOWER, day);
    s.sunColor.copy(NIGHT_SUN).lerp(DAY_SUN, day).lerp(DUSK_SUN, dusk * 0.95);
  }

  /** Light direction used for shading. It stays above the horizon (moon at night). */
  getLightDirection(target: THREE.Vector3): THREE.Vector3 {
    const s = this.state;
    if (s.sunDir.y > 0.02) {
      return target.copy(s.sunDir).setY(Math.max(s.sunDir.y, 0.2)).normalize();
    }
    // Moonlight comes from the opposite side of the sky.
    return target.set(-s.sunDir.x, Math.max(-s.sunDir.y, 0.35), -s.sunDir.z).normalize();
  }

  /** Returns the light color blended toward moon-blue at night. */
  getLightColor(target: THREE.Color): THREE.Color {
    const s = this.state;
    target.copy(s.sunColor);
    if (s.sunDir.y <= 0.02) {
      target.copy(NIGHT_SUN);
    }
    return target;
  }

  /** 24-hour clock label, for example "08:24". */
  getClockText(): string {
    const hoursTotal = (this.time * 24 + 6) % 24;
    const hours = Math.floor(hoursTotal);
    const minutes = Math.floor((hoursTotal - hours) * 60);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  /** Day + clock label for the HUD. */
  getLabel(): string {
    return `${this.getClockText()} · Day ${this.day}`;
  }

  getDayProgress(): number {
    return lerp(0, 1, this.time);
  }
}

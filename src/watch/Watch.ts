import * as THREE from 'three';
import type { Creature } from '../creatures/Creature';
import type { CreatureManager } from '../creatures/CreatureManager';

export interface WatchSnapshot {
  target: {
    name: string;
    speciesId: string;
    level: number;
    temper: string;
    rarity: string;
    hp: number;
    maxHp: number;
    sanity: number;
    maxSanity: number;
    scanned: boolean;
    shaded: boolean;
    chance: number;
  } | null;
  scan: number;
  scanning: boolean;
}

export interface WatchUpdate {
  newlyScanned: Creature | null;
}

const SCAN_SECONDS = 1.2;
const SCAN_RANGE = 18;

/**
 * The ECHO Watch targeting logic: picks the creature nearest the centre of view,
 * runs the scan timer and computes the capture chance from sanity, health and gear.
 */
export class Watch {
  target: Creature | null = null;
  scanProgress = 0;
  scanning = false;
  private readonly look = new THREE.Vector3();
  private readonly toCreature = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly aimPoint = new THREE.Vector2();
  private lastTarget: Creature | null = null;
  captureBonus = 0;

  /**
   * Run once per frame. `scanHeld` is true while SCAN is held or the Q key is down.
   * `aimNdc` (optional) aims the watch at a hand cursor instead of the screen centre.
   */
  update(
    dt: number,
    camera: THREE.Camera,
    manager: CreatureManager,
    scanHeld: boolean,
    extraBonus = 0,
    aimNdc?: { x: number; y: number },
  ): WatchUpdate {
    this.captureBonus = extraBonus;
    if (aimNdc) {
      this.aimPoint.set(aimNdc.x, aimNdc.y);
      this.raycaster.setFromCamera(this.aimPoint, camera);
      this.look.copy(this.raycaster.ray.direction).normalize();
    } else {
      camera.getWorldDirection(this.look);
    }

    let best: Creature | null = null;
    let bestScore = -1;
    for (const c of manager.aliveWild()) {
      this.toCreature.set(c.position.x, c.position.y + 0.85 * c.species.size, c.position.z).sub(camera.position);
      const dist = this.toCreature.length();
      if (dist > SCAN_RANGE || dist < 0.5) continue;
      this.toCreature.divideScalar(dist);
      const dot = this.toCreature.dot(this.look);
      // ~15 degree cone. Larger creatures get a small bonus so aiming is forgiving.
      const threshold = 0.962 - Math.min(0.03, c.species.size * 0.015);
      if (dot < threshold) continue;
      const score = dot - dist * 0.0006;
      if (score > bestScore) { bestScore = score; best = c; }
    }

    for (const c of manager.aliveWild()) {
      if (c !== best) c.setMarker('none');
    }

    if (best !== this.target) {
      this.target = best;
      this.scanProgress = 0;
    }
    if (this.target) this.target.setMarker(this.target.scanned ? 'scanned' : 'raw');

    let newlyScanned: Creature | null = null;
    this.scanning = Boolean(this.target && scanHeld);
    if (this.target && scanHeld) {
      if (!this.target.scanned) {
        this.scanProgress = Math.min(1, this.scanProgress + dt / SCAN_SECONDS);
        if (this.scanProgress >= 1) {
          this.target.scanned = true;
          this.scanProgress = 0;
          newlyScanned = this.target;
        }
      } else {
        this.scanProgress = 1;
      }
    } else if (this.scanProgress > 0) {
      this.scanProgress = Math.max(0, this.scanProgress - dt * 2.5);
    }
    if (this.target?.scanned) this.scanProgress = 1;
    if (this.target !== this.lastTarget) this.lastTarget = this.target;
    return { newlyScanned };
  }

  /** Capture chance in [0.08, 0.95] from calmness, health, species and carried gear. */
  chanceFor(c: Creature): number {
    const calm = 1 - c.sanity / Math.max(1, c.maxSanity);
    const weak = 1 - c.hp / Math.max(1, c.maxHp);
    let chance = 0.32 + calm * 0.42 + weak * 0.22 + c.species.captureEase + this.captureBonus;
    if (c.species.temper === 'skittish') chance += 0.05;
    if (c.hostile && c.sanity > 50) chance -= 0.1;
    if (c.shaded) chance -= 0.06;
    return Math.max(0.08, Math.min(0.95, chance));
  }

  snapshot(manager: CreatureManager): WatchSnapshot {
    const c = this.target;
    if (!c || !manager.aliveWild().includes(c)) {
      return { target: null, scan: this.scanProgress, scanning: this.scanning };
    }
    return {
      target: {
        name: c.displayName,
        speciesId: c.species.id,
        level: c.level,
        temper: c.species.temper,
        rarity: c.species.rarity,
        hp: c.hp,
        maxHp: c.maxHp,
        sanity: c.sanity,
        maxSanity: c.maxSanity,
        scanned: c.scanned,
        shaded: c.shaded,
        chance: this.chanceFor(c),
      },
      scan: c.scanned ? 1 : this.scanProgress,
      scanning: this.scanning,
    };
  }

  clear(manager: CreatureManager): void {
    this.target = null;
    this.scanProgress = 0;
    this.scanning = false;
    for (const c of manager.aliveWild()) c.setMarker('none');
  }
}

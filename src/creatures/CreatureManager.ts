import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';
import { createRng } from '../world/noise';
import type { BiomeDef } from '../world/biomes';
import { Creature } from './Creature';
import { Effects } from './Effects';
import { speciesById, type SpeciesDef } from './creatureData';
import type { CapturedCreature } from './CreatureBook';

export interface ManagerCallbacks {
  onToast: (message: string) => void;
  onPlayerDamage: (amount: number, source: Creature) => void;
  onWildDefeated: (creature: Creature, byCompanion: boolean) => void;
  onCompanionHp: (uid: string, hp: number) => void;
  onCompanionSummoned: (uid: string) => void;
  onCompanionDown: (uid: string) => void;
  onCompanionRecall: (uid: string) => void;
}

interface PendingSummon {
  captured: CapturedCreature;
  species: SpeciesDef;
  position: THREE.Vector3;
}

const PORTAL_SECONDS = 1.15;

/**
 * Owns every wild creature in the active biome, plus the single summoned companion.
 * Wild creatures wander, flee, guard or chase based on temperament and sanity.
 */
export class CreatureManager {
  wild: Creature[] = [];
  companion: Creature | null = null;

  private readonly quality: QualitySettings;
  private readonly callbacks: ManagerCallbacks;
  private parent: THREE.Object3D;
  private effects: Effects;

  private def: BiomeDef | null = null;
  private heightAt: (x: number, z: number) => number = () => 0;
  private waterLevel = -0.5;
  private radius = 80;
  private targetCount = 0;
  private respawnTimer = 0;
  private spawnSeed = 1;
  private spawnCounter = 0;

  private portalTimer = 0;
  private pending: PendingSummon | null = null;
  private lodClock = 0;

  constructor(parent: THREE.Object3D, quality: QualitySettings, effects: Effects, callbacks: ManagerCallbacks) {
    this.parent = parent;
    this.quality = quality;
    this.effects = effects;
    this.callbacks = callbacks;
  }

  /** Switch the manager to a biome scene and spawn its wild creatures. */
  setBiome(def: BiomeDef, scene: THREE.Scene, effects: Effects): void {
    this.clearAll();
    this.def = def;
    this.parent = scene;
    this.effects = effects;
    this.heightAt = def.heightAt;
    this.waterLevel = def.waterLevel;
    this.radius = def.radius;
    this.spawnSeed = 100 + def.tier * 57;
    this.spawnCounter = 0;
    this.targetCount = 0;
    for (const entry of def.spawns) {
      this.targetCount += Math.max(1, Math.round(entry.count * (this.quality.level === 'high' ? 1 : 0.7)));
    }
    this.fillWild();
  }

  private randomSpot(minR: number, maxR: number): { x: number; z: number } | null {
    const rng = createRng(this.spawnSeed + this.spawnCounter * 31 + 7);
    for (let tries = 0; tries < 50; tries++) {
      const angle = rng() * Math.PI * 2;
      const r = minR + Math.sqrt(rng()) * Math.max(1, maxR - minR);
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      if (Math.hypot(x, z) < 12) continue;
      if (this.heightAt(x, z) < this.waterLevel + 0.45) continue;
      return { x, z };
    }
    return null;
  }

  private spawnOne(speciesId: string, nearPlayer?: THREE.Vector3): void {
    if (!this.def) return;
    const species = speciesById(speciesId);
    if (!species) return;
    this.spawnCounter += 1;
    const rng = createRng(this.spawnSeed * 13 + this.spawnCounter * 97);
    let spot: { x: number; z: number } | null = null;
    if (nearPlayer) {
      for (let tries = 0; tries < 20; tries++) {
        const a = rng() * Math.PI * 2;
        const r = 24 + rng() * 18;
        const x = nearPlayer.x + Math.cos(a) * r;
        const z = nearPlayer.z + Math.sin(a) * r;
        if (Math.hypot(x, z) < 13) continue;
        if (this.heightAt(x, z) < this.waterLevel + 0.45) continue;
        spot = { x, z };
        break;
      }
    }
    spot = spot ?? this.randomSpot(16, this.def.radius * 0.72);
    if (!spot) return;

    const maxLevel = Math.max(2, this.def.tier * 2 + 1);
    const level = 1 + Math.floor(rng() * maxLevel);
    const shadeChance = 0.08 + this.def.tier * 0.015 + (species.rarity === 'rare' ? 0.08 : 0);
    const shaded = rng() < shadeChance;
    const c = new Creature(species, level, shaded, this.quality, this.parent);
    c.placeOnGround(spot.x, spot.z, this.heightAt);
    c.yaw = rng() * Math.PI * 2;
    c.root.rotation.y = c.yaw;
    this.wild.push(c);
  }

  private fillWild(): void {
    if (!this.def) return;
    if (this.wild.length === 0) {
      // Initial population: spread species across the island.
      for (const entry of this.def.spawns) {
        const n = Math.max(1, Math.round(entry.count * (this.quality.level === 'high' ? 1 : 0.7)));
        for (let i = 0; i < n; i++) this.spawnOne(entry.speciesId);
      }
      return;
    }
    // Respawn one creature at a time away from the player.
    const entries = this.def.spawns;
    const pick = entries[this.spawnCounter % entries.length];
    this.spawnOne(pick.speciesId, this.playerRef);
  }

  private playerRef: THREE.Vector3 | undefined;

  private clearWild(): void {
    for (const c of this.wild) c.dispose(this.parent);
    this.wild = [];
  }

  private clearCompanion(): void {
    if (this.companion) {
      this.companion.dispose(this.parent);
      this.companion = null;
    }
    this.pending = null;
    this.portalTimer = 0;
  }

  clearAll(): void {
    this.clearWild();
    this.clearCompanion();
  }

  /**
   * Echo pulse: calms every wild creature in range. Returns how many were affected.
   */
  calmArea(center: THREE.Vector3, radius: number, amount: number): number {
    let n = 0;
    for (const c of this.wild) {
      if (c.hp <= 0) continue;
      const d = Math.hypot(c.position.x - center.x, c.position.z - center.z);
      if (d > radius + c.radius) continue;
      c.calm(amount);
      if (c.species.temper === 'skittish') c.fleeTimer = Math.max(c.fleeTimer, 2.2);
      c.state = c.hp > 0 && c.sanity <= 26 ? 'alert' : c.state;
      c.sanity = Math.min(c.sanity, c.maxSanity);
      n += 1;
    }
    return n;
  }

  /** Remove a wild creature after a successful capture (no defeat rewards). */
  removeCaptured(c: Creature): void {
    const i = this.wild.indexOf(c);
    if (i >= 0) this.wild.splice(i, 1);
    c.dispose(this.parent);
    if (this.def) this.respawnTimer = Math.min(this.respawnTimer, 5);
  }

  private defeat(c: Creature, byCompanion: boolean): void {
    const i = this.wild.indexOf(c);
    if (i < 0) return;
    this.wild.splice(i, 1);
    const pos = c.position.clone();
    const color = c.shaded ? 0xb388ff : c.species.colors.glow;
    c.dispose(this.parent);
    this.effects.burst(new THREE.Vector3(pos.x, pos.y + 0.4, pos.z), color, 16);
    this.callbacks.onWildDefeated(c, byCompanion);
    if (this.def) this.respawnTimer = Math.min(this.respawnTimer, 14);
  }

  /**
   * Begin the summoning sequence. Returns false when the portal is already opening.
   */
  summon(captured: CapturedCreature, species: SpeciesDef, portalPosition: THREE.Vector3): boolean {
    if (this.portalTimer > 0) return false;
    if (this.companion) {
      this.callbacks.onCompanionHp(this.companion.uid, this.companion.hp);
      this.callbacks.onCompanionRecall(this.companion.uid);
      this.companion.dispose(this.parent);
      this.companion = null;
    }
    let y = this.heightAt(portalPosition.x, portalPosition.z);
    if (y < this.waterLevel + 0.2 || Math.hypot(portalPosition.x, portalPosition.z) > this.radius * 0.95) {
      y = this.heightAt(0, 3);
      portalPosition.set(0, y, 3);
    } else {
      portalPosition.y = y;
    }
    this.pending = { captured, species, position: portalPosition.clone() };
    this.portalTimer = PORTAL_SECONDS;
    this.effects.summonPortal(portalPosition, captured.shaded ? 0xb388ff : species.colors.glow, PORTAL_SECONDS);
    return true;
  }

  /** Instantly place a companion beside the player (used when loading a save). */
  restoreCompanion(captured: CapturedCreature, species: SpeciesDef, playerPosition: THREE.Vector3): void {
    if (this.companion) this.companion.dispose(this.parent);
    const c = new Creature(species, captured.level, captured.shaded, this.quality, this.parent);
    c.isCompanion = true;
    c.uid = captured.uid;
    c.state = 'companion';
    c.maxHp = captured.maxHp;
    c.maxSanity = 100;
    c.hp = Math.max(1, captured.hp);
    c.sanity = 100;
    c.placeOnGround(playerPosition.x + 1.8, playerPosition.z + 1.2, this.heightAt);
    this.companion = c;
  }

  /** Recall the companion (or cancel an opening portal). */
  recall(): boolean {
    if (this.companion) {
      this.callbacks.onCompanionHp(this.companion.uid, this.companion.hp);
      this.callbacks.onCompanionRecall(this.companion.uid);
      this.companion.dispose(this.parent);
      this.companion = null;
      return true;
    }
    if (this.pending) {
      this.pending = null;
      this.portalTimer = 0;
      return true;
    }
    return false;
  }

  get summoning(): boolean {
    return this.pending !== null && this.portalTimer > 0;
  }

  get companionSpecies(): SpeciesDef | null {
    return this.companion?.species ?? null;
  }

  update(dt: number, elapsed: number, playerPosition: THREE.Vector3): void {
    if (!this.def) return;
    this.playerRef = playerPosition;
    this.lodClock += dt;
    const runFar = this.lodClock >= 0.2;
    if (runFar) this.lodClock = 0;

    // --- Summoning portal finishes ---
    if (this.portalTimer > 0 && this.pending) {
      this.portalTimer -= dt;
      if (this.portalTimer <= 0) {
        const p = this.pending;
        this.pending = null;
        const c = new Creature(p.species, p.captured.level, p.captured.shaded, this.quality, this.parent);
        c.isCompanion = true;
        c.uid = p.captured.uid;
        c.state = 'companion';
        c.maxHp = p.captured.maxHp;
        c.maxSanity = 100;
        c.hp = Math.max(1, p.captured.hp);
        c.sanity = 100;
        c.placeOnGround(p.position.x, p.position.z, this.heightAt);
        this.companion = c;
        this.effects.burst(new THREE.Vector3(p.position.x, p.position.y + 0.6, p.position.z), p.species.colors.glow, 18);
        this.callbacks.onCompanionSummoned(p.captured.uid);
      }
    }

    // --- Wild AI ---
    const defeated: { c: Creature; byCompanion: boolean }[] = [];
    for (const c of this.wild) {
      if (c.hp <= 0) {
        defeated.push({ c, byCompanion: false });
        continue;
      }
      const dx = playerPosition.x - c.position.x;
      const dz = playerPosition.z - c.position.z;
      const dist = Math.hypot(dx, dz);
      const far = dist > 55;
      c.setLod(far);
      if (far && !runFar) {
        c.moveSpeedNow = 0;
        c.update(dt, elapsed, dist);
        continue;
      }
      const stepDt = far ? Math.max(dt, 0.2) : dt;
      this.updateWildAI(c, stepDt, dist, dx, dz, playerPosition);
      c.update(dt, elapsed, dist);
    }
    for (const d of defeated) this.defeat(d.c, d.byCompanion);

    // --- Companion AI ---
    if (this.companion) this.updateCompanion(dt, elapsed, playerPosition);

    // --- Respawn control ---
    if (this.wild.length < this.targetCount) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.fillWild();
        this.respawnTimer = 7 + Math.random() * 5;
      }
    }
  }

  private updateWildAI(c: Creature, dt: number, dist: number, dx: number, dz: number, playerPosition: THREE.Vector3): void {
    const species = c.species;
    const calm = c.sanity <= 26;
    const canAggro = c.hostile && !calm;

    // Shy creatures keep their distance.
    if (species.temper === 'skittish' && (dist < 7 || c.fleeTimer > 0)) {
      c.state = 'flee';
      const ok = c.step(-dx, -dz, species.speed * 1.2, dt, this.heightAt, this.waterLevel, this.radius);
      if (!ok) {
        // Slide sideways when the shore blocks the escape.
        c.step(-dz, dx, species.speed * 1.1, dt, this.heightAt, this.waterLevel, this.radius);
      }
      return;
    }

    const aggroRange = species.temper === 'aggressive' ? 10 : 6.5;
    if (canAggro && dist < aggroRange) {
      c.state = dist < 2.0 ? 'attack' : 'chase';
      if (dist > 1.75) {
        if (!c.step(dx, dz, species.speed * 1.08, dt, this.heightAt, this.waterLevel, this.radius)) {
          c.step(-dz, dx, species.speed * 0.8, dt, this.heightAt, this.waterLevel, this.radius);
        }
      } else {
        c.moveSpeedNow = 0;
        c.face(dx, dz, dt, 10);
        if (c.attackCooldown <= 0) {
          c.attackCooldown = 1.55;
          const dmg = Math.round(species.attack * (1 + 0.08 * (c.level - 1)));
          this.callbacks.onPlayerDamage(dmg, c);
        }
      }
      return;
    }

    // Calm creatures (passive, or hostile ones soothed by pulses) approach softly when close.
    if (species.temper === 'passive' && !calm && dist < 13 && dist > 3.6) {
      c.state = 'alert';
      const ok = c.step(dx, dz, species.speed * 0.45, dt, this.heightAt, this.waterLevel, this.radius);
      if (ok) return;
    }

    // Default: slow wander.
    c.state = 'wander';
    c.wanderTimer -= dt;
    if (c.wanderTimer <= 0) {
      c.wanderTimer = 2.5 + Math.random() * 3.5;
      const a = Math.random() * Math.PI * 2;
      c.wanderDx = Math.cos(a);
      c.wanderDz = Math.sin(a);
    }
    // Drift back toward the island if far out.
    const r = Math.hypot(c.position.x, c.position.z);
    if (r > this.radius * 0.8) {
      c.wanderDx = -c.position.x / r;
      c.wanderDz = -c.position.z / r;
      c.wanderTimer = 2;
    }
    const speed = species.speed * (calm ? 0.42 : 0.58);
    if (c.wanderTimer > 0.2 && Math.hypot(c.wanderDx, c.wanderDz) > 0.01) {
      const ok = c.step(c.wanderDx, c.wanderDz, speed, dt, this.heightAt, this.waterLevel, this.radius);
      if (!ok) c.wanderTimer = 0;
    } else {
      c.moveSpeedNow = 0;
    }
    // Light avoidance so creatures do not bunch up exactly on the player.
    if (dist < 2.2) {
      c.step(-dx, -dz, species.speed * 0.8, dt, this.heightAt, this.waterLevel, this.radius);
    }
    void playerPosition;
  }

  private updateCompanion(dt: number, elapsed: number, playerPosition: THREE.Vector3): void {
    const comp = this.companion;
    if (!comp) return;
    const species = comp.species;

    if (comp.hp <= 0) {
      const uid = comp.uid;
      this.effects.burst(new THREE.Vector3(comp.position.x, comp.position.y + 0.6, comp.position.z), 0xb388ff, 16);
      comp.dispose(this.parent);
      this.companion = null;
      this.callbacks.onCompanionHp(uid, 0);
      this.callbacks.onCompanionDown(uid);
      return;
    }

    const pdx = playerPosition.x - comp.position.x;
    const pdz = playerPosition.z - comp.position.z;
    const pd = Math.hypot(pdx, pdz);

    // Teleport back if left far behind.
    if (pd > 26) {
      comp.placeOnGround(playerPosition.x + 1.6, playerPosition.z + 1.4, this.heightAt);
    }

    // Find the nearest hostile wild creature that is still fierce.
    let target: Creature | null = null;
    let best = 12;
    for (const w of this.wild) {
      if (w.hp <= 0 || !w.hostile || w.sanity <= 26) continue;
      const d = Math.hypot(w.position.x - comp.position.x, w.position.z - comp.position.z);
      if (d < best) { best = d; target = w; }
    }

    comp.state = 'companion';
    if (target) {
      const dx = target.position.x - comp.position.x;
      const dz = target.position.z - comp.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.9) {
        if (!comp.step(dx, dz, species.speed * 1.2, dt, this.heightAt, this.waterLevel, this.radius)) {
          comp.step(-dz, dx, species.speed * 0.9, dt, this.heightAt, this.waterLevel, this.radius);
        }
      } else {
        comp.moveSpeedNow = 0;
        comp.face(dx, dz, dt, 10);
        if (comp.attackCooldown <= 0) {
          comp.attackCooldown = 1.25;
          const dmg = 6 + species.attack * 0.65 + comp.level * 1.7;
          const dead = target.takeDamage(dmg);
          this.effects.burst(new THREE.Vector3(target.position.x, target.position.y + 0.8, target.position.z), 0x5ef2ff, 8);
          if (dead) {
            const idx = this.wild.indexOf(target);
            if (idx >= 0) {
              this.wild.splice(idx, 1);
              const pos = target.position.clone();
              target.dispose(this.parent);
              this.effects.burst(new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), 0xffd166, 14);
              this.callbacks.onWildDefeated(target, true);
              this.respawnTimer = Math.min(this.respawnTimer, 14);
            }
          }
        }
      }
    } else if (pd > 3.4) {
      comp.step(pdx, pdz, this.calculateCompanionSpeed(comp, species.speed), dt, this.heightAt, this.waterLevel, this.radius);
    } else {
      comp.moveSpeedNow = 0;
      if (pd > 0.1) comp.face(pdx, pdz, dt, 5);
    }
    comp.update(dt, elapsed, pd);
    // Companions slowly recover health next to the keeper.
    if (comp.hp < comp.maxHp) comp.hp = Math.min(comp.maxHp, comp.hp + 1.2 * dt);
  }

  private calculateCompanionSpeed(comp: Creature, base: number): number {
    const d = Math.hypot(comp.position.x - (this.playerRef?.x ?? 0), comp.position.z - (this.playerRef?.z ?? 0));
    return base * (d > 9 ? 1.55 : 1.15);
  }

  /** Wild creatures that are alive and can be targeted by the watch. */
  aliveWild(): Creature[] {
    return this.wild.filter((c) => c.hp > 0);
  }
}

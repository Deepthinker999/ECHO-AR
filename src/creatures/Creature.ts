import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';
import { clamp } from '../world/noise';
import { buildCreatureVisual, type CreatureVisual } from './CreatureMesh';
import type { SpeciesDef } from './creatureData';

export type CreatureState = 'wander' | 'alert' | 'flee' | 'chase' | 'attack' | 'companion';

/** A living creature in the world (wild or summoned companion). */
export class Creature {
  readonly species: SpeciesDef;
  readonly level: number;
  readonly shaded: boolean;
  readonly hostile: boolean;
  readonly root = new THREE.Group();
  readonly position = new THREE.Vector3();

  hp: number;
  maxHp: number;
  sanity: number;
  maxSanity: number;
  state: CreatureState = 'wander';
  scanned = false;
  isCompanion = false;
  yaw = 0;
  radius: number;
  moveSpeedNow = 0;
  attackCooldown = 0;

  wanderTimer = 0;
  wanderDx = 0;
  wanderDz = 0;
  fleeTimer = 0;
  alertTimer = 0;
  hitFlash = 0;
  /** For companions: the book uid that owns this creature. */
  uid = '';

  private readonly visual: CreatureVisual;
  private readonly marker: THREE.Mesh;
  private readonly markerMat: THREE.MeshBasicMaterial;
  private readonly markerColor: THREE.Color;
  private phase = 0;
  private far = false;
  private farApplied = false;

  constructor(species: SpeciesDef, level: number, shaded: boolean, quality: QualitySettings, parent: THREE.Object3D) {
    this.species = species;
    this.level = level;
    this.shaded = shaded;
    this.hostile = species.temper === 'aggressive' || species.temper === 'territorial';
    this.maxHp = Math.round(species.hp * (1 + 0.14 * (level - 1)));
    this.hp = this.maxHp;
    this.maxSanity = shaded ? 60 : 100;
    this.sanity = shaded ? 34 : 74;
    this.radius = 0.65 * species.size;

    this.root.name = `creature-${species.id}`;
    this.visual = buildCreatureVisual(species, shaded, quality);
    this.root.add(this.visual.group);

    this.markerColor = new THREE.Color(0x5ef2ff);
    this.markerMat = new THREE.MeshBasicMaterial({
      color: 0x5ef2ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
    });
    const ring = new THREE.RingGeometry(1.0, 1.12, 36);
    ring.rotateX(-Math.PI / 2);
    this.marker = new THREE.Mesh(ring, this.markerMat);
    this.marker.position.y = 0.08;
    this.marker.scale.setScalar(1.0 * species.size);
    this.marker.visible = false;
    this.root.add(this.marker);
    parent.add(this.root);
  }

  get displayName(): string {
    return `${this.shaded ? 'Shaded ' : ''}${this.species.name}`;
  }

  setPosition(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.root.position.copy(this.position);
  }

  placeOnGround(x: number, z: number, heightAt: (x: number, z: number) => number): void {
    this.position.set(x, heightAt(x, z), z);
    this.root.position.copy(this.position);
  }

  face(dx: number, dz: number, dt: number, turn = 7): void {
    if (Math.abs(dx) + Math.abs(dz) < 0.0001) return;
    const target = Math.atan2(dx, dz);
    let diff = target - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * turn);
    this.root.rotation.y = this.yaw;
  }

  /**
   * Step in a direction on the terrain. Returns false if deep water or the island edge blocked the move.
   */
  step(dx: number, dz: number, speed: number, dt: number, heightAt: (x: number, z: number) => number, waterLevel: number, radius: number): boolean {
    const len = Math.hypot(dx, dz);
    this.moveSpeedNow = speed;
    if (len < 0.001) return false;
    dx /= len; dz /= len;
    const nx = this.position.x + dx * speed * dt;
    const nz = this.position.z + dz * speed * dt;
    if (heightAt(nx, nz) < waterLevel + 0.2 || Math.hypot(nx, nz) > radius * 0.9) return false;
    this.position.set(nx, heightAt(nx, nz), nz);
    this.root.position.copy(this.position);
    this.face(dx, dz, dt);
    return true;
  }

  takeDamage(amount: number): boolean {
    this.hp = Math.max(0, this.hp - amount);
    this.sanity = Math.max(0, this.sanity - 3);
    this.hitFlash = 0.25;
    return this.hp <= 0;
  }

  calm(amount: number): void {
    this.sanity = clamp(this.sanity - amount, 0, this.maxSanity);
  }

  /** Show or hide the target ring. Gold = scanned, cyan = unscanned. */
  setMarker(mode: 'none' | 'raw' | 'scanned'): void {
    this.marker.visible = mode !== 'none';
    if (mode !== 'none') {
      this.markerColor.setHex(mode === 'scanned' ? 0xffd166 : 0x5ef2ff);
      this.markerMat.color.copy(this.markerColor);
    }
  }

  /** Distance-based detail level: hide small parts and the marker update far from the player. */
  setLod(far: boolean): void {
    this.far = far;
    if (far === this.farApplied) return;
    this.farApplied = far;
    for (const d of this.visual.details) d.visible = !far;
  }

  /** Per-frame visuals and timers. `moving` reflects this frame's AI speed. */
  update(dt: number, elapsed: number, playerDistance: number): void {
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.fleeTimer = Math.max(0, this.fleeTimer - dt);
    this.alertTimer = Math.max(0, this.alertTimer - dt);

    // Sanity slowly recovers when the keeper gives the creature space.
    if (!this.isCompanion && playerDistance > 9 && this.sanity < this.maxSanity) {
      this.sanity = Math.min(this.maxSanity, this.sanity + 1.3 * dt);
    }

    const speed = this.moveSpeedNow;
    const moveAmp = clamp(speed / Math.max(1.2, this.species.speed), 0, 1);
    const body = this.visual.body;
    this.phase += dt * (2.2 + speed * 2.3);
    if (speed < 0.05) this.moveSpeedNow = 0;

    // Hit flash tint.
    const s = 0.25;
    if (this.hitFlash > 0) body.position.x = Math.sin(elapsed * 90) * 0.04;
    else body.position.x = 0;
    void s;

    if (this.species.shape === 'quad') {
      const legCount = this.visual.legs.length;
      for (let i = 0; i < legCount; i++) {
        const phase = (i === 0 || i === 3) ? 0 : Math.PI;
        this.visual.legs[i].rotation.x = Math.sin(this.phase + phase) * 0.62 * moveAmp;
      }
      body.position.y = Math.abs(Math.sin(this.phase)) * 0.05 * moveAmp;
      if (this.visual.head) this.visual.head.rotation.x = Math.sin(this.phase * 2) * 0.04 * moveAmp;
    } else if (this.species.shape === 'wing') {
      const flap = Math.sin(elapsed * 2.0 + this.phase * 2.4) * (0.18 + 0.55 * moveAmp) + 0.16;
      this.visual.wings.forEach((w, i) => {
        w.rotation.z = (i === 0 ? 1 : -1) * flap;
      });
      body.position.y = 0.28 + Math.sin(elapsed * 1.7) * 0.08 + Math.abs(Math.sin(this.phase * 2)) * 0.12 * moveAmp;
      if (this.visual.head) this.visual.head.rotation.x = Math.sin(elapsed * 1.9) * 0.05;
    } else if (this.species.shape === 'blob') {
      const hop = Math.abs(Math.sin(this.phase)) * 0.26 * moveAmp;
      body.position.y = hop + Math.sin(elapsed * 2.1) * 0.025;
      const squash = 1 + Math.sin(this.phase * 2) * 0.07 * moveAmp;
      body.scale.set(1 + (1 - squash) * 0.5, squash, 1 + (1 - squash) * 0.5);
      this.visual.legs.forEach((l, i) => { l.rotation.x = Math.sin(this.phase + i * Math.PI) * 0.5 * moveAmp; });
    } else if (this.species.shape === 'golem') {
      this.visual.legs.forEach((l, i) => {
        const phase = i < 2 ? Math.PI : 0;
        l.rotation.x = Math.sin(this.phase * 0.8 + phase) * 0.38 * moveAmp;
      });
      body.position.y = Math.abs(Math.sin(this.phase * 0.8)) * 0.035 * moveAmp;
      body.rotation.z = Math.sin(this.phase * 0.8) * 0.035 * moveAmp;
    } else {
      // Serpent wave.
      body.position.y = Math.sin(elapsed * 1.8) * 0.035;
      this.visual.segments.forEach((seg, i) => {
        seg.position.x = Math.sin(elapsed * 4.2 - i * 0.95) * 0.17 * (i === 0 ? 0.3 : 1) * (0.45 + 0.55 * moveAmp + 0.2);
        seg.rotation.y = Math.cos(elapsed * 4.2 - i * 0.95) * 0.28;
      });
      if (this.visual.head) this.visual.head.rotation.y = Math.sin(elapsed * 2.3) * 0.18;
    }

    if (this.visual.tail) this.visual.tail.rotation.y = Math.sin(elapsed * 2.8 + this.phase * 0.6) * 0.3;
    if (this.visual.antenna) this.visual.antenna.rotation.z = Math.sin(elapsed * 2.4 + this.phase) * 0.18;

    if (this.visual.aura) {
      this.visual.aura.rotation.z = elapsed * 1.1;
      this.visual.aura.position.y = 0.14 + Math.sin(elapsed * 2.5) * 0.05;
      (this.visual.aura.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(elapsed * 3.1) * 0.22;
    }
    if (this.marker.visible) {
      this.marker.rotation.z = elapsed * 1.2;
      this.marker.position.y = 0.1 + Math.sin(elapsed * 3) * 0.03;
    }
    // Far creatures skip detail animation work on the parts already hidden.
    if (this.far && this.species.shape === 'serpent') {
      for (const seg of this.visual.segments) seg.position.x = 0;
    }
  }

  dispose(parent: THREE.Object3D): void {
    parent.remove(this.root);
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.dispose();
      }
    });
  }
}

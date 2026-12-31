import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { QualitySettings } from '../core/quality';
import type { StaticCollider } from '../world/BiomeWorld';

export interface MoveInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  sprint: boolean;
  jump: boolean;
}

const WALK_SPEED = 4.6;
const SPRINT_SPEED = 7.2;
const JUMP_SPEED = 8.6;
const GRAVITY = 24;
const CAPSULE_RADIUS = 0.35;
const CAPSULE_HALF = 0.55;
const CAPSULE_CENTER = 0.9;

let physicsReady: Promise<void> | null = null;

/** Load the Rapier WebAssembly module once. */
export function initPhysics(): Promise<void> {
  if (!physicsReady) physicsReady = RAPIER.init();
  return physicsReady;
}

/**
 * The player: a low-poly Wayfinder with a capsule character controller in Rapier.
 * Rapier resolves terrain, trees, rocks, crystals, pillars and station stones.
 */
export class Player {
  readonly root = new THREE.Group();
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();

  yaw = 0;
  hp = 100;
  maxHp = 100;
  stamina = 100;
  maxStamina = 100;
  onGround = false;
  moving = false;
  sprinting = false;
  level = 1;

  private world: RAPIER.World | null = null;
  private controller: RAPIER.KinematicCharacterController | null = null;
  private body: RAPIER.RigidBody | null = null;
  private collider: RAPIER.Collider | null = null;
  private heightAt: (x: number, z: number) => number = () => 0;
  private waterLevel = -0.5;
  private radius = 86;

  private vy = 0;
  private walkPhase = 0;
  private idlePhase = 0;
  private staminaDelay = 0;
  private hurtCooldown = 0;
  private exhausted = false;

  private readonly model = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly watchRing: THREE.Mesh;
  private readonly lantern: THREE.PointLight;
  private lanternBase = 0;

  constructor(scene: THREE.Scene, quality: QualitySettings) {
    this.root.name = 'player';
    this.root.add(this.model);
    scene.add(this.root);

    const jacket = new THREE.MeshStandardMaterial({ color: 0x246b7c, roughness: 0.8, flatShading: true });
    const jacketDark = new THREE.MeshStandardMaterial({ color: 0x163c4a, roughness: 0.85, flatShading: true });
    const trim = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.5, metalness: 0.3, flatShading: true });
    const skin = new THREE.MeshStandardMaterial({ color: 0xe3b18a, roughness: 0.8, flatShading: true });
    const hair = new THREE.MeshStandardMaterial({ color: 0x2b2733, roughness: 0.9, flatShading: true });
    const boot = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.9, flatShading: true });
    const packMat = new THREE.MeshStandardMaterial({ color: 0x6a5236, roughness: 0.9, flatShading: true });
    const glow = new THREE.MeshBasicMaterial({ color: 0x5ef2ff, toneMapped: false });

    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = quality.shadows;
      return m;
    };

    // Torso and hips.
    const torso = mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), jacket);
    torso.position.y = 1.2; this.model.add(torso);
    const belt = mesh(new THREE.BoxGeometry(0.66, 0.12, 0.4), trim);
    belt.position.y = 0.86; this.model.add(belt);
    const hips = mesh(new THREE.BoxGeometry(0.5, 0.22, 0.32), jacketDark);
    hips.position.y = 0.76; this.model.add(hips);
    const satchel = mesh(new THREE.BoxGeometry(0.42, 0.5, 0.22), packMat);
    satchel.position.set(0, 1.22, 0.27); this.model.add(satchel);
    const packGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), glow);
    packGlow.position.set(0, 1.36, 0.4); this.model.add(packGlow);

    // Head.
    const head = mesh(new THREE.IcosahedronGeometry(0.27, 1), skin);
    head.position.y = 1.8; this.model.add(head);
    const hairCap = mesh(new THREE.SphereGeometry(0.285, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairCap.position.y = 1.84; this.model.add(hairCap);
    const scarf = mesh(new THREE.TorusGeometry(0.2, 0.075, 6, 12), trim);
    scarf.position.y = 1.56; scarf.rotation.x = Math.PI / 2; this.model.add(scarf);

    // Legs (pivot at the hip).
    const legGeo = new THREE.BoxGeometry(0.22, 0.66, 0.24);
    const bootGeo = new THREE.BoxGeometry(0.25, 0.22, 0.36);
    this.legL.position.set(-0.17, 0.72, 0);
    this.legR.position.set(0.17, 0.72, 0);
    for (const leg of [this.legL, this.legR]) {
      const l = mesh(legGeo, jacketDark); l.position.y = -0.33; leg.add(l);
      const b = mesh(bootGeo, boot); b.position.set(0, -0.62, -0.06); leg.add(b);
      this.model.add(leg);
    }

    // Arms (pivot at the shoulder).
    const armGeo = new THREE.BoxGeometry(0.18, 0.58, 0.2);
    this.armL.position.set(-0.4, 1.44, 0);
    this.armR.position.set(0.4, 1.44, 0);
    for (const arm of [this.armL, this.armR]) {
      const a = mesh(armGeo, jacket); a.position.y = -0.27; arm.add(a);
      const glove = mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), jacketDark); glove.position.y = -0.6; arm.add(glove);
      this.model.add(arm);
    }

    // The ECHO Watch on the left wrist.
    this.watchRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.035, 6, 14), glow);
    this.watchRing.position.set(0, -0.5, 0);
    this.watchRing.rotation.x = Math.PI / 2;
    this.armL.add(this.watchRing);

    // Lantern light, only on when the Echo Lantern is carried.
    this.lantern = new THREE.PointLight(0xffe2a8, 0, 16, 2);
    this.lantern.position.set(0, 1.5, 0.2);
    this.root.add(this.lantern);
  }

  get eyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.position.x, this.position.y + 1.64, this.position.z);
  }

  get center(): THREE.Vector3 {
    return new THREE.Vector3(this.position.x, this.position.y + 1.0, this.position.z);
  }

  /** Rebuild the Rapier world for a biome and place the player. */
  setBiome(
    heightAt: (x: number, z: number) => number,
    waterLevel: number,
    radius: number,
    staticColliders: StaticCollider[],
    x: number,
    z: number,
    yaw: number,
  ): void {
    this.heightAt = heightAt;
    this.waterLevel = waterLevel;
    this.radius = radius;
    this.yaw = yaw;
    this.vy = 0;

    if (this.world) this.world.free();
    const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    world.timestep = 1 / 60;
    this.world = world;

    // Terrain collision mesh. It follows the height function on a coarse grid.
    const N = 64;
    const size = radius * 2.15;
    const verts = new Float32Array((N + 1) * (N + 1) * 3);
    const idx = new Uint32Array(N * N * 6);
    let v = 0;
    for (let iz = 0; iz <= N; iz++) {
      for (let ix = 0; ix <= N; ix++) {
        const px = (ix / N - 0.5) * size;
        const pz = (iz / N - 0.5) * size;
        verts[v++] = px;
        verts[v++] = heightAt(px, pz);
        verts[v++] = pz;
      }
    }
    let t = 0;
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const a = iz * (N + 1) + ix;
        const b = (iz + 1) * (N + 1) + ix;
        const c = iz * (N + 1) + ix + 1;
        const d = (iz + 1) * (N + 1) + ix + 1;
        idx[t++] = a; idx[t++] = b; idx[t++] = c;
        idx[t++] = c; idx[t++] = b; idx[t++] = d;
      }
    }
    world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx));

    // Static cylinders for trees, rocks, crystals, pillars and station stones.
    for (const c of staticColliders) {
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(c.halfHeight, c.radius).setTranslation(c.x, c.y + c.halfHeight, c.z),
      );
    }

    // The character.
    const startY = heightAt(x, z) + 0.4;
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, startY, z);
    const body = world.createRigidBody(bodyDesc);
    const collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(CAPSULE_HALF, CAPSULE_RADIUS).setTranslation(0, CAPSULE_CENTER, 0),
      body,
    );
    const controller = world.createCharacterController(0.05);
    controller.enableAutostep(0.5, 0.2, true);
    controller.enableSnapToGround(0.45);
    controller.setApplyImpulsesToDynamicBodies(true);
    controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((40 * Math.PI) / 180);
    controller.setCharacterMass(70);
    this.body = body;
    this.collider = collider;
    this.controller = controller;

    this.position.set(x, startY, z);
    this.root.position.copy(this.position);
    this.onGround = false;
  }

  /** Move the character to a new spot on the current terrain (respawn, travel). */
  teleport(x: number, z: number, yaw?: number): void {
    const y = this.heightAt(x, z) + 0.35;
    this.position.set(x, y, z);
    this.root.position.copy(this.position);
    this.vy = 0;
    this.onGround = false;
    if (yaw !== undefined) this.yaw = yaw;
    if (this.body) this.body.setTranslation({ x, y, z }, true);
  }

  /** Update level-based maximum stats. Returns the gains so the HUD can react. */
  applyLevel(level: number, restoreFull = false): { hp: number; stamina: number } {
    const oldMaxHp = this.maxHp;
    const oldMaxStamina = this.maxStamina;
    this.level = level;
    this.maxHp = 100 + (level - 1) * 12;
    this.maxStamina = 100 + (level - 1) * 5;
    if (restoreFull) {
      this.hp = this.maxHp;
      this.stamina = this.maxStamina;
    } else {
      this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - oldMaxHp));
      this.stamina = Math.min(this.maxStamina, this.stamina + (this.maxStamina - oldMaxStamina));
    }
    return { hp: this.maxHp - oldMaxHp, stamina: this.maxStamina - oldMaxStamina };
  }

  setVitals(hp: number, stamina: number): void {
    this.hp = Math.max(1, Math.min(this.maxHp, hp));
    this.stamina = Math.max(0, Math.min(this.maxStamina, stamina));
  }

  heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  restoreStamina(amount: number): void {
    this.stamina = Math.min(this.maxStamina, this.stamina + amount);
  }

  /** Take damage. Returns true when the hit landed. */
  hurt(amount: number): boolean {
    if (this.hurtCooldown > 0 || amount <= 0) return false;
    this.hurtCooldown = 0.55;
    this.hp = Math.max(0, this.hp - amount);
    return true;
  }

  /** True when health reached zero. */
  get defeated(): boolean {
    return this.hp <= 0;
  }

  /**
   * Move the character. `cameraYaw` is the direction the camera faces (yaw = 0 -> -Z).
   * `gear` toggles passive item effects.
   */
  update(
    dt: number,
    input: MoveInput,
    cameraYaw: number,
    gear: { boots: boolean; lantern: boolean; charm: boolean },
    firstPerson: boolean,
  ): void {
    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    this.idlePhase += dt;

    const world = this.world;
    const body = this.body;
    const collider = this.collider;
    const controller = this.controller;
    if (!world || !body || !collider || !controller) return;

    // Input direction in camera space.
    let ix = input.strafe;
    let iz = input.forward;
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    const fx = -Math.sin(cameraYaw);
    const fz = -Math.cos(cameraYaw);
    const rx = Math.cos(cameraYaw);
    const rz = -Math.sin(cameraYaw);
    const dx = fx * iz + rx * ix;
    const dz = fz * iz + rz * ix;
    const inputLen = Math.hypot(dx, dz);
    this.moving = inputLen > 0.08;

    // Stamina and sprint.
    const wantsSprint = input.sprint && this.moving && !this.exhausted && this.stamina > 0.5;
    this.sprinting = wantsSprint;
    const speed = wantsSprint ? SPRINT_SPEED * (gear.boots ? 1.16 : 1) : WALK_SPEED;
    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - (gear.boots ? 9.5 : 14) * dt);
      this.staminaDelay = 0.7;
      if (this.stamina <= 0.5) this.exhausted = true;
    } else {
      this.staminaDelay = Math.max(0, this.staminaDelay - dt);
      if (this.staminaDelay <= 0) this.stamina = Math.min(this.maxStamina, this.stamina + (gear.boots ? 26 : 21) * dt);
      if (this.exhausted && this.stamina > 22) this.exhausted = false;
    }

    // Facing and animation.
    if (this.moving) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 12);
    }
    const horizSpeed = this.moving ? speed * inputLen : 0;

    // Vertical movement.
    if (this.onGround && input.jump && this.stamina > 4) {
      this.vy = JUMP_SPEED;
      this.onGround = false;
    }
    if (!this.onGround) this.vy -= GRAVITY * dt;
    if (this.onGround && this.vy < 0) this.vy = -1.2;

    const desired = { x: dx * speed * dt, y: this.vy * dt, z: dz * speed * dt };
    controller.computeColliderMovement(collider, desired);
    const move = controller.computedMovement();
    const grounded = controller.computedGrounded();

    const px = this.position.x;
    const pz = this.position.z;
    let nx = px + move.x;
    let nz = pz + move.z;
    // Keep the player out of deep water and inside the island.
    const nextGround = this.heightAt(nx, nz);
    if (nextGround < this.waterLevel - 0.25 || Math.hypot(nx, nz) > this.radius * 1.08) {
      nx = px;
      nz = pz;
    }
    let ny = this.position.y + move.y;
    // Safety: never fall through the world.
    const floor = this.heightAt(nx, nz);
    if (ny < floor - 0.6) { ny = floor + 0.05; this.vy = 0; }

    body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    world.timestep = Math.min(0.05, Math.max(0.008, dt));
    world.step();
    const tr = body.translation();
    this.position.set(tr.x, tr.y, tr.z);
    this.onGround = grounded && Math.abs(this.vy) < 3.5;
    if (grounded && this.vy < 0) this.vy = 0;

    this.root.position.copy(this.position);
    this.model.rotation.y = this.yaw;
    this.root.visible = !firstPerson;

    // Limb animation.
    const moveFactor = this.moving ? Math.min(1, horizSpeed / WALK_SPEED) : 0;
    if (this.moving) this.walkPhase += dt * (6.4 + horizSpeed * 0.85);
    const swing = Math.sin(this.walkPhase) * 0.62 * moveFactor * (this.sprinting ? 1.15 : 1);
    const targetLegL = this.onGround ? swing : -0.35;
    const targetLegR = this.onGround ? -swing : 0.45;
    this.legL.rotation.x += (targetLegL - this.legL.rotation.x) * Math.min(1, dt * 14);
    this.legR.rotation.x += (targetLegR - this.legR.rotation.x) * Math.min(1, dt * 14);
    this.armL.rotation.x += (-swing * 0.8 - this.armL.rotation.x) * Math.min(1, dt * 12);
    this.armR.rotation.x += (swing * 0.8 - this.armR.rotation.x) * Math.min(1, dt * 12);
    this.model.position.y = this.onGround ? Math.abs(Math.sin(this.walkPhase)) * 0.045 * moveFactor + Math.sin(this.idlePhase * 1.8) * 0.012 : 0.05;
    this.model.rotation.x = this.sprinting ? 0.09 : 0;
    this.watchRing.rotation.z = this.idlePhase * 1.4;

    // Lantern follows the gear state.
    this.lanternBase = gear.lantern ? 11 : 0;
    this.lantern.intensity += (this.lanternBase - this.lantern.intensity) * Math.min(1, dt * 4);
  }

  get speedNow(): number {
    return this.moving ? (this.sprinting ? SPRINT_SPEED : WALK_SPEED) : 0;
  }
}

/** Exposed so the physics capsule dimensions stay in one place. */
export const PLAYER_HEIGHT = CAPSULE_CENTER + CAPSULE_HALF + CAPSULE_RADIUS;

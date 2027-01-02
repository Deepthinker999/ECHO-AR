import * as THREE from 'three';
import type { LookDelta } from '../controls/Input';
import { clamp } from '../world/noise';

export type CameraMode = 'third' | 'first';

/**
 * Player camera: third-person follow orbit by default, first-person on demand.
 * V or the CAMERA button switches modes. Drag turns the view; wheel zooms.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'third';
  yaw = 0;
  pitch = 0.34;
  distance = 6.4;

  private readonly target = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  constructor() {
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.08, 700);
  }

  get firstPerson(): boolean {
    return this.mode === 'first';
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  toggle(): CameraMode {
    this.mode = this.mode === 'third' ? 'first' : 'third';
    this.pitch = this.mode === 'first' ? 0.06 : 0.34;
    return this.mode;
  }

  /** Unit vector the camera looks along. */
  get aimDirection(): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return this.dir.set(-Math.sin(this.yaw) * cp, -Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  /** Horizontal forward vector on the ground plane. */
  get forwardFlat(): { x: number; z: number } {
    return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
  }

  /**
   * Update the camera from the player, look drag and wheel zoom.
   * `heightAt` keeps the third-person camera above the ground.
   */
  update(
    dt: number,
    look: LookDelta,
    zoom: number,
    playerPosition: THREE.Vector3,
    heightAt: (x: number, z: number) => number,
    snapYaw?: number,
  ): void {
    if (snapYaw !== undefined) this.yaw = snapYaw;
    this.yaw -= look.dx * 0.0038;
    const pitchMin = this.firstPerson ? -1.15 : -0.32;
    const pitchMax = this.firstPerson ? 1.15 : 1.12;
    this.pitch = clamp(this.pitch + look.dy * 0.0032, pitchMin, pitchMax);
    if (zoom !== 0) this.distance = clamp(this.distance + zoom * 0.004, 3.2, 10.5);

    const cp = Math.cos(this.pitch);
    const aim = this.aimDirection;

    if (this.firstPerson) {
      this.camera.position.set(playerPosition.x, playerPosition.y + 1.64, playerPosition.z);
      this.target.copy(this.camera.position).add(aim);
      this.camera.lookAt(this.target);
      return;
    }

    // Third person: camera sits behind the player, looking at chest height.
    this.target.set(playerPosition.x, playerPosition.y + 1.45, playerPosition.z);
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    let cx = this.target.x - fx * cp * this.distance;
    let cz = this.target.z - fz * cp * this.distance;
    let cy = this.target.y + Math.sin(this.pitch) * this.distance + 0.35;

    // Do not let the camera dip into a hill. If it does, pull it up and forward slightly.
    const minY = heightAt(cx, cz) + 0.65;
    if (cy < minY) {
      cy = minY;
      const pull = Math.min(0.45, (minY - (this.target.y + Math.sin(this.pitch) * this.distance + 0.35)) * 0.12);
      cx += fx * pull * this.distance;
      cz += fz * pull * this.distance;
    }
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target.x + fx * 1.2, this.target.y + 0.1, this.target.z + fz * 1.2);
    void dt;
  }
}

import * as THREE from 'three';

interface ActiveEffect {
  age: number;
  duration: number;
  objects: THREE.Object3D[];
  update: (k: number, dt: number) => void;
  dispose: () => void;
}

/** Short-lived visual effects: echo pulse rings, summon portals and capture bursts. */
export class Effects {
  readonly scene: THREE.Scene;
  private readonly active: ActiveEffect[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private add(ageDuration: number, objects: THREE.Object3D[], update: (k: number, dt: number) => void, dispose: () => void): void {
    for (const o of objects) this.scene.add(o);
    this.active.push({ age: 0, duration: ageDuration, objects, update, dispose });
  }

  /** Expanding calm ring (used by the echo pulse). */
  pulse(position: THREE.Vector3, color = 0x5ef2ff, radius = 7): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const geo = new THREE.TorusGeometry(1, 0.06, 6, 48);
    geo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(geo, mat);
    ring.position.set(position.x, position.y + 0.35, position.z);
    const innerGeo = new THREE.TorusGeometry(1, 0.03, 5, 40);
    innerGeo.rotateX(Math.PI / 2);
    const inner = new THREE.Mesh(innerGeo, mat.clone());
    inner.position.copy(ring.position);
    const light = new THREE.PointLight(color, 14, radius * 2, 2);
    light.position.set(position.x, position.y + 1.2, position.z);
    this.add(0.65, [ring, inner, light], (k) => {
      const e = 1 - Math.pow(1 - k, 2);
      ring.scale.setScalar(0.4 + e * radius);
      inner.scale.setScalar(0.2 + e * radius * 0.65);
      mat.opacity = 0.85 * (1 - k);
      (inner.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - k);
      light.intensity = 14 * (1 - k);
    }, () => {
      geo.dispose(); mat.dispose(); innerGeo.dispose(); (inner.material as THREE.Material).dispose();
    });
  }

  /** Capture success burst: a bright flash and a scatter of sparks. */
  burst(position: THREE.Vector3, color = 0xffd166, count = 22): void {
    const positions = new Float32Array(count * 3);
    const velocities: number[] = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = position.x;
      positions[i * 3 + 1] = position.y + 1.0;
      positions[i * 3 + 2] = position.z;
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * Math.PI - Math.PI / 2;
      const sp = 1.6 + Math.random() * 2.6;
      velocities.push(Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp + 1.4, Math.sin(a) * Math.cos(b) * sp);
    }
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(positions, 3);
    geo.setAttribute('position', attr);
    const mat = new THREE.PointsMaterial({ color, size: 0.2, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.add(0.9, [points], (k, dt) => {
      const arr = attr.array as Float32Array;
      for (let i = 0; i < count; i++) {
        velocities[i * 3 + 1] -= 6 * dt;
        arr[i * 3] += velocities[i * 3] * dt;
        arr[i * 3 + 1] += velocities[i * 3 + 1] * dt;
        arr[i * 3 + 2] += velocities[i * 3 + 2] * dt;
      }
      attr.needsUpdate = true;
      mat.opacity = 1 - k;
    }, () => { geo.dispose(); mat.dispose(); });
  }

  /** Summoning portal: two spinning rings, a light pillar and rising sparks. Lasts `duration` seconds. */
  summonPortal(position: THREE.Vector3, color = 0x6ff2ff, duration = 1.15): void {
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const g1 = new THREE.TorusGeometry(1.15, 0.07, 6, 44); g1.rotateX(Math.PI / 2);
    const g2 = new THREE.TorusGeometry(0.75, 0.05, 6, 36); g2.rotateX(Math.PI / 2);
    const ring1 = new THREE.Mesh(g1, ringMat);
    const ring2 = new THREE.Mesh(g2, ringMat.clone());
    ring1.position.set(position.x, position.y + 0.18, position.z);
    ring2.position.set(position.x, position.y + 0.5, position.z);
    const beamGeo = new THREE.CylinderGeometry(0.42, 0.7, 5.5, 14, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(position.x, position.y + 2.75, position.z);
    const light = new THREE.PointLight(color, 22, 14, 2);
    light.position.set(position.x, position.y + 1.8, position.z);

    const count = 26;
    const positions = new Float32Array(count * 3);
    const seeds: number[] = [];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.4 + Math.random() * 0.9;
      positions[i * 3] = position.x + Math.cos(a) * r;
      positions[i * 3 + 1] = position.y + Math.random() * 0.6;
      positions[i * 3 + 2] = position.z + Math.sin(a) * r;
      seeds.push(a, 0.7 + Math.random() * 1.3);
    }
    const pGeo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(positions, 3);
    pGeo.setAttribute('position', attr);
    const pMat = new THREE.PointsMaterial({ color, size: 0.16, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const sparks = new THREE.Points(pGeo, pMat);
    sparks.frustumCulled = false;

    spanRing(ring1, ring2, duration);
    this.add(duration, [ring1, ring2, beam, light, sparks], (k, dt) => {
      const grow = Math.min(1, k / 0.28);
      const fade = k > 0.78 ? 1 - (k - 0.78) / 0.22 : 1;
      ring1.scale.setScalar(grow * (1 + k * 0.25));
      ring2.scale.setScalar(grow * (1.2 - k * 0.35));
      ring1.rotation.z += dt * 3.5;
      ring2.rotation.z -= dt * 5;
      ringMat.opacity = 0.9 * fade;
      (ring2.material as THREE.MeshBasicMaterial).opacity = 0.8 * fade;
      beamMat.opacity = 0.32 * fade * grow;
      beam.rotation.y += dt * 2.2;
      light.intensity = 22 * fade * grow;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const a = seeds[i * 2] + k * 3.2;
        const r = 0.35 + k * 0.9 * seeds[i * 2 + 1];
        arr[i * 3] = position.x + Math.cos(a) * r;
        arr[i * 3 + 1] = position.y + k * (2.6 + seeds[i * 2 + 1]);
        arr[i * 3 + 2] = position.z + Math.sin(a) * r;
      }
      attr.needsUpdate = true;
      pMat.opacity = 0.95 * fade;
    }, () => {
      g1.dispose(); g2.dispose(); ringMat.dispose(); (ring2.material as THREE.Material).dispose();
      beamGeo.dispose(); beamMat.dispose(); pGeo.dispose(); pMat.dispose();
    });
  }

  update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i];
      e.age += dt;
      const k = Math.min(1, e.age / e.duration);
      e.update(k, dt);
      if (k >= 1) {
        e.dispose();
        for (const o of e.objects) this.scene.remove(o);
        this.active.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const e of this.active) {
      e.dispose();
      for (const o of e.objects) this.scene.remove(o);
    }
    this.active.length = 0;
  }
}

function spanRing(ring1: THREE.Mesh, ring2: THREE.Mesh, _duration: number): void {
  // The ring tilt is fixed; rotation is animated in the effect update.
  ring2.rotation.x = 0.35;
  void ring1;
}

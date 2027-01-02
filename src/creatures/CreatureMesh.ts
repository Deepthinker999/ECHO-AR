import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';
import type { SpeciesDef } from './creatureData';

export interface CreatureVisual {
  group: THREE.Group;
  body: THREE.Object3D;
  head: THREE.Object3D | null;
  legs: THREE.Object3D[];
  wings: THREE.Object3D[];
  tail: THREE.Object3D | null;
  antenna: THREE.Object3D | null;
  segments: THREE.Object3D[];
  details: THREE.Object3D[];
  aura: THREE.Mesh | null;
}

/** Build an original low-poly creature model from its species data. Faces +Z. */
export function buildCreatureVisual(species: SpeciesDef, shaded: boolean, quality: QualitySettings): CreatureVisual {
  const group = new THREE.Group();
  group.name = `creature-${species.id}`;
  const body = new THREE.Group();
  group.add(body);

  const glowColor = shaded ? 0xb388ff : species.colors.glow;
  const mix = (hex: number, target: number, t: number): number => new THREE.Color(hex).lerp(new THREE.Color(target), t).getHex();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: shaded ? mix(species.colors.body, 0x2a1d45, 0.55) : species.colors.body,
    roughness: 0.82, metalness: 0, flatShading: true,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: shaded ? mix(species.colors.belly, 0x6a5a8f, 0.5) : species.colors.belly,
    roughness: 0.85, flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: shaded ? mix(species.colors.accent, 0x1c1334, 0.5) : species.colors.accent,
    roughness: 0.8, flatShading: true,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: glowColor, emissive: glowColor, emissiveIntensity: shaded ? 1.5 : 1.1, roughness: 0.3, flatShading: true,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: shaded ? 0xf0d8ff : 0xffffff, toneMapped: false });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x141018 });

  const legs: THREE.Object3D[] = [];
  const wings: THREE.Object3D[] = [];
  const segments: THREE.Object3D[] = [];
  const details: THREE.Object3D[] = [];
  let head: THREE.Object3D | null = null;
  let tail: THREE.Object3D | null = null;
  let antenna: THREE.Object3D | null = null;

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, detail = false): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (!detail && quality.shadows) m.castShadow = true;
    parent.add(m);
    if (detail) details.push(m);
    return m;
  };
  const eyes = (parent: THREE.Object3D, y: number, z: number, spread: number, size = 0.085): void => {
    for (const side of [-1, 1]) {
      const eye = add(parent, new THREE.SphereGeometry(size, 7, 5), eyeMat, side * spread, y, z, true);
      const pupil = add(parent, new THREE.SphereGeometry(size * 0.52, 6, 4), pupilMat, 0, 0, size * 0.72, true);
      eye.add(pupil);
    }
  };

  if (species.shape === 'quad') {
    const torso = add(body, new THREE.SphereGeometry(0.56, 8, 6), bodyMat, 0, 0.88, 0);
    torso.scale.set(0.92, 0.86, 1.3);
    const belly = add(body, new THREE.SphereGeometry(0.45, 8, 5), bellyMat, 0, 0.72, 0.08);
    belly.scale.set(0.88, 0.7, 1.12);
    head = new THREE.Group();
    head.position.set(0, 1.2, 0.78);
    body.add(head);
    const skull = add(head, new THREE.SphereGeometry(0.4, 8, 6), bodyMat, 0, 0, 0);
    skull.scale.set(1, 0.92, 1.05);
    add(head, new THREE.SphereGeometry(0.23, 7, 5), bellyMat, 0, -0.1, 0.3).scale.set(1, 0.72, 0.95);
    add(head, new THREE.SphereGeometry(0.075, 6, 4), accentMat, 0, 0.0, 0.53, true);
    eyes(head, 0.08, 0.32, 0.2);
    if (species.parts.ears) {
      for (const side of [-1, 1]) {
        const ear = add(head, new THREE.ConeGeometry(0.13, 0.36, 4), accentMat, side * 0.25, 0.42, -0.05, true);
        ear.rotation.z = -side * 0.28;
      }
    }
    if (species.parts.horns) {
      for (const side of [-1, 1]) {
        const horn = add(head, new THREE.ConeGeometry(0.085, 0.5, 5), glowMat, side * 0.22, 0.44, 0.05, true);
        horn.rotation.z = -side * 0.42;
        horn.rotation.x = -0.25;
      }
    }
    for (let i = 0; i < 4; i++) {
      const z = i < 2 ? 0.48 : -0.48;
      const side = i % 2 === 0 ? -1 : 1;
      const hip = new THREE.Group();
      hip.position.set(side * 0.34, 0.66, z);
      body.add(hip);
      const leg = add(hip, new THREE.BoxGeometry(0.22, 0.62, 0.25), accentMat, 0, -0.3, 0);
      add(leg, new THREE.BoxGeometry(0.24, 0.16, 0.3), bellyMat, 0, -0.34, 0.04);
      legs.push(hip);
    }
    if (species.parts.tail) {
      tail = new THREE.Group();
      tail.position.set(0, 0.95, -0.72);
      body.add(tail);
      const t = add(tail, new THREE.ConeGeometry(0.2, 0.8, 5), accentMat, 0, 0.05, -0.35);
      t.rotation.x = -Math.PI / 2 + 0.35;
      if (species.parts.spikes) add(tail, new THREE.ConeGeometry(0.11, 0.3, 4), glowMat, 0, 0.16, -0.62, true).rotation.x = -0.6;
    }
    if (species.parts.spikes) {
      for (let i = 0; i < 3; i++) {
        const sp = add(body, new THREE.ConeGeometry(0.11, 0.34, 4), glowMat, 0, 1.34 - i * 0.05, 0.42 - i * 0.4, true);
        sp.rotation.x = -0.25;
      }
    }
  } else if (species.shape === 'wing') {
    const torso = add(body, new THREE.SphereGeometry(0.46, 8, 6), bodyMat, 0, 1.05, 0);
    torso.scale.set(0.86, 0.84, 1.16);
    add(body, new THREE.SphereGeometry(0.36, 8, 5), bellyMat, 0, 0.93, 0.1).scale.set(0.85, 0.7, 1.05);
    head = new THREE.Group();
    head.position.set(0, 1.38, 0.52);
    body.add(head);
    add(head, new THREE.SphereGeometry(0.33, 8, 6), bodyMat, 0, 0, 0);
    const beak = add(head, new THREE.ConeGeometry(0.12, 0.36, 5), glowMat, 0, -0.04, 0.36, true);
    beak.rotation.x = Math.PI / 2;
    eyes(head, 0.06, 0.26, 0.17, 0.07);
    if (species.parts.ears) {
      for (const side of [-1, 1]) add(head, new THREE.ConeGeometry(0.11, 0.32, 4), accentMat, side * 0.22, 0.34, -0.04, true).rotation.z = -side * 0.3;
    }
    if (species.parts.horns) {
      for (const side of [-1, 1]) add(head, new THREE.ConeGeometry(0.07, 0.38, 5), glowMat, side * 0.2, 0.33, 0.02, true).rotation.z = -side * 0.45;
    }
    for (const side of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(side * 0.32, 1.16, 0.05);
      body.add(wing);
      const w1 = add(wing, new THREE.BoxGeometry(1.0, 0.055, 0.58), bodyMat, side * 0.5, 0, -0.05);
      w1.rotation.y = side * 0.12;
      const w2 = add(wing, new THREE.BoxGeometry(0.62, 0.05, 0.38), bellyMat, side * 0.88, 0.02, -0.28, true);
      w2.rotation.y = side * 0.25;
      wings.push(wing);
    }
    if (species.parts.tail) {
      tail = new THREE.Group();
      tail.position.set(0, 1.02, -0.5);
      body.add(tail);
      add(tail, new THREE.ConeGeometry(0.3, 0.75, 4), accentMat, 0, 0.04, -0.34).rotation.x = -Math.PI / 2 + 0.25;
      tail.scale.set(1, 0.3, 1);
    }
    for (const side of [-1, 1]) {
      const leg = add(body, new THREE.CylinderGeometry(0.045, 0.04, 0.34, 5), accentMat, side * 0.17, 0.6, 0.05, true);
      leg.rotation.x = 0.15;
    }
    if (species.parts.spikes) {
      for (let i = 0; i < 3; i++) add(body, new THREE.ConeGeometry(0.08, 0.42, 4), glowMat, 0, 1.28 + i * 0.04, -0.18 * i, true).rotation.x = 0.55;
    }
  } else if (species.shape === 'blob') {
    const torso = add(body, new THREE.SphereGeometry(0.64, 10, 7), bodyMat, 0, 0.68, 0);
    torso.scale.set(1, 0.92, 1);
    add(body, new THREE.SphereGeometry(0.46, 8, 5), bellyMat, 0, 0.55, 0.3).scale.set(1, 0.74, 0.62);
    eyes(body, 0.82, 0.5, 0.24, 0.13);
    // Small mouth.
    add(body, new THREE.TorusGeometry(0.1, 0.025, 5, 10, Math.PI), accentMat, 0, 0.62, 0.6, true).rotation.z = Math.PI;
    for (const side of [-1, 1]) {
      const foot = add(body, new THREE.SphereGeometry(0.2, 6, 4), accentMat, side * 0.32, 0.12, 0.1);
      foot.scale.set(1, 0.55, 1.2);
      legs.push(foot);
    }
    antenna = new THREE.Group();
    antenna.position.set(0, 1.24, 0);
    body.add(antenna);
    add(antenna, new THREE.CylinderGeometry(0.035, 0.045, 0.42, 5), accentMat, 0, 0.2, 0, true);
    add(antenna, new THREE.SphereGeometry(0.13, 7, 5), glowMat, 0, 0.46, 0, true);
    if (species.parts.spikes) {
      for (const side of [-1, 1]) add(body, new THREE.ConeGeometry(0.1, 0.3, 4), glowMat, side * 0.45, 0.95, -0.1, true).rotation.z = -side * 0.5;
    }
    if (species.parts.tail) {
      tail = new THREE.Group();
      tail.position.set(0, 0.5, -0.55);
      body.add(tail);
      add(tail, new THREE.SphereGeometry(0.2, 6, 4), accentMat, 0, 0, -0.2);
    }
  } else if (species.shape === 'golem') {
    const torso = add(body, new THREE.DodecahedronGeometry(0.62, 0), bodyMat, 0, 1.1, 0);
    torso.scale.set(1.05, 0.9, 0.8);
    add(body, new THREE.BoxGeometry(0.5, 0.4, 0.12), bellyMat, 0, 1.08, 0.48);
    head = new THREE.Group();
    head.position.set(0, 1.78, 0.05);
    body.add(head);
    add(head, new THREE.BoxGeometry(0.54, 0.46, 0.5), bodyMat, 0, 0, 0);
    eyes(head, 0.04, 0.26, 0.16, 0.075);
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.72, 1.36, 0);
      body.add(arm);
      add(arm, new THREE.BoxGeometry(0.3, 0.72, 0.32), accentMat, 0, -0.34, 0);
      add(arm, new THREE.DodecahedronGeometry(0.23, 0), bodyMat, 0, -0.78, 0);
      legs.push(arm);
    }
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.28, 0.68, 0);
      body.add(hip);
      add(hip, new THREE.BoxGeometry(0.34, 0.66, 0.4), accentMat, 0, -0.32, 0.04);
      legs.push(hip);
    }
    if (species.parts.spikes) {
      const spikes = [[-0.38, 1.55, -0.2], [0.38, 1.55, -0.2], [0, 1.75, -0.28], [0, 0.92, -0.45]];
      for (const [x, y, z] of spikes) {
        const sp = add(body, new THREE.OctahedronGeometry(0.2, 0), glowMat, x, y, z, true);
        sp.scale.set(0.75, 1.6, 0.75);
        sp.rotation.z = x * 0.5;
      }
    }
    if (species.parts.horns) {
      for (const side of [-1, 1]) add(head, new THREE.ConeGeometry(0.09, 0.38, 5), glowMat, side * 0.24, 0.34, 0, true).rotation.z = -side * 0.35;
    }
  } else {
    // Serpent: a row of body segments with a raised head.
    const count = 5;
    for (let i = 0; i < count; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, 0.42 + Math.sin(i * 0.5) * 0.06, 0.3 - i * 0.42);
      body.add(seg);
      const r = 0.44 - i * 0.055;
      add(seg, new THREE.SphereGeometry(r, 8, 6), i % 2 === 0 ? bodyMat : accentMat, 0, 0, 0).scale.set(1.05, 0.86, 1.25);
      if (i < 3) add(seg, new THREE.SphereGeometry(r * 0.7, 6, 4), bellyMat, 0, -r * 0.42, 0, true).scale.set(0.95, 0.5, 1.1);
      segments.push(seg);
    }
    head = new THREE.Group();
    head.position.set(0, 0.72, 0.55);
    body.add(head);
    add(head, new THREE.SphereGeometry(0.36, 8, 6), bodyMat, 0, 0, 0).scale.set(1, 0.86, 1.2);
    add(head, new THREE.SphereGeometry(0.24, 7, 5), bellyMat, 0, -0.1, 0.2).scale.set(0.95, 0.6, 1.05);
    eyes(head, 0.1, 0.3, 0.2, 0.075);
    if (species.parts.horns) {
      for (const side of [-1, 1]) add(head, new THREE.ConeGeometry(0.07, 0.34, 5), glowMat, side * 0.2, 0.34, -0.04, true).rotation.z = -side * 0.35;
    }
    if (species.parts.antenna) {
      for (const side of [-1, 1]) {
        const a = add(head, new THREE.CylinderGeometry(0.025, 0.03, 0.34, 5), accentMat, side * 0.16, 0.34, 0.08, true);
        a.rotation.x = 0.35;
        add(a, new THREE.SphereGeometry(0.07, 6, 4), glowMat, 0, 0.2, 0, true);
      }
    }
    tail = segments[count - 1];
    if (species.parts.tail) {
      const tip = add(tail, new THREE.ConeGeometry(0.16, 0.55, 5), accentMat, 0, 0.05, -0.5, true);
      tip.rotation.x = -Math.PI / 2 - 0.2;
    }
    if (species.parts.spikes) {
      for (let i = 0; i < 3; i++) {
        const seg = segments[Math.min(i, count - 1)];
        add(seg, new THREE.ConeGeometry(0.09, 0.3, 4), glowMat, 0, 0.42 - i * 0.04, 0, true).rotation.x = -0.3;
      }
    }
  }

  // Shaded wild creatures carry a dark echo aura.
  let aura: THREE.Mesh | null = null;
  if (shaded) {
    aura = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.045, 5, 22),
      new THREE.MeshBasicMaterial({ color: 0xb07aff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    aura.rotation.x = Math.PI / 2;
    aura.position.y = 0.12;
    group.add(aura);
  }

  const scale = species.size;
  group.scale.setScalar(scale);
  return { group, body, head, legs, wings, tail, antenna, segments, details, aura };
}

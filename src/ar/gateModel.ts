import * as THREE from 'three';

/**
 * A small standalone Echo Gate model, built to match the ruin in Verdant Wilds.
 * It is used by the optional AR and hand tracking modes, where the full world is
 * not loaded. Model units: about 9.6 wide and 4.9 tall, base at y = 0.
 */

export interface GateModel {
  readonly group: THREE.Group;
  /** Animation: `energy` 0..1 flares the rings and crystal, `highlight` 0..1 brightens on aim. */
  update(elapsed: number, energy: number, highlight: number): void;
}

export function createEchoGateModel(): GateModel {
  const group = new THREE.Group();
  group.name = 'echo-gate-model';

  const stone = new THREE.MeshStandardMaterial({ color: 0x8d9288, roughness: 0.95 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x6f766e, roughness: 0.95 });

  const dais = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.7, 0.36, 14), stoneDark);
  dais.position.y = 0.08;
  group.add(dais);

  const innerDais = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.16, 14), stone);
  innerDais.position.y = 0.32;
  group.add(innerDais);

  const pillarGeo = new THREE.BoxGeometry(1.15, 3.5, 1.2);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, stone);
    pillar.position.set(side * 3.5, 1.95, 0);
    pillar.rotation.z = -side * 0.045;
    group.add(pillar);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.9, 0.45, 8), stoneDark);
    drum.position.set(side * 3.35, 0.55, 0);
    group.add(drum);
  }

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.95, 1.45), stone);
  lintel.position.set(0, 4.05, 0);
  group.add(lintel);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.4, 1.15), stoneDark);
  crown.position.set(0, 4.72, 0);
  group.add(crown);

  const ringMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b2a33,
    emissive: 0x37e2ff,
    emissiveIntensity: 2.4,
    roughness: 0.25,
    metalness: 0.3,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.075, 8, 48), ringMaterial);
  ring.position.set(0, 2.9, 0);
  group.add(ring);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.045, 6, 40), ringMaterial);
  innerRing.position.set(0, 2.9, 0);
  innerRing.rotation.z = Math.PI / 6;
  group.add(innerRing);

  const crystalMaterial = new THREE.MeshStandardMaterial({
    color: 0xaef6ff,
    emissive: 0x3fd9ff,
    emissiveIntensity: 2.6,
    roughness: 0.15,
    metalness: 0.1,
    flatShading: true,
  });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMaterial);
  crystal.position.set(0, 3.35, 0);
  group.add(crystal);

  const light = new THREE.PointLight(0x4fe6ff, 16, 14, 2);
  light.position.set(0, 3.3, 1.0);
  group.add(light);

  // Invisible aim plane across the gate opening, so pointing at the middle of
  // the arch also counts as aiming at the Echo Gate (the opening itself is empty).
  const aimPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 3.4),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0, side: THREE.DoubleSide }),
  );
  aimPlane.name = 'aim-plane';
  aimPlane.position.set(0, 2.6, 0);
  group.add(aimPlane);

  let baseY = 3.35;

  return {
    group,
    update(elapsed, energy, highlight) {
      const boost = Math.max(0, Math.min(1, energy));
      const aim = Math.max(0, Math.min(1, highlight));

      ring.rotation.z = elapsed * (0.35 + boost * 3.6 + aim * 0.6);
      ringMaterial.emissiveIntensity = 1.8 + Math.sin(elapsed * 2.1) * 0.35 + boost * 2.4 + aim * 1.0;

      crystal.position.y = baseY + Math.sin(elapsed * 1.4) * 0.14;
      crystal.rotation.y = elapsed * (1.1 + boost * 4);
      crystalMaterial.emissiveIntensity = 1.9 + boost * 2.6 + aim * 1.2;

      light.intensity = 7 + Math.sin(elapsed * 2.1) * 2 + boost * 20 + aim * 7;
    },
  };
}

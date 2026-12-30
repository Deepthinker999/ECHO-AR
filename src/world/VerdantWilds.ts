import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';
import { createRng, lerp } from './noise';
import { ARCH_POSITION, WATER_LEVEL, createTerrainMesh, heightAt, slopeAt } from './Terrain';
import { Sky } from './Sky';
import { Water } from './Water';
import { TimeOfDay } from './TimeOfDay';

interface Placement {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

/** Shared material for low-poly stylised props. */
function propMaterial(options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
    ...options,
  });
}

function buildInstanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: Placement[],
  castShadow: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  for (let i = 0; i < items.length; i++) {
    mesh.setMatrixAt(i, items[i].matrix);
    mesh.setColorAt(i, items[i].color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * The Verdant Wilds: a self-contained island biome.
 * It contains terrain, sea, sky, day/night lighting, forests, rocks, the Echo Gate ruin
 * and drifting light motes. More biomes can be added as sibling world classes.
 */
export class VerdantWilds {
  readonly scene = new THREE.Scene();
  readonly time = new TimeOfDay(300);

  private readonly quality: QualitySettings;
  private readonly sky: Sky;
  private readonly water: Water;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;

  private readonly gateRing: THREE.Mesh;
  private readonly gateRingMaterial: THREE.MeshStandardMaterial;
  private readonly gateCrystal: THREE.Mesh;
  private readonly gateLight: THREE.PointLight;

  private readonly fireflies: THREE.Points;
  private readonly fireflyMaterial: THREE.PointsMaterial;
  private readonly fireflyBase: Float32Array;
  private readonly fireflySeed: Float32Array;
  private readonly fireflyCount: number;

  private readonly tmpColor = new THREE.Color();
  private readonly tmpVec = new THREE.Vector3();

  constructor(quality: QualitySettings) {
    this.quality = quality;
    this.scene.name = 'VerdantWilds';

    this.scene.background = new THREE.Color(0x0a1f2e);
    this.fog = new THREE.FogExp2(0xc9ecff, 0.006);
    this.scene.fog = this.fog;

    // --- Sky, sea, terrain ------------------------------------------------
    this.sky = new Sky();
    this.scene.add(this.sky.group);

    this.water = new Water();
    this.scene.add(this.water.mesh);

    const terrain = createTerrainMesh();
    this.scene.add(terrain);

    // --- Lights ------------------------------------------------------------
    this.hemiLight = new THREE.HemisphereLight(0xbfe8ff, 0x2e4a2a, 1.0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1cf, 2.8);
    if (quality.shadows) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      this.sunLight.shadow.camera.near = 20;
      this.sunLight.shadow.camera.far = 320;
      const half = 44;
      this.sunLight.shadow.camera.left = -half;
      this.sunLight.shadow.camera.right = half;
      this.sunLight.shadow.camera.top = half;
      this.sunLight.shadow.camera.bottom = -half;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.5;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // --- Vegetation and rocks ----------------------------------------------
    this.buildForests();
    this.buildRocksAndBushes();

    // --- Echo Gate ruin ------------------------------------------------------
    const archY = heightAt(ARCH_POSITION.x, ARCH_POSITION.z);
    const gate = new THREE.Group();
    gate.name = 'echo-gate';
    gate.position.set(ARCH_POSITION.x, archY, ARCH_POSITION.z);
    gate.rotation.y = 0.32;

    const stone = propMaterial({ color: 0x8d9288, roughness: 0.95 });
    const stoneDark = propMaterial({ color: 0x6f766e, roughness: 0.95 });

    const dais = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.7, 0.36, 14), stoneDark);
    dais.position.y = 0.08;
    dais.receiveShadow = true;
    gate.add(dais);

    const innerDais = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.16, 14), stone);
    innerDais.position.y = 0.32;
    innerDais.receiveShadow = true;
    gate.add(innerDais);

    const pillarGeo = new THREE.BoxGeometry(1.15, 3.5, 1.2);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, stone);
      pillar.position.set(side * 3.5, 1.95, 0);
      pillar.rotation.z = -side * 0.045;
      pillar.castShadow = quality.shadows;
      pillar.receiveShadow = true;
      gate.add(pillar);

      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.9, 0.45, 8), stoneDark);
      drum.position.set(side * 3.35, 0.55, 0);
      drum.castShadow = quality.shadows;
      gate.add(drum);
    }

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.95, 1.45), stone);
    lintel.position.set(0, 4.05, 0);
    lintel.castShadow = quality.shadows;
    lintel.receiveShadow = true;
    gate.add(lintel);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.4, 1.15), stoneDark);
    crown.position.set(0, 4.72, 0);
    crown.castShadow = quality.shadows;
    gate.add(crown);

    this.gateRingMaterial = new THREE.MeshStandardMaterial({
      color: 0x0b2a33,
      emissive: 0x37e2ff,
      emissiveIntensity: 2.4,
      roughness: 0.25,
      metalness: 0.3,
    });
    this.gateRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.075, 8, 48), this.gateRingMaterial);
    this.gateRing.position.set(0, 2.9, 0);
    gate.add(this.gateRing);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.045, 6, 40), this.gateRingMaterial);
    innerRing.position.set(0, 2.9, 0);
    innerRing.rotation.z = Math.PI / 6;
    gate.add(innerRing);

    const crystalMaterial = new THREE.MeshStandardMaterial({
      color: 0xaef6ff,
      emissive: 0x3fd9ff,
      emissiveIntensity: 2.6,
      roughness: 0.15,
      metalness: 0.1,
      flatShading: true,
    });
    this.gateCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMaterial);
    this.gateCrystal.position.set(0, 3.35, 0);
    gate.add(this.gateCrystal);

    this.gateLight = new THREE.PointLight(0x4fe6ff, 34, 22, 2);
    this.gateLight.position.set(0, 3.3, 1.0);
    gate.add(this.gateLight);

    this.scene.add(gate);

    // --- Drifting light motes (fireflies) -----------------------------------
    const rng = createRng(9001);
    this.fireflyCount = quality.fireflies;
    this.fireflyBase = new Float32Array(this.fireflyCount * 3);
    this.fireflySeed = new Float32Array(this.fireflyCount);
    const positions = new Float32Array(this.fireflyCount * 3);

    for (let i = 0; i < this.fireflyCount; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = 6 + Math.sqrt(rng()) * 44;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = Math.max(heightAt(x, z), WATER_LEVEL) + 0.7 + rng() * 2.8;
      this.fireflyBase[i * 3] = x;
      this.fireflyBase[i * 3 + 1] = y;
      this.fireflyBase[i * 3 + 2] = z;
      this.fireflySeed[i] = rng() * Math.PI * 2;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }

    const fireflyGeo = new THREE.BufferGeometry();
    fireflyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.fireflyMaterial = new THREE.PointsMaterial({
      color: 0xc4f8ff,
      size: 0.42,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    this.fireflies = new THREE.Points(fireflyGeo, this.fireflyMaterial);
    this.fireflies.frustumCulled = false;
    this.scene.add(this.fireflies);
  }

  get name(): string {
    return 'Verdant Wilds';
  }

  getClockLabel(): string {
    return this.time.getLabel();
  }

  private buildForests(): void {
    const q = this.quality;
    const rng = createRng(1337);
    const dummy = new THREE.Object3D();

    const nearArch = (x: number, z: number, radius: number): boolean =>
      Math.hypot(x - ARCH_POSITION.x, z - ARCH_POSITION.z) < radius;

    // ---- Conifers (pine-like): trunk + two stacked cones -------------------
    const coniferTrunks: Placement[] = [];
    const coniferLow: Placement[] = [];
    const coniferHigh: Placement[] = [];

    let tries = 0;
    while (coniferTrunks.length < q.conifers && tries < 6000) {
      tries++;
      const angle = rng() * Math.PI * 2;
      const radius = 27 + Math.sqrt(rng()) * 38;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const h = heightAt(x, z);
      if (h < 0.7 || h > 9.4) continue;
      if (slopeAt(x, z) > 0.78) continue;
      // Keep the central meadow open (camera path) and leave room around the Echo Gate.
      if (Math.hypot(x, z) < 26 || nearArch(x, z, 12)) continue;

      const s = 0.85 + rng() * 0.95;
      const rotY = rng() * Math.PI * 2;
      const hue = 0.37 + rng() * 0.06;
      const dark = new THREE.Color().setHSL(hue, 0.46, 0.2 + rng() * 0.06);
      const light = new THREE.Color().setHSL(hue - 0.015, 0.5, 0.3 + rng() * 0.07);
      const bark = new THREE.Color().setHSL(0.07, 0.32, 0.22 + rng() * 0.06);

      dummy.rotation.set(0, rotY, 0);

      dummy.position.set(x, h + 1.3 * s, z);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      coniferTrunks.push({ matrix: dummy.matrix.clone(), color: bark });

      dummy.position.set(x, h + 3.7 * s, z);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      coniferLow.push({ matrix: dummy.matrix.clone(), color: dark });

      dummy.position.set(x, h + 5.25 * s, z);
      dummy.scale.set(s * 0.86, s * 0.92, s * 0.86);
      dummy.updateMatrix();
      coniferHigh.push({ matrix: dummy.matrix.clone(), color: light });
    }

    const shadow = q.shadows;
    this.scene.add(
      buildInstanced(
        new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6, 1),
        propMaterial({ color: 0xffffff }),
        coniferTrunks,
        shadow,
      ),
    );
    this.scene.add(
      buildInstanced(
        new THREE.ConeGeometry(1.65, 2.8, 7, 1),
        propMaterial({ color: 0xffffff }),
        coniferLow,
        shadow,
      ),
    );
    this.scene.add(
      buildInstanced(
        new THREE.ConeGeometry(1.2, 2.3, 7, 1),
        propMaterial({ color: 0xffffff }),
        coniferHigh,
        shadow,
      ),
    );

    // ---- Broadleaf trees: trunk + round canopy ------------------------------
    const broadTrunks: Placement[] = [];
    const broadCanopies: Placement[] = [];

    tries = 0;
    while (broadTrunks.length < q.broadleaf && tries < 6000) {
      tries++;
      const angle = rng() * Math.PI * 2;
      const radius = 27 + Math.sqrt(rng()) * 32;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const h = heightAt(x, z);
      if (h < 0.6 || h > 7.6) continue;
      if (slopeAt(x, z) > 0.6) continue;
      if (Math.hypot(x, z) < 26 || nearArch(x, z, 12)) continue;

      const s = 0.8 + rng() * 0.85;
      const rotY = rng() * Math.PI * 2;
      const canopy = new THREE.Color().setHSL(0.23 + rng() * 0.08, 0.5 + rng() * 0.14, 0.3 + rng() * 0.12);
      const bark = new THREE.Color().setHSL(0.08, 0.3, 0.24 + rng() * 0.06);

      dummy.rotation.set(0, rotY, 0);

      dummy.position.set(x, h + 1.45 * s, z);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      broadTrunks.push({ matrix: dummy.matrix.clone(), color: bark });

      dummy.position.set(x, h + 4.2 * s, z);
      dummy.scale.set(s * (1.0 + rng() * 0.3), s * (0.82 + rng() * 0.22), s * (1.0 + rng() * 0.3));
      dummy.updateMatrix();
      broadCanopies.push({ matrix: dummy.matrix.clone(), color: canopy });
    }

    this.scene.add(
      buildInstanced(
        new THREE.CylinderGeometry(0.24, 0.42, 2.9, 6, 1),
        propMaterial({ color: 0xffffff }),
        broadTrunks,
        shadow,
      ),
    );
    this.scene.add(
      buildInstanced(
        new THREE.IcosahedronGeometry(2.05, 1),
        propMaterial({ color: 0xffffff }),
        broadCanopies,
        shadow,
      ),
    );
  }

  private buildRocksAndBushes(): void {
    const q = this.quality;
    const rng = createRng(2718);
    const dummy = new THREE.Object3D();
    const shadow = q.shadows;

    // ---- Rocks ---------------------------------------------------------------
    const rocks: Placement[] = [];
    let tries = 0;
    while (rocks.length < q.rocks && tries < 5000) {
      tries++;
      const angle = rng() * Math.PI * 2;
      const radius = 8 + Math.sqrt(rng()) * 56;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const h = heightAt(x, z);
      if (h < WATER_LEVEL - 0.4 || h > 10) continue;
      if (Math.hypot(x, z) < 9) continue;
      if (Math.hypot(x - ARCH_POSITION.x, z - ARCH_POSITION.z) < 10) continue;

      const s = 0.35 + Math.pow(rng(), 2) * 2.1;
      dummy.position.set(x, h + s * 0.22, z);
      dummy.rotation.set(rng() * Math.PI, rng() * Math.PI * 2, rng() * Math.PI);
      dummy.scale.set(s * (0.85 + rng() * 0.5), s * (0.6 + rng() * 0.5), s * (0.85 + rng() * 0.5));
      dummy.updateMatrix();
      const tone = 0.36 + rng() * 0.2;
      rocks.push({
        matrix: dummy.matrix.clone(),
        color: new THREE.Color().setHSL(0.11 + rng() * 0.05, 0.05 + rng() * 0.06, tone),
      });
    }
    this.scene.add(
      buildInstanced(
        new THREE.DodecahedronGeometry(1, 0),
        propMaterial({ color: 0xffffff, roughness: 0.98 }),
        rocks,
        shadow,
      ),
    );

    // ---- Bushes --------------------------------------------------------------
    const bushes: Placement[] = [];
    tries = 0;
    while (bushes.length < q.bushes && tries < 5000) {
      tries++;
      const angle = rng() * Math.PI * 2;
      const radius = 6 + Math.sqrt(rng()) * 52;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const h = heightAt(x, z);
      if (h < WATER_LEVEL + 0.7 || h > 8.4) continue;
      if (slopeAt(x, z) > 0.7) continue;
      if (Math.hypot(x, z) < 7.5) continue;
      if (Math.hypot(x - ARCH_POSITION.x, z - ARCH_POSITION.z) < 8.5) continue;

      const s = 0.55 + rng() * 0.95;
      dummy.position.set(x, h + 0.34 * s, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(s * 1.2, s * 0.75, s * 1.2);
      dummy.updateMatrix();
      bushes.push({
        matrix: dummy.matrix.clone(),
        color: new THREE.Color().setHSL(0.28 + rng() * 0.1, 0.42 + rng() * 0.14, 0.2 + rng() * 0.1),
      });
    }
    this.scene.add(
      buildInstanced(
        new THREE.IcosahedronGeometry(1, 0),
        propMaterial({ color: 0xffffff }),
        bushes,
        shadow,
      ),
    );
  }

  /** Advance time, weather of light, water and animated props by dt seconds. */
  update(dt: number, elapsed: number, cameraPosition: THREE.Vector3): void {
    this.time.update(dt);
    const s = this.time.state;

    this.sky.applyState(s);
    this.sky.follow(cameraPosition);

    // Sun / moon light.
    this.sunLight.color.copy(this.time.getLightColor(this.tmpColor));
    this.sunLight.intensity = 0.4 + s.dayFactor * 2.7;
    this.time.getLightDirection(this.tmpVec);
    this.sunLight.position.copy(this.tmpVec).multiplyScalar(150);

    // Ambient sky light.
    this.hemiLight.color.copy(s.top).lerp(s.horizon, 0.55);
    this.hemiLight.intensity = 0.5 + s.dayFactor * 0.9;

    // Fog follows the horizon color.
    this.fog.color.copy(s.horizon).lerp(s.top, 0.3);
    this.fog.density = lerp(0.009, 0.0052, s.dayFactor);

    this.water.update(s, elapsed, this.fog.density);

    // Echo Gate animation: slow ring spin, pulsing glow, floating crystal.
    this.gateRing.rotation.z = elapsed * 0.22;
    this.gateRingMaterial.emissiveIntensity = 2.1 + Math.sin(elapsed * 2.1) * 0.55;
    this.gateCrystal.position.y = 3.35 + Math.sin(elapsed * 1.4) * 0.16;
    this.gateCrystal.rotation.y = elapsed * 0.9;
    this.gateLight.intensity = 26 + Math.sin(elapsed * 2.1) * 8 + s.nightFactor * 26;

    // Fireflies drift in small loops and are strongest at night.
    const attr = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.fireflyCount; i++) {
      const seed = this.fireflySeed[i];
      attr.setXYZ(
        i,
        this.fireflyBase[i * 3] + Math.sin(elapsed * 0.35 + seed) * 1.8,
        this.fireflyBase[i * 3 + 1] + Math.sin(elapsed * 0.9 + seed * 2.3) * 0.65,
        this.fireflyBase[i * 3 + 2] + Math.cos(elapsed * 0.28 + seed * 0.7) * 1.8,
      );
    }
    attr.needsUpdate = true;
    this.fireflyMaterial.opacity = 0.12 + s.nightFactor * 0.78;

    // Keep unused field referenced for future weather work.
    void this.quality;
  }

  dispose(): void {
    this.sky.dispose();
    this.water.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.dispose();
      }
    });
    this.fireflies.geometry.dispose();
    this.fireflyMaterial.dispose();
  }
}

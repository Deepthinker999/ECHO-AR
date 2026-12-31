import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';
import { BiomeWorld } from './BiomeWorld';
import { BIOMES } from './biomes';
import { ARCH_POSITION, heightAt as verdantHeight } from './Terrain';

/**
 * Biome 01: Verdant Wilds. Adds the Echo Gate ruin and the keeper camp
 * (Master Tool Bench, Soul Repairer, market stall and Waygate) to the shared biome.
 */
export class VerdantWilds extends BiomeWorld {
  private readonly repairRings: THREE.Mesh[] = [];
  private readonly waygateRings: THREE.Mesh[] = [];
  private readonly waygateCore: THREE.Mesh | null;
  private readonly marketSign: THREE.Mesh | null;
  private baseElapsed = 0;

  constructor(quality: QualitySettings) {
    super(BIOMES.verdant, quality);
    this.scene.name = 'VerdantWilds';

    this.scene.updateMatrixWorld(true);
    this.buildEchoGate(quality);
    this.buildBench(quality);
    this.buildRepairer();
    this.buildMarket();
    this.waygateCore = this.buildWaygate();
    this.marketSign = null;
  }

  private prop(options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, flatShading: true, ...options });
  }

  private addInteractable(kind: 'bench' | 'repairer' | 'market' | 'travel', id: string, label: string, x: number, z: number, radius: number): THREE.Vector3 {
    const y = this.heightAt(x, z);
    const pos = new THREE.Vector3(x, y, z);
    this.interactables.push({ id, kind, label, position: pos, radius, active: true });
    return pos;
  }

  private buildEchoGate(quality: QualitySettings): void {
    const archY = this.heightAt(ARCH_POSITION.x, ARCH_POSITION.z);
    const gate = new THREE.Group();
    gate.name = 'echo-gate';
    gate.position.set(ARCH_POSITION.x, archY, ARCH_POSITION.z);
    gate.rotation.y = 0.32;

    const stone = this.prop({ color: 0x8d9288, roughness: 0.95 });
    const stoneDark = this.prop({ color: 0x6f766e, roughness: 0.95 });

    const dais = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.7, 0.36, 14), stoneDark);
    dais.position.y = 0.08; dais.receiveShadow = true; gate.add(dais);
    const innerDais = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.16, 14), stone);
    innerDais.position.y = 0.32; innerDais.receiveShadow = true; gate.add(innerDais);

    const pillarGeo = new THREE.BoxGeometry(1.15, 3.5, 1.2);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, stone);
      pillar.position.set(side * 3.5, 1.95, 0);
      pillar.rotation.z = -side * 0.045;
      pillar.castShadow = quality.shadows; pillar.receiveShadow = true;
      gate.add(pillar);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.9, 0.45, 8), stoneDark);
      drum.position.set(side * 3.35, 0.55, 0);
      drum.castShadow = quality.shadows; gate.add(drum);

      // Rough collider that follows the rotated pillar position.
      const c = Math.cos(0.32);
      const s = Math.sin(0.32);
      const dx = side * 3.5;
      this.staticColliders.push({
        x: ARCH_POSITION.x + dx * c, y: archY, z: ARCH_POSITION.z - dx * s, radius: 0.7, halfHeight: 2.1,
      });
    }

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.95, 1.45), stone);
    lintel.position.set(0, 4.05, 0); lintel.castShadow = quality.shadows; lintel.receiveShadow = true; gate.add(lintel);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.4, 1.15), stoneDark);
    crown.position.set(0, 4.72, 0); crown.castShadow = quality.shadows; gate.add(crown);

    const ringMat = new THREE.MeshStandardMaterial({ color: 0x0b2a33, emissive: 0x37e2ff, emissiveIntensity: 2.4, roughness: 0.25, metalness: 0.3 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.075, 8, 48), ringMat);
    ring.position.set(0, 2.9, 0); gate.add(ring);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.045, 6, 40), ringMat);
    innerRing.position.set(0, 2.9, 0); innerRing.rotation.z = Math.PI / 6; gate.add(innerRing);

    const crystalMat = new THREE.MeshStandardMaterial({ color: 0xaef6ff, emissive: 0x3fd9ff, emissiveIntensity: 2.6, roughness: 0.15, metalness: 0.1, flatShading: true });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
    crystal.position.set(0, 3.35, 0); gate.add(crystal);

    const light = new THREE.PointLight(0x4fe6ff, 34, 22, 2);
    light.position.set(0, 3.3, 1.0); gate.add(light);
    this.scene.add(gate);
  }

  private buildBench(quality: QualitySettings): void {
    const pos = this.addInteractable('bench', 'bench', 'Use the Master Tool Bench', 6.8, 5.4, 3.0);
    const g = new THREE.Group();
    const wood = this.prop({ color: 0x7a5230 });
    const woodDark = this.prop({ color: 0x4f3420 });
    const metal = this.prop({ color: 0x8f9aa0, roughness: 0.4, metalness: 0.6 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.15), wood);
    top.position.y = 1.0; top.castShadow = quality.shadows; g.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.18), woodDark);
      leg.position.set(sx * 1.1, 0.48, sz * 0.42); g.add(leg);
    }
    const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.32), metal);
    anvil.position.set(-0.7, 1.24, 0); g.add(anvil);
    const hammer = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 5), woodDark);
    hammer.rotation.z = 0.9; hammer.position.set(0.2, 1.25, 0.1); g.add(hammer);
    const saw = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.16), metal);
    saw.position.set(0.85, 1.13, -0.2); g.add(saw);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 6), new THREE.MeshBasicMaterial({ color: 0x5ef2ff, toneMapped: false }));
    flame.position.set(-0.2, 1.42, 0.1); g.add(flame);
    const glow = new THREE.PointLight(0x5ef2ff, 9, 7, 2);
    glow.position.set(0, 1.8, 0); g.add(glow);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.32, 0.08), woodDark);
    sign.position.set(0, 1.82, -0.5); g.add(sign);
    g.position.copy(pos);
    this.scene.add(g);
  }

  private buildRepairer(): void {
    const pos = this.addInteractable('repairer', 'repairer', 'Use the Soul Repairer', -6.8, 5.6, 3.0);
    const g = new THREE.Group();
    const stone = this.prop({ color: 0x7d766a });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.3, 0.5, 8), stone);
    base.position.y = 0.25; g.add(base);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.6, 1.5, 8), this.prop({ color: 0x928978 }));
    pillar.position.y = 1.2; g.add(pillar);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), new THREE.MeshStandardMaterial({
      color: 0xfff0c0, emissive: 0xffc95e, emissiveIntensity: 2.4, roughness: 0.2, flatShading: true,
    }));
    crystal.position.y = 2.5; g.add(crystal);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x3a2a12, emissive: 0xffc95e, emissiveIntensity: 1.8, roughness: 0.3, metalness: 0.5 });
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95 + i * 0.28, 0.045, 6, 36), ringMat);
      ring.position.y = 2.2 + i * 0.35;
      ring.rotation.x = Math.PI / 2 + (i === 0 ? 0 : 0.35);
      g.add(ring);
      this.repairRings.push(ring);
    }
    const glow = new THREE.PointLight(0xffc95e, 12, 8, 2);
    glow.position.y = 2.5; g.add(glow);
    g.position.copy(pos);
    this.scene.add(g);
  }

  private buildMarket(): void {
    const pos = this.addInteractable('market', 'market', 'Visit the market stall', 8.4, -1.6, 3.2);
    const g = new THREE.Group();
    const wood = this.prop({ color: 0x6f4a2c });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.95, 1.0), wood);
    counter.position.set(0, 0.48, 0.7); counter.castShadow = true; g.add(counter);
    for (const sx of [-1.45, 1.45]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.7, 6), wood);
      post.position.set(sx, 1.35, 0.25); g.add(post);
    }
    const awn = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.12, 2.2), this.prop({ color: 0x2f9bb0 }));
    awn.position.set(0, 2.75, 0.5); awn.rotation.x = 0.12; awn.castShadow = true; g.add(awn);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.06, 0.5), this.prop({ color: 0xffd166 }));
    stripe.position.set(0, 2.83, 0.9); stripe.rotation.x = 0.12; g.add(stripe);
    for (let i = 0; i < 3; i++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), this.prop({ color: i === 1 ? 0xa87a44 : 0x8a6238 }));
      crate.position.set(-0.95 + i * 0.95, 1.18, 0.7); g.add(crate);
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd166, toneMapped: false }));
    lamp.position.set(1.3, 2.25, 0.3); g.add(lamp);
    const light = new THREE.PointLight(0xffd166, 8, 8, 2);
    light.position.set(1.3, 2.2, 0.5); g.add(light);
    g.position.copy(pos);
    this.scene.add(g);
  }

  private buildWaygate(): THREE.Mesh {
    const pos = this.addInteractable('travel', 'travel', 'Open the Waygate', 2.5, -10.5, 3.6);
    const g = new THREE.Group();
    const stone = this.prop({ color: 0x6d7a78 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.4 + (i % 2) * 0.5, 0.6), stone);
      s.position.set(Math.cos(a) * 2.2, 1.15, Math.sin(a) * 2.2);
      s.rotation.y = -a;
      s.castShadow = true;
      g.add(s);
      this.staticColliders.push({ x: pos.x + Math.cos(a) * 2.2, y: pos.y, z: pos.z + Math.sin(a) * 2.2, radius: 0.42, halfHeight: 1.3 });
    }
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x1a2a3a, emissive: 0xb07aff, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.4 });
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35 - i * 0.35, 0.05, 6, 36), ringMat);
      ring.position.y = 1.8; ring.rotation.x = Math.PI / 2 + i * 0.25;
      g.add(ring);
      this.waygateRings.push(ring);
    }
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.75, 28), new THREE.MeshBasicMaterial({
      color: 0xc79bff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    core.position.y = 1.8; core.rotation.x = -Math.PI / 2; g.add(core);
    const light = new THREE.PointLight(0xb07aff, 14, 10, 2);
    light.position.y = 2.2; g.add(light);
    g.position.copy(pos);
    this.scene.add(g);
    return core;
  }

  override update(dt: number, elapsed: number, cameraPosition: THREE.Vector3): void {
    super.update(dt, elapsed, cameraPosition);
    this.baseElapsed += dt;
    const t = this.baseElapsed;
    this.repairRings.forEach((ring, i) => {
      ring.rotation.z = t * (i === 0 ? 0.6 : -0.4);
      ring.position.y = 2.2 + i * 0.35 + Math.sin(t * 1.6 + i) * 0.08;
    });
    this.waygateRings.forEach((ring, i) => {
      ring.rotation.z = t * (i === 0 ? 0.5 : -0.7);
    });
    if (this.waygateCore) {
      (this.waygateCore.material as THREE.MeshBasicMaterial).opacity = 0.42 + Math.sin(t * 2.2) * 0.14;
    }
    void verdantHeight;
    void this.marketSign;
  }
}

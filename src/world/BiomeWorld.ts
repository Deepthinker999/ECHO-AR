import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';
import { createRng, fbm, lerp, smoothstep } from './noise';
import { Sky } from './Sky';
import { Water } from './Water';
import { TimeOfDay } from './TimeOfDay';
import { Weather } from './Weather';
import type { BiomeDef, PropStyle, WeatherKind } from './biomes';

export type InteractableKind = 'node' | 'bench' | 'repairer' | 'market' | 'travel' | 'scripture';

export interface Interactable {
  id: string;
  kind: InteractableKind;
  label: string;
  position: THREE.Vector3;
  radius: number;
  active: boolean;
  /** Resource nodes */
  itemId?: string;
  amount?: number;
  respawn?: number;
  maxRespawn?: number;
  visual?: THREE.Object3D;
  /** Scriptures */
  scriptureId?: string;
}

export interface StaticCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
  halfHeight: number;
}

interface Placement {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

const SPIRE_COLORS: Record<PropStyle, number[]> = {
  verdant: [0x6ff2ff],
  ember: [0xff6a2a, 0xffb347, 0xd9411e],
  frost: [0xaee8ff, 0xd8f5ff, 0x7fc8ef],
  crystal: [0x6ff2ff, 0xc08cff, 0x7a8cff, 0x5cf0d0],
  skyreach: [0xd8d0b8, 0xb8c4c8],
  ancient: [0xb8a37a, 0x9a8a6c, 0xd0bc8c],
};

function propMaterial(options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, flatShading: true, ...options });
}

function buildInstanced(
  geometry: THREE.BufferGeometry, material: THREE.Material, items: Placement[], castShadow: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(items.length, 1));
  for (let i = 0; i < items.length; i++) {
    mesh.setMatrixAt(i, items[i].matrix);
    mesh.setColorAt(i, items[i].color);
  }
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  mesh.computeBoundingSphere();
  return mesh;
}

function terrainColor(
  x: number, z: number, h: number, slope: number, waterLevel: number, c: BiomeDef['colors'], out: THREE.Color,
): void {
  const patch = fbm(x * 0.06 + 2.7, z * 0.06 - 9.4, 2);
  const patch2 = fbm(x * 0.17 - 5.5, z * 0.17 + 1.3, 2);
  const sand = new THREE.Color(c.sand);
  const sandWet = new THREE.Color(c.sandWet);
  const grassDark = new THREE.Color(c.grassDark);
  const grassMid = new THREE.Color(c.grassMid);
  const grassLight = new THREE.Color(c.grassLight);
  if (h < waterLevel + 0.35) {
    out.copy(sandWet);
    return;
  }
  const shore = 1 - smoothstep(waterLevel + 0.35, waterLevel + 1.5, h);
  if (shore > 0.001) {
    out.copy(grassMid).lerp(sand, shore);
    return;
  }
  out.copy(grassDark).lerp(grassMid, smoothstep(0.25, 0.6, patch));
  out.lerp(grassLight, smoothstep(0.55, 0.85, patch2) * 0.55);
  const highRock = smoothstep(7.2 + waterLevel, 9.6 + waterLevel, h);
  const steepRock = smoothstep(0.55, 1.05, slope);
  const rockMix = Math.max(0, Math.min(1, Math.max(highRock, steepRock * 0.85)));
  if (rockMix > 0) {
    const rockTone = new THREE.Color(c.rockDark).lerp(new THREE.Color(c.rock), patch2);
    out.lerp(rockTone, rockMix);
  }
}

/** A self-contained biome: terrain, sky, sea, light, props, resource nodes, scriptures and weather. */
export class BiomeWorld {
  readonly def: BiomeDef;
  readonly scene = new THREE.Scene();
  readonly time = new TimeOfDay(300);
  readonly weather: Weather;
  readonly interactables: Interactable[] = [];
  readonly staticColliders: StaticCollider[] = [];
  readonly heightAt: (x: number, z: number) => number;
  readonly waterLevel: number;

  protected readonly quality: QualitySettings;
  protected readonly sky: Sky;
  protected readonly water: Water;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly bgColor = new THREE.Color(0x0a1f2e);
  /** False in AR and hand views: sky, fog and solid background are hidden so the camera shows through. */
  private backdropVisible = true;
  private readonly fogTint = new THREE.Color();
  private weatherKinds: WeatherKind[];
  private weatherIndex = 0;
  private weatherTimer: number;
  private nodeId = 0;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpVec = new THREE.Vector3();

  constructor(def: BiomeDef, quality: QualitySettings) {
    this.def = def;
    this.quality = quality;
    this.heightAt = def.heightAt;
    this.waterLevel = def.waterLevel;
    this.scene.name = def.name;
    this.scene.background = this.bgColor;
    this.fog = new THREE.FogExp2(0xc9ecff, 0.0046);
    this.scene.fog = this.fog;
    this.fogTint.setHex(def.colors.fogTint);

    this.sky = new Sky();
    this.scene.add(this.sky.group);

    this.water = new Water({ deep: def.colors.waterDeep, shallow: def.colors.waterShallow });
    this.water.mesh.position.y = def.waterLevel;
    this.scene.add(this.water.mesh);

    const terrain = this.createTerrain();
    this.scene.add(terrain);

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

    this.buildProps();
    this.buildNodes();
    this.buildScriptures();

    this.weatherKinds = def.weathers.length > 0 ? def.weathers : ['clear'];
    this.weather = new Weather(this.scene, quality.level === 'high' ? 420 : 220);
    this.weather.setKind(this.weatherKinds[0]);
    this.weatherTimer = 70 + Math.random() * 50;
    this.weatherIndex = 0;
    this.scene.updateMatrixWorld(true);
  }

  get name(): string {
    return this.def.name;
  }

  /** Hide (or show) the sky, fog and solid background for transparent camera views. */
  setBackdrop(visible: boolean): void {
    this.backdropVisible = visible;
    this.sky.group.visible = visible;
    this.scene.fog = visible ? this.fog : null;
    this.scene.background = visible ? this.bgColor : null;
  }

  get clockLabel(): string {
    return this.time.getLabel();
  }

  get weatherLabel(): string {
    return this.weather.kind === 'clear' ? 'Clear' : this.weatherKindLabel(this.weather.kind);
  }

  private weatherKindLabel(k: WeatherKind): string {
    const labels: Record<WeatherKind, string> = {
      clear: 'Clear', mist: 'Mist', rain: 'Rain', snow: 'Snow', blizzard: 'Blizzard', ash: 'Ashfall',
      embers: 'Ember Wind', shards: 'Shard Drift', wind: 'High Wind', dust: 'Dust Storm',
    };
    return labels[k];
  }

  private createTerrain(): THREE.Mesh {
    const size = this.def.size;
    const segs = this.quality.level === 'high' ? 180 : 128;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const position = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(position.count * 3);
    const c = new THREE.Color();
    const e = 0.6;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const h = this.heightAt(x, z);
      position.setY(i, h);
      const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
      const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
      const slope = Math.hypot(dx, dz) / (2 * e);
      terrainColor(x, z, h, slope, this.waterLevel, this.def.colors, c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.88, metalness: 0, flatShading: false,
    }));
    mesh.name = `${this.def.id}-terrain`;
    mesh.receiveShadow = true;
    return mesh;
  }

  private count(base: number): number {
    return Math.max(1, Math.round(base * (this.quality.level === 'high' ? 1 : 0.55)));
  }

  /** Find a free spot: on land, not too steep, outside the camp clearing. */
  private randomSpot(rng: () => number, minR: number, maxR: number, minHeight: number, maxSlope: number, clear?: number): { x: number; z: number; h: number } | null {
    // Keep the keeper camp clear in Verdant Wilds; other biomes can have props closer to the start.
    const clearR = clear ?? (this.def.id === 'verdant' ? 11 : 6);
    for (let tries = 0; tries < 40; tries++) {
      const angle = rng() * Math.PI * 2;
      const radius = minR + Math.sqrt(rng()) * (maxR - minR);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (Math.hypot(x, z) < clearR) continue;
      const h = this.heightAt(x, z);
      if (h < Math.max(this.waterLevel, 0) + minHeight || h > maxHeightFor(this.def.id)) continue;
      const e = 0.7;
      const slope = Math.hypot(this.heightAt(x + e, z) - this.heightAt(x - e, z), this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
      if (slope > maxSlope) continue;
      return { x, z, h };
    }
    return null;
  }

  private buildProps(): void {
    const style = this.def.style;
    const rng = createRng(1000 + this.def.tier * 97);
    const dummy = new THREE.Object3D();
    const shadow = this.quality.shadows;
    const maxR = this.def.radius * 0.84;
    const treeCount = this.count(this.def.propCounts.trees);
    const rockCount = this.count(this.def.propCounts.rocks);
    const bushCount = this.count(this.def.propCounts.bushes);
    const spireCount = this.count(this.def.propCounts.spires);

    // ---- Trees -------------------------------------------------------------
    if (treeCount > 0) {
      const trunks: Placement[] = [];
      const canopies: Placement[] = [];
      const canopies2: Placement[] = [];
      for (let i = 0; i < treeCount; i++) {
        const spot = this.randomSpot(rng, Math.min(18, maxR * 0.4), maxR, 0.55, 0.8);
        if (!spot) continue;
        const s = 0.8 + rng() * 0.6;
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.position.set(spot.x, spot.h + 1.2 * s, spot.z);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        const bark = new THREE.Color().setHSL(0.07, 0.3, 0.2 + rng() * 0.07);
        trunks.push({ matrix: dummy.matrix.clone(), color: bark });
        this.staticColliders.push({ x: spot.x, y: spot.h, z: spot.z, radius: 0.45 * s, halfHeight: 1.4 * s });

        if (style === 'verdant') {
          const conifer = i % 3 !== 0;
          const hue = 0.34 + rng() * 0.07;
          if (conifer) {
            const dark = new THREE.Color().setHSL(hue, 0.46, 0.2 + rng() * 0.06);
            const light = new THREE.Color().setHSL(hue - 0.015, 0.5, 0.3 + rng() * 0.07);
            dummy.position.set(spot.x, spot.h + 3.4 * s, spot.z); dummy.scale.set(s, s, s); dummy.updateMatrix();
            canopies.push({ matrix: dummy.matrix.clone(), color: dark });
            dummy.position.set(spot.x, spot.h + 4.9 * s, spot.z); dummy.scale.set(s * 0.86, s * 0.92, s * 0.86); dummy.updateMatrix();
            canopies2.push({ matrix: dummy.matrix.clone(), color: light });
          } else {
            const leaf = new THREE.Color().setHSL(0.23 + rng() * 0.08, 0.5 + rng() * 0.14, 0.3 + rng() * 0.12);
            dummy.position.set(spot.x, spot.h + 3.9 * s, spot.z);
            dummy.scale.set(s * (1 + rng() * 0.3), s * (0.82 + rng() * 0.22), s * (1 + rng() * 0.3));
            dummy.updateMatrix();
            canopies.push({ matrix: dummy.matrix.clone(), color: leaf });
          }
        } else if (style === 'frost') {
          const leaf = new THREE.Color().setHSL(0.56, 0.35 + rng() * 0.15, 0.72 + rng() * 0.12);
          dummy.position.set(spot.x, spot.h + 3.3 * s, spot.z); dummy.scale.set(s * 1.15, s * 1.05, s * 1.15); dummy.updateMatrix();
          canopies.push({ matrix: dummy.matrix.clone(), color: leaf });
          dummy.position.set(spot.x, spot.h + 4.9 * s, spot.z); dummy.scale.set(s * 0.8, s * 0.86, s * 0.8); dummy.updateMatrix();
          canopies2.push({ matrix: dummy.matrix.clone(), color: leaf.clone().offsetHSL(0, 0, 0.08) });
        } else if (style === 'ember') {
          const leaf = new THREE.Color().setHSL(0.03, 0.55, 0.2 + rng() * 0.07);
          dummy.position.set(spot.x, spot.h + 3.2 * s, spot.z); dummy.scale.set(s * 1.05, s * 0.55, s * 1.05); dummy.updateMatrix();
          canopies.push({ matrix: dummy.matrix.clone(), color: leaf });
        } else if (style === 'skyreach') {
          const leaf = new THREE.Color().setHSL(0.16 + rng() * 0.07, 0.5, 0.5 + rng() * 0.1);
          dummy.position.set(spot.x, spot.h + 3.8 * s, spot.z);
          dummy.scale.set(s * 1.1, s * 0.72, s * 1.1); dummy.updateMatrix();
          canopies.push({ matrix: dummy.matrix.clone(), color: leaf });
        } else {
          const leaf = new THREE.Color().setHSL(0.1, 0.35, 0.34 + rng() * 0.1);
          dummy.position.set(spot.x, spot.h + 3.5 * s, spot.z); dummy.scale.set(s * 0.95, s * 0.5, s * 0.95); dummy.updateMatrix();
          canopies.push({ matrix: dummy.matrix.clone(), color: leaf });
        }
      }
      this.scene.add(buildInstanced(new THREE.CylinderGeometry(0.22, 0.36, 2.5, 6), propMaterial({ color: 0xffffff }), trunks, shadow));
      if (style === 'verdant' || style === 'frost') {
        // Stacked cones for pines; broadleaf canopies use the bigger cone as a rounded blob below.
        this.scene.add(buildInstanced(new THREE.ConeGeometry(1.7, 2.9, 7), propMaterial({ color: 0xffffff }), canopies, shadow));
        this.scene.add(buildInstanced(new THREE.ConeGeometry(1.2, 2.3, 7), propMaterial({ color: 0xffffff }), canopies2, shadow));
        // Add round canopies for each broadleaf so the forest has two silhouettes.
        const broad: Placement[] = [];
        for (let i = 0; i < canopies.length; i += 3) {
          broad.push({ matrix: canopies[i].matrix.clone(), color: canopies[i].color.clone().offsetHSL(0.01, 0, -0.03) });
        }
        if (broad.length > 0) {
          this.scene.add(buildInstanced(new THREE.IcosahedronGeometry(1.9, 1), propMaterial({ color: 0xffffff }), broad, shadow));
        }
      } else {
        this.scene.add(buildInstanced(new THREE.IcosahedronGeometry(1.85, 1), propMaterial({ color: 0xffffff }), canopies, shadow));
      }
    }

    // ---- Rocks -------------------------------------------------------------
    if (rockCount > 0) {
      const rocks: Placement[] = [];
      for (let i = 0; i < rockCount; i++) {
        const spot = this.randomSpot(rng, 8, maxR, -0.3, 1.4);
        if (!spot) continue;
        const s = 0.35 + Math.pow(rng(), 2) * 2.2;
        dummy.position.set(spot.x, spot.h + s * 0.22, spot.z);
        dummy.rotation.set(rng() * Math.PI, rng() * Math.PI * 2, rng() * Math.PI);
        dummy.scale.set(s * (0.85 + rng() * 0.5), s * (0.6 + rng() * 0.5), s * (0.85 + rng() * 0.5));
        dummy.updateMatrix();
        const tone = 0.36 + rng() * 0.22;
        const base = new THREE.Color(this.def.colors.rock);
        const hsl = { h: 0, s: 0, l: 0 };
        base.getHSL(hsl);
        rocks.push({ matrix: dummy.matrix.clone(), color: new THREE.Color().setHSL(hsl.h, hsl.s * 0.5, tone) });
        if (s > 1.0) this.staticColliders.push({ x: spot.x, y: spot.h, z: spot.z, radius: 0.5 * s, halfHeight: 0.45 * s });
      }
      this.scene.add(buildInstanced(new THREE.DodecahedronGeometry(1, 0), propMaterial({ color: 0xffffff, roughness: 0.98 }), rocks, shadow));
    }

    // ---- Bushes / small growth ---------------------------------------------
    if (bushCount > 0) {
      const bushes: Placement[] = [];
      for (let i = 0; i < bushCount; i++) {
        const spot = this.randomSpot(rng, 8, maxR, 0.5, 0.7);
        if (!spot) continue;
        const s = 0.55 + rng() * 0.95;
        dummy.position.set(spot.x, spot.h + 0.34 * s, spot.z);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.set(s * 1.2, s * 0.75, s * 1.2);
        dummy.updateMatrix();
        let color: THREE.Color;
        if (style === 'verdant') color = new THREE.Color().setHSL(0.28 + rng() * 0.1, 0.42 + rng() * 0.14, 0.2 + rng() * 0.1);
        else if (style === 'ember') color = new THREE.Color().setHSL(0.04, 0.45, 0.18 + rng() * 0.08);
        else if (style === 'frost') color = new THREE.Color().setHSL(0.55, 0.3, 0.72 + rng() * 0.12);
        else if (style === 'crystal') color = new THREE.Color().setHSL(0.72 + rng() * 0.08, 0.45, 0.36 + rng() * 0.12);
        else if (style === 'skyreach') color = new THREE.Color().setHSL(0.28 + rng() * 0.08, 0.38, 0.36 + rng() * 0.1);
        else color = new THREE.Color().setHSL(0.12 + rng() * 0.04, 0.36, 0.32 + rng() * 0.08);
        bushes.push({ matrix: dummy.matrix.clone(), color });
      }
      this.scene.add(buildInstanced(new THREE.IcosahedronGeometry(1, 0), propMaterial({ color: 0xffffff }), bushes, shadow));
    }

    // ---- Spires: crystals, ice spikes, obelisks or pillars -----------------
    if (spireCount > 0) {
      const spires: Placement[] = [];
      const palette = SPIRE_COLORS[style];
      for (let i = 0; i < spireCount; i++) {
        const spot = this.randomSpot(rng, 9, maxR, 0.1, 1.2);
        if (!spot) continue;
        const s = 0.6 + rng() * 1.15;
        dummy.position.set(spot.x, spot.h + (style === 'crystal' || style === 'ember' ? 2.6 : 2.5) * s, spot.z);
        dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
        dummy.scale.set(s * (0.8 + rng() * 0.5), s * (0.8 + rng() * 0.7), s * (0.8 + rng() * 0.5));
        dummy.updateMatrix();
        const color = new THREE.Color(palette[Math.floor(rng() * palette.length)]);
        spires.push({ matrix: dummy.matrix.clone(), color });
        this.staticColliders.push({ x: spot.x, y: spot.h, z: spot.z, radius: 0.65 * s, halfHeight: 2.1 * s });
      }
      let geo: THREE.BufferGeometry;
      if (style === 'crystal' || style === 'ember') geo = new THREE.OctahedronGeometry(1.1, 0);
      else if (style === 'frost') geo = new THREE.ConeGeometry(0.8, 4.8, 5);
      else geo = new THREE.BoxGeometry(1.0, 4.6, 1.0);
      const mat = propMaterial({ color: 0xffffff, roughness: style === 'crystal' || style === 'ember' ? 0.22 : 0.85, metalness: style === 'crystal' ? 0.25 : 0 });
      this.scene.add(buildInstanced(geo, mat, spires, shadow));
    }
  }

  /** Resource nodes: wood, fiber, stone, crystal and the biome's unique resource. */
  private buildNodes(): void {
    const rng = createRng(5000 + this.def.tier * 131);
    const types = ['wood', 'fiber', 'stone', 'crystal', 'wood', 'fiber', this.def.uniqueResource, this.def.uniqueResource];
    const count = this.quality.level === 'high' ? 20 : 14;
    const maxR = this.def.radius * 0.72;
    for (let i = 0; i < count; i++) {
      const spot = this.randomSpot(rng, this.def.id === 'verdant' ? 13 : 9, maxR, 0.4, 0.75);
      if (!spot) continue;
      const item = types[i % types.length];
      const visual = this.createNodeVisual(item);
      visual.position.set(spot.x, spot.h, spot.z);
      visual.rotation.y = rng() * Math.PI * 2;
      this.scene.add(visual);
      this.interactables.push({
        id: `node-${this.def.id}-${this.nodeId++}`,
        kind: 'node',
        label: `Gather ${itemLabel(item)}`,
        position: new THREE.Vector3(spot.x, spot.h, spot.z),
        radius: 2.6,
        active: true,
        itemId: item,
        amount: item === 'crystal' || item === this.def.uniqueResource ? 1 : 2,
        respawn: 0,
        maxRespawn: 45,
        visual,
      });
    }
  }

  private createNodeVisual(item: string): THREE.Group {
    const g = new THREE.Group();
    const add = (mesh: THREE.Mesh, x = 0, y = 0, z = 0): void => {
      mesh.position.set(x, y, z);
      mesh.castShadow = this.quality.shadows;
      g.add(mesh);
    };
    if (item === 'wood') {
      const m = propMaterial({ color: 0x8a5a32 });
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.3, 6), m);
      a.rotation.z = Math.PI / 2; a.rotation.y = 0.4; add(a, 0, 0.2, 0);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.2, 6), propMaterial({ color: 0x6f4526 }));
      b.rotation.z = Math.PI / 2; b.rotation.y = -0.5; add(b, 0.05, 0.42, 0.05);
    } else if (item === 'fiber') {
      const m = propMaterial({ color: 0x7fbf58 });
      for (let i = 0; i < 5; i++) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.9 + (i % 2) * 0.3, 4), m);
        c.position.set((i - 2) * 0.14, 0.45, ((i % 2) - 0.5) * 0.2);
        c.rotation.z = (i - 2) * 0.16;
        g.add(c);
      }
    } else if (item === 'stone') {
      const m = propMaterial({ color: 0x8d8f8a, roughness: 0.95 });
      add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 0), m), 0, 0.32, 0);
      add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), m), 0.5, 0.2, 0.2);
      add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), m), -0.42, 0.16, -0.25);
    } else if (item === 'frostBloom') {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.6, 5), propMaterial({ color: 0x7fb6a8 })), 0, 0.3, 0);
      const petal = propMaterial({ color: 0xbfeaff, roughness: 0.4 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 4), petal), Math.cos(a) * 0.24, 0.64, Math.sin(a) * 0.24);
      }
      add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 4), propMaterial({ color: 0xfff2a8 })), 0, 0.68, 0);
    } else if (item === 'windReed') {
      const m = propMaterial({ color: 0xc8d98a });
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.7 + (i % 2) * 0.4, 5), m);
        c.position.set((i - 1.5) * 0.16, 0.9, (i % 2) * 0.14);
        c.rotation.z = (i - 1.5) * 0.12;
        g.add(c);
      }
    } else if (item === 'runeFragment') {
      const m = propMaterial({ color: 0x9a8a6c });
      add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.22), m), 0, 0.55, 0);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 18), new THREE.MeshBasicMaterial({ color: 0xffcf6a }));
      glow.position.set(0, 0.6, 0.13); g.add(glow);
    } else {
      // Crystal, ember core and prism shard share a glowing shard shape.
      const color = item === 'emberCore' ? 0xff8a3c : item === 'prismShard' ? 0xc08cff : 0x5ef2ff;
      const m = propMaterial({ color, roughness: 0.2, metalness: 0.2 });
      const a = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), m);
      a.scale.set(0.8, 1.7, 0.8); a.position.y = 0.75; a.rotation.z = 0.2; g.add(a);
      const b = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), m);
      b.scale.set(0.8, 1.5, 0.8); b.position.set(0.36, 0.42, 0.12); b.rotation.z = -0.35; g.add(b);
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), m);
      c.scale.set(0.8, 1.5, 0.8); c.position.set(-0.34, 0.36, -0.1); c.rotation.z = 0.4; g.add(c);
    }
    return g;
  }

  private buildScriptures(): void {
    for (const s of this.def.scriptures) {
      let x = s.x;
      let z = s.z;
      let h = this.heightAt(x, z);
      if (h < this.waterLevel + 0.4) {
        // Pull the tablet toward the island until it sits on dry land.
        for (let k = 1; k <= 10 && h < this.waterLevel + 0.4; k++) {
          x = s.x * (1 - k * 0.08);
          z = s.z * (1 - k * 0.08);
          h = this.heightAt(x, z);
        }
      }
      const g = new THREE.Group();
      const stone = propMaterial({ color: 0x8a806a });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.3, 8), stone);
      base.position.y = 0.15; g.add(base);
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.25, 0.22), propMaterial({ color: 0xb6a888 }));
      tablet.position.y = 1.05; tablet.rotation.x = -0.18; tablet.castShadow = this.quality.shadows; g.add(tablet);
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd166, toneMapped: false });
      const rune = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.05, 6, 20), glowMat);
      rune.position.set(0, 1.08, 0.17); rune.rotation.x = -0.18; g.add(rune);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.03, 6, 28), ringMat);
      ring.position.y = 1.1; ring.rotation.x = Math.PI / 2; g.add(ring);
      g.position.set(x, h, z);
      this.scene.add(g);
      this.interactables.push({
        id: `scripture-${s.id}`,
        kind: 'scripture',
        label: 'Read the lore scripture',
        position: new THREE.Vector3(x, h, z),
        radius: 2.8,
        active: true,
        scriptureId: s.id,
        visual: g,
      });
    }
  }

  setScriptureFound(id: string, found: boolean): void {
    const it = this.interactables.find((i) => i.kind === 'scripture' && i.scriptureId === id);
    if (it) {
      it.active = !found;
      if (it.visual) it.visual.visible = !found;
    }
  }

  setWeather(kind: WeatherKind): void {
    this.weather.setKind(kind);
  }

  /** Advance the biome clock, weather, sky, sea and lights. Call with the active camera position. */
  update(dt: number, elapsed: number, cameraPosition: THREE.Vector3): void {
    this.time.update(dt);
    const s = this.time.state;

    // Weather cycle: one change every 70-120 seconds.
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0 && this.weatherKinds.length > 1) {
      this.weatherIndex = (this.weatherIndex + 1) % this.weatherKinds.length;
      this.weather.setKind(this.weatherKinds[this.weatherIndex]);
      this.weatherTimer = 70 + Math.random() * 50;
    }
    this.weather.update(dt, cameraPosition, elapsed);
    const wLight = this.weather.lightScale();
    const biomeLight = this.def.colors.lightScale;

    this.sky.applyState(s);
    this.sky.follow(cameraPosition);

    this.sunLight.color.copy(this.time.getLightColor(this.tmpColor));
    this.sunLight.intensity = (0.4 + s.dayFactor * 2.7) * biomeLight * wLight;
    this.time.getLightDirection(this.tmpVec);
    this.sunLight.position.copy(this.tmpVec).multiplyScalar(150);
    this.sunLight.target.position.set(cameraPosition.x, 0, cameraPosition.z);
    this.sunLight.target.updateMatrixWorld();

    this.hemiLight.color.copy(s.top).lerp(s.horizon, 0.55);
    this.hemiLight.intensity = (0.5 + s.dayFactor * 0.9) * Math.max(0.75, biomeLight) * wLight;

    const fogTintMix = this.def.colors.fogMix;
    this.fog.color.copy(s.horizon).lerp(s.top, 0.3).lerp(this.fogTint, fogTintMix);
    this.fog.density = (lerp(0.009, 0.0052, s.dayFactor) + this.weather.fogAdd()) * (biomeLight < 0.9 ? 1.25 : 1);

    this.water.update(s, elapsed, this.fog.density, Math.max(0.45, biomeLight));
    if (this.backdropVisible) {
      this.sky.group.visible = true;
      this.scene.fog = this.fog;
      this.scene.background = this.bgColor.copy(this.fog.color);
    } else {
      this.sky.group.visible = false;
      this.scene.fog = null;
      this.scene.background = null;
    }

    // Resource nodes respawn after a short wait.
    for (const it of this.interactables) {
      if (it.kind !== 'node' || it.active) continue;
      it.respawn = (it.respawn ?? 0) - dt;
      if (it.respawn <= 0) {
        it.active = true;
        if (it.visual) it.visual.visible = true;
      }
    }
  }

  /** Hide or show an interactable mesh (used by the base and nodes). */
  setInteractableVisible(it: Interactable, visible: boolean): void {
    it.active = visible;
    if (it.visual) it.visual.visible = visible;
  }

  dispose(): void {
    this.sky.dispose();
    this.water.dispose();
    this.weather.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.dispose();
      }
    });
  }
}

function maxHeightFor(id: string): number {
  if (id === 'skyreach') return 24;
  if (id === 'ember' || id === 'frost' || id === 'crystal' || id === 'ancient') return 30;
  return 12;
}

function itemLabel(item: string): string {
  const names: Record<string, string> = {
    wood: 'Timber Branch', fiber: 'Meadow Fiber', stone: 'River Stone', crystal: 'Echo Crystal',
    emberCore: 'Ember Core', frostBloom: 'Frost Bloom', prismShard: 'Prism Shard', windReed: 'Wind Reed',
    runeFragment: 'Rune Fragment',
  };
  return names[item] ?? item;
}

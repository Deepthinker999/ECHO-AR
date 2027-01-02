import * as THREE from 'three';
import { clamp, fbm, lerp, smoothstep } from './noise';

/**
 * Terrain shape for the Verdant Wilds island.
 * The same heightAt() function is used by the mesh and by anything placed on the ground,
 * so trees, rocks and (later) the player always sit exactly on the surface.
 */

export const WATER_LEVEL = -0.55;
export const ISLAND_RADIUS = 86;
export const TERRAIN_SIZE = 180;
const TERRAIN_SEGMENTS = 180;

/** Flat meadow height at the centre of the island (player start area). */
export const MEADOW_HEIGHT = 2.6;

/** World position of the ancient Echo Gate ruin. */
export const ARCH_POSITION = { x: -6, z: -14 };

export function heightAt(x: number, z: number): number {
  const d = Math.hypot(x, z);

  const hills = fbm(x * 0.016 + 10.3, z * 0.016 - 4.7, 4);
  const detail = fbm(x * 0.05 - 3.1, z * 0.05 + 8.2, 3);

  // Rolling land: gentler low ground, bigger ridges where the noise is high.
  const land = 0.9 + hills * 8.6 + Math.max(0, hills - 0.52) * 9.0;

  // Island mask: land in the centre, drops under the water line at the edge.
  const edge = smoothstep(ISLAND_RADIUS * 0.42, ISLAND_RADIUS, d + (detail - 0.5) * 16);
  let h = lerp(land, -7.5, edge);

  // Flatten the meadow around the origin so the first area is easy to walk on.
  const meadow = 1 - smoothstep(9, 25, d);
  h = lerp(h, MEADOW_HEIGHT, meadow);

  // Fine bumps everywhere except the meadow.
  h += (detail - 0.5) * 1.1 * (1 - edge) * (1 - meadow * 0.85);
  return h;
}

/** Approximate steepness (0 = flat, higher = steeper) from the height field. */
export function slopeAt(x: number, z: number): number {
  const e = 0.6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

const COLORS = {
  sand: new THREE.Color(0xd9c38f),
  sandWet: new THREE.Color(0x8f8058),
  grassDark: new THREE.Color(0x24553a),
  grassMid: new THREE.Color(0x43884b),
  grassLight: new THREE.Color(0xa1cf68),
  rock: new THREE.Color(0x7d8177),
  rockDark: new THREE.Color(0x5a6059),
};

function colorAt(x: number, z: number, h: number, slope: number, out: THREE.Color): void {
  const patch = fbm(x * 0.06 + 2.7, z * 0.06 - 9.4, 2);
  const patch2 = fbm(x * 0.17 - 5.5, z * 0.17 + 1.3, 2);

  if (h < WATER_LEVEL + 0.35) {
    // Under water or right at the shoreline.
    out.copy(COLORS.sandWet);
    return;
  }

  // Shore band.
  const shore = 1 - smoothstep(WATER_LEVEL + 0.35, WATER_LEVEL + 1.5, h);
  if (shore > 0) {
    out.copy(COLORS.grassMid).lerp(COLORS.sand, shore);
    return;
  }

  // Grass tones, varied by low frequency patches.
  out.copy(COLORS.grassDark).lerp(COLORS.grassMid, smoothstep(0.25, 0.6, patch));
  out.lerp(COLORS.grassLight, smoothstep(0.55, 0.85, patch2) * 0.48);

  // Higher ground becomes rocky.
  const highRock = smoothstep(7.2, 9.6, h);
  const steepRock = smoothstep(0.55, 1.05, slope);
  const rockMix = clamp(Math.max(highRock, steepRock * 0.85), 0, 1);
  if (rockMix > 0) {
    const rockTone = COLORS.rockDark.clone().lerp(COLORS.rock, patch2);
    out.lerp(rockTone, rockMix);
  }
}

export function createTerrainMesh(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
  geo.rotateX(-Math.PI / 2);

  const position = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const h = heightAt(x, z);
    position.setY(i, h);

    colorAt(x, z, h, slopeAt(x, z), c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    flatShading: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  return mesh;
}

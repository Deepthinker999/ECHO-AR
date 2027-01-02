import * as THREE from 'three';
import type { SkyState } from './TimeOfDay';
import { WATER_LEVEL } from './Terrain';

const WATER_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;

  void main() {
    vec3 p = position;
    // Gentle rolling waves (geometry is already rotated flat, so y is up).
    float wave = sin(p.x * 0.16 + uTime * 0.8) * 0.14
               + sin(p.z * 0.21 - uTime * 0.6) * 0.12
               + sin((p.x + p.z) * 0.07 + uTime * 0.35) * 0.16;
    p.y += wave;

    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform float uTime;
  uniform float uFogDensity;
  varying vec3 vWorldPos;

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 viewDir = toCam / max(dist, 0.001);

    // Looking straight down shows deep water; looking across shows the bright horizon color.
    float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.0);
    vec3 col = mix(uDeep, uShallow, 0.25 + 0.35 * fresnel);
    col = mix(col, uHorizon, fresnel * 0.6);

    // Moving glints on the surface.
    float glint = sin(vWorldPos.x * 0.9 + uTime * 1.3) * sin(vWorldPos.z * 1.1 - uTime * 0.9);
    col += uSunColor * smoothstep(0.86, 1.0, glint) * 0.16;

    // Manual distance fog so the sea blends into the horizon.
    float fog = 1.0 - exp(-dist * uFogDensity);
    col = mix(col, uHorizon, clamp(fog, 0.0, 1.0));

    gl_FragColor = vec4(col, 0.94);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const DAY_DEEP = new THREE.Color(0x0b4f6c);
const DAY_SHALLOW = new THREE.Color(0x2aa6b8);
const NIGHT_DEEP = new THREE.Color(0x030d1c);
const NIGHT_SHALLOW = new THREE.Color(0x0b2a45);

/** Animated sea that surrounds the island. */
export class Water {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(colors?: { deep?: number; shallow?: number }) {
    if (colors?.deep !== undefined) DAY_DEEP.setHex(colors.deep);
    if (colors?.shallow !== undefined) DAY_SHALLOW.setHex(colors.shallow);
    const geo = new THREE.PlaneGeometry(760, 760, 72, 72);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      uniforms: {
        uDeep: { value: DAY_DEEP.clone() },
        uShallow: { value: DAY_SHALLOW.clone() },
        uHorizon: { value: new THREE.Color(0xc9ecff) },
        uSunColor: { value: new THREE.Color(0xfff1cf) },
        uTime: { value: 0 },
        uFogDensity: { value: 0.006 },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'water';
    this.mesh.position.y = WATER_LEVEL;
    this.mesh.renderOrder = 1;
  }

  update(state: SkyState, elapsed: number, fogDensity: number, brightness = 1): void {
    const u = this.material.uniforms;
    const night = state.nightFactor;
    (u.uDeep.value as THREE.Color).copy(DAY_DEEP).lerp(NIGHT_DEEP, night).multiplyScalar(brightness);
    (u.uShallow.value as THREE.Color).copy(DAY_SHALLOW).lerp(NIGHT_SHALLOW, night).multiplyScalar(brightness);
    (u.uHorizon.value as THREE.Color).copy(state.horizon);
    (u.uSunColor.value as THREE.Color).copy(state.sunColor).multiplyScalar(state.dayFactor);
    u.uTime.value = elapsed;
    u.uFogDensity.value = fogDensity;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

import * as THREE from 'three';
import { createRng } from './noise';
import type { SkyState } from './TimeOfDay';

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uLower;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;

    // Sky gradient: horizon -> zenith, and a darker band below the horizon.
    vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
    col = mix(col, uLower, smoothstep(0.0, -0.3, h));

    // Sun disc and wide halo.
    vec3 s = normalize(uSunDir);
    float sd = max(dot(d, s), 0.0);
    float disc = smoothstep(0.9993, 0.99975, sd);
    float halo = pow(sd, 12.0);
    col += uSunColor * (disc * 1.8 + halo * 0.30);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Sky dome with a gradient shader plus a static star field that fades in at night. */
export class Sky {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  readonly starMaterial: THREE.PointsMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly stars: THREE.Points;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: {
        uTop: { value: new THREE.Color(0x2a74cc) },
        uHorizon: { value: new THREE.Color(0xc9ecff) },
        uLower: { value: new THREE.Color(0x4b8fb5) },
        uSunColor: { value: new THREE.Color(0xfff1cf) },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(460, 32, 16), this.material);
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.group.add(this.mesh);

    // Stars on the upper half of a large sphere.
    const rng = createRng(4242);
    const count = 700;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = rng() * Math.PI * 2;
      const y = 0.04 + rng() * 0.96;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      positions[i * 3] = Math.cos(theta) * r * 430;
      positions[i * 3 + 1] = y * 430;
      positions[i * 3 + 2] = Math.sin(theta) * r * 430;

      const tint = 0.75 + rng() * 0.25;
      colors[i * 3] = tint;
      colors[i * 3 + 1] = tint;
      colors[i * 3 + 2] = Math.min(1, tint + rng() * 0.15);
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.starMaterial = new THREE.PointsMaterial({
      size: 1.7,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });

    this.stars = new THREE.Points(starGeo, this.starMaterial);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    this.group.add(this.stars);
  }

  applyState(state: SkyState): void {
    const u = this.material.uniforms;
    (u.uTop.value as THREE.Color).copy(state.top);
    (u.uHorizon.value as THREE.Color).copy(state.horizon);
    (u.uLower.value as THREE.Color).copy(state.lower);
    (u.uSunColor.value as THREE.Color).copy(state.sunColor);
    (u.uSunDir.value as THREE.Vector3).copy(state.sunDir);

    // Keep the sun disc just under the horizon when it has set, so no glow shows at night.
    if (state.sunDir.y < -0.05) {
      (u.uSunColor.value as THREE.Color).multiplyScalar(0);
    }

    this.starMaterial.opacity = state.nightFactor * 0.9;
    this.stars.visible = state.nightFactor > 0.02;
  }

  follow(cameraPosition: THREE.Vector3): void {
    this.group.position.set(cameraPosition.x, 0, cameraPosition.z);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.stars.geometry.dispose();
    this.material.dispose();
    this.starMaterial.dispose();
  }
}

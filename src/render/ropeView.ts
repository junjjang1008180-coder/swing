import * as THREE from 'three';
import { config } from '../config';
import type { Rope } from '../physics/rope';
import { LaserBeam } from './laserBeam';

/** 화면에 그대로 쓰는 색(sRGB) */
const screenColor = (hex: number) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);

/** 빛처럼 더하되 밝은 하늘 앞에서도 색이 남도록, 뒤를 조금 가리며 섞는다. */
const glowing = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });

/** 두 점을 잇고 늘 카메라를 향하는 띠. position.x는 옆(-1~1), position.y는 앞뒤(0~1). */
const beamVertex = /* glsl */ `
  uniform vec3 start;
  uniform vec3 end;
  uniform float width;
  varying float vSide;
  varying float vAlong;
  void main() {
    vec3 a = (viewMatrix * vec4(start, 1.0)).xyz;
    vec3 b = (viewMatrix * vec4(end, 1.0)).xyz;
    vec3 center = mix(a, b, position.y);
    vec3 across = cross(b - a, center);
    across /= max(length(across), 1e-5);
    // 멀리 있는 쪽도 실처럼 가늘어지지 않게 거리에 따라 넓힌다.
    float reach = width * (0.2 + 0.05 * length(center));
    vSide = position.x;
    vAlong = position.y * distance(a, b);
    gl_Position = projectionMatrix * vec4(center + across * position.x * reach, 1.0);
  }`;

const beamFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float time;
  varying float vSide;
  varying float vAlong;
  void main() {
    float d = abs(vSide);
    float core = 1.0 - smoothstep(0.1, 0.24, d);
    float glow = pow(1.0 - d, 2.2);
    // 손에서 꽂힌 자리로 흘러가는 빛
    float pulse = 0.8 + 0.2 * sin(vAlong * 2.2 - time * 55.0);
    vec3 light = color * glow * 0.9 * pulse + vec3(1.0) * core;
    gl_FragColor = vec4(light, max(core, glow * 0.55)) * strength;
  }`;

/** 꽂힌 자리의 빛. 늘 카메라를 향한다. */
const flareVertex = /* glsl */ `
  uniform vec3 end;
  uniform float size;
  varying vec2 vPlace;
  void main() {
    vec4 center = viewMatrix * vec4(end, 1.0);
    vPlace = position.xy;
    // 벽 속에 반쯤 묻히지 않게 카메라 쪽으로 조금 당긴다.
    center.xyz *= 1.0 - min(0.5, 0.6 / max(length(center.xyz), 0.1));
    center.xy += position.xy * size * (1.0 + 0.03 * length(center.xyz));
    gl_Position = projectionMatrix * center;
  }`;

const flareFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float flash;
  varying vec2 vPlace;
  void main() {
    float d = length(vPlace);
    float glow = pow(max(0.0, 1.0 - d), 2.5);
    float core = 1.0 - smoothstep(0.08, 0.2 + flash * 0.15, d);
    // 꽂히는 순간 십자로 번지는 빛
    vec2 thin = 1.0 - smoothstep(vec2(0.0), vec2(0.07), abs(vPlace));
    float rays = max(thin.x, thin.y) * max(0.0, 1.0 - d) * flash;
    vec3 light = color * (glow + rays) + vec3(1.0) * core;
    gl_FragColor = vec4(light, max(core, glow * 0.5)) * strength;
  }`;

/** 앞뒤의 폭이 달라도 빛의 심이 휘어 보이지 않게 잘게 나눈다. */
const ribbon = () => {
  const geometry = new THREE.PlaneGeometry(2, 1, 2, 16);
  geometry.translate(0, 0.5, 0);
  return geometry;
};

/** 한 손에서 나가는 레이저 */
export class RopeView {
  readonly object = new THREE.Group();
  private readonly beam = new LaserBeam();
  private readonly hand = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private readonly flare: THREE.Mesh;
  private readonly uniforms: {
    color: { value: THREE.Color };
    start: { value: THREE.Vector3 };
    end: { value: THREE.Vector3 };
    width: { value: number };
    size: { value: number };
    strength: { value: number };
    flash: { value: number };
    time: { value: number };
  };

  constructor(
    private readonly side: number,
    color: number,
  ) {
    this.uniforms = {
      color: { value: screenColor(color) },
      start: { value: new THREE.Vector3() },
      end: { value: new THREE.Vector3() },
      width: { value: config.laser.width },
      size: { value: config.laser.flareSize },
      strength: { value: 1 },
      flash: { value: 0 },
      time: { value: 0 },
    };
    const line = new THREE.Mesh(ribbon(), glowing(beamVertex, beamFragment, this.uniforms));
    this.flare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glowing(flareVertex, flareFragment, this.uniforms));
    // 위치를 셰이더에서 정하므로 화면 밖 판정을 하지 않는다. 하늘보다 나중에 그린다.
    for (const mesh of [line, this.flare]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
    }
    this.object.add(line, this.flare);
  }

  /** hand가 없으면 1인칭으로 보고 화면 아래쪽에서 레이저를 쏜다. */
  update(camera: THREE.Camera, rope: Rope | null, hand: THREE.Vector3 | null, dt: number): void {
    const { beam, uniforms } = this;
    if (hand) {
      this.hand.copy(hand);
    } else {
      camera.updateMatrixWorld();
      this.hand.set(this.side * 0.4, -0.35, -0.5).applyMatrix4(camera.matrixWorld);
    }
    const target = rope?.anchor ?? beam.anchor;
    if (target) this.anchor.set(target.x, target.y, target.z);
    beam.update(rope, this.hand.distanceTo(this.anchor), dt);
    this.object.visible = beam.anchor !== null;
    if (!beam.anchor) return;

    uniforms.start.value.lerpVectors(this.hand, this.anchor, beam.tail);
    uniforms.end.value.lerpVectors(this.hand, this.anchor, beam.head);
    uniforms.strength.value = Math.max(0, beam.strength);
    uniforms.flash.value = beam.flash;
    uniforms.size.value = config.laser.flareSize * (1 + beam.flash * 2.5);
    uniforms.time.value = (uniforms.time.value + dt) % 1000;
    this.flare.visible = beam.head === 1;
  }
}

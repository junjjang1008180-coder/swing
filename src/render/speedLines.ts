import * as THREE from 'three';
import { config } from '../config';
import { length, type Vec3 } from '../physics/vec3';
import { feltSpeed } from './speedFeel';

/** 속도선의 진하기(0~1). 옆이나 뒤를 보고 있으면 선의 방향이 맞지 않으므로 옅어진다. */
export function lineStrength(velocity: Vec3, yaw: number, pitch: number): number {
  const { fromSpeed, fullSpeed } = config.speedLines;
  const felt = feltSpeed(velocity);
  if (felt <= fromSpeed) return 0;
  const ahead =
    (-Math.sin(yaw) * Math.cos(pitch) * velocity.x +
      Math.sin(pitch) * velocity.y -
      Math.cos(yaw) * Math.cos(pitch) * velocity.z) /
    length(velocity);
  const facing = Math.min(1, Math.max(0, (ahead - 0.5) / 0.4));
  return Math.min(1, (felt - fromSpeed) / (fullSpeed - fromSpeed)) * facing;
}

const vertexShader = /* glsl */ `
varying vec2 vPlace;
void main() {
  vPlace = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform float aspect;
uniform float strength;
uniform float reach;
uniform float travel;
varying vec2 vPlace;

float random(float n) {
  return fract(sin(n * 78.233) * 43758.5453);
}

void main() {
  vec2 place = vPlace * vec2(aspect, 1.0);
  // 화면 모서리가 1이 되게 한다.
  float radius = length(place) / length(vec2(aspect, 1.0));
  float sector = (atan(place.y, place.x) / 6.2831853 + 0.5) * 140.0;
  float id = floor(sector);
  float across = abs(fract(sector) - 0.5) * 2.0;
  float thin = smoothstep(0.35 + 0.4 * random(id + 7.0), 0.0, across);
  // 부채꼴마다 다른 때에 한 줄이 가운데에서 바깥으로 지나간다.
  float along = fract(radius * 0.9 - travel * (0.7 + 0.6 * random(id + 3.0)) + random(id));
  float streak = smoothstep(0.0, 0.12, along) * smoothstep(0.45, 0.12, along);
  float edge = smoothstep(reach, 1.0, radius);
  float shown = step(0.45, random(id + 11.0));
  gl_FragColor = vec4(vec3(1.0), thin * streak * edge * shown * strength);
}`;

/** 화면 가장자리를 스치는 속도선. 빠를수록 진해지고 안쪽까지 들어온다. 화면 전체를 덮는 삼각형 하나로 그린다. */
export class SpeedLines {
  readonly object: THREE.Mesh;
  private readonly material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { aspect: { value: 1 }, strength: { value: 0 }, reach: { value: 1 }, travel: { value: 0 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  private strength = 0;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    const corners = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
    geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    this.object = new THREE.Mesh(geometry, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 1000;
    this.object.visible = false;
  }

  update(target: number, aspect: number, frameTime: number): void {
    // 방향을 홱 돌려도 깜빡이지 않게 천천히 바꾼다.
    this.strength += (target - this.strength) * (1 - Math.exp(-6 * frameTime));
    this.object.visible = this.strength > 0.02;
    const { uniforms } = this.material;
    const { opacity, slowReach, fastReach, rush } = config.speedLines;
    uniforms.aspect!.value = aspect;
    uniforms.strength!.value = this.strength * opacity;
    uniforms.reach!.value = slowReach + (fastReach - slowReach) * this.strength;
    uniforms.travel!.value = (uniforms.travel!.value as number) + frameTime * (1 + rush * this.strength);
  }
}

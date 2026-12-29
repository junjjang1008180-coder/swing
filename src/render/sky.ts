import * as THREE from 'three';
import { config } from '../config';
import type { Vec3 } from '../physics/vec3';

const radians = (deg: number) => (deg * Math.PI) / 180;
const elevation = radians(config.sky.sunElevationDeg);
const azimuth = radians(config.sky.sunAzimuthDeg);
/** 해가 있는 쪽. 방위각은 북쪽(-Z)에서 시계 방향으로 잰다. */
export const SUN = new THREE.Vector3(
  Math.sin(azimuth) * Math.cos(elevation),
  Math.sin(elevation),
  -Math.cos(azimuth) * Math.cos(elevation),
);

const number = (value: number) => value.toFixed(5);
const color = (hex: number) =>
  `vec3(${[16, 8, 0].map((shift) => number(((hex >> shift) & 255) / 255)).join()})`;

/** 보는 방향의 하늘색. 화면에 그대로 쓰는 색(sRGB)이다. */
const duskSky = /* glsl */ `
const vec3 SUN_DIRECTION = vec3(${SUN.toArray().map(number).join()});
vec3 duskSky(vec3 direction) {
  float height = clamp(direction.y, 0.0, 1.0);
  vec2 flatDirection = direction.xz / max(length(direction.xz), 1e-4);
  float west = dot(flatDirection, normalize(SUN_DIRECTION.xz)) * 0.5 + 0.5;
  vec3 horizon = mix(${color(config.sky.horizon)}, ${color(config.sky.sunHorizon)}, west * west);
  vec3 sky = mix(horizon, ${color(config.sky.top)}, pow(smoothstep(0.0, 0.8, height), 0.6));
  float glow = max(dot(direction, SUN_DIRECTION), 0.0);
  return sky + ${color(config.sky.glow)} * (pow(glow, 10.0) * 0.18 + pow(glow, 80.0) * 0.2);
}`;

/** 안개의 끝 색을 그 방향의 하늘색으로 바꾼다. 그래야 먼 건물이 하늘에 녹아들고, 사라질 때 튀지 않는다. */
export function useSkyFog(): void {
  const chunk = THREE.ShaderChunk;
  if (chunk.fog_pars_fragment.includes('duskSky')) return;
  chunk.fog_pars_fragment = chunk.fog_pars_fragment.replace('#ifdef USE_FOG', `#ifdef USE_FOG\n${duskSky}`);
  chunk.fog_fragment = chunk.fog_fragment.replace(
    'gl_FragColor.rgb, fogColor, fogFactor',
    'gl_FragColor.rgb, duskSky(normalize(vFogPosition * mat3(viewMatrix))), fogFactor',
  );
}

/** 카메라를 따라다니는 하늘 */
export function createSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        // 늘 가장 멀리 있게 한다.
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDirection;
      ${duskSky}
      void main() {
        vec3 direction = normalize(vDirection);
        vec3 sky = duskSky(direction);
        // 구멍이 밝은 바닥처럼 보이지 않게, 아래를 볼수록 어둡게 한다.
        sky = mix(sky, ${color(config.sky.abyss)}, smoothstep(0.03, 0.4, -direction.y));
        float disc = smoothstep(0.9993, 0.9997, dot(direction, SUN_DIRECTION));
        gl_FragColor = vec4(mix(sky, vec3(1.0, 0.95, 0.82), disc), 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  sky.frustumCulled = false;
  // 불투명한 건물을 먼저 그려, 가려지는 하늘은 계산하지 않는다.
  sky.renderOrder = 1;
  return sky;
}

/** 낮은 주황색 햇빛과 그림자. 건물은 움직이지 않으므로 그림자는 많이 이동했을 때만 다시 그린다. */
export class Sunlight {
  readonly object = new THREE.Group();
  private readonly light = new THREE.DirectionalLight(config.sky.sunColor, config.sky.sunIntensity);
  private readonly center = new THREE.Vector3(Infinity, 0, 0);

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const { range, depth } = config.shadow;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const { shadow } = this.light;
    Object.assign(shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: depth });
    shadow.camera.updateProjectionMatrix();
    shadow.normalBias = 0.25;
    shadow.bias = -0.0005;
    const ambient = new THREE.HemisphereLight(config.sky.ambientSky, config.sky.ambientGround, config.sky.ambientIntensity);
    this.object.add(this.light, this.light.target, ambient);
  }

  /** 그림자 그림의 크기를 바꾼다. 0이면 그림자를 끈다. */
  resizeShadow(size: number): void {
    const { shadow } = this.light;
    this.light.castShadow = size > 0;
    shadow.map?.dispose();
    shadow.map = null;
    if (size > 0) shadow.mapSize.set(size, size);
    this.refresh();
  }

  /** 건물의 모양이 바뀌었을 때 부른다. */
  refresh(): void {
    this.renderer.shadowMap.needsUpdate = true;
  }

  update({ x, z }: Vec3): void {
    const { step, depth } = config.shadow;
    if (Math.hypot(x - this.center.x, z - this.center.z) < step) return;
    this.center.set(x, 0, z);
    this.light.target.position.copy(this.center);
    this.light.position.copy(this.center).addScaledVector(SUN, depth / 2);
    this.object.updateMatrixWorld(true);
    this.refresh();
  }
}

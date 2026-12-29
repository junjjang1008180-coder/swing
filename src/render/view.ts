import * as THREE from 'three';
import { config } from '../config';
import type { Hand } from '../physics/hookAim';
import type { Rope } from '../physics/rope';
import type { Vec3 } from '../physics/vec3';
import { isRamp, rampFaces, type RampKind, type RampShape, type Scene } from '../world/shapes';
import { RopeView } from './ropeView';

/** 경사로는 배경보다 눈에 띄게 한다. 파란 계열은 걸을 수 있고, 붉은 계열은 미끄러진다. */
const RAMP_COLORS: Record<RampKind, number> = {
  gentle: 0x4f9fb0,
  launch: 0x3f7fd0,
  surf: 0xe08a3c,
  wall: 0xd0605a,
};

/** Three.js 장면, 카메라, 렌더러를 관리한다. */
export class View {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(
    config.view.fovDeg,
    1,
    config.view.near,
    config.view.far,
  );

  private readonly ropes = {
    left: new RopeView(-1, 0xffd23c),
    right: new RopeView(1, 0x39d4ff),
  };

  constructor(canvas: HTMLCanvasElement, { shapes, floor }: Scene) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.scene.background = new THREE.Color(0xb8c4d0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667077, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(30, 60, 20);
    this.scene.add(sun);

    const material = new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.9 });
    for (const shape of shapes) {
      if (isRamp(shape)) continue;
      const { base, size } = shape;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
      mesh.position.set(base.x, base.y + size.y / 2, base.z);
      this.scene.add(mesh);
    }
    for (const kind of Object.keys(RAMP_COLORS) as RampKind[]) {
      const ramps = shapes.filter(isRamp).filter((shape) => shape.ramp === kind);
      if (ramps.length > 0) this.scene.add(rampMesh(ramps, RAMP_COLORS[kind]));
    }
    this.scene.add(
      floorLines(floor.width, floor.length, 2, 0x7a7a7a, 0.005),
      floorLines(floor.width, floor.length, 10, 0xf0a040, 0.01),
    );

    this.scene.add(this.ropes.left.object, this.ropes.right.object);
    this.camera.rotation.order = 'YXZ';
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  render(feet: Vec3, yaw: number, pitch: number, ropes: Record<Hand, Rope | null>): void {
    this.camera.position.set(feet.x, feet.y + config.player.eyeHeight, feet.z);
    this.camera.rotation.set(pitch, yaw, 0);
    this.ropes.left.update(this.camera, ropes.left);
    this.ropes.right.update(this.camera, ropes.right);
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, config.view.maxPixelRatio));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}

/** 속도와 거리를 가늠할 바닥 눈금 */
function floorLines(
  width: number,
  length: number,
  spacing: number,
  color: number,
  y: number,
): THREE.LineSegments {
  const points: number[] = [];
  for (let z = -length / 2; z <= length / 2; z += spacing) {
    points.push(-width / 2, y, z, width / 2, y, z);
  }
  for (let x = -width / 2; x <= width / 2; x += spacing) {
    points.push(x, y, -length / 2, x, y, length / 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color }));
}

/** 같은 종류의 경사로를 한 번에 그린다. 조각 경계의 선은 속도를 가늠하는 눈금이 된다. */
function rampMesh(ramps: readonly RampShape[], color: number): THREE.Object3D {
  const positions: number[] = [];
  const normals: number[] = [];
  for (const { points, normal } of ramps.flatMap(rampFaces)) {
    for (let i = 1; i < points.length - 1; i++) {
      for (const p of [points[0]!, points[i]!, points[i + 1]!]) {
        positions.push(p.x, p.y, p.z);
        normals.push(normal.x, normal.y, normal.z);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const lines = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 1),
    new THREE.LineBasicMaterial({ color: 0x2b2b2b }),
  );
  return new THREE.Group().add(new THREE.Mesh(geometry, material), lines);
}

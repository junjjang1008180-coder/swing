import * as THREE from 'three';
import { config } from '../config';
import type { Hand } from '../physics/hookAim';
import type { Rope } from '../physics/rope';
import { addScaled, length, vec3, type Vec3 } from '../physics/vec3';
import {
  isRamp,
  rampFaces,
  type Arrow,
  type BoxShape,
  type RampKind,
  type RampShape,
  type Scene,
  type Zone,
} from '../world/shapes';
import { Character } from './character';
import { RopeView } from './ropeView';

/** 경사로는 배경보다 눈에 띄게 한다. 파란 계열은 걸을 수 있고, 붉은 계열은 미끄러진다. */
const RAMP_COLORS: Record<RampKind, number> = {
  gentle: 0x4f9fb0,
  launch: 0x3f7fd0,
  surf: 0xe08a3c,
  wall: 0xd0605a,
};

/** 한 화면을 그리는 데 필요한 상태 */
export interface ViewFrame {
  camera: Vec3;
  yaw: number;
  pitch: number;
  thirdPerson: boolean;
  feet: Vec3;
  velocity: Vec3;
  grounded: boolean;
  wallNormal: Vec3 | null;
  ropes: Record<Hand, Rope | null>;
}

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

  private roll = 0;
  private readonly character = new Character();
  private readonly hand = new THREE.Vector3();
  private readonly ropes = {
    left: new RopeView(-1, 0xffd23c),
    right: new RopeView(1, 0x39d4ff),
  };

  constructor(canvas: HTMLCanvasElement, scene: Scene) {
    const { shapes, floor, course, arrows = [] } = scene;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.scene.background = new THREE.Color(0xb8c4d0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667077, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(30, 60, 20);
    this.scene.add(sun);

    const material = new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.9 });
    const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 1 });
    const boxes = shapes.filter((shape): shape is BoxShape => !isRamp(shape));
    for (const shape of boxes) {
      const { base, size } = shape;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), shape.road ? roadMaterial : material);
      mesh.position.set(base.x, base.y + size.y / 2, base.z);
      this.scene.add(mesh);
    }
    this.scene.add(boxEdges(boxes));
    if (course) {
      // 시작 구역은 안에 서서 보게 되므로 바닥에만 표시한다.
      const { min, max } = course.start;
      const pad = { min: { ...min, y: scene.spawn.y - 0.04 }, max: { ...max, y: scene.spawn.y } };
      this.scene.add(zoneMesh(pad, 0x55e07a), zoneMesh(course.finish, 0xffc93c));
    }
    for (const arrow of arrows) this.scene.add(arrowMesh(arrow));
    for (const kind of Object.keys(RAMP_COLORS) as RampKind[]) {
      const ramps = shapes.filter(isRamp).filter((shape) => shape.ramp === kind);
      if (ramps.length > 0) this.scene.add(rampMesh(ramps, RAMP_COLORS[kind]));
    }
    this.scene.add(
      floorLines(floor.width, floor.length, 2, 0x7a7a7a, 0.005),
      floorLines(floor.width, floor.length, 10, 0xf0a040, 0.01),
    );

    this.scene.add(this.character.object, this.ropes.left.object, this.ropes.right.object);
    this.camera.rotation.order = 'YXZ';
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  render(frame: ViewFrame, frameTime: number): void {
    const { camera, yaw, pitch, thirdPerson, feet, velocity, ropes, wallNormal, grounded } = frame;
    this.updateLens(yaw, { speed: length(velocity), wallNormal }, frameTime);
    this.camera.position.set(camera.x, camera.y, camera.z);
    this.camera.rotation.set(pitch, yaw, this.roll);

    this.character.update(
      { feet, yaw, roll: this.roll, velocity, running: grounded || wallNormal !== null, ropes },
      frameTime,
    );
    const eye = addScaled(feet, vec3(0, 1, 0), config.player.eyeHeight);
    const cameraDistance = length(addScaled(camera, eye, -1));
    this.character.object.visible =
      thirdPerson && cameraDistance > config.thirdPerson.hideDistance;
    for (const hand of ['left', 'right'] as const) {
      const from = thirdPerson ? this.character.handPosition(hand, this.hand) : null;
      this.ropes[hand].update(this.camera, ropes[hand], from);
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** 빨라질수록 시야각을 넓히고, 벽을 달릴 때 벽 반대쪽으로 기울인다. */
  private updateLens(
    yaw: number,
    { speed, wallNormal }: { speed: number; wallNormal: Vec3 | null },
    frameTime: number,
  ): void {
    const { fovDeg, fastFovDeg, fastFovSpeed, wallTiltDeg, smoothing } = config.view;
    const blend = 1 - Math.exp(-smoothing * frameTime);

    const { runSpeed } = config.player;
    const fast = Math.min(1, Math.max(0, (speed - runSpeed) / (fastFovSpeed - runSpeed)));
    const fov = fovDeg + (fastFovDeg - fovDeg) * fast;
    this.camera.fov += (fov - this.camera.fov) * blend;
    this.camera.updateProjectionMatrix();

    // 벽이 오른쪽에 있으면 법선은 왼쪽을 향한다(-1).
    const side = wallNormal ? wallNormal.x * Math.cos(yaw) - wallNormal.z * Math.sin(yaw) : 0;
    const roll = -side * THREE.MathUtils.degToRad(wallTiltDeg);
    this.roll += (roll - this.roll) * blend;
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

/** 층과 창 간격의 눈금. 벽을 스쳐 지날 때 속도가 느껴지게 한다. */
function addFacadeLines(points: number[], { base, size }: BoxShape): void {
  const spacing = 4;
  const lift = 0.02;
  const x0 = base.x - size.x / 2 - lift;
  const x1 = base.x + size.x / 2 + lift;
  const z0 = base.z - size.z / 2 - lift;
  const z1 = base.z + size.z / 2 + lift;
  const top = base.y + size.y;
  const roof = top + lift;
  for (let y = top - spacing; y > base.y; y -= spacing) {
    points.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1);
    points.push(x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
  }
  for (let x = x0 + spacing; x < x1; x += spacing) {
    points.push(x, base.y, z0, x, roof, z0, x, roof, z0, x, roof, z1, x, roof, z1, x, base.y, z1);
  }
  for (let z = z0 + spacing; z < z1; z += spacing) {
    points.push(x0, base.y, z, x0, roof, z, x0, roof, z, x1, roof, z, x1, roof, z, x1, base.y, z);
  }
}

/** 회색 상자의 모서리 선. 거리와 가장자리를 알아보기 쉽게 한다. */
function boxEdges(boxes: readonly BoxShape[]): THREE.LineSegments {
  const points: number[] = [];
  for (const box of boxes) {
    const { base, size } = box;
    if (!box.road) addFacadeLines(points, box);
    const corner = (i: number) => [
      base.x + (i & 1 ? 0.5 : -0.5) * size.x,
      base.y + (i & 2 ? size.y : 0),
      base.z + (i & 4 ? 0.5 : -0.5) * size.z,
    ];
    for (let i = 0; i < 8; i++) {
      for (const axis of [1, 2, 4]) if (!(i & axis)) points.push(...corner(i), ...corner(i | axis));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x3a3a3a }));
}

/** 시작점과 도착점을 알리는 반투명 상자 */
function zoneMesh({ min, max }: Zone, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  mesh.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  return mesh;
}

/** 길 안내 화살표. 초록은 안전한 길, 빨강은 빠른 길이다. */
function arrowMesh({ at, yaw, route }: Arrow): THREE.Mesh {
  const shape = new THREE.Shape(
    [
      [-0.6, -3],
      [0.6, -3],
      [0.6, 0.5],
      [1.8, 0.5],
      [0, 3],
      [-1.8, 0.5],
      [-0.6, 0.5],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const geometry = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const color = route === 'safe' ? 0x55e07a : 0xff5a4a;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(at.x, at.y + 0.03, at.z);
  mesh.rotation.y = yaw;
  return mesh;
}

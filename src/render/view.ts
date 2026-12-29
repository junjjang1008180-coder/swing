import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { config, type Quality } from '../config';
import type { ChallengeRun } from '../game/challengeRun';
import type { Collection } from '../game/collection';
import type { GhostSample } from '../game/ghost';
import type { Hand } from '../physics/hookAim';
import type { Rope } from '../physics/rope';
import { addScaled, length, vec3, type Vec3 } from '../physics/vec3';
import { kindsIn } from '../world/buildingKinds';
import type { Chunk } from '../world/chunks';
import type { Arrow, Scene, Zone } from '../world/shapes';
import { gridFade, useRadialFog } from './boxMaterial';
import { loadModels } from './modelLibrary';
import { createSky, Sunlight, useSkyFog } from './sky';
import { ChallengeView } from './challengeView';
import { Character } from './character';
import { ChunkView } from './chunkView';
import { CollectibleView } from './collectibleView';
import { RopeView } from './ropeView';
import { ScreenShake } from './screenShake';
import { lineStrength, SpeedLines } from './speedLines';

/** 고스트가 이보다 가까우면 시야를 가리므로 숨긴다(m). */
const GHOST_HIDE_DISTANCE = 1.5;
const NO_ROPES = { left: null, right: null };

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
  /** 최고 기록의 고스트 */
  ghost?: (GhostSample & { velocity: Vec3 }) | null;
}

/** Three.js 장면, 카메라, 렌더러를 관리한다. */
export class View {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(
    config.options.fov,
    1,
    config.view.near,
    config.view.far,
  );

  private readonly chunks: readonly ChunkView[];
  private readonly sunlight: Sunlight;
  private readonly collectibles?: CollectibleView;
  private readonly challenges?: ChallengeView;
  private readonly ghost?: Character;
  private readonly lines = new SpeedLines();
  private readonly shake = new ScreenShake();
  private baseFov = config.options.fov;
  private roll = 0;
  private quality: Quality = config.options.quality;
  private readonly character = new Character();
  private readonly hand = new THREE.Vector3();
  private readonly ropes = {
    left: new RopeView(-1, config.laser.colors.left),
    right: new RopeView(1, config.laser.colors.right),
  };

  constructor(
    canvas: HTMLCanvasElement,
    private readonly place: Scene,
    chunks: readonly Chunk[],
    collection?: Collection,
    run?: ChallengeRun,
  ) {
    const { floor, course, arrows = [] } = place;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    useRadialFog();
    useSkyFog();
    this.scene.fog = new THREE.Fog(config.sky.horizon, config.view.fogNear, config.view.fogFar);
    this.sunlight = new Sunlight(this.renderer);
    this.scene.add(createSky(), this.sunlight.object);

    this.chunks = chunks.map((chunk) => new ChunkView(chunk));
    this.scene.add(...this.chunks.map(({ object }) => object));
    if (course) {
      // 시작 구역은 안에 서서 보게 되므로 바닥에만 표시한다.
      const { min, max } = course.start;
      const pad = { min: { ...min, y: place.spawn.y - 0.04 }, max: { ...max, y: place.spawn.y } };
      this.scene.add(zoneMesh(pad, 0x55e07a), zoneMesh(course.finish, 0xffc93c));
    }
    for (const route of ['safe', 'fast'] as const) {
      const own = arrows.filter((arrow) => arrow.route === route);
      if (own.length > 0) this.scene.add(arrowMeshes(own, route));
    }
    if (collection) {
      this.collectibles = new CollectibleView(collection);
      this.scene.add(this.collectibles.object);
    }
    if (run && place.challenges) {
      this.challenges = new ChallengeView(place.challenges, run);
      this.ghost = new Character(true);
      this.scene.add(this.challenges.object, this.ghost.object);
    }
    if (floor) {
      this.scene.add(
        floorLines(floor.width, floor.length, 2, 0x7a7a7a, 0.005),
        floorLines(floor.width, floor.length, 10, 0xf0a040, 0.01),
      );
    }

    this.scene.add(this.lines.object, this.character.object, this.ropes.left.object, this.ropes.right.object);
    this.camera.rotation.order = 'YXZ';
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
  }

  /** 이 장면에 나오는 건물의 GLB를 불러와 회색 도형을 바꾸고, 시작하기 전에 GPU에 모두 올려 둔다. */
  async loadModels(onProgress?: (done: number, total: number) => void): Promise<void> {
    const kinds = kindsIn(this.place.shapes);
    if (kinds.length > 0) {
      const textures = new KTX2Loader().detectSupport(this.renderer);
      const models = await loadModels({ kinds, textures, onProgress });
      textures.dispose();
      for (const chunk of this.chunks) chunk.useModels(models);
      this.sunlight.refresh();
    }
    this.warmUp();
  }

  /**
   * 숨은 것까지 모두 한 번 그린다. 그림과 도형을 올리고 셰이더를 만드는 일이
   * 플레이 중 처음 보이는 순간에 몰려 화면이 멈추는 것을 막는다.
   */
  private warmUp(): void {
    const hidden: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((object) => {
      if (!object.visible) hidden.push(object);
      if (object.frustumCulled) culled.push(object);
    });
    for (const object of hidden) object.visible = true;
    for (const object of culled) object.frustumCulled = false;
    this.sunlight.refresh();
    this.renderer.render(this.scene, this.camera);
    for (const object of hidden) object.visible = false;
    for (const object of culled) object.frustumCulled = true;
    // 숨은 것까지 담긴 그림자를 다음 장면에서 다시 그린다.
    this.sunlight.refresh();
  }

  private applyQuality(): void {
    this.quality = config.options.quality;
    const { nearDistance, shadowMapSize } = config.quality[this.quality];
    gridFade.value = nearDistance;
    this.sunlight.resizeShadow(shadowMapSize);
    this.resize();
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  /** 바닥에 부딪힌 세기에 맞춰 화면을 흔든다. */
  land(impact: number): void {
    if (config.options.shake) this.shake.hit(impact);
  }

  render(frame: ViewFrame, frameTime: number): void {
    const { camera, yaw, pitch, thirdPerson, feet, velocity, ropes, wallNormal, grounded } = frame;
    if (config.options.quality !== this.quality) {
      this.applyQuality();
      this.warmUp();
    }
    this.updateLens(yaw, { speed: length(velocity), wallNormal }, frameTime);
    this.camera.position.set(camera.x, camera.y, camera.z);
    this.shake.update(frameTime);
    this.camera.rotation.set(pitch + this.shake.pitch, yaw, this.roll + this.shake.roll);
    const strength = config.options.speedLines ? lineStrength(velocity, yaw, pitch) : 0;
    this.lines.update(strength, this.camera.aspect, frameTime);
    for (const chunk of this.chunks) chunk.update(camera);
    this.sunlight.update(feet);
    this.collectibles?.update(camera, frameTime);
    this.challenges?.update();
    this.updateGhost(frame, frameTime);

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
      this.ropes[hand].update(this.camera, ropes[hand], from, frameTime);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private updateGhost({ ghost, feet, camera }: ViewFrame, frameTime: number): void {
    if (!this.ghost) return;
    this.ghost.object.visible = false;
    if (!ghost) return;
    const { position, yaw, velocity, running } = ghost;
    const middle = addScaled(position, vec3(0, 1, 0), 1);
    const near = Math.min(
      length(addScaled(position, feet, -1)),
      length(addScaled(middle, camera, -1)),
    );
    this.ghost.object.visible = near > GHOST_HIDE_DISTANCE;
    this.ghost.update({ feet: position, yaw, roll: 0, velocity, running, ropes: NO_ROPES }, frameTime);
  }

  /** 빨라질수록 시야각을 넓히고, 벽을 달릴 때 벽 반대쪽으로 기울인다. */
  private updateLens(
    yaw: number,
    { speed, wallNormal }: { speed: number; wallNormal: Vec3 | null },
    frameTime: number,
  ): void {
    const { fastFovExtraDeg, fastFovSpeed, wallTiltDeg, smoothing } = config.view;
    const blend = 1 - Math.exp(-smoothing * frameTime);

    const { runSpeed } = config.player;
    const fast = Math.min(1, Math.max(0, (speed - runSpeed) / (fastFovSpeed - runSpeed)));
    // 설정에서 바꾼 시야각은 멈춰 있는 동안에도 바로 보여준다.
    this.camera.fov += config.options.fov - this.baseFov;
    this.baseFov = config.options.fov;
    const fov = config.options.fov + fastFovExtraDeg * fast;
    this.camera.fov += (fov - this.camera.fov) * blend;
    this.camera.updateProjectionMatrix();

    // 벽이 오른쪽에 있으면 법선은 왼쪽을 향한다(-1).
    const side = wallNormal ? wallNormal.x * Math.cos(yaw) - wallNormal.z * Math.sin(yaw) : 0;
    const roll = -side * THREE.MathUtils.degToRad(wallTiltDeg);
    this.roll += (roll - this.roll) * blend;
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    const { maxPixelRatio } = config.quality[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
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
function arrowMeshes(arrows: readonly Arrow[], route: Arrow['route']): THREE.InstancedMesh {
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
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshBasicMaterial({ color }),
    arrows.length,
  );
  const matrix = new THREE.Matrix4();
  arrows.forEach(({ at, yaw }, i) => {
    matrix.makeRotationY(yaw).setPosition(at.x, at.y + 0.03, at.z);
    mesh.setMatrixAt(i, matrix);
  });
  mesh.computeBoundingSphere();
  return mesh;
}

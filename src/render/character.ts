import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from '../config';
import type { Hand } from '../physics/hookAim';
import type { Rope } from '../physics/rope';
import { horizontalSpeed, type Vec3 } from '../physics/vec3';
import { LightRibbon } from './lightRibbon';

export interface CharacterPose {
  feet: Vec3;
  yaw: number;
  roll: number;
  velocity: Vec3;
  /** 땅이나 벽을 딛고 있는지 */
  running: boolean;
  ropes: Record<Hand, Rope | null>;
}

const HANDS: readonly Hand[] = ['left', 'right'];
const DOWN = new THREE.Vector3(0, -1, 0);
const HIP = 0.92;
const THIGH = 0.42;
const SHIN = 0.47;
const UPPER_ARM = 0.29;
const FOREARM = 0.35;
/** 어깨의 자리. 몸통의 시작점(골반) 기준이다. */
const SHOULDER = { x: 0.25, y: 0.45 };
/** 다리를 한 번 앞뒤로 젓는 동안 가는 거리(m)의 역수에 비례한다. */
const STRIDE = 1.35;
/** 자세가 바뀌는 빠르기(1/초) */
const BLEND = 14;

interface Looks {
  shell: THREE.Material;
  frame: THREE.Material;
  glow: THREE.Material;
  emitters: Record<Hand, THREE.Material>;
}

/** 가장자리가 하늘빛을 받아 빛나게 한다. 어두운 외장도 배경에서 또렷이 떨어져 보인다. */
function rimLit(color: number, roughness: number, rim: number, strength: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.1, side: THREE.DoubleSide });
  const { r, g, b } = new THREE.Color(rim).multiplyScalar(strength);
  const light = [r, g, b].map((value) => value.toFixed(4)).join();
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(${light}) * pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);`,
    );
  };
  material.customProgramCacheKey = () => `rim ${light}`;
  return material;
}

function createLooks(ghost: boolean): Looks {
  const { colors } = config.laser;
  if (ghost) {
    const clear = (color: number, opacity: number) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity, depthWrite: false });
    const glow = clear(0xc4f0ff, 0.7);
    return { shell: clear(0xa8e6ff, 0.4), frame: clear(0x6fc8f0, 0.35), glow, emitters: { left: glow, right: glow } };
  }
  const light = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  return {
    shell: rimLit(0xe9ecf3, 0.32, 0xffd9b8, 0.5),
    frame: rimLit(0x12151d, 0.3, 0x9db4ff, 0.55),
    glow: light(0x7fe9ff),
    emitters: { left: light(colors.left), right: light(colors.right) },
  };
}

/** 색이 같은 조각을 하나로 합쳐 그리는 횟수를 줄인다. */
const join = (material: THREE.Material, pieces: THREE.BufferGeometry[]) =>
  new THREE.Mesh(mergeGeometries(pieces.map((piece) => piece.toNonIndexed())), material);

/** (반지름, 높이) 윤곽을 돌린 껍질. 등(+Z)을 0으로 하는 각도 범위만 만들 수 있다. */
function shell(profile: readonly [number, number][], depth: number, from = 0, to = Math.PI * 2, grow = 0) {
  const points = profile.map(([radius, y]) => new THREE.Vector2(radius + grow, y));
  return new THREE.LatheGeometry(points, Math.max(3, Math.ceil((to - from) * 6)), from, to - from).scale(1, 1, depth);
}

/** 위에서 아래로 가며 굵기가 바뀌는 팔다리 마디. 양 끝은 둥글다. */
const limb = (top: number, bottom: number, length: number, depth = 1) =>
  shell(
    [[0, 0.6 * top], [0.7 * top, 0.42 * top], [top, 0], [top * 1.05, -length * 0.25], [bottom, -length], [bottom * 0.7, -length - bottom * 0.42], [0, -length - bottom * 0.6]],
    depth,
  );

const TORSO: readonly [number, number][] = [[0.06, -0.06], [0.1, 0], [0.095, 0.09], [0.13, 0.2], [0.185, 0.34], [0.195, 0.42], [0.15, 0.5], [0.05, 0.54]];
const PLATE = TORSO.slice(2, 7);

function buildBody({ shell: white, frame, glow }: Looks): THREE.Object3D[] {
  const depth = 0.68;
  const ear = (side: number) =>
    new THREE.ConeGeometry(0.022, 0.24, 5).scale(0.6, 1, 1.5).rotateX(1.05).rotateZ(side * -0.12).translate(side * 0.115, 0.75, 0.1);
  const wing = (side: number) =>
    new THREE.ConeGeometry(0.045, 0.34, 4).scale(0.35, 1, 1).rotateX(2.5).rotateZ(side * -0.35).translate(side * 0.1, 0.27, 0.2);
  /** 머리를 감싸는 구의 일부. 가로 각도는 0~π가 뒤통수, π~2π가 얼굴이다. */
  const head = (grow: number, ...range: number[]) =>
    new THREE.SphereGeometry(0.115 + grow, 24, 16, ...range).scale(0.9, 1.08, 1.12).translate(0, 0.7, -0.01);
  return [
    join(frame, [shell(TORSO, depth), new THREE.CylinderGeometry(0.04, 0.05, 0.12, 12).translate(0, 0.57, 0), head(0)]),
    join(white, [
      // 등판 두 장 사이로 빛나는 척추가 보인다.
      shell(PLATE, depth, 0.2, 1.3, 0.012),
      shell(PLATE, depth, -1.3, -0.2, 0.012),
      shell(PLATE, depth, Math.PI - 1.15, Math.PI + 1.15, 0.012),
      // 얼굴 가리개만 남기고 머리를 덮는 투구
      head(0.012, 0, Math.PI * 2, 0, 1.05),
      head(0.012, 0, Math.PI, 1.05, 1.1),
      ear(-1),
      ear(1),
      wing(-1),
      wing(1),
    ]),
    join(glow, [
      shell(TORSO.slice(1, 7), depth, -0.07, 0.07, 0.014),
      // 얼굴을 가로지르는 눈빛과 뒤통수의 선
      head(0.006, Math.PI + 0.25, Math.PI - 0.5, 1.42, 0.16),
      head(0.016, Math.PI * 0.5 - 0.06, 0.12, 0.7, 1.2),
    ]),
  ];
}

function buildLeg({ shell: white, frame, glow }: Looks, side: number) {
  const hip = new THREE.Group();
  const knee = new THREE.Group();
  hip.position.set(side * 0.1, HIP, 0);
  knee.position.y = -THIGH;
  hip.add(
    join(frame, [limb(0.078, 0.042, THIGH)]),
    join(white, [
      // 바깥쪽 허벅지 덮개
      shell([[0.075, 0], [0.088, -0.1], [0.07, -0.26], [0.05, -0.32]], 1, side * (Math.PI / 2) - 1, side * (Math.PI / 2) + 1, 0.008),
    ]),
    knee,
  );
  knee.add(
    join(white, [
      limb(0.047, 0.026, SHIN - 0.1),
      new THREE.SphereGeometry(0.048, 12, 10).translate(0, 0, -0.012),
    ]),
    // 뒤꿈치가 들린 날 모양의 발
    join(frame, [
      new THREE.ConeGeometry(0.045, 0.27, 5).scale(0.75, 1, 0.55).rotateX(-1.42).translate(0, -SHIN, -0.09),
      new THREE.CylinderGeometry(0.026, 0.03, 0.14, 8).translate(0, -SHIN + 0.08, 0.005),
    ]),
    join(glow, [shell([[0.045, -0.06], [0.05, -0.12], [0.04, -0.28]], 1, -0.22, 0.22, 0.006)]),
  );
  return { hip, knee };
}

function buildArm({ shell: white, frame, emitters }: Looks, hand: Hand) {
  const side = hand === 'left' ? -1 : 1;
  const shoulder = new THREE.Group();
  const elbow = new THREE.Group();
  shoulder.position.set(side * SHOULDER.x, SHOULDER.y, 0);
  elbow.position.y = -UPPER_ARM;
  shoulder.add(
    join(frame, [limb(0.045, 0.032, UPPER_ARM)]),
    join(white, [new THREE.SphereGeometry(0.082, 16, 10, 0, Math.PI * 2, 0, 1.75).scale(0.9, 1, 1).rotateZ(side * -0.5).translate(side * 0.012, 0.005, 0)]),
    elbow,
  );
  elbow.add(
    join(white, [limb(0.036, 0.05, FOREARM - 0.13)]),
    join(frame, [new THREE.CylinderGeometry(0.036, 0.022, 0.09, 12).translate(0, -FOREARM + 0.065, 0)]),
    // 레이저가 나가는 고리. 손마다 레이저와 같은 색이다.
    join(emitters[hand], [
      new THREE.TorusGeometry(0.044, 0.01, 8, 20).rotateX(Math.PI / 2).translate(0, -FOREARM + 0.11, 0),
      new THREE.SphereGeometry(0.021, 10, 8).translate(0, -FOREARM + 0.015, 0),
    ]),
  );
  return { shoulder, elbow };
}

type Angles = Record<'lean' | 'hipL' | 'hipR' | 'kneeL' | 'kneeR' | 'armL' | 'armR' | 'elbow' | 'spread', number>;

/** 속도와 상태에 맞는 관절 각도. 다리와 팔은 +가 앞쪽, 무릎은 -가 굽히는 쪽이다. */
function anglesFor(stride: number, speed: number, rise: number, running: boolean, roped: boolean): Angles {
  if (running) {
    const effort = Math.min(1, speed / 9);
    const swing = Math.sin(stride);
    const bend = (phase: number) => -(0.12 + 1.35 * Math.max(0, Math.cos(stride + phase))) * effort;
    return {
      lean: -0.32 * effort, hipL: (swing + 0.2) * 0.85 * effort, hipR: (-swing + 0.2) * 0.85 * effort,
      kneeL: bend(0), kneeR: bend(Math.PI), armL: -swing * 0.9 * effort, armR: swing * 0.9 * effort,
      elbow: 0.15 + 1.25 * effort, spread: 0.14,
    };
  }
  if (roped) return { lean: -0.2, hipL: -0.35, hipR: -0.1, kneeL: -0.75, kneeR: -0.4, armL: -0.7, armR: -0.7, elbow: 0.35, spread: 0.6 };
  // 솟을 때는 한쪽 무릎을 들고, 떨어질 때는 팔다리를 펼친다.
  const up = Math.min(1, Math.max(0, rise / 8 + 0.5));
  const mix = (falling: number, rising: number) => falling + (rising - falling) * up;
  return {
    lean: mix(-0.12, -0.3), hipL: mix(0.55, 1.15), hipR: mix(-0.25, -0.35), kneeL: mix(-0.75, -1.5), kneeR: mix(-0.6, -0.35),
    armL: mix(0.2, -0.7), armR: mix(0.2, -0.7), elbow: 0.4, spread: mix(1.05, 0.45),
  };
}

/** 3인칭에서 보이는 로봇. 충돌에는 영향을 주지 않는다. */
export class Character {
  readonly object = new THREE.Group();
  /** 빛의 띠를 뺀 몸 */
  readonly figure = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly arms: Record<Hand, ReturnType<typeof buildArm>>;
  private readonly legs: Record<Hand, ReturnType<typeof buildLeg>>;
  private readonly ribbons: LightRibbon[];
  private readonly target = new THREE.Vector3();
  private readonly aim = new THREE.Quaternion();
  private readonly right = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private angles: Angles = anglesFor(0, 0, 0, true, false);
  private stride = 0;

  constructor(ghost = false) {
    const looks = createLooks(ghost);
    this.body.position.y = HIP;
    this.body.add(...buildBody(looks));
    this.arms = { left: buildArm(looks, 'left'), right: buildArm(looks, 'right') };
    this.legs = { left: buildLeg(looks, -1), right: buildLeg(looks, 1) };
    this.body.add(this.arms.left.shoulder, this.arms.right.shoulder);
    this.figure.add(this.body, this.legs.left.hip, this.legs.right.hip);
    this.ribbons = ghost ? [] : [new LightRibbon(0x7fe9ff, 0.05, 0), new LightRibbon(0x7fe9ff, 0.05, 2)];
    this.object.add(this.figure, ...this.ribbons.map(({ object }) => object));
  }

  update({ feet, yaw, roll, velocity, running, ropes }: CharacterPose, frameTime: number): void {
    const { figure, body, legs, arms, angles } = this;
    figure.position.set(feet.x, feet.y, feet.z);
    figure.rotation.set(0, yaw, roll, 'YXZ');

    const speed = horizontalSpeed(velocity);
    this.stride += speed * STRIDE * frameTime;
    const roped = ropes.left !== null || ropes.right !== null;
    const goal = anglesFor(this.stride, speed, velocity.y, running, roped && !running);
    const blend = 1 - Math.exp(-(running ? BLEND * 2 : BLEND) * frameTime);
    for (const key of Object.keys(goal) as (keyof Angles)[]) angles[key] += (goal[key] - angles[key]) * blend;

    body.rotation.x = angles.lean;
    legs.left.hip.rotation.set(angles.hipL, 0, -0.03);
    legs.right.hip.rotation.set(angles.hipR, 0, 0.03);
    legs.left.knee.rotation.x = angles.kneeL;
    legs.right.knee.rotation.x = angles.kneeR;
    body.updateWorldMatrix(true, false);

    for (const hand of HANDS) {
      const { shoulder, elbow } = arms[hand];
      const rope = ropes[hand];
      if (rope) {
        // 팔을 꽂힌 자리로 곧게 뻗는다.
        this.target.set(rope.anchor.x, rope.anchor.y, rope.anchor.z);
        body.worldToLocal(this.target).sub(shoulder.position).normalize();
        this.aim.setFromUnitVectors(DOWN, this.target);
        shoulder.quaternion.slerp(this.aim, 1 - Math.exp(-30 * frameTime));
        elbow.rotation.x *= Math.exp(-30 * frameTime);
      } else {
        const side = hand === 'left' ? -1 : 1;
        shoulder.rotation.set(hand === 'left' ? angles.armL : angles.armR, 0, side * angles.spread);
        elbow.rotation.x = angles.elbow;
      }
    }
    this.updateRibbons(frameTime);
  }

  private updateRibbons(frameTime: number): void {
    const { matrixWorld } = this.body;
    this.right.setFromMatrixColumn(matrixWorld, 0);
    this.back.setFromMatrixColumn(matrixWorld, 2);
    this.ribbons.forEach((ribbon, i) => {
      this.target.set(i === 0 ? -0.09 : 0.09, 0.44, 0.15).applyMatrix4(matrixWorld);
      ribbon.update(this.target, this.right, this.back, frameTime);
    });
  }

  /** 레이저가 나가는 손끝 */
  handPosition(hand: Hand, out: THREE.Vector3): THREE.Vector3 {
    return this.arms[hand].elbow.localToWorld(out.set(0, -FOREARM, 0));
  }

  shoulderPosition(hand: Hand, out: THREE.Vector3): THREE.Vector3 {
    return this.arms[hand].shoulder.localToWorld(out.set(0, 0, 0));
  }

  footPosition(side: Hand, out: THREE.Vector3): THREE.Vector3 {
    return this.legs[side].knee.localToWorld(out.set(0, -SHIN, 0));
  }

  ribbonTip(): THREE.Vector3 {
    return this.ribbons[0]!.tip;
  }
}

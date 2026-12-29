import * as THREE from 'three';
import type { Hand } from '../physics/hookAim';
import type { Rope } from '../physics/rope';
import { horizontalSpeed, type Vec3 } from '../physics/vec3';

export interface CharacterPose {
  feet: Vec3;
  yaw: number;
  roll: number;
  velocity: Vec3;
  /** 땅이나 벽을 딛고 있는지 */
  running: boolean;
  ropes: Record<Hand, Rope | null>;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const ARM_LENGTH = 0.62;
/** 다리를 한 번 앞뒤로 젓는 동안 가는 거리(m)의 역수에 비례한다. */
const STRIDE = 1.7;

/** 3인칭에서 보이는 임시 캐릭터. 충돌에는 영향을 주지 않는다. */
export class Character {
  readonly object = new THREE.Group();
  private readonly arms: Record<Hand, THREE.Group>;
  private readonly legs: Record<Hand, THREE.Group>;
  private readonly target = new THREE.Vector3();
  private stride = 0;

  constructor(ghost = false) {
    const look = ghost ? { transparent: true, opacity: 0.4, depthWrite: false } : {};
    const suit = new THREE.MeshStandardMaterial({
      color: ghost ? 0x7fd8ff : 0x2f3b52,
      roughness: 0.7,
      ...look,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: ghost ? 0xc4f0ff : 0xff7a2f,
      roughness: 0.6,
      ...look,
    });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.36, 4, 12), accent);
    torso.position.y = 1.14;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.14), suit);
    pack.position.set(0, 1.2, 0.24);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), suit);
    head.position.y = 1.64;
    this.object.add(torso, pack, head);

    const limb = (x: number, y: number, size: number, radius: number, color: THREE.Material) => {
      const group = new THREE.Group();
      group.position.set(x, y, 0);
      const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(radius, size - radius * 2, 4, 8),
        color,
      );
      mesh.position.y = -size / 2;
      group.add(mesh);
      this.object.add(group);
      return group;
    };
    this.arms = {
      left: limb(-0.28, 1.38, ARM_LENGTH, 0.065, accent),
      right: limb(0.28, 1.38, ARM_LENGTH, 0.065, accent),
    };
    this.legs = {
      left: limb(-0.12, 0.85, 0.85, 0.085, suit),
      right: limb(0.12, 0.85, 0.85, 0.085, suit),
    };
  }

  update({ feet, yaw, roll, velocity, running, ropes }: CharacterPose, frameTime: number): void {
    this.object.position.set(feet.x, feet.y, feet.z);
    this.object.rotation.set(0, yaw, roll, 'YXZ');
    this.object.updateMatrixWorld();

    const speed = horizontalSpeed(velocity);
    this.stride += speed * STRIDE * frameTime;
    const swing = running ? Math.sin(this.stride) * Math.min(1, speed / 8) * 0.9 : 0;
    this.legs.left.rotation.x = running ? swing : 0.5;
    this.legs.right.rotation.x = running ? -swing : -0.35;

    for (const hand of ['left', 'right'] as const) {
      const arm = this.arms[hand];
      const rope = ropes[hand];
      if (rope) {
        // 팔을 걸린 지점으로 뻗는다.
        this.target.set(rope.anchor.x, rope.anchor.y, rope.anchor.z);
        this.object.worldToLocal(this.target).sub(arm.position).normalize();
        arm.quaternion.setFromUnitVectors(DOWN, this.target);
      } else {
        const side = hand === 'left' ? -1 : 1;
        arm.rotation.set(running ? side * swing : -0.4, 0, side * (running ? 0.12 : 0.7));
      }
    }
  }

  handPosition(hand: Hand, out: THREE.Vector3): THREE.Vector3 {
    return this.arms[hand].localToWorld(out.set(0, -ARM_LENGTH, 0));
  }
}

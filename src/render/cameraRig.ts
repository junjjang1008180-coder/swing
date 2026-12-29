import type { config } from '../config';
import type { SurfaceRaycaster } from '../physics/hookAim';
import { addScaled, dot, length, vec3, type Vec3 } from '../physics/vec3';

export interface CameraWorld extends SurfaceRaycaster {
  /** 공을 motion만큼 옮길 때 부딪히기 전까지의 비율(0~1) */
  sweepSphere(from: Vec3, motion: Vec3, radius: number): number;
}

const forwardOf = (yaw: number, pitch: number): Vec3 =>
  vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

/** 카메라 위치와, 화면 중앙이 가리키는 곳을 향한 조준 방향을 계산한다. */
export class CameraRig {
  position: Vec3 = vec3(0, 0, 0);
  /** 3인칭 거리 중 지금 쓰고 있는 비율. 벽에 가까우면 줄어든다. */
  private reach = 1;

  constructor(
    private readonly world: CameraWorld,
    private readonly settings: typeof config.thirdPerson,
  ) {}

  update(eye: Vec3, yaw: number, pitch: number, thirdPerson: boolean, frameTime: number): void {
    if (!thirdPerson) {
      this.position = eye;
      this.reach = 1;
      return;
    }
    const { distance, side, height, radius, returnSpeed } = this.settings;
    let offset = addScaled(vec3(0, height, 0), forwardOf(yaw, pitch), -distance);
    offset = addScaled(offset, vec3(Math.cos(yaw), 0, -Math.sin(yaw)), side);
    // 막히면 바로 당기고, 트이면 천천히 물러난다.
    const free = this.world.sweepSphere(eye, offset, radius);
    this.reach = Math.min(free, this.reach + returnSpeed * frameTime);
    this.position = addScaled(eye, offset, this.reach);
  }

  /** 눈에서 화면 중앙이 가리키는 지점을 보는 각도 */
  aim(eye: Vec3, yaw: number, pitch: number, maxDistance: number): { yaw: number; pitch: number } {
    const forward = forwardOf(yaw, pitch);
    // 카메라와 캐릭터 사이에 있는 물체는 건너뛰도록 눈과 나란한 곳부터 찾는다.
    const skip = Math.max(0, dot(addScaled(eye, this.position, -1), forward));
    const from = addScaled(this.position, forward, skip);
    if (length(addScaled(from, eye, -1)) < 1e-6) return { yaw, pitch };
    const hit = this.world.raycastSurface(from, forward, maxDistance);
    const target = addScaled(from, forward, hit?.distance ?? maxDistance);
    const to = addScaled(target, eye, -1);
    return { yaw: Math.atan2(-to.x, -to.z), pitch: Math.atan2(to.y, Math.hypot(to.x, to.z)) };
  }
}

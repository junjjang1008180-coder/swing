import type { config } from '../config';
import {
  airAccelerate,
  applyFriction,
  groundAccelerate,
  wishDirection,
} from './acceleration';
import type { CapsuleCollider } from './collisionWorld';
import { slideMove } from './slideMove';
import { addScaled, dot, horizontalSpeed, length, lerpVec3, scale, vec3, type Vec3 } from './vec3';

export interface PlayerInput {
  /** 앞 +1, 뒤 -1 */
  forward: number;
  /** 오른쪽 +1, 왼쪽 -1 */
  right: number;
  yaw: number;
  /** 이번 스텝에 점프 키를 새로 눌렀는지 */
  jumpPressed: boolean;
  jumpHeld: boolean;
}

export interface BhopResult {
  /** 몇 번째 성공인지. 새 성공을 구별하는 데 쓴다. */
  count: number;
  /** 지난 점프 때보다 얻은 수평 속도(m/s) */
  gain: number;
}

type PlayerConfig = typeof config.player;

/** 플레이어의 이동 상태. 위치는 발바닥 기준이다. */
export class Player {
  velocity: Vec3 = vec3(0, 0, 0);
  grounded = false;
  lastBhop: BhopResult | null = null;

  private previous: Vec3;
  private current: Vec3;
  private ticksOnGround = Infinity;
  private ticksSinceJumpPress = Infinity;
  private lastJumpSpeed: number | null = null;

  constructor(
    private readonly collider: CapsuleCollider,
    private readonly settings: PlayerConfig,
    private readonly options: { autoJump: boolean },
    spawn: Vec3,
  ) {
    this.previous = { ...spawn };
    this.current = { ...spawn };
  }

  get position(): Vec3 {
    return this.current;
  }

  interpolatedPosition(alpha: number): Vec3 {
    return lerpVec3(this.previous, this.current, alpha);
  }

  step(input: PlayerInput, dt: number): void {
    const s = this.settings;
    const windowTicks = Math.round(s.bhopWindow / dt);
    const wishDir = wishDirection(input.forward, input.right, input.yaw);

    this.previous = this.current;
    this.ticksSinceJumpPress = input.jumpPressed ? 0 : this.ticksSinceJumpPress + 1;

    if (this.grounded) {
      const wantsJump =
        this.ticksSinceJumpPress <= windowTicks || (this.options.autoJump && input.jumpHeld);
      if (wantsJump) {
        this.jump(windowTicks);
      } else {
        if (this.ticksOnGround >= windowTicks) {
          this.velocity = applyFriction(this.velocity, s.friction, s.stopSpeed, dt);
        }
        if (wishDir) {
          this.velocity = groundAccelerate(this.velocity, wishDir, s.runSpeed, s.groundAccel, dt);
        }
        this.ticksOnGround++;
      }
    }

    const airborne = !this.grounded;
    if (airborne) {
      if (wishDir) {
        this.velocity = airAccelerate(
          this.velocity,
          wishDir,
          s.runSpeed,
          s.airSpeedCap,
          s.airAccel,
          dt,
        );
      }
      // 중력을 이동 앞뒤로 반씩 나눠 적용해 점프 높이를 정확하게 한다.
      this.velocity.y -= (s.gravity * dt) / 2;
    }
    this.limitSpeed();

    const halfHeight = s.capsuleHeight / 2;
    const start = addScaled(this.current, vec3(0, halfHeight, 0), 1);
    const moved = slideMove(this.collider, start, this.velocity, dt, s.skin);
    this.velocity = { ...moved.velocity };
    if (airborne) this.velocity.y -= (s.gravity * dt) / 2;

    const center = this.findGround(moved.center);
    this.current = addScaled(center, vec3(0, halfHeight, 0), -1);
    this.limitSpeed();
  }

  private jump(windowTicks: number): void {
    const speed = horizontalSpeed(this.velocity);
    if (this.ticksOnGround <= windowTicks && this.lastJumpSpeed !== null) {
      this.lastBhop = {
        count: (this.lastBhop?.count ?? 0) + 1,
        gain: speed - this.lastJumpSpeed,
      };
    }
    this.lastJumpSpeed = speed;
    this.velocity = vec3(this.velocity.x, this.settings.jumpSpeed, this.velocity.z);
    this.grounded = false;
    this.ticksSinceJumpPress = Infinity;
  }

  /** 발밑의 걸을 수 있는 면을 찾아 착지시키고, 바닥에서 skin만큼 띄운 위치를 돌려준다. */
  private findGround(center: Vec3): Vec3 {
    const { groundProbe, skin, maxWalkableSlopeDeg } = this.settings;
    const wasGrounded = this.grounded;
    this.grounded = false;

    const hit = this.collider.sweep(center, vec3(0, -groundProbe, 0));
    if (!hit) return center;
    const walkable = hit.normal.y >= Math.cos((maxWalkableSlopeDeg * Math.PI) / 180);
    const leaving = dot(this.velocity, hit.normal) > 0.01;
    if (!walkable || leaving) return center;

    this.grounded = true;
    if (!wasGrounded) this.ticksOnGround = 0;
    this.velocity = vec3(this.velocity.x, 0, this.velocity.z);
    const drop = hit.fraction * groundProbe - skin;
    return addScaled(center, vec3(0, -1, 0), Math.max(0, drop));
  }

  private limitSpeed(): void {
    const speed = length(this.velocity);
    if (speed > this.settings.maxSpeed) {
      this.velocity = scale(this.velocity, this.settings.maxSpeed / speed);
    }
  }
}

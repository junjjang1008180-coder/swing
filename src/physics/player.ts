import type { config } from '../config';
import {
  airAccelerate,
  applyFriction,
  groundAccelerate,
  wishDirection,
} from './acceleration';
import type { CapsuleCollider, SweepHit } from './collisionWorld';
import { slideMove } from './slideMove';
import {
  addScaled,
  dot,
  horizontalSpeed,
  length,
  lerpVec3,
  normalize,
  projectOnPlane,
  scale,
  vec3,
  type Vec3,
} from './vec3';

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

const UP = vec3(0, 1, 0);
const cosDeg = (deg: number) => Math.cos((deg * Math.PI) / 180);

/** 플레이어의 이동 상태. 위치는 발바닥 기준이다. */
export class Player {
  velocity: Vec3 = vec3(0, 0, 0);
  grounded = false;
  lastBhop: BhopResult | null = null;

  /** 밟고 있는 면. grounded일 때만 의미가 있다. */
  private groundNormal: Vec3 = UP;
  private onLaunchRamp = false;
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
        this.moveOnGround(wishDir, windowTicks, dt);
        this.ticksOnGround++;
      }
    }

    // 점프한 스텝에는 다시 바닥에 붙이지 않는다.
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
    const start = addScaled(this.current, UP, halfHeight);
    const moved = slideMove(this.collider, start, this.velocity, dt, s.skin);
    this.velocity = { ...moved.velocity };
    if (airborne) this.velocity.y -= (s.gravity * dt) / 2;

    const center = this.findGround(moved.center, moved.contacts);
    this.current = addScaled(center, UP, -halfHeight);
    this.limitSpeed();
  }

  private moveOnGround(wishDir: Vec3 | null, windowTicks: number, dt: number): void {
    const s = this.settings;
    const normal = this.groundNormal;
    const along = wishDir && normalize(projectOnPlane(wishDir, normal));
    // 면의 법선은 수평으로 볼 때 내리막 쪽을 향한다.
    const downhill =
      wishDir !== null &&
      normal.y < cosDeg(s.downhillMinDeg) &&
      dot(wishDir, normalize(vec3(normal.x, 0, normal.z))) > 0.1;
    const slippery = downhill || (this.onLaunchRamp && wishDir !== null);

    if (downhill) {
      const pull = projectOnPlane(vec3(0, -s.gravity, 0), normal);
      this.velocity = addScaled(this.velocity, pull, dt);
    }
    if (!slippery && this.ticksOnGround >= windowTicks) {
      this.velocity = applyFriction(this.velocity, s.friction, s.stopSpeed, dt);
    }
    if (along) {
      this.velocity = groundAccelerate(this.velocity, along, s.runSpeed, s.groundAccel, dt);
    }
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
    // 오르막에서 뛰면 올라가던 속도를 유지한 채 더한다.
    const rise = Math.max(0, this.velocity.y) + this.settings.jumpSpeed;
    this.velocity = vec3(this.velocity.x, rise, this.velocity.z);
    this.grounded = false;
    this.ticksSinceJumpPress = Infinity;
  }

  /** 걸을 수 있는 면을 찾아 착지시키고, 바닥에서 skin만큼 띄운 위치를 돌려준다. */
  private findGround(center: Vec3, contacts: readonly SweepHit[]): Vec3 {
    const s = this.settings;
    const wasGrounded = this.grounded;
    this.grounded = false;

    // 이번 이동에서 부딪혀 올라탄 면이 있으면 그 면이 바닥이다.
    const steppedOn = contacts.findLast(
      (hit) => this.isWalkable(hit) && hit.onFace && Math.abs(dot(this.velocity, hit.normal)) < 0.01,
    );
    if (steppedOn) {
      this.standOn(steppedOn, wasGrounded);
      return center;
    }

    const speed = length(this.velocity);
    const snapping = wasGrounded && speed <= s.groundSnapMaxSpeed;
    const reach = snapping ? s.groundSnap : s.groundProbe;
    const hit = this.collider.sweep(center, vec3(0, -reach, 0));
    if (!hit || !this.isWalkable(hit)) return center;

    const distance = hit.fraction * reach;
    if (snapping) {
      // 옥상 가장자리의 모서리로는 끌어내리지 않는다.
      if (distance > s.groundProbe && !hit.onFace) return center;
    } else if (dot(this.velocity, hit.normal) > 0.01) {
      return center;
    }

    this.standOn(hit, wasGrounded);
    if (snapping) this.velocity = scale(normalize(this.velocity), speed);
    return addScaled(center, UP, -Math.max(0, distance - s.skin / hit.normal.y));
  }

  private isWalkable(hit: SweepHit): boolean {
    return hit.normal.y >= cosDeg(this.settings.maxWalkableSlopeDeg);
  }

  private standOn(hit: SweepHit, wasGrounded: boolean): void {
    this.grounded = true;
    if (!wasGrounded) this.ticksOnGround = 0;
    this.groundNormal = hit.onFace ? hit.normal : UP;
    this.onLaunchRamp = hit.launch;
    this.velocity = projectOnPlane(this.velocity, this.groundNormal);
  }

  private limitSpeed(): void {
    const speed = length(this.velocity);
    if (speed > this.settings.maxSpeed) {
      this.velocity = scale(this.velocity, this.settings.maxSpeed / speed);
    }
  }
}

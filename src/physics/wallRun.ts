import type { config } from '../config';
import type { Shape } from '../world/shapes';
import { groundAccelerate } from './acceleration';
import type { SweepHit } from './collisionWorld';
import { addScaled, dot, horizontalSpeed, normalize, projectOnPlane, vec3, type Vec3 } from './vec3';

/** 벽에서 떨어지지 않도록 벽 쪽으로 누르는 속도 */
const PRESS_SPEED = 1;

interface Wall {
  shape: Shape;
  normal: Vec3;
}

const isSameWall = (a: Wall | null, b: Wall): boolean =>
  a !== null && a.shape === b.shape && dot(a.normal, b.normal) > 0.99;

/**
 * 벽 달리기와 벽 점프.
 * 같은 벽으로는 한 번만 할 수 있다. 땅을 밟거나 로프를 걸거나 다른 벽을 쓰면 다시 할 수 있다.
 */
export class WallRun {
  running: Wall | null = null;
  private touched: Wall | null = null;
  private used: Wall | null = null;
  private ticksSinceTouch = Infinity;
  private runTime = 0;

  constructor(private readonly settings: typeof config.wall) {}

  reset(): void {
    this.running = null;
    this.touched = null;
    this.used = null;
    this.ticksSinceTouch = Infinity;
  }

  /** 마지막으로 닿은 벽의 바깥쪽 법선 */
  get touchedNormal(): Vec3 | null {
    return this.touched?.normal ?? null;
  }

  canJump(dt: number): boolean {
    return this.touched !== null && this.ticksSinceTouch * dt <= this.settings.coyoteTime;
  }

  /** 벽을 차고 뛴다. 벽을 따라가던 속도는 유지한다. */
  jump(velocity: Vec3): Vec3 {
    const { normal } = this.touched!;
    this.used = this.touched;
    this.touched = null;
    this.running = null;
    const along = addScaled(projectOnPlane(velocity, normal), normal, this.settings.jumpOut);
    return vec3(along.x, Math.max(0, velocity.y) + this.settings.jumpUp, along.z);
  }

  /** 달리는 방향으로 달리기 속도까지 가속하고, 벽 쪽으로 살짝 누른다. */
  accelerate(velocity: Vec3, runSpeed: number, accel: number, dt: number): Vec3 {
    const { normal } = this.running!;
    const flat = projectOnPlane(vec3(velocity.x, 0, velocity.z), normal);
    const faster = groundAccelerate(flat, normalize(flat), runSpeed, accel, dt);
    return addScaled(vec3(faster.x, velocity.y, faster.z), normal, -PRESS_SPEED);
  }

  /** 이동한 뒤 닿은 벽을 보고 벽 달리기를 시작, 유지, 종료한다. */
  update(
    velocity: Vec3,
    contacts: readonly SweepHit[],
    state: { wishDir: Vec3 | null; grounded: boolean; roped: boolean },
    dt: number,
  ): Vec3 {
    this.ticksSinceTouch++;
    if (state.grounded || state.roped) {
      this.reset();
      return velocity;
    }

    const hit = contacts.findLast(({ normal, onFace }) => onFace && Math.abs(normal.y) < 0.1);
    if (!hit || isSameWall(this.used, hit)) {
      this.running = null;
      return velocity;
    }
    const wall: Wall = { shape: hit.shape, normal: hit.normal };
    this.touched = wall;
    this.ticksSinceTouch = 0;

    const starting = !isSameWall(this.running, wall);
    this.runTime = starting ? 0 : this.runTime + dt;
    if (!this.wantsToRun(velocity, wall, state.wishDir) || this.runTime > this.settings.maxTime) {
      if (!starting) this.used = wall;
      this.running = null;
      return velocity;
    }
    this.running = wall;
    if (!starting) return velocity;
    // 떨어지던 속도를 버리지 않고 벽을 따라 앞으로 돌린다.
    const along = projectOnPlane(vec3(velocity.x, 0, velocity.z), wall.normal);
    const falling = Math.min(0, velocity.y);
    const gained = (Math.hypot(horizontalSpeed(along), falling) - horizontalSpeed(along)) * this.settings.keep;
    const { x, z } = addScaled(velocity, normalize(along), gained);
    return vec3(x, Math.max(velocity.y, this.settings.entryRise), z);
  }

  private wantsToRun(velocity: Vec3, wall: Wall, wishDir: Vec3 | null): boolean {
    const along = projectOnPlane(vec3(velocity.x, 0, velocity.z), wall.normal);
    if (!wishDir || horizontalSpeed(along) < this.settings.minSpeed) return false;
    // 벽에서 떨어지는 쪽이나 반대 방향을 누르면 벽을 놓는다.
    return dot(wishDir, wall.normal) < 0.5 && dot(wishDir, normalize(along)) > -0.3;
  }
}

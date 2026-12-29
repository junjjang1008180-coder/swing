import type { CapsuleCollider } from './collisionWorld';
import { slideMove } from './slideMove';
import { addScaled, dot, length, normalize, scale, type Vec3 } from './vec3';

const ITERATIONS = 24;
const TAUT_TOLERANCE = 1e-3;
/** 두 로프를 함께 풀 때 한 번에 옮기는 최대 거리 */
const MAX_CORRECTION = 0.5;

export interface RopeSettings {
  minLength: number;
  reelSpeed: number;
  reelAccel: number;
}

/** 팽팽해지는 로프가 풀리며 버티는 힘과 풀리는 한도. brake가 0이면 풀리지 않는다. */
export interface Give {
  brake: number;
  maxStretch: number;
  /** 늘어난 로프가 돌아오는 빠르기(1/초) */
  recoil: number;
}
const NO_GIVE: Give = { brake: 0, maxStretch: 1, recoil: 0 };

/** 이보다 느리게 당겨지면(m/s) 풀리지 않고 바로 버틴다. */
const GENTLE_CATCH = 2;

/** 늘어난 로프가 되돌아오기 시작할 때의 가속(m/s²)과 가장 느린 속도(m/s) */
const RECOIL_ACCEL = 15;
const RECOIL_MIN = 0.3;

/** 걸린 로프 하나. 느슨할 때는 힘이 없고, 팽팽해지는 순간에만 조금 풀리며 버틴다. */
export class Rope {
  length: number;
  taut = false;
  /** 지금 풀려 나가는 속도 */
  slip = 0;
  /** 풀리는 속도를 줄이는 힘 */
  private slipBrake = 0;
  /** 늘어나지 않았을 때의 길이 */
  private rest: number;
  /** 늘어난 로프가 되돌아오는 속도 */
  private recoil = 0;
  private reelRate = 0;
  private lengthBeforeReel: number;

  constructor(
    readonly anchor: Vec3,
    center: Vec3,
    minLength: number,
  ) {
    this.length = Math.max(minLength, this.distanceTo(center));
    this.lengthBeforeReel = this.length;
    this.rest = this.length;
  }

  distanceTo(center: Vec3): number {
    return length(addScaled(center, this.anchor, -1));
  }

  /** 이동하기 전에 이번 스텝의 길이를 정한다. 느슨하면 남는 길이부터 거둬들인다. */
  reel(center: Vec3, reeling: boolean, ratio: number, settings: RopeSettings, dt: number): void {
    this.reelRate = reeling
      ? Math.min(settings.reelSpeed, this.reelRate + settings.reelAccel * dt)
      : 0;
    this.lengthBeforeReel = this.length;
    if (!reeling) return;
    this.lengthBeforeReel = Math.min(this.length, Math.max(settings.minLength, this.distanceTo(center)));
    this.length = Math.min(
      this.lengthBeforeReel,
      Math.max(settings.minLength, this.lengthBeforeReel - this.reelRate * ratio * dt),
    );
    this.rest = Math.min(this.rest, this.length);
  }

  /** 이번 스텝에 감은 것을 취소한다. */
  undoReel(): void {
    this.length = this.lengthBeforeReel;
  }

  /** 건물에 막혀 감지 못한 만큼은 되돌린다. 원래 길이보다 길어지지는 않는다. */
  giveBack(center: Vec3): void {
    this.length = Math.min(this.lengthBeforeReel, Math.max(this.length, this.distanceTo(center)));
  }

  /**
   * 느슨하던 로프가 팽팽해지면 브레이크처럼 일정한 힘으로 버티며 풀린다. 몸이 한순간에 꺾이지 않는다.
   * 다 버틴 뒤에는 천천히 원래 길이로 돌아온다. brake가 0이면 늘어나지도 돌아오지도 않는다.
   */
  payOut(center: Vec3, velocity: Vec3, { brake, maxStretch, recoil }: Give, dt: number): void {
    const distance = this.distanceTo(center);
    if (brake <= 0) this.slip = 0;
    else if (!this.taut && distance > this.length) {
      const pulling = dot(velocity, addScaled(center, this.anchor, -1)) / distance;
      // 아직 늘어나 있으면 남은 만큼만 더 풀린다.
      const room = maxStretch - (this.length - this.rest);
      this.slip = pulling > GENTLE_CATCH && room > 0.01 ? pulling : 0;
      this.slipBrake = Math.max(brake, this.slip ** 2 / (2 * room));
    }
    if (this.slip <= 0) {
      if (brake > 0) this.shrinkBack(recoil, dt);
      return;
    }
    this.recoil = 0;
    this.slip = Math.max(0, this.slip - this.slipBrake * dt);
    this.length += this.slip * dt;
    this.lengthBeforeReel = this.length;
  }

  private shrinkBack(rate: number, dt: number): void {
    const stretched = this.length - this.rest;
    if (stretched <= 0) return;
    this.recoil = Math.min(this.recoil + RECOIL_ACCEL * dt, Math.max(RECOIL_MIN, stretched * rate));
    this.lengthBeforeReel = this.length;
    this.length = Math.max(this.rest, this.length - this.recoil * dt);
  }

  /** 이번 스텝에 실제로 감긴 속도 */
  reeledSpeed(dt: number): number {
    return (this.lengthBeforeReel - this.length) / dt;
  }
}

/**
 * 이동하기 전에 모든 로프를 감는다.
 * 마주 보는 두 로프를 그대로 감으면 일직선에 가까워질수록 몸이 끝없이 빨리 끌려간다.
 * 두 로프의 각도만큼 감는 속도를 줄여, 몸이 끌려가는 속도가 reelSpeed를 넘지 않게 한다.
 */
export function reelRopes(
  ropes: readonly Rope[],
  center: Vec3,
  reeling: boolean,
  settings: RopeSettings,
  dt: number,
): void {
  const [a, b] = ropes;
  let ratio = 1;
  if (a && b) {
    const toA = normalize(addScaled(a.anchor, center, -1));
    const toB = normalize(addScaled(b.anchor, center, -1));
    ratio = Math.sqrt(Math.max(0, (1 + dot(toA, toB)) / 2));
  }
  for (const rope of ropes) rope.reel(center, reeling, ratio, settings, dt);
}

/** 길이를 넘은 로프를 안으로 되돌릴 이동량 */
function correctionsFor(center: Vec3, ropes: readonly Rope[]): Vec3[] {
  const pulls = ropes
    .map((rope) => {
      const distance = rope.distanceTo(center);
      const outward = scale(addScaled(center, rope.anchor, -1), 1 / Math.max(distance, 1e-6));
      return { rope, outward, excess: distance - rope.length };
    })
    .filter(({ excess }) => excess > 1e-6);

  const [a, b] = pulls;
  if (a && b) {
    // 두 로프가 거의 일직선이면 번갈아 당겨서는 잘 맞지 않으므로 한 번에 푼다.
    const c = dot(a.outward, b.outward);
    const det = 1 - c * c;
    if (det > 1e-8) {
      const pullA = (a.excess - c * b.excess) / det;
      const pullB = (b.excess - c * a.excess) / det;
      const correction = addScaled(scale(a.outward, -pullA), b.outward, -pullB);
      const size = length(correction);
      return [scale(correction, Math.min(1, MAX_CORRECTION / size))];
    }
  }
  return pulls.map(({ outward, excess }) => scale(outward, -excess));
}

/** 로프 길이를 넘지 않도록 위치를 되돌리고, 바깥으로 나가는 속도 성분을 제거한다. */
export function solveRopes(
  collider: CapsuleCollider,
  /** 이번 스텝을 시작할 때의 위치 */
  previousCenter: Vec3,
  startCenter: Vec3,
  startVelocity: Vec3,
  ropes: readonly Rope[],
  dt: number,
  skin: number,
  give: Give = NO_GIVE,
): { center: Vec3; velocity: Vec3 } {
  // 양쪽을 끝까지 감으면 두 길이를 모두 만족하는 위치가 없다. 그만큼은 감지 않는다.
  const [a, b] = ropes;
  if (a && b && a.distanceTo(b.anchor) > a.length + b.length) {
    a.undoReel();
    b.undoReel();
  }

  // 두 로프에 묶였을 때는 서로 버텨 주므로 풀리지 않는다.
  for (const rope of ropes) rope.payOut(startCenter, startVelocity, ropes.length === 1 ? give : NO_GIVE, dt);

  let center = startCenter;
  for (let i = 0; i < ITERATIONS; i++) {
    const corrections = correctionsFor(center, ropes);
    if (corrections.length === 0) break;
    for (const correction of corrections) {
      center = slideMove(collider, center, correction, 1, skin).center;
    }
  }

  for (const rope of ropes) {
    rope.giveBack(center);
    rope.taut = rope.distanceTo(center) >= rope.length - TAUT_TOLERANCE;
  }

  let velocity = startVelocity;
  for (let i = 0; i < ITERATIONS; i++) {
    for (const rope of ropes) {
      const distance = rope.distanceTo(center);
      if (!rope.taut || distance < 1e-6) continue;
      const outward = scale(addScaled(center, rope.anchor, -1), 1 / distance);
      const excess = dot(velocity, outward) + rope.reeledSpeed(dt) - rope.slip;
      if (excess > 0) velocity = addScaled(velocity, outward, -excess);
    }
  }

  // 두 로프에 묶이면 위치는 제자리인데 속도만 남을 수 있다. 실제로 움직인 만큼으로 제한한다.
  if (a?.taut && b?.taut) {
    const moved = length(addScaled(center, previousCenter, -1)) / dt;
    const speed = length(velocity);
    if (speed > moved) velocity = scale(velocity, moved / speed);
  }
  return { center, velocity };
}

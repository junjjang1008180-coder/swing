import { addScaled, dot, length, scale, vec3, type Vec3 } from './vec3';

/** 입력과 시선을 수평 방향(길이 1)으로 바꾼다. 입력이 없으면 null. yaw 0은 -Z 방향. */
export function wishDirection(forward: number, right: number, yaw: number): Vec3 | null {
  const size = Math.hypot(forward, right);
  if (size === 0) return null;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return vec3((-sin * forward + cos * right) / size, 0, (-cos * forward - sin * right) / size);
}

/** 지상에서는 속도가 바닥면과 나란하므로 전체 속도에 마찰을 적용한다. */
export function applyFriction(
  velocity: Vec3,
  friction: number,
  stopSpeed: number,
  dt: number,
): Vec3 {
  const speed = length(velocity);
  if (speed === 0) return velocity;
  return scale(velocity, Math.max(0, speed - Math.max(speed, stopSpeed) * friction * dt) / speed);
}

/**
 * 지상 가속. 방향은 바꿀 수 있지만 달리기 속도를 넘어 빨라지지는 않는다.
 * wishDir는 바닥면과 나란해야 한다.
 */
export function groundAccelerate(
  velocity: Vec3,
  wishDir: Vec3,
  wishSpeed: number,
  accel: number,
  dt: number,
): Vec3 {
  const addable = wishSpeed - dot(velocity, wishDir);
  if (addable <= 0) return velocity;
  const result = addScaled(velocity, wishDir, Math.min(accel * wishSpeed * dt, addable));
  const limit = Math.max(length(velocity), wishSpeed);
  return scale(result, Math.min(1, limit / Math.max(length(result), 1e-9)));
}

/** 공중 가속. 증가량에는 상한을 적용하기 전의 wishSpeed를 쓴다. */
export function airAccelerate(
  velocity: Vec3,
  wishDir: Vec3,
  wishSpeed: number,
  speedCap: number,
  accel: number,
  dt: number,
): Vec3 {
  const addable = Math.min(wishSpeed, speedCap) - dot(velocity, wishDir);
  if (addable <= 0) return velocity;
  const amount = Math.min(accel * wishSpeed * dt, addable);
  return vec3(velocity.x + wishDir.x * amount, velocity.y, velocity.z + wishDir.z * amount);
}

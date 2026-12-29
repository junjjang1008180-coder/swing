import { dot, horizontalSpeed, vec3, type Vec3 } from './vec3';

/** 입력과 시선을 수평 방향(길이 1)으로 바꾼다. 입력이 없으면 null. yaw 0은 -Z 방향. */
export function wishDirection(forward: number, right: number, yaw: number): Vec3 | null {
  const size = Math.hypot(forward, right);
  if (size === 0) return null;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return vec3((-sin * forward + cos * right) / size, 0, (-cos * forward - sin * right) / size);
}

export function applyFriction(
  velocity: Vec3,
  friction: number,
  stopSpeed: number,
  dt: number,
): Vec3 {
  const speed = horizontalSpeed(velocity);
  if (speed === 0) return velocity;
  const kept = Math.max(0, speed - Math.max(speed, stopSpeed) * friction * dt) / speed;
  return vec3(velocity.x * kept, velocity.y, velocity.z * kept);
}

/** 지상 가속. 방향은 바꿀 수 있지만 달리기 속도를 넘어 빨라지지는 않는다. */
export function groundAccelerate(
  velocity: Vec3,
  wishDir: Vec3,
  wishSpeed: number,
  accel: number,
  dt: number,
): Vec3 {
  const addable = wishSpeed - dot(velocity, wishDir);
  if (addable <= 0) return velocity;
  const amount = Math.min(accel * wishSpeed * dt, addable);
  const x = velocity.x + wishDir.x * amount;
  const z = velocity.z + wishDir.z * amount;
  const limit = Math.max(horizontalSpeed(velocity), wishSpeed);
  const ratio = Math.min(1, limit / Math.max(Math.hypot(x, z), 1e-9));
  return vec3(x * ratio, velocity.y, z * ratio);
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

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

/**
 * 공중에서 방향을 튼다. 도는 힘(가속도)이 일정해서 빠를수록 크게 돈다.
 * 반대쪽으로 누르면 속도를 줄이고, 느릴 때는 달리기 속도까지 민다. 도는 것만으로는 빨라지지 않는다.
 */
export function airSteer(
  velocity: Vec3,
  wishDir: Vec3,
  { turn, push, pushSpeed }: { turn: number; push: number; pushSpeed: number },
  dt: number,
): Vec3 {
  let { x, z } = velocity;
  const speed = Math.hypot(x, z);
  const along = x * wishDir.x + z * wishDir.z;
  if (along < 0) {
    x += wishDir.x * turn * dt;
    z += wishDir.z * turn * dt;
  } else if (speed > 1e-6) {
    const side = x * wishDir.z - z * wishDir.x;
    const angle = Math.atan2(side, along);
    const step = Math.sign(angle) * Math.min(Math.abs(angle), (turn * dt) / speed);
    const [sin, cos] = [Math.sin(step), Math.cos(step)];
    [x, z] = [x * cos - z * sin, x * sin + z * cos];
  }
  if (along < pushSpeed) {
    const amount = Math.min(push * dt, pushSpeed - along);
    const next = Math.hypot(x + wishDir.x * amount, z + wishDir.z * amount);
    const limit = Math.max(Math.hypot(x, z), pushSpeed);
    const keep = Math.min(1, limit / Math.max(next, 1e-9));
    x = (x + wishDir.x * amount) * keep;
    z = (z + wishDir.z * amount) * keep;
  }
  return vec3(x, velocity.y, z);
}

/** 속도의 제곱에 비례하는 공기 저항. 앞으로는 from을 넘은 속도만, 떨어질 때는 모든 속도가 바람을 받는다. */
export function applyDrag(
  velocity: Vec3,
  { forward, from, fall }: { forward: number; from: number; fall: number },
  dt: number,
): Vec3 {
  const speed = Math.hypot(velocity.x, velocity.z);
  const lost = Math.max(0, forward * (speed ** 2 - from ** 2) * dt);
  const keep = speed > 0 ? 1 - lost / speed : 1;
  const y = velocity.y < 0 ? velocity.y * Math.max(0, 1 + fall * velocity.y * dt) : velocity.y;
  return vec3(velocity.x * keep, y, velocity.z * keep);
}

import type { config } from '../config';
import type { CapsuleCollider, SweepHit } from './collisionWorld';
import { addScaled, cross, dot, horizontalSpeed, length, normalize, projectOnPlane, scale, vec3, type Vec3 } from './vec3';

type ImpactSettings = typeof config.impact;

const flat = ({ x, z }: Vec3): Vec3 => vec3(x, 0, z);

/** 부딪힌 것 가운데 앞을 가로막은 가장 센 벽과, 벽으로 파고들던 속도 */
export function hardestWall(arrival: Vec3, contacts: readonly SweepHit[]): { normal: Vec3; into: number } | null {
  let hardest: { normal: Vec3; into: number } | null = null;
  for (const { normal } of contacts) {
    if (Math.abs(normal.y) > 0.1) continue;
    const into = -dot(arrival, normal);
    if (into > (hardest?.into ?? 0)) hardest = { normal, into };
  }
  return hardest;
}

/**
 * 벽에 부딪혀 잃을 속도를 벽을 따라 돌려준다.
 * 비스듬하면 옆으로 거의 다 이어지고, 정면에 가까울수록 벽을 타고 솟는다. 부딪히기 전보다 빨라지지는 않는다.
 */
export function deflect(
  velocity: Vec3,
  arrival: Vec3,
  wall: { normal: Vec3; into: number },
  { wallMinSpeed, wallKeep, wallRise, maxRise }: ImpactSettings,
): Vec3 {
  if (wall.into < wallMinSpeed) return velocity;
  const along = projectOnPlane(flat(arrival), wall.normal);
  const speed = horizontalSpeed(arrival);
  const left = horizontalSpeed(along);
  // 1이면 벽과 나란하고 0이면 정면이다. 60도보다 비스듬하면 다 이어진다.
  const glancing = left / speed;
  const returned = (speed - left) * wallKeep * Math.min(1, glancing * 2);
  const kept = addScaled(flat(velocity), normalize(along), returned);
  const spare = Math.sqrt(Math.max(0, speed ** 2 - horizontalSpeed(kept) ** 2));
  const rise = Math.min(spare, maxRise, (wall.into - wallMinSpeed) * wallRise * (1 - glancing) ** 2);
  return vec3(kept.x, Math.max(velocity.y, Math.min(rise, velocity.y + rise)), kept.z);
}

/**
 * 상자의 모서리에 걸렸으면, 둥글게 깎인 모서리처럼 비켜 지나갈 위치를 돌려준다.
 * 위쪽 모서리는 topRadius, 옆 모서리는 sideRadius 안에서만 비킨다.
 */
export function roundCorner(
  collider: CapsuleCollider,
  center: Vec3,
  arrival: Vec3,
  contacts: readonly SweepHit[],
  { capsuleRadius, skin }: { capsuleRadius: number; skin: number },
  { topRadius, sideRadius, cornerMinSpeed }: ImpactSettings,
): Vec3 | null {
  const blocking = contacts.find(({ normal, onFace }) => {
    // 비스듬한 면 자체에 닿은 것은 경사를 타는 것이지 모서리에 걸린 것이 아니다.
    if (normal.y < -0.1 || (onFace && normal.y > 0.1)) return false;
    return -dot(flat(arrival), normalize(flat(normal))) > cornerMinSpeed;
  });
  if (!blocking) return null;

  const forward = scale(normalize(flat(arrival)), capsuleRadius + 0.1);
  const goAround = (aside: Vec3): Vec3 | null => {
    if (collider.sweep(center, aside)) return null;
    const beside = addScaled(center, aside, 1);
    if (collider.sweep(beside, forward)) return null;
    const past = addScaled(beside, forward, 1);
    // 비킨 만큼 되돌아와 꼭 필요한 만큼만 비킨다.
    const back = collider.sweep(past, scale(aside, -1));
    return addScaled(past, aside, back ? Math.min(0, skin / length(aside) - back.fraction) : -1);
  };

  const side = cross(normalize(flat(blocking.normal)), vec3(0, 1, 0));
  const leaning = dot(arrival, side) < 0 ? -1 : 1;
  return (
    goAround(vec3(0, topRadius, 0)) ??
    goAround(scale(side, sideRadius * leaning)) ??
    goAround(scale(side, -sideRadius * leaning))
  );
}

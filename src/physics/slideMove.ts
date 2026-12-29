import type { CapsuleCollider, SweepHit } from './collisionWorld';
import { addScaled, cross, dot, length, scale, vec3, type Vec3 } from './vec3';

const MAX_BUMPS = 5;

/** 속도에서 면을 파고드는 성분만 제거한다. */
export function clipToPlane(velocity: Vec3, normal: Vec3): Vec3 {
  const into = dot(velocity, normal);
  return into < 0 ? addScaled(velocity, normal, -into) : velocity;
}

/** 지금까지 닿은 모든 면을 파고들지 않는 속도를 구한다. */
function clipToPlanes(velocity: Vec3, planes: readonly Vec3[]): Vec3 {
  const isFree = (v: Vec3) => planes.every((n) => dot(v, n) >= -1e-5);

  for (const plane of planes) {
    const clipped = clipToPlane(velocity, plane);
    if (isFree(clipped)) return clipped;
  }
  // 두 면이 만나는 모서리에서는 모서리를 따라 움직인다.
  for (let i = 0; i < planes.length; i++) {
    for (let j = i + 1; j < planes.length; j++) {
      const crease = cross(planes[i]!, planes[j]!);
      const size = length(crease);
      if (size < 1e-4) continue;
      const direction = scale(crease, 1 / size);
      const along = scale(direction, dot(velocity, direction));
      if (isFree(along)) return along;
    }
  }
  return vec3(0, 0, 0);
}

/** 캡슐을 스윕으로 옮기며 부딪힌 면을 따라 미끄러진다. */
export function slideMove(
  collider: CapsuleCollider,
  start: Vec3,
  startVelocity: Vec3,
  dt: number,
  skin: number,
): { center: Vec3; velocity: Vec3; contacts: SweepHit[] } {
  let center = start;
  let velocity = startVelocity;
  let remaining = dt;
  const contacts: SweepHit[] = [];

  for (let i = 0; i < MAX_BUMPS; i++) {
    const speed = length(velocity);
    if (speed < 1e-6 || remaining <= 0) break;

    // skin만큼 더 멀리 살펴서, 이번 이동으로 면에 너무 붙는 것도 찾아낸다.
    const distance = speed * remaining;
    const direction = scale(velocity, 1 / speed);
    const reach = distance + skin;
    const hit = collider.sweep(center, scale(direction, reach));
    if (!hit) {
      center = addScaled(center, velocity, remaining);
      break;
    }

    // 나란히 움직이는데도 면에 막혔다고 나오는 계산 오차는, 면에서 조금 떼고 다시 살핀다.
    if (hit.onFace && dot(direction, hit.normal) > -1e-6) {
      center = addScaled(center, hit.normal, skin / 4);
      continue;
    }

    // 면에서 수직으로 skin만큼 떨어진 곳에서 멈춘다.
    const facing = Math.max(-dot(direction, hit.normal), 1e-3);
    const travel = Math.min(distance, Math.max(0, hit.fraction * reach - skin / facing));
    center = addScaled(center, direction, travel);
    remaining -= travel / speed;
    if (remaining <= 1e-9) break;

    contacts.push(hit);
    velocity = clipToPlanes(
      velocity,
      contacts.map((contact) => contact.normal),
    );
  }
  return { center: collider.separate(center, skin), velocity, contacts };
}

import RAPIER from '@dimforge/rapier3d-compat';
import type { BoxShape } from '../world/shapes';
import { addScaled, scale, vec3, type Vec3 } from './vec3';

const NO_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

/** Rapier는 32비트라서 도형이 200m를 넘으면 스윕이 빗나간다. 큰 상자는 이 크기 이하로 나눈다. */
const MAX_COLLIDER_SIZE = 25;

function splitSpan(center: number, size: number): { center: number; half: number }[] {
  const count = Math.ceil(size / MAX_COLLIDER_SIZE);
  const part = size / count;
  return Array.from({ length: count }, (_, i) => ({
    center: center - size / 2 + part * (i + 0.5),
    half: part / 2,
  }));
}

/** 축과 0.8도 안으로 나란한 법선은 수치 오차로 보고 축에 맞춘다. 착지할 때 속도가 흔들리지 않게 한다. */
function cleanNormal({ x, y, z }: Vec3): Vec3 {
  const nearAxis = 0.9999;
  if (Math.abs(x) > nearAxis) return vec3(Math.sign(x), 0, 0);
  if (Math.abs(y) > nearAxis) return vec3(0, Math.sign(y), 0);
  if (Math.abs(z) > nearAxis) return vec3(0, 0, Math.sign(z));
  return vec3(x, y, z);
}

export interface SweepHit {
  /** 이동량 중 부딪히기 전까지의 비율(0~1) */
  fraction: number;
  /** 면에서 바깥으로 나오는 방향 */
  normal: Vec3;
}

/** 플레이어 이동이 필요로 하는 충돌 검사. 위치는 모두 캡슐 중심이다. */
export interface CapsuleCollider {
  sweep(center: Vec3, motion: Vec3): SweepHit | null;
  /** 면에서 최소 gap만큼 떨어진 위치를 돌려준다. */
  separate(center: Vec3, gap: number): Vec3;
}

/** Rapier를 충돌 검사용으로만 감싼다. 강체는 만들지 않는다. */
export class CollisionWorld implements CapsuleCollider {
  private readonly world: RAPIER.World;
  private readonly capsule: RAPIER.Capsule;
  private readonly halfSegment: number;
  private readonly radius: number;

  private constructor(boxes: readonly BoxShape[], radius: number, height: number) {
    this.radius = radius;
    this.halfSegment = height / 2 - radius;
    this.capsule = new RAPIER.Capsule(this.halfSegment, radius);
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    for (const { base, size } of boxes) {
      for (const x of splitSpan(base.x, size.x)) {
        for (const y of splitSpan(base.y + size.y / 2, size.y)) {
          for (const z of splitSpan(base.z, size.z)) {
            this.world.createCollider(
              RAPIER.ColliderDesc.cuboid(x.half, y.half, z.half).setTranslation(
                x.center,
                y.center,
                z.center,
              ),
            );
          }
        }
      }
    }
    // 새 충돌체를 레이캐스트 등에서 찾을 수 있게 한다.
    this.world.step();
  }

  static async create(
    boxes: readonly BoxShape[],
    capsule: { capsuleRadius: number; capsuleHeight: number },
  ): Promise<CollisionWorld> {
    await RAPIER.init();
    return new CollisionWorld(boxes, capsule.capsuleRadius, capsule.capsuleHeight);
  }

  /** 맞은 면까지의 거리. 없으면 null. direction은 길이 1이어야 한다. */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): number | null {
    const hit = this.world.castRay(new RAPIER.Ray(origin, direction), maxDistance, true);
    return hit ? hit.timeOfImpact : null;
  }

  sweep(center: Vec3, motion: Vec3): SweepHit | null {
    // stopAtPenetration=false: 이미 닿아 있어도 면을 따라가거나 벗어나는 이동은 막지 않는다.
    const hit = this.world.castShape(center, NO_ROTATION, motion, this.capsule, 0, 1, false);
    if (!hit) return null;
    return { fraction: hit.time_of_impact, normal: cleanNormal(hit.normal1) };
  }

  separate(center: Vec3, gap: number): Vec3 {
    let result = center;
    const inflated = new RAPIER.Capsule(this.halfSegment, this.radius + gap);
    for (let i = 0; i < 4; i++) {
      let deepest = gap * 0.5;
      let push: Vec3 | null = null;
      this.world.intersectionsWithShape(result, NO_ROTATION, inflated, (collider) => {
        const contact = collider.contactShape(this.capsule, result, NO_ROTATION, gap);
        if (contact && contact.distance < deepest) {
          deepest = contact.distance;
          push = scale(contact.normal2, contact.distance - gap);
        }
        return true;
      });
      if (!push) break;
      result = addScaled(result, push, 1);
    }
    return result;
  }
}

import RAPIER from '@dimforge/rapier3d-compat';
import type { BoxShape } from '../world/shapes';
import type { Vec3 } from './vec3';

/** Rapier를 충돌 검사용으로만 감싼다. 강체는 만들지 않는다. */
export class CollisionWorld {
  private readonly world: RAPIER.World;

  private constructor(boxes: readonly BoxShape[]) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    for (const { base, size } of boxes) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(
          base.x,
          base.y + size.y / 2,
          base.z,
        ),
      );
    }
    // 새 충돌체를 레이캐스트 등에서 찾을 수 있게 한다.
    this.world.step();
  }

  static async create(boxes: readonly BoxShape[]): Promise<CollisionWorld> {
    await RAPIER.init();
    return new CollisionWorld(boxes);
  }

  /** 맞은 면까지의 거리. 없으면 null. direction은 길이 1이어야 한다. */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): number | null {
    const hit = this.world.castRay(new RAPIER.Ray(origin, direction), maxDistance, true);
    return hit ? hit.timeOfImpact : null;
  }
}

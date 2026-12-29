import { config } from '../config';
import type { Vec3 } from '../physics/vec3';
import { districtAt, type DistrictId } from '../world/districts';

/** 도시에 흩어진 수집품 중 무엇을 얻었는지 기억한다. */
export class Collection {
  private readonly found = new Set<number>();

  constructor(readonly items: readonly Vec3[]) {}

  get count(): number {
    return this.found.size;
  }

  has(index: number): boolean {
    return this.found.has(index);
  }

  countIn(id: DistrictId): { found: number; total: number } {
    const own = this.items.flatMap((item, i) => (districtAt(item)?.id === id ? [i] : []));
    return { found: own.filter((i) => this.found.has(i)).length, total: own.length };
  }

  /** 새로 얻은 수집품의 번호. 없으면 null. position은 발바닥 위치다. */
  update({ x, y, z }: Vec3): number | null {
    const middle = y + config.player.capsuleHeight / 2;
    const index = this.items.findIndex(
      (item, i) =>
        !this.found.has(i) &&
        Math.hypot(item.x - x, item.y - middle, item.z - z) < config.city.pickupRadius,
    );
    if (index < 0) return null;
    this.found.add(index);
    return index;
  }
}

import { expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { city } from '../src/world/city';
import { districtAt, type DistrictId } from '../src/world/districts';
import { explore, roofs, spawnRoof } from './roofBot';

/** 오래 걸리는 검사라 구역마다 파일을 나눠 동시에 돌린다. */
export function checkWayBack(id: DistrictId): void {
  it(`${id} 구역에서 땅에 닿지 않고 시작 옥상으로 돌아올 수 있다`, async () => {
    const world = await CollisionWorld.create(city.shapes, config.player);
    const own = roofs.filter(({ base }) => districtAt(base)?.id === id);
    const from = own[Math.floor(own.length / 2)]!;
    const reached = explore(world, from, (roof) => roof === spawnRoof);
    expect(reached.has(spawnRoof)).toBe(true);
  }, 60000);
}

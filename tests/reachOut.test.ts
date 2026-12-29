import { expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { city } from '../src/world/city';
import { districtAt, districts } from '../src/world/districts';
import { explore, roofs, spawnRoof } from './roofBot';

it('시작 옥상에서 땅에 닿지 않고 네 구역의 거의 모든 옥상에 갈 수 있다', async () => {
  const world = await CollisionWorld.create(city.shapes, config.player);
  const reached = explore(world, spawnRoof);
  for (const { id } of districts) {
    const all = roofs.filter(({ base }) => districtAt(base)?.id === id);
    const share = all.filter((roof) => reached.has(roof)).length / all.length;
    const missed = all.filter((roof) => !reached.has(roof)).slice(0, 5);
    expect(share, `${id} ${JSON.stringify(missed)}`).toBeGreaterThan(0.95);
  }
}, 60000);

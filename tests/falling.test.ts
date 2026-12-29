import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { Session } from '../src/game/session';
import { ChunkStreamer } from '../src/physics/chunkStreamer';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player } from '../src/physics/player';
import { vec3 } from '../src/physics/vec3';
import { splitIntoChunks } from '../src/world/chunks';
import { city } from '../src/world/city';
import { districtAt, districts } from '../src/world/districts';
import { isRamp, type BoxShape } from '../src/world/shapes';
import { trialZone } from '../src/world/trialZone';

const DT = 1 / config.physics.hz;
const roads = (shapes: typeof city.shapes) => shapes.filter((s): s is BoxShape => !isRamp(s) && s.road === true);
const middle = ({ min, max }: { min: { x: number; z: number }; max: { x: number; z: number } }) =>
  vec3((min.x + max.x) / 2, 0, (min.z + max.z) / 2);

describe('바닥의 구멍', () => {
  it.each([['도시', city, 1000], ['시험 구역', trialZone, 200]] as const)(
    '%s의 도로와 구멍이 겹치거나 빈 곳 없이 바닥을 채운다',
    (_name, scene, size) => {
      const area = (list: { x: number; z: number }[]) => list.reduce((sum, { x, z }) => sum + x * z, 0);
      const tiles = roads(scene.shapes);
      const holes = scene.holes!.map(({ min, max }) => ({ x: max.x - min.x, z: max.z - min.z }));
      expect(area(tiles.map((tile) => tile.size)) + area(holes)).toBeCloseTo(size * size, 3);
      for (const { min, max } of scene.holes!) {
        const over = tiles.filter(
          ({ base, size: s }) =>
            base.x + s.x / 2 > min.x + 1e-6 && base.x - s.x / 2 < max.x - 1e-6 &&
            base.z + s.z / 2 > min.z + 1e-6 && base.z - s.z / 2 < max.z - 1e-6,
        );
        expect(over).toEqual([]);
      }
    },
  );

  it('네 구역 모두에 사람이 빠질 만큼 넓은 구멍이 여럿 있다', () => {
    for (const { id } of districts) {
      expect(city.holes!.filter((hole) => districtAt(middle(hole))?.id === id).length).toBeGreaterThan(10);
    }
    for (const { min, max } of city.holes!) {
      expect(Math.min(max.x - min.x, max.z - min.z)).toBeGreaterThanOrEqual(4);
    }
  });

  it('땅에 선 건물이나 경사로 밑에는 구멍이 없다', () => {
    const wrong = city.shapes.filter((shape) => {
      if (isRamp(shape) || shape.road || shape.base.y > 0.01) return false;
      const { base, size } = shape;
      return city.holes!.some(
        ({ min, max }) =>
          base.x + size.x / 2 > min.x && base.x - size.x / 2 < max.x &&
          base.z + size.z / 2 > min.z && base.z - size.z / 2 < max.z,
      );
    });
    expect(wrong).toEqual([]);
  });
});

describe('추락', () => {
  const setUp = async () => {
    const world = await CollisionWorld.create([], config.player);
    const player = new Player(world, config.player, { autoJump: false }, city.spawn);
    const session = new Session(city, player, new ChunkStreamer(world, splitIntoChunks(city.shapes)));
    const wait = (seconds: number, until = () => false) => {
      for (let i = 0; i < seconds / DT && !until(); i++) session.step(NO_INPUT, DT);
    };
    wait(0.5);
    return { player, session, wait };
  };
  const roofY = city.spawn.y - 0.05;

  it('구멍으로 떨어지면 도시 아래까지 내려간 뒤 마지막 옥상 위 하늘에서 떨어져 그 옥상에 선다', async () => {
    const { player, session, wait } = await setUp();
    const hole = [...city.holes!].sort((a, b) => {
      const far = (h: typeof a) => Math.hypot(middle(h).x - city.spawn.x, middle(h).z - city.spawn.z);
      return far(a) - far(b);
    })[0]!;
    player.teleport(vec3(middle(hole).x, 3, middle(hole).z));
    let lowest = 0;
    wait(6, () => {
      lowest = Math.min(lowest, player.position.y);
      return session.falls === 1;
    });
    expect(session.falls).toBe(1);
    expect(lowest).toBeLessThan(-config.fall.depth + 2);
    expect(player.position.y).toBeCloseTo(roofY + config.fall.skyHeight, 0);
    expect(player.grounded).toBe(false);
    wait(4);
    expect(player.grounded).toBe(true);
    expect(player.position.y).toBeCloseTo(roofY, 0);
    expect(session.falls).toBe(1);
  });

  it('도로에 닿아도 하늘에서 다시 나타난다', async () => {
    const { player, session, wait } = await setUp();
    const tile = roads(city.shapes).find(({ size }) => size.x > 1.4 && size.z > 1.4 && size.x * size.z < 60)!;
    player.teleport(vec3(tile.base.x, 1, tile.base.z));
    wait(2, () => session.falls === 1);
    expect(player.position.y).toBeGreaterThan(roofY + config.fall.skyHeight - 1);
  });
});

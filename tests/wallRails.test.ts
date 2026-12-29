import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player } from '../src/physics/player';
import { horizontalSpeed, vec3 } from '../src/physics/vec3';
import { city } from '../src/world/city';
import { districtAt, districts } from '../src/world/districts';
import { isRamp, type BoxShape } from '../src/world/shapes';

const DT = 1 / config.physics.hz;
const rails = city.wallRails!;
const boxes = city.shapes.filter((s): s is BoxShape => !isRamp(s) && !s.road);
let world: CollisionWorld;
beforeAll(async () => {
  world = await CollisionWorld.create(city.shapes, config.player);
});

describe('건물 벽의 경사면', () => {
  it('네 구역 모두에 있고, 도시의 충돌 모양에 들어 있다', () => {
    for (const { id } of districts) {
      expect(rails.filter(({ start }) => districtAt(start)?.id === id).length).toBeGreaterThan(20);
    }
    const all = new Set<unknown>(city.shapes);
    for (const { shapes } of rails) for (const shape of shapes) expect(all.has(shape)).toBe(true);
  });

  it('위쪽 모서리가 건물 벽에 붙어 있고 옥상보다 낮으며, 땅에서 떠 있다', () => {
    const loose = rails.filter(({ shapes }) => {
      const points = shapes.flatMap(({ sections }) => sections.flat());
      const top = Math.max(...points.map(({ y }) => y));
      const ridge = points.filter(({ y }) => y === top);
      const onWall = ridge.every(({ x, y, z }) =>
        boxes.some(
          ({ base, size }) =>
            base.y < 0.01 && base.y + size.y > y + 0.4 &&
            Math.abs(x - base.x) < size.x / 2 + 0.01 && Math.abs(z - base.z) < size.z / 2 + 0.01,
        ),
      );
      return !onWall || Math.min(...points.map(({ y }) => y)) < 2;
    });
    expect(loose).toEqual([]);
  });

  it('경사면이 다른 건물이나 지름길과 겹치지 않는다', () => {
    const wrong = rails.filter(({ shapes }) => {
      const points = shapes.flatMap(({ sections }) => sections.flat());
      const [xs, ys, zs] = [points.map((p) => p.x), points.map((p) => p.y), points.map((p) => p.z)];
      const inside = (min: number, max: number, list: number[]) => max > Math.min(...list) + 0.02 && min < Math.max(...list) - 0.02;
      return boxes.some(
        ({ base, size }) =>
          inside(base.x - size.x / 2, base.x + size.x / 2, xs) &&
          inside(base.y, base.y + size.y, ys) &&
          inside(base.z - size.z / 2, base.z + size.z / 2, zs),
      );
    });
    expect(wrong).toEqual([]);
  });

  it.each(['office', 'tower'] as const)('%s: 경사면을 타고 점프로 다음 경사면까지 이으면 달리기보다 훨씬 빨라진다', (id) => {
    let chained = 0;
    let tried = 0;
    for (const rail of rails.filter(({ start }) => districtAt(start)?.id === id)) {
      // 같은 줄의 다음 건물에 있고 더 높지 않은 경사면
      const { x, z } = rail.forward;
      const next = rails.find(({ start, forward }) => {
        const [dx, dz] = [start.x - rail.end.x, start.z - rail.end.z];
        const ahead = dx * x + dz * z;
        return forward.x === x && forward.z === z && ahead > 0 && ahead < 21 && Math.abs(dx * z) + Math.abs(dz * x) < 1.5;
      });
      if (!next || next.start.y > rail.start.y + 1 || next.start.y < rail.start.y - 12) continue;
      tried++;
      const player = new Player(world, config.player, { autoJump: false }, vec3(rail.start.x + x, rail.start.y + 4, rail.start.z + z));
      player.velocity = vec3(x * 11, 0, z * 11);
      const yaw = Math.atan2(-x, -z);
      const left = () => (rail.end.x - player.position.x) * x + (rail.end.z - player.position.z) * z;
      for (let i = 0; i < 6 / DT; i++) {
        const jumpPressed = player.surfing && Math.abs(left()) < 1.2;
        player.step({ ...NO_INPUT, forward: 1, right: 0.3, yaw, jumpPressed }, DT);
        if (player.surfing && left() < -3) {
          if (horizontalSpeed(player.velocity) > config.player.runSpeed * 1.5) chained++;
          break;
        }
      }
    }
    expect(tried).toBeGreaterThan(8);
    expect(chained / tried).toBeGreaterThan(0.7);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { vec3 } from '../src/physics/vec3';
import { city } from '../src/world/city';
import { districtAt, districts } from '../src/world/districts';
import { playChallenge } from './challengeBot';

const challenges = city.challenges!;
let world: CollisionWorld;
beforeAll(async () => {
  world = await CollisionWorld.create(city.shapes, config.player);
});

describe('도전 배치', () => {
  it('구역마다 2개, 도시 전체를 가로지르는 도전 1개가 있다', () => {
    for (const { id } of districts) {
      const own = challenges.filter(({ district }) => district === id);
      expect(own).toHaveLength(2);
      for (const { points } of own) for (const p of points) expect(districtAt(p)?.id).toBe(id);
    }
    const across = challenges.filter(({ district }) => district === null);
    expect(across).toHaveLength(1);
    const { points } = across[0]!;
    expect(Math.hypot(points.at(-1)!.x - points[0]!.x, points.at(-1)!.z - points[0]!.z)).toBeGreaterThan(1000);
  });

  it('이름과 저장 이름이 겹치지 않고, 시작 지점끼리 떨어져 있다', () => {
    expect(new Set(challenges.map(({ id }) => id)).size).toBe(challenges.length);
    const starts = challenges.map(({ points }) => points[0]!);
    for (const [i, a] of starts.entries()) {
      expect(Math.hypot(a.x - city.spawn.x, a.z - city.spawn.z)).toBeGreaterThan(config.challenge.radius * 2);
      for (const b of starts.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(30);
    }
  });

  it('체크포인트가 건물 속에 있지 않고 발밑에 옥상이 있다', () => {
    for (const { points } of challenges) {
      for (const { x, y, z } of points) {
        expect(world.sweepSphere(vec3(x, y + 1, z), vec3(0, 0.01, 0), 0.5)).toBe(1);
        // 충돌 조각의 이음새를 정확히 겨누면 광선이 빠질 수 있어 살짝 비킨다.
        expect(world.raycast(vec3(x + 0.1, y + 1, z + 0.1), vec3(0, -1, 0), 1.1)).toBeCloseTo(1, 3);
      }
    }
  });
});

describe('실제 물리로 완주', () => {
  it.each(challenges.map((c) => [c.name, c] as const))('%s: 자동 조작이 동메달 안에 완주한다', (_name, challenge) => {
    const result = playChallenge(world, challenge, city.challengeRoutes!.get(challenge.id)!);
    expect(result.finished).toBe(true);
    expect(result.time).toBeLessThan(challenge.medals.bronze);
    expect(challenge.medals.gold).toBeLessThan(challenge.medals.silver);
    expect(challenge.medals.silver).toBeLessThan(challenge.medals.bronze);
  }, 30000);
});

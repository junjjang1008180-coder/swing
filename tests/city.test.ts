import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { Session } from '../src/game/session';
import { ChunkStreamer } from '../src/physics/chunkStreamer';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { Player } from '../src/physics/player';
import { centroid, isRamp, rampFaces, type BoxShape } from '../src/world/shapes';
import { vec3, type Vec3 } from '../src/physics/vec3';
import { chunkDetail, distanceToChunk, splitIntoChunks } from '../src/world/chunks';
import { city, createCity } from '../src/world/city';
import { trialZone } from '../src/world/trialZone';
import { driveSafeRoute } from './courseBots';

const DT = 1 / config.physics.hz;
const HALF = config.city.size / 2;
const chunks = splitIntoChunks(city.shapes);
const overHole = ({ x, z }: Vec3) =>
  city.holes!.some(({ min, max }) => x > min.x - 0.01 && x < max.x + 0.01 && z > min.z - 0.01 && z < max.z + 0.01);
const isRoad = (shape: object) => 'road' in shape && shape.road === true;
const trialShapes = new Set<unknown>(trialZone.shapes);
const generated = city.shapes.filter(
  (shape): shape is BoxShape => !isRamp(shape) && !isRoad(shape) && !trialShapes.has(shape),
);
const sides = ({ base, size }: BoxShape) => ({
  minX: base.x - size.x / 2,
  maxX: base.x + size.x / 2,
  minZ: base.z - size.z / 2,
  maxZ: base.z + size.z / 2,
  bottom: base.y,
  top: base.y + size.y,
});

describe('도시 배치', () => {
  it('같은 시드는 같은 도시를, 다른 시드는 다른 도시를 만든다', () => {
    const first = createCity(7);
    expect(createCity(7)).toEqual(first);
    expect(first).not.toEqual(createCity(8));
  });

  it('1km x 1km가 100m 청크 100개로 나뉘고, 청크마다 자기 칸의 도로만 있다', () => {
    expect(chunks).toHaveLength(100);
    for (const chunk of chunks) {
      const roads = chunk.shapes.filter(isRoad) as BoxShape[];
      expect(roads.length).toBeGreaterThan(0);
      const [cellX, cellZ] = chunk.key.split(',').map((n) => Number(n) * 100) as [number, number];
      for (const { minX, maxX, minZ, maxZ } of roads.map(sides)) {
        expect(Math.min(minX - cellX, cellX + 100 - maxX, minZ - cellZ, cellZ + 100 - maxZ)).toBeGreaterThan(-1e-6);
      }
    }
    expect(Math.min(...chunks.map(({ bounds }) => bounds.minX))).toBe(-HALF);
    expect(Math.max(...chunks.map(({ bounds }) => bounds.maxZ))).toBe(HALF);
  });

  it('시험 구역의 건물과 경사로가 그대로 들어 있다', () => {
    const shapes = new Set<unknown>(city.shapes);
    for (const shape of trialZone.shapes) if (!isRoad(shape)) expect(shapes.has(shape)).toBe(true);
  });

  it('건물이 서로 겹치지 않고, 시험 구역과 도시 밖을 침범하지 않는다', () => {
    expect(generated.length).toBeGreaterThan(300);
    const all = generated.map(sides);
    // 쌍이 100만 개가 넘으므로 어긋난 것만 모아 한 번에 확인한다.
    const wrong: unknown[] = [];
    for (const [i, a] of all.entries()) {
      expect(Math.max(-a.minX, a.maxX, -a.minZ, a.maxZ)).toBeLessThan(HALF);
      expect(a.minX > 100 || a.maxX < -100 || a.minZ > 100 || a.maxZ < -100).toBe(true);
      for (const b of all.slice(i + 1)) {
        const gap = Math.max(b.minX - a.maxX, a.minX - b.maxX, b.minZ - a.maxZ, a.minZ - b.maxZ);
        const [low, high] = [a, b].sort((p, q) => p.bottom - q.bottom) as [typeof a, typeof b];
        const stacked = high.bottom >= low.top - 1e-6;
        // 지름 0.8m인 캡슐이 끼지 않도록, 틈은 들어갈 수 없게 좁거나 넉넉하게 넓어야 한다.
        if (!(stacked || (gap > -1e-6 && gap < 0.6) || gap > 0.95)) wrong.push({ a, b, gap });
      }
    }
    expect(wrong).toEqual([]);
  });

  it('맞닿은 경사로 조각은 같은 청크에 들어간다', () => {
    const owner = new Map<string, string>();
    for (const chunk of chunks) {
      for (const { points } of chunk.shapes.filter(isRamp).flatMap(rampFaces)) {
        const { x, y, z } = centroid(points);
        const face = [x, y, z].map((v) => Math.round(v * 1000)).join();
        expect(owner.get(face) ?? chunk.key).toBe(chunk.key);
        owner.set(face, chunk.key);
      }
    }
  });
});

describe('청크 충돌체', () => {
  const createStreamer = async () => {
    const world = await CollisionWorld.create([], config.player);
    return { world, streamer: new ChunkStreamer(world, chunks) };
  };
  const travel = (from: Vec3, to: Vec3, visit: (p: Vec3) => void) => {
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const steps = Math.ceil(distance / (config.player.maxSpeed * DT));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      visit(vec3(from.x + (to.x - from.x) * t, 5, from.z + (to.z - from.z) * t));
    }
  };

  it.each([
    ['동쪽으로', vec3(-499, 0, 3), vec3(499, 0, 3)],
    ['청크 경계를 따라', vec3(200, 0, 499), vec3(200, 0, -499)],
    ['대각선으로', vec3(-499, 0, -499), vec3(499, 0, 499)],
  ])('최대 속도로 %s 가로질러도 로프가 닿는 청크까지 미리 준비된다', async (_name, from, to) => {
    const { world, streamer } = await createStreamer();
    // 출발할 때는 주변이 준비될 시간을 준다.
    for (let i = 0; i < 20; i++) streamer.update(from);
    travel(from, to, (p) => {
      const missing = chunks.filter(
        (chunk) => distanceToChunk(p, chunk) <= config.rope.maxLength && !streamer.isLoaded(chunk),
      );
      expect(missing).toEqual([]);
      if (!overHole(p)) expect(world.raycast(vec3(p.x, 200, p.z), vec3(0, -1, 0), 250)).not.toBeNull();
      streamer.update(p);
    });
  });

  it('먼 곳으로 순간이동해도 발밑 청크가 바로 준비된다', async () => {
    const { world, streamer } = await createStreamer();
    streamer.update(vec3(-450, 5, -450));
    streamer.update(vec3(420, 5, 380));
    expect(world.raycast(vec3(420, 200, 380), vec3(0, -1, 0), 250)).not.toBeNull();
  });

  it('반복해서 드나들어도 충돌체 수가 늘어나지 않고, 먼 청크는 비운다', async () => {
    const { world, streamer } = await createStreamer();
    const settle = (p: Vec3) => {
      for (let i = 0; i < 200; i++) streamer.update(p);
      return world.colliderCount;
    };
    const a = vec3(-450, 5, -450);
    const b = vec3(450, 5, 450);
    const first = settle(a);
    const other = settle(b);
    for (let round = 0; round < 5; round++) {
      travel(b, a, (p) => streamer.update(p));
      expect(settle(a)).toBe(first);
      travel(a, b, (p) => streamer.update(p));
      expect(settle(b)).toBe(other);
    }
    expect(streamer.isLoaded(chunks.find((chunk) => distanceToChunk(a, chunk) === 0)!)).toBe(false);
  });

  it('도시 안에서도 안전한 길을 떨어지지 않고 완주한다', async () => {
    const { world, streamer } = await createStreamer();
    const player = new Player(world, config.player, { autoJump: false }, trialZone.spawn);
    const session = new Session({ ...city, course: trialZone.course }, player, streamer);
    const result = driveSafeRoute(world, session, player, 'rope');
    expect(result.log).toEqual([]);
    expect(result.finished).toBe(true);
  });
});

it('멀어질수록 자세한 모양, 단순한 모양, 숨김 순서로 바뀐다', () => {
  const { fogFar } = config.view;
  const { nearDistance } = config.quality[config.options.quality];
  expect(chunkDetail(0)).toBe('near');
  expect(chunkDetail(nearDistance + 1)).toBe('far');
  expect(chunkDetail(fogFar - 1)).toBe('far');
  expect(chunkDetail(fogFar + 1)).toBe('hidden');
});

it('품질이 낮아도 건물이 보이는 거리는 같고, 자세한 모양만 줄어든다', () => {
  const before = config.options.quality;
  const seen = (['low', 'high'] as const).map((quality) => {
    config.options.quality = quality;
    const distances = Array.from({ length: 600 }, (_, i) => chunkDetail(i));
    return { near: distances.filter((d) => d === 'near').length, shown: distances.filter((d) => d !== 'hidden').length };
  });
  config.options.quality = before;
  expect(seen[0]!.shown).toBe(seen[1]!.shown);
  expect(seen[0]!.near).toBeLessThan(seen[1]!.near);
});

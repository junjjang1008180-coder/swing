import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player } from '../src/physics/player';
import { vec3 } from '../src/physics/vec3';
import { city } from '../src/world/city';
import { districtAt, districts, type DistrictId } from '../src/world/districts';
import { gapBetween, topOf } from '../src/world/roofs';
import { isRamp, type BoxShape } from '../src/world/shapes';
import { trialZone } from '../src/world/trialZone';
import { splitIntoChunks } from '../src/world/chunks';
import { hop, mastOf, own, roofs, shortcutShapes, spawnRoof, toward } from './roofBot';

const DT = 1 / config.physics.hz;
const roofsIn = (id: DistrictId) => roofs.filter(({ base }) => districtAt(base)?.id === id);
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

let world: CollisionWorld;
beforeAll(async () => {
  world = await CollisionWorld.create(city.shapes, config.player);
});

describe('네 구역', () => {
  const height = (id: DistrictId) => median(roofsIn(id).map(topOf));
  const gap = (id: DistrictId) => {
    const own = roofsIn(id);
    return median(
      own.map((a) => Math.min(...own.filter((b) => b !== a).map((b) => gapBetween(a, b)))),
    );
  };
  const rampShare = (id: DistrictId) => {
    const ramps = splitIntoChunks(own)
      .filter(({ bounds: b }) => districtAt(vec3((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2))?.id === id)
      .flatMap(({ shapes }) => shapes)
      .filter((shape) => isRamp(shape) && shape.ramp !== 'wall' && !shortcutShapes.has(shape)).length;
    return ramps / (ramps + roofsIn(id).length);
  };

  it('높이가 주택가, 공사장, 도심, 초고층 순서로 확실히 높아진다', () => {
    expect(height('site')).toBeGreaterThan(height('home'));
    expect(height('office')).toBeGreaterThan(height('site') * 1.5);
    expect(height('tower')).toBeGreaterThan(height('office') * 1.6);
  });

  it('가장 낮은 옥상도 8층 높이(28m)를 넘고, 가장 높은 옥상은 170m를 넘는다', () => {
    const heights = roofs.map(topOf);
    expect(Math.min(...heights)).toBeGreaterThan(28);
    expect(Math.max(...heights)).toBeGreaterThan(170);
  });

  it('가운데 시험 구역의 건물도 주택가 빌딩만큼 높이에서 시작한다', () => {
    const middle = trialZone.shapes.filter((s): s is BoxShape => !isRamp(s) && !s.road && s.base.y === 0);
    expect(Math.min(...middle.map(topOf))).toBeGreaterThan(25);
  });

  it('건물이 아닌 다리와 지름길 발판은 땅까지 내려오는 벽이 아니라 얇은 판이다', () => {
    const slabs = own.filter((s): s is BoxShape => !isRamp(s) && (s.look === 'hidden' || (s.look === 'podium' && s.size.x * s.size.z < 800)));
    expect(slabs.length).toBeGreaterThan(40);
    expect(slabs.filter(({ size }) => size.y > 2)).toEqual([]);
  });

  it('주택가는 달려서 뛸 수 있는 간격, 도심과 초고층은 로프가 필요한 간격이다', () => {
    expect(gap('home')).toBeLessThan(5.5);
    expect(gap('office')).toBeGreaterThan(12);
    expect(gap('tower')).toBeGreaterThan(12);
  });

  it('벽 경사면을 빼면 경사로는 공사장에 몰려 있다', () => {
    expect(rampShare('site')).toBeGreaterThan(0.3);
    for (const id of ['home', 'office', 'tower'] as const) expect(rampShare(id)).toBeLessThan(0.1);
  });

  it('주택가 옥상에서 시작한다', () => {
    expect(districtAt(city.spawn)?.id).toBe('home');
    expect(spawnRoof).toBeDefined();
    expect(city.spawn.y - topOf(spawnRoof)).toBeCloseTo(0.05, 5);
  });
});

describe('길 안내', () => {
  it('화살표를 따라가면 뛰어서 이웃 구역에 닿는다', () => {
    const goals = city.routes!.map((route) => districtAt(route.at(-1)!.base)?.id);
    expect(goals.sort()).toEqual(['office', 'site']);
    for (const route of city.routes!) {
      expect(route[0]).toBe(spawnRoof);
      route.slice(1).forEach((b, i) => {
        const a = route[i]!;
        const mast = mastOf(b);
        expect(hop(world, a, b) || (mast !== undefined && hop(world, a, b, mast))).toBe(true);
      });
    }
  });
});

describe('숨은 지름길과 수집품', () => {
  it('구역마다 지름길 2개와 수집품 5개가 있다', () => {
    for (const { id } of districts) {
      expect(city.shortcuts!.filter((s) => districtAt(s.entrance)?.id === id)).toHaveLength(2);
      expect(city.collectibles!.filter((p) => districtAt(p)?.id === id)).toHaveLength(5);
    }
  });

  it('수집품이 건물 속에 파묻혀 있지 않다', () => {
    for (const { x, y, z } of city.collectibles!) {
      expect(world.sweepSphere(vec3(x, y, z), vec3(0, 0.01, 0), 0.5)).toBe(1);
    }
  });

  it.each(city.shortcuts!.map((s) => [`${s.kind} (${s.entrance.x}, ${s.entrance.z})`, s] as const))(
    '지름길 %s 를 타면 달리는 것보다 빨리 끝에 닿는다',
    (_name, { kind, entrance, exit }) => {
      const { yaw } = toward(entrance, exit);
      const forward = vec3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = vec3(Math.cos(yaw), 0, -Math.sin(yaw));
      const total = Math.hypot(exit.x - entrance.x, exit.z - entrance.z);
      let best = Infinity;
      for (const lane of kind === 'surf' ? [1.5, 2, 2.5, 3, -2] : [0]) {
        const player = new Player(world, config.player, { autoJump: false }, entrance);
        for (let i = 0; i < 12 / DT; i++) {
          const p = player.position;
          const along = (p.x - entrance.x) * forward.x + (p.z - entrance.z) * forward.z;
          const side = (p.x - entrance.x) * right.x + (p.z - entrance.z) * right.z;
          if (player.ground && 'road' in player.ground) break;
          if (along > total - 1 && player.grounded && p.y > exit.y - 1) {
            best = Math.min(best, i * DT);
            break;
          }
          const onLaunch = player.ground !== null && isRamp(player.ground) && player.ground.ramp === 'launch';
          const surfing = kind === 'surf' && !player.grounded;
          player.step(
            {
              ...NO_INPUT,
              yaw: surfing ? yaw : yaw - Math.max(-0.6, Math.min(0.6, (lane - side) * 0.3)),
              forward: surfing ? 0 : 1,
              right: surfing && Math.abs(side) > Math.abs(lane) ? -Math.sign(side) : 0,
              jumpPressed: onLaunch && world.raycast(vec3(p.x + forward.x * 0.7, p.y + 1, p.z + forward.z * 0.7), vec3(0, -1, 0), 1.6) === null,
            },
            DT,
          );
        }
      }
      expect(best).toBeLessThan(total / config.player.runSpeed);
    },
  );
});

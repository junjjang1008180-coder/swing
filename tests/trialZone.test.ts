import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { Session } from '../src/game/session';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player } from '../src/physics/player';
import { vec3 } from '../src/physics/vec3';
import { formatTime } from '../src/ui/courseHud';
import { Tuning, tunables } from '../src/ui/tuning';
import { TRIAL_LIFT, trialZone } from '../src/world/trialZone';
import { driveFastRoute, driveSafeRoute, type FastPlan } from './courseBots';

const DT = 1 / config.physics.hz;
let world: CollisionWorld;
beforeAll(async () => {
  world = await CollisionWorld.create(trialZone.shapes, config.player);
});
const setUp = () => {
  const player = new Player(world, config.player, { autoJump: false }, trialZone.spawn);
  return { player, session: new Session(trialZone, player) };
};
const wait = (session: Session, ticks: number, input = {}) => {
  for (let i = 0; i < ticks; i++) session.step({ ...NO_INPUT, ...input }, DT);
};

describe('두 경로', () => {
  it.each([
    ['로프', 'rope'],
    ['벽 달리기', 'wall'],
  ] as const)('안전한 길을 한 번도 떨어지지 않고 완주할 수 있다 (큰길은 %s)', (_name, crossing) => {
    const { player, session } = setUp();
    const result = driveSafeRoute(world, session, player, crossing);
    expect(result.log).toEqual([]);
    expect(result.finished).toBe(true);
    expect(crossing === 'rope' ? result.usedRope : result.usedWall).toBe(true);
  });

  it('빠른 길로 완주할 수 있고 안전한 길보다 훨씬 빠르다', () => {
    // 떨어지지 않는 조작을 찾을 때까지 조금씩 바꿔 본다. 난수는 고정돼 있다.
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let fastest = Infinity;
    for (let i = 0; i < 400 && fastest === Infinity; i++) {
      const plan: FastPlan = {
        entry: (random() < 0.5 ? -1 : 1) * (1 + random() * 3),
        height: 8 + random() * 6,
        reel: [random() < 0.8, random() < 0.8, random() < 0.8],
        release: [0, 1, 2].map(() => -15 + random() * 30),
      };
      const { player, session } = setUp();
      const result = driveFastRoute(session, player, plan);
      if (result.finished && result.falls === 0) fastest = result.time;
    }
    const { player, session } = setUp();
    const safe = driveSafeRoute(world, session, player, 'rope').time;
    expect(fastest).toBeLessThan(safe * 0.6);
  });
});

describe('기록과 부활', () => {
  it('출발 구역을 벗어나야 시간이 가고, 도착하면 멈추며, 더 빠를 때만 최고 기록이 바뀐다', () => {
    const { player, session } = setUp();
    const run = session.run!;
    const finishIn = (ticks: number) => {
      session.restart();
      wait(session, 60);
      expect(run.state).toBe('ready');
      player.teleport(vec3(-75, 19.05 + TRIAL_LIFT, 60));
      wait(session, ticks);
      expect(run.state).toBe('running');
      player.teleport(vec3(80, 6 + TRIAL_LIFT, -85));
      wait(session, 60);
      expect(run.state).toBe('finished');
      return run.time;
    };
    const first = finishIn(240);
    expect(first).toBeCloseTo(241 * DT, 5);
    expect(run.isBest).toBe(true);
    finishIn(360);
    expect(run.isBest).toBe(false);
    expect(run.best).toBe(first);
    expect(finishIn(120)).toBe(run.best);
  });

  it('도로에 떨어지면 마지막 옥상 안쪽의 하늘에서 떨어지고 시간은 계속 간다', () => {
    const { player, session } = setUp();
    player.teleport(vec3(-66.1, 19.05 + TRIAL_LIFT, 60));
    wait(session, 30);
    player.teleport(vec3(-63, 1, 60));
    const before = session.run!.time;
    wait(session, 400);
    expect(player.position.x).toBeCloseTo(-66 - config.fall.edgeMargin, 2);
    expect(player.position.y).toBeGreaterThan(18.9 + TRIAL_LIFT);
    expect(player.grounded).toBe(true);
    expect(session.run!.time).toBeCloseTo(before + 400 * DT, 5);
  });

  it('부활하거나 재시작하면 로프가 풀리고, 누르고 있던 버튼으로는 다시 걸리지 않는다', () => {
    const { player, session } = setUp();
    const hold = { hooks: { left: true, right: false }, aim: { yaw: -Math.PI / 4, pitch: -0.3 } };
    wait(session, 5, hold);
    expect(player.ropes.left).not.toBeNull();
    session.restart();
    wait(session, 60, hold);
    expect(player.ropes.left).toBeNull();
    expect(session.run!.time).toBe(0);
    wait(session, 1);
    wait(session, 5, hold);
    expect(player.ropes.left).not.toBeNull();
  });
});

describe('조절 패널', () => {
  it('바뀐 값만 config.ts 형식으로 복사하고, 초기화하면 원래대로 돌아온다', () => {
    const copy = structuredClone(config);
    const tuning = new Tuning(copy);
    expect(tuning.toConfigText()).toBe('// 바뀐 값 없음');
    tuning.set(tunables.find(({ key }) => key === 'gravity')!, 30);
    tuning.set(tunables.find(({ key }) => key === 'reelSpeed')!, 15);
    expect(tuning.toConfigText()).toBe(
      `  player: {\n    gravity: 30, // 중력, 이전 ${config.player.gravity}\n  },\n` +
        '  rope: {\n    reelSpeed: 15, // 로프 감는 속도, 이전 ' +
        `${config.rope.reelSpeed}\n  },`,
    );
    tuning.reset();
    expect(copy).toEqual(config);
  });

  it('조절할 수 있는 값이 모두 범위 안에서 시작한다', () => {
    const tuning = new Tuning(config);
    for (const item of tunables) {
      expect(tuning.get(item)).toBeGreaterThanOrEqual(item.min);
      expect(tuning.get(item)).toBeLessThanOrEqual(item.max);
    }
  });
});

it('시간을 분, 초, 1/100초로 표시한다', () => {
  expect(formatTime(0)).toBe('0:00.00');
  expect(formatTime(9.625)).toBe('0:09.63');
  expect(formatTime(59.999)).toBe('1:00.00');
});

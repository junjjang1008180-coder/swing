import { beforeEach, describe, expect, it } from 'vitest';
import { landVolume, windLevel } from '../src/audio/levels';
import { config, optionRanges } from '../src/config';
import { Moments, type Moment } from '../src/game/moments';
import { SaveStore } from '../src/game/saveStore';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { vec3, type Vec3 } from '../src/physics/vec3';
import { feltSpeed, speedFov } from '../src/render/speedFeel';
import { lineStrength } from '../src/render/speedLines';
import { ScreenShake } from '../src/render/screenShake';

const DT = 1 / config.physics.hz;
let world: CollisionWorld;
let player: Player;
let moments: Moments;
beforeEach(async () => {
  world = await CollisionWorld.create(
    [
      { base: vec3(0, -1, 0), size: vec3(400, 1, 400) },
      { base: vec3(0, 20, -20), size: vec3(20, 5, 5) },
    ],
    config.player,
  );
});

function start(at: Vec3, velocity = vec3(0, 0, 0)) {
  player = new Player(world, config.player, { autoJump: false }, at);
  player.velocity = velocity;
  moments = new Moments(player);
}

function run(seconds: number, inputAt: (i: number) => Partial<PlayerInput> = () => ({})): Moment[] {
  const seen: Moment[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const input = { ...NO_INPUT, ...inputAt(i) };
    player.step(input, DT);
    seen.push(...moments.step(input.hooks, DT));
  }
  return seen;
}

describe('소리와 흔들림을 낼 순간', () => {
  /** 공기 저항을 받으며 이 높이에서 떨어졌을 때의 속도 */
  const fallSpeed = (height: number) => {
    const { gravity, dragFall } = config.player;
    return Math.sqrt((gravity / dragFall) * (1 - Math.exp(-2 * dragFall * height)));
  };

  it('착지할 때 한 번만, 떨어진 높이에 맞는 세기로 알린다', () => {
    start(vec3(0, 9, 0));
    const landed = run(2).filter(({ kind }) => kind === 'land');
    expect(landed).toHaveLength(1);
    expect(landed[0]).toMatchObject({ kind: 'land' });
    expect((landed[0] as { impact: number }).impact).toBeCloseTo(fallSpeed(9), 0);
  });

  it('달리는 중이거나 순간이동했을 때는 착지로 알리지 않는다', () => {
    start(vec3(0, 0.01, 0));
    run(0.2);
    expect(run(1, () => ({ forward: 1 }))).toEqual([]);
    player.teleport(vec3(0, 0.02, 50));
    expect(run(0.5).filter((m) => m.kind === 'land' && m.impact > 2)).toEqual([]);
  });

  it('갈고리는 누를 때 발사, 걸린 순간 걸림을 한 번씩 알린다', () => {
    start(vec3(0, 0.01, 0));
    const aim = { yaw: 0, pitch: Math.atan2(20, 18) };
    const hooks = { left: true, right: false };
    run(0.2);
    expect(run(1, () => ({ aim, hooks })).map(({ kind }) => kind)).toEqual(['fire', 'hook']);
    start(vec3(0, 0.01, 0));
    run(0.2);
    const missed = run(1, () => ({ aim: { yaw: Math.PI, pitch: 1 }, hooks }));
    expect(missed.map(({ kind }) => kind)).toEqual(['fire']);
  });

  it('로프가 실제로 감기는 동안에만 감는 속도를 알려준다', () => {
    start(vec3(0, 0.01, 0));
    const input = { aim: { yaw: 0, pitch: Math.atan2(20, 18) }, hooks: { left: true, right: false } };
    run(0.3, () => input);
    expect(moments.reelSpeed).toBe(0);
    run(0.3, () => ({ ...input, reel: true }));
    expect(moments.reelSpeed).toBeGreaterThan(3);
    expect(moments.reelSpeed).toBeLessThanOrEqual(config.rope.reelSpeed);
    run(0.1);
    expect(moments.reelSpeed).toBe(0);
  });

  it('버니합에 성공하면 얻은 속도와 함께 알린다', () => {
    start(vec3(0, 0.01, 0), vec3(0, 0, -11));
    const seen = run(3, (i) => ({ forward: 1, jumpPressed: player.grounded && i > 3 }));
    const hops = seen.filter(({ kind }) => kind === 'bhop');
    expect(hops.length).toBeGreaterThanOrEqual(2);
    expect(hops.length).toBe(player.lastBhop!.count);
  });
});

describe('세기', () => {
  it('바람은 달리기보다 느리면 들리지 않고 빨라질수록 커진다', () => {
    expect(windLevel(0).gain).toBe(0);
    const levels = [8, 11, 16, 24, 35].map((speed) => windLevel(speed));
    for (const [i, level] of levels.slice(1).entries()) {
      expect(level.gain).toBeGreaterThan(levels[i]!.gain);
      expect(level.cutoff).toBeGreaterThan(levels[i]!.cutoff);
    }
    expect(windLevel(60).gain).toBeLessThanOrEqual(1);
    // 버니합으로 20m/s가 되면 달릴 때보다 훨씬 크게 들린다.
    expect(windLevel(20).gain).toBeGreaterThan(windLevel(config.player.runSpeed).gain * 3);
  });

  it('작은 착지는 조용하고, 센 착지는 크되 한도를 넘지 않는다', () => {
    expect(landVolume(1)).toBe(0);
    expect(landVolume(10)).toBeLessThan(landVolume(20));
    expect(landVolume(200)).toBe(1);
  });

  it('속도선은 달리기 속도에서는 없고, 바라보는 쪽으로 빠르게 갈 때만 보인다', () => {
    const forward = (speed: number) => lineStrength(vec3(0, 0, -speed), 0, 0);
    expect(forward(config.player.runSpeed)).toBe(0);
    expect(forward(20)).toBeGreaterThan(0.4);
    // 달리며 보통 점프를 하는 동안에는 깜빡이지 않는다.
    expect(lineStrength(vec3(0, -config.player.jumpSpeed, -config.player.runSpeed), 0, 0)).toBe(0);
    expect(forward(30)).toBeGreaterThan(forward(20));
    expect(forward(100)).toBe(1);
    expect(lineStrength(vec3(0, 0, 30), 0, 0)).toBe(0);
  });
});

describe('속도에 따른 시야각', () => {
  const { runSpeed, jumpSpeed } = config.player;

  it('보통 점프로 오르내리는 것은 빠르기로 치지 않아 시야가 출렁이지 않는다', () => {
    for (const y of [jumpSpeed, 0, -jumpSpeed]) expect(feltSpeed(vec3(0, y, -runSpeed))).toBeCloseTo(runSpeed);
    expect(feltSpeed(vec3(0, -40, 0))).toBeGreaterThan(20);
  });

  it('달리기까지는 그대로이고, 버니합 두세 번부터 눈에 띄게 넓어진다', () => {
    expect(speedFov(90, runSpeed)).toBe(90);
    expect(speedFov(90, 15.5)).toBeGreaterThan(97);
    expect(speedFov(90, 20)).toBeGreaterThan(102);
    expect(speedFov(90, 30)).toBeGreaterThan(speedFov(90, 20) + 8);
  });

  it('시야각을 넓게 설정해도 화면이 심하게 휘지 않게 한도를 둔다', () => {
    for (const base of [70, 90, 110]) {
      expect(speedFov(base, 60)).toBeGreaterThan(base);
      expect(speedFov(base, 60)).toBeLessThanOrEqual(config.view.maxFov);
    }
  });
});

describe('화면 흔들림', () => {
  const peak = (impact: number) => {
    const shake = new ScreenShake();
    shake.hit(impact);
    let most = 0;
    for (let i = 0; i < 240; i++) {
      shake.update(DT);
      most = Math.max(most, Math.abs(shake.pitch), Math.abs(shake.roll));
    }
    return { most, after: Math.abs(shake.pitch) + Math.abs(shake.roll) };
  };

  it('보통 점프에는 흔들리지 않고, 센 착지에만 짧게 흔들린다', () => {
    expect(peak(config.player.jumpSpeed + 0.5).most).toBe(0);
    const hard = peak(25);
    expect(hard.most).toBeGreaterThan(0);
    expect(hard.after).toBe(0);
  });

  it('아무리 세게 떨어져도 어지럽지 않게 정한 각도를 넘지 않는다', () => {
    expect(peak(500).most).toBeLessThanOrEqual((config.shake.maxDeg * Math.PI) / 180);
  });
});

describe('설정 저장', () => {
  const load = (options: unknown) =>
    new SaveStore(() => ({ getItem: () => JSON.stringify({ options }) }) as unknown as Storage).options;

  it('숫자 설정도 되살리고, 범위를 벗어나거나 종류가 다르면 버린다', () => {
    expect(load({ volume: 0.3, fov: 100, shake: false })).toEqual({ volume: 0.3, fov: 100, shake: false });
    expect(load({ volume: 50, fov: 'x', sensitivity: -1, shake: 1 })).toEqual({});
  });

  it('그래픽 품질은 정해진 세 가지만 되살린다', () => {
    for (const quality of ['low', 'normal', 'high']) expect(load({ quality })).toEqual({ quality });
    for (const quality of ['ultra', '', 2, true, 'toString']) expect(load({ quality })).toEqual({});
  });

  it('기본값이 정해진 범위 안에 있다', () => {
    for (const [key, { min, max }] of Object.entries(optionRanges)) {
      const value = config.options[key as keyof typeof optionRanges];
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThanOrEqual(max);
    }
  });
});

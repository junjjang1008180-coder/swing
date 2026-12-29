import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { horizontalSpeed, vec3, type Vec3 } from '../src/physics/vec3';
import { wallRamp } from '../src/world/ramps';

const DT = 1 / config.physics.hz;
const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => ({ base: vec3(x, y, z), size: vec3(sx, sy, sz) });
let floor: CollisionWorld;
/** 앞면이 z=-20인 아주 높은 벽 */
let wall: CollisionWorld;
/** 앞면이 z=-10이고 높이가 50인 옥상 */
let roof: CollisionWorld;
beforeAll(async () => {
  floor = await CollisionWorld.create([box(0, -1, 0, 2000, 1, 2000)], config.player);
  wall = await CollisionWorld.create([box(0, 0, -21, 400, 300, 2)], config.player);
  roof = await CollisionWorld.create([box(0, 0, -60, 100, 50, 100)], config.player);
});

const spawn = (world: CollisionWorld, at: Vec3, velocity: Vec3) => {
  const player = new Player(world, config.player, { autoJump: false }, at);
  player.velocity = { ...velocity };
  return player;
};
const run = (player: Player, seconds: number, input: Partial<PlayerInput> = {}, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    player.step({ ...NO_INPUT, ...input }, DT);
    each?.();
  }
  return player;
};

describe('바닥에 닿은 뒤', () => {
  const land = (height: number, seconds: number, input: Partial<PlayerInput>) => {
    const player = spawn(floor, vec3(0, height, 0), vec3(0, 0, -30));
    while (!player.grounded) run(player, DT, input);
    run(player, seconds, input);
    return -player.velocity.z;
  };

  it('앞 키를 누르고 있으면 1초 뒤에도 속도가 대부분 남는다', () => {
    expect(land(2, 1, { forward: 1 })).toBeGreaterThan(21);
  });

  it('높은 곳에서 세게 떨어져도 10% 넘게 한 번에 잃지 않는다', () => {
    expect(land(50, 0.25, { forward: 1 })).toBeGreaterThan(23);
  });

  it('키를 놓아도 바로 멈추지 않고 미끄러진다', () => {
    expect(land(2, 0.5, {})).toBeGreaterThan(16);
  });

  it('뒤로 누르면 옥상에서 멈출 수 있게 빨리 줄어든다', () => {
    expect(land(2, 0.5, { forward: -1 })).toBeLessThan(8);
  });
});

describe('벽에 부딪히면', () => {
  /** 벽과 이루는 각도(도)로 30m/s로 날아가 부딪힌다. 90이면 정면이다. */
  const hit = (deg: number, fall = 3) => {
    const angle = (deg * Math.PI) / 180;
    const player = spawn(wall, vec3(0, 200, -19), vec3(30 * Math.cos(angle), fall, -30 * Math.sin(angle)));
    const before = player.velocity;
    while (player.velocity.z < before.z + 2) run(player, DT);
    return player;
  };

  it('비스듬하면 벽을 따라 속도가 대부분 이어진다', () => {
    expect(horizontalSpeed(hit(25).velocity)).toBeGreaterThan(28);
    expect(horizontalSpeed(hit(45).velocity)).toBeGreaterThan(27);
    expect(horizontalSpeed(hit(65).velocity)).toBeGreaterThan(20);
  });

  it('정면이면 남은 힘으로 벽을 타고 솟는다', () => {
    const player = hit(90);
    expect(player.velocity.y).toBeGreaterThan(8);
    expect(player.velocity.y).toBeLessThan(18);
  });

  it('빠르게 떨어지던 중이면 솟지는 않고 덜 떨어진다', () => {
    const player = hit(90, -25);
    expect(player.velocity.y).toBeLessThan(-5);
    expect(player.velocity.y).toBeGreaterThan(-20);
  });

  it('떨어지다가 벽을 타기 시작하면 떨어지던 속도도 벽을 따라 이어진다', () => {
    const player = spawn(wall, vec3(0, 200, -19), vec3(18, -20, -8));
    while (!player.wallNormal) run(player, DT, { forward: 1, yaw: -Math.PI / 2 });
    expect(player.velocity.x).toBeGreaterThan(25);
    const start = player.velocity.x;
    run(player, 1.4, { forward: 1, yaw: -Math.PI / 2 });
    expect(player.wallNormal).not.toBeNull();
    expect(player.velocity.x).toBeGreaterThan(start - 0.5);
  });

  it('키를 놓고 벽에 붙어 미끄러져도 앞으로 가던 속도가 줄지 않는다', () => {
    const player = spawn(wall, vec3(0, 250, -19.5), vec3(30, 0, -1));
    run(player, 0.2);
    const start = player.velocity.x;
    run(player, 1.5);
    expect(player.velocity.x).toBeGreaterThan(start - 0.3);
  });

  it('벽면 경사에 떨어지며 올라타면 떨어지던 속도도 앞으로 이어진다', async () => {
    const world = await CollisionWorld.create(wallRamp({ at: vec3(0, 20, 60) }, { length: 400, width: 6 }), config.player);
    const player = spawn(world, vec3(-2, 26, 55), vec3(0, -20, -28));
    run(player, 1, { forward: 1, right: 0.3 });
    expect(player.surfing).toBe(true);
    expect(-player.velocity.z).toBeGreaterThan(30);
    expect(-player.velocity.z).toBeLessThan(Math.hypot(20, 28) + 1);
  });

  it('부딪히기 전보다 빨라지지 않는다', () => {
    for (const deg of [10, 25, 45, 60, 75, 90]) {
      const { x, y, z } = hit(deg).velocity;
      expect(Math.hypot(x, y, z)).toBeLessThan(30.3);
    }
  });

  it('감는 로프가 벽으로 계속 당겨도 솟는 힘은 한 번만 받는다', () => {
    const player = spawn(wall, vec3(0, 100, -15), vec3(0, 0, -30));
    const input = { hooks: { left: true, right: false }, aim: { yaw: 0, pitch: 0 }, reel: true };
    run(player, 1.5, input);
    expect(player.position.y).toBeLessThan(108);
  });
});

describe('건물 옆 모서리에 몸이 걸리면', () => {
  /** 옥상 건물의 오른쪽 벽은 x=50이다. 몸이 건물과 over만큼 겹치게 날아간다. */
  const graze = (over: number) =>
    run(spawn(roof, vec3(50 + config.player.capsuleRadius - over, 20, -5), vec3(0, 0, -30)), 0.5);

  it.each([0.1, 0.3, 0.45])('%fm 겹쳐도 둥글게 비켜 지나간다', (over) => {
    const player = graze(over);
    expect(player.position.z).toBeLessThan(-17);
    expect(-player.velocity.z).toBeGreaterThan(26);
  });

  it('깊이 겹치면 벽에 부딪힌다', () => {
    expect(graze(3).position.z).toBeGreaterThan(-10);
  });
});

describe('옥상 모서리에 발이 걸리면', () => {
  const clip = (below: number, velocity = vec3(0, 0, -30)) => {
    const player = spawn(roof, vec3(0, 50 - below, -9.2), velocity);
    let slowest = Infinity;
    run(player, 0.4, { forward: 1 }, () => (slowest = Math.min(slowest, horizontalSpeed(player.velocity))));
    return { player, slowest };
  };

  it.each([0.1, 0.3, 0.6, 1])('%fm 낮아도 넘어가며 속도를 지킨다', (below) => {
    const { player, slowest } = clip(below);
    expect(player.position.y).toBeGreaterThanOrEqual(49.99);
    expect(player.position.z).toBeLessThan(-15);
    expect(slowest).toBeGreaterThan(25);
  });

  it('많이 낮으면 넘지 못한다', () => {
    expect(clip(12).player.position.z).toBeGreaterThan(-10);
  });

  it('화면은 한순간에 튀지 않고 부드럽게 올라간다', () => {
    const player = spawn(roof, vec3(0, 49.1, -9.2), vec3(0, 0, -30));
    let previous = player.interpolatedPosition(1);
    let jump = 0;
    run(player, 0.6, { forward: 1 }, () => {
      const now = player.interpolatedPosition(1);
      jump = Math.max(jump, Math.abs(now.y - previous.y));
      previous = now;
    });
    expect(jump).toBeLessThan(0.15);
    expect(player.interpolatedPosition(1).y).toBeCloseTo(player.position.y, 1);
  });
});

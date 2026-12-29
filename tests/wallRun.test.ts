import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { vec3, type Vec3 } from '../src/physics/vec3';

const DT = 1 / config.physics.hz;
/** 표면이 x=0이고 바깥이 -X인 긴 벽 */
const wall = { base: vec3(1, 0, 0), size: vec3(2, 60, 400) };
let world: CollisionWorld;
beforeAll(async () => {
  world = await CollisionWorld.create([wall], config.player);
});

const start = (velocity: Vec3) => {
  const player = new Player(world, config.player, { autoJump: false }, vec3(-0.6, 30, 0));
  player.velocity = velocity;
  return player;
};
const run = (player: Player, ticks: number, input: Partial<PlayerInput>) => {
  for (let i = 0; i < ticks; i++) player.step({ ...NO_INPUT, ...input }, DT);
};
const forward = { forward: 1 };

describe('벽 달리기', () => {
  it('벽을 따라 달리면 거의 떨어지지 않고 속도가 유지된다', () => {
    const player = start(vec3(4, 0, -15));
    run(player, 120, forward);
    expect(player.wallNormal).toEqual(vec3(-1, 0, 0));
    expect(player.position.y).toBeGreaterThan(26);
    // 벽에 닿기 전에 방향을 틀어, 벽 쪽으로 가던 속도의 일부가 앞으로 돌아온다.
    expect(-player.velocity.z).toBeGreaterThan(14.95);
    expect(-player.velocity.z).toBeLessThan(Math.hypot(4, 15));
  });

  it('정해진 시간이 지나면 떨어진다', () => {
    const player = start(vec3(4, 0, -15));
    run(player, Math.round((config.wall.maxTime + 0.2) / DT), forward);
    expect(player.wallNormal).toBeNull();
    const { y } = player.velocity;
    run(player, 30, forward);
    expect(player.velocity.y).toBeLessThan(y - config.player.gravity * 0.2);
  });

  it('이동 키를 놓거나 너무 느리거나 로프를 걸면 달리지 않는다', () => {
    const idle = start(vec3(4, 0, -15));
    run(idle, 30, {});
    expect(idle.wallNormal).toBeNull();
    const slow = start(vec3(4, 0, -1));
    run(slow, 10, forward);
    expect(slow.wallNormal).toBeNull();
    const roped = start(vec3(4, 0, -15));
    run(roped, 30, {
      ...forward,
      hooks: { left: true, right: false },
      aim: { yaw: -1, pitch: 0.5 },
    });
    expect(roped.ropes.left).not.toBeNull();
    expect(roped.wallNormal).toBeNull();
  });
});

describe('벽 점프', () => {
  it('벽에서 밀려나며 뜨고, 벽을 따라가던 속도는 유지한다', () => {
    const player = start(vec3(4, 0, -15));
    run(player, 30, forward);
    run(player, 1, { ...forward, jumpPressed: true });
    expect(player.velocity.x).toBeCloseTo(-config.wall.jumpOut, 1);
    expect(player.velocity.y).toBeGreaterThan(config.wall.jumpUp - 1);
    expect(-player.velocity.z).toBeGreaterThan(14.95);
  });

  it('같은 벽을 계속 차며 올라갈 수 없다', () => {
    const player = start(vec3(4, 0, -8));
    let highest = 0;
    for (let i = 0; i < 600; i++) {
      // 벽 쪽(+X)으로 되돌아오며 계속 점프를 누른다.
      run(player, 1, { right: 1, forward: 0.3, jumpPressed: i % 6 === 0 });
      highest = Math.max(highest, player.position.y);
    }
    // 벽 점프 한 번과 그 앞뒤의 더블점프 두 번까지만 오른다.
    const { doubleJumpSpeed, gravity } = config.player;
    expect(highest).toBeLessThan(35 + doubleJumpSpeed ** 2 / gravity);
    expect(player.position.y).toBeLessThan(highest - 5);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { Moments } from '../src/game/moments';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { horizontalSpeed, vec3, type Vec3 } from '../src/physics/vec3';
import { wallRamp } from '../src/world/ramps';

const DT = 1 / config.physics.hz;
const { runSpeed, jumpSpeed, doubleJumpSpeed, gravity } = config.player;
const floor = { base: vec3(0, -1, 0), size: vec3(2000, 1, 2000) };
let flat: CollisionWorld;
beforeAll(async () => {
  flat = await CollisionWorld.create([floor], config.player);
});

const run = (player: Player, ticks: number, input: Partial<PlayerInput> = {}) => {
  for (let i = 0; i < ticks; i++) player.step({ ...NO_INPUT, ...input }, DT);
};
const press = (player: Player, input: Partial<PlayerInput> = {}) => run(player, 1, { ...input, jumpPressed: true });
const spawn = (velocity: Vec3 = vec3(0, 0, 0), world = flat, at = vec3(0, 0.02, 0)) => {
  const player = new Player(world, config.player, { autoJump: false }, at);
  run(player, 5);
  player.velocity = velocity;
  return player;
};
const peak = (player: Player) => {
  let highest = player.position.y;
  while (player.velocity.y > 0) {
    run(player, 1);
    highest = Math.max(highest, player.position.y);
  }
  return highest;
};

describe('더블점프', () => {
  it('꼭대기에서 한 번 더 뛰면 두 번 뛴 만큼 올라가고, 수평 속도는 그대로다', () => {
    const player = spawn(vec3(0, 0, -15));
    press(player);
    const first = peak(player);
    expect(first).toBeCloseTo(jumpSpeed ** 2 / (2 * gravity), 1);
    press(player);
    expect(peak(player) - first).toBeCloseTo(doubleJumpSpeed ** 2 / (2 * gravity), 0);
    expect(horizontalSpeed(player.velocity)).toBeCloseTo(15, 3);
  });

  it('공중에서는 한 번만 되고, 땅을 밟으면 다시 된다', () => {
    const player = spawn();
    press(player);
    peak(player);
    press(player);
    peak(player);
    press(player);
    expect(player.velocity.y).toBeLessThan(0);
    while (!player.grounded) run(player, 1);
    run(player, 30);
    press(player);
    peak(player);
    press(player);
    expect(player.velocity.y).toBeGreaterThan(doubleJumpSpeed - 1);
  });

  it('빠르게 솟는 중에 누르면 느려지지 않는다', () => {
    const player = spawn();
    press(player);
    player.velocity = vec3(0, 25, 0);
    press(player);
    expect(player.velocity.y).toBeGreaterThan(24);
  });

  it('곧 착지할 때 누르면 더블점프가 아니라 버니합이 된다', () => {
    const player = spawn(vec3(0, 0, -15));
    press(player);
    while (player.velocity.y > 0 || player.position.y > 0.9) run(player, 1);
    press(player);
    expect(player.velocity.y).toBeLessThan(0);
    run(player, 14);
    expect(player.lastBhop?.count).toBe(1);
    expect(horizontalSpeed(player.velocity)).toBeCloseTo(15 + config.player.hopGain, 3);
  });

  it('뛸 때마다 알림이 한 번 온다', () => {
    const player = spawn();
    const moments = new Moments(player);
    press(player);
    peak(player);
    moments.step(NO_INPUT.hooks, DT);
    press(player);
    expect(moments.step(NO_INPUT.hooks, DT)).toEqual([{ kind: 'doubleJump' }]);
    run(player, 1);
    expect(moments.step(NO_INPUT.hooks, DT)).toEqual([]);
  });
});

describe('관성', () => {
  it('키를 놓으면 바로 서지 않고 몇 m 미끄러진 뒤 멈춘다', () => {
    const player = spawn(vec3(0, 0, -runSpeed));
    run(player, 24);
    expect(horizontalSpeed(player.velocity)).toBeGreaterThan(runSpeed * 0.4);
    run(player, 240);
    expect(horizontalSpeed(player.velocity)).toBe(0);
    expect(-player.position.z).toBeGreaterThan(2.5);
    expect(-player.position.z).toBeLessThan(6);
  });

  it('반대로 누르면 속도가 줄었다가 돌아선다', () => {
    const player = spawn(vec3(0, 0, -runSpeed));
    run(player, 12, { forward: -1 });
    expect(player.velocity.z).toBeLessThan(0);
    run(player, 120, { forward: -1 });
    expect(player.velocity.z).toBeCloseTo(runSpeed, 1);
  });

  it('달리기보다 빠르게 착지해도 앞으로 누르고 있으면 속도가 천천히 준다', () => {
    const held = spawn(vec3(0, 0, -25));
    run(held, 60, { forward: 1 });
    expect(horizontalSpeed(held.velocity)).toBeGreaterThan(14);
    const released = spawn(vec3(0, 0, -25));
    run(released, 60);
    expect(horizontalSpeed(released.velocity)).toBeLessThan(horizontalSpeed(held.velocity) - 4);
    run(held, 360, { forward: 1 });
    expect(horizontalSpeed(held.velocity)).toBeCloseTo(runSpeed, 1);
  });
});

describe('벽면 경사에서 버니합', () => {
  it('경사를 타며 빨라지고, 점프하면 속도를 지닌 채 버니합으로 이어진다', async () => {
    // 오른쪽 벽(x=0)에 기댄 경사를 -Z로 탄다.
    const world = await CollisionWorld.create(wallRamp({ at: vec3(0, 20, 60) }, { length: 120, width: 4 }), config.player);
    const player = new Player(world, config.player, { autoJump: false }, vec3(-2, 25.5, 55));
    player.velocity = vec3(0, 0, -12);
    const ride = { forward: 1, right: 0.3 };
    for (let i = 0; i < 120 && !player.surfing; i++) run(player, 1, ride);
    run(player, 60, ride);
    expect(player.surfing).toBe(true);
    const before = -player.velocity.z;
    expect(before).toBeGreaterThan(14);
    press(player, ride);
    expect(player.velocity.y).toBeGreaterThan(jumpSpeed - 1);
    expect(-player.velocity.z).toBeGreaterThan(before - 0.5);
    for (let i = 0; i < 240 && !player.surfing; i++) run(player, 1, ride);
    expect(player.surfing).toBe(true);
    run(player, 5, ride);
    press(player, ride);
    expect(player.lastBhop!.count).toBe(1);
    expect(player.lastBhop!.gain).toBeGreaterThan(0);
  });
});

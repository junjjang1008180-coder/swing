import { expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { horizontalSpeed, vec3 } from '../src/physics/vec3';
import { surfRamp } from '../src/world/ramps';

const DT = 1 / config.physics.hz;
const LENGTH = 80;

/** 폭 12m 서핑 경사의 옆면 위 2m에서 달리던 속도로 떨어뜨리고, 경사를 벗어날 때까지 간 거리를 잰다. */
async function ride(input: Partial<PlayerInput>, x = 3): Promise<{ distance: number; speed: number }> {
  const world = await CollisionWorld.create(
    surfRamp({ at: vec3(0, 20, 0) }, { length: LENGTH, width: 12, fall: 10 }),
    config.player,
  );
  const player = new Player(world, config.player, { autoJump: false }, vec3(x, 26, -2));
  player.velocity = vec3(0, 0, -config.player.runSpeed);
  while (-player.position.z < LENGTH) {
    const base = 20 + (10 * player.position.z) / LENGTH;
    if (player.position.y < base - 1) break;
    player.step({ ...NO_INPUT, ...input }, DT);
  }
  return { distance: -player.position.z, speed: horizontalSpeed(player.velocity) };
}

it('앞으로만 눌러도 서핑 경사를 끝까지 타고 속도가 크게 붙는다', async () => {
  for (const x of [3, -3]) {
    const { distance, speed } = await ride({ forward: 1 }, x);
    expect(distance).toBeGreaterThanOrEqual(LENGTH);
    expect(speed).toBeGreaterThan(config.player.runSpeed * 1.5);
  }
});

it('경사 쪽 키를 함께 눌러도 꼭대기를 넘어가지 않는다', async () => {
  expect((await ride({ forward: 1, right: -1 })).distance).toBeGreaterThanOrEqual(LENGTH);
});

it('바깥쪽 키를 누르면 미끄러져 내려온다', async () => {
  expect((await ride({ right: 1 })).distance).toBeLessThan(LENGTH * 0.6);
});

it.each([
  ['앞 키를 누르고', { forward: 1 }],
  ['키를 놓고', {}],
] as const)('%s 면에 붙으면 3초 동안 거의 내려가지 않는다', async (_name, input) => {
  const ramp = surfRamp({ at: vec3(0, 20, 0) }, { length: 400, width: 12, fall: 0 });
  const world = await CollisionWorld.create(ramp, config.player);
  const player = new Player(world, config.player, { autoJump: false }, vec3(3, 26, -2));
  player.velocity = vec3(0, 0, -20);
  while (!player.surfing) player.step({ ...NO_INPUT, ...input }, DT);
  for (let i = 0; i < 60; i++) player.step({ ...NO_INPUT, ...input }, DT);
  const { y } = player.position;
  for (let i = 0; i < 360; i++) player.step({ ...NO_INPUT, ...input }, DT);
  expect(player.surfing).toBe(true);
  expect(y - player.position.y).toBeLessThan(0.5);
  expect(-player.velocity.z).toBeGreaterThan(19);
});

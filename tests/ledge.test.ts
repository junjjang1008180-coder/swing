import { expect, it } from 'vitest';
import { config } from '../src/config';
import { Session } from '../src/game/session';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player } from '../src/physics/player';
import { vec3 } from '../src/physics/vec3';
import type { BoxShape, Scene } from '../src/world/shapes';

const box = (x: number, y: number, size: number, height: number, extra: Partial<BoxShape> = {}): BoxShape => ({
  base: vec3(x, y, 0),
  size: vec3(size, height, size),
  ...extra,
});

it('빌딩 중간의 턱에 내려섰다가 떨어지면 턱이 아니라 마지막 옥상에서 부활한다', async () => {
  const shapes = [
    box(0, -1, 200, 1, { road: true }),
    box(0, 0, 20, 30, { look: 'tower' }),
    box(50, 0, 30, 20, { look: 'podium' }),
  ];
  const scene: Scene = { shapes, spawn: vec3(0, 30.05, 0) };
  const world = await CollisionWorld.create(shapes, config.player);
  const player = new Player(world, config.player, { autoJump: false }, scene.spawn);
  const session = new Session(scene, player);
  const wait = () => {
    for (let i = 0; i < 480; i++) session.step(NO_INPUT, 1 / 120);
  };
  wait();
  player.teleport(vec3(50, 20.05, 0));
  for (let i = 0; i < 60; i++) session.step(NO_INPUT, 1 / 120);
  expect(player.grounded).toBe(true);
  player.teleport(vec3(25, 5, 0));
  wait();
  expect(player.position.x).toBeCloseTo(0, 0);
  expect(player.position.y).toBeCloseTo(30, 0);
});

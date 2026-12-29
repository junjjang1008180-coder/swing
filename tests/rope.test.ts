import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { Controls } from '../src/input/controls';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { findHook } from '../src/physics/hookAim';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { addScaled, length, vec3, type Vec3 } from '../src/physics/vec3';
import { ropePractice } from '../src/world/ropePractice';
import type { Shape } from '../src/world/shapes';

const DT = 1 / config.physics.hz;
const HALF = config.player.capsuleHeight / 2;
const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number): Shape => ({
  base: vec3(x, y, z),
  size: vec3(sx, sy, sz),
});
const LEFT = { left: true, right: false };
const RIGHT = { left: false, right: true };
const BOTH = { left: true, right: true };

/** 높이 100m에 떠 있는 판과 좌우 벽. 바닥이 없어 자유롭게 흔들린다. */
const ceiling = box(0, 100, 0, 200, 1, 200);
let open: CollisionWorld;
beforeAll(async () => {
  open = await CollisionWorld.create([ceiling], config.player);
});

const spawn = (world: CollisionWorld, at: Vec3, velocity = vec3(0, 0, 0)) => {
  const player = new Player(world, config.player, { autoJump: false }, at);
  player.velocity = { ...velocity };
  return player;
};
const step = (player: Player, input: Partial<PlayerInput>) =>
  player.step({ ...NO_INPUT, ...input }, DT);
const centerOf = (player: Player) => addScaled(player.position, vec3(0, 1, 0), HALF);
const speedOf = (player: Player) => length(player.velocity);
const energyOf = (player: Player) =>
  speedOf(player) ** 2 / 2 + config.player.gravity * player.position.y;
const isFinite = (v: Vec3) => [v.x, v.y, v.z].every(Number.isFinite);
const up = (deg: number, yaw = 0) => ({ yaw, pitch: (deg * Math.PI) / 180 });

describe('갈고리 조준', () => {
  const eye = vec3(0, 5, 0);
  it('화면 중앙의 60m 안에 있는 면에만 걸린다', async () => {
    const near = await CollisionWorld.create([box(0, 0, -60, 200, 20, 2)], config.player);
    const far = await CollisionWorld.create([box(0, 0, -62, 200, 20, 2)], config.player);
    const hit = findHook(near, eye, 0, 0, 'left', config.rope);
    expect(hit?.assisted).toBe(false);
    expect(hit?.point.z).toBeCloseTo(-59, 2);
    expect(findHook(far, eye, 0, 0, 'left', config.rope)).toBeNull();
  });

  it('빗나가면 해당 손 쪽 15도 안에서만 찾는다', async () => {
    const at = (deg: number) =>
      CollisionWorld.create(
        [box(Math.tan((deg * Math.PI) / 180) * 30 + 5, 0, -30, 10, 20, 0.5)],
        config.player,
      );
    const inside = await at(10);
    expect(findHook(inside, eye, 0, 0, 'right', config.rope)?.assisted).toBe(true);
    expect(findHook(inside, eye, 0, 0, 'left', config.rope)).toBeNull();
    expect(findHook(await at(18), eye, 0, 0, 'right', config.rope)).toBeNull();
  });
});

describe('한쪽 로프', () => {
  it.each([5, 20, 40])('시작 속도 %im/s로 흔들려도 길이를 넘지 않고 에너지가 늘지 않는다', (speed) => {
    const player = spawn(open, vec3(0, 60, 0), vec3(0, 0, -speed));
    step(player, { hooks: LEFT, aim: up(60) });
    const rope = player.ropes.left!;
    const start = rope.distanceTo(vec3(0, 60 + HALF, 0));
    const { maxStretch } = config.rope;
    let highest = energyOf(player);
    const initial = highest;
    for (let i = 0; i < 2400; i++) {
      step(player, { hooks: LEFT });
      // 팽팽해질 때 잠깐 늘어났다가 3초 안에 원래 길이로 돌아온다.
      const longest = i < 360 ? start + maxStretch : start;
      expect(rope.distanceTo(centerOf(player))).toBeLessThanOrEqual(longest + 0.001);
      highest = Math.max(highest, energyOf(player));
    }
    expect(rope.length).toBeCloseTo(start, 9);
    expect(highest - initial).toBeLessThan(0.05);
  });

  it('20초 동안 흔들려도 속도를 거의 잃지 않는다', () => {
    const player = spawn(open, vec3(0, 60, 0), vec3(0, 0, -20));
    step(player, { hooks: LEFT, aim: up(89) });
    const initial = energyOf(player);
    for (let i = 0; i < 2400; i++) step(player, { hooks: LEFT });
    expect(initial - energyOf(player)).toBeLessThan(2);
  });

  it('느슨할 때는 힘이 없다', () => {
    const roped = spawn(open, vec3(0, 60, 0), vec3(3, 10, 0));
    const free = spawn(open, vec3(0, 60, 0), vec3(3, 10, 0));
    for (let i = 0; i < 60; i++) {
      step(roped, { hooks: LEFT, aim: up(89) });
      step(free, {});
    }
    expect(roped.ropes.left?.taut).toBe(false);
    expect(roped.velocity).toEqual(free.velocity);
  });

  it('놓은 순간 속도가 바뀌지 않는다', () => {
    const player = spawn(open, vec3(0, 60, 0), vec3(0, 0, -30));
    for (let i = 0; i < 90; i++) step(player, { hooks: LEFT, aim: up(80) });
    expect(player.ropes.left?.taut).toBe(true);
    const before = { ...player.velocity };
    step(player, {});
    expect(player.ropes.left).toBeNull();
    // 그 스텝의 중력과 공기 저항만 더해진다.
    const drag = (config.player.dragFall + config.player.dragForward) * speedOf(player) ** 2 * DT;
    expect(player.velocity.x).toBeCloseTo(before.x, 9);
    expect(Math.abs(player.velocity.y - (before.y - config.player.gravity * DT))).toBeLessThan(drag);
    expect(Math.abs(player.velocity.z - before.z)).toBeLessThan(drag);
  });

  it('머리 위에 걸고 감으면 40m를 2초 남짓에 끌려 올라간다', () => {
    const player = spawn(open, vec3(0, 40, 0));
    step(player, { hooks: LEFT, aim: up(89) });
    const from = player.position.y;
    let seconds = 0;
    while (player.position.y < from + 40 && seconds < 5) {
      step(player, { hooks: LEFT, aim: up(89), reel: true });
      seconds += DT;
    }
    expect(seconds).toBeLessThan(2.3);
  });

  it('감으면 빨라지고, 최소 길이에서 멈춘다', () => {
    const still = spawn(open, vec3(0, 60, 0), vec3(0, 0, -15));
    const reeled = spawn(open, vec3(0, 60, 0), vec3(0, 0, -15));
    for (let i = 0; i < 120; i++) {
      step(still, { hooks: LEFT, aim: up(80) });
      step(reeled, { hooks: LEFT, aim: up(80), reel: true });
    }
    expect(energyOf(reeled)).toBeGreaterThan(energyOf(still) + 100);
    for (let i = 0; i < 1200; i++) step(reeled, { hooks: LEFT, reel: true });
    expect(reeled.ropes.left!.length).toBeCloseTo(config.rope.minLength, 5);
    expect(isFinite(reeled.position)).toBe(true);
  });
});

describe('양쪽 로프', () => {
  const walls = [box(-20, 0, 0, 2, 100, 200), box(20, 0, 0, 2, 100, 200)];
  const aimBoth = (player: Player, pitch = 40) => {
    step(player, { hooks: LEFT, aim: up(pitch, Math.PI / 2) });
    step(player, { hooks: BOTH, aim: up(pitch, -Math.PI / 2) });
  };

  it.each([
    ['그냥 매달려', false],
    ['계속 감아', true],
  ])('%s도 NaN이 되거나 튀지 않는다', async (_name, reel) => {
    const world = await CollisionWorld.create(walls, config.player);
    for (const pitch of [0, 20, 50]) {
      const player = spawn(world, vec3(3, 40, 0), vec3(4, 0, -25));
      aimBoth(player, pitch);
      expect(player.ropes.left && player.ropes.right).toBeTruthy();
      let previous = player.position;
      let energy = energyOf(player);
      for (let i = 0; i < 1800; i++) {
        step(player, { hooks: BOTH, reel });
        expect(isFinite(player.position) && isFinite(player.velocity)).toBe(true);
        const moved = length(addScaled(player.position, previous, -1));
        // 한 스텝에 최대 속도로 가고 로프에 끌린 거리를 넘지 않는다.
        expect(moved).toBeLessThan((config.player.maxSpeed + (reel ? config.rope.reelSpeed : 0)) * DT);
        if (!reel) {
          expect(energyOf(player)).toBeLessThan(energy + 0.05);
          energy = Math.min(energy, energyOf(player));
          for (const rope of [player.ropes.left!, player.ropes.right!]) {
            expect(rope.distanceTo(centerOf(player))).toBeLessThan(rope.length + 0.02);
          }
        }
        previous = player.position;
      }
      if (reel) expect(speedOf(player)).toBeLessThan(5);
    }
  });
});

describe('건물과 로프', () => {
  it('벽 쪽으로 감아도 건물 안으로 들어가지 않는다', async () => {
    const world = await CollisionWorld.create(
      [box(0, 0, -30, 40, 60, 20), box(0, -1, 0, 200, 1, 200)],
      config.player,
    );
    for (const pitch of [-20, 0, 20, 50]) {
      const player = spawn(world, vec3(0, 25, 0), vec3(5, 0, 0));
      for (let i = 0; i < 900; i++) {
        step(player, { hooks: BOTH, aim: up(pitch), reel: true, forward: 1 });
        expect(player.position.z).toBeGreaterThan(-20 + config.player.capsuleRadius - 0.001);
        expect(player.position.y).toBeGreaterThan(-0.001);
      }
      expect(player.ropes.left).not.toBeNull();
    }
  });

  it('처마에 막힌 채 계속 감았다가 벗어나도 순간 이동하지 않는다', async () => {
    const world = await CollisionWorld.create(
      [box(0, 50, 0, 40, 1, 40), box(0, 20, 0, 12, 1, 12)],
      config.player,
    );
    // 판 옆에서 위 천장에 건 뒤, 가운데 판 밑으로 들어가 감는다.
    const player = spawn(world, vec3(0, 10, 9), vec3(0, 0, 0));
    step(player, { hooks: LEFT, aim: up(89) });
    player.velocity = vec3(0, 0, -12);
    let previous = player.position;
    for (let i = 0; i < 900; i++) {
      step(player, { hooks: LEFT, reel: i > 60, forward: -1 });
      const moved = length(addScaled(player.position, previous, -1));
      expect(moved).toBeLessThan((config.player.maxSpeed + config.rope.reelSpeed) * DT);
      previous = player.position;
    }
  });

  it('땅에 선 채 감으면 끌려 올라간다', async () => {
    const world = await CollisionWorld.create(
      [box(0, -1, 0, 100, 1, 100), box(0, 40, 0, 100, 1, 100)],
      config.player,
    );
    const player = spawn(world, vec3(0, 0.02, 0));
    for (let i = 0; i < 30; i++) step(player, {});
    expect(player.grounded).toBe(true);
    for (let i = 0; i < 120; i++) step(player, { hooks: RIGHT, aim: up(85), reel: true });
    expect(player.grounded).toBe(false);
    expect(player.position.y).toBeGreaterThan(5);
  });
});

it('마우스 버튼과 Q/E가 같은 갈고리로 작동하고, 끄면 모두 풀린다', () => {
  const target = new EventTarget();
  const controls = new Controls(target);
  const send = (type: string, props: object) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));

  send('mousedown', { button: 0 });
  expect(controls.hooks).toEqual({ left: false, right: false });
  controls.setEnabled(true);
  send('mousedown', { button: 0 });
  send('keydown', { code: 'KeyE' });
  send('keydown', { code: 'ShiftLeft' });
  expect(controls.hooks).toEqual({ left: true, right: true });
  expect(controls.reel).toBe(true);
  send('mouseup', { button: 0 });
  send('keyup', { code: 'KeyE' });
  expect(controls.hooks).toEqual({ left: false, right: false });
  send('mousedown', { button: 2 });
  send('keydown', { code: 'KeyQ' });
  expect(controls.hooks).toEqual({ left: true, right: true });
  controls.setEnabled(false);
  expect(controls.hooks).toEqual({ left: false, right: false });
  expect(controls.reel).toBe(false);
});

it('로프 연습장 건물은 10개이고 높이가 30~60m다', () => {
  const heights = ropePractice.shapes.flatMap((s) => ('size' in s && s.base.y === 0 ? s.size.y : []));
  expect(heights).toHaveLength(10);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(30);
  expect(Math.max(...heights)).toBeLessThanOrEqual(60);
});

it('양손을 번갈아 걸고 감으면 땅에 닿지 않고 연습장을 건너갈 수 있다', async () => {
  const world = await CollisionWorld.create(ropePractice.shapes, config.player);
  const player = spawn(world, ropePractice.spawn);
  let hand: 'left' | 'right' = 'left';
  let held = 0;
  let lowest = Infinity;
  for (let i = 0; i < 2400 && player.position.z > -110; i++) {
    const rope = player.ropes[hand];
    // 걸린 지점을 지나며 올라가거나 로프가 짧아지면 놓는다.
    const passed =
      rope &&
      ((held > 40 && player.velocity.y > 4 && player.position.z < rope.anchor.z + 2) ||
        rope.length < 18);
    const missed = held > 25 && !rope;
    const hold = player.position.z < 87 && !passed && !missed && held <= 200;
    if (!hold && held > 0) hand = hand === 'left' ? 'right' : 'left';
    held = hold ? held + 1 : 0;
    step(player, {
      forward: 1,
      hooks: { left: hold && hand === 'left', right: hold && hand === 'right' },
      aim: { yaw: hand === 'left' ? 0.45 : -0.45, pitch: 0.6 },
      reel: player.velocity.y > -5,
    });
    lowest = Math.min(lowest, player.position.y);
  }
  expect(player.position.z).toBeLessThanOrEqual(-110);
  expect(lowest).toBeGreaterThan(1);
});

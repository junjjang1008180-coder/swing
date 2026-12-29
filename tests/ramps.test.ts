import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { addScaled, length, vec3, type Vec3 } from '../src/physics/vec3';
import { rampPractice } from '../src/world/rampPractice';
import { gentleRamp, launchRamp, surfRamp, wallCorner, wallRamp } from '../src/world/ramps';
import { rampFaces, type Shape } from '../src/world/shapes';

const DT = 1 / config.physics.hz;
const IDLE = NO_INPUT;
const floor: Shape = { base: vec3(0, -1, 0), size: vec3(400, 1, 400) };
const origin = { at: vec3(0, 0, 0) };

async function playerIn(shapes: readonly Shape[], at: Vec3, velocity = vec3(0, 0, 0)) {
  const world = await CollisionWorld.create(shapes, config.player);
  const player = new Player(world, config.player, { autoJump: false }, at);
  player.velocity = { ...velocity };
  return player;
}

function run(
  player: Player,
  ticks: number,
  input: Partial<PlayerInput> = {},
  each: (player: Player, tick: number) => void = () => {},
) {
  for (let i = 0; i < ticks; i++) {
    player.step({ ...IDLE, ...input }, DT);
    each(player, i);
  }
}

const speedOf = (player: Player) => length(player.velocity);

describe('경사로 모양', () => {
  it.each([
    ['완만한 경사', gentleRamp(origin, { length: 60, width: 60 }), 20],
    ['서핑 경사', surfRamp(origin, { length: 60, width: 12 }), 50],
    ['벽면 경사', wallRamp(origin, { length: 60, width: 5 }), 60],
    ['각도를 바꾼 서핑 경사', surfRamp(origin, { length: 10, width: 8, angleDeg: 55 }), 55],
  ])('%s의 각도가 맞고 한 조각이 25m를 넘지 않는다', (_name, pieces, angle) => {
    for (const piece of pieces) {
      const slopes = rampFaces(piece)
        .map(({ normal }) => (Math.acos(normal.y) * 180) / Math.PI)
        .filter((deg) => deg > 1 && deg < 89);
      expect(slopes.length).toBeGreaterThan(0);
      for (const deg of slopes) expect(deg).toBeCloseTo(angle, 3);
      const xs = piece.sections.flat().map((p) => p.x);
      const zs = piece.sections.flat().map((p) => p.z);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(25.001);
      expect(Math.max(...zs) - Math.min(...zs)).toBeLessThanOrEqual(25.001);
    }
  });
});

describe('완만한 경사 20도', () => {
  const ramp = [floor, ...gentleRamp(origin, { length: 40, width: 10 })];
  const onRamp = (forward: number) => vec3(0, forward * Math.tan(Math.PI / 9) + 0.1, -forward);

  it('가만히 서 있을 수 있다', async () => {
    const player = await playerIn(ramp, onRamp(20));
    run(player, 120);
    const before = player.position;
    run(player, 240);
    expect(player.grounded).toBe(true);
    expect(length(addScaled(player.position, before, -1))).toBeLessThan(0.001);
  });

  it('올라갈 때는 달리기 속도, 내려갈 때는 더 빨라진다', async () => {
    const up = await playerIn(ramp, onRamp(5));
    run(up, 240, { forward: 1 });
    expect(speedOf(up)).toBeGreaterThan(config.player.runSpeed * 0.98);
    expect(speedOf(up)).toBeLessThan(config.player.runSpeed * 1.02);
    const down = await playerIn(ramp, onRamp(35));
    run(down, 240, { forward: -1 });
    expect(speedOf(down)).toBeGreaterThan(14);
  });

  it('달리는 속도로 평지와 경사를 오가도 바닥에서 뜨지 않는다', async () => {
    const top = 10 * Math.tan(Math.PI / 9);
    const player = await playerIn(
      [
        floor,
        ...gentleRamp(origin, { length: 10, width: 10 }),
        { base: vec3(0, 0, -15), size: vec3(10, top, 10) },
        ...gentleRamp({ at: vec3(0, 0, -30), yaw: Math.PI }, { length: 10, width: 10 }),
      ],
      vec3(0, 0.02, 5),
    );
    run(player, 30);
    let airborne = 0;
    let highest = 0;
    run(player, 600, { forward: 1 }, (p) => {
      if (p.position.z > -20 && !p.grounded) airborne++;
      highest = Math.max(highest, p.position.y);
    });
    expect(airborne).toBe(0);
    expect(highest).toBeCloseTo(top, 1);
    expect(player.position.z).toBeLessThan(-30);
  });
});

describe('서핑 경사 50도', () => {
  const ramp = surfRamp({ at: vec3(0, 0, 100) }, { length: 200, width: 40 });

  it('바깥쪽을 누르면 서지 못하고 미끄러지며 빨라진다', async () => {
    const player = await playerIn(ramp, vec3(4, 20, 0));
    run(player, 60, { right: 1 });
    const early = speedOf(player);
    run(player, 30, { right: 1 }, (p) => expect(p.grounded).toBe(false));
    expect(speedOf(player)).toBeGreaterThan(early + 3);
    expect(player.velocity.y).toBeLessThan(0);
  });

  it.each([
    ['오른쪽 면에서 A', 1],
    ['왼쪽 면에서 D', -1],
  ])('%s를 누르면 떨어지지 않고 버틴다', async (_name, side) => {
    const player = await playerIn(ramp, vec3(side * 10, 12.6, 90), vec3(0, 0, -20));
    run(player, 30, { right: -side });
    const y = player.position.y;
    run(player, 240, { right: -side });
    expect(player.position.y).toBeGreaterThan(y - 0.5);
    expect(-player.velocity.z).toBeGreaterThan(19);
  });

  it('조각 이음새에서 속도가 떨어지거나 튀지 않는다', async () => {
    const player = await playerIn(ramp, vec3(10, 12.6, 90), vec3(0, 0, -30));
    run(player, 30, { right: -1 });
    let previous = speedOf(player);
    run(player, 600, { right: -1 }, (p) => {
      if (p.position.z < -95) return;
      expect(speedOf(p)).toBeGreaterThan(previous * 0.998);
      expect(Math.abs(p.velocity.y)).toBeLessThan(1.5);
      previous = speedOf(p);
    });
    expect(player.position.z).toBeLessThan(-30);
  });
});

describe('점프대', () => {
  it.each([config.player.runSpeed, 25, 45])('%im/s로 달려 올라가면 속도의 95퍼센트 넘게 유지하며 떠오른다', async (speed) => {
    const player = await playerIn(
      [floor, ...launchRamp(origin, { length: 14, width: 10 })],
      vec3(0, 0.02, 1),
      vec3(0, 0, -speed),
    );
    let launch: Vec3 | null = null;
    let previous = speed;
    run(player, 240, { forward: 1 }, (p) => {
      if (launch || p.position.z > 0) return;
      if (p.position.z < -14) launch = { ...p.velocity };
      else expect(speedOf(p)).toBeGreaterThan(previous * 0.95);
      previous = speedOf(p);
    });
    expect(launch).not.toBeNull();
    expect(launch!.y).toBeGreaterThan(speed * 0.45);
    expect(length(launch!)).toBeGreaterThan(speed * 0.95);
  });
});

it('벽면 경사로 90도 코너를 돌 수 있고 이음새마다 5% 넘게 느려지지 않는다', async () => {
  const player = await playerIn(
    [
      ...wallRamp({ at: vec3(0, 0, 24) }, { length: 24, width: 6 }),
      ...wallCorner(origin, { width: 6, radius: 18 }),
      ...wallRamp({ at: vec3(-18, 0, -18), yaw: Math.PI / 2 }, { length: 24, width: 6 }),
    ],
    vec3(-3, 6, 22),
    vec3(0, 0, -20),
  );
  let previous = speedOf(player);
  let turned = false;
  for (let i = 0; i < 600 && !turned; i++) {
    // 진행 방향을 바라보며, 너무 높지 않을 때만 벽 쪽(D)을 누른다.
    const yaw = Math.atan2(-player.velocity.x, -player.velocity.z);
    run(player, 1, { right: player.position.y < 5 ? 1 : 0, yaw });
    if (i > 12) expect(speedOf(player)).toBeGreaterThan(previous * 0.95);
    previous = speedOf(player);
    turned = player.position.x < -22;
  }
  expect(turned).toBe(true);
  expect(player.position.y).toBeGreaterThan(0);
  expect(player.velocity.x).toBeLessThan(-10);
  expect(previous).toBeGreaterThan(15);
});

describe('경사로 연습장', () => {
  it('시작 지점에서 출발 단까지 걸어 올라갈 수 있다', async () => {
    const player = await playerIn(rampPractice.shapes, rampPractice.spawn);
    let reached = false;
    run(player, 1500, { forward: 1 }, (p) => {
      reached ||= p.grounded && Math.abs(p.position.y - 16) < 0.1;
    });
    expect(reached).toBe(true);
  });

  it('벽면 경사를 타고 왼쪽 코너를 돌 수 있다', async () => {
    const player = await playerIn(rampPractice.shapes, vec3(-13, 16.02, 36), vec3(0, 0, -8));
    run(player, 60, { forward: 1 });
    let furthest = 0;
    for (let i = 0; i < 900; i++) {
      // 경사가 이어지는 방향을 바라본다. 코너의 중심은 (-28, 8)이다.
      const { x, y, z } = player.position;
      const yaw = z > 8 ? 0 : Math.min(Math.PI / 2, Math.atan2(8 - z, Math.max(0, x + 28)));
      run(player, 1, { right: y < 12 ? 1 : 0, yaw });
      if (y > 2) furthest = Math.min(furthest, x);
    }
    // 코너는 x=-28에서 끝난다.
    expect(furthest).toBeLessThan(-35);
  });

  it('서핑 경사 두 개를 이어 탈 수 있다', async () => {
    const player = await playerIn(rampPractice.shapes, vec3(28.5, 16.02, 36), vec3(0, 0, -8));
    let furthest = 0;
    run(player, 60, { forward: 1 });
    run(player, 900, { right: -1 }, (p) => {
      if (p.position.y > 1) furthest = Math.min(furthest, p.position.z);
    });
    expect(furthest).toBeLessThan(-50);
  });
});

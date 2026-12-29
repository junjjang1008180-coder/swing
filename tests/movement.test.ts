import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { horizontalSpeed, vec3, type Vec3 } from '../src/physics/vec3';
import type { BoxShape } from '../src/world/shapes';

const RUN = config.player.runSpeed;
const DT = 1 / config.physics.hz;
const WINDOW = Math.round(config.player.bhopWindow / DT);
const IDLE = NO_INPUT;
const floor: BoxShape = { base: vec3(0, -1, 0), size: vec3(2000, 1, 2000) };
const box = (x: number, z: number, sx: number, sz: number): BoxShape => ({
  base: vec3(x, 0, z),
  size: vec3(sx, 20, sz),
});

let flat: CollisionWorld;
beforeAll(async () => {
  flat = await CollisionWorld.create([floor], config.player);
});

function spawn(world: CollisionWorld, velocity: Vec3 = vec3(0, 0, 0), options = { autoJump: false }) {
  const player = new Player(world, config.player, options, vec3(0, 0.02, 0));
  run(player, 5);
  expect(player.grounded).toBe(true);
  player.velocity = { ...velocity };
  return player;
}

function run(player: Player, ticks: number, input: Partial<PlayerInput> = {}) {
  for (let i = 0; i < ticks; i++) player.step({ ...IDLE, ...input }, DT);
}

function runUntilLanding(player: Player, input: Partial<PlayerInput> = {}): number {
  for (let ticks = 1; ticks < 1000; ticks++) {
    player.step({ ...IDLE, ...input }, DT);
    if (player.grounded) return ticks;
  }
  throw new Error('착지하지 않음');
}

const jump = (player: Player) => player.step({ ...IDLE, jumpPressed: true }, DT);
const speedOf = (player: Player) => horizontalSpeed(player.velocity);

describe('달리기와 점프', () => {
  it.each([
    ['앞', { forward: 1 }],
    ['대각선', { forward: 1, right: 1 }],
  ])('%s으로 달리는 최고 속도가 설정한 달리기 속도 근처다', (_name, input) => {
    const player = spawn(flat);
    run(player, 360, input);
    expect(speedOf(player)).toBeGreaterThan(RUN * 0.98);
    expect(speedOf(player)).toBeLessThan(RUN * 1.02);
  });

  it('땅에서 좌우로 돌며 달려도 달리기 속도를 넘지 않는다', () => {
    const player = spawn(flat);
    for (let i = 0; i < 600; i++) run(player, 1, { forward: 1, right: 1, yaw: -i * 0.02 });
    expect(speedOf(player)).toBeLessThan(RUN * 1.02);
  });

  it('W는 -Z, D는 +X로 움직인다', () => {
    const forward = spawn(flat);
    run(forward, 60, { forward: 1 });
    expect(forward.position.z).toBeLessThan(-1);
    const right = spawn(flat);
    run(right, 60, { right: 1 });
    expect(right.position.x).toBeGreaterThan(1);
  });

  it('입력을 놓으면 멈춘다', () => {
    const player = spawn(flat, vec3(8, 0, 0));
    run(player, 120);
    expect(speedOf(player)).toBe(0);
  });

  it('점프 높이가 설정한 점프 속도와 중력에 맞는다', () => {
    const player = spawn(flat);
    let highest = 0;
    jump(player);
    for (let i = 0; i < 160; i++) {
      run(player, 1);
      highest = Math.max(highest, player.position.y);
    }
    const { jumpSpeed, gravity } = config.player;
    expect(highest).toBeCloseTo(jumpSpeed ** 2 / (2 * gravity), 1);
  });
});

describe('버니합', () => {
  function airborneAt15() {
    const player = spawn(flat, vec3(0, 0, -15));
    jump(player);
    return player;
  }
  const airTicks = () => runUntilLanding(airborneAt15());

  it('착지 직전에 누르면 착지하자마자 점프하고 속도가 붙는다', () => {
    const player = airborneAt15();
    run(player, airTicks() - WINDOW + 1);
    jump(player);
    runUntilLanding(player);
    run(player, 1);
    expect(player.grounded).toBe(false);
    expect(player.velocity.y).toBeGreaterThan(8);
    expect(speedOf(player)).toBeCloseTo(15 + config.player.hopGain, 3);
    expect(player.lastBhop?.count).toBe(1);
    expect(player.lastBhop?.gain).toBeCloseTo(config.player.hopGain, 3);
  });

  it('너무 일찍 누르면 점프하지 않는다', () => {
    const player = airborneAt15();
    run(player, airTicks() - WINDOW - 5);
    jump(player);
    runUntilLanding(player);
    run(player, 5);
    expect(player.grounded).toBe(true);
  });

  it('착지 후 판정 시간 안에 점프하면 속도가 붙는다', () => {
    const player = airborneAt15();
    runUntilLanding(player);
    run(player, WINDOW);
    jump(player);
    expect(speedOf(player)).toBeCloseTo(15 + config.player.hopGain, 3);
    expect(player.lastBhop?.count).toBe(1);
  });

  it('판정 시간을 넘기면 속도가 줄고 성공으로 치지 않는다', () => {
    const player = airborneAt15();
    runUntilLanding(player);
    run(player, WINDOW * 2);
    jump(player);
    expect(speedOf(player)).toBeLessThan(14);
    expect(player.lastBhop).toBeNull();
  });

  it('착지 후 마찰이 없는 동안 땅에서 방향을 틀어도 빨라지지 않는다', () => {
    const player = airborneAt15();
    runUntilLanding(player);
    run(player, WINDOW, { right: 1 });
    expect(speedOf(player)).toBeLessThanOrEqual(15.001);
  });

  it('Space를 누르고 있으면 기본은 한 번만, 자동 점프를 켜면 반복해서 뛴다', () => {
    for (const autoJump of [false, true]) {
      const player = spawn(flat, vec3(0, 0, 0), { autoJump });
      player.step({ ...IDLE, jumpPressed: true, jumpHeld: true }, DT);
      runUntilLanding(player, { jumpHeld: true });
      run(player, 5, { jumpHeld: true });
      expect(player.grounded).toBe(!autoJump);
    }
  });
});

describe('공중 가속', () => {
  it.each([
    ['D와 오른쪽', 1],
    ['A와 왼쪽', -1],
  ])('%s 시선을 같이 돌리면 빨라진다', (_name, side) => {
    const player = spawn(flat, vec3(0, 0, -RUN));
    jump(player);
    // 초당 약 115도로 시선을 돌린다.
    for (let i = 0; i < 75; i++) run(player, 1, { right: side, yaw: -side * i * DT * 2 });
    expect(player.grounded).toBe(false);
    expect(speedOf(player)).toBeGreaterThan(RUN + 0.5);
  });

  it.each([
    ['옆 키만', 0],
    ['앞 키와 옆 키를 함께', 1],
  ])('%s 누르고 시선을 돌리며 버니합을 이으면 한 번에 2m/s 넘게 빨라진다', (_name, forward) => {
    const player = spawn(flat, vec3(0, 0, -RUN));
    const speeds: number[] = [];
    // 뛸 때마다 좌우를 바꾸며 초당 90도로 시선을 돌린다.
    let yaw = 0;
    let side = 1;
    jump(player);
    while (speeds.length < 4) {
      const landing = player.grounded;
      if (landing) {
        speeds.push(speedOf(player));
        side = -side;
      }
      yaw -= (side * (Math.PI / 2)) * DT;
      player.step({ ...IDLE, forward, right: side, yaw, jumpPressed: landing }, DT);
    }
    expect(speeds[0]!).toBeGreaterThan(RUN + 2);
    for (let i = 1; i < 3; i++) expect(speeds[i]!).toBeGreaterThan(speeds[i - 1]! + 2);
    expect(player.lastBhop!.gain).toBeGreaterThan(1.5);
  });

  it('W만 눌러도 버니합을 이을 때마다 빨라지고, 끝없이 빨라지지는 않는다', () => {
    const player = spawn(flat, vec3(0, 0, -RUN));
    const gains: number[] = [];
    let before = RUN;
    for (let i = 0; i < 9600; i++) {
      const landing = player.grounded;
      player.step({ ...IDLE, forward: 1, jumpPressed: landing }, DT);
      // 첫 점프는 이어 뛴 것이 아니다.
      if (landing && i > 0) {
        gains.push(speedOf(player) - before);
        before = speedOf(player);
      }
    }
    for (const gain of gains.slice(0, 5)) expect(gain).toBeGreaterThan(1);
    expect(before).toBeGreaterThan(20);
    expect(before).toBeLessThan(config.player.hopMaxSpeed + 0.1);
  });

  it('공중에 뜬 채 W만 누르면 달리기 속도를 넘지 않는다', () => {
    const player = spawn(flat, vec3(0, 0, -RUN));
    jump(player);
    runUntilLanding(player, { forward: 1 });
    expect(speedOf(player)).toBeLessThan(RUN * 1.02);
  });

  it('제자리에서 이어 뛰면 저절로 움직이지 않는다', () => {
    const player = spawn(flat);
    for (let i = 0; i < 600; i++) player.step({ ...IDLE, jumpPressed: player.grounded }, DT);
    expect(speedOf(player)).toBeLessThan(0.01);
  });
});

describe('벽 충돌', () => {
  const max = config.player.maxSpeed;

  it.each([0, 30, 60, 85])('최대 속도로 0.5m 벽에 %i도로 부딪혀도 뚫지 않는다', async (deg) => {
    const world = await CollisionWorld.create([floor, box(0, -10, 1000, 0.5)], config.player);
    const angle = (deg * Math.PI) / 180;
    // 시작 위치를 조금씩 바꿔 스텝 경계에서 새는 경우를 찾는다.
    for (let offset = 0; offset < 0.5; offset += 0.05) {
      const player = new Player(world, config.player, { autoJump: false }, vec3(0, 3, offset));
      player.velocity = vec3(Math.sin(angle) * max, 0, -Math.cos(angle) * max);
      for (let i = 0; i < 240; i++) {
        run(player, 1, { forward: 1 });
        expect(player.position.z).toBeGreaterThan(-9.75 + config.player.capsuleRadius - 0.001);
      }
    }
  });

  it('바닥과 나란히 달릴 때 바닥에 걸려 제자리에 멈추지 않는다', async () => {
    // 충돌 검사가 바닥을 앞을 막는 면으로 잘못 알려 주던 실제 위치다.
    const roof: BoxShape = { base: vec3(374, 134, -426), size: vec3(24, 14, 24) };
    const world = await CollisionWorld.create([roof], config.player);
    const start = vec3(365.3564826783586, 148.01, -417.4571285040025);
    for (let i = 0; i < 200; i++) {
      const at = vec3(start.x, start.y - 0.0001 * (i % 20), start.z + 0.013 * Math.floor(i / 20));
      const player = new Player(world, config.player, { autoJump: false }, at);
      player.velocity = vec3(8.488429883785201, 0, -7.789110688981049e-16);
      run(player, 30, { forward: 1, yaw: -Math.PI / 2 });
      expect(player.position.x).toBeGreaterThan(start.x + 1.5);
    }
  });

  it('비스듬히 부딪히면 벽을 따라가는 속도가 남는다', async () => {
    const world = await CollisionWorld.create([floor, box(0, -10, 1000, 0.5)], config.player);
    const player = spawn(world);
    // 벽을 45도로 바라보고 계속 달린다.
    run(player, 600, { forward: 1, yaw: -Math.PI / 4 });
    const x = player.position.x;
    run(player, 120, { forward: 1, yaw: -Math.PI / 4 });
    expect(player.position.x - x).toBeGreaterThan(5);
    // 벽에서 멀어지는 입력에는 바로 떨어진다.
    run(player, 60, { forward: -1 });
    expect(player.position.z).toBeGreaterThan(-8);
  });

  it('벽 두 개가 만나는 구석에서도 뚫거나 떨지 않는다', async () => {
    const world = await CollisionWorld.create(
      [floor, box(0, -10, 40, 0.5), box(10, 0, 0.5, 40)],
      config.player,
    );
    const player = spawn(world, vec3(42, 0, -42));
    run(player, 360, { forward: 1, yaw: -Math.PI / 4 });
    const before = player.position;
    run(player, 1, { forward: 1, yaw: -Math.PI / 4 });
    expect(player.position.x).toBeLessThan(9.35 + 0.001);
    expect(player.position.z).toBeGreaterThan(-9.35 - 0.001);
    expect(Math.hypot(player.position.x - before.x, player.position.z - before.z)).toBeLessThan(0.002);
  });

  it('바닥 상자의 이음새를 지나도 속도가 유지된다', async () => {
    const tiles = Array.from({ length: 20 }, (_, i) => ({
      base: vec3(0, -1, -i * 2),
      size: vec3(10, 1, 2),
    }));
    const world = await CollisionWorld.create(tiles, config.player);
    const player = spawn(world);
    run(player, 60, { forward: 1 });
    for (let i = 0; i < 300; i++) {
      run(player, 1, { forward: 1 });
      expect(speedOf(player)).toBeGreaterThan(RUN * 0.98);
    }
  });
});

it('아주 큰 바닥에서도 발밑 스윕이 빗나가지 않고 법선이 정확하다', () => {
  for (let i = 0; i < 1000; i++) {
    const center = vec3((i * 37.7) % 990, 0.91, -((i * 91.3) % 990));
    const hit = flat.sweep(center, vec3(0, -0.03, 0));
    expect(hit?.normal).toEqual(vec3(0, 1, 0));
    expect(hit!.fraction * 0.03).toBeCloseTo(0.01, 3);
  }
});

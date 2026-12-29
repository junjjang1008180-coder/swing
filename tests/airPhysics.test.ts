import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { horizontalSpeed, length, vec3, type Vec3 } from '../src/physics/vec3';

const DT = 1 / config.physics.hz;
const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => ({ base: vec3(x, y, z), size: vec3(sx, sy, sz) });
let empty: CollisionWorld;
let floor: CollisionWorld;
beforeAll(async () => {
  empty = await CollisionWorld.create([], config.player);
  floor = await CollisionWorld.create([box(0, -1, 0, 1000, 1, 1000)], config.player);
});
const spawn = (world: CollisionWorld, at: Vec3, velocity: Vec3) => {
  const player = new Player(world, config.player, { autoJump: false }, at);
  player.velocity = { ...velocity };
  return player;
};
const run = (player: Player, seconds: number, input: (i: number) => Partial<PlayerInput> = () => ({})) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) player.step({ ...NO_INPUT, ...input(i) }, DT);
  return player;
};
/** 북쪽(-Z)에서 왼쪽으로 돈 각도 */
const heading = ({ velocity: v }: Player) => (Math.atan2(-v.x, -v.z) * 180) / Math.PI;

describe('공중 조작', () => {
  it('앞으로 날면서 옆을 보면 그쪽으로 휘고, 속도는 줄지 않는다', () => {
    const player = run(spawn(empty, vec3(0, 0, 0), vec3(0, 0, -15)), 0.8, () => ({ forward: 1, yaw: Math.PI / 2 }));
    expect(heading(player)).toBeGreaterThan(60);
    expect(horizontalSpeed(player.velocity)).toBeGreaterThan(14.5);
  });

  it('시선을 돌리지 않고 옆 키만 눌러도 방향이 바뀐다', () => {
    const player = run(spawn(empty, vec3(0, 0, 0), vec3(0, 0, -15)), 0.5, () => ({ right: -1 }));
    expect(heading(player)).toBeGreaterThan(35);
  });

  it('제자리에서 뛴 뒤에도 앞으로 나아갈 수 있고, 달리기보다 빨라지지는 않는다', () => {
    const player = spawn(empty, vec3(0, 0, 0), vec3(0, 0, 0));
    run(player, 0.5, () => ({ forward: 1 }));
    expect(horizontalSpeed(player.velocity)).toBeGreaterThan(5);
    run(player, 2, () => ({ forward: 1 }));
    expect(horizontalSpeed(player.velocity)).toBeLessThan(config.player.runSpeed + 1);
  });

  it('다시 나타나 떨어지는 동안에는 앞 키를 누르고 있어도 옥상을 벗어나지 않고, 더블점프하면 다시 움직인다', () => {
    const player = spawn(empty, vec3(0, 0, 0), vec3(0, 0, -20));
    player.teleport(vec3(0, 100, 0));
    run(player, 2, () => ({ forward: 1 }));
    expect(Math.abs(player.position.z)).toBeLessThan(config.fall.edgeMargin);
    run(player, 0.5, (i) => ({ forward: 1, jumpPressed: i === 0 }));
    expect(horizontalSpeed(player.velocity)).toBeGreaterThan(5);
  });

  it('뒤로 누르면 공중에서 속도를 줄일 수 있다', () => {
    const player = run(spawn(empty, vec3(0, 0, 0), vec3(0, 0, -20)), 0.5, () => ({ forward: -1 }));
    expect(-player.velocity.z).toBeLessThan(14);
  });

  it('원심력처럼 빠를수록 크게 돈다', () => {
    const turn = (speed: number) =>
      heading(run(spawn(empty, vec3(0, 0, 0), vec3(0, 0, -speed)), 0.3, () => ({ forward: 1, yaw: Math.PI / 2 })));
    expect(turn(12)).toBeGreaterThan(turn(36) * 2);
  });

  it('옆 키와 함께 시선을 돌리는 버니합 가속은 그대로 속도가 붙는다', () => {
    const player = spawn(empty, vec3(0, 0, 0), vec3(0, 0, -12));
    run(player, 1, (i) => ({ right: -1, yaw: (i * DT * 150 * Math.PI) / 180 }));
    expect(horizontalSpeed(player.velocity)).toBeGreaterThan(13.5);
  });
});

describe('공기 저항', () => {
  it('떨어지는 속도가 점점 천천히 늘어 끝속도에 다가간다', () => {
    const player = spawn(empty, vec3(0, 0, 0), vec3(0, 0, 0));
    const gains = [1, 2, 3, 4].map(() => {
      const before = player.velocity.y;
      run(player, 1);
      return before - player.velocity.y;
    });
    expect(gains[0]).toBeGreaterThan(16);
    expect(gains[1]).toBeLessThan(gains[0]!);
    expect(gains[3]).toBeLessThan(gains[0]! * 0.4);
    run(player, 10);
    expect(length(player.velocity)).toBeLessThan(config.player.maxSpeed);
    expect(length(player.velocity)).toBeCloseTo(Math.sqrt(config.player.gravity / config.player.dragFall), 0);
  });

  it('앞으로 나는 속도는 조금만 준다', () => {
    const player = run(spawn(empty, vec3(0, 0, 0), vec3(0, 0, -25)), 1);
    expect(horizontalSpeed(player.velocity)).toBeGreaterThan(23.5);
    expect(horizontalSpeed(player.velocity)).toBeLessThan(25);
  });
});

describe('무거운 착지', () => {
  const land = (height: number, jump: boolean) => {
    const player = spawn(floor, vec3(0, height, 0), vec3(0, 0, -20));
    let before = 0;
    for (let i = 0; i < 6 / DT && !player.grounded; i++) {
      before = horizontalSpeed(player.velocity);
      run(player, DT);
    }
    run(player, config.player.bhopWindow + 0.05, (i) => ({ forward: 1, jumpPressed: jump && i === 2 }));
    return before - horizontalSpeed(player.velocity);
  };

  it('높은 곳에서 떨어지면 발밑의 마찰로 속도를 잃지만, 버니합으로 이으면 지킨다', () => {
    expect(land(40, false)).toBeGreaterThan(1.5);
    expect(land(40, true)).toBeLessThan(0.5);
  });

  it('보통 점프 높이에서는 거의 잃지 않는다', () => {
    expect(land(4, false)).toBeLessThan(2);
  });
});

describe('로프가 팽팽해질 때', () => {
  const LEFT = { left: true, right: false };
  it('갑자기 멈추지 않고 조금 풀리며 버틴 뒤, 다시 원래 길이로 돌아온다', async () => {
    const world = await CollisionWorld.create([box(0, 100, 0, 200, 1, 200)], config.player);
    const player = spawn(world, vec3(0, 80, 0), vec3(0, -20, 0));
    const hold = () => ({ hooks: LEFT, aim: { yaw: 0, pitch: Math.PI / 2 - 0.01 } });
    run(player, DT, hold);
    const start = player.ropes.left!.distanceTo(vec3(0, 80 + config.player.capsuleHeight / 2, 0));
    let hardest = 0;
    let longest = 0;
    let previous = player.velocity.y;
    for (let i = 0; i < 1 / DT; i++) {
      run(player, DT, hold);
      hardest = Math.max(hardest, (player.velocity.y - previous) / DT);
      previous = player.velocity.y;
      longest = Math.max(longest, player.ropes.left!.length);
    }
    // 한 스텝에 멈추면 2400m/s²가 넘는다.
    expect(hardest).toBeLessThan(250);
    expect(longest - start).toBeGreaterThan(0.8);
    expect(longest - start).toBeLessThan(config.rope.maxStretch + 0.2);
    run(player, 2, hold);
    expect(player.ropes.left!.length).toBeCloseTo(start, 5);
    expect(Math.abs(player.velocity.y)).toBeLessThan(0.5);
  });
});

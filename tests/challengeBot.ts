import { config } from '../src/config';
import { ChallengeMode } from '../src/game/challengeMode';
import { SaveStore } from '../src/game/saveStore';
import { Session } from '../src/game/session';
import type { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { addScaled, length, scale, vec3 } from '../src/physics/vec3';
import type { Challenge } from '../src/world/challenges';
import { city } from '../src/world/city';
import { gapBetween, topOf } from '../src/world/roofs';
import { isRamp, type BoxShape } from '../src/world/shapes';
import { clampOnto, mastOf, toward } from './roofBot';

const DT = 1 / config.physics.hz;

/** 도전의 옥상을 차례로 밟으며 처음부터 끝까지 쉬지 않고 달린다. */
export function playChallenge(world: CollisionWorld, challenge: Challenge, route: readonly BoxShape[]) {
  const player = new Player(world, config.player, { autoJump: false }, addScaled(challenge.points[0]!, vec3(0, 1, 0), 0.05));
  const session = new Session({ ...city, spawn: player.position }, player);
  const store = new SaveStore(() => {
    throw new Error('저장소 없음');
  });
  const mode = new ChallengeMode([challenge], store, ({ id }) => id);
  let target = 1;
  let from = route[0]!;
  let airTicks = 0;
  let released = false;
  /** 턱에서 바깥으로 뛰어나가는 중인지. 지붕에 가렸던 탑이 보이면 로프를 건다. */
  let escaping = false;
  let falls = 0;
  /** 옥상마다 건너는 데 실패한 횟수. 홀수 번째에는 달리면서 미리 로프를 걸고, 두 번 넘게 실패하면 벽을 타고 솟을 때 일찍 놓는다. */
  const missesAt = new Map<number, number>();
  const log: string[] = [];
  for (let i = 0; i < 240 / DT; i++) {
    const p = player.position;
    const landed = route.indexOf(player.ground as BoxShape);
    if (landed >= 0) {
      from = route[landed]!;
      target = landed + 1;
    } else if (player.ground && !isRamp(player.ground) && !player.ground.road) {
      from = player.ground;
    }
    const onLedge = landed < 0 && player.grounded && player.ground !== null && !isRamp(player.ground) && player.ground.look === 'podium';
    if (player.grounded) {
      airTicks = 0;
      released = false;
    } else airTicks++;

    const point = mode.run.active ? challenge.points[mode.run.next] : undefined;
    // 체크포인트가 지금 옥상에 있으면 먼저 들른다.
    const visiting =
      point !== undefined && player.grounded && Math.hypot(...offset(clampOnto(point, from, 0), point)) < 0.01;
    const to = route[Math.min(target, route.length - 1)]!;
    const edge = clampOnto(clampOnto(p, to, 1.5), from, 1);
    const goal = visiting ? point : clampOnto(edge, to, Math.min(3, to.size.x / 2, to.size.z / 2));
    let { yaw } = toward(p, goal);
    const blocking = mastOf(from);
    if (blocking && player.grounded) {
      // 옥상 한가운데의 탑을 돌아간다.
      const away = toward(p, blocking.base).yaw - yaw;
      const turn = Math.atan2(Math.sin(away), Math.cos(away));
      const near = Math.hypot(p.x - blocking.base.x, p.z - blocking.base.z);
      if (near < 6 && Math.abs(turn) < 0.7) yaw -= turn >= 0 ? 0.8 : -0.8;
    }
    const mast = mastOf(to);
    if (onLedge) escaping = true;
    else if (player.grounded) escaping = false;
    if (escaping && mast) {
      const eye = addScaled(p, vec3(0, 1, 0), config.player.eyeHeight);
      const top = vec3(mast.base.x, topOf(mast) - 1, mast.base.z);
      const line = addScaled(top, eye, -1);
      const far = length(line);
      const hit = world.raycast(eye, scale(line, 1 / far), far);
      if (player.grounded || (hit !== null && hit < far - 3)) yaw = toward(to.base, p).yaw;
      else escaping = false;
    }
    const misses = missesAt.get(target) ?? 0;
    const swing = mast && (gapBetween(from, to) > 9 || topOf(to) - topOf(from) > 1.5);
    const ahead = vec3(p.x - Math.sin(yaw) * 0.6, p.y + 1, p.z - Math.cos(yaw) * 0.6);
    // 건너는 중에 떨어지기 시작했는데 아직 다음 옥상 위가 아니면 한 번 더 뛴다.
    const isOver = (roof: BoxShape) => Math.hypot(...offset(clampOnto(p, roof, 0), p)) < 0.01;
    const short = airTicks > 0 && player.velocity.y < 0 && p.y < topOf(to) + 2.5 && !isOver(from) && !isOver(to);
    const input: Partial<PlayerInput> = {
      forward: 1,
      yaw,
      jumpPressed: short || onLedge || (i > 5 && player.grounded && world.raycast(ahead, vec3(0, -1, 0), 1.5) === null),
    };
    if (swing) {
      const over = clampOnto(p, to, 0.6);
      released ||= airTicks > 0 && p.y > topOf(to) + 0.3 && Math.hypot(over.x - p.x, over.z - p.z) < 0.01;
      // 로프 없이도 지붕 위로 솟을 만큼 빠르면 놓고 날아 올라간다.
      const peak = p.y + Math.max(0, player.velocity.y) ** 2 / (2 * config.player.gravity);
      if (misses >= 2 && airTicks > 0 && peak > topOf(to) + 3) released = true;
      // 벽에 매달려 못 올라가면 놓고 다시 한다.
      if (airTicks > 5 / DT) released = true;
      const early = misses % 2 === 1 && !visiting && Math.hypot(p.x - edge.x, p.z - edge.z) < 8;
      input.hooks = { left: (airTicks > 0 || early) && !released && !escaping, right: false };
      input.aim = toward(addScaled(p, vec3(0, 1, 0), config.player.eyeHeight), vec3(mast.base.x, topOf(mast) - 1, mast.base.z));
      input.reel = true;
    }
    session.step({ ...NO_INPUT, ...input }, DT);
    const q = player.position;
    if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 1) {
      falls++;
      missesAt.set(target, (missesAt.get(target) ?? 0) + 1);
      log.push(`${target} ${[p.x, p.y, p.z].map((v) => v.toFixed(0))}`);
    }
    if (mode.update({ position: q, yaw, running: player.grounded }, DT) === 'finished') break;
  }
  log.push(`end ${target} ${mode.run.next} ${JSON.stringify(player.position)}`);
  return { finished: mode.run.state === 'finished', time: mode.run.time, falls, log, record: mode.best(challenge) };
}

const offset = (a: { x: number; z: number }, b: { x: number; z: number }) => [a.x - b.x, a.z - b.z] as const;

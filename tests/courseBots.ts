import type { Session } from '../src/game/session';
import type { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, type Player, type PlayerInput } from '../src/physics/player';
import { addScaled, vec3, type Vec3 } from '../src/physics/vec3';
import { TRIAL_LIFT } from '../src/world/trialZone';

const DT = 1 / 120;
const toward = (from: Vec3, to: Vec3) => {
  const d = addScaled(to, from, -1);
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
};

export interface BotResult {
  finished: boolean;
  time: number;
  falls: number;
  usedRope: boolean;
  usedWall: boolean;
  log: string[];
}

function drive(
  session: Session,
  player: Player,
  seconds: number,
  think: (position: Vec3) => Partial<PlayerInput>,
  stopOnFall = false,
): BotResult {
  const result: BotResult = { finished: false, time: 0, falls: 0, usedRope: false, usedWall: false, log: [] };
  for (let i = 0; i < seconds * 120 && session.run!.state !== 'finished' && !(stopOnFall && result.falls); i++) {
    const before = player.position;
    session.step({ ...NO_INPUT, ...think(before) }, DT);
    const p = player.position;
    if (Math.hypot(p.x - before.x, p.y - before.y, p.z - before.z) > 1) {
      result.falls++;
      result.log.push(`fall at ${[before.x, before.y, before.z].map((v) => v.toFixed(1))} t=${(i / 120).toFixed(1)}`);
    }
    result.usedRope ||= player.ropes.left !== null || player.ropes.right !== null;
    result.usedWall ||= player.wallNormal !== null;
  }
  result.finished = session.run!.state === 'finished';
  result.time = session.run!.time;
  return result;
}

/** 옥상 끝에서 점프하며 안전한 길을 따라간다. 큰길은 로프나 벽으로 건넌다. */
export function driveSafeRoute(
  world: CollisionWorld,
  session: Session,
  player: Player,
  crossing: 'rope' | 'wall',
): BotResult {
  const laneZ = crossing === 'rope' ? -81 : -71.2;
  const path = [vec3(-75, 0, 85), vec3(-75, 0, -40), vec3(-68, 0, laneZ), vec3(-20, 0, laneZ), vec3(80, 0, -81)];
  const reached = [
    (p: Vec3) => p.z < 86,
    (p: Vec3) => p.z < -40,
    (p: Vec3) => p.z < laneZ + 0.5,
    (p: Vec3) => p.x > -20,
    () => false,
  ];
  let leg = 0;
  return drive(session, player, 60, (p) => {
    while (reached[leg]!(p)) leg++;
    const crossingStreet = p.x > -60 && p.x < -30;
    let { yaw } = toward(vec3(p.x, 0, p.z), path[leg]!);
    // 벽(+Z) 쪽으로 살짝 비스듬히 뛰어 벽에 붙고, 건너편이 가까워지면 벽을 찬다.
    const wallLane = crossing === 'wall' && leg === 3 && p.x > -67 && p.x < -30;
    if (wallLane) yaw = -Math.PI / 2 - 0.25;
    const kick = player.wallNormal !== null && p.x > -40;
    const short = crossing === 'wall' && crossingStreet && !player.grounded && !player.wallNormal && player.velocity.y < 0 && p.y < 5 + TRIAL_LIFT;
    const ahead = vec3(p.x - Math.sin(yaw) * 0.7, p.y + 1, p.z - Math.cos(yaw) * 0.7);
    const atEdge = player.grounded && world.raycast(ahead, vec3(0, -1, 0), 2.2) === null;
    const eye = addScaled(p, vec3(0, 1, 0), 1.65);
    const swing = crossing === 'rope' && crossingStreet && p.z < -60 && !player.grounded && p.x < -30;
    return {
      forward: 1,
      yaw,
      // 벽을 찬 뒤에도 건너편에 못 미치면 더블점프로 잇는다.
      jumpPressed: atEdge || kick || short,
      hooks: { left: swing, right: false },
      aim: toward(eye, vec3(-40, 37 + TRIAL_LIFT, -82)),
    };
  });
}

export interface FastPlan {
  entry: number;
  height: number;
  reel: boolean[];
  release: number[];
}

/** 서핑 경사를 탄 뒤 빌딩 세 개에 차례로 로프를 걸어 도착점으로 간다. */
export function driveFastRoute(session: Session, player: Player, plan: FastPlan): BotResult {
  const hooks = [vec3(-10, 34 + TRIAL_LIFT, 14.9), vec3(25.1, 42 + TRIAL_LIFT, 6), vec3(39.9, 34 + TRIAL_LIFT, -36)];
  const hands = ['left', 'right', 'left'] as const;
  const SE = -Math.PI / 4;
  const forwardOf = (p: Vec3) => (p.x - p.z) * Math.SQRT1_2;
  const sideOf = (p: Vec3) => (p.x + p.z - 16) * Math.SQRT1_2;
  let next = 0;
  let holding = false;
  return drive(session, player, 25, (p) => {
    const eye = addScaled(p, vec3(0, 1, 0), 1.65);
    if (next === 0 && !holding && forwardOf(p) < -44) {
      if (player.grounded) {
        // 경사 중심선에서 옆으로 entry만큼 비켜서 북동쪽으로 뛰어내린다.
        const offLine = plan.entry - sideOf(p);
        return { forward: 1, yaw: SE - Math.max(-1, Math.min(1, offLine * 0.5)) };
      }
      // 경사면(왼쪽) 쪽을 눌러 높이를 유지한다.
      return { yaw: SE, right: p.y < plan.height + TRIAL_LIFT ? -Math.sign(sideOf(p)) : 0 };
    }
    const target = hooks[next];
    if (!target) return { forward: 1, yaw: toward(vec3(p.x, 0, p.z), vec3(78, 0, -84)).yaw, jumpPressed: player.grounded };
    const passed = forwardOf(p) - forwardOf(target);
    if (holding && passed > plan.release[next]!) {
      holding = false;
      next++;
      return { yaw: SE, forward: 1 };
    }
    if (!holding && Math.hypot(target.x - eye.x, target.y - eye.y, target.z - eye.z) < 58) holding = true;
    const hand = hands[next]!;
    return {
      yaw: SE,
      forward: 1,
      hooks: { left: holding && hand === 'left', right: holding && hand === 'right' },
      aim: toward(eye, target),
      reel: plan.reel[next]!,
    };
  }, true);
}

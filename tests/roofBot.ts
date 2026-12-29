import type { CollisionWorld } from '../src/physics/collisionWorld';
import { config } from '../src/config';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { addScaled, vec3, type Vec3 } from '../src/physics/vec3';
import { city } from '../src/world/city';
import { gapBetween, isRoof, topOf } from '../src/world/roofs';
import { isRamp, type BoxShape, type Shape } from '../src/world/shapes';
import { trialZone } from '../src/world/trialZone';

const trial = new Set<Shape>(trialZone.shapes);
export const shortcutShapes = new Set<Shape>(city.shortcuts!.flatMap(({ shapes }) => shapes));
/** 시험 구역을 뺀 도시의 모양과 옥상. 지름길 발판은 옥상으로 치지 않는다. */
export const own = city.shapes.filter((shape) => !trial.has(shape));
export const roofs = own.filter((s): s is BoxShape => isRoof(s) && !shortcutShapes.has(s));
const masts = new Map(
  own
    .filter((s): s is BoxShape => !isRamp(s) && s.look === 'mast')
    .map((mast) => [`${mast.base.x},${mast.base.z}`, mast]),
);
export const mastOf = ({ base }: BoxShape) => masts.get(`${base.x},${base.z}`);
export const spawnRoof = roofs.find(
  (roof) =>
    Math.abs(roof.base.x - city.spawn.x) < roof.size.x / 2 &&
    Math.abs(roof.base.z - city.spawn.z) < roof.size.z / 2,
)!;

const DT = 1 / config.physics.hz;
const clamp = (v: number, center: number, size: number, inset: number) => {
  const reach = Math.max(0, size / 2 - inset);
  return Math.min(center + reach, Math.max(center - reach, v));
};
export const clampOnto = (p: Vec3, { base, size }: BoxShape, inset: number): Vec3 =>
  vec3(clamp(p.x, base.x, size.x, inset), base.y + size.y, clamp(p.z, base.z, size.z, inset));
export const toward = (from: Vec3, to: Vec3) => {
  const d = addScaled(to, from, -1);
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
};
const isRoad = (player: Player) => player.ground !== null && 'road' in player.ground;

/** 옥상 a에서 b로 실제 물리로 건너간다. 갈 곳에 mast가 있으면 로프를 걸고 감아서 간다. */
export function hop(world: CollisionWorld, a: BoxShape, b: BoxShape, mast?: BoxShape): boolean {
  const edge = clampOnto(clampOnto(a.base, b, 1.5), a, 1);
  const goal = clampOnto(edge, b, Math.min(3, b.size.x / 2, b.size.z / 2));
  const back = toward(goal, edge).yaw;
  // 로프는 뛴 다음에 걸어 본다. 도착할 곳이 높으면 달리면서 미리 건다.
  const tries = mast ? [[7, 0], [7, 25], [3, 5], [10, 10]] : [[7, 0]];
  for (const [runUp, hookAt] of tries as [number, number][]) {
    const start = clampOnto(
      vec3(edge.x - Math.sin(back) * runUp, 0, edge.z - Math.cos(back) * runUp),
      a,
      1,
    );
    const player = new Player(world, config.player, { autoJump: false }, addScaled(start, vec3(0, 1, 0), 0.05));
    let released = false;
    let leapt = false;
    for (let i = 0; i < 7 / DT; i++) {
      const p = player.position;
      const { yaw } = toward(p, goal);
      const ahead = vec3(p.x - Math.sin(yaw) * 0.6, p.y + 1, p.z - Math.cos(yaw) * 0.6);
      const input: Partial<PlayerInput> = {
        forward: 1,
        yaw,
        jumpPressed: i > 5 && player.grounded && world.raycast(ahead, vec3(0, -1, 0), 1.5) === null,
      };
      if (mast) {
        const over = clampOnto(p, b, 0.6);
        leapt ||= i > 5 && !player.grounded;
        released ||= p.y > topOf(b) + 0.3 && Math.hypot(over.x - p.x, over.z - p.z) < 0.01;
        input.hooks = { left: (hookAt > 0 ? i > hookAt : leapt) && !released, right: false };
        input.aim = toward(addScaled(p, vec3(0, 1, 0), config.player.eyeHeight), vec3(mast.base.x, topOf(mast) - 1, mast.base.z));
        input.reel = true;
      }
      player.step({ ...NO_INPUT, ...input }, DT);
      if (player.ground === b) return true;
      if (isRoad(player) || player.position.y < -5) break;
    }
  }
  return false;
}

/** start에서 땅에 닿지 않고 갈 수 있는 옥상을 모두 찾는다. */
export function explore(
  world: CollisionWorld,
  start: BoxShape,
  stop: (roof: BoxShape) => boolean = () => false,
): Set<BoxShape> {
  const seen = new Set([start]);
  for (const a of seen) {
    if (stop(a)) break;
    for (const b of roofs) {
      if (seen.has(b)) continue;
      const gap = gapBetween(a, b);
      const rise = topOf(b) - topOf(a);
      const mast = mastOf(b);
      // 낮은 곳으로는 더 멀리 뛸 수 있다. 공사장의 높은 바닥판에는 경사로로 걸어 올라간다.
      const jumpable = gap < 10 + Math.max(0, -rise) * 0.5 && rise <= 2;
      const walkable = a.look === 'site' && b.look === 'site' && gap < 43 && rise > 2 && rise < 14;
      const swingable = mast !== undefined && gap < 30 && rise < 28;
      if (((jumpable || walkable) && hop(world, a, b)) || (swingable && hop(world, a, b, mast))) {
        seen.add(b);
      }
    }
  }
  return seen;
}

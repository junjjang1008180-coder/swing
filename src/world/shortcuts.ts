import { vec3, type Vec3 } from '../physics/vec3';
import { gentleRamp, launchRamp, surfRamp } from './ramps';
import { isRoof, topOf } from './roofs';
import type { BoxShape, Shape, Shortcut } from './shapes';

/** 공중에 뜬 발판의 두께 */
const SLAB = 1.5;
/** 큰길 한가운데에서 살짝 비켜, 한 지름길의 조각이 모두 같은 청크에 들어가게 한다. */
const OFF_CENTER = 0.25;

/**
 * 큰길 안, 옥상보다 낮은 곳에 숨은 지름길의 자리.
 * street는 길이 지나는 x(세로길) 또는 z(가로길), from은 들어가는 쪽의 좌표다.
 */
interface Plan {
  kind: Shortcut['kind'];
  along: 'x' | 'z';
  street: number;
  from: number;
  /** 나아가는 방향 */
  direction: 1 | -1;
  /** 서핑 경사가 내려가는 높이 */
  fall?: number;
}

const plans: readonly Plan[] = [
  // 주택가
  { kind: 'dive', along: 'z', street: -200, from: 185, direction: -1 },
  { kind: 'dive', along: 'x', street: 300, from: -285, direction: 1 },
  // 도심
  { kind: 'surf', along: 'x', street: 300, from: 110, direction: 1, fall: 5 },
  { kind: 'surf', along: 'z', street: 300, from: 190, direction: -1, fall: 5 },
  // 공사장
  { kind: 'dive', along: 'x', street: -200, from: -185, direction: 1 },
  { kind: 'dive', along: 'z', street: -300, from: -215, direction: -1 },
  // 초고층
  { kind: 'surf', along: 'x', street: -300, from: 390, direction: -1, fall: 22 },
  { kind: 'surf', along: 'z', street: 300, from: -390, direction: 1, fall: 22 },
];

export function createShortcuts(shapes: readonly Shape[]): Shortcut[] {
  const roofs = shapes.filter(isRoof);
  return plans.map((plan) => build(plan, roofs));
}

function build({ kind, along, street, from, direction, fall = 0 }: Plan, roofs: readonly BoxShape[]): Shortcut {
  const lane = street + OFF_CENTER;
  /** 들어가는 곳에서 forward만큼 나아간 자리 */
  const place = (forward: number, y: number): Vec3 => {
    const at = from + direction * forward;
    return along === 'x' ? vec3(at, y, lane) : vec3(lane, y, at);
  };
  const yaw = along === 'x' ? -direction * (Math.PI / 2) : direction === -1 ? 0 : Math.PI;
  const deck = (start: number, end: number, width: number, top: number): BoxShape => {
    const { x, z } = place((start + end) / 2, 0);
    const length = end - start;
    return {
      base: vec3(x, top - SLAB, z),
      size: along === 'x' ? vec3(length, SLAB, width) : vec3(width, SLAB, length),
      look: 'hidden',
    };
  };
  /** 그 자리 양옆 옥상 중 낮은 쪽의 높이 */
  const roofBeside = (forward: number): number => {
    const p = place(forward, 0);
    const near = roofs.filter(
      ({ base, size }) =>
        Math.abs(base.x - p.x) < size.x / 2 + 20 && Math.abs(base.z - p.z) < size.z / 2 + 20,
    );
    return Math.min(...near.map(topOf));
  };

  if (kind === 'dive') {
    // 옥상 사이로 내려가 속도를 붙인 뒤 점프대로 다시 옥상 높이까지 솟는다.
    const width = 4.5;
    const top = roofBeside(3) - 1;
    const drop = 5;
    const run = drop / Math.tan((20 * Math.PI) / 180);
    const launchAt = 6 + run + 5;
    const exitTop = roofBeside(launchAt + 32) - 1;
    const bottom = top - drop;
    return {
      kind,
      entrance: place(1, top + 0.05),
      exit: place(launchAt + 38, exitTop),
      shapes: [
        deck(0, 6, width, top),
        deck(6, launchAt + 12, width, bottom),
        ...gentleRamp(
          { at: place(6 + run, bottom), yaw: yaw + Math.PI },
          { length: run, width },
        ),
        ...launchRamp({ at: place(launchAt, bottom), yaw }, { length: 12, width, angleDeg: 30 }),
        deck(launchAt + 24, launchAt + 40, width, exitTop),
      ],
    };
  }

  // 옥상보다 낮은 큰길 가운데를 따라 길게 내려가는 서핑 경사
  const width = 12;
  const ridge = (width / 2) * Math.tan((50 * Math.PI) / 180);
  const length = 58;
  const top = roofBeside(3) - 1;
  const base = top - ridge - 1.5;
  const exitTop = base - fall - 1;
  return {
    kind,
    entrance: place(1, top + 0.05),
    exit: place(length + 16, exitTop),
    shapes: [
      deck(0, 6, 8, top),
      ...surfRamp({ at: place(6, base), yaw }, { length, width, fall }),
      deck(length + 8, length + 24, 14, exitTop),
    ],
  };
}

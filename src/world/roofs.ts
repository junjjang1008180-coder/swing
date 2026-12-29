import { isRamp, type BoxShape, type Shape } from './shapes';

export const topOf = ({ base, size }: BoxShape): number => base.y + size.y;

/** 걸어 다닐 수 있는 옥상인지. 도로, 로프를 거는 구조물, 위에 건물이 얹힌 아래층은 뺀다. */
export const isRoof = (shape: Shape): shape is BoxShape =>
  !isRamp(shape) && !shape.road && shape.look !== 'mast' && shape.look !== 'podium';

/** (x, z) 둘레에서 가장 높은 모양의 높이. 아무것도 없으면 -Infinity. */
export function highestAt(shapes: readonly Shape[], x: number, z: number, margin: number): number {
  let highest = -Infinity;
  for (const shape of shapes) {
    if (isRamp(shape)) {
      const points = shape.sections.flat();
      const inside =
        x > Math.min(...points.map((p) => p.x)) - margin && x < Math.max(...points.map((p) => p.x)) + margin &&
        z > Math.min(...points.map((p) => p.z)) - margin && z < Math.max(...points.map((p) => p.z)) + margin;
      if (inside) highest = Math.max(highest, ...points.map((p) => p.y));
    } else if (
      Math.abs(shape.base.x - x) < shape.size.x / 2 + margin &&
      Math.abs(shape.base.z - z) < shape.size.z / 2 + margin
    ) {
      highest = Math.max(highest, topOf(shape));
    }
  }
  return highest;
}

/** 위에서 볼 때 두 상자 사이의 거리. 겹치면 0. */
export function gapBetween(a: BoxShape, b: BoxShape): number {
  return Math.hypot(
    Math.max(0, Math.abs(a.base.x - b.base.x) - (a.size.x + b.size.x) / 2),
    Math.max(0, Math.abs(a.base.z - b.base.z) - (a.size.z + b.size.z) / 2),
  );
}

/** 건널 수 있는 옥상만 밟아 옥상 수가 가장 적은 길. 없으면 null. */
export function jumpRoute(
  roofs: readonly BoxShape[],
  start: BoxShape,
  isGoal: (roof: BoxShape) => boolean,
  canCross: (from: BoxShape, to: BoxShape) => boolean,
): BoxShape[] | null {
  const cameFrom = new Map<BoxShape, BoxShape | null>([[start, null]]);
  for (const roof of cameFrom.keys()) {
    if (isGoal(roof)) {
      const route: BoxShape[] = [];
      for (let at: BoxShape | null = roof; at; at = cameFrom.get(at)!) route.unshift(at);
      return route;
    }
    for (const next of roofs) {
      if (cameFrom.has(next) || !canCross(roof, next)) continue;
      cameFrom.set(next, roof);
    }
  }
  return null;
}

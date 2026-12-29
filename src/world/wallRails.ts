import { config } from '../config';
import { addScaled, vec3, type Vec3 } from '../physics/vec3';
import { districtAt } from './districts';
import { wallRamp } from './ramps';
import { topOf } from './roofs';
import { isRamp, type BoxShape, type Shape, type WallRail } from './shapes';

/** 경사면 위쪽 모서리와 옥상 사이에 남기는 벽의 높이 */
const BELOW_ROOF = 0.5;
/** 이보다 짧은 벽에는 붙이지 않는다. */
const MIN_LENGTH = 12;

interface Bounds {
  min: Vec3;
  max: Vec3;
}

function boundsOf(shape: Shape): Bounds {
  const points = isRamp(shape)
    ? shape.sections.flat()
    : [addScaled(shape.base, shape.size, -0.5), addScaled(shape.base, shape.size, 0.5)];
  const pick = (choose: (...values: number[]) => number) =>
    vec3(choose(...points.map((p) => p.x)), choose(...points.map((p) => p.y)), choose(...points.map((p) => p.z)));
  const [min, max] = [pick(Math.min), pick(Math.max)];
  // 상자의 원점은 한가운데가 아니라 바닥에 있다.
  return isRamp(shape) ? { min, max } : { min: { ...min, y: shape.base.y }, max: { ...max, y: topOf(shape) } };
}

const overlaps = (a: Bounds, b: Bounds) =>
  a.min.x < b.max.x && a.max.x > b.min.x &&
  a.min.y < b.max.y && a.max.y > b.min.y &&
  a.min.z < b.max.z && a.max.z > b.min.z;

/** 경사면 아래쪽 모서리의 높이. 이웃한 건물끼리 이어 탈 수 있게 건물마다 다른 높이를 쓰지 않는다. */
function heightFor({ base }: BoxShape): { width: number; bottom: number } | null {
  const id = districtAt(base)?.id;
  if (!id) return null;
  const { width, bottom } = config.city.wallRail[id];
  if (id !== 'tower') return { width, bottom };
  const { base: low, peak } = config.city.tower;
  const far = Math.min(base.x, -base.z) / (config.city.size / 2);
  return { width, bottom: low + (peak - low) * far - bottom };
}

/**
 * 큰길을 바라보는 건물 벽에 60도 경사면을 붙인다. 큰길마다 한쪽 벽에만 있어 한 줄로 이어 탈 수 있다.
 * 다른 건물이나 지름길에 막히는 자리에는 만들지 않는다.
 */
export function createWallRails(buildings: readonly Shape[], others: readonly Shape[]): WallRail[] {
  const { size, chunkSize, wallRail } = config.city;
  const blocking = [...buildings, ...others].map((shape) => ({ shape, bounds: boundsOf(shape) }));
  const slope = Math.tan((wallRail.angleDeg * Math.PI) / 180);

  return buildings.flatMap((shape) => {
    if (isRamp(shape) || shape.base.y > 0 || shape.look === 'mast') return [];
    const plan = heightFor(shape);
    if (!plan || plan.bottom + plan.width * slope + BELOW_ROOF > topOf(shape)) return [];
    const { min, max } = boundsOf(shape);

    return (['x', 'z'] as const).flatMap((side) => {
      // 벽 앞이 바로 큰길인지. 도시의 끝은 뺀다.
      const line = Math.floor(min[side] / chunkSize) * chunkSize;
      if (min[side] - line > wallRail.reach || line <= -size / 2) return [];
      const [from, to] = side === 'x' ? [min.z, max.z] : [min.x, max.x];
      const length = to - from;
      if (length < MIN_LENGTH) return [];
      // 벽이 오른쪽에 오는 방향으로 나아간다.
      const forward = side === 'x' ? vec3(0, 0, -1) : vec3(1, 0, 0);
      const at = side === 'x' ? vec3(min.x, plan.bottom, to) : vec3(from, plan.bottom, min.z);
      const shapes = wallRamp(
        { at, yaw: side === 'x' ? 0 : -Math.PI / 2 },
        { length, width: plan.width, angleDeg: wallRail.angleDeg },
      );
      const own = shapes.map(boundsOf);
      if (blocking.some((other) => other.shape !== shape && own.some((piece) => overlaps(piece, other.bounds)))) return [];
      const outward = side === 'x' ? vec3(-1, 0, 0) : vec3(0, 0, -1);
      const start = addScaled(at, outward, plan.width / 2);
      return [{ start, end: addScaled(start, forward, length), forward, shapes }];
    });
  });
}

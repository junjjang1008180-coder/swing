import { config } from '../config';
import type { Vec3 } from '../physics/vec3';
import { isRamp, type Shape } from './shapes';

/** 충돌체와 화면을 함께 넣고 빼는 단위. */
export interface Chunk {
  key: string;
  shapes: readonly Shape[];
  /** 담긴 모양 전체를 감싸는 범위. 청크 칸 밖으로 조금 나갈 수 있다. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function boundsOf(shapes: readonly Shape[]): Chunk['bounds'] {
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const include = (x: number, z: number) => {
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minZ = Math.min(bounds.minZ, z);
    bounds.maxZ = Math.max(bounds.maxZ, z);
  };
  for (const shape of shapes) {
    if (isRamp(shape)) {
      for (const { x, z } of shape.sections.flat()) include(x, z);
    } else {
      const { base, size } = shape;
      include(base.x - size.x / 2, base.z - size.z / 2);
      include(base.x + size.x / 2, base.z + size.z / 2);
    }
  }
  return bounds;
}

/** 모양을 중심이 있는 칸의 청크에 나눠 담는다. */
export function splitIntoChunks(shapes: readonly Shape[]): Chunk[] {
  const cells = new Map<string, Shape[]>();
  for (const shape of shapes) {
    const { minX, maxX, minZ, maxZ } = boundsOf([shape]);
    const cell = (min: number, max: number) => Math.floor((min + max) / 2 / config.city.chunkSize);
    const key = `${cell(minX, maxX)},${cell(minZ, maxZ)}`;
    const found = cells.get(key);
    if (found) found.push(shape);
    else cells.set(key, [shape]);
  }
  return [...cells].map(([key, list]) => ({ key, shapes: list, bounds: boundsOf(list) }));
}

/** 청크 범위까지의 수평 거리. 안에 있으면 0. */
export function distanceToChunk({ x, z }: Vec3, { bounds }: Chunk): number {
  return Math.hypot(
    Math.max(bounds.minX - x, 0, x - bounds.maxX),
    Math.max(bounds.minZ - z, 0, z - bounds.maxZ),
  );
}

/** 거리에 따라 청크를 얼마나 자세히 그릴지 정한다. 안개에 완전히 가린 청크는 그리지 않는다. */
export function chunkDetail(distance: number): 'near' | 'far' | 'hidden' {
  if (distance > config.view.fogFar) return 'hidden';
  return distance > config.quality[config.options.quality].nearDistance ? 'far' : 'near';
}

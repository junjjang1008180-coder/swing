import { config } from '../config';
import type { Vec3 } from '../physics/vec3';

export type DistrictId = 'home' | 'office' | 'site' | 'tower';

export interface District {
  id: DistrictId;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const HALF = config.city.size / 2;
/** 도시 가운데 이 범위는 시험 구역이 쓴다. */
export const TRIAL_HALF = 100;

/** 도시를 넷으로 나눈다. 지도에서 -Z가 위쪽, +X가 오른쪽이다. */
export const districts: readonly District[] = [
  { id: 'home', name: '주택가', minX: -HALF, maxX: 0, minZ: 0, maxZ: HALF },
  { id: 'office', name: '도심', minX: 0, maxX: HALF, minZ: 0, maxZ: HALF },
  { id: 'site', name: '공사장', minX: -HALF, maxX: 0, minZ: -HALF, maxZ: 0 },
  { id: 'tower', name: '초고층', minX: 0, maxX: HALF, minZ: -HALF, maxZ: 0 },
];

/** 그 자리의 구역. 가운데 시험 구역이나 도시 밖이면 null. */
export function districtAt({ x, z }: Pick<Vec3, 'x' | 'z'>): District | null {
  if (Math.abs(x) < TRIAL_HALF && Math.abs(z) < TRIAL_HALF) return null;
  return (
    districts.find((d) => x >= d.minX && x < d.maxX && z >= d.minZ && z < d.maxZ) ?? null
  );
}

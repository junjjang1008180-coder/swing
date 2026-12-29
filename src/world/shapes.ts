import type { Vec3 } from '../physics/vec3';

/** 충돌 모양이자, 모델이 없을 때 보이는 모양. base는 바닥 한가운데. */
export interface BoxShape {
  base: Vec3;
  size: Vec3;
}

export interface Scene {
  spawn: Vec3;
  /** 원점을 중심으로 거리 눈금을 그릴 바닥의 크기 */
  floor: { width: number; length: number };
  boxes: readonly BoxShape[];
}

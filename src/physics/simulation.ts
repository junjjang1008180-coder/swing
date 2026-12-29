import { lerpVec3, type Vec3 } from './vec3';

/** 플레이어의 이전/현재 물리 상태를 보관한다. 위치는 발바닥 기준. */
export class Simulation {
  private previous: Vec3;
  private current: Vec3;

  constructor(spawn: Vec3) {
    this.previous = { ...spawn };
    this.current = { ...spawn };
  }

  /** 고정 간격으로 한 번 진행한다. 이동 계산은 1단계에서 이곳에 들어간다. */
  step(_dt: number): void {
    this.previous = { ...this.current };
  }

  interpolatedPosition(alpha: number): Vec3 {
    return lerpVec3(this.previous, this.current, alpha);
  }
}

/** 프레임 시간을 고정 간격 물리 스텝으로 나눈다. */
export class FixedStepper {
  readonly dt: number;
  private readonly maxFrameTime: number;
  private accumulator = 0;

  constructor(hz: number, maxFrameTime: number) {
    this.dt = 1 / hz;
    this.maxFrameTime = maxFrameTime;
  }

  /**
   * 필요한 만큼 step을 부르고, 이전 상태와 현재 상태 사이의 보간 비율(0~1)을 돌려준다.
   * progress는 이번 프레임의 스텝 중 몇 번째인지(0 초과 1 이하)이다.
   */
  advance(frameTime: number, step: (dt: number, progress: number) => void): number {
    this.accumulator += Math.min(Math.max(frameTime, 0), this.maxFrameTime);
    const count = Math.floor(this.accumulator / this.dt);
    for (let i = 1; i <= count; i++) step(this.dt, i / count);
    this.accumulator = Math.max(0, this.accumulator - count * this.dt);
    return this.accumulator / this.dt;
  }
}

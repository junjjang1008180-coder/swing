/** 프레임 시간을 고정 간격 물리 스텝으로 나눈다. */
export class FixedStepper {
  readonly dt: number;
  private readonly maxFrameTime: number;
  private accumulator = 0;

  constructor(hz: number, maxFrameTime: number) {
    this.dt = 1 / hz;
    this.maxFrameTime = maxFrameTime;
  }

  /** 필요한 만큼 step을 부르고, 이전 상태와 현재 상태 사이의 보간 비율(0~1)을 돌려준다. */
  advance(frameTime: number, step: (dt: number) => void): number {
    this.accumulator += Math.min(Math.max(frameTime, 0), this.maxFrameTime);
    while (this.accumulator >= this.dt) {
      step(this.dt);
      this.accumulator -= this.dt;
    }
    return this.accumulator / this.dt;
  }
}

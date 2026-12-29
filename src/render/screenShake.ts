import { config } from '../config';

/** 센 착지에만 잠깐 화면을 흔든다. 조준과 물리에는 영향을 주지 않는다. */
export class ScreenShake {
  /** 카메라에 더할 각도(라디안) */
  pitch = 0;
  roll = 0;
  private strength = 0;
  private time = 0;
  private side = 1;

  hit(impact: number): void {
    const { fromImpact, fullImpact } = config.shake;
    const strength = Math.min(1, (impact - fromImpact) / (fullImpact - fromImpact));
    if (strength <= 0) return;
    this.strength = strength;
    this.time = 0;
    this.side = -this.side;
  }

  update(dt: number): void {
    const { duration, maxDeg, wobbles } = config.shake;
    this.time += dt;
    const left = Math.max(0, 1 - this.time / duration);
    if (left === 0) this.strength = 0;
    const size = this.strength * left * left * ((maxDeg * Math.PI) / 180);
    const phase = (this.time / duration) * wobbles * 2 * Math.PI;
    // 먼저 아래로 눌렸다가 돌아온다.
    this.pitch = size === 0 ? 0 : -Math.sin(phase) * size;
    this.roll = size === 0 ? 0 : Math.sin(phase * 0.8) * size * 0.5 * this.side;
  }
}

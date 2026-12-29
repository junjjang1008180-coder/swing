import { config } from '../config';
import type { Vec3 } from '../physics/vec3';

interface Hooked {
  readonly anchor: Vec3;
}

/**
 * 레이저가 뻗고 꽂히고 사라지는 진행 상태. 모양만 정하고 물리에는 영향을 주지 않는다.
 * 로프는 누르는 순간 걸리므로, 빔은 걸린 뒤에 빠르게 따라가 꽂힌다.
 */
export class LaserBeam {
  /** 꽂히는 자리. 보이지 않으면 null. */
  anchor: Vec3 | null = null;
  /** 빔의 뒤 끝과 앞 끝. 손이 0, 꽂히는 자리가 1. */
  tail = 0;
  head = 0;
  /** 빔의 밝기와 꽂힌 순간의 번쩍임. 0~1 */
  strength = 1;
  flash = 0;
  private hooked: Hooked | null = null;
  private landed = false;

  update(rope: Hooked | null, distance: number, dt: number): void {
    const { speed, fadeTime, flashTime } = config.laser;
    if (rope && rope !== this.hooked) {
      this.anchor = rope.anchor;
      this.tail = 0;
      this.head = 0;
      this.strength = 1;
      this.flash = 0;
      this.landed = false;
    }
    this.hooked = rope;
    if (!this.anchor) return;

    const travel = (speed * dt) / Math.max(distance, 0.01);
    this.flash = Math.max(0, this.flash - dt / flashTime);
    this.head = Math.min(1, this.head + travel);
    if (this.head === 1 && !this.landed) {
      this.landed = true;
      this.flash = 1;
    }
    if (rope) return;
    this.tail = Math.min(1, this.tail + travel);
    this.strength -= dt / fadeTime;
    if (this.strength <= 1e-6) this.anchor = null;
  }
}

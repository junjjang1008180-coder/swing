import type { Vec3 } from '../physics/vec3';
import type { Course, Zone } from '../world/shapes';

export const isInside = ({ min, max }: Zone, p: Vec3): boolean =>
  p.x >= min.x && p.x <= max.x && p.y >= min.y && p.y <= max.y && p.z >= min.z && p.z <= max.z;

/** 시작 구역을 벗어나면 시간을 재기 시작하고, 도착 구역에 닿으면 멈춘다. */
export class CourseRun {
  state: 'ready' | 'running' | 'finished' = 'ready';
  time = 0;
  best: number | null = null;
  /** 이번 완주가 최고 기록인지 */
  isBest = false;

  constructor(private readonly course: Course) {}

  update(position: Vec3, dt: number): void {
    if (this.state === 'ready' && !isInside(this.course.start, position)) this.state = 'running';
    if (this.state !== 'running') return;
    this.time += dt;
    if (!isInside(this.course.finish, position)) return;
    this.state = 'finished';
    this.isBest = this.best === null || this.time < this.best;
    if (this.isBest) this.best = this.time;
  }

  reset(): void {
    this.state = 'ready';
    this.time = 0;
    this.isBest = false;
  }

  clearBest(): void {
    this.best = null;
  }
}

import type { Lesson, Shape } from '../world/shapes';

interface Progress {
  /** 밟고 있는 도형 */
  ground: Shape | null;
  /** 지금까지의 버니합 횟수와 떨어진 횟수 */
  bhops: number;
  falls: number;
}

/** 튜토리얼 코스에서 지금 배울 기술. 해내면 다음으로 넘어간다. */
export class TutorialCourse {
  index = 0;
  private last: Progress = { ground: null, bhops: 0, falls: 0 };
  /** 지금 안내가 뜬 순간의 횟수 */
  private from: Progress = this.last;

  constructor(private readonly lessons: readonly Lesson[]) {}

  get finished(): boolean {
    return this.index >= this.lessons.length;
  }

  get text(): string {
    const lesson = this.lessons[this.index];
    if (!lesson) return '튜토리얼 완료! Esc를 누르고 메뉴에서 "도시"를 고르세요';
    const { text, count } = lesson;
    const done = count ? ` (${this.last[count.of] - this.from[count.of]}/${count.times})` : '';
    return `${this.index + 1}/${this.lessons.length}  ${text}${done}`;
  }

  /** 다음 안내로 넘어갔으면 true */
  update(progress: Progress): boolean {
    this.last = progress;
    const before = this.index;
    // 앞질러 뒤쪽 발판에 닿았으면 그 사이의 안내는 건너뛴다.
    const reached = this.lessons.findLastIndex(({ reach }) => reach !== undefined && reach === progress.ground);
    if (reached >= this.index) this.index = reached + 1;
    const count = this.lessons[this.index]?.count;
    if (this.index === before && count && progress[count.of] - this.from[count.of] >= count.times) this.index++;
    if (this.index === before) return false;
    this.from = progress;
    return true;
  }

  restart(): void {
    this.index = 0;
    this.from = this.last;
  }
}

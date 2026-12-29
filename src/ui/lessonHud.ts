/** 기술을 해낸 뒤 안내가 초록색으로 빛나는 시간(초) */
const GLOW_TIME = 0.8;

/** 튜토리얼에서 지금 배울 기술을 화면 아래에 보여준다. */
export class LessonHud {
  private glow = 0;

  constructor(private readonly root: HTMLElement) {
    root.hidden = false;
  }

  celebrate(): void {
    this.glow = GLOW_TIME;
  }

  update(text: string, dt: number): void {
    this.glow = Math.max(0, this.glow - dt);
    this.root.textContent = text;
    this.root.classList.toggle('passed', this.glow > 0);
  }
}

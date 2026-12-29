const UPDATE_INTERVAL = 0.5;

/** FPS와 드로우 콜 수를 표시한다. F3으로 켜고 끈다. */
export class DebugStats {
  private frames = 0;
  private elapsed = 0;

  constructor(private readonly element: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'F3') return;
      e.preventDefault();
      if (!e.repeat) this.element.hidden = !this.element.hidden;
    });
  }

  update(frameTime: number, drawCalls: number): void {
    this.frames++;
    this.elapsed += frameTime;
    if (this.elapsed < UPDATE_INTERVAL) return;
    this.element.textContent = `FPS ${Math.round(this.frames / this.elapsed)}\n드로우 콜 ${drawCalls}`;
    this.frames = 0;
    this.elapsed = 0;
  }
}

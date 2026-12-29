const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']);

/** 게임 키의 눌림 상태를 보관한다. 켜져 있을 때만 입력을 받는다. */
export class Keyboard {
  private readonly held = new Set<string>();
  private jumpQueued = false;
  private enabled = false;

  constructor(target: EventTarget) {
    target.addEventListener('keydown', (e) => this.onDown(e as KeyboardEvent));
    target.addEventListener('keyup', (e) => this.held.delete((e as KeyboardEvent).code));
  }

  /** 끄면 눌린 키를 모두 해제한다. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.held.clear();
    this.jumpQueued = false;
  }

  get forward(): number {
    return this.axis('KeyW', 'KeyS');
  }

  get right(): number {
    return this.axis('KeyD', 'KeyA');
  }

  get jumpHeld(): boolean {
    return this.held.has('Space');
  }

  /** 새로 누른 점프를 한 번만 돌려준다. */
  consumeJump(): boolean {
    const queued = this.jumpQueued;
    this.jumpQueued = false;
    return queued;
  }

  private onDown(e: KeyboardEvent): void {
    if (!this.enabled || !GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (e.code === 'Space' && !e.repeat) this.jumpQueued = true;
    this.held.add(e.code);
  }

  private axis(positive: string, negative: string): number {
    return Number(this.held.has(positive)) - Number(this.held.has(negative));
  }
}

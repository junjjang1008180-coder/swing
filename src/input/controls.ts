const GAME_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'Space',
  'ShiftLeft',
  'ShiftRight',
]);

const mouseCode = (e: MouseEvent) => `Mouse${e.button}`;

/** 게임 키와 마우스 버튼의 눌림 상태를 보관한다. 켜져 있을 때만 입력을 받는다. */
export class Controls {
  private readonly held = new Set<string>();
  private jumpQueued = false;
  private enabled = false;

  constructor(target: EventTarget) {
    target.addEventListener('keydown', (e) => this.onDown(e as KeyboardEvent));
    target.addEventListener('keyup', (e) => this.held.delete((e as KeyboardEvent).code));
    target.addEventListener('mousedown', (e) => {
      if (this.enabled) this.held.add(mouseCode(e as MouseEvent));
    });
    target.addEventListener('mouseup', (e) => this.held.delete(mouseCode(e as MouseEvent)));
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

  /** 마우스 왼쪽/오른쪽 버튼 또는 Q/E */
  get hooks(): { left: boolean; right: boolean } {
    return {
      left: this.held.has('Mouse0') || this.held.has('KeyQ'),
      right: this.held.has('Mouse2') || this.held.has('KeyE'),
    };
  }

  get reel(): boolean {
    return this.held.has('ShiftLeft') || this.held.has('ShiftRight');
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

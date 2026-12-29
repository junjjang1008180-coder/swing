const GAME_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyV',
  'KeyM',
  'KeyX',
  'Space',
  'ShiftLeft',
  'ShiftRight',
]);

const mouseCode = (e: MouseEvent) => `Mouse${e.button}`;

/** 게임 키와 마우스 버튼의 눌림 상태를 보관한다. 켜져 있을 때만 입력을 받는다. */
export class Controls {
  private readonly held = new Set<string>();
  /** 눌렸지만 아직 처리하지 않은 키 */
  private readonly pressed = new Set<string>();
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
    this.pressed.clear();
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

  /** 새로 누른 키를 한 번만 알려준다. */
  consumePress(code: 'Space' | 'KeyR' | 'KeyV' | 'KeyM' | 'KeyX'): boolean {
    return this.pressed.delete(code);
  }

  private onDown(e: KeyboardEvent): void {
    if (!this.enabled || !GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) this.pressed.add(e.code);
    this.held.add(e.code);
  }

  private axis(positive: string, negative: string): number {
    return Number(this.held.has(positive)) - Number(this.held.has(negative));
  }
}

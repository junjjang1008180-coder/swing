import { tunables, type Tunable, type Tuning } from './tuning';

/** 개발용 조절 패널. Esc로 멈춘 동안 마우스로 값을 바꾼다. */
export class TuningPanel {
  private readonly refreshers: (() => void)[] = [];
  private readonly output = document.createElement('textarea');

  constructor(
    root: HTMLElement,
    private readonly tuning: Tuning,
    private readonly onChange: () => void,
  ) {
    const title = document.createElement('strong');
    title.textContent = '조절 패널 (Esc로 멈추고 조절)';
    this.output.readOnly = true;
    this.output.hidden = true;
    this.output.rows = 6;

    const copy = this.button('값 복사', () => this.copy(copy));
    const reset = this.button('초기화', () => {
      tuning.reset();
      this.changed();
    });
    const buttons = document.createElement('div');
    buttons.className = 'buttons';
    buttons.append(copy, reset);
    root.append(title, ...tunables.map((item) => this.row(item)), buttons, this.output);
  }

  private row(item: Tunable): HTMLElement {
    const label = document.createElement('label');
    const name = document.createElement('span');
    const value = document.createElement('output');
    const slider = document.createElement('input');
    name.textContent = item.label;
    slider.type = 'range';
    slider.min = `${item.min}`;
    slider.max = `${item.max}`;
    slider.step = `${item.step}`;
    slider.addEventListener('input', () => {
      this.tuning.set(item, Number(slider.value));
      this.changed();
    });
    const refresh = () => {
      slider.value = `${this.tuning.get(item)}`;
      value.textContent = `${this.tuning.get(item)}`;
      label.classList.toggle('changed', this.tuning.isChanged(item));
    };
    this.refreshers.push(refresh);
    refresh();
    label.append(name, value, slider);
    return label;
  }

  private changed(): void {
    for (const refresh of this.refreshers) refresh();
    this.output.hidden = true;
    this.onChange();
  }

  private async copy(button: HTMLButtonElement): Promise<void> {
    const text = this.tuning.toConfigText();
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = '복사됨';
    } catch {
      // 클립보드를 쓸 수 없으면 직접 복사할 수 있게 보여준다.
      this.output.value = text;
      this.output.hidden = false;
      this.output.select();
      button.textContent = '아래를 복사하세요';
    }
    setTimeout(() => (button.textContent = '값 복사'), 1500);
  }

  private button(text: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', onClick);
    return button;
  }
}

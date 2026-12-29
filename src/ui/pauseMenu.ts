import { optionChoices, optionRanges, type config } from '../config';

type Options = typeof config.options;
type NumberKey = keyof typeof optionRanges;
type ChoiceKey = keyof typeof optionChoices;
type SwitchKey = Exclude<keyof Options, NumberKey | ChoiceKey>;

/** 일시정지 문구와 설정. 바꾼 값은 options에 바로 반영된다. */
export class PauseMenu {
  private readonly message = document.createElement('div');
  private readonly refreshers: (() => void)[] = [];

  constructor(
    private readonly root: HTMLElement,
    options: Options,
    private readonly onChange: () => void,
    links: readonly { text: string; href: string }[],
  ) {
    root.replaceChildren(
      this.message,
      this.checkbox('자동 점프 (Space를 누르고 있으면 반복)', options, 'autoJump'),
      this.checkbox('낙하를 포함한 전체 속도 표시', options, 'showTotalSpeed'),
      this.checkbox('3인칭 시점 (V)', options, 'thirdPerson'),
      this.checkbox('센 착지 때 화면 흔들림', options, 'shake'),
      this.checkbox('속도선', options, 'speedLines'),
      this.slider('마우스 감도', options, 'sensitivity', (value) => `${value.toFixed(2)}배`),
      this.slider('시야각', options, 'fov', (value) => `${value}도`),
      this.slider('음량', options, 'volume', (value) => `${Math.round(value * 100)}%`),
      this.choice('그래픽 품질', options, 'quality'),
      this.linkList(links),
    );
  }

  show(text: string): void {
    this.message.textContent = text;
    for (const refresh of this.refreshers) refresh();
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }

  private linkList(links: readonly { text: string; href: string }[]): HTMLElement {
    const nav = document.createElement('nav');
    for (const { text, href } of links) {
      const link = document.createElement('a');
      link.textContent = text;
      link.href = href;
      nav.append(link);
    }
    return nav;
  }

  private slider(
    text: string,
    options: Options,
    key: NumberKey,
    format: (value: number) => string,
  ): HTMLElement {
    const label = document.createElement('label');
    const value = document.createElement('output');
    const input = document.createElement('input');
    const { min, max, step } = optionRanges[key];
    label.className = 'slider';
    input.type = 'range';
    input.min = `${min}`;
    input.max = `${max}`;
    input.step = `${step}`;
    const showValue = () => (value.textContent = format(options[key]));
    this.refreshers.push(() => {
      input.value = `${options[key]}`;
      showValue();
    });
    input.addEventListener('input', () => {
      options[key] = Number(input.value);
      showValue();
      this.onChange();
    });
    label.append(text, value, input);
    return label;
  }

  private choice(text: string, options: Options, key: ChoiceKey): HTMLElement {
    const label = document.createElement('label');
    const select = document.createElement('select');
    label.className = 'choice';
    const names = Object.entries(optionChoices[key]) as [Options[ChoiceKey], string][];
    select.append(...names.map(([value, name]) => new Option(name, value)));
    this.refreshers.push(() => (select.value = options[key]));
    select.addEventListener('change', () => {
      options[key] = names[select.selectedIndex]![0];
      select.blur();
      this.onChange();
    });
    label.append(text, select);
    return label;
  }

  private checkbox(text: string, options: Options, key: SwitchKey): HTMLElement {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    this.refreshers.push(() => (input.checked = options[key]));
    input.addEventListener('change', () => {
      options[key] = input.checked;
      input.blur();
      this.onChange();
    });
    label.append(input, text);
    return label;
  }
}

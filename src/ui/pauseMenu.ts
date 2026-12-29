import type { config } from '../config';

type Options = typeof config.options;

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

  private checkbox(text: string, options: Options, key: keyof Options): HTMLElement {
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

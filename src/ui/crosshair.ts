import type { HookTarget } from '../physics/hookAim';

/** 갈고리를 걸 수 있는 손 쪽에 괄호가 나타나는 조준점 */
export class Crosshair {
  constructor(private readonly root: HTMLElement) {
    for (const name of ['left', 'dot', 'right']) {
      const part = document.createElement('span');
      part.className = name;
      root.append(part);
    }
  }

  update(left: HookTarget | null, right: HookTarget | null): void {
    this.root.classList.toggle('can-left', left !== null);
    this.root.classList.toggle('can-right', right !== null);
    this.root.classList.toggle('direct', left !== null && !left.assisted);
  }
}

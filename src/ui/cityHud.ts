import type { Collection } from '../game/collection';
import type { District } from '../world/districts';

/** 수집품을 얻었다는 알림이 떠 있는 시간(초) */
const NOTICE_TIME = 2.5;

/** 지금 있는 구역, 모은 수집품, 기술 안내를 보여준다. */
export class CityHud {
  private readonly place = document.createElement('div');
  private readonly note = document.createElement('div');
  private notice = 0;

  constructor(
    root: HTMLElement,
    private readonly hint: HTMLElement,
    private readonly collection: Collection,
  ) {
    this.place.className = 'place';
    this.note.className = 'note';
    root.append(this.place, this.note);
  }

  celebrate(): void {
    this.notice = NOTICE_TIME;
  }

  update(district: District | null, hint: string | null, dt: number, challenging: boolean): void {
    // 도전 중에는 그 자리에 기록을 보여준다. 수집품 알림만 남긴다.
    this.place.hidden = challenging;
    this.note.hidden = challenging && this.notice <= 0;
    this.place.textContent = district?.name ?? '시험 구역';
    this.notice = Math.max(0, this.notice - dt);
    const { count, items } = this.collection;
    this.note.textContent = `${this.notice > 0 ? '수집품을 찾았습니다! ' : '수집품 '}${count}/${items.length}`;
    this.note.classList.toggle('found', this.notice > 0);
    this.hint.textContent = hint ?? '';
    this.hint.hidden = hint === null;
  }
}

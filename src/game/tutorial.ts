import type { DistrictId } from '../world/districts';

export interface TutorialState {
  speed: number;
  /** 뛴 적이 있는지, 버니합에 성공한 적이 있는지 */
  jumped: boolean;
  doubleJumped: boolean;
  bhopped: boolean;
  roped: boolean;
  reeling: boolean;
  wallRunning: boolean;
  surfing: boolean;
  mapOpened: boolean;
  district: DistrictId | null;
}

interface Lesson {
  district: DistrictId;
  text: string;
  isDone: (state: TutorialState) => boolean;
}

/** 이 시간(초) 동안 떠 있던 안내는 해내지 못해도 넘어간다. */
const TIMEOUT = 25;

const lessons: readonly Lesson[] = [
  { district: 'home', text: 'WASD로 달리세요. 초록 화살표가 길을 알려 줍니다', isDone: (s) => s.speed > 8 },
  { district: 'home', text: 'Space로 옥상 사이를 뛰어넘으세요', isDone: (s) => s.jumped },
  { district: 'home', text: '공중에서 Space를 한 번 더 누르면 더블점프입니다', isDone: (s) => s.doubleJumped },
  { district: 'home', text: '착지하는 순간 Space를 다시 누르면 속도가 유지됩니다', isDone: (s) => s.bhopped },
  { district: 'home', text: 'M 키로 도시 지도를 볼 수 있습니다', isDone: (s) => s.mapOpened },
  { district: 'office', text: '노란 탑을 보고 마우스 왼쪽(Q)이나 오른쪽(E)을 누르고 있으면 갈고리가 걸립니다', isDone: (s) => s.roped },
  { district: 'office', text: '로프를 건 채 Shift를 누르면 감으며 끌려갑니다', isDone: (s) => s.roped && s.reeling },
  { district: 'office', text: '건물 벽의 경사면에 내려앉아 W로 가속하고, 끝에서 Space로 뛰어 속도를 이어 가세요', isDone: (s) => s.surfing },
  { district: 'site', text: '주황색 경사 옆면에 올라타 W를 누르고 있으면 미끄러지며 빨라집니다', isDone: (s) => s.surfing },
  { district: 'tower', text: '벽에 비스듬히 뛰어 W를 누르고 있으면 벽을 달립니다. Space로 벽을 차세요', isDone: (s) => s.wallRunning },
];

/** 지금 있는 구역에 필요한 기술을 하나씩 알려 준다. 해낸 기술은 다시 알려 주지 않는다. */
export class Tutorial {
  private readonly finished = new Set<Lesson>();
  private showing: Lesson | null = null;
  private shownFor = 0;

  update(state: TutorialState, dt: number): string | null {
    for (const lesson of lessons) if (lesson.isDone(state)) this.finished.add(lesson);
    if (this.showing && this.shownFor > TIMEOUT) this.finished.add(this.showing);

    const next =
      lessons.find((l) => l.district === state.district && !this.finished.has(l)) ?? null;
    this.shownFor = next === this.showing ? this.shownFor + dt : 0;
    this.showing = next;
    return next?.text ?? null;
  }
}

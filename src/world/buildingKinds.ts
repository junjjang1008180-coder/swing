import { vec3, type Vec3 } from '../physics/vec3';
import { isRamp, type BoxLook, type BoxShape, type Shape } from './shapes';

/** 같은 모델을 쓰는 건물의 종류. 이름이 public/models/의 파일 이름이다. */
export interface BuildingKind {
  name: string;
  title: string;
  look: BoxLook;
  /** 모델의 크기. x는 가로, y는 높이, z는 깊이. */
  size: Vec3;
}

const kind = (name: string, title: string, look: BoxLook, size: Vec3): BuildingKind => ({
  name,
  title,
  look,
  size,
});

export const buildingKinds: readonly BuildingKind[] = [
  kind('home-low', '주택가 낮은 빌딩', 'home', vec3(19.4, 33, 19.4)),
  kind('home-mid', '주택가 중간 빌딩', 'home', vec3(19.4, 35, 19.4)),
  kind('home-high', '주택가 높은 빌딩', 'home', vec3(19.4, 37, 19.4)),
  kind('office-low', '도심 낮은 빌딩', 'office', vec3(29.5, 58.5, 29.5)),
  kind('office-high', '도심 높은 빌딩', 'office', vec3(29.5, 63.5, 29.5)),
  kind('tower-body-1', '초고층 아래층 (가장 낮음)', 'podium', vec3(30, 54, 30)),
  kind('tower-body-2', '초고층 아래층', 'podium', vec3(30, 66, 30)),
  kind('tower-body-3', '초고층 아래층', 'podium', vec3(30, 80, 30)),
  kind('tower-body-4', '초고층 아래층', 'podium', vec3(30, 95, 30)),
  kind('tower-body-5', '초고층 아래층', 'podium', vec3(30, 115, 30)),
  kind('tower-body-6', '초고층 아래층 (가장 높음)', 'podium', vec3(30, 145, 30)),
  kind('tower-top-low', '초고층 꼭대기층 (낮음)', 'tower', vec3(24, 11.5, 24)),
  kind('tower-top-high', '초고층 꼭대기층 (높음)', 'tower', vec3(24, 14.5, 24)),
  kind('antenna', '옥상 통신탑. 로프를 거는 곳', 'mast', vec3(2.5, 16, 2.5)),
  kind('site-deck', '공사장 바닥판', 'site', vec3(26, 35.5, 26)),
  kind('site-deck-high', '공사장 높은 바닥판', 'site', vec3(26, 47.5, 26)),
  kind('site-plank', '공사장 발판 받침', 'site', vec3(14, 36.5, 8)),
  kind('site-bridge', '공사장 다리 받침', 'site', vec3(10, 39.5, 7)),
  kind('crane-mast', '크레인 기둥. 로프를 거는 곳', 'mast', vec3(3, 63.5, 3)),
  kind('crane-arm', '크레인 팔. 로프를 거는 곳', 'mast', vec3(54, 3, 3)),
];

export interface KindMatch {
  kind: BuildingKind;
  /** 가로와 깊이가 바뀌어 90도 돌려 놓아야 하는지 */
  turned: boolean;
}

/** 이보다 많이 늘여야 하면 맞는 종류가 없는 것으로 본다. */
const MAX_STRETCH = 1.25;

const stretch = (a: number, b: number) => Math.max(a / b, b / a);

/** 크기가 가장 비슷한 종류를 찾는다. 충돌 모양은 바꾸지 않는다. 맞는 것이 없으면 회색 도형으로 둔다. */
export function matchKind({ look, size, road }: BoxShape): KindMatch | null {
  if (road || !look) return null;
  let best: KindMatch | null = null;
  let least = MAX_STRETCH;
  for (const kind of buildingKinds) {
    if (kind.look !== look) continue;
    for (const turned of [false, true]) {
      const [width, depth] = turned ? [size.z, size.x] : [size.x, size.z];
      const most = Math.max(
        stretch(width, kind.size.x),
        stretch(size.y, kind.size.y),
        stretch(depth, kind.size.z),
      );
      if (most < least) {
        least = most;
        best = { kind, turned };
      }
    }
  }
  return best;
}

/** 이 모양들을 그리는 데 필요한 종류 */
export function kindsIn(shapes: readonly Shape[]): BuildingKind[] {
  const used = new Set(shapes.map((shape) => (isRamp(shape) ? undefined : matchKind(shape)?.kind)));
  return buildingKinds.filter((kind) => used.has(kind));
}

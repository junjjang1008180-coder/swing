import { addScaled, normalize, vec3, type Vec3 } from '../physics/vec3';
import { districtAt, type DistrictId } from './districts';
import { gapBetween, jumpRoute, topOf } from './roofs';
import type { BoxShape } from './shapes';

export interface Medals {
  gold: number;
  silver: number;
  bronze: number;
}

/** 시작점에서 체크포인트를 차례로 지나 도착점까지 가는 기록 도전 */
export interface Challenge {
  id: string;
  name: string;
  /** 도시 전체를 가로지르면 null */
  district: DistrictId | null;
  /** 시작점, 체크포인트들, 도착점. 모두 옥상 바닥 위의 점이다. */
  points: readonly Vec3[];
  /** 메달 기준 시간(초). 임시값이며 플레이한 기록으로 조절한다. */
  medals: Medals;
}

interface Plan {
  id: string;
  name: string;
  district: DistrictId | null;
  /** 지나갈 자리(x, z). 각 자리에서 가장 가까운 옥상을 잇는다. */
  via: readonly (readonly [number, number])[];
  /** 체크포인트 사이의 옥상 수 */
  every: number;
  medals: Medals;
}

const plans: readonly Plan[] = [
  { id: 'home-1', name: '골목 달리기', district: 'home', via: [[-440, 350], [-180, 400]], every: 4, medals: { gold: 22, silver: 30, bronze: 45 } },
  { id: 'home-2', name: '언덕 넘기', district: 'home', via: [[-60, 440], [-140, 300], [-40, 140]], every: 4, medals: { gold: 28, silver: 38, bronze: 58 } },
  { id: 'office-1', name: '큰길 건너기', district: 'office', via: [[70, 170], [270, 170]], every: 2, medals: { gold: 16, silver: 22, bronze: 35 } },
  { id: 'office-2', name: '통신탑 순회', district: 'office', via: [[430, 70], [430, 270], [270, 430]], every: 2, medals: { gold: 32, silver: 44, bronze: 66 } },
  { id: 'site-1', name: '자재 운반로', district: 'site', via: [[-430, -30], [-430, -270]], every: 3, medals: { gold: 32, silver: 44, bronze: 66 } },
  { id: 'site-2', name: '크레인 숲', district: 'site', via: [[-30, -170], [-170, -330], [-330, -470]], every: 3, medals: { gold: 42, silver: 58, bronze: 85 } },
  { id: 'tower-1', name: '하늘길 오르기', district: 'tower', via: [[130, -130], [330, -330]], every: 2, medals: { gold: 32, silver: 44, bronze: 66 } },
  { id: 'tower-2', name: '꼭대기에서 내려오기', district: 'tower', via: [[470, -470], [470, -230], [330, -130]], every: 2, medals: { gold: 32, silver: 44, bronze: 66 } },
  { id: 'city', name: '도시 횡단', district: null, via: [[-470, 470], [-30, 230], [130, 130], [330, -70], [470, -430]], every: 5, medals: { gold: 140, silver: 190, bronze: 290 } },
];

const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** 달려서 뛰거나, 통신탑에 로프를 걸어 건널 수 있는 두 옥상인지 */
function canCross(from: BoxShape, to: BoxShape): boolean {
  const gap = gapBetween(from, to);
  const rise = topOf(to) - topOf(from);
  const hasMast = to.look === 'office' || to.look === 'tower';
  return (gap <= 7.5 && rise <= 1.5) || (hasMast && gap <= 28.5 && rise <= 20);
}

/** 옥상 위에서 다음 옥상 쪽으로 조금 나간 자리. 한가운데의 통신탑을 피한다. */
function pointOn(roof: BoxShape, next: BoxShape): Vec3 {
  const toward = normalize(vec3(next.base.x - roof.base.x, 0, next.base.z - roof.base.z));
  const reach = Math.max(0, Math.min(roof.size.x, roof.size.z) / 2 - 4);
  return addScaled(vec3(roof.base.x, topOf(roof), roof.base.z), toward, Math.min(reach, 7));
}

/** 도전과, 그 도전이 밟는 옥상들. 옥상은 길을 검사할 때 쓴다. */
export function createChallenges(roofs: readonly BoxShape[]): {
  challenges: Challenge[];
  routes: Map<string, BoxShape[]>;
} {
  const routes = new Map<string, BoxShape[]>();
  const challenges = plans.flatMap(({ via, every, ...plan }) => {
    const usable = roofs.filter(
      ({ base, size }) =>
        Math.min(size.x, size.z) >= 8 && (!plan.district || districtAt(base)?.id === plan.district),
    );
    const stops = via.map(([x, z]) => {
      const at = vec3(x, 0, z);
      return usable
        .filter(({ size }) => size.x > 15 && size.z > 15)
        .reduce((best, roof) => (flat(roof.base, at) < flat(best.base, at) ? roof : best));
    });
    const route = [stops[0]!];
    for (const [i, stop] of stops.slice(1).entries()) {
      const leg = jumpRoute(usable, stops[i]!, (roof) => roof === stop, canCross);
      // 시드를 바꿔 길이 끊긴 도전은 만들지 않는다.
      if (!leg) return [];
      route.push(...leg.slice(1));
    }
    routes.set(plan.id, route);

    const last = route.length - 1;
    const points = route.flatMap((roof, i) => {
      const isStop = i === 0 || i === last || (i % every === 0 && last - i >= 2);
      return isStop ? [pointOn(roof, route[i + 1] ?? route[i - 1]!)] : [];
    });
    return [{ ...plan, points }];
  });
  return { challenges, routes };
}

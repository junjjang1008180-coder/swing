import { config } from '../config';
import { vec3, type Vec3 } from '../physics/vec3';
import { blocks, type Random } from './blocks';
import { createChallenges } from './challenges';
import { districtAt, districts, type DistrictId } from './districts';
import { createFloor } from './floor';
import { gapBetween, isRoof, jumpRoute, topOf } from './roofs';
import { isRamp, type Arrow, type BoxShape, type Scene, type Shape } from './shapes';
import { createShortcuts } from './shortcuts';
import { trialZone } from './trialZone';
import { createWallRails } from './wallRails';

/** 같은 시드에서 항상 같은 순서로 나오는 0 이상 1 미만의 난수(mulberry32) */
function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 시작 옥상에서 뛰어서 갈 수 있는 이웃 구역까지의 길 */
function guideRoutes(roofs: readonly BoxShape[], start: BoxShape): BoxShape[][] {
  return (['office', 'site'] as const).flatMap((id) => {
    const isGoal = (roof: BoxShape) => districtAt(roof.base)?.id === id;
    // 도심은 높아서 뛰어오를 수 없으므로 그 앞 옥상까지 간 뒤 로프로 오른다.
    const beside = (roof: BoxShape) => id !== 'office' || roof.base.x > -20;
    const route = jumpRoute(roofs, start, (roof) => isGoal(roof) || (id === 'office' && beside(roof)), (from, to) =>
      gapBetween(from, to) <= 9 && topOf(to) - topOf(from) <= 1.5);
    if (!route) return [];
    const last = route.at(-1)!;
    if (isGoal(last)) return [route];
    const next = roofs
      .filter(isGoal)
      .sort((a, b) => distance(a.base, last.base) - distance(b.base, last.base))[0]!;
    return [[...route, next]];
  });
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** 다음 옥상을 가리키는 화살표. 지금 옥상의 나가는 쪽 가장자리 가까이에 둔다. */
function arrowsAlong(route: readonly BoxShape[]): Arrow[] {
  return route.slice(1).map((next, i) => {
    const from = route[i]!;
    const dx = next.base.x - from.base.x;
    const dz = next.base.z - from.base.z;
    const length = Math.hypot(dx, dz);
    const reach = Math.min(from.size.x, from.size.z) / 2 - 4;
    return {
      at: vec3(from.base.x + (dx / length) * reach, topOf(from), from.base.z + (dz / length) * reach),
      yaw: Math.atan2(-dx, -dz),
      route: 'safe',
    };
  });
}

/** 구역마다 지름길 위에 2개, 옥상 귀퉁이에 3개 */
function placeCollectibles(
  id: DistrictId,
  roofs: readonly BoxShape[],
  shortcuts: readonly { entrance: Vec3; exit: Vec3 }[],
  random: Random,
): Vec3[] {
  const exits = shortcuts
    .filter(({ entrance }) => districtAt(entrance)?.id === id)
    .map(({ exit }) => vec3(exit.x, exit.y + 1.2, exit.z));
  const own = roofs.filter(({ base, size }) => districtAt(base)?.id === id && size.x > 12 && size.z > 12);
  const picked: BoxShape[] = [];
  while (picked.length < 3) {
    const roof = own[Math.floor(random() * own.length)]!;
    if (picked.every((other) => distance(other.base, roof.base) > 120)) picked.push(roof);
  }
  return [
    ...exits,
    ...picked.map((roof) => {
      const side = () => (random() < 0.5 ? -1 : 1);
      return vec3(
        roof.base.x + side() * (roof.size.x / 2 - 1.5),
        topOf(roof) + 1.2,
        roof.base.z + side() * (roof.size.z / 2 - 1.5),
      );
    }),
  ];
}

/** 1km x 1km 도시. 시드가 같으면 항상 같은 도시가 나온다. */
export function createCity(seed: number): Scene {
  const { size, chunkSize, start } = config.city;
  const random = seededRandom(seed);
  const buildings: Shape[] = [];
  for (let x = (chunkSize - size) / 2; x < size / 2; x += chunkSize) {
    for (let z = (chunkSize - size) / 2; z < size / 2; z += chunkSize) {
      const district = districtAt({ x, z });
      if (district) buildings.push(...blocks[district.id]({ x, z }, random));
    }
  }

  const roofs = buildings.filter(isRoof);
  const startRoof = roofs
    .filter(({ base }) => districtAt(base)?.id === 'home')
    .sort((a, b) => distance(a.base, vec3(start.x, 0, start.z)) - distance(b.base, vec3(start.x, 0, start.z)))[0]!;
  const shortcuts = createShortcuts(buildings);
  const routes = guideRoutes(roofs, startRoof);
  const trialBuildings = trialZone.shapes.filter((shape) => isRamp(shape) || !shape.road);
  const { roads, holes } = createFloor(size, [
    ...trialBuildings,
    ...buildings,
    ...shortcuts.flatMap(({ shapes }) => shapes),
  ]);
  const wallRails = createWallRails(buildings, shortcuts.flatMap(({ shapes }) => shapes));
  const { challenges, routes: challengeRoutes } = createChallenges(roofs);
  return {
    spawn: vec3(startRoof.base.x, topOf(startRoof) + 0.05, startRoof.base.z),
    districts,
    routes,
    shortcuts,
    challenges,
    challengeRoutes,
    arrows: [...trialZone.arrows!, ...routes.flatMap(arrowsAlong)],
    collectibles: districts.flatMap(({ id }) => placeCollectibles(id, roofs, shortcuts, random)),
    holes,
    wallRails,
    shapes: [
      ...trialBuildings,
      ...roads,
      ...buildings,
      ...shortcuts.flatMap(({ shapes }) => shapes),
      ...wallRails.flatMap(({ shapes }) => shapes),
    ],
  };
}

export const city: Scene = createCity(config.city.seed);

import { config } from '../config';
import { isRamp, type BoxShape, type Scene, type Shape } from './shapes';
import { trialZone } from './trialZone';

/** 도시 가운데 200m x 200m는 시험 구역이 쓴다. */
const TRIAL_HALF = 100;

/** 같은 시드에서 항상 같은 순서로 나오는 0 이상 1 미만의 난수(mulberry32) */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 청크 한 칸을 골목으로 나누고 필지마다 회색 상자 건물을 세운다. */
function fillBlock(centerX: number, centerZ: number, random: () => number): BoxShape[] {
  const { chunkSize, street, alley, emptyLot, towerChance } = config.city;
  const between = (min: number, max: number) => min + (max - min) * random();
  const inner = chunkSize - street;
  const columns = random() < 0.5 ? 2 : 3;
  const rows = random() < 0.5 ? 2 : 3;
  const width = (inner - alley * (columns - 1)) / columns;
  const length = (inner - alley * (rows - 1)) / rows;
  // 한 블록의 건물은 높이가 비슷해야 옥상을 이어 달릴 수 있다.
  const blockHeight = between(10, 28);

  const buildings: BoxShape[] = [];
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      if (random() < emptyLot) continue;
      const height = random() < towerChance ? between(40, 70) : blockHeight + between(-4, 4);
      const x = centerX - inner / 2 + width / 2 + column * (width + alley);
      const z = centerZ - inner / 2 + length / 2 + row * (length + alley);
      buildings.push({
        base: { x, y: 0, z },
        size: { x: width * between(0.8, 1), y: Math.round(height), z: length * between(0.8, 1) },
      });
    }
  }
  return buildings;
}

/** 1km x 1km 도시. 시드가 같으면 항상 같은 도시가 나온다. */
export function createCity(seed: number): Scene {
  const { size, chunkSize } = config.city;
  const random = seededRandom(seed);
  const shapes: Shape[] = trialZone.shapes.filter((shape) => isRamp(shape) || !shape.road);
  for (let x = (chunkSize - size) / 2; x < size / 2; x += chunkSize) {
    for (let z = (chunkSize - size) / 2; z < size / 2; z += chunkSize) {
      shapes.push({
        base: { x, y: -1, z },
        size: { x: chunkSize, y: 1, z: chunkSize },
        road: true,
      });
      const inTrial = Math.abs(x) < TRIAL_HALF && Math.abs(z) < TRIAL_HALF;
      if (!inTrial) shapes.push(...fillBlock(x, z, random));
    }
  }
  return { ...trialZone, shapes };
}

export const city: Scene = createCity(config.city.seed);

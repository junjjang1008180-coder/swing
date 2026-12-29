import type { BuildingKind } from '../src/world/buildingKinds';

/** docs/MODELS.md 표의 한 줄 */
export const modelRow = ({ name, title, size }: BuildingKind): string =>
  `| \`${name}\` | ${title} | ${size.x} | ${size.z} | ${size.y} |`;

import type { config } from '../config';
import type { Challenge } from '../world/challenges';

/** 짧은 지문(FNV-1a). 내용이 바뀌었는지만 구별하는 데 쓴다. */
export function fingerprint(value: unknown): string {
  const text = JSON.stringify(value, (_, item: unknown) =>
    typeof item === 'number' ? Math.round(item * 1000) / 1000 : item,
  );
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** 코스, 도시 배치, 기록에 영향을 주는 물리 수치 중 하나라도 바뀌면 달라진다. */
export function recordVersion(
  { points }: Challenge,
  cityFingerprint: string,
  { physics, player, surf, wall, rope, challenge }: typeof config,
): string {
  return fingerprint([points, cityFingerprint, physics, player, surf, wall, rope, challenge]);
}

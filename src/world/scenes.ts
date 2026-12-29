import { city } from './city';
import { flatPractice } from './flatPractice';
import { rampPractice } from './rampPractice';
import { ropePractice } from './ropePractice';
import type { Scene } from './shapes';
import { trialZone } from './trialZone';

const scenes: Record<string, { text: string; scene: Scene }> = {
  city: { text: '도시', scene: city },
  trial: { text: '시험 구역', scene: trialZone },
  ropes: { text: '로프 연습장', scene: ropePractice },
  ramps: { text: '경사로 연습장', scene: rampPractice },
  flat: { text: '평지 연습장', scene: flatPractice },
};

/** 주소의 ?scene= 값으로 장면을 고른다. 없으면 도시. */
export function sceneFromUrl(search: string): Scene {
  const name = new URLSearchParams(search).get('scene') ?? 'city';
  return (scenes[name] ?? scenes['city']!).scene;
}

export const sceneLinks = Object.entries(scenes).map(([name, { text }]) => ({
  text,
  href: `?scene=${name}`,
}));

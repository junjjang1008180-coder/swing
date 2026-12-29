import { flatPractice } from './flatPractice';
import { rampPractice } from './rampPractice';
import { ropePractice } from './ropePractice';
import type { Scene } from './shapes';

const scenes: Record<string, { text: string; scene: Scene }> = {
  ropes: { text: '로프 연습장', scene: ropePractice },
  ramps: { text: '경사로 연습장', scene: rampPractice },
  flat: { text: '평지 연습장', scene: flatPractice },
};

/** 주소의 ?scene= 값으로 장면을 고른다. 없으면 가장 최근 연습장. */
export function sceneFromUrl(search: string): Scene {
  const name = new URLSearchParams(search).get('scene') ?? 'ropes';
  return (scenes[name] ?? scenes['ropes']!).scene;
}

export const sceneLinks = Object.entries(scenes).map(([name, { text }]) => ({
  text,
  href: `?scene=${name}`,
}));

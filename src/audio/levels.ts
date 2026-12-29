import { config } from '../config';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** 속도(m/s)에 따른 바람 소리의 크기(0~1)와 밝기(Hz). 빠를수록 크고 날카롭다. */
export function windLevel(speed: number): { gain: number; cutoff: number } {
  const { fromSpeed, fullSpeed, lowCutoff, highCutoff } = config.audio.wind;
  const amount = clamp01((speed - fromSpeed) / (fullSpeed - fromSpeed));
  return { gain: amount ** 1.1, cutoff: lowCutoff * (highCutoff / lowCutoff) ** amount };
}

/** 착지 충격(m/s)에 따른 소리 크기(0~1) */
export function landVolume(impact: number): number {
  const { quietImpact, loudImpact } = config.audio.land;
  return clamp01((impact - quietImpact) / (loudImpact - quietImpact));
}

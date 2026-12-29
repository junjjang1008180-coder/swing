import { expect, it } from 'vitest';
import { formatGain, formatSpeed, speedColor } from '../src/ui/speedometer';

it('속도를 km/h로 바꾸고 정한 배율만큼 키워 정수로 표시한다', () => {
  expect(formatSpeed(0, 2)).toBe('0');
  expect(formatSpeed(10, 1)).toBe('36');
  expect(formatSpeed(10, 2)).toBe('72');
});

it('버니합 증감을 속도와 같은 단위와 부호로 표시한다', () => {
  expect(formatGain(1.5, 2)).toBe('+11');
  expect(formatGain(-0.5, 2)).toBe('-4');
  expect(formatGain(-0.01, 2)).toBe('+0');
});

it('속도에 따라 색이 바뀐다', () => {
  expect(speedColor(0, 120)).not.toBe(speedColor(60, 120));
  expect(speedColor(60, 120)).not.toBe(speedColor(120, 120));
  expect(speedColor(500, 120)).toBe(speedColor(120, 120));
});

import { expect, it } from 'vitest';
import { formatGain, speedColor } from '../src/ui/speedometer';

it('버니합 증감을 km/h 정수와 부호로 표시한다', () => {
  expect(formatGain(3 / 3.6)).toBe('+3');
  expect(formatGain(-3 / 3.6)).toBe('-3');
  expect(formatGain(-0.01)).toBe('+0');
});

it('속도에 따라 색이 바뀐다', () => {
  expect(speedColor(0, 120)).not.toBe(speedColor(60, 120));
  expect(speedColor(60, 120)).not.toBe(speedColor(120, 120));
  expect(speedColor(500, 120)).toBe(speedColor(120, 120));
});

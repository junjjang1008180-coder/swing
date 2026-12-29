import { expect, it } from 'vitest';
import { formatGain, formatSpeed, speedColor } from '../src/ui/speedometer';

it('속도를 m/s로 소수점 한 자리까지 표시한다', () => {
  expect(formatSpeed(0)).toBe('0.0');
  expect(formatSpeed(12.34)).toBe('12.3');
});

it('버니합 증감을 m/s와 부호로 표시한다', () => {
  expect(formatGain(3.14)).toBe('+3.1');
  expect(formatGain(-0.52)).toBe('-0.5');
  expect(formatGain(-0.01)).toBe('+0.0');
});

it('속도에 따라 색이 바뀐다', () => {
  expect(speedColor(0, 120)).not.toBe(speedColor(60, 120));
  expect(speedColor(60, 120)).not.toBe(speedColor(120, 120));
  expect(speedColor(500, 120)).toBe(speedColor(120, 120));
});

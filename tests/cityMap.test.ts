import { expect, it } from 'vitest';
import { mapPoint } from '../src/ui/cityMap';

it('지도는 뒤집히지 않는다. -Z가 위쪽, +X가 오른쪽이다', () => {
  expect(mapPoint({ x: -500, z: -500 }, 600)).toEqual({ x: 0, y: 0 });
  expect(mapPoint({ x: 500, z: 500 }, 600)).toEqual({ x: 600, y: 600 });
  expect(mapPoint({ x: 0, z: -250 }, 600)).toEqual({ x: 300, y: 150 });
});

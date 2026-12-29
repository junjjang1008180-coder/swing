import { describe, expect, it } from 'vitest';
import { Look } from '../src/input/look';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { FixedStepper } from '../src/physics/fixedStepper';
import { lerpVec3 } from '../src/physics/vec3';
import { config } from '../src/config';
import { flatPractice } from '../src/world/flatPractice';

function countSteps(fps: number, seconds: number): number {
  const stepper = new FixedStepper(120, 0.1);
  let steps = 0;
  for (let i = 0; i < fps * seconds; i++) stepper.advance(1 / fps, () => steps++);
  return steps;
}

describe('고정 물리 루프', () => {
  it.each([30, 60, 144])('%i fps에서도 10초에 약 1200번 계산한다', (fps) => {
    expect(Math.abs(countSteps(fps, 10) - 1200)).toBeLessThanOrEqual(1);
  });

  it('남은 시간을 보간 비율로 돌려준다', () => {
    const stepper = new FixedStepper(120, 0.1);
    expect(stepper.advance(1.5 / 120, () => {})).toBeCloseTo(0.5);
  });

  it('오래 멈춘 뒤에도 최대 0.1초만 따라잡는다', () => {
    let steps = 0;
    new FixedStepper(120, 0.1).advance(10, () => steps++);
    expect(steps).toBeLessThanOrEqual(12);
    expect(steps).toBeGreaterThanOrEqual(11);
  });
});

it('두 위치 사이를 보간한다', () => {
  expect(lerpVec3({ x: 0, y: 2, z: 4 }, { x: 4, y: 4, z: 0 }, 0.25)).toEqual({ x: 1, y: 2.5, z: 3 });
});

it('시선의 위아래 각도를 제한하고 오른쪽 이동은 오른쪽을 본다', () => {
  const look = new Look(0.01, 89);
  look.move(10, -10000);
  expect(look.yaw).toBeLessThan(0);
  expect(look.pitch).toBeCloseTo((89 * Math.PI) / 180);
});

it('충돌체가 배치 데이터와 같은 위치에 있다', async () => {
  const world = await CollisionWorld.create(flatPractice.shapes, config.player);
  const down = { x: 0, y: -1, z: 0 };
  expect(world.raycast({ x: 0, y: 5, z: 0 }, down, 20)).toBeCloseTo(5);
  expect(world.raycast({ x: 12, y: 5, z: 0 }, down, 20)).toBeCloseTo(1);
  expect(world.raycast({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, 5)).toBeNull();
});

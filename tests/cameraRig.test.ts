import { expect, it } from 'vitest';
import { config } from '../src/config';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { findHook } from '../src/physics/hookAim';
import { addScaled, cross, dot, length, vec3 } from '../src/physics/vec3';
import { CameraRig } from '../src/render/cameraRig';

const eye = vec3(0, 5, 0);

it('3인칭 카메라는 뒤로 물러나고, 뒤에 벽이 있으면 그 앞에서 멈춘다', async () => {
  const world = await CollisionWorld.create(
    [{ base: vec3(0, 0, 3), size: vec3(40, 20, 2) }],
    config.player,
  );
  const rig = new CameraRig(world, config.thirdPerson);
  rig.update(eye, Math.PI, 0, true, 1);
  expect(rig.position.z).toBeCloseTo(-config.thirdPerson.distance, 2);
  rig.update(eye, 0, 0, true, 1);
  expect(rig.position.z).toBeGreaterThan(1);
  expect(rig.position.z).toBeLessThan(2);
  rig.update(eye, 0, 0, false, 1);
  expect(rig.position).toEqual(eye);
});

it('3인칭에서도 화면 중앙이 가리키는 곳에 갈고리가 걸린다', async () => {
  const world = await CollisionWorld.create(
    [{ base: vec3(0, 0, -30), size: vec3(80, 60, 2) }],
    config.player,
  );
  const rig = new CameraRig(world, config.thirdPerson);
  for (const [yaw, pitch] of [[0, 0], [0.4, 0.3], [-0.5, 0.5]] as const) {
    rig.update(eye, yaw, pitch, true, 1);
    const aim = rig.aim(eye, yaw, pitch, config.rope.maxLength);
    const { point } = findHook(world, eye, aim.yaw, aim.pitch, 'left', config.rope)!;
    // 걸린 지점이 카메라 정면의 직선 위에 있어야 한다.
    const forward = vec3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    );
    const to = addScaled(point, rig.position, -1);
    expect(dot(to, forward)).toBeGreaterThan(0);
    expect(length(cross(to, forward))).toBeLessThan(0.05);
  }
});

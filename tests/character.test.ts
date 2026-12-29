import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { vec3 } from '../src/physics/vec3';
import { Character, type CharacterPose } from '../src/render/character';

const still: CharacterPose = {
  feet: vec3(3, 10, -4),
  yaw: 0.7,
  roll: 0,
  velocity: vec3(0, 0, 0),
  running: true,
  ropes: { left: null, right: null },
};
const settle = (character: Character, pose: CharacterPose, frames = 120) => {
  for (let i = 0; i < frames; i++) character.update(pose, 1 / 60);
  character.object.updateMatrixWorld(true);
};
const rope = (x: number, y: number, z: number) => ({ anchor: vec3(x, y, z) }) as CharacterPose['ropes']['left'];

describe('캐릭터', () => {
  it('서 있을 때 발이 바닥에 닿고 충돌 크기보다 크지 않다', () => {
    const character = new Character();
    settle(character, still);
    const { min, max } = new THREE.Box3().setFromObject(character.figure, true);
    expect(min.y).toBeGreaterThan(still.feet.y - 0.03);
    expect(min.y).toBeLessThan(still.feet.y + 0.04);
    expect(max.y - still.feet.y).toBeGreaterThan(1.6);
    expect(max.y - still.feet.y).toBeLessThan(config.player.capsuleHeight + 0.05);
  });

  it.each(['left', 'right'] as const)('%s 팔을 레이저가 꽂힌 쪽으로 곧게 뻗는다', (hand) => {
    const character = new Character();
    const anchor = vec3(-8, 30, -25);
    settle(character, { ...still, running: false, velocity: vec3(0, 0, -20), ropes: { left: null, right: null, [hand]: rope(anchor.x, anchor.y, anchor.z) } });
    const shoulder = character.shoulderPosition(hand, new THREE.Vector3());
    const tip = character.handPosition(hand, new THREE.Vector3());
    const reach = tip.clone().sub(shoulder);
    const toAnchor = new THREE.Vector3(anchor.x, anchor.y, anchor.z).sub(shoulder);
    expect(reach.length()).toBeGreaterThan(0.5);
    expect(reach.angleTo(toAnchor)).toBeLessThan(0.05);
  });

  it('달리면 두 다리가 번갈아 앞으로 나간다', () => {
    const character = new Character();
    const seen = new Set<number>();
    for (let i = 0; i < 90; i++) {
      character.update({ ...still, yaw: 0, velocity: vec3(0, 0, -11) }, 1 / 60);
      const [left, right] = (['left', 'right'] as const).map((side) => character.footPosition(side, new THREE.Vector3()).z);
      if (Math.abs(left! - right!) > 0.3) seen.add(Math.sign(left! - right!));
    }
    expect(seen.size).toBe(2);
  });

  it('빛의 띠는 움직이는 반대쪽으로 끌리고, 순간이동하면 길게 늘어나지 않는다', () => {
    const character = new Character();
    let z = 0;
    for (let i = 0; i < 60; i++) {
      z -= 0.3;
      character.update({ ...still, yaw: 0, feet: vec3(0, 10, z), velocity: vec3(0, 0, -18), running: false }, 1 / 60);
    }
    expect(character.ribbonTip().z).toBeGreaterThan(z + 0.6);
    character.update({ ...still, feet: vec3(300, 50, 300) }, 1 / 60);
    expect(character.ribbonTip().distanceTo(new THREE.Vector3(300, 51, 300))).toBeLessThan(2.5);
  });
});

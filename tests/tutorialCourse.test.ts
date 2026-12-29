import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { Session } from '../src/game/session';
import { TutorialCourse } from '../src/game/tutorialCourse';
import { CollisionWorld } from '../src/physics/collisionWorld';
import { NO_INPUT, Player, type PlayerInput } from '../src/physics/player';
import { addScaled, vec3, type Vec3 } from '../src/physics/vec3';
import { sceneFromUrl, sceneLinks } from '../src/world/scenes';
import { tutorialScene } from '../src/world/tutorialScene';
import { toward } from './roofBot';

const DT = 1 / config.physics.hz;
const steps = tutorialScene.lessons!;
let world: CollisionWorld;
beforeAll(async () => {
  world = await CollisionWorld.create(tutorialScene.shapes, config.player);
});
const setUp = () => {
  const player = new Player(world, config.player, { autoJump: false }, tutorialScene.spawn);
  return { player, session: new Session(tutorialScene, player), course: new TutorialCourse(steps) };
};
const topOf = ({ base, size }: { base: Vec3; size: Vec3 }) => vec3(base.x, base.y + size.y, base.z);

describe('튜토리얼 진행', () => {
  const state = { ground: null, bhops: 0, falls: 0 };

  it('기술마다 안내가 하나씩 있고 메뉴에서 갈 수 있다', () => {
    const text = steps.map((step) => step.text).join('\n');
    for (const word of ['WASD', 'Space', '한 번 더', '착지', '벽', '갈고리', 'Shift', '경사', '구멍']) expect(text).toContain(word);
    expect(sceneFromUrl('?scene=tutorial')).toBe(tutorialScene);
    expect(sceneLinks.some(({ href }) => href === '?scene=tutorial')).toBe(true);
  });

  it('다음 발판을 밟으면 넘어가고, 앞질러 가면 그 다음 안내로 건너뛴다', () => {
    const course = new TutorialCourse(steps);
    expect(course.text).toContain(`1/${steps.length}`);
    expect(course.update(state)).toBe(false);
    expect(course.update({ ...state, ground: steps[0]!.reach! })).toBe(true);
    expect(course.text).toContain(steps[1]!.text);
    const later = steps.findLastIndex((step) => step.reach);
    course.update({ ...state, ground: steps[later]!.reach! });
    expect(course.text).toContain(steps[later + 1]!.text);
    // 되돌아가도 안내는 뒤로 가지 않는다.
    course.update({ ...state, ground: steps[0]!.reach! });
    expect(course.text).toContain(steps[later + 1]!.text);
    course.restart();
    expect(course.text).toContain(steps[0]!.text);
  });

  it('횟수를 채워야 하는 안내는 그 안내가 뜬 뒤부터 센다', () => {
    const course = new TutorialCourse(steps);
    const at = steps.findIndex((step) => step.count?.of === 'bhops');
    course.update({ ...state, ground: steps[at - 1]!.reach!, bhops: 7 });
    const { times } = steps[at]!.count!;
    expect(course.text).toContain(`0/${times}`);
    course.update({ ...state, bhops: 8 });
    expect(course.text).toContain(`1/${times}`);
    expect(course.update({ ...state, bhops: 7 + times })).toBe(true);
    expect(course.text).toContain(steps[at + 1]!.text);
  });
});

it('실제 물리로 배운 기술만 써서 끝까지 갈 수 있다', () => {
  const { player, session, course } = setUp();
  const seen: string[] = [];
  let hold = 0;
  let release = false;
  for (let i = 0; i < 150 / DT && !course.finished; i++) {
    const step = steps[course.index]!;
    const p = player.position;
    const id = step.id;
    if (seen.at(-1) !== id) {
      seen.push(id);
      hold = 0;
      release = false;
    }
    hold++;
    const goal = step.reach ? topOf(step.reach) : vec3(p.x, 0, p.z - 50);
    let { yaw } = toward(vec3(p.x, 0, p.z), vec3(goal.x, 0, goal.z));
    const ahead = vec3(p.x - Math.sin(yaw) * 0.6, p.y + 1, p.z - Math.cos(yaw) * 0.6);
    const atEdge = player.grounded && world.raycast(ahead, vec3(0, -1, 0), 1.6) === null;
    const input: { -readonly [K in keyof PlayerInput]?: PlayerInput[K] } = { forward: 1, jumpPressed: atEdge };
    const over = Math.abs(p.z - goal.z) < (step.reach?.size.z ?? 0) / 2 - 0.5;
    if (id === 'double') input.jumpPressed = atEdge || (!player.grounded && player.velocity.y < 1 && !over);
    if (id === 'bhop') {
      // 발판 안에서 왔다 갔다 하며 연속으로 뛴다.
      yaw = Math.floor(hold / 480) % 2 === 0 ? 0 : Math.PI;
      input.jumpPressed = player.grounded;
    }
    if (id === 'wall') {
      yaw = p.z > 64 ? toward(p, vec3(3.4, 0, 60)).yaw : -0.2;
      if (p.z < 62 && !player.wallNormal && p.z < 40) yaw = toward(p, goal).yaw;
      input.jumpPressed = atEdge || (player.wallNormal !== null && p.z < 46) || (p.z < 44 && !player.wallNormal && player.velocity.y < 0 && !over);
    }
    if (id === 'rope' || id === 'reel') {
      const target = step.hook!;
      const flying = !player.grounded;
      // 발판 한가운데 줄로 옮긴 뒤 곧게 달린다.
      if (!flying) yaw = Math.max(-1, Math.min(1, p.x * 0.4));
      release ||= id === 'rope' ? p.z < target.z - 7 : p.y > goal.y + 0.4 && over;
      input.hooks = { left: flying && !release, right: false };
      input.aim = toward(addScaled(p, vec3(0, 1, 0), config.player.eyeHeight), target);
      if (release && id === 'rope') input.jumpPressed = player.velocity.y < 0 && !over;
      input.reel = id === 'reel';
    }
    if (id === 'rail') {
      yaw = p.z > -84 ? toward(p, vec3(6, 0, -90)).yaw : 0;
      input.right = p.z < -86 && p.z > -168 ? 0.3 : 0;
      input.jumpPressed = player.surfing && p.z < -167;
      if (p.z < -170) yaw = toward(p, goal).yaw;
    }
    input.yaw = yaw;
    session.step({ ...NO_INPUT, ...input }, DT);
    course.update({ ground: player.ground, bhops: player.lastBhop?.count ?? 0, falls: session.falls });
    if (id !== 'fall') expect(session.falls, `${id} ${JSON.stringify(p)}`).toBe(0);
  }
  expect(course.finished, `${seen.at(-1)} ${JSON.stringify(player.position)}`).toBe(true);
  expect(seen).toEqual(steps.map(({ id }) => id));
  expect(session.falls).toBe(1);
});

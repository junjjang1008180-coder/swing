import './style.css';
import { config } from './config';
import { Look } from './input/look';
import { setupPointerLock } from './input/pointerLock';
import { CollisionWorld } from './physics/collisionWorld';
import { FixedStepper } from './physics/fixedStepper';
import { Simulation } from './physics/simulation';
import { View } from './render/view';
import { DebugStats } from './ui/debugStats';
import { testScene, testSpawn } from './world/testScene';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} 요소가 없습니다`);
  return found as T;
}

async function start(): Promise<void> {
  const canvas = element<HTMLCanvasElement>('game');
  const message = element('message');

  // 0단계에서는 충돌체를 만들기만 한다. 이동과 함께 1단계에서 쓴다.
  await CollisionWorld.create(testScene);

  const view = new View(canvas, testScene);
  const stats = new DebugStats(element('stats'));
  const look = new Look(config.view.mouseSensitivity, config.view.maxPitchDeg);
  const simulation = new Simulation(testSpawn);
  const stepper = new FixedStepper(config.physics.hz, config.physics.maxFrameTime);

  let paused = true;
  let alpha = 0;
  message.textContent = '클릭해서 시작';
  setupPointerLock(canvas, {
    onMove: (dx, dy) => look.move(dx, dy),
    onChange: (locked) => {
      paused = !locked;
      message.hidden = locked;
      message.textContent = '일시정지 - 클릭해서 계속';
    },
    onError: () => {
      message.textContent = '포인터를 잠그지 못했습니다. 잠시 후 다시 클릭하세요';
    },
  });

  let last = performance.now();
  const frame = (now: number) => {
    const frameTime = (now - last) / 1000;
    last = now;
    if (!paused) alpha = stepper.advance(frameTime, (dt) => simulation.step(dt));
    view.render(simulation.interpolatedPosition(alpha), look.yaw, look.pitch);
    stats.update(frameTime, view.drawCalls);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((error: unknown) => {
  console.error(error);
  element('message').textContent = '게임을 시작하지 못했습니다. 콘솔을 확인하세요';
});

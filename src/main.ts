import './style.css';
import { config } from './config';
import { Keyboard } from './input/keyboard';
import { Look } from './input/look';
import { setupPointerLock } from './input/pointerLock';
import { CollisionWorld } from './physics/collisionWorld';
import { FixedStepper } from './physics/fixedStepper';
import { Player } from './physics/player';
import { View } from './render/view';
import { DebugStats } from './ui/debugStats';
import { PauseMenu } from './ui/pauseMenu';
import { Speedometer } from './ui/speedometer';
import { sceneFromUrl, sceneLinks } from './world/scenes';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} 요소가 없습니다`);
  return found as T;
}

async function start(): Promise<void> {
  const canvas = element<HTMLCanvasElement>('game');
  const scene = sceneFromUrl(location.search);
  const collision = await CollisionWorld.create(scene.shapes, config.player);

  const view = new View(canvas, scene);
  const stats = new DebugStats(element('stats'));
  const speedometer = new Speedometer(element('hud'), config.hud, config.options);
  const menu = new PauseMenu(element('menu'), config.options, sceneLinks);
  const keyboard = new Keyboard(window);
  const look = new Look(config.view.mouseSensitivity, config.view.maxPitchDeg);
  const player = new Player(collision, config.player, config.options, scene.spawn);
  const stepper = new FixedStepper(config.physics.hz, config.physics.maxFrameTime);

  let paused = true;
  let alpha = 0;
  let steppedYaw = look.yaw;
  menu.show('클릭해서 시작');
  setupPointerLock(canvas, {
    onMove: (dx, dy) => look.move(dx, dy),
    onChange: (locked) => {
      paused = !locked;
      keyboard.setEnabled(locked);
      if (locked) menu.hide();
      else menu.show('일시정지 - 클릭해서 계속');
    },
    onError: () => menu.show('포인터를 잠그지 못했습니다. 잠시 후 다시 클릭하세요'),
  });

  const advance = (frameTime: number) => {
    // 한 프레임에 여러 번 계산할 때 시선 회전을 나눠 넣어, 화면 주사율에 따른 가속 차이를 줄인다.
    const fromYaw = steppedYaw;
    alpha = stepper.advance(frameTime, (dt, progress) => {
      steppedYaw = fromYaw + (look.yaw - fromYaw) * progress;
      player.step(
        {
          forward: keyboard.forward,
          right: keyboard.right,
          yaw: steppedYaw,
          jumpPressed: keyboard.consumeJump(),
          jumpHeld: keyboard.jumpHeld,
        },
        dt,
      );
    });
  };

  let last = performance.now();
  const frame = (now: number) => {
    const frameTime = (now - last) / 1000;
    last = now;
    if (!paused) advance(frameTime);
    view.render(player.interpolatedPosition(alpha), look.yaw, look.pitch);
    speedometer.update(player.velocity, player.lastBhop, paused ? 0 : frameTime);
    stats.update(frameTime, view.drawCalls);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((error: unknown) => {
  console.error(error);
  element('menu').textContent = '게임을 시작하지 못했습니다. 콘솔을 확인하세요';
});

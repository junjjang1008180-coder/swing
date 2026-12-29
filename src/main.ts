import './style.css';
import { config } from './config';
import { Collection } from './game/collection';
import { Session } from './game/session';
import { Tutorial, type TutorialState } from './game/tutorial';
import { Controls } from './input/controls';
import { Look } from './input/look';
import { setupPointerLock } from './input/pointerLock';
import { ChunkStreamer } from './physics/chunkStreamer';
import { CollisionWorld } from './physics/collisionWorld';
import { FixedStepper } from './physics/fixedStepper';
import { findHook, type Hand } from './physics/hookAim';
import { Player } from './physics/player';
import { addScaled, horizontalSpeed, vec3, type Vec3 } from './physics/vec3';
import { CameraRig } from './render/cameraRig';
import { View } from './render/view';
import { CityHud } from './ui/cityHud';
import { CityMap } from './ui/cityMap';
import { CourseHud } from './ui/courseHud';
import { Crosshair } from './ui/crosshair';
import { DebugStats } from './ui/debugStats';
import { PauseMenu } from './ui/pauseMenu';
import { Speedometer } from './ui/speedometer';
import { Tuning } from './ui/tuning';
import { TuningPanel } from './ui/tuningPanel';
import { splitIntoChunks } from './world/chunks';
import { districtAt } from './world/districts';
import { sceneFromUrl, sceneLinks } from './world/scenes';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} 요소가 없습니다`);
  return found as T;
}

async function start(): Promise<void> {
  const canvas = element<HTMLCanvasElement>('game');
  const scene = sceneFromUrl(location.search);
  const chunks = splitIntoChunks(scene.shapes);
  const collision = await CollisionWorld.create([], config.player);

  const collection = scene.collectibles && new Collection(scene.collectibles);
  const view = new View(canvas, scene, chunks, collection);
  const stats = new DebugStats(element('stats'));
  const speedometer = new Speedometer(element('hud'), config.hud, config.options);
  const menu = new PauseMenu(element('menu'), config.options, sceneLinks);
  const crosshair = new Crosshair(element('crosshair'));
  const controls = new Controls(window);
  const look = new Look(config.view.mouseSensitivity, config.view.maxPitchDeg);
  const rig = new CameraRig(collision, config.thirdPerson);
  const player = new Player(collision, config.player, config.options, scene.spawn);
  const session = new Session(scene, player, new ChunkStreamer(collision, chunks));
  const courseHud = session.run && new CourseHud(element('course'));
  const cityHud = collection && new CityHud(element('course'), element('hint'), collection);
  const map = collection && new CityMap(element('map'), scene, collection);
  const tutorial = new Tutorial();
  let mapOpened = false;
  // 수치를 바꾸면 이전 기록과 비교할 수 없으므로 최고 기록을 지운다.
  new TuningPanel(element('tuning'), new Tuning(config), () => session.run?.clearBest());
  const stepper = new FixedStepper(config.physics.hz, config.physics.maxFrameTime);

  let paused = true;
  let alpha = 0;
  let steppedYaw = look.yaw;
  let hint: string | null = null;
  menu.show('클릭해서 시작');
  setupPointerLock(canvas, {
    onMove: (dx, dy) => {
      if (!map?.isOpen) look.move(dx, dy);
    },
    onChange: (locked) => {
      paused = !locked;
      controls.setEnabled(locked);
      map?.close();
      if (locked) menu.hide();
      else menu.show('일시정지 - 클릭해서 계속');
    },
    onError: () => menu.show('포인터를 잠그지 못했습니다. 잠시 후 다시 클릭하세요'),
  });

  const eyeAt = (feet: Vec3) => addScaled(feet, vec3(0, 1, 0), config.player.eyeHeight);
  const aimFrom = (eye: Vec3) => rig.aim(eye, look.yaw, look.pitch, config.rope.maxLength);

  const tutorialState = (): TutorialState => ({
    speed: horizontalSpeed(player.velocity),
    jumped: !player.grounded && player.velocity.y > 3,
    bhopped: player.lastBhop !== null,
    roped: player.ropes.left !== null || player.ropes.right !== null,
    reeling: controls.reel,
    wallRunning: player.wallNormal !== null,
    surfing: player.surfing,
    mapOpened,
    district: districtAt(player.position)?.id ?? null,
  });

  const advance = (frameTime: number) => {
    if (controls.consumePress('KeyR')) {
      session.restart();
      look.reset();
      steppedYaw = look.yaw;
    }
    // 한 프레임에 여러 번 계산할 때 시선 회전을 나눠 넣어, 화면 주사율에 따른 가속 차이를 줄인다.
    const fromYaw = steppedYaw;
    alpha = stepper.advance(frameTime, (dt, progress) => {
      steppedYaw = fromYaw + (look.yaw - fromYaw) * progress;
      session.step(
        {
          forward: controls.forward,
          right: controls.right,
          yaw: steppedYaw,
          jumpPressed: controls.consumePress('Space'),
          jumpHeld: controls.jumpHeld,
          aim: aimFrom(eyeAt(player.position)),
          hooks: controls.hooks,
          reel: controls.reel,
        },
        dt,
      );
      if (collection && collection.update(player.position) !== null) cityHud?.celebrate();
      if (collection) hint = tutorial.update(tutorialState(), dt);
    });
  };

  const updateCrosshair = (eye: Vec3) => {
    const { yaw, pitch } = aimFrom(eye);
    const target = (hand: Hand) => findHook(collision, eye, yaw, pitch, hand, config.rope);
    crosshair.update(target('left'), target('right'));
  };

  let last = performance.now();
  const frame = (now: number) => {
    const frameTime = (now - last) / 1000;
    last = now;
    if (map && controls.consumePress('KeyM')) {
      mapOpened = true;
      if (map.isOpen) map.close();
      else map.open(player.position, look.yaw);
    }
    // 지도를 보는 동안에는 게임이 멈춘다.
    const stopped = paused || map?.isOpen === true;
    if (!stopped) advance(frameTime);
    if (controls.consumePress('KeyV')) config.options.thirdPerson = !config.options.thirdPerson;

    const { thirdPerson } = config.options;
    const { yaw, pitch } = look;
    const feet = player.interpolatedPosition(alpha);
    const eye = eyeAt(feet);
    rig.update(eye, yaw, pitch, thirdPerson, frameTime);
    view.render(
      {
        camera: rig.position,
        yaw,
        pitch,
        thirdPerson,
        feet,
        velocity: player.velocity,
        grounded: player.grounded,
        wallNormal: player.wallNormal,
        ropes: player.ropes,
      },
      stopped ? 0 : frameTime,
    );
    updateCrosshair(eye);
    speedometer.update(player.velocity, player.lastBhop, stopped ? 0 : frameTime);
    if (session.run) courseHud?.update(session.run);
    cityHud?.update(districtAt(player.position), hint, stopped ? 0 : frameTime);
    stats.update(frameTime, view.drawCalls);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((error: unknown) => {
  console.error(error);
  element('menu').textContent = '게임을 시작하지 못했습니다. 콘솔을 확인하세요';
});

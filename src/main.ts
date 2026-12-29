import './style.css';
import { GameAudio } from './audio/gameAudio';
import { config } from './config';
import { ChallengeMode } from './game/challengeMode';
import { Collection } from './game/collection';
import { Moments } from './game/moments';
import { fingerprint, recordVersion } from './game/recordVersion';
import { SaveStore } from './game/saveStore';
import { Session } from './game/session';
import { TutorialCourse } from './game/tutorialCourse';
import { Tutorial, type TutorialState } from './game/tutorial';
import { Controls } from './input/controls';
import { Look } from './input/look';
import { setupPointerLock } from './input/pointerLock';
import { ChunkStreamer } from './physics/chunkStreamer';
import { CollisionWorld } from './physics/collisionWorld';
import { FixedStepper } from './physics/fixedStepper';
import { findHook, type Hand } from './physics/hookAim';
import { Player } from './physics/player';
import { addScaled, horizontalSpeed, length, vec3, type Vec3 } from './physics/vec3';
import { CameraRig } from './render/cameraRig';
import { View } from './render/view';
import { ChallengeHud, medalTimes } from './ui/challengeHud';
import { CityHud } from './ui/cityHud';
import { CityMap } from './ui/cityMap';
import { CourseHud, formatTime } from './ui/courseHud';
import { Crosshair } from './ui/crosshair';
import { DebugStats } from './ui/debugStats';
import { LessonHud } from './ui/lessonHud';
import { LoadingScreen } from './ui/loadingScreen';
import { PauseMenu } from './ui/pauseMenu';
import { Speedometer } from './ui/speedometer';
import { Tuning } from './ui/tuning';
import { TuningPanel } from './ui/tuningPanel';
import { splitIntoChunks } from './world/chunks';
import { districtAt } from './world/districts';
import type { Challenge } from './world/challenges';
import { sceneFromUrl, sceneLinks } from './world/scenes';

/** 시작점에 이만큼 다가가면 도전을 소개한다(m). */
const INTRODUCE_DISTANCE = 30;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} 요소가 없습니다`);
  return found as T;
}

async function start(): Promise<void> {
  const loading = new LoadingScreen(element('menu'));
  const canvas = element<HTMLCanvasElement>('game');
  const scene = sceneFromUrl(location.search);
  const chunks = splitIntoChunks(scene.shapes);
  const collision = await CollisionWorld.create([], config.player);

  const store = new SaveStore(() => localStorage);
  Object.assign(config.options, store.options);
  const saveOptions = () => store.setOptions(config.options);
  const collection = scene.collectibles && new Collection(scene.collectibles, store.collected);

  const cityVersion = fingerprint(scene.shapes.map((shape) => ({ ...shape, look: undefined })));
  /** 도전마다 지금 물리 수치에서 쓰는 저장 이름. 수치를 바꾸면 비운다. */
  const recordKeys = new Map<Challenge, string>();
  const recordKey = (challenge: Challenge): string => {
    const known = recordKeys.get(challenge);
    if (known) return known;
    const key = `${challenge.id}@${recordVersion(challenge, cityVersion, config)}`;
    recordKeys.set(challenge, key);
    return key;
  };
  const challenges = scene.challenges && new ChallengeMode(scene.challenges, store, recordKey);
  const view = new View(canvas, scene, chunks, collection, challenges?.run);
  await view.loadModels((done, total) => loading.show(done, total));
  const stats = new DebugStats(element('stats'));
  const speedometer = new Speedometer(element('hud'), config.hud, config.options);
  const menu = new PauseMenu(element('menu'), config.options, saveOptions, sceneLinks);
  const crosshair = new Crosshair(element('crosshair'));
  const controls = new Controls(window);
  const look = new Look(config.view.mouseSensitivity, config.view.maxPitchDeg);
  const rig = new CameraRig(collision, config.thirdPerson);
  const player = new Player(collision, config.player, config.options, scene.spawn);
  const moments = new Moments(player);
  const audio = new GameAudio(config.options);
  const session = new Session(scene, player, new ChunkStreamer(collision, chunks));
  const courseHud = session.run && new CourseHud(element('course'));
  const cityHud = collection && new CityHud(element('course'), element('hint'), collection);
  const challengeHud =
    challenges && new ChallengeHud(element('course'), challenges, () => store.failed);
  const map = collection && new CityMap(element('map'), scene, collection, challenges);
  const tutorial = new Tutorial();
  const lessons = scene.lessons && new TutorialCourse(scene.lessons);
  const lessonHud = lessons && new LessonHud(element('hint'));
  let mapOpened = false;
  // 조절 패널은 개발용이라 배포판에서는 빠진다.
  if (import.meta.env.DEV) {
    // 수치를 바꾸면 이전 기록과 비교할 수 없으므로 최고 기록을 지운다.
    new TuningPanel(element('tuning'), new Tuning(config), () => {
      session.run?.clearBest();
      // 도중에 수치를 바꾼 도전은 기록으로 치지 않는다.
      recordKeys.clear();
      challenges?.quit();
    });
  }
  const stepper = new FixedStepper(config.physics.hz, config.physics.maxFrameTime);

  let paused = true;
  let alpha = 0;
  let steppedYaw = look.yaw;
  let hint: string | null = null;
  menu.show('클릭해서 시작');
  setupPointerLock(canvas, {
    onMove: (dx, dy) => {
      const { sensitivity } = config.options;
      if (!map?.isOpen) look.move(dx * sensitivity, dy * sensitivity);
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
    doubleJumped: player.doubleJumps > 0,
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
      const active = challenges?.run.active;
      if (active) {
        const [first, second] = active.points as [Vec3, Vec3];
        session.restart(addScaled(first, vec3(0, 1, 0), 0.05));
        challenges.retry();
        look.face(first, second);
      } else {
        session.restart();
        lessons?.restart();
        look.reset();
      }
      steppedYaw = look.yaw;
    }
    if (controls.consumePress('KeyX')) challenges?.quit();
    // 한 프레임에 여러 번 계산할 때 시선 회전을 나눠 넣어, 화면 주사율에 따른 가속 차이를 줄인다.
    const fromYaw = steppedYaw;
    alpha = stepper.advance(frameTime, (dt, progress) => {
      steppedYaw = fromYaw + (look.yaw - fromYaw) * progress;
      const { hooks } = controls;
      session.step(
        {
          forward: controls.forward,
          right: controls.right,
          yaw: steppedYaw,
          jumpPressed: controls.consumePress('Space'),
          jumpHeld: controls.jumpHeld,
          aim: aimFrom(eyeAt(player.position)),
          hooks,
          reel: controls.reel,
        },
        dt,
      );
      for (const moment of moments.step(hooks, dt)) {
        audio.play(moment);
        if (moment.kind === 'land') view.land(moment.impact);
      }
      const event = challenges?.update(
        {
          position: player.position,
          yaw: steppedYaw,
          running: player.grounded || player.wallNormal !== null,
        },
        dt,
      );
      if (event === 'checkpoint') challengeHud?.passCheckpoint();
      const found = collection?.update(player.position) ?? null;
      if (collection && found !== null) {
        store.addCollected(collection.keyOf(found));
        cityHud?.celebrate();
      }
      const passed = lessons?.update({
        ground: player.ground,
        bhops: player.lastBhop?.count ?? 0,
        falls: session.falls,
      });
      if (passed) lessonHud?.celebrate();
      if (collection) hint = tutorial.update(tutorialState(), dt);
    });
  };

  /** 가까운 시작점의 도전을 소개한다. 도전 중에는 아무것도 띄우지 않는다. */
  const message = (): string | null => {
    if (!challenges) return hint;
    if (challenges.run.active) return null;
    const { x, y, z } = player.position;
    const near = challenges.challenges.find(({ points: [start] }) => {
      return start && Math.hypot(start.x - x, start.y - y, start.z - z) < INTRODUCE_DISTANCE;
    });
    if (!near) return hint;
    const best = challenges.best(near);
    return `기록 도전: ${near.name} · ${best ? `최고 ${formatTime(best.time)} · ` : ''}${medalTimes(near)}`;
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
    audio.setActive(!stopped);
    if (!stopped) advance(frameTime);
    audio.update(length(player.velocity), moments.reelSpeed);
    if (controls.consumePress('KeyV')) {
      config.options.thirdPerson = !config.options.thirdPerson;
      saveOptions();
    }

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
        ghost: challenges?.ghostPose((1 - alpha) / config.physics.hz),
      },
      stopped ? 0 : frameTime,
    );
    updateCrosshair(eye);
    speedometer.update(player.velocity, player.lastBhop, stopped ? 0 : frameTime);
    if (session.run) courseHud?.update(session.run);
    const shownTime = stopped ? 0 : frameTime;
    challengeHud?.update(player.position, yaw, shownTime);
    cityHud?.update(districtAt(player.position), message(), shownTime, challenges?.run.active != null);
    if (lessons) lessonHud?.update(lessons.text, shownTime);
    stats.update(frameTime, view.drawCalls);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((error: unknown) => {
  console.error(error);
  element('menu').textContent = '게임을 시작하지 못했습니다. 콘솔을 확인하세요';
});

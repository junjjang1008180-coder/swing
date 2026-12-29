import { config } from '../config';
import type { Moment } from '../game/moments';
import { landVolume, windLevel } from './levels';
import {
  noiseBuffer,
  playBhop,
  playDoubleJump,
  playFire,
  playHook,
  playLand,
  ratchetBuffer,
} from './sounds';

/** 소리 장치에 연결된 노드들 */
interface Rig {
  context: BaseAudioContext;
  master: GainNode;
  effects: GainNode;
  noise: AudioBuffer;
  wind: { gain: GainNode; filter: BiquadFilterNode };
  reel: { gain: GainNode; source: AudioBufferSourceNode };
}

/** 계속 울리는 소리(바람, 감기)를 음량 0으로 틀어 두고, 전체 음량과 연결한다. */
export function createRig(context: BaseAudioContext): Rig {
  // 소리가 겹쳐도 찢어지지 않게 마지막에 눌러 준다.
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.connect(context.destination);
  const master = context.createGain();
  master.connect(limiter);
  const effects = context.createGain();
  effects.gain.value = config.audio.effectsGain;
  effects.connect(master);

  const loop = (buffer: AudioBuffer, first: AudioNode): AudioBufferSourceNode => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(first);
    source.start();
    return source;
  };
  const silent = (): GainNode => {
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(master);
    return gain;
  };

  const noise = noiseBuffer(context);
  const windGain = silent();
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.8;
  filter.connect(windGain);
  loop(noise, filter);
  const reelGain = silent();
  const source = loop(ratchetBuffer(context), reelGain);
  return { context, master, effects, noise, wind: { gain: windGain, filter }, reel: { gain: reelGain, source } };
}

export function setLoops({ context, wind, reel }: Rig, speed: number, reelSpeed: number): void {
  const now = context.currentTime;
  const { gain, cutoff } = windLevel(speed);
  wind.gain.gain.setTargetAtTime(gain * config.audio.wind.gain, now, 0.12);
  wind.filter.frequency.setTargetAtTime(cutoff, now, 0.12);
  const reeling = Math.min(1, reelSpeed / config.rope.reelSpeed);
  reel.gain.gain.setTargetAtTime(reeling > 0 ? config.audio.reelGain : 0, now, 0.03);
  if (reeling > 0) reel.source.playbackRate.setTargetAtTime(0.6 + reeling * 0.7, now, 0.05);
}

export function playMoment({ effects, noise }: Rig, moment: Moment, at: number): void {
  if (moment.kind === 'fire') playFire(effects, noise, at);
  // 발사 소리와 한 덩어리로 들리지 않게 조금 늦춘다.
  else if (moment.kind === 'hook') playHook(effects, noise, at + 0.06);
  else if (moment.kind === 'bhop') playBhop(effects, at, moment.gain);
  else if (moment.kind === 'doubleJump') playDoubleJump(effects, noise, at);
  else {
    const volume = landVolume(moment.impact);
    if (volume > 0) playLand(effects, noise, at, volume);
  }
}

/** 게임의 모든 소리. 소리를 낼 수 없는 환경에서도 게임은 그대로 된다. */
export class GameAudio {
  private rig: Rig | null = null;
  private context: AudioContext | null = null;
  private active = false;

  constructor(private readonly options: { volume: number }) {}

  /** 멈추면 소리를 끈다. 브라우저 규칙 때문에 사용자가 클릭한 뒤에야 소리를 만든다. */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    try {
      if (active && !this.rig) {
        this.context = new AudioContext({ latencyHint: 'interactive' });
        this.rig = createRig(this.context);
      }
    } catch (error) {
      console.warn('소리를 켜지 못했습니다', error);
    }
    const change = active ? this.context?.resume() : this.context?.suspend();
    change?.catch(() => undefined);
  }

  update(speed: number, reelSpeed: number): void {
    if (!this.rig || !this.active) return;
    const { master, context } = this.rig;
    // 사람은 음량을 비율로 느끼므로 제곱해 작은 값을 더 작게 한다.
    master.gain.setTargetAtTime(this.options.volume ** 2, context.currentTime, 0.02);
    setLoops(this.rig, speed, reelSpeed);
  }

  play(moment: Moment): void {
    if (this.rig && this.active) playMoment(this.rig, moment, this.rig.context.currentTime);
  }
}

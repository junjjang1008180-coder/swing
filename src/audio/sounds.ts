/** Web Audio로 직접 만드는 짧은 소리들. 모두 at초에 시작해 스스로 끝난다. */

/** 1초 길이의 흰 잡음 */
export function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

interface Shape {
  at: number;
  peak: number;
  attack: number;
  length: number;
}

/** 빠르게 커졌다가 서서히 사라지는 음량 */
function envelope(context: BaseAudioContext, { at, peak, attack, length }: Shape): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  return gain;
}

function tone(
  out: AudioNode,
  shape: Shape & { type: OscillatorType; from: number; to?: number },
): void {
  const { context } = out;
  const { at, length, type, from, to = from } = shape;
  const oscillator = context.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, at);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  oscillator.connect(envelope(context, shape)).connect(out);
  oscillator.start(at);
  oscillator.stop(at + length);
}

function burst(
  out: AudioNode,
  noise: AudioBuffer,
  shape: Shape & { filter: BiquadFilterType; from: number; to: number; q?: number },
): void {
  const { context } = out;
  const { at, length, filter: type, from, to, q = 1 } = shape;
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  source.connect(filter).connect(envelope(context, shape)).connect(out);
  source.start(at, Math.random() * 0.5);
  source.stop(at + length);
}

/** 레이저 발사: 높은 음에서 빠르게 떨어진다. */
export function playFire(out: AudioNode, noise: AudioBuffer, at: number): void {
  tone(out, { at, peak: 0.16, attack: 0.002, length: 0.17, type: 'sawtooth', from: 2400, to: 220 });
  tone(out, { at, peak: 0.3, attack: 0.002, length: 0.2, type: 'sine', from: 1500, to: 160 });
  burst(out, noise, { at, peak: 0.35, attack: 0.002, length: 0.08, filter: 'highpass', from: 5000, to: 2500 });
}

/** 꽂힘: 지직거리며 낮게 울린다. */
export function playHook(out: AudioNode, noise: AudioBuffer, at: number): void {
  burst(out, noise, { at, peak: 0.6, attack: 0.001, length: 0.14, filter: 'bandpass', from: 4200, to: 900, q: 2 });
  tone(out, { at, peak: 0.12, attack: 0.002, length: 0.2, type: 'square', from: 180, to: 90 });
  tone(out, { at, peak: 0.16, attack: 0.002, length: 0.16, type: 'sine', from: 880, to: 1320 });
}

/** 착지: 셀수록 낮고 크게 울린다. volume은 0~1. */
export function playLand(out: AudioNode, noise: AudioBuffer, at: number, volume: number): void {
  const peak = 0.18 + volume * 0.9;
  tone(out, { at, peak, attack: 0.003, length: 0.12 + volume * 0.16, type: 'sine', from: 150 - volume * 40, to: 42 });
  burst(out, noise, { at, peak: peak * 0.6, attack: 0.002, length: 0.07 + volume * 0.1, filter: 'lowpass', from: 1400, to: 250 });
}

/** 버니합 성공: 맑게 올라가는 두 음. 속도를 더 얻을수록 높다. */
export function playBhop(out: AudioNode, at: number, gain: number): void {
  const root = 520 * 2 ** (Math.min(4, Math.max(-2, gain * 2)) / 12);
  tone(out, { at, peak: 0.3, attack: 0.004, length: 0.1, type: 'triangle', from: root });
  tone(out, { at: at + 0.055, peak: 0.34, attack: 0.004, length: 0.16, type: 'triangle', from: root * 1.5 });
}

/** 더블점프: 공기를 박차는 짧은 바람 소리 */
export function playDoubleJump(out: AudioNode, noise: AudioBuffer, at: number): void {
  burst(out, noise, { at, peak: 0.7, attack: 0.008, length: 0.16, filter: 'bandpass', from: 500, to: 1800, q: 1 });
  tone(out, { at, peak: 0.22, attack: 0.004, length: 0.12, type: 'triangle', from: 300, to: 620 });
}

/** 감기: 톱니가 돌아가는 소리로 쓰는 반복 소리. 1초에 24번 딸깍거린다. */
export function ratchetBuffer(context: BaseAudioContext): AudioBuffer {
  const clicks = 24;
  const step = Math.floor(context.sampleRate / clicks);
  const buffer = context.createBuffer(1, step * clicks, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const time = (i % step) / context.sampleRate;
    const accent = Math.floor(i / step) % 2 === 0 ? 1 : 0.7;
    const click = Math.sin(time * 2 * Math.PI * 1900) * 0.6 + (Math.random() * 2 - 1) * 0.4;
    data[i] = click * accent * Math.exp(-time * 260);
  }
  return buffer;
}

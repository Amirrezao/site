/** Small sounds made on the spot. They are off until somebody switches them on. */
let on = false;
let studio: AudioContext | null = null;

export type Sound = 'snap' | 'pin' | 'sew' | 'done' | 'win' | 'pull' | 'zip';

export const sound = {
  get on(): boolean {
    return on;
  },
  set(value: boolean): void {
    on = value;
    if (on) {
      studio ??= new AudioContext();
      void studio.resume();
      play('done');
    }
  },
};

function tone(at: number, from: number, to: number, length: number, volume: number, type: OscillatorType = 'sine'): void {
  const s = studio!;
  const voice = s.createOscillator();
  const level = s.createGain();
  voice.type = type;
  voice.frequency.setValueAtTime(from, at);
  voice.frequency.exponentialRampToValueAtTime(to, at + length);
  level.gain.setValueAtTime(volume, at);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  voice.connect(level).connect(s.destination);
  voice.start(at);
  voice.stop(at + length);
}

/** Cloth and thread are noise with most of it filtered away. */
function rustle(at: number, from: number, to: number, length: number, volume: number): void {
  const s = studio!;
  const grain = s.createBuffer(1, Math.ceil(s.sampleRate * length), s.sampleRate);
  const data = grain.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = s.createBufferSource();
  const filter = s.createBiquadFilter();
  const level = s.createGain();
  source.buffer = grain;
  filter.type = 'bandpass';
  filter.Q.value = 2.2;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(volume, at + length * 0.2);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(level).connect(s.destination);
  source.start(at);
}

export function play(name: Sound): void {
  if (!on || !studio) return;
  const now = studio.currentTime;
  if (name === 'snap') rustle(now, 2600, 500, 0.12, 0.35);
  if (name === 'pin') {
    tone(now, 2100, 900, 0.05, 0.12, 'triangle');
    rustle(now, 5200, 2400, 0.04, 0.2);
  }
  if (name === 'sew') for (let i = 0; i < 6; i++) rustle(now + i * 0.085, 1400 + i * 260, 3400 + i * 200, 0.08, 0.12);
  if (name === 'pull') for (let i = 0; i < 16; i++) rustle(now + 1.1 * (1 - (1 - i / 16) ** 0.45), 3200, 2600, 0.03, 0.1);
  if (name === 'zip') {
    rustle(now, 900, 6200, 0.34, 0.26);
    tone(now + 0.33, 1500, 700, 0.05, 0.08, 'triangle');
  }
  if (name === 'done') {
    tone(now, 660, 660, 0.14, 0.06);
    tone(now + 0.09, 990, 990, 0.22, 0.06);
  }
  if (name === 'win') for (const [i, f] of [523, 659, 784, 1047].entries()) tone(now + i * 0.09, f, f, 0.26, 0.06);
}

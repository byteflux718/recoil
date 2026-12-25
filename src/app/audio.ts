import type { GameEvent } from '../sim/types.ts';

interface Tone {
  type?: OscillatorType; from: number; to?: number; dur: number; gain: number; delay?: number;
}
interface Noise {
  dur: number; gain: number; from: number; to?: number; q?: number; type?: BiquadFilterType; delay?: number;
}

const VOLUME = 0.46;

/** 五聲音階，連擊越高音越高 */
const SCALE = [0, 3, 5, 7, 10];
const note = (step: number, base: number) =>
  base * 2 ** ((SCALE[step % SCALE.length]! + 12 * Math.floor(step / SCALE.length)) / 12);

/** 全部即時合成。第一次互動之前不會建立 AudioContext。 */
export class Sound {
  private ctx: BaseAudioContext | null = null;
  private out!: GainNode;
  private noiseBuf!: AudioBuffer;
  private last = new Map<string, number>();
  private beatAt = 0;
  private beat = 0;
  muted: boolean;
  /** 冰壺撞牆的聲音比較清脆 */
  ice = false;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  /** 只能在使用者互動的事件裡呼叫 */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.attach(new AudioContext());
      } catch {
        return; // 沒有音效也能玩
      }
    }
    this.resume();
  }

  attach(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : VOLUME;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 8;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    // 很多聲音同一瞬間響起時，壓縮器來不及壓住尖峰；0.8 以下原樣通過，以上柔和收斂到 0.98
    const limit = ctx.createWaveShaper();
    limit.curve = Float32Array.from({ length: 2001 }, (_, i) => {
      const x = i / 1000 - 1;
      const a = Math.abs(x);
      return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
    });
    this.out.connect(comp).connect(limit).connect(ctx.destination);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : VOLUME, this.ctx.currentTime, 0.015);
  }

  suspend(): void {
    if (this.ctx instanceof AudioContext) void this.ctx.suspend().catch(() => {});
  }

  resume(): void {
    if (this.ctx instanceof AudioContext && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  /** 同一種聲音太密集時略過，避免糊成一團 */
  private ok(key: string, gap: number): boolean {
    if (!this.ctx || this.muted) return false;
    const t = this.ctx.currentTime;
    if (t - (this.last.get(key) ?? -1) < gap) return false;
    this.last.set(key, t);
    return true;
  }

  private tone({ type = 'square', from, to = from, dur, gain, delay = 0 }: Tone): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise({ dur, gain, from, to = from, q = 0.8, type = 'bandpass', delay = 0 }: Noise): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = this.noiseBuf;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.4);
    s.stop(t + dur + 0.02);
  }

  consume(events: GameEvent[]): void {
    for (const e of events) this.on(e);
  }

  private on(e: GameEvent): void {
    switch (e.type) {
      case 'shot':
        if (e.power > 1.5) {
          // 冰壺和重錘：一發一發的重擊聲
          if (!this.ok('thud', 0.08)) return;
          const k = Math.min(1, e.power / 5);
          this.tone({ type: 'sine', from: 260 - 60 * k, to: 45, dur: 0.12 + 0.16 * k, gain: 0.25 + 0.35 * k });
          this.noise({ from: 2400, to: 300, dur: 0.06 + 0.12 * k, gain: 0.2 + 0.15 * k });
          return;
        }
        if (e.power < 0.8) {
          if (this.ok('spray', 0.07)) this.noise({ from: 1500 + Math.random() * 500, to: 900, dur: 0.11, gain: 0.2, q: 0.6 });
          return;
        }
        if (!this.ok('shot', 0.05)) return;
        this.tone({ from: 520 + Math.random() * 60, to: 130, dur: 0.08, gain: 0.13 });
        this.noise({ from: 2600, to: 700, dur: 0.05, gain: 0.16 });
        break;
      case 'heavy':
        if (!this.ok('heavy', 0.1)) return;
        this.tone({ type: 'sine', from: 210, to: 34, dur: 0.5, gain: 0.9 });
        this.tone({ type: 'sawtooth', from: 420, to: 60, dur: 0.22, gain: 0.25 });
        this.noise({ from: 3200, to: 180, dur: 0.38, gain: 0.6, type: 'lowpass' });
        break;
      case 'heavyReady':
        if (!this.ok('ready', 0.2)) return;
        this.tone({ type: 'sine', from: 880, dur: 0.09, gain: 0.12 });
        this.tone({ type: 'sine', from: 1320, dur: 0.14, gain: 0.12, delay: 0.06 });
        break;
      case 'brake':
        if (this.ok('brake', 0.1)) this.noise({ from: 5200, to: 1800, dur: 0.16, gain: 0.28, q: 1.5 });
        break;
      case 'windFull':
        if (this.ok('wind', 0.1)) this.tone({ type: 'sine', from: 990, dur: 0.07, gain: 0.12 });
        break;
      case 'overheat':
        if (this.ok('hot', 0.3)) this.noise({ from: 5000, to: 500, dur: 0.5, gain: 0.3, type: 'highpass' });
        break;
      case 'hit':
        if (!this.ok('hit', 0.035)) return;
        this.tone({ type: 'triangle', from: 900, to: 420, dur: 0.045, gain: 0.16 });
        break;
      case 'kill': {
        if (!this.ok('kill', 0.03)) return;
        const n = note(Math.min(14, e.combo - 1), 262);
        this.tone({ type: 'triangle', from: n, dur: 0.2, gain: 0.24 });
        this.tone({ type: 'square', from: n * 2, dur: 0.07, gain: 0.05 });
        this.noise({ from: 1800, to: 220, dur: e.kind === 'splitter' ? 0.32 : 0.17, gain: 0.34, type: 'lowpass' });
        this.tone({ type: 'sine', from: 150, to: 50, dur: 0.13, gain: 0.35 });
        break;
      }
      case 'warn':
        if (this.ok('warn', 0.12)) this.tone({ type: 'sine', from: 330, to: 440, dur: 0.12, gain: 0.05 });
        break;
      case 'enemyShot':
        if (this.ok('eshot', 0.06)) this.tone({ type: 'sawtooth', from: 300, to: 170, dur: 0.13, gain: 0.1 });
        break;
      case 'dash':
        if (this.ok('dash', 0.08)) this.noise({ from: 400, to: 1900, dur: 0.28, gain: 0.3, q: 2 });
        break;
      case 'wall':
        if (e.speed > 100 && this.ice && this.ok('ice', 0.08)) this.tone({ type: 'triangle', from: 1240, to: 820, dur: 0.16, gain: 0.16 });
        if (e.speed > 150 && this.ok('wall', 0.08)) {
          this.tone({ type: 'sine', from: 170, to: 70, dur: 0.1, gain: 0.35 * Math.min(1, e.speed / 600) });
        }
        break;
      case 'shard':
        if (this.ok('shard', 0.03)) this.tone({ type: 'sine', from: 1175 + Math.random() * 200, to: 1760, dur: 0.07, gain: 0.08 });
        break;
      case 'comboBreak':
        if (e.combo >= 4 && this.ok('break', 0.2)) this.tone({ type: 'triangle', from: 330, to: 150, dur: 0.24, gain: 0.13 });
        break;
      case 'hurt':
        if (!this.ok('hurt', 0.1)) return;
        this.tone({ type: 'sawtooth', from: 260, to: 55, dur: 0.38, gain: 0.45 });
        this.noise({ from: 1200, to: 120, dur: 0.3, gain: 0.6, type: 'lowpass' });
        break;
      case 'waveClear':
        this.wave();
        break;
      case 'zone':
        if (this.ok('zone', 0.1)) this.tone({ type: 'square', from: 720, to: 700, dur: 0.12, gain: 0.07 });
        break;
      case 'blast':
        if (!this.ok('blast', 0.06)) return;
        this.tone({ type: 'sine', from: 160, to: 30, dur: 0.35, gain: 0.6 });
        this.noise({ from: 2200, to: 120, dur: 0.32, gain: 0.45, type: 'lowpass' });
        break;
      case 'ram':
        if (!this.ok('ram', 0.05)) return;
        this.tone({ type: 'square', from: 240, to: 60, dur: 0.14, gain: 0.3 });
        this.noise({ from: 3000, to: 600, dur: 0.1, gain: 0.35 });
        break;
      case 'selfPush':
        if (this.ok('self', 0.05)) this.tone({ type: 'sine', from: 300, to: 620, dur: 0.08, gain: 0.16 });
        break;
      case 'bossIntro':
        if (!this.ok('intro', 1)) return;
        this.tone({ type: 'sawtooth', from: 38, to: 92, dur: 1.9, gain: 0.35 });
        this.tone({ type: 'sine', from: 30, to: 60, dur: 1.9, gain: 0.6 });
        break;
      case 'bossTell':
        if (!this.ok('tell', 0.2)) return;
        if (e.mode === 'inhale') this.noise({ from: 200, to: 1600, dur: 2.4, gain: 0.3, q: 3 });
        else this.tone({ type: 'sawtooth', from: 180, to: 360, dur: 0.5, gain: 0.14 });
        break;
      case 'bossRing':
        if (!this.ok('ring', 0.1)) return;
        this.tone({ type: 'sawtooth', from: 500, to: 90, dur: 0.3, gain: 0.25 });
        break;
      case 'bossRage':
        if (!this.ok('rage', 0.5)) return;
        this.tone({ type: 'sawtooth', from: 90, to: 260, dur: 0.7, gain: 0.35 });
        this.noise({ from: 300, to: 3000, dur: 0.6, gain: 0.3 });
        break;
      case 'bossDown':
        if (!this.ok('down', 0.5)) return;
        this.tone({ type: 'sine', from: 200, to: 24, dur: 1.5, gain: 0.8 });
        this.noise({ from: 5000, to: 80, dur: 1.4, gain: 0.6, type: 'lowpass' });
        for (let i = 0; i < 6; i++) this.tone({ type: 'triangle', from: note(i, 330), dur: 0.4, gain: 0.16, delay: 0.25 + i * 0.09 });
        break;
      case 'death':
        if (!this.ok('death', 0.1)) return;
        this.tone({ type: 'sawtooth', from: 440, to: 28, dur: 1.1, gain: 0.4 });
        this.tone({ type: 'sine', from: 120, to: 24, dur: 1.2, gain: 0.8 });
        this.noise({ from: 4000, to: 80, dur: 1.1, gain: 0.7, type: 'lowpass' });
        break;
    }
  }

  wave(): void {
    if (!this.ok('wave', 0.2)) return;
    for (let i = 0; i < 3; i++) this.tone({ type: 'triangle', from: note(i * 2, 392), dur: 0.16, gain: 0.16, delay: i * 0.06 });
  }

  ui(): void {
    if (this.ok('ui', 0.05)) this.tone({ type: 'triangle', from: 660, to: 880, dur: 0.07, gain: 0.14 });
  }

  record(): void {
    if (!this.ok('record', 0.5)) return;
    for (let i = 0; i < 5; i++) this.tone({ type: 'triangle', from: note(i, 523), dur: 0.22, gain: 0.2, delay: i * 0.08 });
  }

  /** 很輕的低音脈搏，隨時間加快。每個畫面呼叫一次。 */
  pulse(t: number): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now < this.beatAt) return;
    const gap = 60 / Math.min(168, 104 + t * 0.5) / 2;
    this.beatAt = Math.max(now, this.beatAt + gap);
    if (this.beatAt === now) this.beatAt = now + gap;
    const b = this.beat++;
    if (b % 2 === 0) this.tone({ type: 'sine', from: 120, to: 42, dur: 0.13, gain: 0.26 });
    const roots = [55, 55, 65.4, 49];
    const root = roots[Math.floor(b / 16) % 4]!;
    if (b % 4 !== 0) this.tone({ type: 'triangle', from: root * (b % 8 === 6 ? 2 : 1), dur: 0.14, gain: 0.17 });
  }
}

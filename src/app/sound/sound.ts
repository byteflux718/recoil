import type { GameEvent } from '../../sim/types.ts';
import type { Settings } from '../settings.ts';
import { Music } from './music.ts';
import type { SongId } from './score.ts';
import { warmSome } from './synth.ts';

interface Tone {
  type?: OscillatorType; from: number; to?: number; dur: number; gain: number; delay?: number;
}
interface Noise {
  dur: number; gain: number; from: number; to?: number; q?: number; type?: BiquadFilterType; delay?: number;
}

/** 音量拉到滿時的大小；拉桿照耳朵的感覺走，不是照數字 */
const SFX = 1;
const MUSIC = 0.8;
const curve = (v: number) => v ** 1.7;

/** 五聲音階，連擊越高音越高；和背景音樂同調 */
const SCALE = [0, 3, 5, 7, 10];
const note = (step: number, base: number) =>
  base * 2 ** ((SCALE[step % SCALE.length]! + 12 * Math.floor(step / SCALE.length)) / 12);

/**
 * 音效和背景音樂的總開關，全部即時合成。第一次互動之前不會建立 AudioContext。
 *
 * 射擊聲一秒響九次，所以走自己的一條線：小聲，而且有重要的聲音時會自動讓開。
 * 手機喇叭放不出 400 Hz 以下，每個重要的音效都要有中高音，不能只靠低音。量測方法見 scripts/soundcheck.ts。
 */
export class Sound {
  private ctx: BaseAudioContext | null = null;
  private out!: GainNode;
  private guns!: GainNode;
  private vol!: GainNode;
  private noiseBuf!: AudioBuffer;
  private last = new Map<string, number>();
  private clearUntil = 0;
  private clearDepth = 1;
  private gems = 0;
  private song: SongId | null = null;
  private muffled = false;
  private cfg: Settings;
  music: Music | null = null;
  /** 冰壺撞牆的聲音比較清脆 */
  ice = false;

  constructor(settings: Settings) {
    this.cfg = settings;
  }

  /** 只能在使用者互動的事件裡呼叫 */
  unlock(): void {
    if (!this.cfg.music && !this.cfg.sfx) return;
    if (!this.ctx) {
      // 第一次開啟會自動進第 1 關，那時玩家還沒動手，瀏覽器不准出聲
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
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
    // 很多聲音同一瞬間響起時，壓縮器來不及壓住尖峰；0.8 以下原樣通過，以上柔和收斂到 0.98
    const limit = ctx.createWaveShaper();
    limit.curve = Float32Array.from({ length: 2001 }, (_, i) => {
      const x = i / 1000 - 1;
      const a = Math.abs(x);
      return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
    });
    limit.connect(ctx.destination);
    this.vol = ctx.createGain();
    this.vol.gain.value = this.cfg.sfx ? SFX * curve(this.cfg.sfxVolume) : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.1;
    this.out = ctx.createGain();
    this.out.connect(comp).connect(this.vol).connect(limit);
    this.guns = ctx.createGain();
    this.guns.connect(this.out);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.music = new Music(ctx, limit, MUSIC * curve(this.cfg.musicVolume));
    this.music.muffle(this.muffled);
    if (this.cfg.music) this.music.play(this.song);
  }

  /** 設定改了 */
  configure(s: Settings): void {
    this.cfg = s;
    if (!this.ctx) return;
    this.vol.gain.setTargetAtTime(s.sfx ? SFX * curve(s.sfxVolume) : 0, this.ctx.currentTime, 0.015);
    this.music!.setVolume(MUSIC * curve(s.musicVolume));
    this.music!.play(s.music ? this.song : null, 0.2);
  }

  suspend(): void {
    if (this.ctx instanceof AudioContext) void this.ctx.suspend().catch(() => {});
  }

  resume(): void {
    if (this.ctx instanceof AudioContext && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  // ---------- 背景音樂 ----------

  play(song: SongId | null): void {
    this.song = song;
    if (this.cfg.music) this.music?.play(song);
  }
  /** 暫停、選卡時把音樂悶住 */
  muffle(on: boolean): void {
    this.muffled = on;
    this.music?.muffle(on);
  }
  /** 空閒時先算一小段音色，第一次點擊就不會卡一下。還有沒算好的就回傳 true */
  prepare(): boolean {
    return this.cfg.music && !this.music && warmSome();
  }
  /** 每個畫面呼叫一次；tension 是戰況多緊張，0 到 1 */
  tick(tension: number, dt: number): void {
    if (!this.music || !this.cfg.music) return;
    this.music.setTension(tension, dt);
    this.music.update();
  }

  // ---------- 音效 ----------

  /** 同一種聲音太密集時略過，避免糊成一團 */
  private ok(key: string, gap: number): boolean {
    if (!this.ctx || !this.cfg.sfx) return false;
    const t = this.ctx.currentTime;
    if (t - (this.last.get(key) ?? -1) < gap) return false;
    this.last.set(key, t);
    return true;
  }

  /** 射擊聲讓開：depth 是剩下幾成 */
  private clear(depth: number, hold: number): void {
    const now = this.ctx!.currentTime;
    if (now < this.clearUntil && depth > this.clearDepth) return;
    this.clearUntil = now + hold;
    this.clearDepth = depth;
    const { gain } = this.guns;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(depth, now, 0.004);
    gain.setTargetAtTime(1, now + hold, 0.06);
  }

  private tone({ type = 'square', from, to = from, dur, gain, delay = 0 }: Tone, out: AudioNode = this.out): void {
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
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise({ dur, gain, from, to = from, q = 0.8, type = 'bandpass', delay = 0 }: Noise, out: AudioNode = this.out): void {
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
    s.connect(f).connect(g).connect(out);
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
          this.tone({ type: 'sine', from: 260 - 60 * k, to: 45, dur: 0.12 + 0.16 * k, gain: 0.22 + 0.3 * k }, this.guns);
          this.tone({ type: 'triangle', from: 620, to: 160, dur: 0.07 + 0.05 * k, gain: 0.1 + 0.08 * k }, this.guns);
          this.noise({ from: 2000, to: 300, dur: 0.05 + 0.1 * k, gain: 0.12 + 0.1 * k }, this.guns);
          return;
        }
        if (e.power < 0.8) {
          if (this.ok('spray', 0.07)) this.noise({ from: 1100 + Math.random() * 400, to: 700, dur: 0.11, gain: 0.2, q: 0.6 }, this.guns);
          return;
        }
        // 彗星：短短一聲「啵」，不搶戲
        if (!this.ok('shot', 0.05)) return;
        this.tone({ type: 'triangle', from: 560 + Math.random() * 50, to: 170, dur: 0.07, gain: 0.21 }, this.guns);
        this.noise({ from: 1700, to: 600, dur: 0.035, gain: 0.11 }, this.guns);
        break;
      case 'heavy':
        if (!this.ok('heavy', 0.1)) return;
        this.clear(0.12, 0.4);
        this.music?.duck(0.45, 0.25);
        this.tone({ type: 'sine', from: 230, to: 36, dur: 0.5, gain: 0.8 });
        this.tone({ type: 'sawtooth', from: 1250, to: 110, dur: 0.26, gain: 0.3 });
        this.noise({ from: 5200, to: 300, dur: 0.42, gain: 0.62, type: 'lowpass' });
        this.noise({ from: 1500, to: 700, dur: 0.2, gain: 0.55, q: 0.7 });
        break;
      case 'heavyReady':
        if (!this.ok('ready', 0.2)) return;
        this.tone({ type: 'triangle', from: 1047, dur: 0.1, gain: 0.2 });
        this.tone({ type: 'triangle', from: 1568, dur: 0.18, gain: 0.22, delay: 0.07 });
        break;
      case 'brake':
        if (this.ok('brake', 0.1)) this.noise({ from: 4200, to: 1500, dur: 0.16, gain: 0.32, q: 1.5 });
        break;
      case 'windFull':
        if (this.ok('wind', 0.1)) this.tone({ type: 'triangle', from: 1175, dur: 0.09, gain: 0.2 });
        break;
      case 'overheat':
        if (!this.ok('hot', 0.3)) return;
        this.noise({ from: 3600, to: 600, dur: 0.5, gain: 0.5, q: 0.5 });
        this.tone({ type: 'square', from: 700, to: 230, dur: 0.3, gain: 0.12 });
        break;
      case 'hit':
        if (this.ok('hit', 0.04)) this.tone({ type: 'triangle', from: 1250, to: 640, dur: 0.045, gain: 0.18 });
        break;
      case 'kill': {
        if (!this.ok('kill', 0.03)) return;
        const big = e.kind === 'splitter' || e.kind === 'boss';
        this.clear(0.25, 0.13);
        const n = note(Math.min(12, e.combo - 1), 523);
        this.tone({ type: 'triangle', from: n, dur: 0.24, gain: 0.34 });
        this.tone({ type: 'square', from: n * 2, dur: 0.08, gain: 0.07 });
        this.noise({ from: 2600, to: 420, dur: big ? 0.3 : 0.16, gain: 0.72, q: 0.6 });
        this.tone({ type: 'sine', from: 230, to: 60, dur: 0.14, gain: 0.34 });
        break;
      }
      case 'warn':
        if (this.ok('warn', 0.12)) this.tone({ type: 'triangle', from: 523, to: 698, dur: 0.12, gain: 0.08 });
        break;
      case 'enemyShot':
        if (this.ok('eshot', 0.06)) this.tone({ type: 'sawtooth', from: 620, to: 260, dur: 0.14, gain: 0.22 });
        break;
      case 'dash':
        if (this.ok('dash', 0.08)) this.noise({ from: 500, to: 2400, dur: 0.28, gain: 1.1, q: 1.3 });
        break;
      case 'block':
        this.block(e);
        break;
      case 'crateBreak':
        // 木箱裂開：一聲脆響，後面跟著散落的木片
        if (!this.ok('crate-break', 0.06)) return;
        this.clear(0.25, 0.18);
        this.noise({ from: 2200, to: 650, dur: 0.2, gain: 0.8, q: 0.7 });
        this.tone({ type: 'square', from: 740, to: 185, dur: 0.12, gain: 0.2 });
        for (const [i, f] of [1175, 880, 1047].entries()) this.tone({ type: 'triangle', from: f, to: f * 0.8, dur: 0.06, gain: 0.2, delay: 0.07 + i * 0.05 });
        break;
      case 'portal':
        // 敵人穿門不出聲，只有自己的船和子彈會響
        if (e.who === 'ship') {
          if (!this.ok('portal', 0.15)) return;
          this.clear(0.3, 0.22);
          this.tone({ type: 'triangle', from: 392, to: 1568, dur: 0.2, gain: 0.36 });
          this.tone({ type: 'triangle', from: 587, to: 2349, dur: 0.24, gain: 0.18, delay: 0.05 });
          this.noise({ from: 700, to: 2600, dur: 0.24, gain: 0.5, q: 1.4 });
        } else if (e.who === 'shot' && this.ok('portal-shot', 0.16)) this.tone({ type: 'triangle', from: 1175, to: 2093, dur: 0.08, gain: 0.17 });
        break;
      case 'cargoPush':
        // 連射推貨艙時一秒十幾次，只留得出「有在推」的節奏
        if (!this.ok('cargo-push', 0.15)) return;
        this.tone({ type: 'triangle', from: 587, to: 988, dur: 0.1, gain: 0.26 });
        this.noise({ from: 1500, to: 1000, dur: 0.05, gain: 0.3, q: 1.2 });
        break;
      case 'cargoHurt':
        // 和自己受傷不同：兩聲短警報
        if (!this.ok('cargo-hurt', 0.25)) return;
        this.clear(0.12, 0.42);
        this.music?.duck(0.45, 0.35);
        this.noise({ from: 1900, to: 500, dur: 0.16, gain: 0.7, q: 0.6 });
        for (const d of [0, 0.15]) this.tone({ type: 'square', from: 880, to: 740, dur: 0.13, gain: 0.24, delay: d });
        break;
      case 'ammoLow':
        // 剩越少音越高，和射擊聲錯開一點點才聽得到
        if (this.ok('ammo-low', 0.07)) {
          this.clear(0.5, 0.08);
          this.tone({ type: 'triangle', from: note(6 - Math.min(5, e.left), 988), dur: 0.1, gain: 0.3, delay: 0.03 });
        }
        break;
      case 'ammoOut':
        if (!this.ok('ammo-out', 0.4)) return;
        this.clear(0.2, 0.4);
        this.noise({ from: 2600, dur: 0.03, gain: 0.5 });
        for (const [i, f] of [784, 587, 392].entries()) this.tone({ type: 'triangle', from: f, to: f * 0.94, dur: 0.16, gain: 0.32, delay: 0.04 + i * 0.12 });
        break;
      case 'exitOpen':
        // 鎖打開，再往上兩個音
        if (!this.ok('exit', 0.3)) return;
        this.clear(0.2, 0.45);
        this.music?.duck(0.6, 0.3);
        this.noise({ from: 2400, dur: 0.03, gain: 0.5, q: 1.5 });
        for (const [i, k] of [2, 5, 7].entries()) this.tone({ type: 'triangle', from: note(k, 523), dur: i === 2 ? 0.42 : 0.16, gain: 0.34, delay: 0.05 + i * 0.09 });
        break;
      case 'goal':
        // 打倒頭目已經有自己的聲音；過關的旋律等結算畫面才放
        if (this.ctx && this.ctx.currentTime - (this.last.get('down') ?? -9) < 1) return;
        if (!this.ok('goal', 0.5)) return;
        this.clear(0.1, 0.6);
        this.music?.duck(0.45, 0.5);
        for (const [i, k] of [3, 5].entries()) this.tone({ type: 'triangle', from: note(k, 523), dur: i ? 0.5 : 0.14, gain: 0.36, delay: i * 0.1 });
        this.noise({ from: 1800, to: 3200, dur: 0.3, gain: 0.3, q: 1.4 });
        break;
      case 'wall':
        if (e.speed > 100 && this.ice && this.ok('ice', 0.08)) this.tone({ type: 'triangle', from: 1240, to: 820, dur: 0.16, gain: 0.2 });
        if (e.speed > 150 && this.ok('wall', 0.08)) {
          const k = Math.min(1, e.speed / 600);
          this.tone({ type: 'sine', from: 190, to: 70, dur: 0.1, gain: 0.35 * k });
          this.tone({ type: 'triangle', from: 700, to: 330, dur: 0.07, gain: 0.34 * k });
        }
        break;
      case 'shard': {
        // 連續撿時一路往上爬
        const chain = this.ctx && this.ctx.currentTime - (this.last.get('shard') ?? -9) < 0.7;
        if (!this.ok('shard', 0.03)) return;
        this.gems = chain ? Math.min(9, this.gems + 1) : 0;
        this.clear(0.4, 0.09);
        const n = note(this.gems, 1047);
        this.tone({ type: 'triangle', from: n, dur: 0.09, gain: 0.24 });
        this.tone({ type: 'triangle', from: n * 1.5, dur: 0.16, gain: 0.24, delay: 0.045 });
        break;
      }
      case 'comboBreak':
        if (e.combo >= 4 && this.ok('break', 0.2)) this.tone({ type: 'triangle', from: 587, to: 262, dur: 0.26, gain: 0.2 });
        break;
      case 'hurt':
        if (!this.ok('hurt', 0.1)) return;
        this.clear(0.08, 0.5);
        this.music?.duck(0.3, 0.45);
        this.tone({ type: 'square', from: 990, to: 247, dur: 0.24, gain: 0.3 });
        this.tone({ type: 'sawtooth', from: 330, to: 60, dur: 0.4, gain: 0.4 });
        this.noise({ from: 2000, to: 400, dur: 0.24, gain: 0.95, q: 0.6 });
        break;
      case 'waveClear':
        this.wave();
        break;
      case 'zone':
        if (!this.ok('zone', 0.1)) return;
        this.tone({ type: 'square', from: 932, dur: 0.07, gain: 0.15 });
        this.tone({ type: 'square', from: 932, dur: 0.07, gain: 0.15, delay: 0.11 });
        break;
      case 'blast':
        if (!this.ok('blast', 0.06)) return;
        this.clear(0.3, 0.22);
        this.tone({ type: 'sine', from: 180, to: 32, dur: 0.35, gain: 0.55 });
        this.noise({ from: 1900, to: 320, dur: 0.32, gain: 0.9, q: 0.5 });
        break;
      case 'ram':
        if (!this.ok('ram', 0.05)) return;
        this.clear(0.3, 0.12);
        this.tone({ type: 'square', from: 520, to: 110, dur: 0.14, gain: 0.28 });
        this.noise({ from: 2600, to: 700, dur: 0.11, gain: 0.6 });
        break;
      case 'selfPush':
        if (this.ok('self', 0.05)) this.tone({ type: 'triangle', from: 420, to: 880, dur: 0.09, gain: 0.2 });
        break;
      case 'bossIntro':
        if (!this.ok('intro', 1)) return;
        this.clear(0.3, 1.6);
        this.tone({ type: 'sawtooth', from: 65, to: 196, dur: 1.9, gain: 0.34 });
        this.tone({ type: 'sawtooth', from: 131, to: 415, dur: 1.9, gain: 0.24 });
        this.noise({ from: 260, to: 1700, dur: 1.9, gain: 0.5, q: 1.4 });
        // 登場的三聲重音
        for (const [i, n] of [262, 262, 311].entries()) this.tone({ type: 'square', from: n * 2, to: n * 1.94, dur: 0.24, gain: 0.17, delay: 0.1 + i * 0.32 });
        break;
      case 'bossTell':
        if (!this.ok('tell', 0.2)) return;
        this.clear(0.4, 0.4);
        if (e.mode === 'inhale') {
          this.noise({ from: 380, to: 2000, dur: 2.4, gain: 1.1, q: 1.8 });
          this.tone({ type: 'triangle', from: 220, to: 660, dur: 2.2, gain: 0.16 });
        } else {
          this.tone({ type: 'sawtooth', from: 311, to: 622, dur: 0.5, gain: 0.24 });
          this.tone({ type: 'square', from: 622, to: 1244, dur: 0.5, gain: 0.07 });
        }
        break;
      case 'bossRing':
        if (!this.ok('ring', 0.1)) return;
        this.clear(0.25, 0.25);
        this.tone({ type: 'sawtooth', from: 1100, to: 180, dur: 0.32, gain: 0.3 });
        this.noise({ from: 2400, to: 700, dur: 0.18, gain: 0.5 });
        break;
      case 'bossRage':
        if (!this.ok('rage', 0.5)) return;
        this.clear(0.15, 0.7);
        this.music?.duck(0.4, 0.6);
        this.tone({ type: 'sawtooth', from: 180, to: 620, dur: 0.75, gain: 0.32 });
        this.tone({ type: 'square', from: 185, to: 660, dur: 0.75, gain: 0.14 });
        this.noise({ from: 600, to: 2800, dur: 0.65, gain: 0.55 });
        break;
      case 'bossDown':
        if (!this.ok('down', 0.5)) return;
        this.clear(0.05, 1.3);
        this.music?.duck(0.18, 1.5);
        this.tone({ type: 'sine', from: 210, to: 26, dur: 1.5, gain: 0.7 });
        this.noise({ from: 5200, to: 160, dur: 1.4, gain: 0.6, type: 'lowpass' });
        this.noise({ from: 1700, to: 500, dur: 0.6, gain: 0.7, q: 0.5 });
        for (let i = 0; i < 7; i++) this.tone({ type: 'triangle', from: note(i, 523), dur: 0.42, gain: 0.3, delay: 0.22 + i * 0.085 });
        break;
      case 'death':
        if (!this.ok('death', 0.1)) return;
        this.clear(0.05, 1);
        this.music?.duck(0.2, 1);
        this.tone({ type: 'square', from: 784, to: 82, dur: 1, gain: 0.26 });
        this.tone({ type: 'sine', from: 160, to: 26, dur: 1.2, gain: 0.7 });
        this.noise({ from: 4600, to: 160, dur: 1.1, gain: 0.7, type: 'lowpass' });
        this.noise({ from: 1500, to: 500, dur: 0.35, gain: 0.7, q: 0.6 });
        break;
    }
  }

  /** 地形。敵人和敵彈碰到地形不出聲；自己的子彈打在普通的牆和尖刺上太頻繁，也不出聲 */
  private block(e: Extract<GameEvent, { type: 'block' }>): void {
    if (e.who === 'shot') {
      if (e.kind === 'crate' && this.ok('crate', 0.1)) {
        this.tone({ type: 'triangle', from: 830, to: 440, dur: 0.06, gain: 0.3 });
        this.noise({ from: 1500, to: 900, dur: 0.04, gain: 0.3, q: 1.2 });
      }
      if (e.kind === 'bumper' && this.ok('bumper-shot', 0.12)) this.tone({ type: 'triangle', from: 660, to: 1320, dur: 0.09, gain: 0.22 });
      return;
    }
    if (e.who !== 'ship') return;
    if (e.kind === 'bumper') {
      // 橡皮：音往上彈，再抖一下
      if (!this.ok('bumper', 0.1)) return;
      this.clear(0.4, 0.14);
      this.tone({ type: 'triangle', from: 330, to: 1047, dur: 0.13, gain: 0.42 });
      this.tone({ type: 'triangle', from: 1047, to: 698, dur: 0.12, gain: 0.24, delay: 0.1 });
    } else if (e.kind === 'spikes') {
      // 無敵時碰到也要知道那是尖刺；真的受傷會再加上受傷的聲音
      if (!this.ok('spikes', 0.15)) return;
      this.clear(0.35, 0.14);
      this.tone({ type: 'square', from: 1480, to: 1109, dur: 0.07, gain: 0.16 });
      this.tone({ type: 'triangle', from: 1865, to: 1397, dur: 0.12, gain: 0.26 });
      this.noise({ from: 2400, to: 1200, dur: 0.07, gain: 0.5, q: 1 });
    } else this.on({ type: 'wall', x: e.x, y: e.y, nx: e.nx, ny: e.ny, speed: e.speed });
  }

  private run(key: string, steps: readonly number[], base: number, gap: number, dur: number, gain: number): boolean {
    if (!this.ok(key, 0.2)) return false;
    steps.forEach((s, i) => this.tone({ type: 'triangle', from: note(s, base), dur: i === steps.length - 1 ? dur * 2 : dur, gain, delay: i * gap }));
    return true;
  }

  wave(): void {
    if (this.run('wave', [0, 2, 4], 523, 0.07, 0.2, 0.3)) this.clear(0.3, 0.3);
  }
  /** 升級：往上衝的一串音，加上一點閃亮 */
  levelUp(): void {
    if (!this.run('level', [0, 1, 3, 5, 8], 523, 0.055, 0.22, 0.32)) return;
    this.clear(0.1, 0.5);
    this.music?.duck(0.5, 0.45);
    this.noise({ from: 2400, to: 5200, dur: 0.4, gain: 0.22, q: 2 });
  }
  /** 結算的第 i 顆星，一顆比一顆高 */
  star(i: number): void {
    if (!this.ok(`star${i}`, 0.05)) return;
    const n = note([0, 3, 5][i] ?? 5, 784);
    this.tone({ type: 'triangle', from: n, dur: 0.45, gain: 0.34 });
    this.tone({ type: 'triangle', from: n * 2, dur: 0.3, gain: 0.14, delay: 0.02 });
    this.noise({ from: 3000, to: 900, dur: 0.1, gain: 0.4 });
  }
  /** 過關 */
  win(): void {
    this.run('win', [0, 2, 3, 5, 5, 7, 10], 523, 0.095, 0.24, 0.3);
  }
  /** 沒過關：往下掉，但不難聽 */
  lose(): void {
    this.run('lose', [5, 4, 2, 0], 392, 0.15, 0.3, 0.26);
  }

  ui(): void {
    if (!this.ok('ui', 0.05)) return;
    this.tone({ type: 'triangle', from: 784, to: 1175, dur: 0.08, gain: 0.3 });
    this.noise({ from: 2600, dur: 0.02, gain: 0.25 });
  }
  /** 返回、關閉 */
  back(): void {
    if (!this.ok('ui', 0.05)) return;
    this.tone({ type: 'triangle', from: 880, to: 587, dur: 0.09, gain: 0.28 });
    this.noise({ from: 2000, dur: 0.02, gain: 0.2 });
  }

  record(): void {
    this.run('record', [0, 1, 2, 3, 5], 523, 0.08, 0.24, 0.3);
  }
}

import { clamp } from '../../sim/rules.ts';
import { song, type Part, type Song, type SongId } from './score.ts';
import { tone, type InstrumentId } from './synth.ts';

/** 提前這麼多秒把音符排進去；畫面偶爾卡一下也不會斷 */
const AHEAD = 0.35;

interface Voice {
  part: Part;
  out: GainNode;
  on: boolean;
  /** 下一個要排的音符 */
  next: number;
}
interface Deck {
  id: SongId;
  song: Song;
  out: GainNode;
  voices: Voice[];
  start: number;
  /** 第幾輪 */
  round: number;
  stopAt: number;
}

/**
 * 背景音樂。音符是即時排進去的，不是播錄音：一輪的尾音會自然疊到下一輪，所以循環沒有接縫，
 * 緊張程度變化時只要把某些樂器推大或收小，拍子不會亂。
 */
export class Music {
  private ctx: BaseAudioContext;
  private level: GainNode;
  private dip: GainNode;
  private muffler: BiquadFilterNode;
  private buffers = new Map<InstrumentId, AudioBuffer>();
  private decks: Deck[] = [];
  private tension = 0;
  private quiet = 0;
  private dipUntil = 0;
  private dipDepth = 1;
  want: SongId | null = null;

  constructor(ctx: BaseAudioContext, out: AudioNode, volume: number) {
    this.ctx = ctx;
    this.level = ctx.createGain();
    this.level.gain.value = volume;
    this.dip = ctx.createGain();
    this.muffler = ctx.createBiquadFilter();
    this.muffler.type = 'lowpass';
    this.muffler.frequency.value = 16000;
    this.muffler.Q.value = 0.3;
    this.muffler.connect(this.dip).connect(this.level).connect(out);
  }

  setVolume(v: number): void {
    this.level.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** 換一首：舊的淡出，新的接著舊的拍子進來 */
  play(id: SongId | null, fade = 0.7): void {
    if (id === this.want) return;
    this.want = id;
    const now = this.ctx.currentTime;
    let start = now + 0.06;
    for (const d of this.decks) {
      if (d.stopAt < Infinity) continue;
      const beat = 60 / d.song.bpm;
      // 等到下一拍才換，聽起來是接過去而不是被切斷
      start = Math.max(start, d.start + Math.ceil((start - d.start) / beat) * beat);
      d.out.gain.setTargetAtTime(0, start - 0.03, fade / 4);
      d.stopAt = start + fade;
    }
    if (!id) return;
    const s = song(id);
    const out = this.ctx.createGain();
    const first = this.decks.length === 0;
    out.gain.setValueAtTime(first ? 0 : 0.35 * s.gain, start);
    out.gain.linearRampToValueAtTime(s.gain, start + (first ? 0.5 : 0.25));
    out.connect(this.muffler);
    const voices = s.parts.map((part) => {
      const g = this.ctx.createGain();
      const on = this.tension >= part.from;
      g.gain.value = on ? 1 : 0;
      if (this.ctx.createStereoPanner) {
        const pan = this.ctx.createStereoPanner();
        pan.pan.value = part.pan;
        g.connect(pan).connect(out);
      } else g.connect(out);
      return { part, out: g, on, next: 0 };
    });
    this.decks.push({ id, song: s, out, voices, start, round: 0, stopAt: Infinity });
  }

  /** 0 平靜到 1 最緊張。加入很快，退出要等一陣子，才不會一直忽多忽少 */
  setTension(v: number, dt: number): void {
    const to = clamp(v, 0, 1);
    this.tension += (to - this.tension) * (1 - Math.exp(-dt / (to > this.tension ? 0.8 : 5)));
    for (const d of this.decks) {
      for (const v of d.voices) {
        // 退出的門檻低一點，剛好在邊緣時不會閃爍
        const on = this.tension >= v.part.from - (v.on ? 0.1 : 0);
        if (on === v.on || v.part.from === 0) continue;
        v.on = on;
        v.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, on ? 0.35 : 0.8);
      }
    }
  }
  /** 直接指定，給錄音和測試用 */
  jumpTension(v: number): void {
    this.tension = v;
    this.setTension(v, 0);
  }

  /** 受傷、重擊時讓開一下：depth 是剩下幾成音量 */
  duck(depth: number, hold: number): void {
    const { gain } = this.dip;
    const now = this.ctx.currentTime;
    // 正在讓給更重要的聲音時，不要被小的拉回來
    if (now < this.dipUntil && depth > this.dipDepth) return;
    this.dipUntil = now + hold;
    this.dipDepth = depth;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(depth * (1 - this.quiet * 0.5), now, 0.018);
    gain.setTargetAtTime(1 - this.quiet * 0.5, now + hold, 0.22);
  }

  /** 暫停和選卡時悶住，像隔著一扇門 */
  muffle(on: boolean): void {
    if (this.quiet === Number(on)) return;
    this.quiet = Number(on);
    const now = this.ctx.currentTime;
    this.dipUntil = 0;
    this.muffler.frequency.setTargetAtTime(on ? 700 : 16000, now, 0.09);
    this.dip.gain.cancelScheduledValues(now);
    this.dip.gain.setTargetAtTime(on ? 0.5 : 1, now, 0.09);
  }

  private buffer(id: InstrumentId): AudioBuffer {
    let b = this.buffers.get(id);
    if (!b) {
      const t = tone(id);
      b = this.ctx.createBuffer(1, t.data.length, t.rate);
      b.copyToChannel(t.data, 0);
      this.buffers.set(id, b);
    }
    return b;
  }

  /** 每個畫面呼叫一次。ahead 只有離線錄音才需要改 */
  update(ahead = AHEAD): void {
    const now = this.ctx.currentTime;
    this.decks = this.decks.filter((d) => {
      if (now < d.stopAt + 0.2) return true;
      d.out.disconnect();
      return false;
    });
    for (const d of this.decks) this.fill(d, now, Math.min(now + ahead, d.stopAt));
  }

  private fill(d: Deck, now: number, until: number): void {
    const step = 60 / d.song.bpm / 4;
    const length = d.song.steps * step;
    while (true) {
      const base = d.start + d.round * length;
      let more = false;
      for (const v of d.voices) {
        const { notes, inst, gain } = v.part;
        for (; v.next < notes.length; v.next++) {
          const n = notes[v.next]!;
          // 搖擺：每一拍後半的格子往後挪
          const late = n.at % 4 >= 2 ? d.song.swing * 2 : 0;
          const at = base + (n.at + late) * step;
          if (at >= until) break;
          // 停頓太久而錯過的就跳過，不會一次全部擠出來
          if (at < now - 0.03 || !v.on) continue;
          this.note(inst, Math.max(at, now), n.midi, n.len * step, gain * n.vel, v.out);
        }
        if (v.next < notes.length) more = true;
      }
      if (more || base + length > until) return;
      d.round++;
      for (const v of d.voices) v.next = 0;
    }
  }

  private note(id: InstrumentId, at: number, midi: number, len: number, gain: number, out: AudioNode): void {
    const { ctx } = this;
    const t = tone(id);
    const s = ctx.createBufferSource();
    s.buffer = this.buffer(id);
    if (!t.freq) {
      const g = ctx.createGain();
      g.gain.value = gain;
      s.connect(g).connect(out);
      s.start(at);
      return;
    }
    const g = ctx.createGain();
    s.playbackRate.value = (440 * 2 ** ((midi - 69) / 12)) / t.freq;
    s.loop = t.loop;
    const soft = t.loop ? 0.12 : 0;
    g.gain.setValueAtTime(soft ? 0 : gain, at);
    if (soft) g.gain.linearRampToValueAtTime(gain, at + soft);
    // 敲擊類的樂器讓它自己響完；其他照音符長度收掉
    const end = at + (id === 'mallet' || id === 'bell' ? Math.max(len, 0.5) : len * 0.94);
    const tail = t.loop ? 0.16 : 0.035;
    g.gain.setValueAtTime(gain, Math.max(end, at + soft));
    g.gain.setTargetAtTime(0, Math.max(end, at + soft), tail);
    s.connect(g).connect(out);
    s.start(at);
    s.stop(end + tail * 7);
  }
}

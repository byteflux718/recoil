import type { InstrumentId } from './synth.ts';

/**
 * 樂譜。三首都是這個遊戲自己寫的，沒有取用任何現成的旋律。
 *
 * 全部用 C 小調五聲音階的近親調（C 小調、降 E 大調），擊破敵人的連擊音就是五聲音階，
 * 所以打到敵人時像在跟著音樂伴奏。
 *
 * 寫法：小節用 | 分開，格子用空白分開，每小節 8 或 16 格。
 * 旋律：c4、eb5 是音名，- 是延長前一個音，. 是休息。
 * 和弦音型：1 3 5 7 是和弦音，8 a b 是高八度的 1 3 5。
 * 鼓：x 是重拍，o 是輕拍。
 */
export type SongId = 'title' | 'battle' | 'boss';

export interface Note {
  /** 第幾個十六分音符開始、長幾格 */
  at: number;
  len: number;
  /** 半音，60 是中央 C；鼓是 0 */
  midi: number;
  vel: number;
}
export interface Part {
  inst: InstrumentId;
  /** 緊張程度到幾分才加入，0 是一直都在 */
  from: number;
  gain: number;
  pan: number;
  notes: Note[];
}
export interface Song {
  bpm: number;
  /** 一輪有幾個十六分音符 */
  steps: number;
  /** 後半拍延後的比例，0 是筆直 */
  swing: number;
  gain: number;
  parts: Part[];
}

const NAMES: Record<string, number> = { c: 0, db: 1, d: 2, eb: 3, e: 4, f: 5, gb: 6, g: 7, ab: 8, a: 9, bb: 10, b: 11 };
export function midiOf(name: string): number {
  const m = /^([a-g]b?)(\d)$/.exec(name);
  if (!m) throw new Error(`看不懂的音名 ${name}`);
  return NAMES[m[1]!]! + 12 * (Number(m[2]) + 1);
}
/** 根音和四個和弦音 */
const CHORDS: Record<string, readonly number[]> = {
  '': [0, 4, 7, 9], maj7: [0, 4, 7, 11], m: [0, 3, 7, 12], m7: [0, 3, 7, 10], m6: [0, 3, 7, 9], '7': [0, 4, 7, 10],
};
export function chordOf(name: string): readonly number[] {
  const m = /^([A-G]b?)(.*)$/.exec(name)!;
  const root = NAMES[m[1]!.toLowerCase()]!;
  return CHORDS[m[2]!]!.map((x) => root + x);
}
const words = (s: string) => s.trim().split(/\s+/);

/** 逐格讀出音符；同一份讀法給旋律、音型和鼓用 */
function read(text: string, bars: number, pitch: (word: string, bar: number) => number | null, vel: (word: string, step: number) => number): Note[] {
  const list = text.split('|').map(words);
  const out: Note[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const cells = list[bar % list.length]!;
    const size = 16 / cells.length;
    if (!Number.isInteger(size)) throw new Error(`第 ${bar + 1} 小節有 ${cells.length} 格`);
    cells.forEach((word, i) => {
      const at = bar * 16 + i * size;
      if (word === '.') return;
      if (word === '-') {
        const last = out.at(-1);
        if (last && last.at + last.len === at) last.len += size;
        return;
      }
      const midi = pitch(word, bar);
      if (midi !== null) out.push({ at, len: size, midi, vel: vel(word, at) });
    });
  }
  return out;
}
const accent = (_: string, step: number) => (step % 16 === 0 ? 1 : step % 4 === 0 ? 0.92 : 0.8);
const melody = (text: string, bars: number) => read(text, bars, (w) => midiOf(w), accent);
const drums = (text: string, bars: number) => read(text, bars, () => 0, (w) => (w === 'x' ? 1 : 0.5));
function pattern(chords: string, text: string, bars: number, base: number): Note[] {
  const list = words(chords).map(chordOf);
  return read(text, bars, (w, bar) => {
    const c = list[bar % list.length]!;
    // 根音放在 base 上面最近的位置，換和弦時不會大跳
    const up = 12 * Math.ceil((base - c[0]!) / 12);
    const i = '1357'.indexOf(w);
    return up + (i >= 0 ? c[i]! : c['8ab'.indexOf(w)]! + 12);
  }, accent);
}
/** 每小節一組長音 */
function chordsPad(chords: string, bars: number, base: number): Note[] {
  const list = words(chords).map(chordOf);
  return Array.from({ length: bars }, (_, bar) => list[bar % list.length]!.slice(0, 4).map((n) => ({ at: bar * 16, len: 16, midi: base + ((((n - base) % 12) + 12) % 12), vel: 1 }))).flat();
}
/** 只在某幾小節出現：[從, 到)，從 0 算 */
const only = (notes: Note[], ...spans: readonly (readonly [number, number])[]): Note[] => notes.filter((n) => spans.some(([a, b]) => n.at >= a * 16 && n.at < b * 16));
const part = (inst: InstrumentId, from: number, gain: number, pan: number, ...notes: Note[][]): Part => ({ inst, from, gain, pan, notes: notes.flat().sort((a, b) => a.at - b.at) });

// ---------- 標題：慢慢飄的太空，像音樂盒加木琴 ----------
function title(): Song {
  const bars = 32;
  const chords = 'Ebmaj7 Cm7 Abmaj7 Bb Ebmaj7 Gm7 Abmaj7 Abm6  Abmaj7 Gm7 Fm7 Bb Abmaj7 Gm7 Fm7 Bb  Ebmaj7 Cm7 Abmaj7 Bb Ebmaj7 Gm7 Abmaj7 Abm6  Abmaj7 Bb Gm7 Cm7 Fm7 Bb Ebmaj7 Bb';
  const a = `bb4 - . g4 bb4 - eb5 - | d5 - c5 . g4 - - . | c5 - . ab4 c5 - f5 - | eb5 - d5 . bb4 - - .
    | g5 - . eb5 d5 - eb5 - | f5 - d5 . bb4 - - . | c5 - eb5 . g5 - f5 - | eb5 - - - b4 - - .`;
  const b = `. c5 eb5 g5 - - eb5 . | . bb4 d5 f5 - - d5 . | . ab4 c5 eb5 - - c5 . | d5 - - - bb4 - . .
    | . c5 eb5 g5 - - ab5 . | g5 - f5 . d5 - - . | c5 - eb5 - ab4 - g4 - | f4 - - - . . . .`;
  const rest = '. . . . . . . . | '.repeat(7) + '. . . . . . . .';
  const d = `c5 - - . eb5 - - . | d5 - - . f5 - - . | bb4 - d5 . g5 - - . | eb5 - - - . . g4 bb4
    | c5 - . c5 eb5 - c5 - | d5 - . bb4 f5 - d5 - | eb5 - - - - - - . | . . . . . . . .`;
  return {
    bpm: 92, steps: bars * 16, swing: 0.16, gain: 1, parts: [
      part('pad', 0, 0.094, 0, chordsPad(chords, bars, 55)),
      part('bass', 0, 0.331, 0, only(pattern(chords, '1 - - . . . 5 . 8 - . . 5 . . .', bars, 36), [0, 16], [24, 32]), only(pattern(chords, '1 - - - - - - - 5 - - - . . . .', bars, 36), [16, 24])),
      part('mallet', 0, 0.315, -0.3, only(pattern(chords, '1 . 5 . 8 . 5 a . . 7 . 8 . 5 . | 1 . 5 . 8 . a . . 5 . 8 b . a .', bars, 58), [0, 8], [16, 32]), only(pattern(chords, '. . 5 8 . . a . . . 5 8 . . b .', bars, 58), [8, 16])),
      part('flute', 0, 0.27, 0.08, melody(`${a} | ${b} | ${rest} | ${d}`, bars)),
      part('bell', 0, 0.208, 0.35, only(melody(`${rest} | ${rest} | ${a.replace(/(\w)5/g, '$16').replace(/(\w)4/g, '$15')} | ${rest}`, bars)
        , [16, 24]), only(pattern(chords, '. . . . . . . . . . . . a . b .', bars, 70), [3, 4], [11, 12], [15, 16], [30, 32])),
      part('block', 0, 0.14, 0.45, only(drums('. . . . x . . . . . . o x . . . | . . . . x . . o . . o . x . . .', bars), [4, 16], [20, 32])),
      part('kick', 0, 0.234, 0, only(drums('x . . . . . . . . . o . . . . .', bars), [8, 16], [24, 31])),
      part('hat', 0, 0.105, -0.4, only(drums('. . x . . . x . . . x . . . x o', bars), [4, 16], [24, 32])),
    ],
  };
}

// ---------- 戰鬥：輕快往前跑，敵人越多樂器越多 ----------
function battle(): Song {
  const bars = 32;
  const chords = 'Cm7 Cm7 Abmaj7 Bb Cm7 Eb Fm7 Gm7  Cm7 Cm7 Abmaj7 Bb Fm7 Gm7 Abmaj7 Bb  Abmaj7 Bb Gm7 Cm7 Fm7 Bb Eb Gm7  Fm7 Fm7 Cm7 Cm7 Abmaj7 Abmaj7 Bb Bb';
  const lead = `g4 . c5 . eb5 d5 . c5 | . g4 . bb4 c5 - - . | ab4 . c5 . eb5 f5 . eb5 | d5 - . bb4 f5 - d5 .
    | g5 - . eb5 . d5 c5 . | bb4 . eb5 . g5 - f5 . | ab5 . g5 . f5 . eb5 . | d5 - - . bb4 d5 g4 .
    | g4 . c5 . eb5 d5 . c5 | . eb5 . f5 g5 - - . | c5 . eb5 . ab5 g5 . eb5 | f5 - . d5 bb4 - . .
    | f5 . f5 eb5 . c5 . ab4 | g5 . g5 f5 . d5 . bb4 | ab5 - g5 - eb5 - c5 - | d5 . f5 . bb5 - - .
    | eb5 - - c5 - - ab4 - | f5 - - d5 - - bb4 - | d5 - - bb4 - - g4 - | eb5 - - - . g5 f5 eb5
    | c5 - - ab4 - - f4 - | d5 - - f5 - - bb4 - | g5 - - f5 - - eb5 - | d5 - - - . . . .
    | . . . . c5 . eb5 . | f5 - . . . . . . | . . . . g4 . c5 . | eb5 - . . . . . . | . . . . ab4 . c5 . | eb5 - g5 - . . . . | . . f5 . d5 . f5 . | bb5 - - - - - . .`;
  const drop = [24, 28] as const;
  return {
    bpm: 132, steps: bars * 16, swing: 0, gain: 0.95, parts: [
      part('bass', 0, 0.331, 0, only(pattern(chords, '1 . 1 . . 1 . 8 . . 1 . 5 . 7 . | 1 . 1 . . 1 . 8 . . 1 . 8 . 5 .', bars, 34), [0, 24], [28, 32]), only(pattern(chords, '1 - - - - - . . 5 - - - 8 - . .', bars, 34), drop)),
      part('kick', 0, 0.36, 0, only(drums('x . . . . . . . x . . . . . o . | x . . . . . . . x . o . . . . .', bars), [0, 24], [28, 32]), only(drums('x . . . . . . . . . . . . . . .', bars), drop)),
      part('hat', 0, 0.126, 0.3, drums('. . x . . . x . . . x . . . x .', bars)),
      part('mallet', 0, 0.24, -0.32, pattern(chords, '1 . 5 8 . 5 . a . 8 . 5 b . a . | . 5 . 8 a . 8 . 5 . 7 . 8 . a .', bars, 58)),
      part('snare', 0.2, 0.324, 0.05, only(drums('. . . . x . . . . . . . x . . . | . . . . x . . o . . . . x . . o', bars), [0, 24], [30, 31]), only(drums('x . x . x x x x', bars), [31, 32])),
      part('pad', 0.2, 0.062, 0, chordsPad(chords, bars, 55)),
      part('chip', 0.28, 0.232, 0.1, melody(lead, bars)),
      part('bell', 0.5, 0.16, 0.4, only(pattern(chords, '8 . b . a . 8 . b . a . 8 . a b | . 8 . a . b . a 8 . b . a . 8 .', bars, 62), [0, 32])),
      part('open', 0.5, 0.119, -0.3, drums('. . . . . . x . . . . . . . x . | . . . . . . x . . . . . . . x o', bars)),
      part('tom', 0.5, 0.24, -0.15, drums('. . . x . . x . . . . . . . . . | . . . x . . x . . . . x . x . .', bars)),
    ],
  };
}

// ---------- 頭目：踱步的低音和裝模作樣的銅管，是個愛現的壞蛋 ----------
function boss(): Song {
  const bars = 32;
  const chords = 'Cm Cm Dbmaj7 Cm Cm Cm Abmaj7 G7  Cm Cm Dbmaj7 Cm Cm Cm Abmaj7 G7  Fm7 Cm Dbmaj7 G7 Fm7 Abmaj7 Dbmaj7 G7  Cm Cm Cm Cm Abmaj7 Bb Dbmaj7 G7';
  const a = `c5 - - g4 - - c5 d5 | eb5 - d5 - c5 - g4 . | f5 - - db5 - - ab4 - | g4 - - - . . . .
    | c5 - - g4 - - c5 d5 | eb5 - f5 - g5 - eb5 . | ab5 - g5 - f5 - eb5 - | d5 - - b4 - - g4 .`;
  const b = `. f5 . f5 ab5 - g5 f5 | . eb5 . eb5 g5 - f5 eb5 | . db5 . db5 f5 - eb5 db5 | b4 - d5 - g5 - - .
    | . ab5 . ab5 c6 - ab5 f5 | eb5 - c5 - ab4 - c5 - | f5 - db5 - ab4 - db5 - | g4 - b4 - d5 - f5 -`;
  const c = `eb5 . . . d5 . . . | c5 . . . . . . . | eb5 . . . f5 . . . | g5 . . . . . . . | ab5 - - eb5 - - c5 - | bb4 - - d5 - - f5 - | f5 - - db5 - - f5 - | g5 - - - b4 - d5 -`;
  const rest = '. . . . . . . . | '.repeat(7) + '. . . . . . . .';
  return {
    bpm: 150, steps: bars * 16, swing: 0, gain: 0.95, parts: [
      part('bass', 0, 0.368, 0, only(pattern(chords, '1 . 1 1 . 1 . 8 . 1 1 . 5 . 3 . | 1 . 1 1 . 1 . 8 . 1 5 . 8 . 5 .', bars, 34), [0, 24], [28, 32]), only(pattern(chords, '1 . . . 5 . . . 8 . . . 5 . . .', bars, 34), [24, 28])),
      part('kick', 0, 0.378, 0, only(drums('x . . . . . x . . . x . . . . .', bars), [0, 24], [28, 32]), only(drums('x . . . . . . . x . . . . . . .', bars), [24, 28])),
      part('snare', 0, 0.324, 0.05, only(drums('. . . . x . . . . . . . x . . . | . . . . x . . . . . . . x . o x', bars), [0, 24], [28, 32])),
      part('brass', 0, 0.23, -0.25, only(pattern(chords, '. . . 1 . . . . . . 1 . . . . . | . . . 1 . . 1 . . . . . 5 . . .', bars, 48), [0, 24], [28, 32]), only(pattern(chords, '. . . 5 . . . . . . 8 . . . . . | . . . 5 . . 5 . . . . . 8 . . .', bars, 48), [0, 24], [28, 32])),
      part('chip', 0, 0.232, 0.12, melody(`${a} | ${rest} | ${b} | ${c}`, bars)),
      part('brass', 0, 0.203, 0.12, melody(`${rest} | ${a} | ${rest} | ${rest}`, bars)),
      part('hat', 0, 0.112, 0.35, drums('x . o . x . o . x . o . x . o .', bars)),
      part('mallet', 0.3, 0.195, -0.4, pattern(chords, '8 . 5 . a . 5 . 8 . 5 . b . a . | 8 . 5 . a . 8 . b . a . 8 . 5 .', bars, 58)),
      part('tom', 0.6, 0.3, 0.15, drums('. . x . . x . . . x . . . . x x | . . x . . x . . . x . x . x . x', bars)),
      part('bell', 0.6, 0.136, 0.4, pattern(chords, '8 a 8 . 8 a 8 . 8 b 8 . 8 b a .', bars, 62)),
      part('open', 0.6, 0.119, -0.3, drums('. . . . . . x . . . . . . . x .', bars)),
    ],
  };
}

const WRITERS: Record<SongId, () => Song> = { title, battle, boss };
export const SONG_IDS = Object.keys(WRITERS) as SongId[];
const songs = new Map<SongId, Song>();
export function song(id: SongId): Song {
  let s = songs.get(id);
  if (!s) songs.set(id, (s = WRITERS[id]()));
  return s;
}
export const songSeconds = (s: Song): number => (s.steps * 60) / s.bpm / 4;

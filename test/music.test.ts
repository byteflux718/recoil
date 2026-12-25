import { describe, expect, it } from 'vitest';
import { chordOf, midiOf, song, SONG_IDS, songSeconds, type SongId } from '../src/app/sound/score.ts';
import { INSTRUMENTS, tone } from '../src/app/sound/synth.ts';

const SCALE: Record<SongId, readonly number[]> = {
  // 降 E 大調，加上借來的降 C（標題的降 A 小和弦）
  title: [3, 5, 7, 8, 10, 0, 2, 11],
  battle: [0, 2, 3, 5, 7, 8, 10],
  // C 和聲小調，加上降 D 和弦
  boss: [0, 2, 3, 5, 7, 8, 11, 1, 10],
};

describe('音樂', () => {
  it('音名和和弦', () => {
    expect([midiOf('c4'), midiOf('bb4'), midiOf('b4')]).toEqual([60, 70, 71]);
    expect(chordOf('Bb')).toEqual([10, 14, 17, 19]);
    expect(() => midiOf('h4')).toThrow();
  });

  it.each(SONG_IDS)('%s：長度剛好一輪、音都在調上、音域不刺耳、一直有東西在響', (id) => {
    const s = song(id);
    expect(s.steps % 16).toBe(0);
    expect(songSeconds(s)).toBeGreaterThan(45);
    for (const p of s.parts) {
      expect(p.notes.length).toBeGreaterThan(0);
      for (const n of p.notes) {
        expect(n.at).toBeGreaterThanOrEqual(0);
        expect(n.at + n.len).toBeLessThanOrEqual(s.steps);
        if (!n.midi) continue;
        expect(SCALE[id], `${p.inst} ${n.midi}`).toContain(n.midi % 12);
        // 最高 2 kHz 左右
        expect(n.midi).toBeLessThanOrEqual(96);
      }
    }
    // 只有最基本的樂器時，任何一小節都不會空掉
    for (let bar = 0; bar < s.steps / 16; bar++) {
      expect(s.parts.some((p) => p.from === 0 && p.notes.some((n) => n.at >= bar * 16 && n.at < bar * 16 + 16)), `第 ${bar + 1} 小節`).toBe(true);
    }
  });

  it('旋律落在重拍時，和那一小節的和弦合得起來', () => {
    // 重拍上的長音如果和低音差半音會很刺耳
    for (const id of SONG_IDS) {
      const s = song(id);
      const bass = s.parts.find((p) => p.inst === 'bass')!.notes;
      const lead = s.parts.filter((p) => p.inst === 'flute' || p.inst === 'chip').flatMap((p) => p.notes);
      for (const n of lead.filter((x) => x.at % 8 === 0 && x.len >= 4)) {
        const root = bass.findLast((b) => b.at <= n.at && b.at % 16 === 0)!;
        const gap = (((n.midi - root.midi) % 12) + 12) % 12;
        expect([1, 6], `${id} 第 ${Math.floor(n.at / 16) + 1} 小節`).not.toContain(gap);
      }
    }
  });

  it('音色都有聲音、不破音、頭尾乾淨', () => {
    let bytes = 0;
    for (const id of INSTRUMENTS) {
      const { data, loop } = tone(id);
      bytes += data.byteLength;
      const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak, id).toBeGreaterThan(0.5);
      expect(peak, id).toBeLessThanOrEqual(1);
      expect(data.every(Number.isFinite), id).toBe(true);
      if (!loop) expect(Math.abs(data.at(-1)!), id).toBeLessThan(0.01);
      // 重複播放的接縫不能比平常兩個取樣之間跳得更遠
      else expect(Math.abs(data[0]! - data.at(-1)!), id).toBeLessThan(Math.max(...Array.from(data.slice(1), (v, i) => Math.abs(v - data[i]!))) * 1.05);
    }
    expect(bytes / 1024).toBeLessThan(1500);
  });
});

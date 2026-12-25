// 量音效和音樂。全部用離線渲染，不用耳朵，也不受機器快慢影響。
// 用法：node scripts/soundcheck.ts sfx [舊版.html]   每種音效比連射聲突出多少（可以和舊版對照）
//       node scripts/soundcheck.ts music [title|battle|boss|game ...]   把音樂錄成 artifacts/sound/*.wav，檢查接縫、破音、音量
//       node scripts/soundcheck.ts levels [關卡編號 ...]   照三星操作紀錄打每一關，連音樂一起錄，看事件密集時會不會破音
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { newSettings } from '../src/app/settings.ts';
import { song, songSeconds, type SongId } from '../src/app/sound/score.ts';
import { tensionOf } from '../src/app/sound/tension.ts';
import { randomPick, skilledBot } from '../src/sim/bots.ts';
import { LEVELS } from '../src/sim/campaign.ts';
import { STEP } from '../src/sim/config.ts';
import { replay, type Log } from '../src/sim/pilot.ts';
import type { GameEvent } from '../src/sim/types.ts';
import { choose } from '../src/sim/waves.ts';
import { createLevelWorld, createWorld, step } from '../src/sim/world.ts';

const [what, ...rest] = process.argv.slice(2);
const OUT = 'artifacts/sound';
mkdirSync(OUT, { recursive: true });
const RATE = 44100;
const browser = await chromium.launch();
const db = (v: number) => 20 * Math.log10(Math.max(1e-7, v));

interface Cue { at: number; events?: object[]; call?: string; tension?: number; song?: SongId; muffle?: boolean }
/** 在頁面裡離線渲染：依時間送事件，回傳各聲道 */
async function render(p: Page, seconds: number, cues: Cue[], o: { music?: boolean; sfx?: boolean; channels?: number } = {}): Promise<Float32Array[]> {
  const cfg = { ...newSettings(), music: o.music ?? false, sfx: o.sfx ?? true };
  const text = await p.evaluate(async ({ seconds, cues, cfg, channels, RATE }) => {
    let seed = 7;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const g = (window as any).__recoil;
    const ctx = new OfflineAudioContext(channels, Math.ceil(RATE * seconds), RATE);
    // 舊版的參數只有「要不要靜音」
    const s = new g.Sound(g.settings ? cfg : false);
    s.attach(ctx);
    let tension = 0;
    const tick = 0.25;
    const times = new Set<number>([...cues.map((c) => c.at), ...(cfg.music ? Array.from({ length: Math.ceil(seconds / tick) }, (_, i) => i * tick) : [])]);
    let before = 0;
    for (const t of [...times].filter((t) => t < seconds).sort((a, b) => a - b)) {
      void ctx.suspend(t).then(() => {
        for (const c of cues) {
          if (Math.abs(c.at - t) > 1e-9) continue;
          if (c.tension !== undefined) tension = c.tension;
          if (c.song) s.play(c.song);
          if (c.muffle !== undefined) s.muffle(c.muffle);
          if (c.events) s.consume(c.events);
          if (c.call) s[c.call](0);
        }
        s.tick?.(tension, t - before);
        before = t;
        return ctx.resume();
      });
    }
    const out = await ctx.startRendering();
    return Array.from({ length: channels }, (_, i) => {
      const b = new Uint8Array(out.getChannelData(i).buffer);
      let r = '';
      for (let k = 0; k < b.length; k += 0x8000) r += String.fromCharCode(...b.subarray(k, k + 0x8000));
      return btoa(r);
    });
  }, { seconds, cues, cfg, channels: o.channels ?? 1, RATE });
  return text.map((t) => {
    const b = Buffer.from(t, 'base64');
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  });
}

/** 二階濾波 */
function biquad(x: Float32Array, type: 'high' | 'low' | 'shelf', f: number, q = 0.707, gain = 0): Float32Array {
  const w = (2 * Math.PI * f) / RATE, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (gain / 40), sq = 2 * Math.sqrt(A) * al;
  const [b0, b1, b2, a0, a1, a2] = type === 'high' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al]
    : type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al]
      : [A * (A + 1 + (A - 1) * c + sq), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - sq), A + 1 - (A - 1) * c + sq, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - sq];
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0! * x[i]! + b1! * x1 + b2! * x2 - a1! * y1 - a2! * y2) / a0!;
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}
/** 手機喇叭：450 Hz 以下幾乎放不出來 */
const phone = (x: Float32Array) => biquad(biquad(x, 'high', 450), 'high', 450);
/** 響度用的加權（ITU-R BS.1770） */
const weigh = (x: Float32Array) => biquad(biquad(x, 'shelf', 1681, 0.707, 4), 'high', 38, 0.5);
const rms = (x: Float32Array, a = 0, b = x.length) => {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, b - a));
};
/** 最響的一小段（ms 毫秒） */
function loudest(x: Float32Array, ms: number, from = 0): number {
  const n = Math.round((RATE * ms) / 1000);
  let best = 0;
  for (let i = Math.round(from * RATE); i + n <= x.length; i += n >> 1) best = Math.max(best, rms(x, i, i + n));
  return best;
}
/** 分成十幾個頻帶，每帶取最響的一小段：只要有一帶明顯比較大聲，耳朵就分得出來 */
const BANDS = [500, 700, 1000, 1400, 2000, 2800, 4000, 5600];
const bands = (x: Float32Array, from: number) => BANDS.map((f) => loudest(biquad(biquad(x, 'high', f * 0.84), 'low', f * 1.19), 40, from));

async function sfx(files: string[]): Promise<void> {
  const at = { x: 0, y: 0, aim: 0, angle: 0, power: 1, radius: 1, nx: 1, ny: 0, speed: 600, hp: 2 };
  const kill = { ...at, type: 'kill', kind: 'seeker', combo: 3, mult: 1, score: 1, heavy: false };
  const E = (type: string, more: object = {}) => ({ events: [{ ...at, type, ...more }] });
  const B = (kind: string, who: string) => E('block', { kind, who, speed: 420 });
  const list: Record<string, Omit<Cue, 'at'>> = {
    擊破: { events: [kill] }, 擊破大的: { events: [{ ...kill, kind: 'splitter', combo: 12 }] }, 打中: E('hit'), 受傷: E('hurt'), 撿碎片: E('shard'), 重擊: E('heavy'), 重擊好了: E('heavyReady'),
    爆炸: E('blast'), 敵人開槍: E('enemyShot'), 裂核衝刺: E('dash'), 撞牆: E('wall'), 轟炸預告: E('zone'), 死亡: E('death'),
    頭目登場: E('bossIntro'), 頭目吸氣: E('bossTell', { mode: 'inhale' }), 頭目彈幕: E('bossRing'), 頭目發怒: E('bossRage'), 擊破頭目: E('bossDown'),
    過一波: E('waveClear'), 按鈕: { call: 'ui' }, 新紀錄: { call: 'record' }, 升級: { call: 'levelUp' }, 結算星星: { call: 'star' }, 過關: { call: 'win' }, 沒過關: { call: 'lose' },
    反彈牆: B('bumper', 'ship'), 尖刺: B('spikes', 'ship'), 撞地形: B('wall', 'ship'), 子彈打箱子: B('crate', 'shot'), 子彈打反彈牆: B('bumper', 'shot'), 箱子破: E('crateBreak'),
    船過傳送門: E('portal', { who: 'ship' }), 子彈過傳送門: E('portal', { who: 'shot' }), 推貨艙: E('cargoPush'), 貨艙受傷: E('cargoHurt'),
    子彈剩五發: E('ammoLow', { left: 5 }), 子彈剩一發: E('ammoLow', { left: 1 }), 子彈用完: E('ammoOut'), 出口打開: E('exitOpen'), 達成目標: E('goal'),
  };
  const table: Record<string, string[]> = {};
  const bad: string[] = [];
  await Promise.all(files.map(async (file, k) => {
    const p = await browser.newPage();
    await p.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
    await p.goto(`file://${resolve(file)}#debug`);
    const can = await p.evaluate(() => { const s = (window as any).__recoil.Sound.prototype; return ['levelUp', 'star', 'win', 'lose'].filter((m) => m in s); });
    const shots: Cue[] = Array.from({ length: 14 }, (_, i) => ({ at: 0.2 + i * 0.112, events: [{ ...at, type: 'shot' }] }));
    const [bed] = await render(p, 2, shots);
    const base = loudest(phone(bed!), 50, 0.5);
    const baseBands = bands(bed!, 0.5);
    (table['連射（基準）'] ??= [])[k] = `手機喇叭 ${db(base).toFixed(1)} dB`;
    // 最熱鬧的戰鬥音樂；舊版沒有音樂
    const tune = can.length ? (await render(p, 7, [{ at: 0, song: 'battle', tension: 1 }], { music: true, sfx: false }))[0]! : null;
    const loud = tune && loudest(phone(tune), 50, 2);
    if (loud) (table['戰鬥音樂'] ??= [])[k] = `手機喇叭 ${db(loud).toFixed(1)} dB`;
    for (const [name, cue] of Object.entries(list)) {
      if (cue.call && !['ui', 'record'].includes(cue.call) && !can.includes(cue.call)) {
        (table[name] ??= [])[k] = '（沒有這個音效）';
        continue;
      }
      const [x] = await render(p, 2.6, [{ at: 0.5, ...cue }]);
      const level = db(loudest(phone(x!), 50, 0.4));
      const over = level - db(base);
      const best = Math.max(...bands(x!, 0.4).map((v, i) => db(v) - db(baseBands[i]!)));
      const peak = x!.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      if (peak >= 0.99 || peak < 0.01) bad.push(name);
      (table[name] ??= [])[k] = `整體 ${over >= 0 ? '+' : ''}${over.toFixed(1)}，最突出的頻帶 +${best.toFixed(1)} dB，${loud ? `比音樂 ${(level - db(loud)).toFixed(1)}，` : ''}峰值 ${peak.toFixed(2)}`;
    }
    await p.close();
  }));
  console.log(`和連射比（手機喇叭頻段）\n${files.join('　|　')}`);
  for (const [name, row] of Object.entries(table)) console.log(`${name.padEnd(6, '　')}  ${row.join('　|　')}`);
  console.log(bad.length ? `有問題：${bad.join('、')}` : '沒有破音，也沒有聽不到的音效');
}

function wav(name: string, ch: Float32Array[]): void {
  const n = ch[0]!.length;
  const b = Buffer.alloc(44 + n * 2 * ch.length);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2 * ch.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch.length, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2 * ch.length, 28); b.writeUInt16LE(2 * ch.length, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2 * ch.length, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch.length; c++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[c]![i]!)) * 32767), 44 + (i * ch.length + c) * 2);
  writeFileSync(`${OUT}/${name}.wav`, b);
}
function report(name: string, ch: Float32Array[]): Record<string, unknown> {
  const mono = ch[0]!.map((v, i) => (v + ch[1]![i]!) / 2) as Float32Array;
  const peak = Math.max(...ch.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  const k = weigh(mono);
  const win: number[] = [];
  for (let i = RATE; i + RATE * 3 < k.length; i += RATE) win.push(db(rms(k, i, i + RATE * 3)));
  win.sort((a, b) => a - b);
  const all = rms(mono);
  return {
    檔案: `${OUT}/${name}.wav`, 秒: Math.round(mono.length / RATE), 峰值: +peak.toFixed(3), 平均響度: `${(db(rms(k)) + 2.3).toFixed(1)} LUFS`, 三秒響度範圍: `${(win[0]! + 2.3).toFixed(1)} 到 ${(win.at(-1)! + 2.3).toFixed(1)}`,
    // 2.5 到 5 kHz 最容易刺耳
    刺耳頻段占比: `${((rms(biquad(biquad(mono, 'high', 2500), 'low', 5000)) / all) ** 2 * 100).toFixed(1)}%`, 手機喇叭放得出來: `${((rms(phone(mono)) / all) ** 2 * 100).toFixed(0)}%`, 直流偏移: +(mono.reduce((s, v) => s + v, 0) / mono.length).toFixed(5),
  };
}

async function music(only: string[]): Promise<void> {
  const jobs = ['title', 'battle', 'boss', 'game'].filter((n) => !only.length || only.includes(n));
  await Promise.all(jobs.map(async (name) => {
    const p = await browser.newPage();
    await p.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
    await p.goto(`file://${resolve('dist/index.html')}#debug`);
    if (name === 'game') return game(p);
    const id = name as SongId;
    const loop = songSeconds(song(id));
    const tail = 12;
    // 一開始就全部樂器都在，才比得出第一輪和第二輪
    const ch = await render(p, loop + tail, [{ at: 0, tension: 1, song: id }], { music: true, sfx: false, channels: 2 });
    // 緊張程度慢慢加上去的版本，給人聽
    const steps = id === 'title' ? [] : [0, 0.3, 0.5, 0.75, 1].map((tension, i) => ({ at: i * 9, tension }));
    wav(`music-${name}-loop`, ch);
    if (steps.length) wav(`music-${name}-layers`, await render(p, 50, [{ at: 0, song: id, tension: 0 }, ...steps], { music: true, sfx: false, channels: 2 }));
    // 接縫：第二輪的開頭要和第一輪一樣，只多了上一輪的尾音；前後的響度和取樣跳動也不能比別處大
    const x = ch[0]!;
    const start = 0.06;
    const seam = Math.round((start + loop) * RATE);
    const jump = (a: number, b: number) => { let m = 0; for (let i = a + 1; i < b; i++) m = Math.max(m, Math.abs(x[i]! - x[i - 1]!)); return m; };
    const a = x.subarray(Math.round((start + 3) * RATE), Math.round((start + 11) * RATE));
    const b = x.subarray(seam + 3 * RATE, seam + 11 * RATE);
    let dot = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) dot += a[i]! * b[i]!;
    console.log(name, JSON.stringify({
      ...report(`music-${name}-loop`, ch), 一輪: `${loop.toFixed(1)} 秒`,
      接縫前後一秒響度: [db(rms(x, seam - RATE, seam)).toFixed(1), db(rms(x, seam, seam + RATE)).toFixed(1)], 一輪開頭一秒響度: db(rms(x, Math.round((start + loop / 2) * RATE), Math.round((start + loop / 2 + 1) * RATE))).toFixed(1),
      接縫取樣跳動: +jump(seam - 441, seam + 441).toFixed(3), 平常取樣跳動: +jump(RATE * 4, RATE * 12).toFixed(3), 兩輪相似度: +(dot / (rms(a) * rms(b) * Math.min(a.length, b.length))).toFixed(4),
    }));
    await p.close();
  }));
}

/** 用自動玩家真的打一局，把發生的事配上音樂和音效一起錄 */
async function game(p: Page): Promise<void> {
  const w = createWorld(1, 1280, 720);
  const bot = skilledBot(1, 0.2, 0.1);
  const pick = randomPick(1);
  const cues: Cue[] = [{ at: 0, song: 'title', tension: 0 }, { at: 4, song: 'battle' }];
  const seconds = 74;
  const hist = new Map<number, number>();
  let t = 4;
  let boss = false;
  let batch: GameEvent[] = [];
  let next = t;
  while (t < seconds && !w.over) {
    step(w, bot(w), STEP);
    t += STEP;
    batch.push(...w.events);
    if (t >= next) {
      const v = tensionOf(w);
      const now = w.boss !== null;
      cues.push({ at: +next.toFixed(3), events: batch, tension: v, ...(now !== boss ? { song: now ? 'boss' : 'battle' } : {}) });
      boss = now;
      batch = [];
      next += 0.1;
      const b = Math.floor(v * 10) / 10;
      hist.set(b, (hist.get(b) ?? 0) + 0.1);
    }
    if (w.offer) {
      cues.push({ at: +next.toFixed(3), events: batch, muffle: true, call: 'levelUp' });
      batch = [];
      t = next += 1.5;
      cues.push({ at: +next.toFixed(3), muffle: false, call: 'ui' });
      next += 0.1;
      choose(w, pick(w.offer!));
    }
  }
  const [full, tune, hits] = await Promise.all([{ music: true, sfx: true }, { music: true, sfx: false }, { music: false, sfx: true }].map((o) => render(p, seconds, cues, { ...o, channels: 2 })));
  wav('game-mix', full!);
  console.log('game', JSON.stringify({
    ...report('game-mix', full!), 只有音樂: report('', tune!).平均響度, 只有音效: report('', hits!).平均響度, 到第幾波: w.wave,
    緊張程度秒數: Object.fromEntries([...hist].sort(([a], [b]) => a - b).map(([k, v]) => [k, Math.round(v)])),
  }));
}

/** 照操作紀錄打完一關，把發生的事配上戰鬥音樂錄下來 */
async function levels(only: string[]): Promise<void> {
  const queue = LEVELS.filter((l) => !only.length || only.includes(String(l.no)));
  const rows: string[] = [];
  const one = async () => {
    const p = await browser.newPage();
    await p.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
    await p.goto(`file://${resolve('dist/index.html')}#debug`);
    for (let l = queue.shift(); l; l = queue.shift()) {
      const log = (JSON.parse(readFileSync(`test/replays/${l.id}.json`, 'utf8')) as { comet: Log }).comet;
      const w = createLevelWorld(l, 'comet');
      const cues: Cue[] = [{ at: 0, song: l.goal.kind === 'boss' ? 'boss' : 'battle', tension: 0.3 }];
      const count: Record<string, number> = {};
      let batch: GameEvent[] = [];
      let next = 0;
      // 一次重播一步，才拿得到每一步的事件
      for (const entry of log) for (let i = 0; i < Math.max(1, entry[0]); i++) {
        replay(w, [entry[0] === -1 ? entry : [1, entry[1], entry[2]!]]);
        if (entry[0] === -1) continue;
        for (const e of w.events) count[e.type] = (count[e.type] ?? 0) + 1;
        batch.push(...w.events.filter((e) => e.type !== 'levelEnd'));
        if (w.t < next && !w.over) continue;
        cues.push({ at: +next.toFixed(3), events: batch, tension: tensionOf(w) });
        batch = [];
        next += 1 / 60;
      }
      cues.push({ at: +(next + 0.02).toFixed(3), call: 'win' });
      const ch = await render(p, next + 2, cues, { music: true, channels: 2 });
      wav(`level-${l.no}`, ch);
      const { 峰值, 平均響度, 刺耳頻段占比, 秒 } = report(`level-${l.no}`, ch);
      const jump = ch[0]!.reduce((m, v, i) => Math.max(m, i ? Math.abs(v - ch[0]![i - 1]!) : 0), 0);
      const show = ['block', 'crateBreak', 'portal', 'cargoPush', 'cargoHurt', 'ammoLow', 'ammoOut', 'exitOpen', 'goal'].filter((k) => count[k]).map((k) => `${k} ${count[k]}`).join('、');
      rows[l.no] = `第 ${l.no} 關 ${秒} 秒　峰值 ${峰值}${Number(峰值) >= 0.985 ? '（破音）' : ''}　${平均響度}　刺耳 ${刺耳頻段占比}　最大取樣跳動 ${jump.toFixed(2)}　事件：${show}`;
    }
    await p.close();
  };
  await Promise.all([one(), one()]);
  console.log(rows.filter(Boolean).join('\n'));
}

if (what === 'sfx') await sfx([...rest, 'dist/index.html']);
else if (what === 'levels') await levels(rest);
else await music(rest);
await browser.close();

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeBackup, encodeBackup } from '../src/app/backup.ts';
import { LEVELS, RULES } from '../src/app/campaign-data.ts';
import { bestBefore, bestNow, currentStreak, finishDaily, finishEndless, fromLegacy, newProgress, readProgress, SAVE_VERSION, startDaily, unlockedShips, type Progress } from '../src/app/progress.ts';
import { isMuted, newSettings, parseSettings, toggleMute } from '../src/app/settings.ts';
import { dayText, FIRST_DAY, parseDay } from '../src/sim/daily.ts';
import { SHIP_IDS } from '../src/sim/ships.ts';

const D = (s: string) => parseDay(s)!;
const read = (raw: unknown) => readProgress(typeof raw === 'string' ? raw : JSON.stringify(raw)).progress;
const rich = (): Progress => ({
  ...newProgress(), ship: 'puck', plays: { comet: 9, puck: 4, flare: 0, hammer: 1 }, games: 14, best: { 2: 98760, 3: 45000 }, wave: 7, bosses: 2, dailies: 3,
  days: { '2026-12-25': { best: { 1: 500, 2: 9000, 3: 1200 }, tries: 5 } }, lastDay: FIRST_DAY, streak: 1,
  levels: { [LEVELS[0]!.id]: { stars: [true, false, true], bestTime: 12.34, tries: 3 } }, coins: 120, codex: ['seeker', 'boss-1'],
});

describe('進度', () => {
  it('連續天數：同一天只算一次、隔天加一、斷掉重算、過期不算', () => {
    const p = newProgress();
    const d = FIRST_DAY + 10;
    const play = (day: number, onTime = true) => {
      startDaily(p, day);
      return finishDaily(p, day, 100, onTime);
    };
    expect(currentStreak(p, d)).toBe(0);
    expect(play(d)).toBe(true);
    expect(play(d)).toBe(false);
    expect(p.streak).toBe(1);
    expect(p.days[dayText(d)]).toEqual({ best: { [RULES]: 100 }, tries: 2 });
    play(d + 1);
    expect(currentStreak(p, d + 1)).toBe(2);
    expect(currentStreak(p, d + 2)).toBe(2);
    expect(currentStreak(p, d + 3)).toBe(0);
    play(d - 3, false);
    expect(p).toMatchObject({ streak: 2, lastDay: d + 1, dailies: 3 });
    play(d + 5);
    expect(p.streak).toBe(1);
    // 跨過換日才玩完：仍算開始那天，不會倒退
    play(d + 4);
    expect(p).toMatchObject({ streak: 1, lastDay: d + 5 });
  });

  it('解鎖條件', () => {
    const p = newProgress();
    expect(unlockedShips(p)).toEqual(['comet']);
    p.wave = 2;
    expect(unlockedShips(p)).toEqual(['comet']);
    p.wave = 3;
    expect(unlockedShips(p)).toEqual(['comet', 'puck']);
    p.bosses = 1;
    expect(unlockedShips(p)).toContain('flare');
    for (let i = 0; i < 2; i++) finishDaily(p, FIRST_DAY, 1, true);
    finishDaily(p, FIRST_DAY, 1, false);
    expect(unlockedShips(p)).not.toContain('hammer');
    finishDaily(p, FIRST_DAY, 1, true);
    expect(unlockedShips(p)).toEqual([...SHIP_IDS]);
  });

  it('只保留最近的每日紀錄', () => {
    const p = newProgress();
    for (let i = 0; i < 100; i++) startDaily(p, FIRST_DAY + i);
    expect(Object.keys(p.days)).toHaveLength(60);
    startDaily(p, FIRST_DAY);
    expect(p.days[dayText(FIRST_DAY)]!.tries).toBe(1);
  });

  it('不同規則的最佳分開存，新規則的紀錄從頭算', () => {
    const p = read({ version: 2, best: { 2: 90000 }, days: { '2026-12-25': { best: { 1: 7000, 2: 9000 }, tries: 3 } } });
    expect([bestNow(p.best), bestNow(p.days['2026-12-25']!.best)]).toEqual([0, 0]);
    expect(finishEndless(p, 100)).toBe(true);
    expect(finishEndless(p, 50)).toBe(false);
    expect(p.best).toEqual({ 2: 90000, [RULES]: 100 });
    expect(finishDaily(p, D('2026-12-25'), 500, true)).toBe(true);
    expect(bestBefore(p.days['2026-12-25']!.best).map((b) => b.score)).toEqual([9000, 7000]);
  });
});

describe('存檔格式', () => {
  it('壞掉的存檔不會丟例外，好的欄位會留下', () => {
    for (const bad of ['', '{', 'null', '[]', '3', '"x"', '{"days":[1],"ship":{},"wave":"9","streak":-1,"plays":null}', '{"wave":1e999,"days":{"__proto__":{"best":1}},"levels":{"__proto__":{"stars":[true]},"a b":{}},"codex":[1,"<b>"],"coins":-5}']) {
      expect(read(bad), bad).toEqual(newProgress());
    }
    const p = read({
      version: 2, wave: 4.7, bosses: -2, ship: 'puck', lastDay: 1.5, extra: 1,
      days: { '2027-01-01': { best: { 3: 50, x: 9 }, tries: 'x' }, bad: { best: {} }, '2027-02-30': {} }, levels: { 'w1-1': { stars: [true, 1, 'x', true], bestTime: 'a', tries: 2 } },
    });
    expect(p).toMatchObject({ version: SAVE_VERSION, wave: 4, bosses: 0, ship: 'puck', lastDay: null, days: { '2027-01-01': { best: { 3: 50 }, tries: 0 } }, levels: { 'w1-1': { stars: [true, false, false], bestTime: null, tries: 2 } } });
    expect(Object.keys(p.days)).toHaveLength(1);
    // 沒解鎖的船不能靠存檔選到
    expect(read({ version: 2, ship: 'hammer' }).ship).toBe('comet');
    expect(read(rich())).toEqual(rich());
  });

  it('第一版的三份存檔合成一份，一樣都不掉', () => {
    const old = { version: 1, ship: 'flare', plays: { comet: 5, puck: 2, flare: 1, hammer: 0 }, wave: 6, bosses: 1, dailies: 3, lastDay: 20812, streak: 2, days: { '2026-12-25': { best: 9000, tries: 3, rules: 2, old: 12340 }, '2026-12-26': { best: 800, tries: 1 } } };
    const p = fromLegacy(JSON.stringify(old), '45730', '8');
    expect(p).toEqual({
      ...newProgress(), ship: 'flare', plays: old.plays, games: 8, best: { 2: 45730 }, wave: 6, bosses: 1, dailies: 3, lastDay: 20812, streak: 2,
      days: { '2026-12-25': { best: { 1: 12340, 2: 9000 }, tries: 3 }, '2026-12-26': { best: { 1: 800 }, tries: 1 } },
    });
    expect(unlockedShips(p)).toEqual([...SHIP_IDS]);
    expect(fromLegacy('{oops', '4321', null)).toEqual({ ...newProgress(), best: { 2: 4321 } });
    expect(fromLegacy(null, 'abc', 'x')).toEqual(newProgress());
  });

  it('比較新的版本也讀得到認得的欄位', () => {
    const r = readProgress(JSON.stringify({ ...rich(), version: 9, future: 1 }));
    expect(r).toMatchObject({ status: 'newer', version: 9 });
    expect(r.progress).toEqual(rich());
  });
});

describe('備份碼', () => {
  const code = encodeBackup(rich());
  const error = (text: string) => {
    const r = decodeBackup(text);
    return r.ok ? '' : r.error;
  };
  it('還原後和原本完全一樣；斷行、前後夾字也看得懂', () => {
    expect(decodeBackup(code)).toEqual({ ok: true, progress: rich() });
    expect(decodeBackup(`我的備份：\n${code.replace(/(.{40})/g, '$1\r\n ')}\n收好`)).toEqual({ ok: true, progress: rich() });
    const full = newProgress();
    for (let i = 0; i < 60; i++) startDaily(full, FIRST_DAY + i);
    for (const l of LEVELS) full.levels[l.id] = { stars: [true, true, true], bestTime: 33.333, tries: 9 };
    expect(decodeBackup(encodeBackup(full))).toEqual({ ok: true, progress: full });
    expect(encodeBackup(full).length).toBeLessThan(6000);
  });
  it('錯的碼各有清楚的說明', () => {
    expect(error('  ')).toContain('先把備份碼貼上來');
    expect(error('https://example.com/abc')).toContain('不是');
    expect(error(code.slice(0, -10))).toContain('少了一段');
    expect(error(code.slice(0, 12))).toContain('少了一段');
    expect(error(code.slice(0, 60) + (code[60] === 'A' ? 'B' : 'A') + code.slice(61))).toContain('幾個字不對');
    expect(error(code.replace('RECOIL1', 'RECOIL7'))).toContain('更新遊戲');
    expect(error(encodeBackup({ ...rich(), version: 9 as 2 }))).toContain('更新遊戲');
  });
  it('任何一個字改掉或少掉都不會被當成對的', () => {
    for (let i = 0; i < code.length; i++) {
      const wrong = code.slice(0, i) + (code[i] === 'x' ? 'y' : 'x') + code.slice(i + 1);
      if (decodeBackup(wrong).ok) throw new Error(`第 ${i} 個字`);
      if (decodeBackup(code.slice(0, i) + code.slice(i + 1)).ok) throw new Error(`少了第 ${i} 個字`);
    }
  });
});

describe('設定', () => {
  it('舊的靜音沿用；有新設定之後就不再看它', () => {
    expect(isMuted(parseSettings(null, '1'))).toBe(true);
    expect(parseSettings(null, '0')).toEqual(newSettings());
    expect(isMuted(parseSettings(JSON.stringify(newSettings()), '1'))).toBe(false);
    expect(parseSettings('{"music":false,"musicVolume":9,"sfxVolume":0.3,"shake":"x"}', null)).toEqual({ ...newSettings(), music: false, sfxVolume: 0.3 });
    expect(parseSettings('{oops', null)).toEqual(newSettings());
  });
  it('靜音鈕關掉全部，再按回到原本的樣子', () => {
    const s = { ...newSettings(), music: false };
    const before = toggleMute(s, null);
    expect(isMuted(s)).toBe(true);
    toggleMute(s, before);
    expect([s.music, s.sfx]).toEqual([false, true]);
    // 開啟時就是靜音：沒有可以回去的狀態，全部打開
    const t = parseSettings(null, '1');
    toggleMute(t, null);
    expect([t.music, t.sfx]).toEqual([true, true]);
  });
});

describe('瀏覽器的存檔', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.resetModules();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());
  const open = () => import('../src/app/storage.ts');

  it('從來沒玩過才是新玩家；任何一種舊存檔都算玩過', async () => {
    const s = await open();
    expect(s.isNewPlayer()).toBe(true);
    s.saveProgress(newProgress());
    expect(s.isNewPlayer()).toBe(false);
    for (const k of ['save', 'best', 'plays']) {
      store.clear();
      vi.resetModules();
      store.set(`recoil.${k}`, '1');
      expect((await open()).isNewPlayer(), k).toBe(false);
    }
  });

  it('第一次讀到舊存檔就升級，舊的原封不動', async () => {
    const old = { 'recoil.save': '{"version":1,"wave":5,"ship":"puck"}', 'recoil.best': '777', 'recoil.plays': '3', 'recoil.muted': '1' };
    for (const [k, v] of Object.entries(old)) store.set(k, v);
    const s = await open();
    const p = s.loadProgress();
    expect(p).toMatchObject({ wave: 5, ship: 'puck', games: 3, best: { 2: 777 } });
    expect(isMuted(s.loadSettings())).toBe(true);
    s.saveProgress({ ...p, wave: 6 });
    expect(s.loadProgress().wave).toBe(6);
    for (const [k, v] of Object.entries(old)) expect(store.get(k)).toBe(v);
  });

  it('換成新格式後又玩了舊版：比較好的紀錄併進來；沒再玩就不會重複併', async () => {
    const day = (best: number, tries: number) => ({ '2026-12-25': { best, tries, rules: 2, old: 0 } });
    const old = (o: object) => store.set('recoil.save', JSON.stringify({ version: 1, wave: 3, ship: 'puck', lastDay: 20812, streak: 1, days: day(500, 1), ...o }));
    old({});
    store.set('recoil.best', '1000');
    const s = await open();
    const p = s.loadProgress();
    p.best[RULES] = 50;
    p.wave = 9;
    p.ship = 'comet';
    p.levels['w1-1'] = { stars: [true, false, false], bestTime: 9, tries: 1 };
    s.saveProgress(p);
    expect(s.loadProgress()).toMatchObject({ wave: 9, ship: 'comet', best: { 2: 1000, [RULES]: 50 } });
    // 在舊版打出新紀錄、解鎖、連續兩天
    old({ wave: 5, bosses: 1, days: { ...day(900, 3), '2026-12-26': { best: 70, tries: 1, rules: 2, old: 0 } }, lastDay: 20813, streak: 2 });
    store.set('recoil.best', '3000');
    const q = s.loadProgress();
    expect(q).toMatchObject({ wave: 9, bosses: 1, ship: 'comet', best: { 2: 3000, [RULES]: 50 }, lastDay: 20813, streak: 2, levels: p.levels });
    expect(q.days['2026-12-25']).toEqual({ best: { 2: 900 }, tries: 3 });
    expect(q.days['2026-12-26']!.best[2]).toBe(70);
    // 還原別台的備份：這台的舊紀錄不會混進去
    s.saveProgress({ ...newProgress(), wave: 2, legacy: '別台' });
    expect(s.loadProgress()).toMatchObject({ wave: 2, bosses: 0, best: {} });
  });

  it('壞掉或比較新的存檔，蓋掉之前先另外留一份', async () => {
    store.set('recoil.best', '888');
    store.set('recoil.data', '{broken');
    const s = await open();
    expect(s.loadProgress().best).toEqual({ 2: 888 });
    expect(store.get('recoil.data.bad')).toBe('{broken');
    const newer = JSON.stringify({ version: 5, wave: 9, jewels: 3 });
    store.set('recoil.data', newer);
    expect(s.loadProgress().wave).toBe(9);
    expect(store.get('recoil.data.v5')).toBe(newer);
  });

  it('不能用時改記在記憶體', async () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } });
    const s = await open();
    expect(s.isNewPlayer()).toBe(true);
    expect(s.saveProgress({ ...newProgress(), wave: 7 })).toBe(false);
    expect(s.loadProgress().wave).toBe(7);
  });
});

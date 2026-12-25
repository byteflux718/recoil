import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { idleBot, randomBot, randomPick } from '../src/sim/bots.ts';
import {
  goalText, LEVELS, levelById, levelStatus, levelUnlocked, nextLevel, recordResult, starCount, starText, unlockText, WORLD_NAMES,
  type CampaignProgress, type LevelResult,
} from '../src/sim/campaign.ts';
import { COURSE, ENEMY, SHIP, STEP, TERRAIN } from '../src/sim/config.ts';
import type { Level, Shape } from '../src/sim/levels.ts';
import { pilotBot, playLevel, replay, SKILL, type Log } from '../src/sim/pilot.ts';
import { SHIP_IDS, type ShipId } from '../src/sim/ships.ts';
import { cellAt, makeTerrain, probe, route, tolls } from '../src/sim/terrain.ts';
import { createLevelWorld, step } from '../src/sim/world.ts';

const each = LEVELS.map((l) => [`${l.no} ${l.name}`, l] as const);
const gap = (l: Level, x: number, y: number) => Math.min(Infinity, ...l.blocks.map((b) => probe(b, x, y).d));
const thickness = (s: Shape) => (s.at === 'box' ? Math.min(s.w, s.h) : s.r * 2);

describe.each(each)('關卡資料：%s', (_, l) => {
  it('編號、文字和星星齊全', () => {
    expect(LEVELS.filter((q) => q.id === l.id)).toHaveLength(1);
    expect(levelById(l.id)).toBe(l);
    expect(WORLD_NAMES[l.world]).toBeTruthy();
    expect(l.name.length).toBeLessThanOrEqual(6);
    expect(l.hint.length).toBeGreaterThan(5);
    expect(l.hint.length).toBeLessThanOrEqual(20);
    // 直向時場地會轉置，方向詞會變成錯的
    expect(l.hint).not.toMatch(/[左右]|[上下][方面邊]|[往向朝][上下]/);
    expect(l.stars[0].kind).toBe('clear');
    expect(new Set(l.stars.map((s) => s.kind)).size).toBe(3);
    for (const ship of SHIP_IDS) for (const s of l.stars) expect(starText(s, ship)).toBeTruthy();
    expect(goalText(l)).toBeTruthy();
  });
  it('限制子彈的規則前後一致', () => {
    const shots = l.stars.find((s) => s.kind === 'shots');
    // 重擊不花子彈，能用的話子彈限制就沒有意義
    if (l.ammo || shots) expect(l.heavy).toBe(false);
    if (l.kind === 'puzzle') {
      expect(l.upgrades).toBe(false);
      expect(l.ammo).not.toBeNull();
    }
    if (l.ammo && shots?.kind === 'shots') for (const s of SHIP_IDS) expect(l.ammo[s]).toBeGreaterThanOrEqual(Math.ceil(shots.max[s] * 1.2));
    if (l.loop) expect(l.goal.kind).not.toBe('clear');
    if (l.goal.kind === 'clear') expect(l.script?.length).toBeGreaterThan(0);
    const shards = l.stars.find((s) => s.kind === 'shards');
    if (l.goal.kind === 'exit') expect(l.goal.need ?? 0).toBeLessThanOrEqual(l.gems?.length ?? 0);
    if (shards?.kind === 'shards' && !l.loop) {
      const all = (l.script ?? []).reduce((n, g) => n + g.foes.reduce((m, [k]) => m + ENEMY[k].shards, 0), l.gems?.length ?? 0);
      expect(shards.min).toBeLessThanOrEqual(all * 0.7);
    }
  });
  it('地形夠厚，東西不會放在牆裡或場外', () => {
    for (const b of l.blocks) expect(thickness(b)).toBeGreaterThanOrEqual(14);
    const spots: [string, number, number, number][] = [['起點', ...l.start, SHIP.r + 8]];
    for (const [x, y] of l.gems ?? []) spots.push(['碎片', x, y, SHIP.r]);
    for (const g of l.script ?? []) for (const [k, x, y] of g.foes) spots.push([k, x, y, ENEMY[k].r + 2]);
    for (const p of l.portals ?? []) spots.push(['傳送門', ...p.a, TERRAIN.gateR], ['傳送門', ...p.b, TERRAIN.gateR]);
    if (l.goal.kind === 'exit') spots.push(['出口', l.goal.x, l.goal.y, COURSE.exitR]);
    if (l.goal.kind === 'escort') for (const [x, y] of l.goal.path) spots.push(['貨艙路線', x, y, COURSE.cargo.r]);
    for (const [name, x, y, r] of spots) {
      expect(Math.min(x, y, l.w - x, l.h - y), `${name} ${x},${y} 離場邊`).toBeGreaterThanOrEqual(r);
      expect(gap(l, x, y), `${name} ${x},${y} 離地形`).toBeGreaterThanOrEqual(r);
    }
    // 開局不能一出來就碰到人
    for (const [, x, y] of l.script?.[0]?.foes ?? []) expect(Math.hypot(x - l.start[0], y - l.start[1])).toBeGreaterThan(150);
  });
  it('每個要去的地方、每隻敵人出現的位置都走得到', () => {
    const t = makeTerrain(l);
    if (!t) return;
    // 箱子打得破，所以算走得到
    const nav = route(tolls(l.w, l.h, t, 3), t, ...l.start);
    const spots = [...(l.gems ?? []), ...(l.script ?? []).flatMap((g) => g.foes.map(([, x, y]) => [x, y] as const))];
    if (l.goal.kind === 'exit') spots.push([l.goal.x, l.goal.y]);
    for (const [x, y] of spots) expect(nav.cost[cellAt(nav, x, y)], `${x},${y}`).toBeLessThan(Infinity);
  });
});

describe('實際操作紀錄', () => {
  const load = (l: Level) => JSON.parse(readFileSync(new URL(`./replays/${l.id}.json`, import.meta.url), 'utf8')) as Record<ShipId, Log>;
  it.each(LEVELS.flatMap((l) => SHIP_IDS.map((s) => [l.no, l.name, s, l] as const)))('第 %i 關「%s」用 %s 重播：過關而且三顆星', (_n, _name, ship, l) => {
    const r = replay(createLevelWorld(l, ship), load(l)[ship]).course!.result;
    expect(r).toMatchObject({ win: true, stars: [true, true, true] });
    // 解謎關的子彈要有餘裕，不是剛剛好
    if (l.ammo) expect(r!.shots).toBeLessThanOrEqual(l.ammo[ship] * 0.85);
  });
  it('同樣的操作重播兩次，每個數字都相同', () => {
    const l = LEVELS[8]!;
    const [a, b] = [0, 1].map(() => replay(createLevelWorld(l, 'comet'), load(l).comet));
    expect(a!.course!.result).toEqual(b!.course!.result);
    expect([a!.player.x, a!.player.y, a!.score]).toEqual([b!.player.x, b!.player.y, b!.score]);
  });
});

describe('不會卡在既不失敗也不過關', () => {
  it.each(each)('%s：普通程度的玩家一定有結果', (_, l) => {
    const [react, wobble] = SKILL['普通'];
    for (const [i, ship] of SHIP_IDS.entries()) {
      const { stuck } = playLevel(createLevelWorld(l, ship), pilotBot(i + 900, react, wobble), randomPick(i), 150);
      expect(stuck, ship).toBe(false);
    }
  });
  it.each(each.filter(([, l]) => l.ammo))('%s：亂開槍把子彈用完，會在幾秒內判定失敗', (_, l) => {
    for (const ship of SHIP_IDS) {
      for (let seed = 1; seed <= 4; seed++) {
        const w = createLevelWorld(l, ship);
        const bot = randomBot(seed);
        let dry = 0;
        for (let i = 0; i < 90 / STEP && !w.over; i++) {
          step(w, { ...bot(w), fire: true, heavy: false }, STEP);
          if (w.course!.ammo === 0) dry += STEP;
        }
        // 重錘要放開才會發射，一直按著不會用掉
        if (ship !== 'hammer') expect(w.over).toBe(true);
        expect(dry).toBeLessThan(COURSE.dry + 1.5);
      }
    }
  });
  it('不動的玩家：有敵人的關卡會輸，不會永遠僵著', () => {
    for (const l of LEVELS.filter((q) => q.goal.kind === 'clear' || q.goal.kind === 'boss')) {
      const { world, stuck } = playLevel(createLevelWorld(l), idleBot(), () => 0, 150);
      expect(stuck, l.name).toBe(false);
      expect(world.course!.result!.win).toBe(false);
    }
  });
});

describe('進度', () => {
  const result = (l: Level, win: boolean, stars: LevelResult['stars'], time = 20): LevelResult =>
    ({ level: l.id, ship: 'comet', win, reason: win ? 'exit' : 'hull', text: '', stars, time, shots: 0, hurts: 0, shards: 0, score: 0 });
  it('星星分次累積，只回報新拿到的；輸了只加次數', () => {
    const p: CampaignProgress = {};
    const l = LEVELS[0]!;
    expect(recordResult(p, result(l, false, [false, false, false]))).toEqual([false, false, false]);
    expect(p[l.id]).toEqual({ stars: [false, false, false], bestTime: null, tries: 1 });
    expect(recordResult(p, result(l, true, [true, true, false], 30))).toEqual([true, true, false]);
    expect(recordResult(p, result(l, true, [true, false, true], 40))).toEqual([false, false, true]);
    expect(p[l.id]).toEqual({ stars: [true, true, true], bestTime: 30, tries: 3 });
    expect(starCount(p[l.id])).toBe(3);
  });
  it('過一關解鎖下一關；卡在解謎關時可以先玩再下一關', () => {
    const p: CampaignProgress = {};
    expect(LEVELS.filter((l) => levelUnlocked(p, l))).toEqual([LEVELS[0]]);
    expect(unlockText(p, LEVELS[1]!)).toContain('第 1 關');
    for (const [i, l] of LEVELS.entries()) {
      const next = LEVELS[i + 1];
      const after = LEVELS[i + 2];
      if (next) expect(levelUnlocked(p, next)).toBe(LEVELS[i]!.kind === 'puzzle');
      recordResult(p, result(l, true, [true, false, false]));
      if (next) expect(levelUnlocked(p, next)).toBe(true);
      if (after) expect(levelUnlocked(p, after)).toBe(next!.kind === 'puzzle');
      expect(nextLevel(l)).toBe(next ?? null);
    }
  });
  it('狀態查詢不會改到遊戲，無盡模式回傳 null', () => {
    for (const l of LEVELS) {
      const w = createLevelWorld(l, 'puck');
      const before = JSON.stringify(w.course);
      const s = levelStatus(w)!;
      expect(JSON.stringify(w.course)).toBe(before);
      expect(s.goal.total).toBeGreaterThan(0);
      expect(s.goal.done).toBe(0);
      expect(s.stars).toEqual(['kept', 'kept', 'kept']);
      expect(s.ammo).toEqual(l.ammo ? { left: l.ammo.puck, total: l.ammo.puck } : null);
    }
  });
});

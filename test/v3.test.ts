import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentStreak, finishDaily, newProgress, parseProgress, RULES, startDaily, unlockedShips } from '../src/app/progress.ts';
import { runLink, shareText } from '../src/app/scorecard.ts';
import { playGame, randomPick, skilledBot } from '../src/sim/bots.ts';
import { bossPull, spawnBoss } from '../src/sim/boss.ts';
import { addEnemy } from '../src/sim/combat.ts';
import { BOSS, CAP, SHIP, STEP, WAVE } from '../src/sim/config.ts';
import { createDailyWorld, DAILY_ARENA, dayAt, daySeed, dayShip, dayText, FIRST_DAY, msToNextDay, parseDay, readDayLink } from '../src/sim/daily.ts';
import { Rng } from '../src/sim/rng.ts';
import { SHIP_IDS, SHIPS, type ShipId } from '../src/sim/ships.ts';
import type { Input, World } from '../src/sim/types.ts';
import { forecast, handling, ramSpeedNow, thrustNow } from '../src/sim/handling.ts';
import { loadout, MAX_LEVEL, noUpgrades, thrust, UPGRADE_IDS, type Upgrades } from '../src/sim/upgrades.ts';
import { choose, waveLength } from '../src/sim/waves.ts';
import { createWorld, step } from '../src/sim/world.ts';

const FIRST_BOSS = Array.from({ length: WAVE.bossEvery - 1 }, (_, i) => waveLength(i + 1)).reduce((a, b) => a + b);
const idle: Input = { aim: 0, fire: false, heavy: false };
const D = (s: string) => parseDay(s)!;
const run = (w: World, input: Input | ((w: World) => Input), seconds: number) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(w, typeof input === 'function' ? input(w) : input, STEP);
};
function* builds(): Generator<Upgrades> {
  const total = UPGRADE_IDS.reduce((n, id) => n * (MAX_LEVEL[id] + 1), 1);
  for (let i = 0; i < total; i++) {
    const u = noUpgrades();
    let rest = i;
    for (const id of UPGRADE_IDS) {
      u[id] = rest % (MAX_LEVEL[id] + 1);
      rest = Math.floor(rest / (MAX_LEVEL[id] + 1));
    }
    yield u;
  }
}

describe('每日挑戰的日期', () => {
  it('UTC+8 午夜換日，和執行環境的時區無關', () => {
    const before = Date.parse('2026-12-31T15:59:59.999Z');
    expect(dayText(dayAt(before))).toBe('2026-12-31');
    expect(msToNextDay(before)).toBe(1);
    expect(dayText(dayAt(before + 1))).toBe('2027-01-01');
    expect(msToNextDay(before + 1)).toBe(86_400_000);
    expect(dayText(dayAt(Date.parse('2027-01-01T00:00:00+08:00')))).toBe('2027-01-01');
  });

  it('日期固定換成同一個種子和船，相鄰兩天不同船，四艘都會輪到', () => {
    // 寫死的值：之後誰改了算法，已分享的連結就會變成別的內容
    expect(FIRST_DAY).toBe(D('2026-12-25'));
    expect([0, 1, 2].map((i) => [daySeed(FIRST_DAY + i), dayShip(FIRST_DAY + i)])).toMatchSnapshot();
    const ships = Array.from({ length: 400 }, (_, i) => dayShip(FIRST_DAY + i));
    for (let i = 1; i < ships.length; i++) expect(ships[i]).not.toBe(ships[i - 1]);
    for (const id of SHIP_IDS) expect(ships.filter((s) => s === id).length).toBe(100);
    expect(new Set(Array.from({ length: 1000 }, (_, i) => daySeed(FIRST_DAY + i))).size).toBe(1000);
  });

  it('網址日期：今天、過期、未來、亂填', () => {
    const today = D('2027-03-01');
    expect(readDayLink(null, today)).toEqual({ day: null, status: 'none' });
    expect(readDayLink('2027-03-01', today)).toEqual({ day: today, status: 'today' });
    expect(readDayLink('2027-02-28', today)).toEqual({ day: today - 1, status: 'past' });
    expect(readDayLink('2027-03-02', today).status).toBe('future');
    for (const bad of ['', '2027-02-29', '2027-13-01', '2026-12-24', '1970-01-01', '27-3-1', '2027-03-01 ', '2027-03-01T00:00', '<img>', '９９９９-０１-０１', '-1', 'NaN', '0000-00-00']) {
      expect(readDayLink(bad, today), bad).toEqual({ day: null, status: 'invalid' });
    }
  });
});

describe('每日挑戰的內容', () => {
  it('同一天、同樣操作得到完全相同的一局', () => {
    const play = (day: number) => {
      const w = createDailyWorld(day);
      playGame(w, skilledBot(3, 0.2, 0.1), 200, randomPick(1));
      return { t: w.t, score: w.score, kills: w.kills, picked: w.picked, ship: w.ship };
    };
    expect(play(FIRST_DAY)).toEqual(play(FIRST_DAY));
    expect(play(FIRST_DAY)).not.toEqual(play(FIRST_DAY + 1));
  });

  it('怎麼打都是同樣的出怪順序和第一次出卡', () => {
    const kinds = (input: (w: World) => Input, day: number) => {
      const w = createDailyWorld(day);
      const seen: string[] = [];
      const known = new Set<object>();
      let offer = null;
      while (w.wave < 4) {
        w.player.invuln = 9;
        if (w.offer) {
          offer ??= w.offer;
          choose(w, 0);
        }
        step(w, input(w), STEP);
        // 出怪順序只比第一波：後面每一波從第幾批開始要看清得多快
        for (const m of w.wave === 1 ? w.warnings : []) if (!known.has(m)) {
          known.add(m);
          seen.push(m.kind);
        }
      }
      return { seen, offer };
    };
    for (let i = 0; i < 4; i++) {
      const a = kinds(() => idle, FIRST_DAY + i);
      const b = kinds(skilledBot(5, 0.2, 0.1), FIRST_DAY + i);
      const n = Math.min(a.seen.length, b.seen.length);
      expect(n).toBeGreaterThan(5);
      expect(b.seen.slice(0, n)).toEqual(a.seen.slice(0, n));
      // 不動的人升不了級；兩種打法都升級時，第一次的卡一樣
      expect(b.offer).toHaveLength(3);
      expect(kinds(skilledBot(9, 0.3, 0.2), FIRST_DAY + i).offer).toEqual(b.offer);
    }
  });

  it('場地固定大小', () => {
    expect(createDailyWorld(FIRST_DAY)).toMatchObject(DAILY_ARENA);
  });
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
    expect(p.days[dayText(d)]).toEqual({ best: 100, tries: 2, rules: RULES, old: 0 });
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

  it('壞掉的存檔不會丟例外，好的欄位會留下', () => {
    for (const bad of [null, '', '{', 'null', '[]', '3', '"x"', '{"days":[1],"ship":{},"wave":"9","streak":-1,"plays":null}', '{"wave":1e999,"days":{"__proto__":{"best":1}}}']) {
      expect(parseProgress(bad), String(bad)).toEqual(newProgress());
    }
    const p = parseProgress(JSON.stringify({
      version: 99, wave: 4.7, bosses: -2, ship: 'puck', lastDay: 1.5, extra: 1,
      days: { '2027-01-01': { best: 50, tries: 'x' }, 'bad': { best: 9 }, '2027-02-30': { best: 9 } },
    }));
    expect(p).toMatchObject({ version: 1, wave: 4, bosses: 0, ship: 'puck', lastDay: null, days: { '2027-01-01': { best: 0, old: 50, tries: 0 } } });
    expect(Object.keys(p.days)).toHaveLength(1);
    // 沒解鎖的船不能靠存檔選到
    expect(parseProgress('{"ship":"hammer"}').ship).toBe('comet');
    const good = { ...newProgress(), wave: 5, ship: 'puck' as const, lastDay: FIRST_DAY, streak: 3 };
    expect(parseProgress(JSON.stringify(good))).toEqual(good);
  });

  it('飛船調整前的每日最佳另外保留，新成績重新算', () => {
    const p = parseProgress('{"version":1,"days":{"2026-12-25":{"best":9000,"tries":3}},"lastDay":20812,"streak":1,"dailies":3}');
    const key = '2026-12-25';
    expect(p.days[key]).toEqual({ best: 0, old: 9000, tries: 3, rules: RULES });
    expect(p).toMatchObject({ streak: 1, dailies: 3 });
    expect(finishDaily(p, D(key), 500, true)).toBe(true);
    const again = parseProgress(JSON.stringify(p));
    expect(again.days[key]).toEqual({ best: 500, old: 9000, tries: 3, rules: RULES });
  });

  it('只保留最近的每日紀錄', () => {
    const p = newProgress();
    for (let i = 0; i < 100; i++) startDaily(p, FIRST_DAY + i);
    expect(Object.keys(p.days)).toHaveLength(60);
    startDaily(p, FIRST_DAY);
    expect(p.days[dayText(FIRST_DAY)]!.tries).toBe(1);
  });

  describe('localStorage', () => {
    afterEach(() => vi.unstubAllGlobals());
    it('不能用時改記在記憶體，壞掉的最高分當作沒有', async () => {
      vi.stubGlobal('localStorage', { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } });
      const s = await import('../src/app/storage.ts');
      s.saveProgress({ ...newProgress(), wave: 7 });
      expect(s.loadProgress().wave).toBe(7);
      vi.stubGlobal('localStorage', { getItem: () => 'abc', setItem() {} });
      expect(s.loadBest()).toBe(0);
      expect(s.loadProgress()).toEqual(newProgress());
    });
  });
});

it('分享文字含分數和連結，每日挑戰的連結打得開同一天', () => {
  const base = { score: 45730, wave: 5, combo: 38, bosses: 1, upgrades: noUpgrades(), ship: 'comet' as const, device: '電腦' };
  expect(shareText({ ...base, date: null })).toContain('https://byteflux718.github.io/recoil/');
  expect(shareText({ ...base, date: null })).not.toContain('daily');
  const text = shareText({ ...base, date: '2027-01-02' });
  expect(text).toContain('45,730');
  const link = new URL(runLink({ ...base, date: '2027-01-02' }));
  expect(text).toContain(link.href);
  expect(readDayLink(new URLSearchParams(link.hash.slice(1)).get('daily'), D('2027-01-02')).status).toBe('today');
});

describe.each(SHIP_IDS)('飛船 %s', (ship: ShipId) => {
  it('任何強化組合的數值都在範圍內，吸力不超過推力的一半', () => {
    for (const u of builds()) {
      const l = loadout(u, ship);
      const numbers = Object.values(l).filter((v): v is number => typeof v === 'number');
      if (
        l.pellets > CAP.pellets || l.recoil > SHIPS[ship].maxRecoil || l.speedCap > SHIP.hardCap || l.interval < 0.045 || thrust(l) / l.duty < 150 ||
        l.dmg <= 0 || l.maxHp !== SHIP.hp + u.hull || numbers.some((v) => Number.isNaN(v))
      ) throw new Error(JSON.stringify({ u, l }));
    }
  });

  it('全部疊滿亂打 15 秒：速度、子彈、位置都不破上限', () => {
    const w = createWorld(5, 526, 1140, false, { ship });
    w.upgrades = { ...MAX_LEVEL };
    w.gun = loadout(w.upgrades, ship);
    w.waveT = Infinity;
    for (let i = 0; i < 15 / STEP; i++) {
      w.player.invuln = 1;
      step(w, { aim: i * 0.003, fire: i % 90 < 80, heavy: i % 500 < 60 }, STEP);
      const { x, y, vx, vy } = w.player;
      if (!(Math.hypot(vx, vy) <= SHIP.hardCap + 1e-6 && w.shots.length <= CAP.shots && x >= 0 && y >= 0 && x <= w.w && y <= w.h)) {
        throw new Error(JSON.stringify({ i, x, y, vx, vy, shots: w.shots.length }));
      }
    }
  });

  it('最強的吸力下，朝頭目開槍仍逃得出爆炸範圍', () => {
    // 沒強化、推力最弱和各種隨機組合
    const rng = new Rng(9);
    const list = [noUpgrades(), { ...noUpgrades(), tail: 1, hull: 2 }, { ...MAX_LEVEL } as Upgrades];
    for (let i = 0; i < 300; i++) {
      const u = noUpgrades();
      for (const id of UPGRADE_IDS) u[id] = Math.floor(rng.next() * (MAX_LEVEL[id] + 1));
      list.push(u);
    }
    // 頭目最早登場的時刻和很後期都要逃得出
    for (const [u, t] of list.flatMap((u) => [[u, FIRST_BOSS], [u, 200]] as const)) {
      const w = createWorld(1, 3000, 3000, false, { ship });
      w.t = t;
      w.upgrades = u;
      w.gun = loadout(u, ship);
      spawnBoss(w);
      const b = w.boss!;
      Object.assign(b, { x: 1500, y: 1500, px: 1500, py: 1500, vx: 0, vy: 0, hp: 1e9 });
      Object.assign(b.boss!, { mode: 'inhale', t: BOSS.inhale, dur: BOSS.inhale, rage: true, maxHp: 1e9 });
      Object.assign(w.player, { x: 1590, y: 1500, invuln: 99 });
      expect(bossPull(w)).toBeLessThanOrEqual(thrustNow(w) * BOSS.pullCap + 1e-6);
      while (b.boss!.mode === 'inhale' && b.boss!.t > 2 * STEP) {
        const aim = Math.atan2(b.y - w.player.y, b.x - w.player.x);
        step(w, { aim, fire: w.player.wind < 1, heavy: false }, STEP);
      }
      const d = Math.hypot(w.player.x - b.x, w.player.y - b.y);
      if (d < BOSS.inhaleR + SHIP.r) throw new Error(JSON.stringify({ u, t, d }));
    }
  });

  it('自動玩家能玩完整局，不會卡住', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const w = createWorld(seed, 1040, 560, false, { ship });
      playGame(w, skilledBot(seed, 0.3, 0.16), 900, randomPick(seed));
      expect(w.over).toBe(true);
      expect(w.score).toBeGreaterThan(0);
    }
  });
});

describe('操作方式', () => {
  it('重錘按住不射、放開才射，蓄越滿推越遠', () => {
    const kick = (hold: number) => {
      const w = createWorld(1, 4000, 4000, false, { ship: 'hammer' });
      run(w, { ...idle, fire: true }, hold);
      expect(w.shots).toHaveLength(0);
      expect(w.player.vx).toBe(0);
      step(w, idle, STEP);
      expect(w.shots).toHaveLength(1);
      return -w.player.vx;
    };
    expect(kick(0.7)).toBeGreaterThan(kick(0.15) * 1.6);
  });

  it('火舌噴太久會過熱停火，冷卻後恢復', () => {
    const w = createWorld(1, 4000, 4000, false, { ship: 'flare' });
    w.waveT = Infinity;
    run(w, () => ({ ...idle, fire: true }), SHIPS.flare.heat!.time + 0.05);
    expect(w.player.hot).toBe(true);
    run(w, idle, 1);
    expect(w.player.hot).toBe(false);
  });

  it('冰壺停火後滑得比彗星遠', () => {
    const slide = (ship: ShipId) => {
      const w = createWorld(1, 9000, 9000, false, { ship });
      w.player.vx = 400;
      const x = w.player.x;
      for (let i = 0; i < 240; i++) {
        w.player.invuln = 1;
        w.warnings = [];
        step(w, idle, STEP);
      }
      return w.player.x - x;
    };
    expect(slide('puck')).toBeGreaterThan(slide('comet') * 1.5);
  });
});

describe('開局好控制', () => {
  /** 沒有敵人的空場地 */
  const empty = (ship: ShipId, size = 40000) => {
    const w = createWorld(1, size, size, false, { ship });
    Object.assign(w, { phase: 'fight', waveNew: false, waveT: Infinity, spawnT: Infinity });
    return w;
  };
  const hold = (w: World): Input => ({ ...idle, fire: w.player.wind < 1 });
  const speed = (w: World) => Math.hypot(w.player.vx, w.player.vy);

  it.each(SHIP_IDS)('%s：按住三秒不會太快，點一下只移動一小步', (ship) => {
    const w = empty(ship);
    let top = 0;
    for (let i = 0; i < 3 / STEP; i++) {
      step(w, hold(w), STEP);
      top = Math.max(top, speed(w));
    }
    expect(top).toBeGreaterThan(200);
    expect(top).toBeLessThan(380);
    const tap = empty(ship);
    const x = tap.player.x;
    run(tap, { ...idle, fire: true }, 0.05);
    run(tap, idle, 1);
    expect(x - tap.player.x).toBeGreaterThan(3);
    expect(x - tap.player.x).toBeLessThan(90);
  });

  it.each(SHIP_IDS)('%s：手感平滑放開，不會突然變快', (ship) => {
    const w = empty(ship);
    let last = handling(w);
    for (w.t = 0; w.t < 100; w.t += 0.5) {
      const h = handling(w);
      expect(h.push).toBeGreaterThanOrEqual(last.push);
      expect(h.push - last.push).toBeLessThan(0.01);
      expect(h.cap - last.cap).toBeLessThan(6);
      expect(last.coast - h.coast).toBeLessThan(0.1);
      last = h;
    }
    expect(last.push).toBe(1);
    expect(last.cap).toBe(w.gun.speedCap);
  });

  it('除了冰壺，放手後一秒內就停；冰壺會一直滑', () => {
    for (const ship of SHIP_IDS) {
      const w = empty(ship);
      w.player.vx = 280;
      run(w, idle, 1);
      if (ship === 'puck') expect(speed(w)).toBeGreaterThan(200);
      else expect(speed(w)).toBeLessThan(40);
    }
  });

  it('冰壺朝滑行方向開一槍就煞住，不會被推過頭；側向開槍照常轉向', () => {
    for (const [t, v] of [[0, 270], [200, 340]] as const) {
      const w = empty('puck');
      w.t = t;
      w.player.vx = v;
      step(w, { ...idle, fire: true }, STEP);
      expect(Math.abs(w.player.vx)).toBeLessThan(v * 0.4);
      expect(w.player.vx).toBeGreaterThan(-20);
      if (t) expect(w.events.some((e) => e.type === 'brake')).toBe(true);
    }
    const side = empty('puck');
    side.player.vx = 200;
    step(side, { ...idle, aim: Math.PI / 2, fire: true }, STEP);
    expect(side.player.vx).toBeGreaterThan(195);
    expect(side.player.vy).toBeLessThan(-80);
  });

  it('預計路線和實際走的一樣，含彈牆', () => {
    const p = empty('puck', 700);
    p.player.vx = 270;
    p.player.vy = 120;
    const path = forecast(p);
    run(p, idle, 1.04);
    expect(Math.hypot(path.at(-1)!.x - p.player.x, path.at(-1)!.y - p.player.y)).toBeLessThan(12);
    const h = empty('hammer');
    run(h, { ...idle, fire: true }, 0.5);
    const end = forecast(h).at(-1)!;
    run(h, idle, 1.04);
    expect(Math.hypot(end.x - h.player.x, end.y - h.player.y)).toBeLessThan(12);
    expect(forecast(empty('comet'))).toEqual([]);
  });

  it.each(SHIP_IDS)('%s：衝撞裝甲在開局和後期都用得到', (ship) => {
    for (const t of [16, 200]) {
      const w = empty(ship);
      w.t = t;
      w.gun = loadout({ ...noUpgrades(), ram: 1 }, ship);
      let ok = false;
      for (let i = 0; i < 3 / STEP; i++) {
        step(w, hold(w), STEP);
        ok ||= speed(w) >= ramSpeedNow(w);
      }
      expect(ok, String(t)).toBe(true);
    }
  });

  it('重錘：可以取消蓄力；開砲會震開貼身的敵人', () => {
    const w = empty('hammer');
    run(w, { ...idle, fire: true }, 0.3);
    step(w, { ...idle, cancel: true }, STEP);
    run(w, idle, 0.5);
    expect(w.player.wind).toBe(0);
    expect(w.shots).toHaveLength(0);
    expect(speed(w)).toBe(0);
    const q = empty('hammer');
    const e = addEnemy(q, 'seeker', q.player.x - 70, q.player.y);
    q.player.invuln = 9;
    q.player.wind = 1;
    step(q, idle, STEP);
    expect(e.vx).toBeLessThan(-200);
  });
});

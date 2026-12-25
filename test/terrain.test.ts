import { describe, expect, it } from 'vitest';
import { randomBot, randomPick } from '../src/sim/bots.ts';
import { LEVELS, levelStatus } from '../src/sim/campaign.ts';
import { addEnemy, ownBlast } from '../src/sim/combat.ts';
import { SHIP, STEP, TERRAIN } from '../src/sim/config.ts';
import type { Block, Level } from '../src/sim/levels.ts';
import { choose, gainXp } from '../src/sim/growth.ts';
import { SHIP_IDS } from '../src/sim/ships.ts';
import { march, nearestBlock, probe, sees } from '../src/sim/terrain.ts';
import type { GameEvent, Input, World } from '../src/sim/types.ts';
import { loadout, MAX_LEVEL, noUpgrades } from '../src/sim/upgrades.ts';
import { createLevelWorld, step } from '../src/sim/world.ts';

const idle: Input = { aim: 0, fire: false, heavy: false };
const lab = (o: Partial<Level>): Level => ({
  id: 'lab', world: 0, no: 1, name: '', hint: '', kind: 'action', w: 1040, h: 560, start: [500, 280], goal: { kind: 'survive', seconds: 9999 },
  stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 9 }], scene: 'isles', upgrades: false, heavy: true, ammo: null, ease: 1, threat: 0, blocks: [], ...o,
});
const box = (kind: Block['kind'], x: number, y: number, w: number, h: number, hp?: number): Block => ({ at: 'box', kind, x, y, w, h, ...(hp ? { hp } : {}) });
function run(w: World, input: Input | ((w: World) => Input), seconds: number, each?: (w: World) => void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP) && !w.over; i++) {
    step(w, typeof input === 'function' ? input(w) : input, STEP);
    all.push(...w.events);
    each?.(w);
  }
  return all;
}
/** 現在有沒有東西穿牆或卡在牆裡；沒問題回傳空字串 */
function broken(w: World): string {
  const t = w.terrain!;
  const p = w.player;
  const deep = (x: number, y: number) => nearestBlock(t, x, y)?.d ?? Infinity;
  if (deep(p.x, p.y) < p.r - 2.1) return `船陷進牆 ${p.x},${p.y}`;
  if (!sees(t, p.px, p.py, p.x, p.y)) return `船穿牆 ${p.px},${p.py} → ${p.x},${p.y}`;
  if (!Number.isFinite(p.x + p.y + p.vx + p.vy)) return '船的位置不是數字';
  if (p.x < p.r - 0.01 || p.y < p.r - 0.01 || p.x > w.w - p.r + 0.01 || p.y > w.h - p.r + 0.01) return '船跑出場外';
  for (const e of w.enemies) {
    if (e.boss) continue;
    if (deep(e.x, e.y) < e.r - 2.1) return `${e.kind} 陷進牆 ${e.x},${e.y}`;
    if (!sees(t, e.px, e.py, e.x, e.y)) return `${e.kind} 穿牆`;
  }
  for (const s of [...w.shots, ...w.enemyShots]) if (!s.dead && deep(s.x, s.y) < 0) return `子彈在牆裡 ${s.x},${s.y}`;
  return '';
}

describe('不會穿牆', () => {
  it.each(LEVELS.filter((l) => l.blocks.length).map((l) => [`${l.no} ${l.name}`, l] as const))('%s：亂飛、滿級強化也不會有東西穿牆或卡在牆裡', (_, l) => {
    for (const [i, ship] of SHIP_IDS.entries()) {
      const w = createLevelWorld({ ...l, ammo: null, heavy: true, goal: { kind: 'survive', seconds: 9999 }, loop: true }, ship);
      if (i % 2) w.upgrades = { ...noUpgrades(), ricochet: 2, trail: 2, mine: 1, ram: 1, tail: 1 };
      if (i % 2) w.gun = loadout(w.upgrades, ship);
      const bot = randomBot(i + 11);
      const pick = randomPick(i);
      const bad = new Set<string>();
      for (let k = 0; k < 20 / STEP; k++) {
        // 只看碰撞，不讓它死
        w.player.hp = w.player.maxHp;
        if (w.offer) choose(w, pick(w.offer));
        step(w, bot(w), STEP);
        const b = broken(w);
        if (b) bad.add(b);
      }
      expect([...bad].slice(0, 3), ship).toEqual([]);
    }
  });
  it('用遠超過上限的速度，從各種角度撞最薄的牆也不會穿過去', () => {
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      const w = createLevelWorld(lab({ start: [300, 280], blocks: [box('wall', 200, 180, 200, 14), box('wall', 200, 366, 200, 14), box('wall', 186, 180, 14, 200), box('wall', 400, 180, 14, 200)] }));
      Object.assign(w.player, { vx: Math.cos(a) * 1300, vy: Math.sin(a) * 1300 });
      run(w, idle, 1.2, (q) => expect(broken(q)).toBe(''));
      expect(w.player.x).toBeGreaterThan(200);
      expect(w.player.x).toBeLessThan(400);
      expect(w.player.y).toBeGreaterThan(194);
      expect(w.player.y).toBeLessThan(366);
    }
  });
  it('沿線段前進不會跳過薄牆，斜牆的法線和牆面垂直', () => {
    const w = createLevelWorld(lab({ blocks: [{ at: 'bar', kind: 'wall', x: 400, y: 100, x1: 600, y1: 300, r: 7 }] }));
    const m = march(w.terrain!, 400, 300, 600, 100, 3)!;
    expect(m.hit.nx).toBeCloseTo(-Math.SQRT1_2);
    expect(m.hit.ny).toBeCloseTo(Math.SQRT1_2);
    expect(Math.hypot(m.x - 500, m.y - 200)).toBeCloseTo(10, 0);
    expect(march(w.terrain!, 400, 400, 600, 400, 3)).toBeNull();
  });
});

describe('地形的作用', () => {
  const into = (kind: Block['kind']) => {
    const w = createLevelWorld(lab({ start: [500, 280], blocks: [box(kind, 600, 180, 30, 200, 99)] }));
    w.player.vx = 500;
    return { w, ev: run(w, idle, 0.4) };
  };
  it('撞牆反彈變慢；反彈牆彈得更快；尖刺會受傷', () => {
    const wall = into('wall');
    const bumper = into('bumper');
    const spikes = into('spikes');
    expect(wall.w.player.vx).toBeLessThan(0);
    expect(bumper.w.player.vx).toBeLessThan(wall.w.player.vx * 1.3);
    expect(wall.w.player.hp).toBe(wall.w.player.maxHp);
    expect(spikes.w.player.hp).toBe(spikes.w.player.maxHp - 1);
    expect(wall.ev.some((e) => e.type === 'block' && e.kind === 'wall' && e.who === 'ship')).toBe(true);
  });
  it('一般牆擋下子彈；反彈牆把子彈彈回來，再推船一次', () => {
    const fire = (kind: Block['kind']) => {
      const w = createLevelWorld(lab({ start: [500, 280], blocks: [box(kind, 640, 100, 30, 360)] }));
      const ev = [...run(w, { ...idle, fire: true }, STEP), ...run(w, idle, 0.8)];
      return { x: w.player.x, pushed: ev.filter((e) => e.type === 'selfPush').length };
    };
    expect(fire('wall').pushed).toBe(0);
    expect(fire('bumper').pushed).toBe(1);
    expect(fire('bumper').x).toBeLessThan(fire('wall').x - 5);
  });
  it('反彈彈強化碰到一般牆也會彈', () => {
    const w = createLevelWorld(lab({ start: [500, 280], blocks: [box('wall', 640, 100, 30, 360)] }));
    w.upgrades = { ...noUpgrades(), ricochet: 1 };
    w.gun = loadout(w.upgrades);
    const ev = [...run(w, { ...idle, fire: true }, STEP), ...run(w, idle, 0.8)];
    expect(ev.some((e) => e.type === 'selfPush')).toBe(true);
  });
  it('風會把放手的船帶走，不會吹動固定的碎片', () => {
    const w = createLevelWorld(lab({ winds: [{ x: 0, y: 0, w: 1040, h: 560, vx: 80, vy: 0 }], gems: [[200, 100]] }));
    run(w, idle, 2);
    expect(w.player.vx).toBeGreaterThan(50);
    expect(w.player.vx).toBeLessThanOrEqual(80);
    expect(w.shards[0]!.x).toBe(200);
  });
  it('船和子彈都能穿過傳送門，速度不變，也不會來回一直傳', () => {
    const w = createLevelWorld(lab({ start: [300, 280], blocks: [box('wall', 500, 0, 30, 560)], portals: [{ a: [420, 280], b: [640, 280] }] }));
    const ev = [...run(w, { ...idle, fire: true }, 2 * STEP), ...run(w, idle, 0.4)];
    expect(ev.filter((e) => e.type === 'portal' && e.who === 'shot')).toHaveLength(1);
    w.player.vx = 400;
    let before = 400;
    let kept = 0;
    const seen = run(w, idle, 0.8, (q) => {
      if (q.events.some((e) => e.type === 'portal' && e.who === 'ship')) kept = q.player.vx / before;
      before = q.player.vx;
    }).filter((e) => e.type === 'portal' && e.who === 'ship');
    // 只少了這一步本來就有的阻力
    expect(kept).toBeGreaterThan(0.95);
    expect(seen).toHaveLength(1);
    expect(w.player.x).toBeGreaterThan(640);
  });
  it('箱子打得破，破了就能走；爆炸也炸得到', () => {
    const w = createLevelWorld(lab({ start: [500, 280], blocks: [box('crate', 600, 240, 40, 80)] }));
    const ev = run(w, { ...idle, fire: true }, 2.5);
    expect(ev.some((e) => e.type === 'crateBreak')).toBe(true);
    expect(w.terrain!.blocks).toHaveLength(0);
    const q = createLevelWorld(lab({ blocks: [box('crate', 600, 240, 40, 80)] }));
    ownBlast(q, 590, 280, 80, TERRAIN.crateHp, 0);
    expect(q.terrain!.blocks).toHaveLength(0);
  });
  it('牆和箱子擋得住爆炸', () => {
    const zone = (blocks: Block[]) => {
      const w = createLevelWorld(lab({ start: [500, 280], blocks }));
      w.zones.push({ x: 600, y: 280, r: 200, t: 0.05, dur: 1 });
      run(w, idle, 0.2);
      return w.player.maxHp - w.player.hp;
    };
    expect(zone([box('wall', 900, 0, 30, 30)])).toBe(1);
    expect(zone([box('wall', 545, 180, 20, 200)])).toBe(0);
    expect(zone([box('crate', 545, 180, 20, 200, 99)])).toBe(0);
  });
  it('敵人會繞過牆、也會穿傳送門來找你，不會停在門裡', () => {
    const chase = (o: Partial<Level>, x: number, y: number) => {
      const w = createLevelWorld(lab(o));
      addEnemy(w, 'seeker', x, y);
      run(w, idle, 12, (q) => expect(broken(q)).toBe(''));
      return w.player.maxHp - w.player.hp;
    };
    expect(chase({ start: [500, 280], blocks: [box('wall', 600, 100, 30, 360)] }, 800, 280)).toBeGreaterThan(0);
    expect(chase({ start: [200, 280], blocks: [box('wall', 500, 0, 30, 560)], portals: [{ a: [420, 130], b: [640, 430] }] }, 800, 280)).toBeGreaterThan(0);
  });
  it('砲手隔著牆不會對著牆開槍', () => {
    const w = createLevelWorld(lab({ start: [300, 280], blocks: [box('wall', 500, 0, 30, 560)] }));
    addEnemy(w, 'gunner', 700, 280);
    expect(run(w, idle, 6).filter((e) => e.type === 'enemyShot')).toHaveLength(0);
  });
});

describe('目標與失敗', () => {
  it('出口沒開之前飛進去沒有用；撿夠了才算，收尾時不會受傷', () => {
    const w = createLevelWorld(lab({ start: [500, 280], goal: { kind: 'exit', x: 500, y: 280, need: 1 }, gems: [[700, 280]] }));
    run(w, idle, 0.5);
    expect(w.course!.outro).toBe(0);
    expect(levelStatus(w)!.goal).toMatchObject({ done: 0, total: 1 });
    w.player.x = 700;
    const ev = run(w, idle, 0.1);
    expect(ev.some((e) => e.type === 'exitOpen')).toBe(true);
    Object.assign(w.player, { x: 500, vx: 0, vy: 0 });
    run(w, idle, 0.1);
    expect(levelStatus(w)!.finishing).toBe(true);
    run(w, idle, 2);
    expect(levelStatus(w)!.result).toMatchObject({ win: true, reason: 'exit' });
  });
  it('子彈用完時還在滑行，會等到停下才判定；滑進出口仍算過關', () => {
    const ammo = { comet: 6, puck: 6, flare: 6, hammer: 6 };
    const shoot = (x: number) => {
      const w = createLevelWorld(lab({ start: [500, 280], goal: { kind: 'exit', x, y: 280 }, ammo, heavy: false }));
      const ev = run(w, { ...idle, fire: true }, 12);
      expect(ev.filter((e) => e.type === 'ammoOut')).toHaveLength(1);
      return levelStatus(w)!.result;
    };
    expect(shoot(900)).toMatchObject({ win: false, reason: 'ammo', stars: [false, false, false] });
    // 先看子彈用完時在哪、最後停在哪，出口放在兩者之間
    const probeRun = createLevelWorld(lab({ start: [500, 280], goal: { kind: 'exit', x: 900, y: 50 }, ammo, heavy: false }));
    let dryX = 0;
    run(probeRun, { ...idle, fire: true }, 12, (w) => { if (!dryX && w.course!.ammo === 0) dryX = w.player.x; });
    expect(probeRun.player.x).toBeLessThan(dryX - 45);
    expect(shoot(probeRun.player.x - 20)).toMatchObject({ win: true, shots: 6 });
  });
  it('重擊被關掉的關卡按了也沒有反應', () => {
    const w = createLevelWorld(lab({ heavy: false, blocks: [] }));
    const ev = [...run(w, { ...idle, heavy: true }, 0.8), ...run(w, idle, 0.2)];
    expect(ev.some((e) => e.type === 'heavy')).toBe(false);
    expect(w.player.vx).toBe(0);
  });
  it('貨艙被撞會掉血，掉光就失敗；用子彈推會走得更快', () => {
    const goal = { kind: 'escort', path: [[300, 280], [900, 280]], speed: 20, hp: 2 } as const;
    const w = createLevelWorld(lab({ start: [200, 280], goal }));
    run(w, { ...idle, fire: true }, 1);
    expect(w.course!.cargo!.s).toBeGreaterThan(25);
    for (let i = 0; i < 2; i++) {
      addEnemy(w, 'seeker', w.course!.cargo!.x, w.course!.cargo!.y);
      run(w, idle, 1.3);
    }
    expect(levelStatus(w)!.result).toMatchObject({ win: false, reason: 'cargo' });
  });
  it('同一步死亡又達成目標，算失敗', () => {
    const w = createLevelWorld(lab({ start: [500, 280], goal: { kind: 'exit', x: 500, y: 280, need: 1 }, gems: [[500, 280]] }));
    w.player.hp = 1;
    w.player.invuln = 0;
    w.zones.push({ x: 500, y: 280, r: 90, t: STEP / 2, dur: 1 });
    run(w, idle, 1);
    expect(levelStatus(w)!.result).toMatchObject({ win: false, reason: 'hull' });
  });
  it('一次升好幾級會連續出卡；不能升級的關卡撿了也不會出卡', () => {
    const w = createLevelWorld(lab({ upgrades: true }));
    gainXp(w, 26);
    run(w, idle, STEP);
    expect(w.offer).toHaveLength(3);
    choose(w, 0);
    run(w, idle, 2 * STEP);
    expect(w.offer).toHaveLength(3);
    choose(w, 0);
    run(w, idle, 1);
    expect(w.offer).toBeNull();
    const q = createLevelWorld(lab({ upgrades: false }));
    gainXp(q, 50);
    run(q, idle, 1);
    expect(q.growth).toBeNull();
    expect(q.offer).toBeNull();
  });
});

it('形狀的距離：裡面是負的，外面是正的', () => {
  const b = box('wall', 100, 100, 50, 80);
  expect(probe(b, 125, 140).d).toBe(-25);
  expect(probe(b, 90, 140)).toMatchObject({ d: 10, nx: -1, ny: 0 });
  expect(probe({ at: 'disc', x: 0, y: 0, r: 10 }, 30, 0)).toMatchObject({ d: 20, nx: 1, ny: 0 });
  expect(SHIP.r).toBeGreaterThan(8.2);
  expect(MAX_LEVEL.ricochet).toBeGreaterThan(0);
});

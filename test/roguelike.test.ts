import { describe, expect, it } from 'vitest';
import { playGame, randomPick, skilledBot } from '../src/sim/bots.ts';
import { bossPull, spawnBoss } from '../src/sim/boss.ts';
import { damage } from '../src/sim/combat.ts';
import { BOSS, CAMP, CAP, HEAVY, SHIP, STEP, WAVE } from '../src/sim/config.ts';
import type { GameEvent, Input, World } from '../src/sim/types.ts';
import { drawOffer, loadout, MAX_LEVEL, noUpgrades, thrust, UPGRADE_IDS, type Upgrades } from '../src/sim/upgrades.ts';
import { choose, isBossWave } from '../src/sim/waves.ts';
import { createWorld, step } from '../src/sim/world.ts';

const idle: Input = { aim: 0, fire: false, heavy: false };
const maxed = (): Upgrades => ({ ...MAX_LEVEL });

function run(world: World, input: Input | ((w: World) => Input), seconds: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    step(world, typeof input === 'function' ? input(world) : input, STEP);
    all.push(...world.events);
  }
  return all;
}
/** 直接快轉到這一波結束並出卡 */
function toOffer(world: World): void {
  world.player.invuln = 99;
  world.waveT = 0;
  while (!world.offer) step(world, idle, STEP);
}
function equip(world: World, u: Upgrades): void {
  world.upgrades = u;
  world.gun = loadout(u);
}
/** 列出所有可能的強化組合 */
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

describe('三選一', () => {
  it('每次三張、不重複、不會給已經疊滿的；全滿時改給補給', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const world = createWorld(seed, 1280, 720);
      for (let n = 0; n < 24; n++) {
        const offer = drawOffer(world.upgrades, world.cardRng);
        expect(new Set(offer).size).toBe(3);
        const id = offer[seed % 3]!;
        for (const o of offer) if (o in MAX_LEVEL) expect(world.upgrades[o as 'ram']).toBeLessThan(MAX_LEVEL[o as 'ram']);
        if (id in MAX_LEVEL) world.upgrades[id as 'ram']++;
      }
    }
    expect(drawOffer(maxed(), createWorld(1, 100, 100).cardRng)).toEqual(['repair', 'shield', 'bonus']);
  });

  it('同種子加同樣選擇得到同樣的卡，和戰鬥怎麼打無關', () => {
    const offers = (seed: number, pick: number, input: Input) => {
      const w = createWorld(seed, 1280, 720);
      return Array.from({ length: 3 }, () => {
        w.player.invuln = 99;
        run(w, input, 2);
        toOffer(w);
        const o = w.offer!;
        choose(w, pick);
        return o;
      });
    };
    const a = offers(7, 1, idle);
    expect(offers(7, 1, { ...idle, fire: true, aim: 2 })).toEqual(a);
    expect(offers(8, 1, idle)).not.toEqual(a);
  });

  it('出卡時整個世界凍結，選完立刻進下一波', () => {
    const w = createWorld(3, 1280, 720);
    toOffer(w);
    expect(w.enemies).toEqual([]);
    const frozen = JSON.stringify(w);
    step(w, { ...idle, fire: true, heavy: true }, STEP);
    step(w, { ...idle, fire: true }, STEP);
    expect(JSON.stringify({ ...w, events: JSON.parse(frozen).events })).toBe(frozen);
    expect(choose(w, 5)).toBe(false);
    const id = w.offer![2]!;
    expect(choose(w, 2)).toBe(true);
    expect(choose(w, 0)).toBe(false);
    expect(w.picked).toEqual([id]);
    expect(w).toMatchObject({ wave: 2, phase: 'fight', offer: null });
    step(w, idle, STEP);
    expect(w.events).toContainEqual({ type: 'wave', wave: 2, boss: false });
  });
});

describe('強化疊加', () => {
  it('任何組合的推力、彈丸數、速度上限都在範圍內，而且一定推得動', () => {
    for (const u of builds()) {
      const l = loadout(u);
      if (
        l.pellets > CAP.pellets || l.recoil > CAP.recoil || l.speedCap > SHIP.hardCap || l.interval < 0.1 || thrust(l) < 150 ||
        Object.values(l).some((v) => Number.isNaN(v))
      ) throw new Error(JSON.stringify({ u, l }));
    }
  });

  it('全部疊滿亂打 20 秒：速度、子彈、火焰數量都不破上限，也不會飛出場外', () => {
    const w = createWorld(5, 526, 1140);
    equip(w, maxed());
    w.waveT = Infinity;
    for (let i = 0; i < 20 / STEP; i++) {
      w.player.invuln = 1;
      step(w, { aim: i * 0.003, fire: true, heavy: i % 500 < 60 }, STEP);
      expect(Math.hypot(w.player.vx, w.player.vy)).toBeLessThanOrEqual(SHIP.hardCap + 1e-6);
      expect(w.shots.length).toBeLessThanOrEqual(CAP.shots);
      expect(w.flames.length).toBeLessThanOrEqual(CAP.flames);
      expect(w.player.x).toBeGreaterThanOrEqual(0);
      expect(w.player.y).toBeLessThanOrEqual(w.h);
    }
  });

  it('重擊後位置連續，不會瞬移（第一版的錯誤）', () => {
    const w = createWorld(1, 1280, 720);
    w.player.x = 1000;
    w.player.y = 600;
    run(w, { ...idle, heavy: true }, HEAVY.chargeTime);
    for (let i = 0; i < 120; i++) {
      const { x, y } = w.player;
      step(w, idle, STEP);
      expect(Math.hypot(w.player.x - x, w.player.y - y)).toBeLessThanOrEqual(SHIP.hardCap * STEP + 1e-6);
    }
  });

  it('雙向砲同時往後射，推力變小', () => {
    const push = (u: Upgrades) => {
      const w = createWorld(1, 4000, 4000);
      equip(w, u);
      step(w, { ...idle, fire: true }, STEP);
      return { v: -w.player.vx, shots: w.shots.map((s) => Math.sign(s.vx)) };
    };
    const plain = push(noUpgrades());
    const tail = push({ ...noUpgrades(), tail: 1 });
    expect(tail.shots).toEqual([1, -1]);
    expect(tail.v).toBeCloseTo(plain.v / 2, 0);
  });

  it('反彈彈打到自己會推船，不會扣血', () => {
    const w = createWorld(1, 1280, 720);
    equip(w, { ...noUpgrades(), ricochet: 1 });
    w.player.x = 1200;
    w.waveNew = false;
    step(w, { ...idle, fire: true }, STEP);
    const before = -w.player.vx;
    const ev = run(w, idle, 0.3);
    expect(ev.some((e) => e.type === 'selfPush')).toBe(true);
    expect(-w.player.vx).toBeGreaterThan(before);
    expect(w.player.hp).toBe(SHIP.hp);
  });
});

describe('頭目', () => {
  const arena = [[1280, 720], [526, 1140], [1150, 519]] as const;
  function bossWorld(w: number, h: number): World {
    const world = createWorld(4, w, h);
    world.wave = WAVE.bossEvery;
    expect(isBossWave(world.wave)).toBe(true);
    step(world, idle, STEP);
    return world;
  }

  it('登場離玩家夠遠，登場中打不動也不吸人', () => {
    for (const [w, h] of arena) {
      const world = bossWorld(w, h);
      const e = world.boss!;
      expect(Math.hypot(e.x - world.player.x, e.y - world.player.y)).toBeGreaterThan(170);
      damage(world, e, 50, 0, true);
      expect(e.hp).toBe(e.boss!.maxHp);
      expect(bossPull(world)).toBe(0);
    }
  });

  it('不開槍會被吸過去', () => {
    const world = bossWorld(1280, 720);
    world.player.invuln = 99;
    const dist = () => Math.hypot(world.boss!.x - world.player.x, world.boss!.y - world.player.y);
    run(world, idle, BOSS.intro);
    const d = dist();
    run(world, idle, 1);
    expect(dist()).toBeLessThan(d - 20);
  });

  it('任何強化組合的吸力都不超過推力的一半', () => {
    const world = bossWorld(1280, 720);
    Object.assign(world.boss!.boss!, { mode: 'inhale', rage: true });
    for (const u of builds()) {
      const l = loadout(u);
      world.gun = l;
      if (bossPull(world) > thrust(l) * BOSS.pullCap + 1e-9) throw new Error(JSON.stringify(u));
    }
  });

  // 最難逃的情況：低血量深吸剛開始，船就貼在頭目旁邊
  const weak: [string, Upgrades][] = [
    ['沒有強化', noUpgrades()],
    ['推力最小', { ...noUpgrades(), tail: 1, hull: 2 }],
    ['推力小又急煞', { ...noUpgrades(), tail: 1, hull: 2, brake: 1 }],
    ['射速最慢', { ...noUpgrades(), tail: 1, hull: 2, cannon: 2, scatter: 2 }],
    ['全部疊滿', maxed()],
  ];
  it.each(weak)('貼身遇到深吸，朝頭目開槍能逃出爆炸範圍：%s', (_name, u) => {
    for (const [w, h] of arena) {
      const world = createWorld(4, w, h);
      world.t = 54; // 第一隻頭目最早登場的時刻
      equip(world, u);
      spawnBoss(world);
      world.waveNew = false;
      world.wave = WAVE.bossEvery;
      world.spawnT = Infinity;
      const e = world.boss!;
      e.x = w / 2;
      e.y = h / 2;
      e.hp = 1e9;
      Object.assign(e.boss!, { mode: 'inhale', t: BOSS.inhale, dur: BOSS.inhale, rage: true });
      const p = world.player;
      // 往場地較長的方向逃
      p.x = w > h ? e.x + e.r + SHIP.r + 4 : e.x;
      p.y = w > h ? e.y : e.y + e.r + SHIP.r + 4;
      run(world, (x) => ({ aim: Math.atan2(e.y - x.player.y, e.x - x.player.x), fire: true, heavy: false }), BOSS.inhale - 0.02);
      expect(Math.hypot(p.x - e.x, p.y - e.y)).toBeGreaterThan(BOSS.inhaleR);
      expect(p.hp).toBe(SHIP.hp);
    }
  });

  it('輕點一下重擊也能掙脫', () => {
    const world = createWorld(4, 1280, 720);
    world.t = 54;
    spawnBoss(world);
    world.waveNew = false;
    world.wave = WAVE.bossEvery;
    Object.assign(world.boss!.boss!, { mode: 'inhale', t: BOSS.inhale, dur: BOSS.inhale, rage: true });
    const e = world.boss!;
    const p = world.player;
    p.x = e.x + 80;
    p.y = e.y;
    step(world, { aim: Math.PI, fire: false, heavy: true }, STEP);
    run(world, { aim: Math.PI, fire: false, heavy: false }, 0.6);
    expect(p.x - e.x).toBeGreaterThan(BOSS.inhaleR);
  });

  it('完整流程：兩種攻擊、低血量變化、擊破、出卡、下一波', () => {
    const world = bossWorld(1280, 720);
    const seen = new Set<string>();
    const watch = (sec: number) => {
      world.player.invuln = 99;
      for (const e of run(world, idle, sec)) {
        if (e.type === 'bossTell') seen.add(e.mode);
        else seen.add(e.type);
      }
    };
    watch(14);
    expect([...seen]).toEqual(expect.arrayContaining(['ring', 'inhale', 'bossRing', 'blast']));
    expect(seen.has('barrage')).toBe(false);
    world.boss!.hp = Math.floor(world.boss!.boss!.maxHp * BOSS.rageAt) - 1;
    watch(16);
    expect([...seen]).toEqual(expect.arrayContaining(['bossRage', 'barrage', 'zone']));
    const firstHp = world.boss!.boss!.maxHp;
    damage(world, world.boss!, 1e9, 0, false);
    expect(world).toMatchObject({ boss: null, bossesDown: 1 });
    run(world, idle, WAVE.bossClear + 0.1);
    expect(world.offer).toHaveLength(3);
    expect(world.enemies).toEqual([]);
    choose(world, 0);
    expect(world.wave).toBe(WAVE.bossEvery + 1);
    // 下一隻更硬
    world.wave = WAVE.bossEvery * 2;
    step(world, idle, STEP);
    expect(world.boss!.boss!.maxHp).toBeGreaterThan(firstHp);
  });
});

describe('賴在牆邊', () => {
  it('待太久會有預告的轟炸；往牆開槍離開就躲得掉', () => {
    const camp = createWorld(2, 1280, 720);
    camp.player.x = camp.player.campX = 20;
    camp.waveNew = false;
    camp.spawnT = Infinity;
    camp.enemies = [];
    const stay = createWorld(2, 1280, 720);
    Object.assign(stay, { waveNew: false, spawnT: Infinity });
    stay.player.x = 20;
    stay.player.y = 20;
    const ev = run(stay, { aim: 0.8, fire: true, heavy: false }, CAMP.patience + CAMP.warn + 0.1);
    expect(ev.some((e) => e.type === 'zone')).toBe(true);
    expect(ev.some((e) => e.type === 'hurt')).toBe(true);

    let leave = false;
    const ev2 = run(camp, () => {
      if (camp.zones.length) leave = true;
      camp.enemies = [];
      return { aim: leave ? Math.PI : 0, fire: true, heavy: false };
    }, CAMP.patience + CAMP.warn + 0.1);
    expect(ev2.some((e) => e.type === 'zone')).toBe(true);
    expect(ev2.some((e) => e.type === 'hurt')).toBe(false);
  });
});

it('打過頭目、拿過強化的一局結束後，重新開始完全乾淨', () => {
  const fresh = JSON.stringify(createWorld(11, 1280, 720));
  const old = createWorld(11, 1280, 720);
  playGame(old, skilledBot(11), 900, randomPick(11));
  expect(old.over).toBe(true);
  expect(old.bossesDown).toBeGreaterThan(0);
  expect(old.picked.length).toBeGreaterThan(2);
  expect(JSON.stringify(createWorld(11, 1280, 720))).toBe(fresh);
});

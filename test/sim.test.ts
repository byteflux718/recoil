import { describe, expect, it } from 'vitest';
import { playGame, randomBot, randomPick, skilledBot } from '../src/sim/bots.ts';
import { COMBO, ENEMY, GUN, HEAVY, SHIP, SPAWN, STEP } from '../src/sim/config.ts';
import { applyRecoil, circlesHit, difficulty, multiplier, segmentHitsCircle } from '../src/sim/rules.ts';
import { addEnemy } from '../src/sim/combat.ts';
import type { GameEvent, Input, World } from '../src/sim/types.ts';
import { choose } from '../src/sim/waves.ts';
import { createWorld, resizeWorld, step } from '../src/sim/world.ts';

const idle: Input = { aim: 0, fire: false, heavy: false };

/** 沒有敵人干擾的場地 */
function quiet(w = 4000, h = 4000): World {
  const world = createWorld(1, w, h);
  world.spawnT = Infinity;
  world.waveNew = false;
  world.waveT = Infinity;
  return world;
}
/** 場上沒敵人時會立刻補怪，所以放一個很遠、不開火的占位敵人 */
function withDummy(world: World): World {
  addEnemy(world, 'gunner', 20, 20).timer = Infinity;
  return world;
}
function run(world: World, input: Input, seconds: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    step(world, input, STEP);
    all.push(...world.events);
  }
  return all;
}
const speed = (w: World) => Math.hypot(w.player.vx, w.player.vy);

describe('後座力', () => {
  it.each([0, 1, 2.5, -2, Math.PI])('往 %f 開槍，速度正好往反方向', (aim) => {
    const v = { vx: 0, vy: 0 };
    applyRecoil(v, aim, 66, 560);
    expect(v.vx).toBeCloseTo(-Math.cos(aim) * 66);
    expect(v.vy).toBeCloseTo(-Math.sin(aim) * 66);
  });

  it('遊戲中按住往右開槍，船往左飛；不開槍就不會動', () => {
    const a = withDummy(quiet());
    run(a, idle, 0.5);
    expect(speed(a)).toBe(0);
    run(a, { ...idle, fire: true }, 0.5);
    expect(a.player.vx).toBeLessThan(-100);
    expect(Math.abs(a.player.vy)).toBeLessThan(1);
    expect(a.player.x).toBeLessThan(2000);
  });

  it('連射間隔固定，每一發都產生一次後座力', () => {
    const w = withDummy(quiet());
    const shots = run(w, { ...idle, fire: true }, 1).filter((e) => e.type === 'shot').length;
    expect(shots).toBeGreaterThanOrEqual(Math.floor(1 / (GUN.interval + STEP)));
    expect(shots).toBeLessThanOrEqual(Math.ceil(1 / GUN.interval));
  });

  it('重擊的後座力遠大於單發，蓄滿比輕點大', () => {
    const tap = withDummy(quiet());
    step(tap, { ...idle, heavy: true }, STEP);
    step(tap, idle, STEP);
    const full = withDummy(quiet());
    run(full, { ...idle, heavy: true }, HEAVY.chargeTime + 0.1);
    step(full, idle, STEP);
    expect(-tap.player.vx).toBeGreaterThan(GUN.recoil * 5);
    expect(-full.player.vx).toBeGreaterThan(-tap.player.vx * 1.4);
  });

  it('重擊冷卻中不能再放，冷卻後可以', () => {
    const w = withDummy(quiet());
    const count = (ev: GameEvent[]) => ev.filter((e) => e.type === 'heavy').length;
    const tap = () => count([...run(w, { ...idle, heavy: true }, STEP * 2), ...run(w, idle, STEP * 2)]);
    expect(tap()).toBe(1);
    expect(tap()).toBe(0);
    run(w, idle, HEAVY.cooldown);
    expect(tap()).toBe(1);
  });
});

describe('速度上限', () => {
  it('連射再久也不超過連射上限', () => {
    const w = withDummy(quiet(40000, 4000));
    w.t = 200; // 開局手感已完全放開
    let top = 0;
    for (let i = 0; i < 1200; i++) {
      step(w, { ...idle, fire: true }, STEP);
      top = Math.max(top, speed(w));
    }
    expect(top).toBeGreaterThan(SHIP.lightCap * 0.85);
    expect(top).toBeLessThanOrEqual(SHIP.lightCap + 1e-6);
  });

  it('重擊能超過連射上限，但不超過絕對上限', () => {
    const v = { vx: -SHIP.lightCap, vy: 0 };
    applyRecoil(v, 0, HEAVY.recoil[1], SHIP.hardCap);
    expect(-v.vx).toBeCloseTo(SHIP.hardCap);
  });

  it('高速時開槍不會再加速，也不會突然煞停', () => {
    const v = { vx: -800, vy: 0 };
    applyRecoil(v, 0, GUN.recoil, SHIP.lightCap);
    expect(-v.vx).toBeCloseTo(800);
  });

  it('放開後因阻力慢下來', () => {
    const w = withDummy(quiet());
    w.t = 200;
    w.player.vx = 400;
    run(w, idle, 1);
    expect(speed(w)).toBeLessThan(200);
    expect(speed(w)).toBeGreaterThan(50);
  });
});

describe('邊界', () => {
  it('撞牆反彈、損失一些速度，而且永遠留在場內', () => {
    const w = withDummy(quiet(600, 600));
    w.t = 200;
    w.player.vx = -500;
    const ev = run(w, idle, 1.6);
    expect(ev.some((e) => e.type === 'wall')).toBe(true);
    expect(w.player.vx).toBeGreaterThan(0);
    expect(w.player.vx).toBeLessThan(500);
    expect(w.player.x).toBeGreaterThanOrEqual(SHIP.r);
  });

  it('改變場地大小後，所有東西仍在場內而且相對位置不變', () => {
    const w = createWorld(3, 1280, 720);
    run(w, idle, 5);
    w.player.x = 960;
    resizeWorld(w, 526, 1140);
    expect(w.player.x / w.w).toBeCloseTo(0.75);
    for (const e of [w.player, ...w.enemies]) {
      expect(e.x).toBeLessThanOrEqual(w.w);
      expect(e.y).toBeLessThanOrEqual(w.h);
    }
  });
});

describe('碰撞', () => {
  it('圓形相切算碰到，分開不算', () => {
    expect(circlesHit(0, 0, 5, 10, 0, 5)).toBe(true);
    expect(circlesHit(0, 0, 5, 10.1, 0, 5)).toBe(false);
  });

  it('子彈一步跨過敵人仍算命中', () => {
    expect(segmentHitsCircle(0, 0, 100, 0, 50, 3, 5)).toBe(true);
    expect(segmentHitsCircle(0, 0, 100, 0, 50, 8, 5)).toBe(false);
    expect(segmentHitsCircle(0, 0, 100, 0, 120, 0, 5)).toBe(false);
  });

  it('子彈打死敵人並得分', () => {
    const w = quiet();
    const e = addEnemy(w, 'seeker', 2300, 2000);
    e.hp = 1;
    const ev = run(w, { ...idle, fire: true }, 0.4);
    expect(ev.some((x) => x.type === 'kill')).toBe(true);
    expect(w.score).toBe(ENEMY.seeker.score);
    expect(w.enemies.some((x) => x.id === e.id)).toBe(false);
  });

  it('重擊貫穿整排敵人，每個只扣一次血', () => {
    const w = quiet();
    const near = addEnemy(w, 'splitter', 2300, 2000);
    near.hp = 100;
    addEnemy(w, 'seeker', 2500, 2000);
    run(w, { ...idle, heavy: true }, STEP);
    run(w, idle, 0.5);
    expect(100 - near.hp).toBeGreaterThanOrEqual(HEAVY.dmg[0]);
    expect(100 - near.hp).toBeLessThanOrEqual(HEAVY.dmg[1]);
    expect(w.kills).toBe(1);
  });

  it('碰到敵人扣一格並短暫無敵，不會連續扣血', () => {
    const w = quiet();
    addEnemy(w, 'splitter', 2010, 2000);
    run(w, idle, 0.5);
    expect(w.player.hp).toBe(SHIP.hp - 1);
    expect(w.player.invuln).toBeGreaterThan(0);
  });

  it('裂核死亡會裂成三個碎核', () => {
    const w = quiet();
    addEnemy(w, 'splitter', 2300, 2000).hp = 1;
    run(w, { ...idle, fire: true }, 0.35);
    expect(w.enemies.filter((e) => e.kind === 'mini').length + w.kills - 1).toBe(3);
  });
});

describe('連擊', () => {
  it('倍率每幾次擊殺升一級，有上限', () => {
    expect(multiplier(0)).toBe(1);
    expect(multiplier(COMBO.perLevel - 1)).toBe(1);
    expect(multiplier(COMBO.perLevel)).toBe(2);
    expect(multiplier(9999)).toBe(COMBO.maxMult);
  });

  it('擊殺會重設計時；停止擊殺就中斷，但最高連擊保留', () => {
    const w = withDummy(quiet());
    w.combo = 5;
    w.maxCombo = 5;
    w.comboT = COMBO.window;
    run(w, idle, COMBO.window - 0.1);
    expect(w.combo).toBe(5);
    const ev = run(w, idle, 0.2);
    expect(w.combo).toBe(0);
    expect(w.maxCombo).toBe(5);
    expect(ev).toContainEqual({ type: 'comboBreak', combo: 5 });
  });

  it('分數乘上當下倍率', () => {
    const w = quiet();
    w.combo = COMBO.perLevel - 1;
    w.comboT = COMBO.window;
    addEnemy(w, 'seeker', 2200, 2000).hp = 1;
    run(w, { ...idle, fire: true }, 0.3);
    expect(w.score).toBe(ENEMY.seeker.score * 2);
  });
});

describe('難度與出怪', () => {
  it('每一項都隨時間變難或持平，不會變簡單', () => {
    for (let t = 0; t < 400; t += 2) {
      const a = difficulty(t);
      const b = difficulty(t + 2);
      expect(b.spawnInterval).toBeLessThan(a.spawnInterval);
      for (const k of ['maxAlive', 'speed', 'fireRate', 'fanShots', 'pairChance'] as const) {
        expect(b[k]).toBeGreaterThanOrEqual(a[k]);
      }
    }
  });

  it('開局只有追獵者，之後才加入另外兩種', () => {
    expect(difficulty(0).weights).toEqual({ seeker: 1, gunner: 0, splitter: 0 });
    expect(difficulty(20).weights.gunner).toBeGreaterThan(0);
    expect(difficulty(20).weights.splitter).toBe(0);
    expect(difficulty(40).weights.splitter).toBeGreaterThan(0);
  });

  it('敵人先預告才出現，而且不會生在玩家身上', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = createWorld(seed, 526, 1140);
      const bot = randomBot(seed);
      const warned: string[] = [];
      while (!w.over && w.t < 40) {
        if (w.offer) choose(w, 0);
        step(w, bot(w), STEP);
        for (const e of w.events) {
          if (e.type === 'warn') warned.push(`${e.x},${e.y}`);
          if (e.type !== 'spawn') continue;
          expect(warned).toContain(`${e.x},${e.y}`);
          expect(Math.hypot(e.x - w.player.x, e.y - w.player.y)).toBeGreaterThan(SPAWN.holdDist * 0.9);
        }
      }
    }
  });
});

describe('整局', () => {
  const play = (seed: number) => {
    const w = createWorld(seed, 1280, 720);
    playGame(w, skilledBot(seed), 600, randomPick(seed));
    return w;
  };

  it('同一個種子加上同樣操作，結果完全相同', () => {
    const [a, b, c] = [play(5), play(5), play(6)];
    expect([b.score, b.t, b.kills]).toEqual([a.score, a.t, a.kills]);
    expect([c.score, c.t]).not.toEqual([a.score, a.t]);
  });

  it('玩過一局後重新開始，狀態和全新的一樣', () => {
    const fresh = JSON.stringify(createWorld(9, 1280, 720));
    const old = play(9);
    expect(old.over).toBe(true);
    const again = createWorld(9, 1280, 720);
    expect(JSON.stringify(again)).toBe(fresh);
    expect(again).toMatchObject({ score: 0, combo: 0, maxCombo: 0, kills: 0, t: 0, over: false, enemies: [], shots: [] });
    expect(again.player).toMatchObject({ hp: SHIP.hp, heavyCd: 0, charge: 0, vx: 0, vy: 0 });
  });

  it('死亡後不再計分、計時', () => {
    const w = play(5);
    const { t, score } = w;
    run(w, { ...idle, fire: true }, 1);
    expect([w.t, w.score]).toEqual([t, score]);
  });
});

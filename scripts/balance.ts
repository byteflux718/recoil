// 用自動玩家跑很多局，量存活時間、分數和強化強弱。
// 用法：npm run balance -- <desktop|mobile|cards|ships|daily> [局數] [a|b]
import { aimBot, idleBot, playGame, randomBot, randomPick, skilledBot, type Bot } from '../src/sim/bots.ts';
import { STEP } from '../src/sim/config.ts';
import { createDailyWorld, FIRST_DAY } from '../src/sim/daily.ts';
import { createWorld } from '../src/sim/world.ts';
import type { World } from '../src/sim/types.ts';
import { SHIP_IDS, type ShipId } from '../src/sim/ships.ts';
import { loadout, UPGRADE_IDS } from '../src/sim/upgrades.ts';

const part = process.argv[2] ?? 'desktop';
const runs = Number(process.argv[3] ?? 60);
const LIMIT = 600;
const beginner = (s: number) => skilledBot(s, 0.5, 0.35);
const normal = (s: number) => skilledBot(s, 0.3, 0.16);
const expert = (s: number) => skilledBot(s, 0.12, 0.05);

const q = (a: number[], p: number) => a.toSorted((x, y) => x - y)[Math.floor(p * (a.length - 1))]!;

function sample(w: number, h: number, make: (seed: number) => Bot, prepare?: (world: World) => void, ship: ShipId = 'comet') {
  const out = { t: [] as number[], score: [] as number[], wave: [] as number[], met: 0, beat: 0, stuck: 0, alive: 0, fight: [] as number[] };
  for (let seed = 1; seed <= runs; seed++) {
    const world = createWorld(seed, w, h, false, { ship });
    prepare?.(world);
    const bot = make(seed * 7919);
    let fight = 0;
    let done = 0;
    playGame(world, (x) => {
      if (x.boss && x.bossesDown === 0) fight += STEP;
      else if (fight > 0 && done === 0) done = fight;
      out.alive = Math.max(out.alive, x.enemies.length);
      return bot(x);
    }, LIMIT, randomPick(seed * 31));
    if (done > 0) out.fight.push(done);
    out.t.push(world.t);
    out.score.push(world.score);
    out.wave.push(world.wave);
    if (world.wave >= 4) out.met++;
    if (world.bossesDown > 0) out.beat++;
    if (!world.over) out.stuck++;
  }
  return out;
}
const pct = (n: number) => `${Math.round((n / runs) * 100)}%`;

if (part === 'daily') {
  // 從第一期開始連續很多天，看固定場地會不會有特別難或特別簡單的日子
  for (const [name, make] of Object.entries({ 生手: beginner, 普通: normal, 熟練: expert })) {
    const by = new Map<string, { t: number[]; score: number[]; beat: number }>();
    for (let i = 0; i < runs; i++) {
      const w = createDailyWorld(FIRST_DAY + i);
      playGame(w, make(i * 7919), LIMIT, randomPick(i * 31));
      const r = by.get(w.ship) ?? { t: [], score: [], beat: 0 };
      by.set(w.ship, r);
      r.t.push(w.t);
      r.score.push(w.score);
      if (w.bossesDown) r.beat++;
    }
    console.log(name, SHIP_IDS.map((id) => { const r = by.get(id)!; return `${id} ${q(r.t, 0.5).toFixed(0)} 秒（最短 ${q(r.t, 0).toFixed(0)}）${q(r.score, 0.5)} 分 頭目 ${r.beat}/${r.t.length}`; }).join('｜'));
  }
} else if (part === 'ships') {
  // 每艘船在兩種場地各用三種自動玩家；第三個參數可以只跑某一艘
  for (const ship of SHIP_IDS.filter((id) => !process.argv[4] || process.argv[4].includes(id))) {
    for (const [arena, w, h] of [['桌面', 1280, 720], ['手機', 526, 1140]] as const) {
      const cells = Object.entries({ 生手: beginner, 普通: normal, 熟練: expert }).map(([name, make]) => {
        const r = sample(w, h, make, undefined, ship);
        const mean = r.t.reduce((a, b) => a + b, 0) / runs;
        const se = Math.sqrt(r.t.reduce((a, b) => a + (b - mean) ** 2, 0) / runs / runs);
        return `${name} ${mean.toFixed(0)}±${se.toFixed(0)} 秒 ${q(r.score, 0.5)} 分 頭目 ${pct(r.beat)}`;
      });
      console.log(`${ship.padEnd(7)} ${arena}  ${cells.join('｜')}`);
    }
  }
} else if (part === 'cards') {
  // 開局就多送一級指定的強化，其餘照樣亂選，看它單獨帶來多少差別
  const [w, h] = [1280, 720];
  // 第三個參數 a 或 b：拆成兩半同時跑
  const all = [null, ...UPGRADE_IDS];
  const half = process.argv[4];
  for (const id of half ? all.filter((_, i) => (i % 2 === 0) === (half === 'a')) : all) {
    const r = sample(w, h, normal, (world) => {
      if (!id) return;
      world.upgrades[id]++;
      world.gun = loadout(world.upgrades);
      world.player.hp = world.player.maxHp = world.gun.maxHp;
    });
    const mean = r.t.reduce((a, b) => a + b, 0) / runs;
    console.log(
      `${(id ?? '（無）').padEnd(9)} 存活平均 ${mean.toFixed(0).padStart(3)} 中位 ${q(r.t, 0.5).toFixed(0).padStart(3)}  分數中位 ${String(q(r.score, 0.5)).padStart(6)}  打倒頭目 ${pct(r.beat)}`,
    );
  }
} else {
  const [w, h] = part === 'mobile' ? [526, 1140] : [1280, 720];
  console.log(`${part} ${w}x${h}，每種 ${runs} 局`);
  const bots: Record<string, (seed: number) => Bot> = { 不動: idleBot, 亂打: randomBot, 只瞄準: aimBot, 生手: beginner, 普通: normal, 熟練: expert };
  for (const [name, make] of Object.entries(bots)) {
    const r = sample(w, h, make);
    const line = [0, 0.1, 0.5, 0.9, 1].map((p) => q(r.t, p).toFixed(0).padStart(4)).join('');
    console.log(
      `${name.padEnd(4, '　')} 秒數 最短/10%/中位/90%/最長 ${line}  分數 ${q(r.score, 0.5)}  波 ${q(r.wave, 0.5)}  遇到頭目 ${pct(r.met)} 打倒 ${pct(r.beat)}（${r.fight.length ? q(r.fight, 0.5).toFixed(0) : '-'} 秒）  同時敵人 ${r.alive}  沒死 ${r.stuck}`,
    );
  }
}

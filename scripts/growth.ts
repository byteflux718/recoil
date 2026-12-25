// 量無盡模式的升級：一局升幾次、什麼時候升、撿到多少比例的碎片。
// 用法：node scripts/growth.ts [局數] [船，預設 comet] [桌面 d 或手機 m]
import { playGame, randomPick, skilledBot } from '../src/sim/bots.ts';
import { isShip } from '../src/sim/ships.ts';
import { createWorld } from '../src/sim/world.ts';

const runs = Number(process.argv[2] ?? 40);
const ship = isShip(process.argv[3]) ? process.argv[3] : 'comet';
const [w, h] = process.argv[4] === 'm' ? [526, 1140] : [1280, 720];
const q = (a: number[], p: number) => a.toSorted((x, y) => x - y)[Math.floor(p * (a.length - 1))]!;
for (const [name, react, wobble] of [['生手', 0.5, 0.35], ['普通', 0.3, 0.16], ['熟練', 0.12, 0.05]] as const) {
  const ups: number[] = [];
  const rate: number[] = [];
  const t: number[] = [];
  const at: number[][] = [];
  let beat = 0;
  let inBoss = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const world = createWorld(seed, w, h, false, { ship });
    const bot = skilledBot(seed * 7919, react, wobble);
    let got = 0;
    const seen = new Set<object>();
    const when: number[] = [];
    playGame(world, (x) => {
      for (const s of x.shards) seen.add(s);
      for (const e of x.events) {
        if (e.type === 'shard') got++;
        if (e.type === 'levelUp') {
          when.push(x.t);
          if (x.boss) inBoss++;
        }
      }
      return bot(x);
    }, 600, randomPick(seed * 31));
    ups.push(world.growth!.level - 1);
    when.forEach((s, i) => (at[i] ??= []).push(s));
    rate.push(got / Math.max(1, seen.size));
    t.push(world.t);
    if (world.bossesDown) beat++;
  }
  console.log(`${ship} ${name}  升級 10%/中位/90% ${q(ups, 0.1)}/${q(ups, 0.5)}/${q(ups, 0.9)}（頭目戰中 ${(inBoss / runs).toFixed(1)} 次）  撿到碎片 ${Math.round(q(rate, 0.5) * 100)}%  秒數 10%/中位/90% ${q(t, 0.1).toFixed(0)}/${q(t, 0.5).toFixed(0)}/${q(t, 0.9).toFixed(0)}  頭目 ${Math.round((beat / runs) * 100)}%  第 n 次升級的中位秒數 ${at.slice(0, 8).map((a) => q(a, 0.5).toFixed(0)).join(' ')}`);
}

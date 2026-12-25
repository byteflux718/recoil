// 用自動玩家跑很多局，量存活時間和分數分布。用法：npm run balance -- [局數]
import { aimBot, idleBot, randomBot, skilledBot, type Bot } from '../src/sim/bots.ts';
import { STEP } from '../src/sim/config.ts';
import { createWorld, step } from '../src/sim/world.ts';

const runs = Number(process.argv[2] ?? 60);
const LIMIT = 600;
const bots: Record<string, (seed: number) => Bot> = {
  '不動': idleBot,
  '亂打': randomBot,
  '只瞄準': aimBot,
  '普通': (s) => skilledBot(s, 0.3, 0.16),
  '熟練': (s) => skilledBot(s, 0.12, 0.05),
};
const arenas = { '桌面 1280x720': [1280, 720], '手機直向 526x1140': [526, 1140] } as const;

for (const [arena, [w, h]] of Object.entries(arenas)) {
  console.log(`\n${arena}（每種 ${runs} 局）`);
  for (const [name, make] of Object.entries(bots)) {
    const times: number[] = [];
    const scores: number[] = [];
    const combos: number[] = [];
    let maxAlive = 0;
    for (let seed = 1; seed <= runs; seed++) {
      const world = createWorld(seed, w, h);
      const bot = make(seed * 7919);
      while (!world.over && world.t < LIMIT) {
        step(world, bot(world), STEP);
        maxAlive = Math.max(maxAlive, world.enemies.length);
      }
      times.push(world.t);
      scores.push(world.score);
      combos.push(world.maxCombo);
    }
    const q = (a: number[], p: number) => a.toSorted((x, y) => x - y)[Math.floor(p * (a.length - 1))]!;
    const line = [0, 0.1, 0.5, 0.9, 1].map((p) => q(times, p).toFixed(0).padStart(4)).join('');
    const stuck = times.filter((t) => t >= LIMIT).length;
    console.log(
      `  ${name.padEnd(4, '　')} 存活秒數 最短/10%/中位/90%/最長 ${line}  分數中位 ${q(scores, 0.5)}  連擊中位 ${q(combos, 0.5)}  同時敵人最多 ${maxAlive}  沒死 ${stuck}`,
    );
  }
}

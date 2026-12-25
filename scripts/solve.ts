// 幫每一關、每艘船找一份「過關而且三顆星」的實際操作紀錄，寫到 test/replays/<關卡>.json。
// 關卡的資料或規則改了，舊紀錄就可能對不上，要重跑：node scripts/solve.ts [關卡編號，可用逗號] [船，可用逗號] [最多試幾次]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomPick } from '../src/sim/bots.ts';
import { LEVELS } from '../src/sim/campaign.ts';
import { pilotBot, playLevel, type Log } from '../src/sim/pilot.ts';
import { SHIP_IDS, type ShipId } from '../src/sim/ships.ts';
import { createLevelWorld } from '../src/sim/world.ts';

const [which = 'all', ships = SHIP_IDS.join(), most = '60'] = process.argv.slice(2);
const dir = new URL('../test/replays/', import.meta.url);
mkdirSync(dir, { recursive: true });
/** 反應時間和手抖的組合輪流試：越靠前越像真人 */
const HANDS = [[0.12, 0.05], [0.12, 0.02], [0.2, 0.05], [0.08, 0]] as const;
for (const level of LEVELS) {
  if (which !== 'all' && !which.split(',').includes(String(level.no))) continue;
  const file = new URL(`${level.id}.json`, dir);
  let saved: Partial<Record<ShipId, Log>> = {};
  try {
    saved = JSON.parse(readFileSync(file, 'utf8')) as typeof saved;
  } catch {
    // 還沒有紀錄
  }
  for (const ship of SHIP_IDS) {
    if (!ships.split(',').includes(ship)) continue;
    let best = Infinity;
    let least = Infinity;
    let found = false;
    delete saved[ship];
    for (let i = 0; i < Number(most) && !found; i++) {
      const [react, wobble] = HANDS[i % HANDS.length]!;
      const { world, log } = playLevel(createLevelWorld(level, ship), pilotBot(i * 104729 + level.no, react, wobble), randomPick(i * 17 + 3));
      const r = world.course!.result;
      if (!r?.win) continue;
      best = Math.min(best, r.time);
      least = Math.min(least, r.shots);
      found = r.stars.every(Boolean);
      if (!found) continue;
      saved[ship] = log;
      console.log(`${level.no} ${level.name} ${ship}：第 ${i + 1} 次三星，${r.time.toFixed(1)} 秒，${r.shots} 發，受傷 ${r.hurts}，碎片 ${r.shards}`);
    }
    if (!found) console.log(`${level.no} ${level.name} ${ship}：${most} 次都沒有三星（最快 ${best.toFixed(1)} 秒，最省 ${least} 發）`);
  }
  writeFileSync(file, `${JSON.stringify(saved)}\n`);
}

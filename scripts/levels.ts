// 量關卡難度：三種程度的自動玩家、四艘船，各跑很多次。
// 用法：node scripts/levels.ts [關卡編號，可用逗號；預設全部] [每種幾次，預設 10] [船，可用逗號] [程度，可用逗號]
// 環境變數 AMMO=0.8 把子彈上限打八折，看有多少容錯。超過 300 秒還沒結果才算卡住。
import { randomPick } from '../src/sim/bots.ts';
import { LEVELS } from '../src/sim/campaign.ts';
import { pilotBot, playLevel, SKILL, type Skill } from '../src/sim/pilot.ts';
import { SHIP_IDS } from '../src/sim/ships.ts';
import { createLevelWorld } from '../src/sim/world.ts';

const [which = 'all', count = '10', ships = SHIP_IDS.join(), skills = Object.keys(SKILL).join()] = process.argv.slice(2);
const runs = Number(count);
const levels = LEVELS.filter((l) => which === 'all' || which.split(',').includes(String(l.no)));
const cut = Number(process.env.AMMO ?? 1);
const mid = (a: number[]) => (a.length ? a.toSorted((x, y) => x - y)[Math.floor((a.length - 1) / 2)]! : NaN);
for (const base of levels) {
  const { ammo } = base;
  const level = ammo && cut !== 1 ? { ...base, ammo: Object.fromEntries(SHIP_IDS.map((s) => [s, Math.round(ammo[s] * cut)])) as typeof ammo } : base;
  for (const skill of skills.split(',') as Skill[]) {
    const [react, wobble] = SKILL[skill];
    const cells: string[] = [];
    let wins = 0;
    let three = 0;
    let n = 0;
    for (const ship of SHIP_IDS.filter((s) => ships.split(',').includes(s))) {
      const won: { t: number; shots: number; hurts: number; shards: number }[] = [];
      const lost: Record<string, number> = {};
      const stars = [0, 0, 0];
      let ups = 0;
      for (let i = 0; i < runs; i++) {
        const { world, stuck } = playLevel(createLevelWorld(level, ship), pilotBot(i * 7919 + level.no, react, wobble), randomPick(i * 31 + 5), 300);
        const r = world.course!.result;
        n++;
        ups += (world.growth?.level ?? 1) - 1;
        if (stuck || !r) {
          lost['卡住'] = (lost['卡住'] ?? 0) + 1;
          const p = world.player;
          console.log(`  卡住：第 ${level.no} 關 ${ship} ${skill} 第 ${i} 次，船 ${p.x.toFixed(0)},${p.y.toFixed(0)} 速度 ${Math.hypot(p.vx, p.vy).toFixed(0)}，子彈 ${world.course!.ammo}，敵人 ${world.enemies.map((e) => `${e.kind} ${e.x.toFixed(0)},${e.y.toFixed(0)}`).join('；')}`);
        }
        else if (!r.win) lost[r.reason] = (lost[r.reason] ?? 0) + 1;
        else {
          wins++;
          won.push({ t: r.time, shots: r.shots, hurts: r.hurts, shards: r.shards });
          r.stars.forEach((s, k) => s && stars[k]!++);
          if (r.stars.every(Boolean)) three++;
        }
      }
      const f = (k: 't' | 'shots' | 'hurts' | 'shards') => mid(won.map((x) => x[k]));
      cells.push(`${ship} ${String(Math.round((won.length / runs) * 100)).padStart(3)}% ${f('t').toFixed(0)}秒(最快${Math.min(...won.map((x) => x.t)).toFixed(0)}) ${f('shots')}發(最少${Math.min(...won.map((x) => x.shots))}) 傷${f('hurts')} 碎${f('shards')} 星${stars.map((s) => Math.round((s / runs) * 100)).join('/')}${ups ? ` 升${(ups / runs).toFixed(1)}` : ''}${Object.keys(lost).length ? ` ${JSON.stringify(lost)}` : ''}`);
    }
    console.log(`第 ${level.no} 關 ${skill}  過關 ${Math.round((wins / n) * 100)}%  三星 ${Math.round((three / n) * 100)}%\n    ${cells.join('\n    ')}`);
  }
}

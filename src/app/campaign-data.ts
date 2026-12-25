import type { Growth } from '../sim/campaign.ts';
import { gainXp, xpNeed } from '../sim/growth.ts';
import type { World } from '../sim/types.ts';

/** 介面取用關卡規則的唯一入口：規則都在 src/sim，介面的其他檔案只從這裡拿。 */
export * from '../sim/campaign.ts';
export type { Block, Level, Shape, Star } from '../sim/levels.ts';
export { choose } from '../sim/waves.ts';
export { createLevelWorld, step } from '../sim/world.ts';
export const growthOf = (w: World): Growth | null => w.growth;

/** 瀏覽器檢查和截圖用：直接跳到某個結果。只有網址加 #debug 才碰得到 */
export function cheat(world: World, what: 'win' | 'fail' | 'levelUp'): void {
  const p = world.player;
  if (what === 'levelUp') gainXp(world, world.growth!.need + xpNeed(world.growth!.level + 1));
  else if (what === 'win') Object.assign(world.course!, { t: 18.4, hurts: 1, outro: 0.01 });
  else {
    Object.assign(p, { hp: 1, invuln: 0 });
    world.enemyShots.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, r: 40, dead: false, age: 1 });
  }
}

import type { Growth } from './campaign.ts';
import { XP } from './config.ts';
import type { World } from './types.ts';
import { drawOffer, isUpgrade, loadout } from './upgrades.ts';
import { isBossWave } from './waves.ts';

/** 經驗值與升級。一個碎片一點經驗；分數另外算，互不影響。 */
export function xpNeed(level: number): number {
  const n = level - 1;
  return XP.first + XP.step * n + (n * (n - 1)) / 2;
}
export const newGrowth = (): Growth => ({ level: 1, xp: 0, need: xpNeed(1), pending: 0 });

export function gainXp(world: World, n: number): void {
  const g = world.growth;
  if (!g) return;
  g.xp += n;
  // 一次撿很多碎片可能連升好幾級，每一級都選得到一張
  while (g.xp >= g.need) {
    g.xp -= g.need;
    g.level++;
    g.need = xpNeed(g.level);
    g.pending++;
    const p = world.player;
    // 升級的那一步不會同時被打死
    p.invuln = Math.max(p.invuln, XP.guard);
    world.events.push({ type: 'levelUp', x: p.x, y: p.y, level: g.level });
  }
}

/**
 * 有欠的升級就出卡，整個世界凍結到選完。
 * 清場和過關的收尾不打斷：清場的等下一波開始前一起選，過關後就不用選了。
 */
export function offerIfDue(world: World): void {
  const g = world.growth;
  if (!g || g.pending === 0 || world.offer || world.over || world.phase !== 'fight') return;
  const c = world.course;
  if (c && (c.outro > 0 || c.result)) return;
  // 頭目剛被打倒的那一步還沒進入清場
  if (!c && !world.boss && !world.waveNew && isBossWave(world.wave)) return;
  world.offer = drawOffer(world.upgrades, world.cardRng);
  world.events.push({ type: 'offer' });
}

/** 選第 i 張卡。還有欠的升級就馬上出下一組。沒有卡可選或編號不對時回傳 false。 */
export function choose(world: World, i: number): boolean {
  const id = world.offer?.[i];
  if (!id) return false;
  const p = world.player;
  const g = world.growth!;
  world.offer = null;
  world.picked.push(id);
  if (isUpgrade(id)) {
    world.upgrades[id]++;
    world.gun = loadout(world.upgrades, world.ship);
    if (id === 'hull') p.hp++;
    p.maxHp = world.gun.maxHp;
  } else if (id === 'repair') p.hp = Math.min(p.maxHp, p.hp + 2);
  else if (id === 'bonus') world.score += 500 * g.level;
  // 選卡時放開的重擊不該在回到遊戲時突然射出去
  p.charging = false;
  p.charge = 0;
  p.wind = 0;
  p.campT = 0;
  p.invuln = Math.max(p.invuln, id === 'shield' ? 6 : XP.guard);
  g.pending--;
  offerIfDue(world);
  return true;
}

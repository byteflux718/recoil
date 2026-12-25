import { clamp } from '../../sim/rules.ts';
import type { World } from '../../sim/types.ts';

/** 戰況有多緊張，0 到 1；背景音樂依它加減樂器。只讀狀態。 */
export function tensionOf(w: World): number {
  const { hp } = w.player;
  const crowd = w.enemies.length + w.warnings.length * 0.5;
  const danger = hp === 1 ? 0.25 : hp === 2 ? 0.08 : 0;
  const boss = w.boss?.boss;
  if (boss) return clamp((boss.rage ? 0.62 : 0.3) + danger + crowd * 0.02, 0, 1);
  return clamp(0.1 + crowd * 0.07 + w.enemyShots.length * 0.02 + Math.min(0.2, w.combo * 0.012) + Math.min(0.2, w.t / 400) + danger, 0, 1);
}

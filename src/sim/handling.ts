import { EASE, SHIP } from './config.ts';
import { applyRecoil, clamp, lerp } from './rules.ts';
import type { World } from './types.ts';
import { thrust } from './upgrades.ts';

/** 重錘輕點一下：傷害很低，但推力夠閃開；兩次開砲至少隔 cd 秒 */
export const TAP = { dmg: 0.2, push: 0.35, cd: 0.2 };

/** 這一刻的操控手感：隨這局的時間從 start 平滑放開到完整數值，所以不會突然變快。示範永遠用開局手感。 */
export function handling(world: World): { push: number; cap: number; drag: number; coast: number } {
  const { gun } = world;
  const t = world.demo ? 0 : clamp((world.t - EASE.hold) / EASE.span, 0, 1);
  const k = t * t * (3 - 2 * t);
  const { start } = gun;
  return {
    push: lerp(start.push, 1, k), cap: gun.speedCap * lerp(start.cap, 1, k),
    // 急煞強化的阻力更大時以它為準
    drag: lerp(start.drag, gun.drag, k), coast: Math.max(lerp(start.coast, 0, k), gun.coastDrag),
  };
}

/** 這一刻連射的平均推力 */
export const thrustNow = (world: World): number => thrust(world.gun) * handling(world).push;

/** 衝撞裝甲要多快才有效。開局最高速較低，門檻也等比例降低，強化才不會早拿到卻沒用 */
export const ramSpeedNow = (world: World): number => world.gun.ramSpeed * (handling(world).cap / world.gun.speedCap);

/**
 * 預計會走到哪，每 0.08 秒一個點，會算進彈牆。
 * 冰壺是「什麼都不做會滑去哪」；重錘是「現在放開會跳到哪」。其他船放手就停，不需要。
 */
export function forecast(world: World): { x: number; y: number }[] {
  const { player: p, gun } = world;
  const out: { x: number; y: number }[] = [];
  const hand = handling(world);
  const v = { vx: p.vx, vy: p.vy };
  if (gun.windup) {
    if (p.wind === 0) return out;
    applyRecoil(v, p.aim, gun.recoil * lerp(TAP.push, 1, p.wind) * hand.push, hand.cap);
  } else if (world.ship !== 'puck' || Math.hypot(v.vx, v.vy) < 70) return out;
  const dt = 0.08;
  const keep = Math.exp(-(gun.windup ? hand.drag : hand.coast) * dt);
  let { x, y } = p;
  for (let i = 0; i < 13; i++) {
    x += v.vx * dt;
    y += v.vy * dt;
    v.vx *= keep;
    v.vy *= keep;
    for (const [axis, size] of [['x', world.w], ['y', world.h]] as const) {
      const at = axis === 'x' ? x : y;
      const fix = at < SHIP.r ? 2 * SHIP.r - at : at > size - SHIP.r ? 2 * (size - SHIP.r) - at : at;
      if (fix === at) continue;
      if (axis === 'x') { x = fix; v.vx *= -gun.bounce; } else { y = fix; v.vy *= -gun.bounce; }
    }
    out.push({ x, y });
  }
  return out;
}

import { COMBO, SHIP, type SpawnKind } from './config.ts';

/** 只收速度欄位，避免把位置誤當速度傳進來 */
export interface Velocity {
  vx: number;
  vy: number;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * 後座力：速度往瞄準方向的反方向增加。
 * 不會讓速度超過 cap；但如果原本就更快（例如剛放完重擊），只能轉向、不能再加速，也不會突然煞停。
 */
export function applyRecoil(v: Velocity, aim: number, impulse: number, cap: number): void {
  const before = Math.hypot(v.vx, v.vy);
  v.vx -= Math.cos(aim) * impulse;
  v.vy -= Math.sin(aim) * impulse;
  limitSpeed(v, Math.min(SHIP.hardCap, Math.max(cap, before)));
}

export function limitSpeed(v: Velocity, cap: number): void {
  const s = Math.hypot(v.vx, v.vy);
  if (s > cap) {
    v.vx *= cap / s;
    v.vy *= cap / s;
  }
}

export function circlesHit(ax: number, ay: number, ar: number, bx: number, by: number, br: number): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
}

/** 線段（子彈這一步走過的路）對圓，避免高速子彈穿過敵人。 */
export function segmentHitsCircle(
  x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((cx - x0) * dx + (cy - y0) * dy) / len2, 0, 1);
  return circlesHit(x0 + dx * t, y0 + dy * t, 0, cx, cy, r);
}

export const multiplier = (combo: number) => Math.min(COMBO.maxMult, 1 + Math.floor(combo / COMBO.perLevel));

export interface Difficulty {
  spawnInterval: number;
  maxAlive: number;
  speed: number;
  fireRate: number;
  fanShots: number;
  pairChance: number;
  /** 敵人血量倍率，後期用來追上強化 */
  tough: number;
  weights: Record<SpawnKind, number>;
}

/** 難度只由存活秒數決定，而且每一項都單調變難。 */
export function difficulty(t: number): Difficulty {
  return {
    spawnInterval: 0.42 + 1.2 * Math.exp(-t / 100),
    maxAlive: Math.min(36, Math.floor(8 + t / 8)),
    speed: Math.min(2.6, 0.82 + t / 270),
    fireRate: Math.min(2, 1 + t / 200),
    fanShots: t < 100 ? 1 : t < 180 ? 3 : 5,
    pairChance: clamp((t - 30) / 170, 0, 0.65),
    tough: 1 + Math.max(0, t - 120) / 80,
    weights: {
      seeker: 1,
      gunner: t < 12 ? 0 : clamp(0.35 + (t - 12) / 90, 0, 0.75),
      splitter: t < 28 ? 0 : clamp(0.3 + (t - 28) / 110, 0, 0.7),
    },
  };
}

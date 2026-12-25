import { CAP, GUN, SHIP } from './config.ts';

export const SHIP_IDS = ['comet', 'puck', 'flare', 'hammer'] as const;
export type ShipId = (typeof SHIP_IDS)[number];
export const isShip = (v: unknown): v is ShipId => SHIP_IDS.includes(v as ShipId);

/** 一艘船的基本武器與飛行特性；強化再乘上去。四艘的平均推力差不多，差在推力怎麼來。 */
export interface ShipSpec {
  recoil: number;
  /** 射擊間隔；重錘是蓄滿所需的時間 */
  interval: number;
  dmg: number;
  r: number;
  speed: number;
  spray: number;
  pierce: number;
  life: number;
  /** 射程本來就短，散彈強化不再另外縮短 */
  short: boolean;
  /** 開火時和停火時的阻力 */
  drag: number;
  coast: number;
  /** 剛開局的手感：推力和最高速是完全放開後的幾倍，阻力另外給 */
  start: { push: number; cap: number; drag: number; coast: number };
  bounce: number;
  speedCap: number;
  /** 強化疊加後單發推力的上限 */
  maxRecoil: number;
  /** 散彈讓射擊間隔變長的倍率 */
  scatterSlow: readonly [number, number, number];
  /** 重砲強化的射速與傷害倍率 */
  cannonSlow: readonly [number, number, number];
  cannonDmg: readonly [number, number, number];
  /** 朝滑行方向開槍時，煞車力道是推力的幾倍；1 = 沒有加強 */
  brakeGain: number;
  /** 開砲時震開身邊的敵人、清掉敵彈的半徑（依蓄力縮小） */
  shock: number;
  /** 受傷後的無敵秒數 */
  grace: number;
  /** 按住蓄力、放開才射擊 */
  windup: boolean;
  /** 連續開火幾秒過熱、完全冷卻要幾秒、過熱後降到多少才能再開火 */
  heat: { time: number; cool: number; resume: number } | null;
}

/** 彗星：平穩加速，放手就慢慢停 */
const comet: ShipSpec = {
  recoil: GUN.recoil, interval: GUN.interval, dmg: GUN.dmg, r: GUN.r, speed: GUN.speed, spray: GUN.spread, pierce: 0,
  life: 2.6, short: false, drag: SHIP.drag, coast: 1.5, start: { push: 0.6, cap: 0.54, drag: 1, coast: 3 },
  bounce: SHIP.bounce, speedCap: SHIP.lightCap, maxRecoil: CAP.recoil,
  scatterSlow: [1, 1.4, 1.6], cannonSlow: [1, 2.35, 2.8], cannonDmg: [1, 3, 5], brakeGain: 1, shock: 0, grace: SHIP.invuln, windup: false, heat: null,
};

export const SHIPS: Record<ShipId, ShipSpec> = {
  comet,
  // 幾乎不減速，靠反向一槍煞停
  puck: {
    ...comet, recoil: 175, interval: 0.31, dmg: 2.5, r: 8, speed: 980, spray: 0.01, drag: 0.12, coast: 0.12,
    start: { push: 0.5, cap: 0.48, drag: 0.25, coast: 0.25 }, bounce: 1,
    speedCap: 580, maxRecoil: 420, cannonSlow: [1, 1.8, 2.1], cannonDmg: [1, 2.2, 3.4],
    brakeGain: 2,
  },
  // 噴就走、放就停，像懸停的噴射器
  flare: {
    ...comet, recoil: 37, interval: 0.05, dmg: 1.2, r: 9, speed: 860, spray: 0.16, pierce: 1, life: 0.5, short: true,
    drag: 1.4, coast: 4, start: { push: 0.72, cap: 0.6, drag: 2, coast: 6 },
    maxRecoil: 130, heat: { time: 2.4, cool: 1.3, resume: 0.35 },
  },
  // 一跳一停：每一砲跳一段固定的距離，開砲會震開貼身的敵人
  hammer: {
    ...comet, recoil: 320, interval: 0.42, dmg: 2.1, r: 18, speed: 1200, spray: 0, shock: 150, grace: 2.5, drag: 1.9, coast: 1.9,
    start: { push: 0.8, cap: 0.7, drag: 2.6, coast: 2.6 },
    speedCap: 640, maxRecoil: 760, scatterSlow: [1, 1.12, 1.2], cannonSlow: [1, 1.35, 1.5], cannonDmg: [1, 1.8, 2.6], windup: true,
  },
};

/** 真正有推力的時間比例：火舌要扣掉冷卻，重錘第一發要等蓄力。頭目的吸力上限依它打折。 */
export function dutyOf(s: ShipSpec): number {
  if (s.windup) return 0.5;
  if (!s.heat) return 1;
  const span = 1 - s.heat.resume;
  return (span * s.heat.time) / (span * s.heat.time + span * s.heat.cool);
}

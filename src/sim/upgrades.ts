import { CAP, HEAVY, SHARD, SHIP } from './config.ts';
import type { Rng } from './rng.ts';
import { dutyOf, SHIPS, type ShipId } from './ships.ts';

/** 每種強化最多能疊幾級 */
export const MAX_LEVEL = {
  scatter: 2, ricochet: 2, tail: 1, ram: 2, trail: 2, mine: 2, brake: 1, cannon: 2, seek: 2, hull: 2,
} as const;
export type UpgradeId = keyof typeof MAX_LEVEL;
/** 全部疊滿之後才會出現的補給 */
export const SUPPLIES = ['repair', 'shield', 'bonus'] as const;
export type CardId = UpgradeId | (typeof SUPPLIES)[number];
export type Upgrades = Record<UpgradeId, number>;
export const UPGRADE_IDS = Object.keys(MAX_LEVEL) as UpgradeId[];

export const isUpgrade = (id: CardId): id is UpgradeId => id in MAX_LEVEL;
export const noUpgrades = (): Upgrades =>
  ({ scatter: 0, ricochet: 0, tail: 0, ram: 0, trail: 0, mine: 0, brake: 0, cannon: 0, seek: 0, hull: 0 });

/** 套用所有強化後的實際數值。模擬只讀這裡，不直接看強化等級。 */
export interface Loadout {
  pellets: number;
  spread: number;
  interval: number;
  /** 扳一次扳機的推力（已算進往後那一槍的抵消） */
  recoil: number;
  dmg: number;
  r: number;
  pierce: number;
  bounces: number;
  shotLife: number;
  tail: boolean;
  speedCap: number;
  heavyCd: number;
  /** 撞擊傷害；0 = 沒有 */
  ramDmg: number;
  ramSpeed: number;
  flameLife: number;
  flameDmg: number;
  mineDmg: number;
  mineR: number;
  /** 沒開火時的阻力；重錘是蓄滿後繼續按住時 */
  coastDrag: number;
  start: { push: number; cap: number; drag: number; coast: number };
  drag: number;
  bounce: number;
  speed: number;
  spray: number;
  /** 自己的反彈彈打到自己時的總推力 */
  selfPush: number;
  brakeGain: number;
  windup: boolean;
  heat: { time: number; cool: number; resume: number } | null;
  duty: number;
  seekers: number;
  magnet: number;
  maxHp: number;
}

export function loadout(u: Upgrades, ship: ShipId = 'comet'): Loadout {
  const s = SHIPS[ship];
  const at = <T>(level: number, values: readonly T[]): T => values[Math.min(level, values.length - 1)]!;
  const recoil =
    s.recoil * at(u.scatter, [1, 1.7, 2.2]) * at(u.cannon, [1, 2.1, 2.7]) * at(u.hull, [1, 0.88, 0.78]);
  return {
    pellets: Math.min(CAP.pellets, 1 + 2 * u.scatter),
    spread: at(u.scatter, [0, 0.17, 0.15]),
    interval: s.interval * at(u.scatter, s.scatterSlow) * at(u.cannon, s.cannonSlow),
    recoil: Math.min(s.maxRecoil, recoil) * (u.tail ? 0.5 : 1),
    dmg: s.dmg * at(u.cannon, s.cannonDmg),
    r: s.r + at(u.cannon, [0, 3, 5]),
    pierce: s.pierce + at(u.cannon, [0, 1, 3]),
    bounces: at(u.ricochet, [0, 1, 2]),
    // 散彈射程短，要貼近才打得滿
    shotLife: s.short
      ? s.life * (u.scatter ? 0.85 : 1) * (u.ricochet ? 1.35 : 1)
      : u.scatter ? 0.5 + 0.3 * Math.min(1, u.ricochet) : s.life,
    tail: u.tail > 0,
    speedCap: s.speedCap + 40 * Math.min(1, u.scatter),
    heavyCd: HEAVY.cooldown * at(u.mine, [1, 1.12, 1.12]),
    ramDmg: at(u.ram, [0, 4, 8]),
    ramSpeed: at(u.ram, [Infinity, 380, 310]),
    flameLife: at(u.trail, [0, 0.9, 1.4]),
    flameDmg: at(u.trail, [0, 1, 2]),
    mineDmg: at(u.mine, [0, 6, 11]),
    mineR: at(u.mine, [0, 135, 165]),
    drag: s.drag,
    coastDrag: u.brake ? Math.max(5.5, s.coast) : s.coast,
    start: s.start,
    bounce: s.bounce,
    speed: s.speed,
    spray: s.spray,
    selfPush: Math.min(260, s.recoil * 1.6),
    brakeGain: s.brakeGain,
    windup: s.windup,
    heat: s.heat,
    duty: dutyOf(s),
    seekers: u.seek,
    magnet: SHARD.magnet * (u.seek ? 0.7 : 1),
    maxHp: SHIP.hp + u.hull,
  };
}

/** 連射的平均推力（加速度）。頭目的吸力以它為上限。 */
export const thrust = (l: Loadout) => (l.recoil / l.interval) * l.duty;

/** 抽三張不重複、而且還沒疊滿的卡；不夠時用補給補滿。 */
export function drawOffer(u: Upgrades, rng: Rng): CardId[] {
  const pool = UPGRADE_IDS.filter((id) => u[id] < MAX_LEVEL[id]);
  const offer: CardId[] = [];
  while (offer.length < 3 && pool.length > 0) {
    offer.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]!);
  }
  for (const s of SUPPLIES) if (offer.length < 3) offer.push(s);
  return offer;
}

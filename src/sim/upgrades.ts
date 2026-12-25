import { CAP, GUN, HEAVY, SHARD, SHIP } from './config.ts';
import type { Rng } from './rng.ts';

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
  /** 沒開火時的阻力 */
  coastDrag: number;
  seekers: number;
  magnet: number;
  maxHp: number;
}

export function loadout(u: Upgrades): Loadout {
  const at = <T>(level: number, values: readonly T[]): T => values[Math.min(level, values.length - 1)]!;
  const recoil =
    GUN.recoil * at(u.scatter, [1, 1.7, 2.2]) * at(u.cannon, [1, 2.1, 2.7]) * at(u.hull, [1, 0.88, 0.78]);
  return {
    pellets: Math.min(CAP.pellets, 1 + 2 * u.scatter),
    spread: at(u.scatter, [0, 0.17, 0.15]),
    interval: GUN.interval * at(u.scatter, [1, 1.4, 1.6]) * at(u.cannon, [1, 2.35, 2.8]),
    recoil: Math.min(CAP.recoil, recoil) * (u.tail ? 0.5 : 1),
    dmg: at(u.cannon, [GUN.dmg, 3, 5]),
    r: at(u.cannon, [GUN.r, 8, 10]),
    pierce: at(u.cannon, [0, 1, 3]),
    bounces: at(u.ricochet, [0, 1, 2]),
    // 散彈射程短，要貼近才打得滿
    shotLife: u.scatter ? 0.5 + 0.3 * Math.min(1, u.ricochet) : 2.6,
    tail: u.tail > 0,
    speedCap: SHIP.lightCap + 40 * Math.min(1, u.scatter),
    heavyCd: HEAVY.cooldown * at(u.mine, [1, 1.12, 1.12]),
    ramDmg: at(u.ram, [0, 4, 8]),
    ramSpeed: at(u.ram, [Infinity, 380, 310]),
    flameLife: at(u.trail, [0, 0.9, 1.4]),
    flameDmg: at(u.trail, [0, 1, 2]),
    mineDmg: at(u.mine, [0, 6, 11]),
    mineR: at(u.mine, [0, 135, 165]),
    coastDrag: u.brake ? 5.5 : SHIP.drag,
    seekers: u.seek,
    magnet: SHARD.magnet * (u.seek ? 0.7 : 1),
    maxHp: SHIP.hp + u.hull,
  };
}

/** 連射的平均推力（加速度）。頭目的吸力以它為上限。 */
export const thrust = (l: Loadout) => l.recoil / l.interval;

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

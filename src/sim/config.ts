/** 所有手感與難度數值都在這裡。長度單位是世界單位，時間是秒。 */
export const STEP = 1 / 120;

/** 標準場地面積（1280×720）。場地較小時出怪會等比放慢。 */
export const REF_AREA = 1280 * 720;

export const SHIP = {
  r: 14,
  hitR: 10,
  hp: 4,
  drag: 0.95,
  /** 超過連射上限的速度（來自重擊）會額外衰減 */
  overDrag: 1.6,
  lightCap: 560,
  hardCap: 980,
  bounce: 0.78,
  invuln: 1.5,
  hitKnock: 380,
};

export const GUN = {
  interval: 0.112,
  recoil: 66,
  speed: 1080,
  dmg: 1,
  r: 5,
  spread: 0.022,
  muzzle: 20,
};

export const HEAVY = {
  cooldown: 3.2,
  chargeTime: 0.55,
  recoil: [500, 860],
  dmg: [5, 11],
  r: [15, 24],
  speed: 1250,
  invuln: 0.32,
  /** 發射瞬間清掉周圍敵彈、推開敵人的半徑 */
  blast: [130, 200],
  blastPush: 420,
} as const;

export const COMBO = { window: 2.6, perLevel: 4, maxMult: 8 };

export const SHARD = { life: 6.5, magnet: 125, score: 10, cooldownCut: 0.22, r: 6 };

export const SPAWN = { warn: 1.05, minDist: 250, holdDist: 130, wall: 46, firstDelay: 0.5 };

export const ENEMY = {
  seeker: { r: 15, hp: 2, score: 100, shards: 1 },
  gunner: { r: 17, hp: 3, score: 150, shards: 2 },
  splitter: { r: 25, hp: 6, score: 200, shards: 2 },
  mini: { r: 10, hp: 1, score: 50, shards: 0 },
} as const;

export type EnemyKind = keyof typeof ENEMY;

export const GUNNER = { range: 340, period: 2.5, windup: 0.6, bulletSpeed: 250, bulletR: 7, fan: 0.24 };
export const SPLITTER = { drift: 1.9, aim: 0.75, dash: 0.55, dashSpeed: 640, minis: 3 };

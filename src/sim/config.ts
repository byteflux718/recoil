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

/** 開場先來一組，之後才照難度曲線出怪 */
export const OPENING = 3;

export const SPAWN = { warn: 1.05, minDist: 250, holdDist: 130, wall: 46, firstDelay: 0.5 };

export const ENEMY = {
  seeker: { r: 15, hp: 2, score: 100, shards: 1 },
  gunner: { r: 17, hp: 3, score: 150, shards: 2 },
  splitter: { r: 25, hp: 6, score: 200, shards: 2 },
  mini: { r: 10, hp: 1, score: 50, shards: 0 },
  boss: { r: 46, hp: 165, score: 1500, shards: 0 },
} as const;

export type EnemyKind = keyof typeof ENEMY;
export type SpawnKind = 'seeker' | 'gunner' | 'splitter';

export const GUNNER = { range: 340, period: 2.5, windup: 0.6, bulletSpeed: 250, bulletR: 7, fan: 0.24 };
export const SPLITTER = { drift: 1.9, aim: 0.75, dash: 0.55, dashSpeed: 640, minis: 3 };

export const WAVE = {
  /** 一波的秒數：第一波較短，讓玩家很快拿到第一張卡 */
  base: 16,
  grow: 2,
  max: 26,
  /** 清場到出卡的過場 */
  clear: 0.9,
  /** 每撐過一波修復幾格 */
  heal: 1,
  bossClear: 2.1,
  /** 每幾波一個頭目 */
  bossEvery: 4,
};

/** 在牆邊賴著不走會被鎖定轟炸 */
export const CAMP = { edge: 90, roam: 170, patience: 4, repeat: 3, r: 92, warn: 1.25 };

export const BOSS = {
  /** 每次再遇到，血量多這個比例 */
  hpGrow: 0.8,
  heal: 1,
  intro: 2,
  minDist: 230,
  speed: 38,
  rageAt: 0.45,
  /** 吸力是加速度；idle 是平時，inhale 是深吸，rage 是低血量時的倍率 */
  pull: { idle: 130, inhale: 330, rage: 1.25 },
  /** 吸力最多只能是玩家目前連射推力的這個比例，所以永遠逃得掉 */
  pullCap: 0.5,
  rest: 1.5,
  ringTell: 0.95,
  ringShots: 24,
  ringSpeed: 185,
  /** 環形彈幕的缺口（弧度） */
  ringGap: 1.25,
  inhale: 2.6,
  inhaleR: 205,
  barrage: 4,
  barrageGap: 0.42,
  barrageR: 84,
  barrageWarn: 1.05,
  adds: { every: 4.2, max: 3 },
};

/** 開局手感比較慢比較穩：先維持 hold 秒，再用 span 秒平滑放開。第一隻頭目最早在 54 秒登場，那時要完全放開才逃得出吸力 */
export const EASE = { hold: 6, span: 48 };

/** 強化疊加後的硬上限 */
export const CAP = { pellets: 5, recoil: 230, shots: 160, flames: 60, mines: 4 };

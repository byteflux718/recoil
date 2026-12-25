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

export const SHARD = { life: 9, magnet: 150, score: 5, cooldownCut: 0.12, r: 6 };

/** 開場先來一組，之後才照難度曲線出怪 */
export const OPENING = 3;

export const SPAWN = { warn: 1.05, minDist: 250, holdDist: 130, wall: 46, firstDelay: 0.5 };

export const ENEMY = {
  seeker: { r: 15, hp: 2, score: 100, shards: 2 },
  gunner: { r: 17, hp: 3, score: 150, shards: 3 },
  splitter: { r: 25, hp: 6, score: 200, shards: 3 },
  mini: { r: 10, hp: 1, score: 50, shards: 1 },
  boss: { r: 46, hp: 165, score: 1500, shards: 0 },
} as const;

export type EnemyKind = keyof typeof ENEMY;
export type SpawnKind = 'seeker' | 'gunner' | 'splitter';

export const GUNNER = { range: 340, period: 2.5, windup: 0.6, bulletSpeed: 250, bulletR: 7, fan: 0.24 };
export const SPLITTER = { drift: 1.9, aim: 0.75, dash: 0.55, dashSpeed: 640, minis: 3 };

export const WAVE = {
  /** 一波的秒數：第一波較短，讓玩家很快看到變化 */
  base: 16,
  grow: 2,
  max: 26,
  /** 清場到下一波的過場，剩下的碎片會飛過來 */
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
  /** 打倒後掉的碎片；清場時全部飛向玩家 */
  shards: 12,
};

/** 開局手感比較慢比較穩：先維持 hold 秒，再用 span 秒平滑放開。第一隻頭目最早在 54 秒登場，那時要完全放開才逃得出吸力 */
export const EASE = { hold: 6, span: 48 };

/** 強化疊加後的硬上限 */
export const CAP = { pellets: 5, recoil: 230, shots: 160, flames: 60, mines: 4 };

/** 升級需求 10、15、21、28、36…：每一級比上一級多要的點數，從 step 開始每次再多 1。guard 是升級當下和選完卡之後的無敵秒數 */
export const XP = { first: 10, step: 5, guard: 1 };

export const TERRAIN = {
  /** 反彈牆：彈開時的倍率和最低速度 */
  bumper: { keep: 1.15, min: 240 },
  spikeKeep: 0.5,
  crateHp: 6,
  gateR: 30,
  /** 風場：除了船本身的阻力，再多一點拉向風速的力 */
  windGrip: 0.8,
  /** 有地形時敵彈最多活幾秒，不然會在反彈牆之間飛不完 */
  shotLife: 7,
  /** 找路的格子大小、敵人離牆至少多遠、多久重算一次 */
  cell: 20, clearance: 20, rethink: 0.25,
};

export const COURSE = {
  exitR: 34,
  /** 達成目標後的收尾秒數；頭目要等牠炸完 */
  outro: 0.7, bossOutro: 1.7,
  /** 子彈用完：停住這麼久，或最多再等這麼久，就算失敗 */
  still: 0.7, dry: 8, stillSpeed: 22,
  ammoLow: 5,
  /** 貨艙：半徑、被子彈推的比例、額外速度的上限和衰減、受傷後的安全秒數 */
  cargo: { r: 22, push: 0.42, boost: 150, fade: 1.3, safe: 1.1 },
};

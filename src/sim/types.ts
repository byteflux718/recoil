import type { EnemyKind, SpawnKind } from './config.ts';
import type { Rng } from './rng.ts';
import type { ShipId } from './ships.ts';
import type { CardId, Loadout, Upgrades } from './upgrades.ts';

/** px/py 是上一步的位置，給繪圖內插用。 */
export interface Body {
  x: number; y: number; px: number; py: number; vx: number; vy: number; r: number;
}
export interface Player extends Body {
  aim: number;
  hp: number;
  invuln: number;
  gunCd: number;
  heavyCd: number;
  /** 0 = 沒有蓄力；1 = 蓄滿 */
  charge: number;
  charging: boolean;
  /** 重錘：主砲蓄了多少，0 到 1 */
  wind: number;
  /** 火舌：熱度 0 到 1，以及是否過熱中 */
  heat: number;
  hot: boolean;
  maxHp: number;
  /** 待在牆邊附近不走的秒數，太久會被轟炸 */
  campT: number;
  campX: number;
  campY: number;
}
export type EnemyState = 'move' | 'aim' | 'dash';
export interface Enemy extends Body {
  id: number;
  kind: EnemyKind;
  hp: number;
  age: number;
  angle: number;
  state: EnemyState;
  timer: number;
  spin: number;
  flash: number;
  /** 被撞擊或尾焰傷到之後，下次能再被傷到的倒數 */
  ramCd: number;
  burnCd: number;
  /** 只有頭目才有 */
  boss: BossState | null;
}
export interface Shot extends Body {
  dmg: number;
  heavy: boolean;
  dead: boolean;
  fresh: boolean;
  /** 還能反彈幾次 */
  bounces: number;
  bounced: boolean;
  /** 還能貫穿幾個敵人 */
  pierce: number;
  homing: boolean;
  life: number;
  /** 反彈回來打到自己時的推力 */
  push: number;
  /** 記住打過誰，貫穿時，避免每一步重複扣血 */
  hit: number[];
}
export interface EnemyShot extends Body {
  dead: boolean;
  age: number;
}
export interface Shard extends Body {
  life: number;
}
export type BossMode = 'intro' | 'rest' | 'ring' | 'inhale' | 'barrage';
export interface BossState {
  mode: BossMode;
  /** 上一招，避免連續出同一招 */
  last: BossMode;
  /** 目前動作剩餘秒數與總秒數 */
  t: number;
  dur: number;
  maxHp: number;
  level: number;
  rage: boolean;
  /** 環形彈幕的缺口方向 */
  gap: number;
  step: number;
  /** 這一步對玩家的實際吸力，畫面用 */
  pull: number;
  goalX: number;
  goalY: number;
}
/** 有預告的爆炸區域：時間到時在圈內就會受傷 */
export interface Zone {
  x: number; y: number; r: number; t: number; dur: number;
}
export interface Mine {
  x: number; y: number; t: number;
}
/** 尾焰的一小團火 */
export interface Flame {
  x: number; y: number; life: number;
}
export type WavePhase = 'fight' | 'clear' | 'pick';
export interface Warning {
  x: number; y: number; kind: SpawnKind; t: number;
}
export interface Input {
  aim: number;
  fire: boolean;
  heavy: boolean;
  /** 重錘：放掉蓄到一半的力，不開砲 */
  cancel?: boolean;
}
export type GameEvent =
  /** power 是這一發推力相對彗星單發的倍率 */
  | { type: 'shot'; x: number; y: number; aim: number; power: number }
  | { type: 'windFull' }
  /** 冰壺煞車 */
  | { type: 'brake'; x: number; y: number }
  | { type: 'overheat'; x: number; y: number }
  | { type: 'heavy'; x: number; y: number; aim: number; power: number; radius: number }
  | { type: 'heavyReady' }
  | { type: 'hit'; x: number; y: number; kind: EnemyKind; angle: number }
  | { type: 'kill'; x: number; y: number; kind: EnemyKind; angle: number; score: number; combo: number; mult: number; heavy: boolean }
  | { type: 'warn'; x: number; y: number; kind: EnemyKind }
  | { type: 'spawn'; x: number; y: number; kind: EnemyKind }
  | { type: 'enemyShot'; x: number; y: number }
  | { type: 'dash'; x: number; y: number }
  | { type: 'wall'; x: number; y: number; nx: number; ny: number; speed: number }
  | { type: 'shotWall'; x: number; y: number }
  | { type: 'bulletCleared'; x: number; y: number }
  | { type: 'shard'; x: number; y: number; score: number }
  | { type: 'comboBreak'; combo: number }
  | { type: 'hurt'; x: number; y: number; hp: number }
  | { type: 'death'; x: number; y: number }
  | { type: 'wave'; wave: number; boss: boolean }
  | { type: 'waveClear'; x: number; y: number }
  | { type: 'vanish'; x: number; y: number; kind: EnemyKind }
  | { type: 'offer' }
  | { type: 'zone'; x: number; y: number; r: number }
  | { type: 'blast'; x: number; y: number; r: number; own: boolean }
  | { type: 'ram'; x: number; y: number }
  | { type: 'selfPush'; x: number; y: number; angle: number }
  | { type: 'bossIntro'; x: number; y: number }
  | { type: 'bossTell'; x: number; y: number; mode: BossMode }
  | { type: 'bossRing'; x: number; y: number }
  | { type: 'bossRage'; x: number; y: number }
  | { type: 'bossDown'; x: number; y: number; score: number };

export interface World {
  w: number;
  h: number;
  rng: Rng;
  ship: ShipId;
  /** 每日挑戰：出怪由種子、波次和第幾批決定，不受玩家怎麼打影響。一般模式是 null */
  plan: { seed: number; beat: number; boss: Rng } | null;
  t: number;
  over: boolean;
  /** 開始畫面的示範用：不出怪、不受傷 */
  demo: boolean;
  player: Player;
  enemies: Enemy[];
  shots: Shot[];
  enemyShots: EnemyShot[];
  shards: Shard[];
  warnings: Warning[];
  zones: Zone[];
  mines: Mine[];
  flames: Flame[];
  flameT: number;
  score: number;
  kills: number;
  combo: number;
  comboT: number;
  maxCombo: number;
  spawnT: number;
  nextId: number;
  wave: number;
  phase: WavePhase;
  /** 這一波（或過場）剩餘秒數 */
  waveT: number;
  /** 這一波還沒發出開場事件 */
  waveNew: boolean;
  boss: Enemy | null;
  bossesDown: number;
  /** 出卡專用的亂數，和戰鬥過程無關，所以只看種子和選過什麼 */
  cardRng: Rng;
  /** 三選一的卡；有值時整個模擬凍結，等 choose() */
  offer: CardId[] | null;
  upgrades: Upgrades;
  /** 依選擇順序 */
  picked: CardId[];
  gun: Loadout;
  events: GameEvent[];
}

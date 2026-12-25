import type { EnemyKind, SpawnKind } from './config.ts';
import type { Rng } from './rng.ts';
import type { ShipId } from './ships.ts';
import type { CardId, Loadout, Upgrades } from './upgrades.ts';
import type { Growth, LevelResult } from './campaign.ts';
import type { Block, BlockKind, Level, Wind } from './levels.ts';

/** px/py 是上一步的位置，給繪圖內插用。 */
export interface Body {
  x: number; y: number; px: number; py: number; vx: number; vy: number; r: number;
  /** 剛從第幾個傳送門出來；離開它之前不會又被傳回去 */
  gate?: number;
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
  /** 關卡一開始就放好的：不會消失，也不會被風吹走 */
  gem?: boolean;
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
/** 場上還在的一塊地形；箱子會少血 */
export type LiveBlock = Block & { life: number; flash: number };
export interface Gate {
  x: number; y: number;
  /** 另一邊是第幾個 */
  to: number;
}
/** 給敵人找路用：每一格走到玩家要多遠、下一格是哪裡 */
export interface Nav {
  cols: number; rows: number;
  /** 進到這一格的代價；0 是不能走 */
  toll: number[];
  cost: number[];
  next: number[];
}
export interface Terrain {
  blocks: LiveBlock[];
  winds: readonly Wind[];
  gates: Gate[];
  nav: Nav;
  /** 多久後重算路線 */
  navT: number;
}
/** 護送的貨艙：沿路線走，s 是走了多遠 */
export interface Cargo extends Body {
  s: number;
  length: number;
  hp: number;
  maxHp: number;
  /** 被子彈推出來的額外速度 */
  boost: number;
  /** 剛被打到，短時間內不會再受傷 */
  safe: number;
  angle: number;
}
/** 正在玩的關卡。介面不要直接讀，用 campaign.ts 的 levelStatus() */
export interface Course {
  level: Level;
  t: number;
  shots: number;
  hurts: number;
  shards: number;
  /** 剩下的子彈；沒有限制時是 Infinity */
  ammo: number;
  /** 下一組要出現的敵人，以及距離上一組幾秒 */
  group: number;
  groupT: number;
  cargo: Cargo | null;
  /** 子彈用完後過了幾秒，以及停住了幾秒 */
  dryT: number;
  stillT: number;
  /** 大於 0 是已經達成目標，正在播收尾 */
  outro: number;
  result: LevelResult | null;
}
export type WavePhase = 'fight' | 'clear';
export interface Warning {
  x: number; y: number; kind: SpawnKind; t: number;
  /** 關卡裡玩家擋在出口太久就換地方，不會永遠出不來 */
  held?: number;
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
  /** xp 是這個碎片給的經驗；不能升級的關卡是 0 */
  | { type: 'shard'; x: number; y: number; score: number; xp: number }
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
  | { type: 'bossDown'; x: number; y: number; score: number }
  /** 撞到或打到地形。who：ship 船、shot 自己的子彈、foe 敵人或敵彈 */
  | { type: 'block'; kind: BlockKind; who: 'ship' | 'shot' | 'foe'; x: number; y: number; nx: number; ny: number; speed: number }
  | { type: 'crateBreak'; x: number; y: number }
  /** 穿過傳送門；x、y 是進去的地方 */
  | { type: 'portal'; who: 'ship' | 'shot' | 'foe'; x: number; y: number; toX: number; toY: number }
  /** 子彈推到貨艙 */
  | { type: 'cargoPush'; x: number; y: number }
  | { type: 'cargoHurt'; x: number; y: number; hp: number }
  /** 剩最後幾發、用完了 */
  | { type: 'ammoLow'; left: number }
  | { type: 'ammoOut' }
  /** 碎片撿夠了，出口打開 */
  | { type: 'exitOpen'; x: number; y: number }
  /** 目標達成，開始收尾；收尾結束才有 levelEnd */
  | { type: 'goal'; x: number; y: number }
  | { type: 'levelEnd'; result: LevelResult }
  /** 升到第幾級；接著會有 offer */
  | { type: 'levelUp'; x: number; y: number; level: number };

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
  /** 牆、風場、傳送門；無盡模式沒有 */
  terrain: Terrain | null;
  course: Course | null;
  /** 經驗值；不能升級時是 null */
  growth: Growth | null;
  events: GameEvent[];
}

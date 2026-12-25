import type { SpawnKind } from './config.ts';
import type { ShipId } from './ships.ts';

/**
 * 關卡的資料格式。關卡只是資料：規則在 course.ts，地形的碰撞在 terrain.ts，內容在 world1.ts。
 * 座標是世界單位，原點在左上。手機直向時整個場地的 x、y 對調顯示，規則不變，所以資料只有一份。
 */

/** 每艘船一個值；子彈的推力差很多，發數不能共用 */
export type ByShip = Readonly<Record<ShipId, number>>;

export type Shape =
  /** 左上角、寬、高 */
  | { readonly at: 'box'; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  /** 兩端是半圓的長條，可以斜放；r 是一半的厚度 */
  | { readonly at: 'bar'; readonly x: number; readonly y: number; readonly x1: number; readonly y1: number; readonly r: number }
  | { readonly at: 'disc'; readonly x: number; readonly y: number; readonly r: number };

/**
 * wall 實心牆、bumper 反彈牆、spikes 尖刺、crate 打得破的箱子。
 * 四種都是實心的：船、敵人、子彈、敵彈都過不去，差在碰到之後怎麼樣。
 */
export type BlockKind = 'wall' | 'bumper' | 'spikes' | 'crate';
export type Block = Shape & { readonly kind: BlockKind; /** 箱子的耐久 */ readonly hp?: number };

/** 風場：裡面的阻力改成相對於風，放手就會被帶到風的速度。子彈太快，不受影響 */
export interface Wind {
  readonly x: number; readonly y: number; readonly w: number; readonly h: number;
  readonly vx: number; readonly vy: number;
}
/** 一對傳送門，雙向；進去時的速度和方向不變 */
export interface PortalPair {
  readonly a: readonly [x: number, y: number];
  readonly b: readonly [x: number, y: number];
}

export type Goal =
  /** 飛進出口。有 need 時要先撿到這麼多碎片，出口才會開 */
  | { readonly kind: 'exit'; readonly x: number; readonly y: number; readonly need?: number }
  /** 打光腳本裡的每一隻敵人 */
  | { readonly kind: 'clear' }
  /** 撐過幾秒 */
  | { readonly kind: 'survive'; readonly seconds: number }
  /** 貨艙沿路線走到終點；它自己會慢慢走，用子彈推會更快 */
  | { readonly kind: 'escort'; readonly path: readonly (readonly [x: number, y: number])[]; readonly speed: number; readonly hp: number }
  | { readonly kind: 'boss'; readonly hp: number };

export type Star =
  | { readonly kind: 'clear' }
  | { readonly kind: 'noHurt' }
  /** 幾秒內過關 */
  | { readonly kind: 'time'; readonly max: number }
  /** 最多用幾發子彈 */
  | { readonly kind: 'shots'; readonly max: ByShip }
  /** 撿到幾個碎片 */
  | { readonly kind: 'shards'; readonly min: number };

/** 一組敵人：距離上一組 wait 秒，或場上剩 left 隻以下，就出現。left 沒寫時，清光敵人的關卡當作 0，其他關卡只看時間 */
export interface Group {
  readonly wait: number;
  readonly left?: number;
  readonly foes: readonly (readonly [kind: SpawnKind, x: number, y: number])[];
}

export type SceneName = 'isles' | 'ringed' | 'rocks' | 'whale' | 'wreck' | 'town' | 'storm';

export interface Level {
  /** 存檔用，發佈後不能改 */
  readonly id: string;
  readonly world: number;
  /** 這個世界裡的第幾關，從 1 開始 */
  readonly no: number;
  readonly name: string;
  /** 一句話。直向時場地會轉置，所以不能寫上下左右 */
  readonly hint: string;
  /** lesson 教學、action 動作、puzzle 解謎、boss 頭目 */
  readonly kind: 'lesson' | 'action' | 'puzzle' | 'boss';
  readonly w: number;
  readonly h: number;
  readonly start: readonly [x: number, y: number];
  readonly goal: Goal;
  /** 第一顆固定是過關 */
  readonly stars: readonly [Star, Star, Star];
  readonly scene: SceneName;
  /** 撿碎片會不會升級；解謎關一律不行 */
  readonly upgrades: boolean;
  /** 能不能用重擊。重擊不花子彈，所以限制或計算子彈數的關卡不能用 */
  readonly heavy: boolean;
  /** 子彈數上限；null 是無限 */
  readonly ammo: ByShip | null;
  /** 手感放開多少：0 是無盡模式剛開局，1 是完全放開。整關固定，同樣的操作才有同樣的結果 */
  readonly ease: number;
  /** 敵人多強：等於無盡模式第幾秒的敵人 */
  readonly threat: number;
  readonly blocks: readonly Block[];
  readonly winds?: readonly Wind[];
  readonly portals?: readonly PortalPair[];
  /** 一開始就放好、不會消失的碎片 */
  readonly gems?: readonly (readonly [x: number, y: number])[];
  readonly script?: readonly Group[];
  /** 腳本跑完從頭再來；目標是 clear 的關卡不能用，會打不完 */
  readonly loop?: boolean;
}

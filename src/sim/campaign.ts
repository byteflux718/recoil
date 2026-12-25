import type { Level, Star } from './levels.ts';
import type { ShipId } from './ships.ts';
import type { World } from './types.ts';
import { WORLD1 } from './world1.ts';

/**
 * 介面需要的關卡資料、狀態和進度，全部從這裡拿。這個檔案不碰畫面，也不存檔。
 *
 * 一關的流程：
 *   const world = createLevelWorld(level, ship)     （world.ts）
 *   renderer.arena = { w: level.w, h: level.h }     直向時自動對調
 *   每一步 step(world, input, STEP)
 *   world.offer 有值：顯示三選一，用 choose(world, i) 選。選完可能馬上又有下一組（一次升好幾級）
 *   world.over 變成 true：levelStatus(world).result 就是結算內容
 */

/** 每日挑戰和無盡模式的規則版本。分數只能和同一版比；1 是最早的、2 是飛船調整後、3 是改成經驗值升級 */
export const RULES = 3;

/** 依世界和關卡順序排好的全部關卡 */
export const LEVELS: readonly Level[] = [...WORLD1];
export const WORLD_NAMES: Readonly<Record<number, string>> = { 1: '漂流帶' };
export const levelById = (id: string): Level | null => LEVELS.find((l) => l.id === id) ?? null;
export const nextLevel = (level: Level): Level | null => LEVELS[LEVELS.indexOf(level) + 1] ?? null;

// ---------- 遊戲中 ----------

/** 經驗值。world.growth 就是這個；不能升級的關卡是 null */
export interface Growth {
  /** 目前等級，從 1 開始 */
  level: number;
  /** 這一級已經累積的經驗 */
  xp: number;
  /** 升到下一級總共要多少；經驗條就是 xp / need */
  need: number;
  /** 已經升級、還沒選卡的次數（含正在顯示的這一次） */
  pending: number;
}

export type WinReason = 'exit' | 'cleared' | 'survived' | 'delivered' | 'bossDown';
/** hull 船毀、ammo 子彈用完又停住、cargo 貨艙毀了 */
export type FailReason = 'hull' | 'ammo' | 'cargo';

/** kept：到目前為止還拿得到；lost：這次拿不到了；won：拿到了（只有結算時會出現） */
export type StarState = 'kept' | 'lost' | 'won';

export interface GoalProgress {
  kind: Level['goal']['kind'];
  /** 進度條就是 done / total。exit 是撿到的碎片（出口要先打開的關卡）或 0、1；clear 是隻數；survive 是秒；escort 是路程；boss 是扣掉的血 */
  done: number;
  total: number;
  /** 可以直接顯示的短文字，例如「剩 5 隻」 */
  text: string;
}

export interface LevelResult {
  level: string;
  ship: ShipId;
  win: boolean;
  reason: WinReason | FailReason;
  /** 可以直接顯示的一句話 */
  text: string;
  /** 和 level.stars 同順序。沒過關時全部是 false */
  stars: readonly [boolean, boolean, boolean];
  /** 過關花的秒數，不含過關後的收尾動畫 */
  time: number;
  shots: number;
  hurts: number;
  shards: number;
  score: number;
}

export interface LevelStatus {
  level: Level;
  goal: GoalProgress;
  /** 沒有限制時是 null */
  ammo: { left: number; total: number } | null;
  /** 只有護送關有 */
  cargo: { hp: number; maxHp: number } | null;
  stars: readonly [StarState, StarState, StarState];
  time: number;
  shots: number;
  hurts: number;
  /** 撿到幾個碎片 */
  shards: number;
  /** 目標達成了，正在播收尾；這時不會再失敗 */
  finishing: boolean;
  /** world.over 之後才有 */
  result: LevelResult | null;
}

/** 目前這一關的狀態，每個畫面都可以呼叫。無盡模式和每日挑戰回傳 null */
export function levelStatus(world: World): LevelStatus | null {
  const { course: c } = world;
  if (!c) return null;
  const { level } = c;
  const state = (s: Star, i: number): StarState =>
    c.result ? (c.result.stars[i] ? 'won' : 'lost') : starKept(s, world.ship, c) ? 'kept' : 'lost';
  return {
    level, goal: goalProgress(world, level), ammo: level.ammo ? { left: c.ammo, total: level.ammo[world.ship] } : null,
    cargo: c.cargo ? { hp: c.cargo.hp, maxHp: c.cargo.maxHp } : null,
    stars: [state(level.stars[0], 0), state(level.stars[1], 1), state(level.stars[2], 2)],
    time: c.t, shots: c.shots, hurts: c.hurts, shards: c.shards, finishing: c.outro > 0, result: c.result,
  };
}

type Tally = Pick<LevelResult, 'shots' | 'hurts' | 'shards'> & { t: number };
/** 現在就過關的話拿不拿得到這顆星 */
export function starMet(s: Star, ship: ShipId, c: Tally): boolean {
  switch (s.kind) {
    case 'clear': return true;
    case 'noHurt': return c.hurts === 0;
    case 'time': return c.t <= s.max;
    case 'shots': return c.shots <= s.max[ship];
    case 'shards': return c.shards >= s.min;
  }
}
/** 還有沒有機會拿到；碎片只會越撿越多，所以結算前都有機會 */
const starKept = (s: Star, ship: ShipId, c: Tally): boolean => s.kind === 'shards' || starMet(s, ship, c);

function goalProgress(world: World, level: Level): GoalProgress {
  const c = world.course!;
  const { goal } = level;
  switch (goal.kind) {
    case 'exit': {
      const { need = 0 } = goal;
      if (need) return { kind: 'exit', done: Math.min(c.shards, need), total: need, text: c.shards < need ? `碎片 ${c.shards}/${need}` : '出口開了' };
      return { kind: 'exit', done: c.outro > 0 || c.result?.win ? 1 : 0, total: 1, text: '飛到出口' };
    }
    case 'clear': {
      const total = (level.script ?? []).reduce((n, g) => n + g.foes.length, 0);
      const waiting = (level.script ?? []).slice(c.group).reduce((n, g) => n + g.foes.length, 0);
      const left = waiting + world.warnings.length + world.enemies.length;
      return { kind: 'clear', done: Math.max(0, total - left), total, text: left ? `剩 ${left} 隻` : '清光了' };
    }
    case 'survive': {
      const done = Math.min(goal.seconds, c.t);
      return { kind: 'survive', done, total: goal.seconds, text: `再撐 ${Math.ceil(goal.seconds - done)} 秒` };
    }
    case 'escort': {
      const { s, length } = c.cargo!;
      return { kind: 'escort', done: Math.min(s, length), total: length, text: `貨艙 ${Math.floor((100 * Math.min(s, length)) / length)}%` };
    }
    case 'boss': {
      const hp = world.boss ? Math.max(0, world.boss.hp) : c.outro > 0 || c.result?.win ? 0 : goal.hp;
      return { kind: 'boss', done: goal.hp - hp, total: goal.hp, text: '打倒奇點' };
    }
  }
}

// ---------- 顯示用的文字 ----------

export function goalText(level: Level): string {
  const { goal } = level;
  switch (goal.kind) {
    case 'exit': return goal.need ? `撿 ${goal.need} 個碎片，再飛到出口` : '飛到出口';
    case 'clear': return '清光敵人';
    case 'survive': return `撐過 ${goal.seconds} 秒`;
    case 'escort': return '把貨艙送到終點';
    case 'boss': return '打倒奇點';
  }
}
export function starText(s: Star, ship: ShipId): string {
  switch (s.kind) {
    case 'clear': return '過關';
    case 'noHurt': return '沒受傷';
    case 'time': return `${s.max} 秒內過關`;
    case 'shots': return `最多用 ${s.max[ship]} 發子彈`;
    case 'shards': return `撿到 ${s.min} 個碎片`;
  }
}

// ---------- 進度與解鎖 ----------

/** 一關的紀錄。三顆星分開累積：這次沒受傷、下次夠快，兩顆都算 */
export interface LevelRecord {
  stars: [boolean, boolean, boolean];
  /** 過關過才有；沒有是 null */
  bestTime: number | null;
  tries: number;
}
/** 以關卡 id 為索引；沒玩過的關卡沒有紀錄。介面負責存檔 */
export type CampaignProgress = Record<string, LevelRecord>;

export const starCount = (r: LevelRecord | undefined): number => (r ? r.stars.filter(Boolean).length : 0);
export const cleared = (p: CampaignProgress, level: Level): boolean => p[level.id]?.stars[0] ?? false;

/** 上一關過了就解鎖。上一關是解謎關時，再前一關過了也可以：卡在謎題不會玩不下去 */
export function levelUnlocked(p: CampaignProgress, level: Level): boolean {
  const i = LEVELS.indexOf(level);
  const before = LEVELS[i - 1];
  if (i <= 0 || !before || cleared(p, level)) return true;
  if (cleared(p, before)) return true;
  const earlier = LEVELS[i - 2];
  return before.kind === 'puzzle' && (!earlier || cleared(p, earlier));
}
/** 還沒解鎖時顯示的條件；已解鎖回傳空字串 */
export function unlockText(p: CampaignProgress, level: Level): string {
  if (levelUnlocked(p, level)) return '';
  const i = LEVELS.indexOf(level);
  const before = LEVELS[i - 1]!;
  const need = before.kind === 'puzzle' && LEVELS[i - 2] ? LEVELS[i - 2]! : before;
  return `先過第 ${need.no} 關「${need.name}」`;
}

/** 把一次的結果記進進度（直接改 p），回傳這次新拿到的星星 */
export function recordResult(p: CampaignProgress, r: LevelResult): [boolean, boolean, boolean] {
  const rec = (p[r.level] ??= { stars: [false, false, false], bestTime: null, tries: 0 });
  rec.tries++;
  const fresh = r.stars.map((s, i) => s && !rec.stars[i]) as [boolean, boolean, boolean];
  if (!r.win) return [false, false, false];
  rec.stars = rec.stars.map((s, i) => s || r.stars[i]!) as [boolean, boolean, boolean];
  rec.bestTime = rec.bestTime === null ? r.time : Math.min(rec.bestTime, r.time);
  return fresh;
}

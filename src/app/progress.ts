import { isShip, SHIP_IDS, type ShipId } from '../sim/ships.ts';
import { dayText, parseDay } from '../sim/daily.ts';

/** 飛船手感的版本；改到分數不能相比時加一，舊的最佳會移到 old */
export const RULES = 2;

/** 玩家進度。規則都是純函式，存取 localStorage 在 storage.ts。 */
export interface DayRecord {
  best: number;
  /** 開始過幾次 */
  tries: number;
  /** best 是哪一版飛船手感打出來的 */
  rules: number;
  /** 飛船調整前的最佳，手感不同所以分開放 */
  old: number;
}
export interface Progress {
  version: 1;
  ship: ShipId;
  /** 各船玩過幾局，用來決定要不要顯示操作提示 */
  plays: Record<ShipId, number>;
  /** 到達過的最高波數、打倒過的頭目數、玩完的當天每日挑戰局數 */
  wave: number;
  bosses: number;
  dailies: number;
  days: Record<string, DayRecord>;
  /** 最近一次玩完當天挑戰的日子，以及到那天為止連續幾天 */
  lastDay: number | null;
  streak: number;
}

export const UNLOCK: Record<ShipId, { text: string; need: number; have: (p: Progress) => number }> = {
  comet: { text: '一開始就有', need: 0, have: () => 0 },
  puck: { text: '到達第 3 波', need: 3, have: (p) => p.wave },
  flare: { text: '打倒一次頭目', need: 1, have: (p) => p.bosses },
  hammer: { text: '玩完 3 局當天的每日挑戰', need: 3, have: (p) => p.dailies },
};
export const unlocked = (p: Progress, id: ShipId): boolean => UNLOCK[id].have(p) >= UNLOCK[id].need;
export const unlockedShips = (p: Progress): ShipId[] => SHIP_IDS.filter((id) => unlocked(p, id));

export const newProgress = (): Progress => ({
  version: 1, ship: 'comet', plays: { comet: 0, puck: 0, flare: 0, hammer: 0 },
  wave: 0, bosses: 0, dailies: 0, days: {}, lastDay: null, streak: 0,
});

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), 1e12) : 0);
const object = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** 逐欄檢查：壞掉的欄位用預設值，好的欄位留下。版本不同時也用同樣方式盡量救回來。 */
export function parseProgress(text: string | null): Progress {
  const p = newProgress();
  let raw: Record<string, unknown>;
  try {
    raw = object(JSON.parse(text ?? 'null'));
  } catch {
    return p;
  }
  p.wave = count(raw.wave);
  p.bosses = count(raw.bosses);
  p.dailies = count(raw.dailies);
  const plays = object(raw.plays);
  for (const id of SHIP_IDS) p.plays[id] = count(plays[id]);
  for (const [key, v] of Object.entries(object(raw.days))) {
    if (parseDay(key) === null) continue;
    const r = object(v);
    const best = count(r.best);
    const current = r.rules === RULES;
    p.days[key] = { best: current ? best : 0, tries: count(r.tries), rules: RULES, old: Math.max(count(r.old), current ? 0 : best) };
  }
  if (typeof raw.lastDay === 'number' && Number.isInteger(raw.lastDay) && raw.lastDay > 0 && raw.lastDay < 1e6) {
    p.lastDay = raw.lastDay;
    p.streak = Math.max(1, count(raw.streak));
  }
  if (isShip(raw.ship) && unlocked(p, raw.ship)) p.ship = raw.ship;
  return p;
}

/** 目前的連續天數；昨天和今天都沒玩就是斷了 */
export const currentStreak = (p: Progress, today: number): number =>
  p.lastDay !== null && p.lastDay >= today - 1 && p.lastDay <= today ? p.streak : 0;

const KEEP_DAYS = 60;

export function startDaily(p: Progress, day: number): void {
  const key = dayText(day);
  (p.days[key] ??= { best: 0, tries: 0, rules: RULES, old: 0 }).tries++;
  const keys = Object.keys(p.days).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) if (old !== key) delete p.days[old];
}

/**
 * 玩完一局每日挑戰。onTime 表示「開始時」就是當天的挑戰；過期的只記最佳分數。
 * 回傳是不是這一天的新紀錄。
 */
export function finishDaily(p: Progress, day: number, score: number, onTime: boolean): boolean {
  const r = (p.days[dayText(day)] ??= { best: 0, tries: 1, rules: RULES, old: 0 });
  const record = score > r.best;
  if (record) r.best = score;
  if (!onTime) return record;
  p.dailies++;
  if (p.lastDay === null || day > p.lastDay) {
    p.streak = p.lastDay === day - 1 ? p.streak + 1 : 1;
    p.lastDay = day;
  }
  return record;
}

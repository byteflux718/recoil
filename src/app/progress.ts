import { isShip, SHIP_IDS, type ShipId } from '../sim/ships.ts';
import { dayText, parseDay } from '../sim/daily.ts';
import { RULES, type CampaignProgress } from './campaign-data.ts';

/**
 * 玩家進度的格式、升級和規則。都是純函式：存取在 storage.ts，備份碼在 backup.ts。
 *
 * 改格式時：SAVE_VERSION 加一，在 UPGRADES 加上「從前一版變成這一版」的一步，舊的步驟不要改。
 * 只是多一個欄位時不用加版本，在 newProgress 給預設值、在 cleanProgress 檢查就好。
 */
export const SAVE_VERSION = 2;

/** 各版規則的最佳分數：規則版本 → 分數。不同版本不能互相比較，所以分開存 */
export type BestByRules = Record<number, number>;
export interface DayRecord {
  best: BestByRules;
  /** 開始過幾次 */
  tries: number;
}
export interface Progress {
  version: typeof SAVE_VERSION;
  ship: ShipId;
  /** 各船玩過幾局，用來決定要不要顯示操作提示 */
  plays: Record<ShipId, number>;
  /** 各種模式一共玩過幾局 */
  games: number;
  /** 無盡模式的最高分 */
  best: BestByRules;
  /** 無盡模式到達過的最高波數、打倒過的頭目數、玩完的當天每日挑戰局數 */
  wave: number;
  bosses: number;
  dailies: number;
  days: Record<string, DayRecord>;
  /** 最近一次玩完當天挑戰的日子，以及到那天為止連續幾天 */
  lastDay: number | null;
  streak: number;
  /** 關卡紀錄，以關卡代號為索引 */
  levels: CampaignProgress;
  /** 之後的金幣和圖鑑。現在還沒有地方會用，先保留位置，換版本時才不會掉 */
  coins: number;
  codex: string[];
  /** 上次存檔時第一版存檔的樣子（storage.ts 算的）；不一樣就是有人又玩了舊版 */
  legacy: string;
}

export const UNLOCK: Record<ShipId, { text: string; need: number; have: (p: Progress) => number }> = {
  comet: { text: '一開始就有', need: 0, have: () => 0 },
  puck: { text: '無盡模式到達第 3 波', need: 3, have: (p) => p.wave },
  flare: { text: '打倒一次頭目', need: 1, have: (p) => p.bosses },
  hammer: { text: '玩完 3 局當天的每日挑戰', need: 3, have: (p) => p.dailies },
};
export const unlocked = (p: Progress, id: ShipId): boolean => UNLOCK[id].have(p) >= UNLOCK[id].need;
export const unlockedShips = (p: Progress): ShipId[] => SHIP_IDS.filter((id) => unlocked(p, id));

export const newProgress = (): Progress => ({
  version: SAVE_VERSION, ship: 'comet', plays: { comet: 0, puck: 0, flare: 0, hammer: 0 }, games: 0, best: {},
  wave: 0, bosses: 0, dailies: 0, days: {}, lastDay: null, streak: 0, levels: {}, coins: 0, codex: [], legacy: '',
});

type Raw = Record<string, unknown>;
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), 1e12) : 0);
const object = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {});
const versionOf = (raw: Raw): number => (typeof raw.version === 'number' && raw.version >= 1 ? Math.floor(raw.version) : 1);

/** 第 n 版的原始資料變成第 n+1 版 */
const UPGRADES: Record<number, (raw: Raw) => Raw> = {
  // 第一版：每天只有一個最佳（best）和「飛船調整前的最佳」（old）；無盡最高分和總局數存在別的地方，由 fromLegacy 補進來
  1: (raw) => {
    const days: Raw = {};
    for (const [key, v] of Object.entries(object(raw.days))) {
      const r = object(v);
      const current = r.rules === 2;
      days[key] = { tries: r.tries, best: { 1: Math.max(count(r.old), current ? 0 : count(r.best)), 2: current ? r.best : 0 } };
    }
    return { ...raw, days, version: 2 };
  },
};
function upgrade(raw: Raw): Raw {
  for (let v = versionOf(raw); v < SAVE_VERSION; v++) raw = UPGRADES[v]!(raw);
  return raw;
}

function cleanBest(v: unknown): BestByRules {
  const out: BestByRules = {};
  for (const [k, n] of Object.entries(object(v))) if (/^[1-9]\d{0,2}$/.test(k) && count(n)) out[Number(k)] = count(n);
  return out;
}
/** 關卡和圖鑑的代號：只收簡單的字，壞掉的存檔塞不進奇怪的東西 */
const isId = (s: unknown): s is string => typeof s === 'string' && /^[\w-]{1,40}$/.test(s) && !(s in Object.prototype);

/** 逐欄檢查：壞掉的欄位用預設值，好的欄位留下。版本不同時也用同樣方式盡量救回來。 */
function cleanProgress(raw: Raw): Progress {
  const p = newProgress();
  p.games = count(raw.games);
  p.best = cleanBest(raw.best);
  p.wave = count(raw.wave);
  p.bosses = count(raw.bosses);
  p.dailies = count(raw.dailies);
  p.coins = count(raw.coins);
  const plays = object(raw.plays);
  for (const id of SHIP_IDS) p.plays[id] = count(plays[id]);
  for (const [key, v] of Object.entries(object(raw.days))) {
    if (parseDay(key) === null) continue;
    const r = object(v);
    p.days[key] = { best: cleanBest(r.best), tries: count(r.tries) };
  }
  for (const [id, v] of Object.entries(object(raw.levels))) {
    if (!isId(id)) continue;
    const r = object(v);
    const stars = Array.isArray(r.stars) ? r.stars : [];
    const time = r.bestTime;
    p.levels[id] = {
      stars: [stars[0] === true, stars[1] === true, stars[2] === true], tries: count(r.tries),
      bestTime: typeof time === 'number' && time > 0 && time < 1e6 ? time : null,
    };
  }
  if (typeof raw.legacy === 'string') p.legacy = raw.legacy.slice(0, 40);
  if (Array.isArray(raw.codex)) p.codex = [...new Set(raw.codex.filter(isId))];
  if (typeof raw.lastDay === 'number' && Number.isInteger(raw.lastDay) && raw.lastDay > 0 && raw.lastDay < 1e6) {
    p.lastDay = raw.lastDay;
    p.streak = Math.max(1, count(raw.streak));
  }
  if (isShip(raw.ship) && unlocked(p, raw.ship)) p.ship = raw.ship;
  return p;
}

/** bad：不是看得懂的資料；newer：比這個程式新的版本存的 */
export type ReadStatus = 'ok' | 'bad' | 'newer';
export function readProgress(text: string): { progress: Progress; status: ReadStatus; version: number } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { progress: newProgress(), status: 'bad', version: 0 };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { progress: newProgress(), status: 'bad', version: 0 };
  const version = versionOf(raw as Raw);
  return { progress: cleanProgress(upgrade(raw as Raw)), status: version > SAVE_VERSION ? 'newer' : 'ok', version };
}

/** 第一版把進度、最高分、總局數分開存成三份，這裡合成一份 */
export function fromLegacy(save: string | null, best: string | null, plays: string | null): Progress {
  const p = save === null ? newProgress() : readProgress(save).progress;
  const score = count(Number(best));
  // 那時的最高分是飛船調整前後混在一起的，都算成經驗值規則之前的那一版
  if (score) p.best = { ...p.best, 2: Math.max(score, p.best[2] ?? 0) };
  p.games = Math.max(p.games, count(Number(plays)));
  return p;
}

const maxBest = (a: BestByRules, b: BestByRules): BestByRules => {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) out[Number(k)] = Math.max(n, out[Number(k)] ?? 0);
  return out;
};
/** 換成新格式之後又玩了舊版：把舊版那邊比較好的紀錄併進來，不會讓任何一項變少 */
export function absorb(p: Progress, old: Progress): Progress {
  p.best = maxBest(p.best, old.best);
  for (const k of ['games', 'wave', 'bosses', 'dailies'] as const) p[k] = Math.max(p[k], old[k]);
  for (const id of SHIP_IDS) p.plays[id] = Math.max(p.plays[id], old.plays[id]);
  for (const [day, r] of Object.entries(old.days)) {
    const mine = p.days[day];
    p.days[day] = mine ? { best: maxBest(mine.best, r.best), tries: Math.max(mine.tries, r.tries) } : r;
  }
  if (old.lastDay !== null && old.lastDay >= (p.lastDay ?? 0)) {
    p.streak = old.lastDay === p.lastDay ? Math.max(p.streak, old.streak) : old.streak;
    p.lastDay = old.lastDay;
  }
  return p;
}

/** 目前規則的最佳 */
export const bestNow = (b: BestByRules | undefined): number => b?.[RULES] ?? 0;
const RULE_NAMES: Record<number, string> = { 1: '飛船調整前', 2: '改成經驗值升級前' };
/** 舊規則的最佳，新的排前面；只供參考，不能和現在的比 */
export const bestBefore = (b: BestByRules | undefined): { name: string; score: number }[] =>
  Object.entries(b ?? {}).filter(([k]) => Number(k) < RULES).sort(([a], [c]) => Number(c) - Number(a)).map(([k, score]) => ({ name: RULE_NAMES[Number(k)] ?? `第 ${k} 版規則`, score }));

/** 目前的連續天數；昨天和今天都沒玩就是斷了 */
export const currentStreak = (p: Progress, today: number): number =>
  p.lastDay !== null && p.lastDay >= today - 1 && p.lastDay <= today ? p.streak : 0;

const KEEP_DAYS = 60;

export function startDaily(p: Progress, day: number): void {
  const key = dayText(day);
  (p.days[key] ??= { best: {}, tries: 0 }).tries++;
  const keys = Object.keys(p.days).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) if (old !== key) delete p.days[old];
}

/**
 * 玩完一局每日挑戰。onTime 表示「開始時」就是當天的挑戰；過期的只記最佳分數。
 * 回傳是不是這一天的新紀錄。
 */
export function finishDaily(p: Progress, day: number, score: number, onTime: boolean): boolean {
  const r = (p.days[dayText(day)] ??= { best: {}, tries: 1 });
  const record = score > bestNow(r.best);
  if (record) r.best[RULES] = score;
  if (!onTime) return record;
  p.dailies++;
  if (p.lastDay === null || day > p.lastDay) {
    p.streak = p.lastDay === day - 1 ? p.streak + 1 : 1;
    p.lastDay = day;
  }
  return record;
}
/** 玩完一局無盡模式，回傳是不是新紀錄 */
export function finishEndless(p: Progress, score: number): boolean {
  const record = score > bestNow(p.best);
  if (record) p.best[RULES] = score;
  return record;
}

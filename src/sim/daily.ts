import { Rng } from './rng.ts';
import { SHIP_IDS, type ShipId } from './ships.ts';
import type { World } from './types.ts';
import { createWorld } from './world.ts';

/**
 * 每日挑戰。日期一律用 UTC+8 換日，和玩家所在時區無關。
 * 日子用「從 1970-01-01 起第幾天」的整數表示，換算和比較都不會碰到時區。
 */
const DAY = 86_400_000;
const OFFSET = 8 * 3_600_000;

export const dayAt = (ms: number): number => Math.floor((ms + OFFSET) / DAY);
export const msToNextDay = (ms: number): number => (dayAt(ms) + 1) * DAY - OFFSET - ms;
export const dayText = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);

/** 第一期；更早的日期沒有挑戰 */
export const FIRST_DAY = Date.UTC(2026, 11, 25) / DAY;

/** 解析 YYYY-MM-DD；格式不對、日期不存在、早於第一期都回傳 null */
export function parseDay(text: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const day = Date.parse(`${text}T00:00:00Z`) / DAY;
  if (!Number.isInteger(day) || dayText(day) !== text || day < FIRST_DAY) return null;
  return day;
}

export type DayLink = { day: number; status: 'today' | 'past' } | { day: null; status: 'none' | 'invalid' | 'future' };

/** 讀網址裡的日期。未來的挑戰不能偷玩。 */
export function readDayLink(value: string | null, today: number): DayLink {
  if (value === null) return { day: null, status: 'none' };
  const day = parseDay(value);
  if (day === null) return { day: null, status: 'invalid' };
  if (day > today) return { day: null, status: 'future' };
  return { day, status: day === today ? 'today' : 'past' };
}

/** 日期換成種子（FNV-1a）。改動前綴會讓所有日期的內容都變。 */
export function daySeed(day: number): number {
  let h = 0x811c9dc5;
  for (const c of `recoil-daily-1:${dayText(day)}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

/** 當天固定的船；相鄰兩天不會相同 */
export function dayShip(day: number): ShipId {
  const n = SHIP_IDS.length;
  // 每四天把四艘各排一次，順序由種子決定；換組時若和前一天相同就把頭兩艘對調
  const order = (block: number): ShipId[] => {
    const rng = new Rng(daySeed(block * n));
    const pool = [...SHIP_IDS];
    return Array.from({ length: n }, () => pool.splice(Math.floor(rng.next() * pool.length), 1)[0]!);
  };
  const block = Math.floor(day / n);
  const today = order(block);
  if (today[0] === order(block - 1)[n - 1]) [today[0], today[1]] = [today[1]!, today[0]!];
  return today[day - block * n]!;
}

/** 每日挑戰的場地固定大小，手機直向時把同一個場地轉置顯示 */
export const DAILY_ARENA = { w: 1040, h: 560 };

export const createDailyWorld = (day: number): World =>
  createWorld(daySeed(day), DAILY_ARENA.w, DAILY_ARENA.h, false, { ship: dayShip(day), planned: true });

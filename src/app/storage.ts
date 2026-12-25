import { parseProgress, type Progress } from './progress.ts';

/** localStorage 可能被停用或已滿；讀寫失敗時改用記憶體，遊戲照常。 */
const memory = new Map<string, string>();
const PREFIX = 'recoil.';

export function load(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function save(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // 這次開啟期間仍記在記憶體裡
  }
}

export function loadBest(): number {
  const n = Number(load('best'));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export const loadProgress = (): Progress => parseProgress(load('save'));
export const saveProgress = (p: Progress): void => save('save', JSON.stringify(p));

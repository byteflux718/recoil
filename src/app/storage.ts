import { fromLegacy, newProgress, readProgress, type Progress } from './progress.ts';
import { parseSettings, type Settings } from './settings.ts';

/**
 * 存檔的讀寫，全遊戲只有這裡碰 localStorage。它可能被停用或已滿；讀寫失敗時改用記憶體，遊戲照常。
 *
 * recoil.data 是現在的進度，recoil.settings 是設定。
 * 舊版的 recoil.save、best、plays、muted 只讀不改，永遠留著當備份。
 */
const memory = new Map<string, string>();
const PREFIX = 'recoil.';

function load(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}
/** 有沒有真的寫進瀏覽器 */
function save(key: string, value: string): boolean {
  memory.set(key, value);
  try {
    localStorage.setItem(PREFIX + key, value);
    return true;
  } catch {
    // 這次開啟期間仍記在記憶體裡
    return false;
  }
}

/** 從來沒玩過：任何一版的存檔都沒有 */
export const isNewPlayer = (): boolean => ['data', 'save', 'best', 'plays'].every((k) => load(k) === null);

export function loadProgress(): Progress {
  const text = load('data');
  const legacy = () => fromLegacy(load('save'), load('best'), load('plays'));
  if (text === null) return isNewPlayer() ? newProgress() : legacy();
  const { progress, status, version } = readProgress(text);
  // 之後存檔會蓋掉原本的內容，看不懂或比較新的先另外留一份
  if (status === 'bad' && load('data.bad') === null) save('data.bad', text);
  if (status === 'newer') save(`data.v${version}`, text);
  return status === 'bad' ? legacy() : progress;
}
export const saveProgress = (p: Progress): boolean => save('data', JSON.stringify(p));

export const loadSettings = (): Settings => parseSettings(load('settings'), load('muted'));
export const saveSettings = (s: Settings): boolean => save('settings', JSON.stringify(s));

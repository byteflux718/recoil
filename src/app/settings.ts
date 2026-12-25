/** 玩家的設定。和遊戲進度分開存，備份碼不包含它。 */
export interface Settings {
  version: 1;
  music: boolean;
  musicVolume: number;
  sfx: boolean;
  sfxVolume: number;
  haptics: boolean;
  shake: boolean;
}
export const newSettings = (): Settings => ({ version: 1, music: true, musicVolume: 0.7, sfx: true, sfxVolume: 0.8, haptics: true, shake: true });

/** 逐欄檢查。legacyMuted 是舊版只有一個靜音鈕時存的值，只在還沒有新設定時採用。 */
export function parseSettings(text: string | null, legacyMuted: string | null): Settings {
  const s = newSettings();
  let raw: unknown = null;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    // 壞掉就用預設值
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    if (legacyMuted === '1') s.music = s.sfx = false;
    return s;
  }
  const r = raw as Record<string, unknown>;
  for (const k of ['music', 'sfx', 'haptics', 'shake'] as const) if (typeof r[k] === 'boolean') s[k] = r[k];
  for (const k of ['musicVolume', 'sfxVolume'] as const) {
    const v = r[k];
    if (typeof v === 'number' && v >= 0 && v <= 1) s[k] = v;
  }
  return s;
}

export const isMuted = (s: Settings): boolean => !s.music && !s.sfx;
/** 右上角的靜音鈕：全部關掉；再按一次回到關掉之前的樣子 */
export function toggleMute(s: Settings, before: { music: boolean; sfx: boolean } | null): { music: boolean; sfx: boolean } {
  const { music, sfx } = s;
  const back = before && (before.music || before.sfx) ? before : { music: true, sfx: true };
  Object.assign(s, isMuted(s) ? back : { music: false, sfx: false });
  return { music, sfx };
}

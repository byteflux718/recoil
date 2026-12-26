import { decodeBackup, encodeBackup } from './backup.ts';
import { LEVELS, starCount } from './campaign-data.ts';
import { SHIP_TEXT } from './hangar.ts';
import { Haptics } from './haptics.ts';
import { bestBefore, bestNow, unlockedShips, type Progress } from './progress.ts';
import type { Settings } from './settings.ts';
import { copyText } from './share.ts';
import { phrase } from './text.ts';

const fmt = new Intl.NumberFormat('zh-TW');

/** 一份進度的重點，還原前讓玩家對照 */
export function progressLines(p: Progress): [string, string][] {
  const stars = LEVELS.reduce((n, l) => n + starCount(p.levels[l.id]), 0);
  return [
    ['關卡星數', `${stars} / ${LEVELS.length * 3}`],
    ['無盡最高分', fmt.format(Math.max(bestNow(p.best), ...bestBefore(p.best).map((b) => b.score), 0))],
    ['飛船', unlockedShips(p).map((id) => SHIP_TEXT[id].name).join('、')],
    ['每日挑戰', `${Object.keys(p.days).length} 天`],
    ['總局數', fmt.format(p.games)],
  ];
}

const toggle = (key: keyof Settings, name: string, note: string, more = '') =>
  `<div class="set-row"><div class="set-text"><b id="set-${key}-l">${name}</b><span class="set-note" id="set-${key}-n">${phrase(note)}</span>${more}</div>
    <button type="button" class="switch" role="switch" id="set-${key}" data-key="${key}" aria-labelledby="set-${key}-l" aria-describedby="set-${key}-n"><i></i></button></div>`;
const slider = (key: string, name: string) => `<input type="range" id="set-${key}" data-key="${key}" min="0" max="100" step="5" aria-label="${name}" />`;

export interface SettingsHost {
  settings: Settings;
  /** 有改動：立刻套用並存起來 */
  changed(key: keyof Settings): void;
  progress(): Progress;
  /** 用備份蓋掉現在的進度；false 是瀏覽器不讓存 */
  restore(p: Progress): boolean;
}

/** 設定畫面：聲音、震動、存檔備份。畫面上的東西都在 #settings 裡 */
export class SettingsScreen {
  private root: HTMLElement;
  private host: SettingsHost;
  private found: Progress | null = null;

  constructor(root: HTMLElement, host: SettingsHost) {
    this.root = root;
    this.host = host;
    this.$('set-list').innerHTML =
      toggle('music', '音樂', '', slider('musicVolume', '音樂音量')) +
      toggle('sfx', '音效', '', slider('sfxVolume', '音效音量')) +
      toggle('haptics', '手機震動', Haptics.note) +
      toggle('shake', '畫面震動', '爆炸和重擊時畫面晃一下');
    const haptics = this.$<HTMLButtonElement>('set-haptics');
    if (!Haptics.supported) haptics.setAttribute('aria-disabled', 'true');
    root.addEventListener('click', (e) => this.click(e.target as Element));
    root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      const key = t.dataset.key as 'musicVolume' | 'sfxVolume' | undefined;
      if (!key) return;
      host.settings[key] = Number(t.value) / 100;
      // 拉音量代表想聽到聲音
      const on = key === 'musicVolume' ? 'music' : 'sfx';
      if (host.settings[key] > 0) host.settings[on] = true;
      host.changed(key);
      this.sync();
    });
  }

  private $<T extends HTMLElement>(id: string): T {
    return this.root.querySelector<T>(`#${id}`)!;
  }

  open(): void {
    this.sync();
    this.showPaste(false);
    this.say('');
  }

  /** 畫面跟著設定走；在別的地方按了靜音也要對得上 */
  sync(): void {
    const { settings: s } = this.host;
    for (const b of this.root.querySelectorAll<HTMLElement>('.switch')) {
      const on = s[b.dataset.key as 'music'] && (b.dataset.key !== 'haptics' || Haptics.supported);
      b.setAttribute('aria-checked', String(on));
    }
    for (const r of this.root.querySelectorAll<HTMLInputElement>('input[type=range]')) {
      const v = Math.round(s[r.dataset.key as 'musicVolume'] * 100);
      if (Number(r.value) !== v) r.value = String(v);
      r.style.setProperty('--v', `${v}%`);
      r.classList.toggle('off', !(r.dataset.key === 'musicVolume' ? s.music : s.sfx));
      r.setAttribute('aria-valuetext', `${v}%`);
    }
  }

  private say(text: string, bad = false): void {
    const el = this.$('set-status');
    el.textContent = text;
    el.classList.toggle('bad', bad);
  }

  private showPaste(on: boolean): void {
    this.found = null;
    this.root.classList.toggle('pasting', on);
    this.root.classList.remove('confirming');
    this.$<HTMLTextAreaElement>('set-code').value = '';
    this.$<HTMLTextAreaElement>('set-code').readOnly = false;
  }

  private click(t: Element): void {
    const b = t.closest<HTMLButtonElement>('button');
    if (!b) return;
    const key = b.dataset.key as 'music' | undefined;
    if (key) {
      if (b.getAttribute('aria-disabled') === 'true') return;
      this.host.settings[key] = !this.host.settings[key];
      this.host.changed(key);
      this.sync();
      return;
    }
    if (b.id === 'set-copy') void this.copy();
    else if (b.id === 'set-paste') {
      this.showPaste(true);
      this.say('把備份碼貼到下面的框裡。');
      this.$('set-code').focus();
    } else if (b.id === 'set-check') this.check();
    else if (b.id === 'set-cancel') {
      this.showPaste(false);
      this.say('沒有改動，進度和原本一樣。');
    } else if (b.id === 'set-restore' && this.found) {
      const kept = this.host.restore(this.found);
      this.showPaste(false);
      this.say(kept ? '還原好了。' : '已還原，但這個瀏覽器不讓遊戲存檔，關掉頁面就會不見。', !kept);
    }
  }

  private async copy(): Promise<void> {
    this.showPaste(false);
    const code = encodeBackup(this.host.progress());
    if (await copyText(code)) return this.say('備份碼已複製。貼到記事本或傳給自己收好。');
    // 不能自動複製：把碼放進框裡讓玩家自己選
    this.root.classList.add('pasting');
    const box = this.$<HTMLTextAreaElement>('set-code');
    box.value = code;
    box.readOnly = true;
    box.focus();
    box.select();
    this.say('這個瀏覽器不能自動複製，請自己全選下面的碼複製。', true);
  }

  private check(): void {
    const r = decodeBackup(this.$<HTMLTextAreaElement>('set-code').value);
    if (!r.ok) return this.say(`${r.error}目前的進度沒有改動。`, true);
    this.found = r.progress;
    const now = progressLines(this.host.progress());
    this.$('set-compare').innerHTML = `<tr><td></td><th scope="col">現在</th><th scope="col">備份</th></tr>${progressLines(r.progress)
      .map(([k, v], i) => `<tr><th scope="row">${k}</th><td>${phrase(now[i]![1])}</td><td>${phrase(v)}</td></tr>`).join('')}`;
    this.root.classList.add('confirming');
    this.say('備份碼沒問題。還原會蓋掉現在的進度，不能復原，確定嗎？');
    this.$('set-cancel').focus();
  }
}

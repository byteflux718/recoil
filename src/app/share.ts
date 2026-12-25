import { drawScoreCard, shareText, type RunSummary } from './scorecard.ts';

export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'copy-failed';

/** 準備好圖片和文字，等使用者按下按鈕。全部在本機完成，不上傳。 */
export class ShareCard {
  readonly text: string;
  /** 預覽用；手機可以長按圖片存檔 */
  readonly preview: string;
  readonly file: File;

  constructor(run: RunSummary) {
    this.text = shareText(run);
    this.preview = drawScoreCard(run).toDataURL('image/png');
    // 直接從 data URL 解碼，不必等非同步的 toBlob；系統分享必須緊接在點擊之後
    const bytes = Uint8Array.from(atob(this.preview.slice(this.preview.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    this.file = new File([bytes], `recoil-${run.date ? `${run.date}-` : ''}${run.score}.png`, { type: 'image/png' });
  }

  canShare(): boolean {
    try {
      return typeof navigator.share === 'function' && navigator.canShare({ files: [this.file], text: this.text });
    } catch {
      return false;
    }
  }

  /** 系統分享；使用者取消不算錯誤，其他失敗就改成下載加複製 */
  async share(): Promise<ShareResult> {
    try {
      await navigator.share({ files: [this.file], text: this.text });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
      return this.saveAndCopy();
    }
  }

  saveAndCopy(): Promise<ShareResult> {
    this.download();
    return this.copy();
  }

  private download(): void {
    const url = URL.createObjectURL(this.file);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  private async copy(): Promise<ShareResult> {
    return (await copyText(this.text)) ? 'copied' : 'copy-failed';
  }
}

/** 複製文字；成績和備份碼都用它 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyOldWay(text);
  }
}

/** 從檔案開啟或舊瀏覽器沒有剪貼簿 API */
function copyOldWay(text: string): boolean {
  const t = document.createElement('textarea');
  t.value = text;
  t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px;user-select:text;-webkit-user-select:text';
  document.body.append(t);
  t.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    // 交給呼叫端顯示文字讓使用者自己複製
  }
  t.remove();
  return ok;
}

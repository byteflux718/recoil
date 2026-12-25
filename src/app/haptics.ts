import type { GameEvent } from '../sim/types.ts';

/** 手機震動。只有重擊、受傷、貨艙受傷、擊破頭目這幾個時刻會震，平常開槍和擊殺都不震。 */
const FEEL: Partial<Record<GameEvent['type'], { pattern: number[]; rank: number }>> = {
  heavy: { pattern: [22], rank: 1 },
  bossRage: { pattern: [30, 40, 30], rank: 2 },
  cargoHurt: { pattern: [30, 45, 30], rank: 2 },
  hurt: { pattern: [55], rank: 3 },
  bossDown: { pattern: [40, 50, 40, 50, 110], rank: 4 },
  death: { pattern: [90, 40, 130], rank: 5 },
};
/** 兩次震動至少隔這麼久；更重要的可以插隊 */
const GAP = 180;

export class Haptics {
  on: boolean;
  private last = -1e9;
  private rank = 0;

  constructor(on: boolean) {
    this.on = on;
  }

  /** 有觸控螢幕而且瀏覽器提供震動。電腦版 Chrome 也有這個功能，但不會真的震，所以要一起看觸控 */
  static get supported(): boolean {
    return typeof navigator.vibrate === 'function' && navigator.maxTouchPoints > 0;
  }
  /** 設定畫面的說明 */
  static get note(): string {
    if (Haptics.supported) return '重擊、受傷、貨艙受傷、擊破頭目時震一下';
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    return apple ? 'iPhone 和 iPad 的瀏覽器不支援震動' : '這台裝置或瀏覽器不支援震動';
  }

  consume(events: readonly GameEvent[]): void {
    if (!this.on || !Haptics.supported) return;
    for (const e of events) {
      const f = FEEL[e.type];
      if (f) this.buzz(f.pattern, f.rank);
    }
  }

  buzz(pattern: number[], rank = 1): void {
    if (!this.on || !Haptics.supported) return;
    const now = performance.now();
    if (now - this.last < GAP && rank <= this.rank) return;
    this.last = now;
    this.rank = rank;
    navigator.vibrate(pattern);
  }

  stop(): void {
    if (Haptics.supported) navigator.vibrate(0);
  }
}

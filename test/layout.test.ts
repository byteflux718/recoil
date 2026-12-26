import { describe, expect, it } from 'vitest';
import { levelLayout } from '../src/app/level-layout.ts';
import { phrase } from '../src/app/text.ts';
import { LEVELS } from '../src/sim/campaign.ts';

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
/** 加到主畫面、全螢幕時的瀏海和下緣 */
const NOTCH = { top: 59, right: 0, bottom: 34, left: 0 };
const SIDEWAYS = { top: 0, right: 59, bottom: 21, left: 59 };
const VIEWS = [
  [320, 568, NONE], [360, 640, NONE], [367, 646, NONE], [390, 664, NONE], [390, 844, NONE], [430, 745, NONE], [430, 932, NONE], [390, 844, NOTCH], [430, 932, NOTCH],
  [568, 320, NONE], [664, 390, NONE], [844, 340, NONE], [844, 390, NONE], [932, 430, NONE], [844, 390, SIDEWAYS], [768, 1024, NONE], [1024, 768, NONE], [1440, 900, NONE], [1920, 950, NONE],
] as const;

describe('關卡版面', () => {
  it.each(VIEWS)('%d×%d：場地在畫面裡，資訊有地方放，重擊鈕不碰到終點', (w, h, safe) => {
    for (const touch of [true, false]) {
      for (const l of LEVELS) {
        const f = levelLayout(l, w, h, safe, touch);
        const { field: b } = f;
        expect(b.x).toBeGreaterThanOrEqual(safe.left);
        expect(b.y).toBeGreaterThanOrEqual(safe.top);
        expect(b.x + b.w).toBeLessThanOrEqual(w - safe.right + 0.01);
        expect(b.y + b.h).toBeLessThanOrEqual(h - safe.bottom + 0.01);
        // 比例不變：每個人看到的都是同一張地圖
        expect(b.w / b.h).toBeCloseTo(f.flip ? l.h / l.w : l.w / l.h, 5);
        expect(f.mode === 'strip' ? b.y - safe.top : b.x - safe.left).toBeGreaterThanOrEqual(f.bar);
        expect(f.heavy !== null).toBe(touch && l.heavy);
        if (!f.heavy) continue;
        const { x, y, size, over } = f.heavy;
        expect(size).toBeGreaterThanOrEqual(50);
        expect(x - size / 2).toBeGreaterThanOrEqual(safe.left);
        expect(x + size / 2).toBeLessThanOrEqual(w - safe.right);
        expect(y + size / 2).toBeLessThanOrEqual(h - safe.bottom);
        const inside = x + size / 2 > b.x && x - size / 2 < b.x + b.w && y + size / 2 > b.y && y - size / 2 < b.y + b.h;
        expect(inside).toBe(over);
        const g = l.goal;
        const end = g.kind === 'exit' ? [g.x, g.y] : g.kind === 'escort' ? g.path.at(-1)! : null;
        if (!end) continue;
        const [ex, ey] = f.flip ? [end[1]!, end[0]!] : [end[0]!, end[1]!];
        expect(Math.hypot(b.x + ex * f.scale - x, b.y + ey * f.scale - y)).toBeGreaterThan(size / 2 + 40 * f.scale);
      }
    }
  });

  it('手機直向的場地夠寬', () => {
    const wide = (w: number, h: number) => Math.min(...LEVELS.map((l) => levelLayout(l, w, h, NONE, true).field.w / w));
    expect(wide(367, 646)).toBeGreaterThan(0.88);
    expect(wide(430, 745)).toBeGreaterThan(0.875);
    expect(wide(390, 664)).toBeGreaterThan(0.855);
    expect(wide(390, 844)).toBeGreaterThan(0.97);
  });
});

it('中文在標點後面分成一塊一塊，標點跟著前面的字', () => {
  expect(phrase('按住蓄力，放開才跳一大步。')).toBe('<x-p>按住蓄力，</x-p><x-p>放開才跳一大步。</x-p>');
  expect(phrase('彗星、冰壺')).toBe('<x-p>彗星、</x-p><x-p>冰壺</x-p>');
  expect(phrase('過關')).toBe('<x-p>過關</x-p>');
  expect(phrase('')).toBe('');
});

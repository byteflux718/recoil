import type { CardId } from '../sim/upgrades.ts';
import { P, type G } from './ink.ts';
import { COLOR, FOE, OUT, WHITE } from './palette.ts';

/**
 * 強化圖示：和角色同一套粗描邊，畫在 24×24 的格子裡。
 * 每片是 [路徑, 顏色]；加上數字就是一條那麼粗的線，寫 0 是不描邊的平塗（陰影和小塊顏色）。
 */
type Bit = readonly [d: string, color: string, width?: number];
const { ship: CYAN, shard: GREEN, pop: YELLOW, steel: STEEL } = COLOR;
const SHADE = '#c5cfe6';
const DARK = '#a7a0d0';
const EDGE = 1.5;

const ICONS: Record<CardId, readonly Bit[]> = {
  scatter: [
    ['M9 10L19 2.5L22 5.5L11 12Z', CYAN], ['M11 9.8H22.5V14.2H11Z', CYAN], ['M9 14L19 21.5L22 18.5L11 12Z', CYAN],
    ['M2 7H8.5L12 9.5V14.5L8.5 17H2Z', WHITE], ['M2 13H12V14.5L8.5 17H2Z', SHADE, 0],
  ],
  ricochet: [
    ['M18 1.5H22.5V22.5H18Z', STEEL], ['M3 4.5L16 11.5L7 18', OUT, 6.2], ['M3 4.5L16 11.5L7 18', CYAN, 3],
    ['M2 21.5L4.2 13.8L10.8 20Z', WHITE],
  ],
  tail: [
    ['M7 8L1 12L7 16Z', CYAN], ['M17 8L23 12L17 16Z', CYAN], ['M4 9.8H20V14.2H4Z', STEEL],
    ['M8 5.5H16L18 9V15L16 18.5H8L6 15V9Z', WHITE], ['M6 13.5H18V15L16 18.5H8L6 15Z', SHADE, 0], ['M10.8 5.5H13.2V18.5H10.8Z', '#8c7bff', 0],
  ],
  ram: [
    ['M13.5 1.5C20 4 23 8 23 12C23 16 20 20 13.5 22.5C17 18.5 18 15 18 12C18 9 17 5.5 13.5 1.5Z', YELLOW],
    ['M2 5L9 6.5L16 12L9 17.5L2 19L5 12Z', WHITE], ['M4.8 12.6H15.2L9 17.5L2 19Z', SHADE, 0],
  ],
  trail: [
    ['M13 5.5C9 6 6 2.5 1.5 4.5C5 6 3.5 9 1 12C3.5 15 5 18 1.5 19.5C6 21.5 9 18 13 18.5Z', CYAN],
    ['M12 9C9 9.5 7 10 5 12C7 14 9 14.5 12 15Z', WHITE, 0], ['M23 12L14.5 6.5L10.5 5L12.5 12L10.5 19L14.5 17.5Z', WHITE], ['M12.3 12.7H22L14.5 17.5L10.5 19Z', SHADE, 0],
  ],
  mine: [
    // 四根粗短的樁，不用一整圈尖刺：縮小後會像太陽
    ['M14.6 17.9L18.6 21.8L21.8 18.6L17.9 14.6ZM6.1 14.6L2.2 18.6L5.4 21.8L9.4 17.9ZM9.4 6.1L5.4 2.2L2.2 5.4L6.1 9.4ZM17.9 9.4L21.8 5.4L18.6 2.2L14.6 6.1Z', DARK],
    ['M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z', '#4b6fd6'], ['M7 11.5C8 13.3 9.8 13.3 10.8 11.5M13.2 11.5C14.2 13.3 16 13.3 17 11.5M10.8 15.5H13.2', OUT, 1.5],
  ],
  brake: [
    ['M7.5 1.8H16.5L22.2 7.5V16.5L16.5 22.2H7.5L1.8 16.5V7.5Z', '#f7528f'], ['M1.8 13.5H22.2V16.5L16.5 22.2H7.5L1.8 16.5Z', '#c0306c', 0],
    ['M7.5 7H10.8V17H7.5ZM13.2 7H16.5V17H13.2Z', WHITE],
  ],
  cannon: [
    ['M2 8H16V16H2Z', STEEL], ['M2 5.5H9V18.5H2Z', YELLOW], ['M4 18.5L7 5.5H9V8L6.5 18.5Z', OUT, 0], ['M14 3.8H20.5L22.5 6V18L20.5 20.2H14Z', DARK], ['M14 14H22.5V18L20.5 20.2H14Z', '#7d78ab', 0],
  ],
  seek: [
    ['M8 19.5C15 20.5 18.5 17 18.8 10', OUT, 5.8], ['M8 19.5C15 20.5 18.5 17 18.8 10', '#c9ffe0', 2.6],
    ['M7.5 1.5L12.5 8.5L7.5 16.5L2.5 8.5Z', GREEN], ['M7.5 1.5L12.5 8.5L7.5 16.5Z', '#22b571', 0], ['M19 2.5L23 11.5L18.8 9.6L14.6 11Z', '#c9ffe0'],
  ],
  hull: [
    ['M12 1.5L21 4.8V11.5C21 17 17 20.6 12 22.5C7 20.6 3 17 3 11.5V4.8Z', '#8c7bff'], ['M12 1.5L21 4.8V11.5C21 17 17 20.6 12 22.5Z', '#6a56e0', 0],
    ['M10.3 7H13.7V10.3H17V13.7H13.7V17H10.3V13.7H7V10.3H10.3Z', WHITE],
  ],
  repair: [['M8.5 2.5H15.5V8.5H21.5V15.5H15.5V21.5H8.5V15.5H2.5V8.5H8.5Z', GREEN], ['M2.5 13H21.5V15.5H15.5V21.5H8.5V15.5H2.5Z', '#22b571', 0]],
  shield: [
    ['M1.8 12a10.2 10.2 0 1 0 20.4 0a10.2 10.2 0 1 0 -20.4 0Z', '#bfe9ff'], ['M12 5L16.5 15.5L18 18.5L12 16.5L6 18.5L7.5 15.5Z', WHITE], ['M12 5L16.5 15.5L18 18.5L12 16.5Z', SHADE, 0],
  ],
  bonus: [
    ['M1.8 12a10.2 10.2 0 1 0 20.4 0a10.2 10.2 0 1 0 -20.4 0Z', FOE.gunner[0]], ['M12 5L14.1 9.5L19 10L15.4 13.3L16.4 18.2L12 15.7L7.6 18.2L8.6 13.3L5 10L9.9 9.5Z', WHITE],
  ],
};

/** line 是 cards.ts 裡的線條圖示：新強化還沒畫圖時先用它 */
export function iconSvg(id: CardId, line: string): string {
  const art = ICONS[id]
    ? ICONS[id].map(([d, c, w]) => (w ? `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>` : `<path d="${d}" fill="${c}" stroke="${w === 0 ? 'none' : OUT}" stroke-width="${EDGE * 2}" paint-order="stroke"/>`)).join('')
    : `<path d="${line}"/>`;
  return `<svg viewBox="-1.5 -1.5 27 27" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${art}</svg>`;
}

/** 畫在 24×24 的座標裡 */
export function drawIcon(g: G, id: CardId, line: string): void {
  if (!ICONS[id]) return g.stroke(new Path2D(line));
  for (const [d, c, w] of ICONS[id]) {
    const p = P(d);
    if (w !== 0) {
      g.strokeStyle = w ? c : OUT;
      g.lineWidth = w ?? EDGE * 2;
      g.stroke(p);
    }
    if (w) continue;
    g.fillStyle = c;
    g.fill(p);
  }
}

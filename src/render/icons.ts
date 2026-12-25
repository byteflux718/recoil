import type { CardId } from '../sim/upgrades.ts';
import { flat, Sprite, type Model, type Part } from './bake.ts';
import { sheet } from './noise.ts';

/** 強化圖示：和船同一套材質與打光的小模型，畫在 24×24 的格子裡 */
const WHITE = '#d9e0e8';
const IRON = '#5a6881';
const CYAN = '#22c3e6';
const GREEN = '#3fdc8c';

const beam = (d: string, c = '#7ceeff'): Part => ({ d, c, z: 1, h: 1, w: 1, dome: true, glow: 0.85 });
const iron = (d: string, more: Partial<Part> = {}): Part => ({ d, c: IRON, z: 0, h: 2, w: 1.6, dome: true, gloss: 0.7, ...more });
const white = (d: string, more: Partial<Part> = {}): Part => ({ d, c: WHITE, z: 1, h: 2, w: 1.6, gloss: 0.45, ...more });
const paint = (d: string, c = CYAN): Part => ({ d, c, paint: true });
const fire = (d: string, core: string): Part[] => [{ d, c: '#2f86e6', z: 0, h: 0.6, w: 1, glow: 0.7 }, { d: core, c: '#d9fbff', paint: true, glow: 1 }];
const SHIELD = 'M12 1.5L21 4.8V11.500C21 17 17 20.6 12 22.500C7 20.6 3 17 3 11.500V4.800Z';

const ICONS: Record<CardId, Part[]> = {
  scatter: [
    beam('M11 10.200L21.5 3.200L22.8 5.200L12 11.800Z'), beam('M12.5 10.900H23.200V13.100H12.500Z'), beam('M11 13.800L12 12.200L22.8 18.800L21.5 20.800Z'),
    iron('M1 8H7V16H1Z'), white('M5.5 6.500L11.5 8.500V15.500L5.5 17.500Z'), paint('M7.5 7.200V16.800H9.200V7.700Z'),
  ],
  ricochet: [
    iron('M18.5 1H23V23H18.500Z', { dome: false }), { d: 'M18.5 6H23M18.5 18H23', c: '#232d3f', line: 0.9, z: -0.8 },
    beam('M2 3.200L3.4 1.600L17.5 11L16.5 13Z'), beam('M17.5 11L18 13L8.5 19.500L7.3 17.800Z'), white('M1.5 22L4 14.800L9.8 21.200Z', { c: '#ffffff', glow: 0.3 }),
  ],
  tail: [
    ...fire('M7 9.500L0.5 12L7 14.500Z', 'M6.5 10.900L3 12L6.5 13.100Z'), ...fire('M17 9.500L23.5 12L17 14.500Z', 'M17.5 10.900L21 12L17.5 13.100Z'),
    iron('M5.5 9H18.500V15H5.500Z'), white('M8.5 5.500H15.500L17 8.500V15.500L15.5 18.500H8.500L7 15.500V8.500Z'), paint('M11 5.500H13V18.500H11Z'),
  ],
  ram: [
    { d: 'M15 2.500C20.5 5.5 23 8.5 23 12C23 15.5 20.5 18.5 15 21.5', c: '#d9fbff', line: 1.7, z: 0, glow: 1 }, { d: 'M15 2.500C20.5 5.5 23 8.5 23 12C23 15.5 20.5 18.5 15 21.500L17 12Z', c: '#1c6d8c', z: 0, h: 0.3, w: 1 },
    { d: 'M15 2.500C20.5 5.5 23 8.5 23 12C23 15.5 20.5 18.5 15 21.5', c: '#d9fbff', line: 1.7, z: 0.5, glow: 1 },
    iron('M1.5 8H8V16H1.500Z'), white('M5 4L12.5 5.500L20 12L12.5 18.500L5 20L8 12Z', { h: 3, w: 4 }), paint('M5 4L9 4.800L11.5 12L9 19.200L5 20L8 12Z'),
  ],
  trail: [
    ...fire('M13 7.500C8 7 5 4.5 1 6C4 7.5 2.5 9.5 0.8 12C2.5 14.5 4 16.5 1 18C5 19.5 8 17 13 16.500Z', 'M12.5 9.500C8.5 9 7 10 4.5 12C7 14 8.5 15 12.5 14.500Z'),
    iron('M10 8.500H14V15.500H10Z'), white('M23 12L15 7L11.5 5.500L13.5 12L11.5 18.500L15 17Z', { h: 3, w: 3.5, dome: true }), paint('M13.5 12L11.5 5.500L14 6.500L15.2 12L14 17.500L11.5 18.500Z'),
  ],
  mine: [
    { d: 'M10.5 5L12 0.800L13.5 5ZM10.5 19L12 23.200L13.5 19ZM5 10.500L0.8 12L5 13.500ZM19 10.500L23.2 12L19 13.500ZM5.5 7.800L4 4L7.8 5.500ZM18.5 16.200L20 20L16.2 18.500ZM16.2 5.500L20 4L18.5 7.800ZM7.8 18.500L4 20L5.5 16.200Z', c: '#a5b2c4', z: 0, h: 1.5, w: 1.2, gloss: 0.7 },
    iron('M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z', { h: 6, w: 7.5 }), { d: 'M4 12H20', c: WHITE, line: 2, z: 0 },
    { d: 'M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0Z', c: '#0c1a2a', z: 6 }, { d: 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z', c: '#8ff4ff', z: 6, glow: 1 },
  ],
  brake: [
    iron('M7.5 1.500H16.500L22.5 7.500V16.500L16.5 22.500H7.500L1.5 16.500V7.500Z', { dome: false, w: 2 }), { d: 'M8.4 3.800H15.600L20.2 8.400V15.600L15.6 20.200H8.400L3.8 15.600V8.400Z', c: '#1b8fb0', z: 2, h: 0.8, w: 1, gloss: 0.6 },
    white('M7.5 7H10.800V17H7.500ZM13.2 7H16.500V17H13.200Z', { z: 3 }),
  ],
  cannon: [
    iron('M1 8.500H20V15.500H1Z', { h: 3.5, w: 3.4 }), white('M2 5.500H10.500V18.500H2Z', { z: 2 }), paint('M4 5.500H6V18.500H4Z', '#e8b93a'),
    { d: 'M12 7H14V17H12Z', c: '#9aa8bb', z: 2.5, h: 2, w: 1.5, dome: true, gloss: 0.7 }, { d: 'M16 5.500L17.5 4.500H22L23 5.500V18.500L22 19.500H17.500L16 18.500Z', c: '#8391a8', z: 1.5, h: 3, w: 2, gloss: 0.7 },
    { d: 'M19 4.500V9M21 4.500V9M19 19.500V15M21 19.500V15', c: '#141b28', line: 0.8, z: -1 },
  ],
  seek: [
    { d: 'M7 1.500L11.5 9L7 16.500L2.5 9Z', c: GREEN, z: 0, h: 5, w: 4, gloss: 1, glow: 0.350 }, { d: 'M7 5L9.2 9L7 13L4.8 9Z', c: '#d5ffe7', paint: true, glow: 0.8 },
    { d: 'M8 20.500C15 21.5 19.3 17.5 19.5 11', c: '#8dffc0', line: 2.4, z: 0.5, glow: 0.8 }, { d: 'M8 20.500C15 21.5 19.3 17.5 19.5 11L17 11C16.5 16 13.5 19 8 19.500Z', c: '#2aa968', z: 0, h: 0.8, w: 1, glow: 0.3 },
    white('M20 3.500L23.3 12L19.7 10.500L15.7 11.500Z', { h: 2, w: 2 }),
  ],
  hull: [
    iron(SHIELD, { dome: false }), white('M12 3.800L19 6.300V11.500C19 15.8 16 18.6 12 20.200C8 18.6 5 15.8 5 11.500V6.300Z', { h: 3, w: 4 }),
    { d: 'M10.5 7.500H13.500V10.500H16.500V13.500H13.500V16.500H10.500V13.500H7.500V10.500H10.500Z', c: CYAN, z: 4, h: 1.2, w: 1, gloss: 0.6 },
  ],
  repair: [
    iron('M8 2H16V8H22V16H16V22H8V16H2V8H8Z', { dome: false }), { d: 'M9.8 3.800H14.200V9.800H20.200V14.200H14.200V20.200H9.800V14.200H3.800V9.800H9.800Z', c: GREEN, z: 2, h: 1.8, w: 1.6, gloss: 0.7 },
  ],
  shield: [
    { d: 'M12 1L21.5 6.500V17.500L12 23L2.5 17.500V6.500Z', c: '#1a7ea0', z: 0, h: 5, w: 8, dome: true, gloss: 1, glow: 0.250 }, { d: 'M12 1L21.5 6.500V17.500L12 23L2.5 17.500V6.500Z', c: '#9ff2ff', line: 1.3, z: 0, glow: 0.9 },
    white('M12 6L15.5 14L17.5 17L12 15.500L6.5 17L8.5 14Z', { z: 5 }),
  ],
  bonus: [
    { d: 'M1.5 12a10.5 10.5 0 1 0 21 0a10.5 10.5 0 1 0 -21 0Z', c: '#c98f1f', z: 0, h: 2, w: 2, gloss: 0.7 }, { d: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z', c: '#a8741a', z: 1 },
    { d: 'M12 4.800L14.1 9.500L19.2 10L15.4 13.400L16.5 18.400L12 15.800L7.5 18.400L8.6 13.400L4.8 10L9.9 9.500Z', c: '#ffe08a', z: 1.5, h: 2, w: 2, gloss: 0.7 },
  ],
};

const S = 4.5;
const sprites = new Map<CardId, Sprite>();
const urls = new Map<CardId, string>();
/** 沒有對應的圖就回傳 null，由呼叫的地方改畫線條圖示 */
function sprite(id: CardId): Sprite | null {
  if (!ICONS[id]) return null;
  let p = sprites.get(id);
  if (!p) {
    const model: Model = { box: [-1, -1, 25, 25], parts: ICONS[id], edge: 0.9 };
    sprites.set(id, (p = new Sprite(model, S, 0)));
  }
  return p;
}

const image = (u: string) => `<image href="${u}" x="-1" y="-1" width="26" height="26"/>`;

/** line 是 cards.ts 裡的線條圖示：新強化還沒畫圖時先用它。打光版還沒算好就先給平面版，好了由 warmIcons 換掉 */
export function iconSvg(id: CardId, line: string): string {
  const u = urls.get(id);
  const art = u ? image(u) : ICONS[id] ? `<g data-icon="${id}">${flat(ICONS[id])}</g>` : `<path d="${line}"/>`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${art}</svg>`;
}

/** 畫在 24×24 的座標裡 */
export function drawIcon(ctx: CanvasRenderingContext2D, id: CardId, line: string): void {
  const p = sprite(id);
  if (p) p.blit(ctx, 0);
  else ctx.stroke(new Path2D(line));
}

/** 趁空檔先算一小段，正在顯示的優先；都好了回傳 false */
export function warmIcons(): boolean {
  const left = (Object.keys(ICONS) as CardId[]).filter((k) => !urls.has(k));
  const id = left.find((k) => document.querySelector(`[data-icon="${k}"]`)) ?? left[0];
  if (!id) return false;
  const p = sprite(id)!;
  if (p.warm()) return true;
  const [c, g] = sheet(26 * S, 26 * S);
  g.setTransform(S, 0, 0, S, S, S);
  p.blit(g, 0);
  const u = c.toDataURL();
  urls.set(id, u);
  for (const el of document.querySelectorAll(`[data-icon="${id}"]`)) el.outerHTML = image(u);
  return true;
}

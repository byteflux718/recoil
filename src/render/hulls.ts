import type { ShipId } from '../sim/ships.ts';

/** 船的外形，船頭朝右、原點在船中心。遊戲畫面、選船畫面和成績圖共用。 */
interface Hull {
  /** 槍管：起點、終點、粗細 */
  barrels: { x0: number; x1: number; y: number; w: number }[];
  body: string;
  /** 船身上的細節線 */
  detail: string;
}
export const HULLS: Record<ShipId, Hull> = {
  comet: {
    barrels: [{ x0: 4, x1: 19, y: 0, w: 6 }],
    body: 'M12 0L-8 -15L-13 -6L-7 0L-13 6L-8 15Z', detail: '',
  },
  // 圓盤
  puck: {
    barrels: [{ x0: 8, x1: 20, y: 0, w: 11 }],
    body: 'M14 -6V6L6 14H-6L-14 6V-6L-6 -14H6Z', detail: 'M6 0A6 6 0 1 1 -6 0A6 6 0 1 1 6 0',
  },
  // 前掠翼加兩個噴口
  flare: {
    barrels: [{ x0: 2, x1: 17, y: -7, w: 5 }, { x0: 2, x1: 17, y: 7, w: 5 }],
    body: 'M6 0L11 -15L-3 -10L-15 -4L-10 0L-15 4L-3 10L11 15Z', detail: 'M-6 0H2',
  },
  // 後方厚重、一根長砲
  hammer: {
    barrels: [{ x0: 0, x1: 25, y: 0, w: 9 }],
    body: 'M7 -7V7H-3V16H-15V6L-11 0L-15 -6V-16H-3V-7Z', detail: 'M-9 -11V-7M-9 11V7',
  },
};

const paths = new Map<string, Path2D>();
export function path(d: string): Path2D {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
}

/** 在目前的座標系原點畫一艘船 */
export function drawHull(ctx: CanvasRenderingContext2D, id: ShipId, fill: string, line: string): void {
  const h = HULLS[id];
  ctx.strokeStyle = line;
  for (const b of h.barrels) {
    ctx.lineWidth = b.w;
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y);
    ctx.lineTo(b.x1, b.y);
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  ctx.fill(path(h.body));
  ctx.lineWidth = 2.5;
  ctx.stroke(path(h.body));
  if (h.detail) ctx.stroke(path(h.detail));
}

export function hullSvg(id: ShipId): string {
  const h = HULLS[id];
  const barrels = h.barrels.map((b) => `<path d="M${b.x0} ${b.y}H${b.x1}" stroke-width="${b.w}"/>`).join('');
  return `<svg class="hull-svg" viewBox="-22 -20 52 40" aria-hidden="true">${barrels}<path class="body" d="${h.body}"/><path d="${h.detail}"/></svg>`;
}

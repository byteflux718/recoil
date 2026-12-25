import type { ShipId } from '../sim/ships.ts';
import { FxArt } from './fx-art.ts';
import { SHIP_MODELS, shipStill } from './models.ts';
import { flat } from './bake.ts';
import { sheet } from './noise.ts';

const paths = new Map<string, Path2D>();
export function path(d: string): Path2D {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
}

/** 在目前的座標系原點畫一艘完整的船。rot 只決定光從哪邊來，要和外面的旋轉一致；s 是一單位幾像素 */
export function drawHull(ctx: CanvasRenderingContext2D, id: ShipId, s: number, rot = 0): void {
  for (const part of shipStill(id, s, rot)) part.blit(ctx, 0);
}

/** 砲口和反衝噴口正在噴火的樣子，畫在船身下面 */
export function drawJets(ctx: CanvasRenderingContext2D, id: ShipId, s: number): void {
  const m = SHIP_MODELS[id];
  const p = new FxArt(s).stamp(id === 'flare' ? 'torch' : 'jet');
  const jet = (x: number, y: number, rot: number, k: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(k, k);
    ctx.drawImage(p.c, p.x, p.y, p.w, p.h);
    ctx.restore();
  };
  for (const [x, y] of m.muzzle) jet(x - 4, y, 0, m.muzzle.length > 1 ? 0.4 : 0.55);
  for (const [x, y, a] of m.vents) jet(x, y, a, 0.32);
}

const urls = new Map<ShipId, string>();
const queue: ShipId[] = [];
const S = 4;

/** 每次只做一點，標題才能馬上出現；選船頁一次要好幾艘，就做久一點。做好了再補進頁面 */
function work(): void {
  const until = performance.now() + (queue.length > 2 ? 30 : 14);
  while (queue.length > 0 && performance.now() < until) {
    const id = queue[0]!;
    if (shipStill(id, S).some((part) => part.warm())) continue;
    const [c, g] = sheet(56 * S, 44 * S);
    g.setTransform(S, 0, 0, S, 23 * S, 22 * S);
    drawHull(g, id, S);
    const url = c.toDataURL();
    urls.set(id, url);
    queue.shift();
    for (const el of document.querySelectorAll(`[data-hull="${id}"]`)) el.outerHTML = image(url);
  }
  if (queue.length > 0) setTimeout(work, 4);
}

const image = (url: string) => `<image href="${url}" x="-23" y="-22" width="56" height="44"/>`;

/** 介面用的船圖。外層仍是 svg，大小由樣式決定 */
export function hullSvg(id: ShipId): string {
  const url = urls.get(id);
  if (!url && !queue.includes(id) && queue.push(id) === 1) setTimeout(work);
  const m = SHIP_MODELS[id];
  const art = url ? image(url) : `<g data-hull="${id}">${flat([...m.gun, ...m.hull])}</g>`;
  return `<svg class="hull-svg" viewBox="-23 -22 56 44" aria-hidden="true">${art}</svg>`;
}

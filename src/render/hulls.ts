import type { ShipId } from '../sim/ships.ts';
import { drawFlame, drawShipArt, SHIPS } from './cast.ts';
import { at, sheet, type G } from './ink.ts';

/** 在目前的座標系原點畫一艘完整的船，朝右；fire 是正在開火 */
export function drawHull(g: G, id: ShipId, fire = false): void {
  const s = SHIPS[id];
  if (fire) {
    for (const [x, y, a] of s.vents) at(g, x, y, a, 0.5, () => drawFlame(g, 1));
    for (const [x, y] of s.muzzle) at(g, x - 2, y, 0, s.flame, () => drawFlame(g, 0));
  }
  s.gun(g);
  drawShipArt(g, id, 0, fire ? 'fire' : 'calm');
}

const S = 5;
const urls = new Map<ShipId, string>();
/** 介面用的船圖。外層是 svg，大小由樣式決定 */
export function hullSvg(id: ShipId): string {
  let url = urls.get(id);
  if (!url) {
    const [c, g] = sheet(66 * S, 56 * S);
    g.setTransform(S, 0, 0, S, 27 * S, 28 * S);
    drawHull(g, id);
    urls.set(id, (url = c.toDataURL()));
  }
  return `<svg class="hull-svg" viewBox="-27 -28 66 56" aria-hidden="true"><image href="${url}" x="-27" y="-28" width="66" height="56"/></svg>`;
}

import { hullSvg } from '../render/hulls.ts';
import { SHIP_IDS, type ShipId } from '../sim/ships.ts';
import { UNLOCK, unlocked, type Progress } from './progress.ts';

/** 每艘船的名字、操作方式和開局提示 */
export const SHIP_TEXT: Record<ShipId, { name: string; how: string; hint: string }> = {
  comet: { name: '彗星', how: '連射推進，又穩又好控制', hint: '' },
  puck: { name: '冰壺', how: '重彈一推滑很遠，撞牆原速彈回', hint: '冰壺不會自己停，往滑行方向開槍才能煞車' },
  flare: { name: '火舌', how: '近距離噴射，推力綿密，噴太久會過熱', hint: '火舌射程短、要靠近打；外圈轉滿就會過熱' },
  hammer: { name: '重錘', how: '按住蓄力，放開才射，一發轟飛自己', hint: '按住蓄力，放開才會開砲' },
};

/** 選船畫面的四張卡。內容全部來自固定文字和數字。 */
export function shipsHtml(p: Progress): string {
  return SHIP_IDS.map((id, i) => {
    const t = SHIP_TEXT[id];
    const u = UNLOCK[id];
    const open = unlocked(p, id);
    const have = Math.min(u.need, u.have(p));
    const status = !open
      ? `<span class="lock">${u.text}<i>${have} / ${u.need}</i></span>`
      : `<span class="state">${id === p.ship ? '使用中' : '換這艘'}</span>`;
    return `<button type="button" class="ship-card${open ? '' : ' locked'}" data-ship="${id}" aria-pressed="${id === p.ship}" aria-disabled="${!open}">
      ${hullSvg(id)}<span class="ship-text"><b>${t.name}</b><span class="how">${t.how}</span>${status}</span>
      <kbd class="mouse-only">${i + 1}</kbd></button>`;
  }).join('');
}

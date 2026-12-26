import { hullSvg } from '../render/hulls.ts';
import { SHIP_IDS, type ShipId } from '../sim/ships.ts';
import { UNLOCK, unlocked, type Progress } from './progress.ts';
import { phrase } from './text.ts';

/** 每艘船的名字、操作方式和開局提示 */
export const SHIP_TEXT: Record<ShipId, { name: string; how: string; hint: string }> = {
  comet: { name: '彗星', how: '平穩加速，放手就慢慢停', hint: '' },
  puck: { name: '冰壺', how: '一推就一直滑，朝滑行方向開一槍就煞住', hint: '冰壺會一直滑，朝滑行方向開一槍就煞住' },
  flare: { name: '火舌', how: '噴就走、放就停，射程短，噴太久會過熱', hint: '噴就走、放就停，外圈轉滿會過熱' },
  hammer: { name: '重錘', how: '按住蓄力，放開才跳一大步，震開身邊敵人', hint: '按住蓄力、放開才跳，輕點只跳一小步' },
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
      ${hullSvg(id)}<span class="ship-text"><b>${t.name}</b><span class="how">${phrase(t.how)}</span>${status}</span>
      <kbd class="mouse-only">${i + 1}</kbd></button>`;
  }).join('');
}

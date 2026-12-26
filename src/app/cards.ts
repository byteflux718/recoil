import { iconSvg } from '../render/icons.ts';
import type { ShipId } from '../sim/ships.ts';
import { MAX_LEVEL, isUpgrade, type CardId, type UpgradeId, type Upgrades } from '../sim/upgrades.ts';
import { phrase } from './text.ts';

interface CardText {
  name: string;
  gain: string;
  cost: string;
  /** 24×24 的線條圖示；render/icons.ts 還沒畫好圖的強化才會用到 */
  icon: string;
}

export const CARDS: Record<CardId, CardText> = {
  scatter: { name: '散彈', gain: '一次射出三發，推力更猛', cost: '射得慢、射程短，更難控制', icon: 'M4 12h5M11 12h9M10 9l9-5M10 15l9 5' },
  ricochet: { name: '反彈彈', gain: '子彈碰到牆會彈回來，威力減半', cost: '彈回來打到自己，會再推你一把', icon: 'M4 5l14 7L7 20M7 20l1-5M7 20l5-1M21 3v18' },
  tail: { name: '雙向砲', gain: '同時往後開一槍', cost: '前後抵消，推力只剩一半', icon: 'M12 9v6M9 12H2M5 9l-3 3 3 3M15 12h7M19 9l3 3-3 3' },
  ram: { name: '衝撞裝甲', gain: '飛得夠快時，撞誰誰受傷', cost: '速度不夠，受傷的還是你', icon: 'M3 8h6M2 12h7M3 16h6M12 5l8 7-8 7z' },
  trail: { name: '尾焰', gain: '高速飛過的路線會燒傷敵人', cost: '得把敵人甩在身後', icon: 'M21 12l-7-4v8zM11 12c-3-4-4 3-8-1 2 6 5 2 8 1z' },
  mine: { name: '脫身地雷', gain: '放重擊時在原地留下地雷', cost: '爆炸也會推你，重擊冷卻變長', icon: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 3v4M12 17v4M3 12h4M17 12h4' },
  brake: { name: '急煞', gain: '停止開火就立刻煞車', cost: '不能再靠慣性滑行', icon: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 8v8M15 8v8' },
  cannon: { name: '重砲', gain: '單發威力三倍，還會貫穿', cost: '射得慢，每一發都把你彈飛', icon: 'M3 9h11v6H3zM14 7h4v10h-4zM21 12h1' },
  seek: { name: '碎片回擊', gain: '撿到碎片就射出追蹤彈', cost: '吸引範圍變小，要自己飛去撿', icon: 'M8 3l4 6-4 6-4-6zM11 19c5 1 8-2 8-7M16 14l3-3 3 3' },
  hull: { name: '加固船殼', gain: '血量上限加一格，並補滿那格', cost: '船變重，推力變小', icon: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM12 8v7M8.5 11.5h7' },
  repair: { name: '緊急修補', gain: '修復兩格血量', cost: '強化已全部疊滿', icon: 'M12 5v14M5 12h14' },
  shield: { name: '護盾', gain: '接下來六秒不會受傷', cost: '強化已全部疊滿', icon: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z' },
  bonus: { name: '獎金', gain: '立刻加分，等級越高加越多', cost: '強化已全部疊滿', icon: 'M12 3l3 6 6 1-4.5 4 1 7-5.5-3-5.5 3 1-7L3 10l6-1z' },
};

/** 重錘放開才射擊，急煞改成蓄滿後按著才作用 */
const WIND_BRAKE: CardText = { ...CARDS.brake, gain: '蓄滿後繼續按住，船會煞車', cost: '不能蓄著力滑行' };

const icon = (id: CardId) => iconSvg(id, CARDS[id].icon);

/** 三張卡的 HTML。內容全部來自上面的固定文字。 */
export function cardsHtml(offer: CardId[], have: Upgrades, ship: ShipId): string {
  return offer
    .map((id, i) => {
      const c = ship === 'hammer' && id === 'brake' ? WIND_BRAKE : CARDS[id];
      const level = isUpgrade(id) && have[id] > 0 ? `<em>第 ${have[id] + 1} 級</em>` : '';
      return `<button type="button" class="card" data-i="${i}">
        <span class="card-icon">${icon(id)}</span>
        <span class="card-text"><b>${phrase(c.name)}${level}</b><span class="gain">${phrase(c.gain)}</span><span class="cost">${phrase(c.cost)}</span></span>
        <kbd class="mouse-only">${i + 1}</kbd></button>`;
    })
    .join('');
}

/** 目前擁有的強化：圖示加等級點 */
export function buildHtml(u: Upgrades, withNames = false): string {
  return (Object.keys(MAX_LEVEL) as UpgradeId[])
    .filter((id) => u[id] > 0)
    .map((id) => {
      const level = u[id] > 1 ? `<sub>${u[id]}</sub>` : '';
      return `<span class="chip" title="${CARDS[id].name}">${icon(id)}${withNames ? CARDS[id].name : ''}${level}</span>`;
    })
    .join('');
}

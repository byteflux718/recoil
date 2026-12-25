import { drawHull } from '../render/hulls.ts';
import { drawIcon } from '../render/icons.ts';
import { fill, line, pill, puffy } from '../render/ink.ts';
import { COLOR, FOE, OUT, WHITE } from '../render/palette.ts';
import { postcard, sceneFor } from '../render/scenery.ts';
import type { ShipId } from '../sim/ships.ts';
import { UPGRADE_IDS, type Upgrades } from '../sim/upgrades.ts';
import { RULES } from './campaign-data.ts';
import { CARDS } from './cards.ts';
import { SHIP_TEXT } from './hangar.ts';

/** 一局結束後要分享的內容 */
export interface RunSummary {
  score: number;
  wave: number;
  combo: number;
  bosses: number;
  upgrades: Upgrades;
  ship: ShipId;
  /** 每日挑戰的日期；一般模式是 null */
  date: string | null;
  device: string;
}

/** 不同版本的分數不能互相比，分享出去的都要寫 */
export const RULES_TEXT = `第 ${RULES} 版規則`;
export const SITE = 'https://byteflux718.github.io/recoil/';
export const runLink = (r: RunSummary): string => (r.date ? `${SITE}#daily=${r.date}` : SITE);
export const num = (n: number): string => new Intl.NumberFormat('zh-TW').format(n);

export function shareText(r: RunSummary): string {
  const boss = r.bosses > 0 ? `，打倒頭目 ${r.bosses} 次` : '';
  return [
    `${r.date ? `後座力｜每日挑戰 ${r.date}` : '後座力'}（${RULES_TEXT}）`,
    `${num(r.score)} 分，第 ${r.wave} 波，最高連擊 ${r.combo}${boss}`,
    `${r.date ? '同一天的挑戰，換你試試' : '換你試試'}：${runLink(r)}`,
  ].join('\n');
}

const SIZE = 1080;
const FONT = '"PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", system-ui, sans-serif';

/** 1080×1080 的成績圖。字都很大，聊天軟體的縮圖裡也讀得到分數。 */
export function drawScoreCard(r: RunSummary): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d')!;
  /** 有墨線的字，o 是線寬；太寬就縮小 */
  const text = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', o = size * 0.13, maxW = 940, weight = 900) => {
    c.textAlign = align;
    c.font = `${weight} ${size}px ${FONT}`;
    const w = c.measureText(s).width;
    if (w > maxW) c.font = `${weight} ${Math.floor((size * maxW) / w)}px ${FONT}`;
    if (o > 0) {
      c.strokeStyle = OUT;
      c.lineWidth = o * 2;
      c.strokeText(s, x, y);
    }
    c.fillStyle = color;
    c.fillText(s, x, y);
  };
  const tilt = (x: number, y: number, a: number, draw: () => void) => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    draw();
    c.restore();
  };
  /** 粗墨線的圓角板，下緣一道硬邊陰影 */
  const plate = (x: number, y: number, w: number, h: number, r: number, color: string, low: string) => {
    const p = pill(x, y, w, h, r);
    line(c, p, OUT, 20);
    fill(c, p, low);
    fill(c, pill(x, y, w, h - 12, r), color);
  };

  c.lineJoin = c.lineCap = 'round';
  c.textBaseline = 'alphabetic';
  c.drawImage(postcard(SIZE, sceneFor(r.wave)), 0, 0);

  // 分數後面的大雲朵
  const cloud = new Path2D();
  cloud.addPath(puffy(19, 384, 92, 56, 11), new DOMMatrix().translate(SIZE / 2, 318));
  line(c, cloud, OUT, 56);
  line(c, cloud, COLOR.pop, 30);
  fill(c, cloud, '#6a56e0');

  // 場地邊框
  const frame = pill(24, 24, SIZE - 48, SIZE - 48, 44);
  const outside = new Path2D();
  outside.rect(0, 0, SIZE, SIZE);
  outside.addPath(frame);
  c.fillStyle = OUT;
  c.fill(outside, 'evenodd');
  line(c, frame, OUT, 30);
  line(c, frame, COLOR.pop, 10);

  // 標題列：三個字和開始畫面一樣歪
  [...'後座力'].forEach((ch, i) => tilt(110 + i * 92, 112, [-0.12, 0.07, -0.05][i]!, () => text(ch, 0, 34, 94, i === 2 ? COLOR.ship : COLOR.pop, 'center', 11)));
  if (r.date) {
    text('每日挑戰', SIZE - 62, 100, 46, COLOR.shard, 'right');
    text(r.date, SIZE - 62, 154, 46, WHITE, 'right');
  } else text('一般模式', SIZE - 62, 130, 46, WHITE, 'right');

  tilt(SIZE / 2, 312, -0.035, () => text(num(r.score), 0, 80, 230, WHITE, 'center', 17, 800));

  // 船正在開火，往左下衝
  tilt(206, 596, -0.42, () => {
    c.scale(5.2, 5.2);
    drawHull(c, r.ship, true);
  });
  text(SHIP_TEXT[r.ship].name, 196, 792, 52, WHITE, 'center');

  // 三個數字
  plate(420, 536, 600, 208, 36, '#40339a', '#31277a');
  const stat = (x: number, value: string, label: string, color: string) => {
    text(value, x, 656, 118, color, 'center', 11, 176);
    text(label, x, 716, 40, WHITE, 'center', 5);
  };
  stat(522, String(r.wave), '到達波數', COLOR.pop);
  stat(720, String(r.combo), '最高連擊', COLOR.shard);
  stat(918, String(r.bosses), '打倒頭目', r.bosses > 0 ? FOE.boss[0] : '#b9aef0');

  // 強化
  const have = UPGRADE_IDS.filter((id) => r.upgrades[id] > 0);
  const gap = 98;
  const x0 = SIZE / 2 - ((have.length - 1) * gap) / 2;
  have.forEach((id, i) => {
    const x = x0 + i * gap;
    plate(x - 41, 822, 82, 82, 18, '#6a56e0', '#4f3dbb');
    c.save();
    c.translate(x - 34, 827);
    c.scale(2.85, 2.85);
    c.strokeStyle = WHITE;
    c.lineWidth = 2.1;
    drawIcon(c, id, CARDS[id].icon);
    c.restore();
    if (r.upgrades[id] > 1) text(String(r.upgrades[id]), x + 34, 914, 42, COLOR.shard, 'center', 7);
  });
  if (have.length === 0) text('還沒拿到強化', SIZE / 2, 878, 42, WHITE, 'center');

  text(SITE.replace('https://', '').replace(/\/$/, ''), 62, 1006, 42, COLOR.ship, 'left', 6);
  text(`${r.device}・${RULES_TEXT}`, SIZE - 62, 1006, 34, WHITE, 'right', 6, 420);
  return canvas;
}

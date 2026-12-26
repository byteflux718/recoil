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
  /** 每日挑戰的日期；無盡模式是 null */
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
    `後座力｜${r.date ? `每日挑戰 ${r.date}` : '無盡模式'}（${RULES_TEXT}）`,
    `${num(r.score)} 分，第 ${r.wave} 波，最高連擊 ${r.combo}${boss}`,
    `${r.date ? '同一天的挑戰，換你試試' : '換你試試'}：${runLink(r)}`,
  ].join('\n');
}

/** 4:5 的直式：聊天軟體和社群的預覽都不會裁到 */
export const CARD = { w: 1080, h: 1350 };
const FONT = '"PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", system-ui, sans-serif';

/**
 * 成績圖。由上往下只有五段，段和段之間都留白、互不相疊：
 * 名稱和模式、分數、飛船、三個數字、網址。強化和規則版本縮到最小，放在最不搶眼的地方。
 */
export function drawScoreCard(r: RunSummary): HTMLCanvasElement {
  const { w: W, h: H } = CARD;
  const M = 92;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  /** 有墨線的字，o 是線寬；太寬就縮小 */
  const text = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', o = size * 0.13, maxW = W - M * 2, weight = 900) => {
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

  c.lineJoin = c.lineCap = 'round';
  c.textBaseline = 'alphabetic';
  c.drawImage(postcard(W, sceneFor(r.wave), H), 0, 0);
  // 背景壓暗，字才讀得清楚
  c.fillStyle = OUT;
  c.globalAlpha = 0.28;
  c.fillRect(0, 0, W, H);
  c.globalAlpha = 1;

  // 邊框
  const frame = pill(26, 26, W - 52, H - 52, 48);
  const outside = new Path2D();
  outside.rect(0, 0, W, H);
  outside.addPath(frame);
  c.fillStyle = OUT;
  c.fill(outside, 'evenodd');
  line(c, frame, OUT, 22);
  line(c, frame, COLOR.pop, 8);

  // 名稱和模式：三個字和開始畫面一樣歪
  [...'後座力'].forEach((ch, i) => tilt(M + 34 + i * 70, 132, [-0.12, 0.07, -0.05][i]!, () => text(ch, 0, 25, 70, i === 2 ? COLOR.ship : COLOR.pop, 'center', 8)));
  if (r.date) {
    text('每日挑戰', W - M, 128, 38, COLOR.shard, 'right', 5);
    text(r.date, W - M, 176, 34, WHITE, 'right', 5, 400, 700);
  } else text('無盡模式', W - M, 148, 38, WHITE, 'right', 5);

  // 分數和後面的雲朵。雲朵跟著分數變寬，字的四周都留得到邊
  const score = num(r.score);
  const size = 156;
  c.font = `800 ${size}px ${FONT}`;
  const wide = Math.min(620, c.measureText(score).width);
  const cloud = new Path2D();
  cloud.addPath(puffy(17, wide / 2 + 66, 84, 44, 11), new DOMMatrix().translate(W / 2, 372));
  line(c, cloud, OUT, 40);
  line(c, cloud, COLOR.pop, 22);
  fill(c, cloud, '#6a56e0');
  tilt(W / 2, 372, -0.03, () => text(score, 0, size * 0.36, size, WHITE, 'center', 13, 620, 800));

  // 船正在開火，往左下衝
  tilt(W / 2 - 24, 706, -0.42, () => {
    c.scale(4.7, 4.7);
    drawHull(c, r.ship, true);
  });
  text(SHIP_TEXT[r.ship].name, W / 2, 896, 40, WHITE, 'center', 6);

  // 三個數字
  const panel = pill(M, 950, W - M * 2, 172, 34);
  line(c, panel, OUT, 16);
  fill(c, panel, '#31277a');
  fill(c, pill(M, 950, W - M * 2, 162, 34), '#40339a');
  const stat = (i: number, value: string, label: string, color: string) => {
    const x = W / 2 + (i - 1) * 290;
    text(value, x, 1040, 78, color, 'center', 8, 240);
    text(label, x, 1090, 32, WHITE, 'center', 0, 240, 700);
  };
  stat(0, num(r.wave), '到達波數', COLOR.pop);
  stat(1, num(r.combo), '最高連擊', COLOR.shard);
  stat(2, num(r.bosses), '打倒頭目', r.bosses > 0 ? FOE.boss[0] : '#b9aef0');

  // 強化：一排小圖示，不寫字
  const have = UPGRADE_IDS.filter((id) => r.upgrades[id] > 0);
  const gap = 62;
  have.forEach((id, i) => {
    c.save();
    c.translate(W / 2 + (i - (have.length - 1) / 2) * gap - 21, 1156);
    c.scale(1.75, 1.75);
    c.strokeStyle = WHITE;
    c.lineWidth = 2.1;
    drawIcon(c, id, CARDS[id].icon);
    c.restore();
  });

  text(SITE.replace('https://', '').replace(/\/$/, ''), M, 1272, 36, COLOR.ship, 'left', 5, 560, 800);
  text(`${r.device}・${RULES_TEXT}`, W - M, 1270, 24, '#cdc4f2', 'right', 3, 320, 600);
  return canvas;
}

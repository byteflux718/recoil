import { drawHull, drawJets } from '../render/hulls.ts';
import { drawIcon } from '../render/icons.ts';
import { COLOR, ENEMY_COLOR } from '../render/palette.ts';
import { postcard } from '../render/space.ts';
import type { ShipId } from '../sim/ships.ts';
import { UPGRADE_IDS, type Upgrades } from '../sim/upgrades.ts';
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

export const SITE = 'https://byteflux718.github.io/recoil/';
export const runLink = (r: RunSummary): string => (r.date ? `${SITE}#daily=${r.date}` : SITE);
export const num = (n: number): string => new Intl.NumberFormat('zh-TW').format(n);

export function shareText(r: RunSummary): string {
  const boss = r.bosses > 0 ? `，打倒頭目 ${r.bosses} 次` : '';
  return [
    r.date ? `後座力｜每日挑戰 ${r.date}` : '後座力',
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
  const text = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 800, maxW = 960) => {
    c.textAlign = align;
    c.fillStyle = color;
    c.font = `${weight} ${size}px ${FONT}`;
    const w = c.measureText(s).width;
    if (w > maxW) c.font = `${weight} ${Math.floor((size * maxW) / w)}px ${FONT}`;
    c.fillText(s, x, y);
  };
  // 字浮在背景上：下方一道深色厚邊，不用光暈
  const raised = (depth: number, draw: () => void) => {
    c.save();
    c.shadowColor = '#02040a';
    c.shadowOffsetY = depth;
    c.shadowBlur = depth * 0.6;
    draw();
    c.restore();
  };
  /** 和遊戲裡一樣的切角金屬板 */
  const plate = (x: number, y: number, w: number, h: number, cut: number, fill: string, line: string) => {
    c.beginPath();
    c.moveTo(x + cut, y);
    c.lineTo(x + w, y);
    c.lineTo(x + w, y + h - cut);
    c.lineTo(x + w - cut, y + h);
    c.lineTo(x, y + h);
    c.lineTo(x, y + cut);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = line;
    c.lineWidth = 3;
    c.stroke();
  };

  c.drawImage(postcard(SIZE, r.wave), 0, 0);
  // 場地邊框和護角
  c.strokeStyle = COLOR.rail;
  c.lineWidth = 20;
  c.strokeRect(14, 14, SIZE - 28, SIZE - 28);
  c.strokeStyle = COLOR.railLight;
  c.lineWidth = 4;
  c.strokeRect(26, 26, SIZE - 52, SIZE - 52);
  c.strokeStyle = '#d3dce6';
  c.lineWidth = 14;
  c.beginPath();
  for (const [x, y, dx, dy] of [[15, 15, 1, 1], [SIZE - 15, 15, -1, 1], [SIZE - 15, SIZE - 15, -1, -1], [15, SIZE - 15, 1, -1]] as const) {
    c.moveTo(x + dx * 96, y);
    c.lineTo(x, y);
    c.lineTo(x, y + dy * 96);
  }
  c.stroke();

  // 標題列
  c.textBaseline = 'alphabetic';
  raised(7, () => text('後座力', 60, 142, 92, COLOR.text, 'left', 900));
  if (r.date) {
    text('每日挑戰', SIZE - 60, 98, 46, COLOR.shard, 'right');
    text(r.date, SIZE - 60, 152, 46, COLOR.text, 'right');
  } else text('一般模式', SIZE - 60, 134, 46, '#b9c8ea', 'right');

  // 分數
  raised(14, () => text(num(r.score), SIZE / 2, 402, 262, '#f6f9fc', 'center', 900, 950));

  // 船
  c.save();
  c.translate(205, 600);
  c.rotate(-0.42);
  c.scale(5.4, 5.4);
  drawJets(c, r.ship, 5.4);
  drawHull(c, r.ship, 5.4, -0.42);
  c.restore();
  text(SHIP_TEXT[r.ship].name, 225, 752, 50, COLOR.text, 'center');

  // 三個數字
  plate(392, 508, 650, 214, 26, '#0a1120d0', '#3b4b66');
  const stat = (x: number, value: string, label: string, color: string) => {
    text(value, x, 632, 124, color, 'center', 900, 210);
    text(label, x, 700, 42, '#b9c8ea', 'center', 700);
  };
  stat(500, String(r.wave), '到達波數', COLOR.text);
  stat(720, String(r.combo), '最高連擊', COLOR.shard);
  stat(935, String(r.bosses), '打倒頭目', r.bosses > 0 ? ENEMY_COLOR.boss : '#8496c4');

  // 強化
  const have = UPGRADE_IDS.filter((id) => r.upgrades[id] > 0);
  const cell = 92;
  const x0 = SIZE / 2 - ((have.length - 1) * (cell + 6)) / 2;
  have.forEach((id, i) => {
    const x = x0 + i * (cell + 6);
    plate(x - cell / 2, 806, cell, cell, 14, '#131d2f', '#3b4b66');
    c.save();
    c.translate(x - 36, 816);
    c.scale(3, 3);
    c.strokeStyle = COLOR.text;
    c.lineWidth = 2.1;
    c.lineJoin = c.lineCap = 'round';
    drawIcon(c, id, CARDS[id].icon);
    c.restore();
    if (r.upgrades[id] > 1) {
      c.fillStyle = COLOR.shard;
      c.beginPath();
      c.arc(x + cell / 2 - 10, 806 + cell - 8, 20, 0, 7);
      c.fill();
      text(String(r.upgrades[id]), x + cell / 2 - 10, 806 + cell + 4, 32, '#04222a', 'center', 900);
    }
  });
  if (have.length === 0) text('還沒拿到強化', SIZE / 2, 868, 42, '#8496c4', 'center', 700);

  text(SITE.replace('https://', '').replace(/\/$/, ''), 60, 1012, 42, '#8fe9f7', 'left', 700);
  text(r.device, SIZE - 60, 1012, 42, '#b9c8ea', 'right', 700);
  return canvas;
}

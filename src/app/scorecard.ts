import { drawHull, path } from '../render/hulls.ts';
import { COLOR, ENEMY_COLOR } from '../render/palette.ts';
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
  const glow = (color: string, blur: number, draw: () => void) => {
    c.save();
    c.shadowColor = color;
    c.shadowBlur = blur;
    draw();
    c.restore();
  };

  c.fillStyle = COLOR.bg;
  c.fillRect(0, 0, SIZE, SIZE);
  // 背景網格從船的位置往外凹，像剛開過一砲
  c.strokeStyle = '#1b2852';
  c.lineWidth = 2.5;
  const bend = (x: number, y: number): [number, number] => {
    const dx = x - 235;
    const dy = y - 610;
    const k = 46 * Math.exp(-Math.hypot(dx, dy) / 170);
    const d = Math.hypot(dx, dy) || 1;
    return [x + (dx / d) * k, y + (dy / d) * k];
  };
  c.beginPath();
  for (let a = 0; a <= SIZE; a += 90) {
    for (let b = 0; b <= SIZE; b += 18) {
      c[b === 0 ? 'moveTo' : 'lineTo'](...bend(a, b));
    }
    for (let b = 0; b <= SIZE; b += 18) {
      c[b === 0 ? 'moveTo' : 'lineTo'](...bend(b, a));
    }
  }
  c.stroke();
  glow('#3d6bff', 30, () => {
    c.strokeStyle = '#5b83ff';
    c.lineWidth = 7;
    c.strokeRect(20, 20, SIZE - 40, SIZE - 40);
  });

  // 標題列
  c.textBaseline = 'alphabetic';
  glow(COLOR.ship, 26, () => text('後座力', 60, 142, 92, COLOR.text, 'left', 900));
  if (r.date) {
    text('每日挑戰', SIZE - 60, 98, 46, COLOR.shard, 'right');
    text(r.date, SIZE - 60, 152, 46, COLOR.text, 'right');
  } else text('一般模式', SIZE - 60, 134, 46, '#b9c8ea', 'right');

  // 分數
  glow(COLOR.ship, 44, () => text(num(r.score), SIZE / 2, 402, 262, '#ffffff', 'center', 900, 950));

  // 船
  c.save();
  c.translate(225, 588);
  c.rotate(-0.42);
  c.scale(5.4, 5.4);
  c.lineJoin = 'round';
  glow(COLOR.ship, 60, () => drawHull(c, r.ship, COLOR.ship, '#ffffff'));
  c.restore();
  text(SHIP_TEXT[r.ship].name, 225, 752, 50, COLOR.text, 'center');

  // 三個數字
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
    c.fillStyle = '#17224a';
    c.beginPath();
    c.roundRect(x - cell / 2, 806, cell, cell, 16);
    c.fill();
    c.save();
    c.translate(x - 32, 820);
    c.scale(64 / 24, 64 / 24);
    c.strokeStyle = COLOR.text;
    c.lineWidth = 2.1;
    c.lineJoin = c.lineCap = 'round';
    c.stroke(path(CARDS[id].icon));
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

  text(SITE.replace('https://', '').replace(/\/$/, ''), 60, 1012, 42, COLOR.ship, 'left', 700);
  text(r.device, SIZE - 60, 1012, 42, '#b9c8ea', 'right', 700);
  return canvas;
}

import { at, behindBelt, both, disc, fill, inside, line, oval, pick, pill, star, TAU, type G, type Style } from './kit.ts';

/** A 扁平插畫：大色塊、圓潤造型、每樣東西兩到三個色階，沒有描邊。 */
const INK = '#2a2560';
const CREAM = '#fff4e2';
const SAND = '#e2d3dc';
const STEEL = '#7d86dc';
const STEEL2 = '#565dae';
const TEAL = '#3fdde2';
const TEAL2 = '#1fa9c6';
const PINK = ['#ff86ae', '#f0487f', '#b72a68'] as const;
const GOLD = ['#ffdc7d', '#f7b531', '#c67f1b'] as const;
const PLUM = ['#b9a1ff', '#8a68ee', '#5d3fc2'] as const;

/** 左右各一色：上半亮、下半暗，是整套圖共同的語言 */
function halves(g: G, d: Path2D | string, up: string, down: string): void {
  fill(g, d, up);
  inside(g, d, () => fill(g, pill(-80, 0, 160, 80, 0), down));
}

const petal = 'M5 0C3 -8 8 -18 15 -21C24 -19 27 -9 27 0C27 9 24 19 15 21C8 18 3 8 5 0Z';

export const A: Style = {
  id: 'a',
  name: 'A　扁平插畫',
  back(g, w, h, hole) {
    fill(g, pill(0, 0, w, h, 0), '#113049');
    // 大色塊的星雲帶
    const wave = (y: number, amp: number, c: string, s: number) => {
      const p = new Path2D();
      p.moveTo(-10, h + 10);
      p.lineTo(-10, y);
      const n = 3;
      for (let i = 0; i < n; i++) {
        const x0 = (i / n) * (w + 20) - 10;
        const x1 = ((i + 1) / n) * (w + 20) - 10;
        const lift = (i % 2 ? 1 : -1) * amp * (0.7 + pick(i, s) * 0.6);
        p.bezierCurveTo(x0 + (x1 - x0) * 0.35, y + lift, x0 + (x1 - x0) * 0.65, y + lift, x1, y + amp * 0.2 * (i % 2 ? -1 : 1));
      }
      p.lineTo(w + 10, h + 10);
      p.closePath();
      fill(g, p, c);
    };
    // 頭目周圍的同心圓：重力越近越深
    for (const [r, c] of [[250, '#143651'], [178, '#183d5a'], [118, '#1d4563']] as const) fill(g, disc(hole.x, hole.y, r), c);
    wave(h * 0.67, 46, '#163c55', 3);
    wave(h * 0.8, 38, '#1a4960', 5);
    wave(h * 0.91, 26, '#1f576a', 9);
    // 平塗的行星：兩個色階加一道環
    const px = w * 0.94;
    const py = h * 0.735;
    fill(g, disc(px, py, 84), '#34406f');
    inside(g, disc(px, py, 84), () => {
      fill(g, disc(px + 34, py + 26, 88), '#2b3762');
      fill(g, pill(px - 90, py - 36, 74, 12), '#3f4c80');
      fill(g, pill(px - 62, py - 14, 50, 9), '#3f4c80');
    });
    fill(g, disc(w * 0.09, h * 0.2, 21), '#34406f');
    inside(g, disc(w * 0.09, h * 0.2, 21), () => fill(g, disc(w * 0.09 + 11, h * 0.2 + 5, 21), '#2b3762'));
    for (let i = 0; i < 46; i++) {
      g.globalAlpha = 0.25 + pick(i, 4) * 0.35;
      fill(g, disc(pick(i, 1) * w, pick(i, 2) * h, i % 9 === 0 ? 2 : 1.1), '#d5f0f5');
    }
    g.globalAlpha = 1;
  },
  frame(g, w, h) {
    const p = new Path2D();
    p.rect(0, 0, w, h);
    p.roundRect(8, 8, w - 16, h - 16, 20);
    g.fillStyle = '#0b2236';
    g.fill(p, 'evenodd');
    line(g, pill(8, 8, w - 16, h - 16, 20), '#4f93a8', 2.5);
  },
  ship(g, id, { hurt, fire }) {
    const flame = (x: number, y: number, a: number, k: number) => at(g, x, y, a, k, () => {
      fill(g, 'M0 -5C8 -8 14 -5 26 0C14 5 8 8 0 5Z', '#58dcf2');
      fill(g, 'M0 -2.8C6 -4.4 9 -3 15 0C9 3 6 4.4 0 2.8Z', '#ffffff');
    });
    if (id === 'comet') {
      if (fire) { flame(28, 0, 0, 0.95); flame(9, -13, -0.55, 0.5); flame(9, 13, 0.55, 0.5); }
      halves(g, pill(10, -4, 18, 8, 2.4), STEEL, STEEL2);
      both(g, (s) => {
        fill(g, 'M8 -5C2 -13 -7 -21 -16 -21C-20 -21 -19 -16 -15 -5Z', s > 0 ? TEAL : TEAL2);
        fill(g, 'M-7.500 -18.800C-10.5 -20.400 -13.500 -21 -16 -21C-20 -21 -19 -16 -17.2 -11Z', s > 0 ? CREAM : SAND);
        fill(g, pill(-20, -8.4, 9, 5.4, 2.2), s > 0 ? STEEL : STEEL2);
      });
      halves(g, 'M20 0C16 -7.5 6 -9 -4 -8.400C-12 -7.8 -16 -4 -16 0C-16 4 -12 7.8 -4 8.400C6 9 16 7.5 20 0Z', CREAM, SAND);
      halves(g, oval(4, 0, 7.4, 4.8), '#4553b8', INK);
    } else if (id === 'puck') {
      if (fire) flame(28, 0, 0, 1.15);
      halves(g, pill(8, -7.500, 20, 15, 4), STEEL, STEEL2);
      halves(g, disc(-1, 0, 19), '#4a86ee', '#3463c4');
      halves(g, disc(-1, 0, 14.6), CREAM, SAND);
      halves(g, pill(-13.500, -4, 17, 8), '#4a86ee', '#3463c4');
      halves(g, disc(4.500, 0, 6.6), '#4553b8', INK);
    } else if (id === 'flare') {
      if (fire) { flame(21, -10.5, 0, 1); flame(21, 10.5, 0, 1); }
      both(g, (s) => {
        fill(g, 'M-10 -12C-4 -22 6 -25 13 -23C11 -18 8 -14 4 -11Z', s > 0 ? CREAM : SAND);
        fill(g, 'M9 -7.500L22 -5V-16L9 -13.500Z', s > 0 ? STEEL : STEEL2);
        fill(g, pill(-16, -16, 27, 11.4), s > 0 ? '#8d7dff' : '#6a57e0');
        fill(g, pill(-8, -16, 4, 11.4, 0), s > 0 ? CREAM : SAND);
      });
      halves(g, 'M14 0C10 -6 0 -7 -10 -6.500C-17 -6 -21 -3 -21 0C-21 3 -17 6 -10 6.500C0 7 10 6 14 0Z', CREAM, SAND);
      halves(g, oval(1, 0, 6.4, 3.8), '#4553b8', INK);
    } else {
      if (fire) flame(34, 0, 0, 1.6);
      both(g, (s) => {
        fill(g, pill(-20, -20, 22, 13, 4.500), s > 0 ? '#ffc93f' : '#dd9f22');
        fill(g, pill(-13, -20, 5, 13, 0), s > 0 ? CREAM : SAND);
      });
      halves(g, pill(-19, -11, 27, 22, 6), CREAM, SAND);
      halves(g, pill(-2, -6.600, 26, 13.200, 3), STEEL, STEEL2);
      halves(g, pill(20, -10, 13, 20, 4.500), STEEL, STEEL2);
      halves(g, pill(24.500, -10, 3.500, 20, 0), '#ffc93f', '#dd9f22');
      halves(g, oval(-11, 0, 5, 4.500), '#4553b8', INK);
    }
    if (hurt) {
      for (const [x, y, r, k] of [[-9, -12, 0.3, 1], [-6, 10, 2.6, 0.75]] as const) at(g, x, y, r, k, () => {
        fill(g, 'M-12 -5L-3 -3L-1 -9L4 -2L13 -4L6 3L8 9L0 4L-7 8L-5 2Z', INK);
        fill(g, 'M-6 -2L0 -1.500L1 -4L3 0L8 -1L3 2L0 1.500L-3 3Z', '#ff9d3d');
      });
      for (const [x, y, r] of [[-22, -20, 5], [-28, -14, 3.4], [-20, 18, 3.6]] as const) fill(g, disc(x, y, r), '#6f93a8');
    }
  },
  foe(g, id, ready) {
    if (id === 'seeker') {
      // 紅色飛魟：尖嘴、兩片後掠大翅、分叉尾
      both(g, (s) => {
        fill(g, 'M12 -5C5 -10 -3 -21 -20 -23C-14 -16 -11 -8 -12 -1Z', s > 0 ? PINK[1] : PINK[2]);
        fill(g, 'M-8.500 -20C-12 -21.700 -16 -22.700 -20 -23C-17 -19.500 -15 -16 -13.800 -12.500Z', s > 0 ? PINK[2] : '#8f1d55');
        fill(g, 'M-14 0C-18 -4 -23 -8 -28 -8C-25 -4 -24 -1 -23 0Z', s > 0 ? PINK[1] : PINK[2]);
      });
      halves(g, 'M24 0C17 -3 14 -9.500 4 -9.500C-6 -9.500 -14 -4 -21 0C-14 4 -6 9.500 4 9.500C14 9.500 17 3 24 0Z', PINK[0], PINK[1]);
      for (const x of [-1, -8]) fill(g, `M${x} ${-9 - x * -0.35}L${x + 5} 0L${x} ${9 + x * 0.35}L${x - 3.500} ${8 + x * 0.35}L${x + 1} 0L${x - 3.500} ${-8 - x * 0.35}Z`, PINK[2]);
      both(g, () => fill(g, 'M17 -2.200L6.500 -7.600L8.500 -2.600Z', CREAM));
    } else if (id === 'gunner') {
      // 圓滾滾的砲龜
      both(g, (s) => {
        at(g, 6, -14, -0.8, 1, () => fill(g, pill(-3, -3.800, 13, 7.600), s > 0 ? GOLD[1] : GOLD[2]));
        at(g, -11, -12, -2.3, 1, () => fill(g, pill(-3, -3.800, 12, 7.600), s > 0 ? GOLD[1] : GOLD[2]));
      });
      const back = ready * 4;
      fill(g, pill(8 - back, -4.500, 20, 9, 2), '#7d3f22');
      fill(g, pill(23 - back, -7, 8, 14, 3.500), '#a85a2c');
      if (ready > 0) fill(g, disc(30 - back, 0, 3.200 + ready * 3), CREAM);
      halves(g, disc(-2, 0, 17), GOLD[1], '#e59f25');
      fill(g, disc(-3, 0, 6.500), GOLD[2]);
      for (let i = 0; i < 6; i++) at(g, -3, 0, (i / 6) * TAU + 0.52, 1, () => fill(g, oval(11.500, 0, 2.600, 3.700), i > 2 ? GOLD[0] : '#ffcf5c'));
      both(g, () => fill(g, 'M14.200 -3L6.500 -10.500L6 -4.500Z', CREAM));
    } else if (id === 'splitter') {
      // 三瓣的種子：蓄勢時張開
      for (let i = 0; i < 3; i++) at(g, 0, 0, (i / 3) * TAU, 1, () => {
        g.translate(ready * 4.500, 0);
        both(g, () => fill(g, 'M18 -17L28 -19.500L24 -10Z', CREAM));
        fill(g, 'M24 -5L32 0L24 5Z', CREAM);
        halves(g, petal, PLUM[1], PLUM[2]);
        fill(g, 'M24.500 -8C26 -3 26 3 24.500 8C22.500 3 22.500 -3 24.500 -8Z', PLUM[0]);
        fill(g, 'M11 0C11 -6 14 -11 17 -13C19 -8 20 -4 20 0C20 4 19 8 17 13C14 11 11 6 11 0Z', PLUM[2]);
        fill(g, 'M11 0C11 -6 14 -11 17 -13C19 -8 20 -4 20 0Z', '#4a2fa8');
      });
      fill(g, disc(0, 0, 9.500), CREAM);
      fill(g, oval(1.500, 0, 3, 6.800), INK);
    } else {
      at(g, 1, 0, 0, 1, () => {
        fill(g, 'M9 -3.600L17 0L9 3.600Z', CREAM);
        halves(g, 'M-9 0C-10 -5 -6 -11 -1 -12.500C7 -11.500 11.500 -6 11.500 0C11.500 6 7 11.500 -1 12.500C-6 11 -10 5 -9 0Z', PLUM[1], PLUM[2]);
        fill(g, disc(1.500, 0, 5.400), CREAM);
        fill(g, oval(2.500, 0, 1.900, 4), INK);
      });
    }
  },
  boss(g, look, rage) {
    const tilt = -0.3;
    const band = (a: number, b: number, c: string) => {
      g.save();
      g.rotate(tilt);
      fill(g, oval(0, 0, a, b), c);
      g.restore();
    };
    const disk = () => {
      band(122, 40, '#8f2f93');
      band(108, 35, '#d94aa6');
      band(90, 29, '#ff8fcb');
      band(72, 23, '#ffd9ee');
    };
    disk();
    behindBelt(g, tilt, 0, [58, 18], [122, 40], () => {
      fill(g, disc(0, 0, 53), '#d94aa6');
      fill(g, disc(0, 0, 46), '#120a2e');
      fill(g, disc(0, 0, 38), '#1f1147');
    });
    // 大眼睛
    const dx = Math.cos(look) * 6;
    const dy = Math.sin(look) * 5;
    fill(g, 'M-32 -8C-20 -30 20 -30 32 -8C20 12 -20 12 -32 -8Z', CREAM);
    inside(g, 'M-32 -8C-20 -30 20 -30 32 -8C20 12 -20 12 -32 -8Z', () => {
      fill(g, disc(dx, -8 + dy, 14.500), rage ? '#ff3f9a' : '#a44be0');
      fill(g, disc(dx, -8 + dy, 7.500), '#120a2e');
      fill(g, 'M-40 -40H40V-15H-40Z', '#8f2f93');
    });
  },
  bolt(g) {
    fill(g, 'M-20 0C-12 -4 -4 -5.500 3 -5.500C7 -5.500 9 -3 9 0C9 3 7 5.500 3 5.500C-4 5.500 -12 4 -20 0Z', '#35cfe6');
    fill(g, 'M-7 0C-3 -2.400 1 -2.800 3.500 -2.800C5.500 -2.800 6.500 -1.500 6.500 0C6.500 1.500 5.500 2.800 3.500 2.800C1 2.800 -3 2.400 -7 0Z', '#ffffff');
  },
  bullet(g) {
    fill(g, star(8, 8.500, 14, 0.2), '#ff4d2a');
    fill(g, disc(0, 0, 9.800), '#ff4d2a');
    fill(g, disc(0, 0, 6.800), '#ffd36b');
    fill(g, disc(0, 0, 4.600), '#ffffff');
  },
  shard(g) {
    fill(g, 'M0 -11L7 0L0 11L-7 0Z', '#4fe39a');
    fill(g, 'M0 -11L7 0H-7Z', '#a8ffd0');
  },
  boom(g, id) {
    const c = id === 'seeker' ? PINK : id === 'gunner' ? GOLD : PLUM;
    const k = id === 'splitter' ? 1.35 : id === 'mini' ? 0.7 : 1;
    g.scale(k, k);
    // 幾團圓的火光疊成一朵，外面是斷開的圓弧和碎片
    const puff = (n: number, d: number, r: number, s: number, col: string) => {
      const p = new Path2D();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + s;
        const q = r * (0.72 + pick(i, s) * 0.55);
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        p.moveTo(x + q, y);
        p.arc(x, y, q, 0, TAU);
      }
      p.moveTo(d, 0);
      p.arc(0, 0, d, 0, TAU);
      fill(g, p, col);
    };
    puff(7, 21, 13, 0.3, c[1]);
    puff(6, 14, 11, 1.1, c[0]);
    puff(5, 7, 8, 2.3, '#ffffff');
    const arc = new Path2D();
    for (const [a, b] of [[0.2, 1.5], [2.1, 2.9], [3.5, 5.2], [5.6, 6.1]] as const) { arc.moveTo(Math.cos(a) * 45, Math.sin(a) * 45); arc.arc(0, 0, 45, a, b); }
    line(g, arc, CREAM, 3.500);
    for (let i = 0; i < 8; i++) at(g, 0, 0, (i / 8) * TAU + 0.35, 1, () => {
      g.translate(54 + pick(i, 7) * 18, 0);
      g.rotate(i * 1.7);
      if (i % 3 === 0) halves(g, 'M-10 1A10 10 0 0 1 10 1Z', c[1], c[2]);
      else if (i % 3 === 1) fill(g, pill(-6, -3, 12, 6), c[1]);
      else fill(g, disc(0, 0, 3.200), CREAM);
    });
  },
  aim(g, len) {
    for (let x = 0; x < len; x += 22) fill(g, disc(x, 0, 2.400), '#ff7a52');
  },
  lane(g, len, r) {
    g.globalAlpha = 0.22;
    fill(g, pill(0, -r, len, r * 2, r), PLUM[1]);
    g.globalAlpha = 0.75;
    for (let i = 1; i <= 3; i++) fill(g, `M${(len * i) / 3.8 - 7} -11L${(len * i) / 3.8 + 7} 0L${(len * i) / 3.8 - 7} 11Z`, PLUM[0]);
    g.globalAlpha = 1;
  },
  ring(g, k) {
    line(g, disc(0, 0, 33), '#1d5069', 3.500);
    const p = new Path2D();
    p.arc(0, 0, 33, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    line(g, p, TEAL, 3.500);
  },
  icon(g, id) {
    g.lineCap = 'round';
    if (id === 'scatter') for (const a of [-0.5, 0, 0.5]) at(g, -7, 0, a, 1, () => fill(g, pill(4, -1.800, 12, 3.600), '#ffffff'));
    else if (id === 'tail') { fill(g, 'M-10 0L-3 -6V6ZM10 0L3 -6V6Z', '#ffffff'); fill(g, pill(-3, -1.800, 6, 3.600, 0), '#ffffff'); }
    else { fill(g, star(8, 5, 9.500), '#ffffff'); fill(g, disc(0, 0, 3), TEAL2); }
  },
  css: `
    .hud { color: ${CREAM}; }
    .pip { background: #27607a; border-radius: 9px; } .pip.on { background: ${TEAL}; }
    .bar { background: #27607a; border-radius: 9px; } .bar i { border-radius: 9px; background: #4fe39a; }
    .boss .bar i { background: #ff6fb8; } .boss { color: #ffc2e2; }
    .mult { color: #7dffb8; }
    .tile { background: ${TEAL2}; border-radius: 9px; }
    .btn { background: #1d5069; border-radius: 50%; }
    .heavy { background: #1d5069; color: ${CREAM}; } .heavy::before { background: conic-gradient(${TEAL} 68%, #2f6d87 0); }
  `,
};

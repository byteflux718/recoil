import { at, behindBelt, both, disc, fill, inside, line, oval, P, pick, pill, star, TAU, type G, type Style } from './kit.ts';

/** B 粗線卡通：深色粗描邊、一層硬邊陰影、每個角色都有臉。 */
const OUT = '#160f2e';
const WHITE = '#fffdf6';
const W = 3.4;

/** 先描邊再填色；shade 是硬邊陰影，往下方露出一塊 */
function ink(g: G, d: Path2D | string, c: string, shade?: string, off: [number, number] = [2, -4], w = W): void {
  const p = typeof d === 'string' ? P(d) : d;
  line(g, p, OUT, w * 2);
  fill(g, p, shade ?? c);
  if (shade) inside(g, p, () => {
    g.translate(...off);
    fill(g, p, c);
  });
}
const stroke = (g: G, d: string, w = 2) => line(g, d, OUT, w);

/** 生氣的眼睛：眉毛直接切掉上緣 */
function glare(g: G, x: number, y: number, r: number, slant: number, iris = OUT): void {
  const p = disc(x, y, r);
  ink(g, p, WHITE, undefined, undefined, 2);
  inside(g, p, () => {
    fill(g, disc(x + r * 0.38, y + r * 0.12 * Math.sign(slant), r * 0.56), iris);
    if (iris !== OUT) fill(g, disc(x + r * 0.48, y + r * 0.12 * Math.sign(slant), r * 0.28), OUT);
  });
}
const crack = (g: G, d: string) => { line(g, d, OUT, 2.6); };

const HOT = '#ff4a26';
const flame = (g: G, x: number, y: number, a: number, k: number) => at(g, x, y, a, k, () => {
  ink(g, 'M0 -6L9 -9L15 -6L27 -2L20 1L26 6L12 7L4 8L0 6Z', '#4fd9ff', undefined, undefined, 2.4);
  fill(g, 'M0 -3L8 -4.500L17 -0.500L8 4L0 3Z', WHITE);
});

export const B: Style = {
  id: 'b',
  name: 'B　粗線卡通',
  back(g, w, h, hole) {
    fill(g, pill(0, 0, w, h, 0), '#2a2163');
    // 漫畫網點：越往下越大
    for (let y = 0; y * 13 < h + 20; y++) for (let x = 0; x * 15 < w + 20; x++) {
      const r = 3.6 * Math.max(0, (y * 13) / h - 0.42);
      if (r > 0.3) fill(g, disc(x * 15 + (y % 2) * 7.500, y * 13, r), '#241b57');
    }
    // 頭目周圍的放射狀集中線
    for (let i = 0; i < 26; i++) at(g, hole.x, hole.y, (i / 26) * TAU + pick(i, 3) * 0.1, 1, () => {
      const q = 0.035 + pick(i, 5) * 0.03;
      fill(g, `M96 0L1700 ${-1700 * q}V${1700 * q}Z`, '#31276f');
    });
    // 硬邊雲
    const cloud = (x: number, y: number, k: number, c: string) => at(g, x, y, 0, k, () => {
      const p = new Path2D();
      for (const [a, b, r] of [[-46, 6, 24], [-16, -10, 32], [24, -4, 28], [54, 10, 19]] as const) { p.moveTo(a + r, b); p.arc(a, b, r, 0, TAU); }
      p.rect(-46, 6, 100, 24);
      fill(g, p, c);
    });
    cloud(28, h * 0.665, 1.25, '#362b78');
    cloud(w - 14, h * 0.9, 1.6, '#362b78');
    cloud(w * 0.2, h * 0.965, 1.3, '#3b307f');
    // 有描邊的小行星，顏色壓低
    const planet = (x: number, y: number, r: number) => {
      line(g, disc(x, y, r), '#1b1445', 6);
      fill(g, disc(x, y, r), '#40348a');
      inside(g, disc(x, y, r), () => {
        fill(g, disc(x + r * 0.4, y + r * 0.35, r * 1.05), '#362b78');
        fill(g, disc(x - r * 0.4, y - r * 0.3, r * 0.2), '#362b78');
        fill(g, disc(x + r * 0.15, y - r * 0.62, r * 0.13), '#362b78');
      });
    };
    planet(w - 24, h * 0.17, 40);
    for (let i = 0; i < 24; i++) at(g, pick(i, 1) * w, pick(i, 2) * h, 0, i % 5 === 0 ? 1.3 : 0.7, () => {
      g.globalAlpha = 0.5;
      fill(g, star(4, 1.6, 6), '#8f83dd');
    });
    g.globalAlpha = 1;
  },
  frame(g, w, h) {
    const p = new Path2D();
    p.rect(0, 0, w, h);
    p.roundRect(9, 9, w - 18, h - 18, 14);
    g.fillStyle = OUT;
    g.fill(p, 'evenodd');
    line(g, pill(9, 9, w - 18, h - 18, 14), OUT, 7);
    line(g, pill(9, 9, w - 18, h - 18, 14), '#ffe26a', 2.6);
  },
  ship(g, id, { hurt, fire }) {
    const nozzle = (x: number, y: number, k: number) => ink(g, pill(x, y - 4 * k, 7, 8 * k, 1.5), '#6d6a94');
    if (id === 'comet') {
      // 鯊魚嘴戰機：大座艙、短翅膀
      if (fire) { flame(g, 29, 0, 0, 1); flame(g, 6, -17, -0.8, 0.5); flame(g, 6, 17, 0.8, 0.5); }
      nozzle(-22, -6, 1);
      nozzle(-22, 6, 1);
      both(g, (s) => ink(g, 'M5 -8L-8 -22L-20 -21L-16 -7Z', s > 0 ? '#27c8ea' : '#1699c4'));
      both(g, (s) => fill(g, 'M-4.500 -18.300L-8 -22L-20 -21L-18.800 -17Z', s > 0 ? '#ffe26a' : '#e0b23a'));
      ink(g, pill(14, -4.500, 13, 9, 2), '#6d6a94', '#4b4872');
      ink(g, 'M21 0C19 -8 11 -11.500 0 -11.500C-11 -11.500 -18 -8 -18 0C-18 8 -11 11.500 0 11.500C11 11.500 19 8 21 0Z', WHITE, '#c5cfe6', [0, -5]);
      ink(g, disc(-5, 0, 7.500), '#39b7f0', '#1c6fb8', [-1, -3], 2.2);
      both(g, () => { fill(g, 'M7 -8.200L16.500 -4.200L8 -2.800Z', OUT); fill(g, disc(11.200, -4.800, 1.300), WHITE); });
      stroke(g, 'M20 -2.500L17.500 0L20 2.500', 1.8);
    } else if (id === 'puck') {
      if (fire) flame(g, 29, 0, 0, 1.2);
      ink(g, pill(10, -8, 18, 16, 3), '#6d6a94', '#4b4872');
      // 冰壺石：紅色頂蓋、白色提把，眼睛在石頭前緣
      ink(g, disc(-1, 0, 19), '#aab6cc', '#7d89a8', [0, -6]);
      ink(g, disc(-4, 0, 11.500), '#ff5570', '#cc2f55', [0, -5], 2.4);
      ink(g, 'M-19 -3.500H-6C-5 -6 1 -6 2 0C1 6 -5 6 -6 3.500H-19Z', WHITE, '#c5cfe6', [0, -4], 2.2);
      both(g, () => { fill(g, 'M7 -13L15 -5.500L8.500 -3.500Z', OUT); fill(g, disc(10.500, -6.800, 1.400), WHITE); });
    } else if (id === 'flare') {
      if (fire) { flame(g, 23, -11.5, 0, 1); flame(g, 23, 11.5, 0, 1); }
      both(g, (s) => {
        ink(g, 'M-12 -14L2 -25L12 -24L6 -12Z', s > 0 ? '#8c7bff' : '#6a56e0');
        ink(g, 'M10 -8L22 -5V-18L10 -15Z', '#6d6a94');
        ink(g, pill(-17, -17.500, 29, 12.500, 6), s > 0 ? '#8c7bff' : '#6a56e0');
        fill(g, pill(-9, -17.500, 4, 12.500, 0), '#ffe26a');
      });
      ink(g, 'M15 0C12 -7 4 -8 -6 -8C-15 -8 -21 -5 -22 0C-21 5 -15 8 -6 8C4 8 12 7 15 0Z', WHITE, '#c5cfe6', [0, -4]);
      ink(g, oval(-7, 0, 6, 4.600), '#39b7f0', '#1c6fb8', [-1, -2], 2);
      both(g, () => { fill(g, 'M3 -6L11.500 -3L4.500 -1.600Z', OUT); });
    } else {
      if (fire) flame(g, 36, 0, 0, 1.7);
      both(g, (s) => {
        ink(g, pill(-21, -22, 23, 15, 3), s > 0 ? '#ffd23f' : '#dba01e');
        inside(g, pill(-21, -22, 23, 15, 3), () => { for (const x of [-20, -9]) fill(g, `M${x} -7L${x + 7} -23H${x + 12}L${x + 5} -7Z`, OUT); });
      });
      ink(g, pill(-20, -12, 28, 24, 5), WHITE, '#c5cfe6', [0, -7]);
      ink(g, pill(2, -7.500, 22, 15, 2), '#6d6a94', '#4b4872', [0, -5]);
      ink(g, pill(21, -12, 14, 24, 4), '#8b88b5', '#5d5a88', [0, -8]);
      ink(g, pill(-16, -5.500, 9, 11, 3), '#39b7f0', '#1c6fb8', [0, -3], 2);
      both(g, () => { fill(g, 'M-4 -9L5 -5L-3 -2.500Z', OUT); fill(g, disc(0, -5.300, 1.300), WHITE); });
    }
    if (hurt) {
      crack(g, 'M-14 -10L-8 -6L-10 -1L-4 3L-7 9');
      at(g, -9, -15, 0.3, 1, () => { fill(g, star(6, 4.500, 9, 0.2), OUT); fill(g, star(6, 2, 4.800, 0.2), '#ffd23f'); });
      // 貼上去的補丁和冒出來的煙
      at(g, 5, 9, -0.4, 1, () => { ink(g, pill(-5, -2.600, 10, 5.200, 1), '#ffd9b0', undefined, undefined, 1.4); });
      for (const [x, y, r] of [[-25, -20, 6], [-31, -11, 4.200]] as const) ink(g, disc(x, y, r), '#8f8bb8', undefined, undefined, 2);
    }
  },
  foe(g, id, ready) {
    if (id === 'seeker') {
      // 飛天食人魚：嘴張到半個身體，鋸齒翅
      both(g, (s) => ink(g, 'M0 -10L-5 -23L-10 -16L-17 -23L-18 -13L-24 -13L-13 -3Z', s > 0 ? '#d8246c' : '#ab1658'));
      ink(g, 'M-12 -4L-28 -9L-23 0L-28 9L-12 4Z', '#d8246c', '#ab1658', [0, -5]);
      ink(g, disc(4, 0, 9), '#5a0f3c', undefined, undefined, 2);
      ink(g, 'M25 -8C20 -15 9 -17 -1 -14C-11 -11 -17 -6 -17 0C-17 6 -11 11 -1 14C9 17 20 15 25 8L18 7L5 0L18 -7Z', '#ff4f93', '#d8246c', [0, -7]);
      both(g, () => { ink(g, 'M24.500 -8L21.500 -0.500L17.500 -6L14.500 0.500L11 -3.300L9 0.200L6 -0.600L18 -7.200Z', WHITE, undefined, undefined, 1.300); });
      both(g, () => { glare(g, 5, -8.500, 4.200, 1); line(g, 'M-1 -13.500L11.500 -8.500', OUT, 3.200); });
    } else if (id === 'gunner') {
      // 頭盔砲龜：一隻眼瞄準
      both(g, (s) => {
        for (const [x, y, a] of [[7, -16, -0.7], [-13, -13, -2.3]] as const) at(g, x, y, a, 1, () => ink(g, pill(-4, -4.500, 14, 9, 4), s > 0 ? '#c9761d' : '#a85c12'));
      });
      const back = ready * 4;
      ink(g, pill(8 - back, -6, 18, 12, 2), '#7c4a8f', '#5b3170', [0, -4]);
      ink(g, pill(22 - back, -9.500, 10, 19, 3), '#9b63ad', '#6f3f86', [0, -6]);
      if (ready > 0) ink(g, star(6, 4 + ready * 2, 7 + ready * 4, 0.3), WHITE, undefined, undefined, 1.6);
      ink(g, disc(-3, 0, 18), '#ffbe2e', '#e08e18', [1, -6]);
      stroke(g, 'M-20 -5C-12 -9 -8 -9 -3 -9M-20 5C-12 9 -8 9 -3 9M-9 -9V9', 2.2);
      ink(g, 'M15.500 -9C11 -15 3 -13 2 -7V7C3 13 11 15 15.500 9Z', '#ffe08a', undefined, undefined, 2.4);
      glare(g, 9, -5.200, 4.600, 1);
      line(g, 'M4 -11L15 -6.500', OUT, 3.200);
      // 另一眼瞇起來
      stroke(g, 'M5 5.800L13 4.200M5.500 9L13 5.500', 2.4);
    } else if (id === 'splitter') {
      // 尖刺魔球：三塊殼、一隻大眼
      for (let i = 0; i < 3; i++) at(g, 0, 0, (i / 3) * TAU, 1, () => {
        g.translate(ready * 5, 0);
        for (const a of [-0.72, 0, 0.72]) at(g, 0, 0, a, 1, () => ink(g, 'M20 -7L35 0L20 7Z', '#efe6ff', '#c3b1f2', [0, -5], 2.800));
        ink(g, 'M7 -4.500L15.500 -21.500C22 -17 26 -9 26 0C26 9 22 17 15.500 21.500L7 4.500Z', '#9466ff', '#6a3ddb', [1, -8], 2.800);
      });
      ink(g, disc(0, 0, 13), WHITE, undefined, undefined, 3);
      inside(g, disc(0, 0, 13), () => {
        fill(g, disc(3.500, 0, 8), '#7be05a');
        fill(g, oval(4.500, 0, 3, 6.500), OUT);
      });
      both(g, () => { fill(g, 'M-14 -14H15V-5.500L-2 -10.500Z', '#6a3ddb'); line(g, 'M-6 -11.500L14 -5.500', OUT, 3); });
    } else {
      for (const a of [-1.5, 0, 1.5]) at(g, 0, 0, a, 1, () => ink(g, 'M7 -5L18 0L7 5Z', '#efe6ff', undefined, undefined, 2.400));
      ink(g, disc(0, 0, 11.500), '#9466ff', '#6a3ddb', [1, -4], 2.800);
      glare(g, 3, 0, 5.800, 0);
      line(g, 'M-4 -8L7.500 -5M-4 8L7.500 5', OUT, 2.8);
    }
  },
  boss(g, look, rage) {
    const tilt = -0.22;
    {
      g.save();
      g.rotate(tilt);
      const belt = new Path2D();
      belt.ellipse(0, 0, 112, 36, 0, 0, TAU);
      const hollow = new Path2D(belt);
      hollow.ellipse(0, 0, 64, 17, 0, 0, TAU);
      line(g, hollow, OUT, 8);
      g.fillStyle = '#c42e94';
      g.fill(hollow, 'evenodd');
      const top = new Path2D();
      top.ellipse(0, -4, 108, 32, 0, 0, TAU);
      top.ellipse(0, -1, 74, 20, 0, 0, TAU);
      g.fillStyle = '#ff62bd';
      g.fill(top, 'evenodd');
      // 速度線
      const dash = new Path2D();
      for (const [a, b, s, e] of [[92, 27, 0.35, 1.0], [92, 27, 1.9, 2.5], [84, 23, 1.2, 1.7], [98, 29, 2.75, 3.0], [92, 27, 3.6, 4.2], [92, 27, 5.2, 5.8]] as const) {
        dash.moveTo(Math.cos(s) * a, Math.sin(s) * b);
        dash.ellipse(0, 0, a, b, 0, s, e);
      }
      line(g, dash, '#c42e94', 3.4);
      g.restore();
    }
    behindBelt(g, tilt, 4, [60, 11], [116, 36], () => {
    // 角
    both2(g, () => ink(g, 'M20 -38C26 -52 38 -62 54 -60C46 -54 44 -44 40 -28Z', '#efe6ff', '#c3b1f2', [-3, -4], 3.4));
    ink(g, disc(0, 0, 46), '#3b1a5e', '#22103d', [0, -10], 4);
    // 一隻憤怒的大眼
    const lid = 'M-31 -8C-24 -27 24 -27 31 -8C22 6 -22 6 -31 -8Z';
    ink(g, lid, WHITE, undefined, undefined, 3);
    inside(g, lid, () => {
      const x = Math.cos(look) * 7;
      const y = -9 + Math.sin(look) * 4;
      fill(g, disc(x, y, 12), rage ? '#ff3f9a' : '#ffd23f');
      fill(g, oval(x, y, 4, 10), OUT);
      fill(g, 'M-40 -40H40V-14L0 -20L-40 -14Z', '#22103d');
    });
    line(g, 'M-34 -21L0 -13L34 -21', OUT, 6.5);
    });
    // 鋸齒大嘴，壓在環的前面
    const jaw = 'M-29 17C-18 24 18 24 29 17C27 34 14 42 0 42C-14 42 -27 34 -29 17Z';
    ink(g, jaw, '#7c1552', undefined, undefined, 3);
    inside(g, jaw, () => {
      fill(g, 'M-30 15L-22 29L-15 20L-8 32L0 21L8 32L15 20L22 29L30 15Z', WHITE);
      fill(g, 'M-20 44L-14 35L-7 43L0 35L7 43L14 35L20 44Z', WHITE);
    });
  },
  bolt(g) {
    ink(g, 'M-20 0L-9 -5H2C7 -5 10 -3 10 0C10 3 7 5 2 5H-9Z', '#38d3ff', undefined, undefined, 2.4);
    fill(g, pill(-5, -2.200, 12, 4.400), WHITE);
  },
  bullet(g) {
    ink(g, star(7, 8.500, 14.500, 0.1), HOT, undefined, undefined, 2.800);
    fill(g, disc(0, 0, 8.600), HOT);
    fill(g, disc(0, 0, 6.600), '#ffe04a');
    fill(g, disc(0, 0, 4), WHITE);
  },
  shard(g) {
    ink(g, 'M0 -11L7.500 -2L0 11L-7.500 -2Z', '#55f0a0', '#22b571', [-3, 0], 2.600);
  },
  boom(g, id) {
    const c = id === 'seeker' ? ['#ff4f93', '#d8246c'] : id === 'gunner' ? ['#ffbe2e', '#c9761d'] : ['#9466ff', '#6a3ddb'];
    const k = id === 'splitter' ? 1.35 : id === 'mini' ? 0.7 : 1;
    g.scale(k, k);
    const jag = (i: number) => [1, 0.78, 1.12, 0.84, 0.98, 0.74, 1.08, 0.86, 1.02, 0.8][i % 10]!;
    for (const [x, y, r] of [[-30, -20, 13], [28, -26, 11], [-24, 28, 12], [34, 20, 13]] as const) ink(g, disc(x, y, r), '#d9d4f2', '#a7a0d0', [-2, -4], 2.600);
    ink(g, star(10, 25, 50, 0.1, jag), '#ffe26a', undefined, undefined, 3.4);
    fill(g, star(10, 17, 33, 0.1, jag), WHITE);
    for (let i = 0; i < 6; i++) at(g, 0, 0, (i / 6) * TAU + 0.5, 1, () => {
      const d = 62 + pick(i, 7) * 10;
      line(g, `M${d - 24} 0H${d - 12}`, OUT, 5);
      line(g, `M${d - 24} 0H${d - 12}`, WHITE, 2);
      g.translate(d, 0);
      g.rotate(i * 1.9);
      ink(g, i % 2 ? 'M-7 -4L3 -7L7 2L-2 6Z' : 'M-9 2A9 9 0 0 1 9 2Z', c[0]!, c[1], [0, -3], 2.400);
    });
  },
  aim(g, len) {
    for (let x = 0; x < len; x += 26) {
      line(g, `M${x} 0H${x + 13}`, OUT, 6);
      line(g, `M${x} 0H${x + 13}`, '#ff7a4a', 2.800);
    }
  },
  lane(g, len, r) {
    g.globalAlpha = 0.28;
    fill(g, pill(0, -r, len, r * 2, 6), '#9466ff');
    g.globalAlpha = 1;
    for (let i = 1; i <= 3; i++) {
      const x = (len * i) / 3.8;
      ink(g, `M${x - 9} -12L${x + 6} 0L${x - 9} 12L${x - 3} 0Z`, '#c9b2ff', undefined, undefined, 2);
    }
  },
  ring(g, k) {
    line(g, disc(0, 0, 36), OUT, 6);
    const p = new Path2D();
    p.arc(0, 0, 36, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    line(g, p, '#38d3ff', 3);
  },
  icon(g, id) {
    if (id === 'scatter') for (const a of [-0.55, 0, 0.55]) at(g, -9, 0, a, 1, () => ink(g, pill(4, -2.200, 14, 4.400), '#38d3ff', undefined, undefined, 1.700));
    else if (id === 'tail') ink(g, 'M-12 0L-4 -7V-3H4V-7L12 0L4 7V3H-4V7Z', '#ffe26a', undefined, undefined, 1.900);
    else { ink(g, star(7, 6, 11, 0.2), '#a7a0d0', undefined, undefined, 1.900); fill(g, disc(0, 0, 3.400), '#38d3ff'); }
  },
  css: `
    .hud { color: ${WHITE}; paint-order: stroke; -webkit-text-stroke: 5px ${OUT}; }
    .pip { background: #4b4180; border: 2.5px solid ${OUT}; border-radius: 4px; transform: skewX(-12deg); } .pip.on { background: #38d3ff; }
    .bar { background: #4b4180; border: 2.5px solid ${OUT}; border-radius: 5px; } .bar i { background: #55f0a0; }
    .boss .bar i { background: #ff62bd; }
    .mult { color: #6dffb0; }
    .tile { background: #6a56e0; border: 2.5px solid ${OUT}; border-radius: 8px; }
    .btn { background: #6a56e0; border: 3px solid ${OUT}; border-radius: 12px; } .btn svg { stroke-width: 3; }
    .heavy { background: #ffd23f; color: ${OUT}; -webkit-text-stroke: 0; border: 4px solid ${OUT}; } .heavy::before { inset: -17px; mask: radial-gradient(circle, #0000 42px, #000 43px); background: radial-gradient(circle, #0000 48.5px, ${OUT} 49px), conic-gradient(#38d3ff 68%, #4b4180 0); }
  `,
};
function both2(g: G, f: () => void): void {
  f();
  g.save();
  g.scale(-1, 1);
  f();
  g.restore();
}

import { at, both, disc, fill, inside, line, oval, P, pick, pill, star, TAU, type G, type Style } from './kit.ts';

/** C 精緻霓虹：深色背景、發光細線加半透明平塗。粗線畫輪廓，細線畫結構。 */
const BG = '#060913';
const CYAN = '#5ef3ff';
const PINK = '#ff5c96';
const GOLD = '#ffc04d';
const VIOLET = '#a78bff';
const MAGENTA = '#ff7be0';

/** 一條霓虹管：外圍兩層淡光，裡面是亮線 */
function tube(g: G, d: Path2D | string, c: string, w = 1.9, glow = 1): void {
  const p = typeof d === 'string' ? P(d) : d;
  const a = g.globalAlpha;
  for (const [grow, k] of [[9, 0.05], [6, 0.08], [3.6, 0.13], [1.6, 0.2]] as const) {
    g.globalAlpha = a * k * glow;
    line(g, p, c, w + grow);
  }
  g.globalAlpha = a;
  line(g, p, c, w);
}
/** 一片殼：先用背景色蓋住後面的線，再半透明平塗，最後描輪廓 */
function shell(g: G, d: Path2D | string, c: string, tint = 0.2, w = 1.9): void {
  const p = typeof d === 'string' ? P(d) : d;
  fill(g, p, BG);
  const a = g.globalAlpha;
  g.globalAlpha = a * tint;
  fill(g, p, c);
  g.globalAlpha = a;
  tube(g, p, c, w);
}
/** 結構細線 */
const thin = (g: G, d: Path2D | string, c: string, a = 0.7, w = 1) => {
  const old = g.globalAlpha;
  g.globalAlpha = old * a;
  line(g, d, c, w);
  g.globalAlpha = old;
};
const solid = (g: G, d: Path2D | string, c: string, a = 1) => {
  const old = g.globalAlpha;
  g.globalAlpha = old * a;
  fill(g, d, c);
  g.globalAlpha = old;
};

const pod = 'M6 0L12 -19C21 -17 27.500 -9 28 0C27.500 9 21 17 12 19Z';

export const C: Style = {
  id: 'c',
  name: 'C　精緻霓虹',
  back(g, w, h, hole) {
    fill(g, pill(0, 0, w, h, 0), BG);
    // 舊版的格線，改成很淡的等高線，被頭目往下吸
    const bend = (x: number, y: number): [number, number] => {
      const dx = x - hole.x;
      const dy = y - hole.y;
      const d = Math.hypot(dx, dy) || 1;
      const pull = 46 * Math.exp(-((d / 125) ** 2));
      return [x - (dx / d) * Math.min(pull, d * 0.7), y - (dy / d) * Math.min(pull, d * 0.7)];
    };
    const grid = new Path2D();
    for (let i = 0; i <= 10; i++) for (let k = 0; k <= 90; k++) {
      const [x, y] = bend((i / 10) * w, (k / 90) * h);
      if (k) grid.lineTo(x, y); else grid.moveTo(x, y);
    }
    for (let i = 0; i <= 21; i++) for (let k = 0; k <= 50; k++) {
      const [x, y] = bend((k / 50) * w, (i / 21) * h);
      if (k) grid.lineTo(x, y); else grid.moveTo(x, y);
    }
    line(g, grid, '#142042', 1);
    // 線條畫的行星：輪廓、環、幾道緯線
    at(g, w * 0.04, h * 0.985, -0.35, 1.15, () => {
      fill(g, disc(0, 0, 78), '#080d1d');
      line(g, disc(0, 0, 78), '#1d3364', 1.4);
      inside(g, disc(0, 0, 78), () => { for (const y of [-52, -30, -4, 26, 54]) line(g, oval(0, y, 78, 13), '#122045', 1); });
      line(g, oval(0, 0, 122, 26), '#1d3364', 1.2);
      line(g, oval(0, 0, 112, 21), '#162850', 1);
    });
    // 星座
    const pts = [[0.62, 0.53], [0.7, 0.55], [0.74, 0.6], [0.9, 0.67], [0.95, 0.72], [0.88, 0.7]].map(([x, y]) => [x! * w, y! * h] as const);
    const link = new Path2D();
    pts.forEach(([x, y]) => link.lineTo(x, y));
    line(g, link, '#1c2f5c', 1);
    for (const [x, y] of pts) fill(g, disc(x, y, 1.800), '#4a6bb0');
    for (let i = 0; i < 60; i++) {
      g.globalAlpha = 0.25 + pick(i, 4) * 0.4;
      fill(g, disc(pick(i, 1) * w, pick(i, 2) * h, 0.6 + pick(i, 6) * 0.5), '#9fb8f0');
    }
    g.globalAlpha = 1;
  },
  frame(g, w, h) {
    const p = new Path2D();
    p.rect(0, 0, w, h);
    p.rect(8, 8, w - 16, h - 16);
    g.fillStyle = '#04060d';
    g.fill(p, 'evenodd');
    tube(g, pill(8, 8, w - 16, h - 16, 0), '#3f6dff', 1.6);
  },
  ship(g, id, { hurt, fire }) {
    if (hurt) g.setLineDash([7, 2.6, 13, 3.4]);
    const flame = (x: number, y: number, a: number, k: number) => {
      const dash = g.getLineDash();
      g.setLineDash([]);
      at(g, x, y, a, k, () => {
        solid(g, 'M0 -4.500C8 -6 14 -4 28 0C14 4 8 6 0 4.500Z', CYAN, 0.35);
        tube(g, 'M0 -4C9 -5 14 -3.500 26 0C14 3.500 9 5 0 4', CYAN, 1.3);
        solid(g, 'M0 -1.800L14 0L0 1.800Z', '#ffffff');
      });
      g.setLineDash(dash);
    };
    const c = CYAN;
    if (id === 'comet') {
      // 噴射戰機：長鼻、雙三角翼、垂直尾翼
      if (fire) { flame(27, 0, 0, 1); flame(12, -7.500, -0.5, 0.45); flame(12, 7.500, 0.5, 0.45); }
      both(g, () => {
        shell(g, 'M6 -4.500L-8 -21L-15.500 -21L-13 -5Z', c, 0.42, 2.200);
        thin(g, 'M1 -6L-9.500 -18M-5 -6L-12 -17', c);
        shell(g, 'M-10 -4L-17.500 -10H-21L-18.500 -3Z', c, 0.4, 1.4);
      });
      line(g, 'M15 -2H26M15 2H26', c, 1.4);
      shell(g, 'M22 0C17 -4.500 8 -6 -2 -6L-16 -4.500V4.500L-2 6C8 6 17 4.500 22 0Z', '#dffcff', 0.42, 2.200);
      solid(g, 'M13 0C10 -3 3 -3.500 -2 -2.500V2.500C3 3.500 10 3 13 0Z', '#0b5f86');
      thin(g, 'M-4 -6V6M-10 -5V5', c);
      solid(g, 'M-19 -3H-16V-0.800H-19ZM-19 0.800H-16V3H-19Z', '#ffffff');
    } else if (id === 'puck') {
      if (fire) flame(27, 0, 0, 1.2);
      shell(g, pill(12, -6.500, 15, 13, 2), c, 0.2);
      shell(g, disc(0, 0, 18.500), '#7db8ff', 0.2, 2.2);
      thin(g, disc(0, 0, 15), '#7db8ff');
      const arcs = new Path2D();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; arcs.moveTo(Math.cos(a) * 15, Math.sin(a) * 15); arcs.lineTo(Math.cos(a) * 18, Math.sin(a) * 18); }
      thin(g, arcs, '#7db8ff', 1, 1.4);
      shell(g, 'M-13 -3.500C-9 -6 -5 -3.500 0 -3.500V3.500C-5 3.500 -9 6 -13 3.500Z', '#dffcff', 0.3, 1.5);
      solid(g, disc(4.500, 0, 5.200), c, 0.8);
      tube(g, disc(4.500, 0, 5.200), '#dffcff', 1.2, 0.5);
    } else if (id === 'flare') {
      if (fire) { flame(20, -10, 0, 1); flame(20, 10, 0, 1); }
      const v = '#9d9bff';
      both(g, () => {
        shell(g, 'M-9 -13L6 -24L14 -23.500L6 -11Z', v, 0.26);
        thin(g, 'M-2 -14L9 -22', v);
        shell(g, 'M8 -7L20 -4.500V-15.500L8 -13Z', '#dffcff', 0.16, 1.5);
        shell(g, pill(-15, -15.500, 24, 11, 5.500), v, 0.3);
        thin(g, 'M-8 -15.500V-4.500M0 -15.500V-4.500', v, 1);
      });
      shell(g, 'M14 0L4 -5L-12 -5.500L-22 -9L-18 0L-22 9L-12 5.500L4 5Z', '#dffcff', 0.16, 1.900);
      solid(g, 'M7 0C5 -2.500 0 -3 -4 -2V2C0 3 5 2.500 7 0Z', c, 0.8);
    } else {
      if (fire) flame(35, 0, 0, 1.7);
      both(g, () => {
        shell(g, 'M-19 -9L-16 -21H-3L2 -15V-9Z', '#ffe27a', 0.24);
        thin(g, 'M-12 -20L-14 -10M-6 -20L-8 -10', '#ffe27a', 1, 1.600);
      });
      shell(g, 'M-20 -7L-15 -11H4L9 -7V7L4 11H-15L-20 7Z', '#dffcff', 0.16, 2);
      shell(g, pill(-1, -5.500, 24, 11, 2), c, 0.18, 1.800);
      thin(g, 'M6 -5.500V5.500M11 -5.500V5.500M16 -5.500V5.500', c);
      shell(g, 'M21 -10L25 -11H32L34 -9V9L32 11H25L21 10Z', '#dffcff', 0.24, 2);
      thin(g, 'M26 -11V11M30 -11V11', '#dffcff');
      solid(g, 'M-15 -3L-12 -5H-7V5H-12L-15 3Z', c, 0.8);
    }
    g.setLineDash([]);
    if (hurt) {
      tube(g, 'M-14 -12L-9 -7L-12 -2L-5 2L-9 8', '#ffe2a8', 1.4);
      for (const [x, y, a] of [[-24, -14, 2.8], [-20, 16, 2.2], [-27, 4, 3.2]] as const) line(g, `M${x} ${y}l${Math.cos(a) * 6} ${Math.sin(a) * 6}`, '#ffe2a8', 1.4);
    }
  },
  foe(g, id, ready) {
    if (id === 'seeker') {
      // 螳螂般的突擊者：鐮刀翅、分節的身體、張開的顎
      both(g, () => {
        shell(g, 'M4 -5C1 -13 -6 -20 -19 -22C-13 -17 -10 -11 -8 -4Z', PINK, 0.26);
        thin(g, 'M0 -7C-4 -13 -9 -17 -15 -19.500M-4 -6C-7 -10 -10 -14 -14 -17', PINK);
        shell(g, 'M12 -5C16 -11 24 -11 29 -3.500C24 -6.500 19 -6 16 -1.500Z', PINK, 0.4, 1.500);
      });
      shell(g, 'M-6 -5.500L-16 -3.500L-26 0L-16 3.500L-6 5.500Z', PINK, 0.3, 1.600);
      thin(g, 'M-10 -4.700V4.700M-15 -3.700V3.700M-20 -2V2', PINK, 1);
      shell(g, 'M18 0C15 -6 8 -9 1 -8.500C-4 -8 -7 -5 -8 0C-7 5 -4 8 1 8.500C8 9 15 6 18 0Z', PINK, 0.36, 2);
      thin(g, 'M1 -8.500C3 -3 3 3 1 8.500', PINK, 1);
      both(g, () => solid(g, 'M14 -2L6 -6L7 -2.600Z', '#ffffff'));
    } else if (id === 'gunner') {
      // 狙擊甲蟲：分開的翅鞘、六隻腳、長鼻砲
      both(g, () => {
        tube(g, 'M7 -12L14 -20L21 -18M-3 -15L-3 -24L4 -27M-12 -11L-20 -18L-25 -14', GOLD, 1.6);
      });
      const back = ready * 4;
      shell(g, `M${9 - back} -4H${25 - back}L${30 - back} -6.500V6.500L${25 - back} 4H${9 - back}Z`, GOLD, 0.3, 1.700);
      thin(g, `M${15 - back} -4V4M${20 - back} -4V4`, GOLD, 1);
      if (ready > 0) solid(g, disc(33 - back, 0, 2.500 + ready * 3), '#fff1da');
      shell(g, 'M14 0C14 -6 11 -10 7 -11L4 0L7 11C11 10 14 6 14 0Z', GOLD, 0.5, 1.700);
      both(g, () => {
        shell(g, 'M5 -1C6 -9 3 -15 -4 -16C-13 -16 -20 -9 -20 -1Z', GOLD, 0.26, 2);
        thin(g, 'M1 -4C-4 -4.500 -12 -4.500 -18 -4M0 -8.500C-5 -9.500 -11 -9.500 -15.500 -8.500', GOLD);
        solid(g, disc(10.500, -5, 1.900), '#ffffff');
      });
    } else if (id === 'splitter') {
      // 三片帶肋的種莢包著發亮的核
      for (let i = 0; i < 3; i++) at(g, 0, 0, (i / 3) * TAU, 1, () => {
        g.translate(ready * 5, 0);
        both(g, () => tube(g, 'M17 -16.500L25 -21L23.500 -12', VIOLET, 1.400));
        tube(g, 'M27.500 -4L34 0L27.500 4', VIOLET, 1.400);
        shell(g, pod, VIOLET, 0.26, 2);
        thin(g, 'M13 -14C18 -12 22 -6 22 0C22 6 18 12 13 14M11 -9C14 -7 16.500 -3.500 16.500 0C16.500 3.500 14 7 11 9', VIOLET);
        thin(g, 'M10 0H27', VIOLET, 0.9);
      });
      solid(g, disc(0, 0, 7), '#f1eaff');
      tube(g, disc(0, 0, 7), VIOLET, 1.800);
      solid(g, oval(1, 0, 1.800, 4.500), '#3a1f80');
    } else {
      at(g, -1, 0, 0, 1, () => {
        tube(g, 'M10 -3.500L17 0L10 3.500M-1 -11L-6 -16M-1 11L-6 16', VIOLET, 1.400);
        shell(g, 'M-7 0L-3 -12C5 -11 11 -6 11.500 0C11 6 5 11 -3 12Z', VIOLET, 0.32, 1.900);
        thin(g, 'M-1 -8C4 -6.500 7 -3.500 7 0C7 3.500 4 6.500 -1 8', VIOLET);
        solid(g, disc(1, 0, 3), '#ffffff');
      });
    }
  },
  boss(g, look, rage) {
    const tilt = -0.3;
    // 吸積盤：很多條長短不一的橢圓線
    const orbits = (front: boolean) => {
      g.save();
      g.rotate(tilt);
      for (let i = 0; i < 13; i++) {
        const a = 62 + i * 5;
        const b = a * 0.29;
        const gap = pick(i, 2) * 0.9;
        const from = front ? 0.05 + gap * 0.5 : Math.PI + 0.05 + gap * 0.4;
        const to = front ? Math.PI - 0.05 - pick(i, 8) * 0.7 : TAU - 0.05 - pick(i, 9) * 0.6;
        const p = new Path2D();
        p.ellipse(0, 0, a, b, 0, from, to);
        const near = 1 - i / 13;
        g.globalAlpha = 0.25 + near * 0.75;
        if (i % 3 === 0) tube(g, p, i < 5 ? '#ffd9f6' : MAGENTA, 1.800);
        else line(g, p, i < 4 ? '#ffd9f6' : MAGENTA, 1.100);
      }
      g.globalAlpha = 1;
      g.restore();
    };
    orbits(false);
    fill(g, disc(0, 0, 46), '#020108');
    // 光子環
    tube(g, disc(0, 0, 46), MAGENTA, 2.600, 1.600);
    line(g, disc(0, 0, 46), '#ffe9fa', 1.300);
    thin(g, disc(0, 0, 40), MAGENTA, 0.5);
    // 眼睛：虹膜是放射細線
    const x = Math.cos(look) * 5;
    const y = -6 + Math.sin(look) * 4;
    const lid = 'M-32 -6C-19 -25 19 -25 32 -6C19 11 -19 11 -32 -6Z';
    g.globalAlpha = 0.14;
    fill(g, lid, MAGENTA);
    g.globalAlpha = 1;
    inside(g, lid, () => {
      const iris = new Path2D();
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TAU;
        iris.moveTo(x + Math.cos(a) * 6.500, y + Math.sin(a) * 6.500);
        iris.lineTo(x + Math.cos(a) * (12.500 + (i % 2) * 2.500), y + Math.sin(a) * (12.500 + (i % 2) * 2.500));
      }
      line(g, iris, rage ? '#ff4fa8' : '#ffb3f0', 1.200);
      fill(g, oval(x, y, 3, 8), '#ffffff');
      tube(g, disc(x, y, 15.500), MAGENTA, 1.200);
    });
    tube(g, lid, '#ffc4f3', 1.900);
    thin(g, 'M-34 -14C-20 -33 20 -33 34 -14', MAGENTA, 0.9, 1.400);
    orbits(true);
    // 從裡面伸出來的爪
    both3(g, (a) => at(g, Math.cos(a) * 47, Math.sin(a) * 47, a, 1, () => {
      shell(g, 'M-4 -6C8 -9 20 -6 28 5C18 0 8 1 -4 6Z', MAGENTA, 0.3, 1.700);
      thin(g, 'M4 -7L5 3M12 -6.500L12.500 0.500', MAGENTA, 0.9);
    }));
  },
  bolt(g) {
    tube(g, 'M-15 0H5', CYAN, 3.200);
    line(g, 'M-9 0H5', '#ffffff', 2.200);
  },
  bullet(g) {
    // 全場唯一的實心亮塊
    g.globalAlpha = 0.22;
    fill(g, disc(0, 0, 17), '#ff5630');
    g.globalAlpha = 1;
    fill(g, star(6, 7, 14.500, 0.3), '#ff5630');
    fill(g, disc(0, 0, 9), '#ff5630');
    fill(g, disc(0, 0, 5.400), '#fffbe8');
  },
  shard(g) {
    shell(g, 'M0 -10.500L6.500 0L0 10.500L-6.500 0Z', '#7dffb0', 0.4, 1.600);
    thin(g, 'M-6.500 0H6.500M0 -10.500V10.500', '#7dffb0', 0.9);
  },
  boom(g, id) {
    const c = id === 'seeker' ? PINK : id === 'gunner' ? GOLD : VIOLET;
    const k = id === 'splitter' ? 1.35 : id === 'mini' ? 0.7 : 1;
    g.scale(k, k);
    // 斷開的震波、長短不一的飛散線，中間一顆實心星
    const wave = new Path2D();
    for (const [r, a, b] of [[46, 0.3, 1.7], [46, 2.2, 3.1], [46, 3.6, 5.3], [40, 5.5, 6.4], [52, 1.2, 2.0], [52, 4.2, 4.7]] as const) { wave.moveTo(Math.cos(a) * r, Math.sin(a) * r); wave.arc(0, 0, r, a, b); }
    tube(g, wave, c, 1.800, 1.200);
    solid(g, star(11, 17, 34, 0.1, (i) => 0.72 + pick(i, 3) * 0.6), c, 0.4);
    tube(g, star(11, 17, 34, 0.1, (i) => 0.72 + pick(i, 3) * 0.6), c, 1.800);
    const rays = new Path2D();
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * TAU + pick(i, 2) * 0.35;
      const r0 = 38 + pick(i, 3) * 14;
      const r1 = r0 + 5 + pick(i, 5) * 16;
      rays.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      rays.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    }
    line(g, rays, '#fff3d6', 1.300);
    fill(g, star(8, 8, 20, 0.2), '#ffffff');
    // 自己的輪廓碎片
    const bits = ['M-9 -3C-5 -9 5 -9 9 -3', 'M-6 -4H7L10 -6V6L7 4H-6', 'M-7 5L0 -4L7 -2', 'M-9 -3C-5 -9 5 -9 9 -3', 'M-7 5L0 -4L7 -2'];
    bits.forEach((d, i) => at(g, 0, 0, (i / 5) * TAU + 0.6, 1, () => {
      g.translate(60 + pick(i, 7) * 12, 0);
      g.rotate(i * 2.1);
      tube(g, d, c, 1.800);
    }));
  },
  aim(g, len) {
    g.setLineDash([9, 8]);
    line(g, `M0 0H${len}`, '#ff7a52', 1.500);
    g.setLineDash([]);
  },
  lane(g, len, r) {
    g.globalAlpha = 0.09;
    fill(g, pill(0, -r, len, r * 2, 0), VIOLET);
    g.globalAlpha = 0.6;
    line(g, `M0 ${-r}H${len}M0 ${r}H${len}`, VIOLET, 1.200);
    g.globalAlpha = 0.9;
    for (let i = 1; i <= 3; i++) line(g, `M${(len * i) / 3.8 - 8} -11L${(len * i) / 3.8 + 4} 0L${(len * i) / 3.8 - 8} 11`, VIOLET, 1.800);
    g.globalAlpha = 1;
  },
  ring(g, k) {
    const p = new Path2D();
    p.arc(0, 0, 32, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    thin(g, disc(0, 0, 32), CYAN, 0.18, 1.400);
    thin(g, p, CYAN, 0.8, 1.800);
  },
  icon(g, id) {
    g.lineCap = 'round';
    if (id === 'scatter') line(g, 'M-9 0H-2M0 -2L9 -7M1 0H10M0 2L9 7', CYAN, 1.800);
    else if (id === 'tail') line(g, 'M-4 0H-11M-8 -4L-12 0L-8 4M4 0H11M8 -4L12 0L8 4M0 -5V5', CYAN, 1.800);
    else { line(g, disc(0, 0, 4.800), CYAN, 1.800); line(g, 'M0 -10V-6M0 6V10M-10 0H-6M6 0H10M-7 -7L-5 -5M5 5L7 7M7 -7L5 -5M-5 5L-7 7', CYAN, 1.600); }
  },
  css: `
    .hud { color: #eaf6ff; font-weight: 600; }
    .pip { border: 1.5px solid #3a5aa0; border-radius: 1px; transform: skewX(-20deg); } .pip.on { background: #5ef3ff55; border-color: ${CYAN}; box-shadow: 0 0 7px #5ef3ff88; }
    .bar { background: none; border: 1px solid #3a5aa0; } .bar i { background: #7dffb0; box-shadow: 0 0 8px #7dffb0aa; }
    .boss .bar { border-color: #a0489a; } .boss .bar i { background: ${MAGENTA}; box-shadow: 0 0 8px ${MAGENTA}aa; } .boss { color: #ffc4f3; }
    .mult { color: #7dffb0; text-shadow: 0 0 10px #7dffb088; }
    .tile { border: 1.2px solid #3a5aa0; background: #0a1530cc; border-radius: 3px; }
    .btn { border: 1.2px solid #3a5aa0; background: #0a1530cc; border-radius: 3px; }
    .heavy { background: #0a1530; border: 1.5px solid #3a5aa0; color: #eaf6ff; } .heavy::before { background: conic-gradient(${CYAN} 68%, #1a2c58 0); }
  `,
};
function both3(g: G, f: (a: number) => void): void {
  for (const a of [-2.35, -0.85, 0.62, 2.5]) {
    g.save();
    f(a);
    g.restore();
  }
}

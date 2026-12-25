import { WAVE } from '../sim/config.ts';
import { clamp } from '../sim/rules.ts';
import { disc, oval, pick, sheet, star, TAU, type G } from './ink.ts';

/**
 * 背景：平塗的大塊圖案，亮度壓得很低，不搶前景。
 * 一個場景先整理成一串「路徑加顏色」，整張畫或一條一條擦上去都用同一份。
 *
 * 加新場景：寫一個 Scene 放進最下面的 SCENES，名稱就能用。
 * 指定場景：設定 Renderer 的 scene；留空就照 sceneFor() 依波次輪流。
 * 不要畫從一點往外散開的條紋，理由見 docs/ART.md。
 */
type Op = readonly [path: Path2D, color: string, width: number];
type Part = readonly [Path2D | string, string, number?];
type Spot = readonly [x: number, y: number];

export interface Scene {
  paint(b: Board): void;
  /** 每個畫面疊在背景上、會動的部分；要很便宜。系統要求減少動態時 time 固定是 0 */
  live?(g: G, b: Board, time: number): void;
}

/** 比畫面多畫的邊，給視差和震動用（CSS 像素） */
const EDGE = 20;

export class Board {
  ops: Op[] = [];
  readonly w: number;
  readonly h: number;
  /** 圖案的大小單位：手機直向是 1，螢幕大就放大 */
  readonly u: number;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.u = clamp(Math.sqrt((w * h) / (390 * 844)), 0.9, 2);
  }
  fill(p: Path2D, c: string): void {
    this.ops.push([p, c, 0]);
  }
  line(p: Path2D, c: string, w: number): void {
    this.ops.push([p, c, w]);
  }
  /** 把一組以原點為中心的圖案放到 (x,y) */
  put(x: number, y: number, k: number, rot: number, parts: readonly Part[], kx = k): void {
    const m = new DOMMatrix().translate(x, y).rotate((rot * 180) / Math.PI).scale(kx, k);
    for (const [d, c, w] of parts) {
      const p = new Path2D();
      p.addPath(typeof d === 'string' ? new Path2D(d) : d, m);
      this.ops.push([p, c, (w ?? 0) * k]);
    }
  }
  base(c: string): void {
    const p = new Path2D();
    p.rect(-EDGE, -EDGE, this.w + EDGE * 2, this.h + EDGE * 2);
    this.fill(p, c);
  }
  /** 漫畫網點：越往下越大 */
  dots(c: string, from: number, max: number): void {
    const { w, h, u } = this;
    const p = new Path2D();
    const sx = 15 * u;
    const sy = 13 * u;
    for (let y = 0; y * sy < h + sy; y++) {
      const r = max * u * ((y * sy) / h - from);
      if (r < 0.35) continue;
      for (let x = 0; x * sx < w + sx; x++) {
        const cx = x * sx + (y % 2) * sx * 0.5;
        p.moveTo(cx + r, y * sy);
        p.arc(cx, y * sy, r, 0, TAU);
      }
    }
    this.fill(p, c);
  }
  /** 手繪感的四角星和小點 */
  stars(n: number, c: string, seed: number): void {
    const p = new Path2D();
    for (let i = 0; i < n * this.u; i++) {
      const x = pick(i, seed) * this.w;
      const y = pick(i, seed + 1) * this.h;
      const k = this.u ** 0.5;
      if (i % 3) {
        p.moveTo(x + 1.3 * k, y);
        p.arc(x, y, (i % 3 === 1 ? 1.3 : 0.8) * k, 0, TAU);
      } else p.addPath(star(4, 1.6, 6), new DOMMatrix().translate(x, y).rotate(pick(i, seed + 2) * 40 - 20).scale(k * (i % 2 ? 1.3 : 0.85)));
    }
    this.fill(p, c);
  }
  /** 星座：點和細線，像小孩連出來的圖 */
  constellation(x: number, y: number, k: number, at: readonly Spot[], links: readonly Spot[], c: string, dot: string): void {
    const l = new Path2D();
    for (const [a, b] of links) {
      // 線不碰到星星，留一點空隙
      const [x0, y0] = at[a]!;
      const [x1, y1] = at[b]!;
      const d = 7 / Math.hypot(x1 - x0, y1 - y0);
      l.moveTo(x0 + (x1 - x0) * d, y0 + (y1 - y0) * d);
      l.lineTo(x1 - (x1 - x0) * d, y1 - (y1 - y0) * d);
    }
    const p = new Path2D();
    at.forEach(([a, b], i) => p.addPath(star(4, 1.7, 5.4), new DOMMatrix().translate(a, b).rotate(i * 17).scale(i % 2 ? 0.8 : 1.1)));
    this.put(x, y, k * this.u, 0, [[l, c, 1.6], [p, dot]]);
  }
  cloud(x: number, y: number, k: number, c: string, edge: string): void {
    const p = new Path2D();
    for (const [a, b, r] of [[-46, 6, 20], [-18, -8, 28], [20, -3, 24], [50, 9, 17]] as const) {
      p.moveTo(a + r, b);
      p.arc(a, b, r, 0, TAU);
    }
    p.roundRect(-66, 4, 133, 22, 11);
    this.put(x, y, k * this.u, 0, [[p, edge, 6], [p, c]]);
  }
  /** 橫跨整個畫面的一層雲，y 是雲頂的高度 */
  bank(y: number, r: number, c: string, edge: string, seed: number): void {
    const { w, h, u } = this;
    const p = new Path2D();
    p.rect(-EDGE, y, w + EDGE * 2, h + EDGE - y);
    for (let x = -EDGE, i = 0; x < w + EDGE + r * u; i++) {
      const q = r * u * (0.65 + 0.7 * pick(i, seed));
      const cy = y + r * u * 0.5 * (pick(i, seed + 1) - 0.35);
      p.moveTo(x + q, cy);
      p.arc(x, cy, q, 0, TAU);
      x += q * 1.25;
    }
    this.line(p, edge, 6 * u);
    this.fill(p, c);
  }
  /** 有描邊的星球：兩個色階加幾個坑 */
  planet(x: number, y: number, r: number, edge: string, a: string, b: string): void {
    const shade = new Path2D();
    // 月牙形的暗面
    shade.arc(0, 0, r, -0.55, 2.2);
    shade.arc(-r * 0.34, -r * 0.3, r * 1.02, 1.75, -0.1, true);
    shade.closePath();
    this.put(x, y, this.u, 0, [[disc(0, 0, r), edge, 6], [disc(0, 0, r), a], [shade, b], [craters(r), b]]);
  }
  /** 套著一圈環的星球 */
  ringed(x: number, y: number, r: number, tilt: number, edge: string, a: string, b: string, c: string): void {
    const belt = (up: boolean) => {
      const p = new Path2D();
      p.ellipse(0, 0, r * 1.83, r * 0.47, 0, up ? Math.PI : 0, up ? TAU : Math.PI);
      p.ellipse(0, 0, r * 1.3, r * 0.28, 0, up ? TAU : Math.PI, up ? Math.PI : 0, true);
      p.closePath();
      return p;
    };
    this.put(x, y, this.u, tilt, [[belt(true), edge, 6], [belt(true), b]]);
    this.planet(x, y, r, edge, a, b);
    this.put(x, y, this.u, tilt, [[belt(false), edge, 6], [belt(false), c]]);
  }
  /** 坑坑疤疤的石頭 */
  rock(x: number, y: number, r: number, seed: number, edge: string, a: string, b: string): void {
    this.put(x, y, this.u, pick(seed, 45) * 6, [[boulder(r, seed), edge, 6], [boulder(r, seed), a], [craters(r * 0.86), b]]);
  }
}

function craters(r: number): Path2D {
  const p = new Path2D();
  for (const [x, y, q] of [[-0.42, -0.3, 0.2], [0.12, -0.6, 0.13], [-0.1, 0.22, 0.12], [-0.66, 0.2, 0.09]] as const) {
    p.moveTo((x + q) * r, y * r);
    p.arc(x * r, y * r, q * r, 0, TAU);
  }
  return p;
}
function boulder(r: number, seed: number): Path2D {
  const p = new Path2D();
  for (let j = 0; j < 9; j++) {
    const a = (j / 9) * TAU;
    const q = r * (0.8 + 0.34 * pick(j + seed * 9, 44));
    p.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  p.closePath();
  return p;
}
/** 圓角方塊排成的小窗戶 */
function panes(at: readonly Spot[], w = 5, h = 6): Path2D {
  const p = new Path2D();
  for (const [x, y] of at) p.roundRect(x, y, w, h, 1.4);
  return p;
}

const ISLE = 'M-60 0C-40 -8 40 -8 60 0C52 12 46 14 38 24L22 30L12 46L-2 60L-14 44L-28 36L-40 20C-52 14 -58 8 -60 0Z';
const GRASS = 'M-60 0C-40 -8 40 -8 60 0C54 9 42 6 33 12C22 5 12 14 0 10C-12 15 -24 6 -36 12C-46 6 -56 9 -60 0Z';

/** 雲海上的浮島：住著人的小屋、樹，和一彎月亮。開始畫面也是它 */
const isles: Scene = {
  paint(b) {
    const { w, h, u } = b;
    const e = '#1f1750';
    b.base('#2a2163');
    b.stars(26, '#5c50a0', 1);
    const moon = 'M14 -40A42 42 0 1 0 40 22A36 36 0 1 1 14 -40Z';
    b.put(w * 0.86, h * 0.275, u, 0.1, [[moon, e, 6], [moon, '#40348a']]);
    b.constellation(w * 0.2, h * 0.3, 1, [[-40, 22], [-14, -4], [16, -16], [46, 2], [34, 34], [4, 26]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 1]], '#3d3281', '#5c50a0');
    const hut: Part[] = [
      ['M20 -4V-24', e, 8], [disc(20, -30, 15), e, 6], [disc(33, -23, 10), e, 6], ['M20 -4V-24', '#33296f', 4], [disc(20, -30, 15), '#382d79'], [disc(33, -23, 10), '#382d79'],
      ['M-34 -3V-26H-6V-3Z', e, 6], ['M-40 -24L-20 -44L0 -24Z', e, 6], ['M-34 -3V-26H-6V-3Z', '#352b74'], ['M-40 -24L-20 -44L0 -24Z', '#40358a'],
      [panes([[-28, -19], [-17, -19]], 6, 7), '#574a9e'],
    ];
    b.put(w * 0.83, h * 0.47, u * 1.05, -0.03, [[ISLE, e, 6], ...hut, [ISLE, '#2f2569'], [GRASS, '#3b3081']]);
    b.put(w * 0.1, h * 0.58, u * 0.62, 0.05, [[ISLE, e, 8], ['M-8 -5V-30', e, 9], ['M-24 -20L-8 -52L8 -20Z', e, 8], ['M-24 -20L-8 -52L8 -20Z', '#382d79'], [ISLE, '#2f2569'], [GRASS, '#3b3081']]);
    b.cloud(w * 0.12, h * 0.42, 0.7, '#30266c', '#251c5a');
    b.cloud(w * 0.6, h * 0.62, 0.85, '#30266c', '#251c5a');
    b.bank(h * 0.8, 30, '#2f256b', '#241b58', 4);
    b.bank(h * 0.875, 36, '#352a76', '#271e5d', 8);
    b.bank(h * 0.955, 40, '#3b3080', '#2b2166', 13);
  },
};
/** 環星：深藍底，左下一顆戴環的大行星，遠方有太空站 */
const ringed: Scene = {
  paint(b) {
    const { w, h, u } = b;
    const e = '#0f2347';
    b.base('#152c55');
    b.dots('#12284e', 0.5, 6);
    b.stars(30, '#436da8', 11);
    b.constellation(w * 0.7, h * 0.52, 1.1, [[-62, 10], [-30, -10], [4, 0], [34, -18], [58, -40], [70, -6], [34, 26], [-26, 32]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 3], [2, 6], [6, 7], [7, 0]], '#1f3d6e', '#436da8');
    b.ringed(w * 0.16, h * 0.78, 92, -0.32, e, '#1f3f70', '#193560', '#24467c');
    b.planet(w * 0.4, h * 0.6, 13, e, '#1e3c6d', '#193560');
    // 太空站：一節一節的艙，兩邊是太陽能板
    const pod = 'M-13 -44H13V44H-13Z';
    const arm = 'M-62 -12H62V12H-62Z';
    const dish = 'M-15 -58A15 15 0 0 1 15 -58Z';
    b.put(w * 0.8, h * 0.23, u, 0.36, [
      ['M0 -44V-60', e, 8], [arm, e, 6], [pod, e, 6], [dish, e, 6], [arm, '#193560'], ['M-48 -12V12M-34 -12V12M34 -12V12M48 -12V12', '#224277', 2.4],
      [pod, '#1e3c6d'], [dish, '#224277'], ['M-13 -20H13M-13 20H13', e, 3], [panes([[-3, -36], [-3, -6], [-3, 28]], 6, 7), '#355e98'],
    ]);
    b.cloud(w * 0.93, h * 0.7, 0.8, '#18315d', '#122850');
    b.cloud(w * 0.2, h * 0.14, 0.7, '#18315d', '#122850');
  },
};
/** 隕石礦場：莓紅底，滿天有坑的石頭，最大的一顆上面有營地 */
const rocks: Scene = {
  paint(b) {
    const { w, h, u } = b;
    const e = '#260f2f';
    b.base('#3a1a44');
    b.dots('#34163e', 0.36, 5.6);
    b.stars(24, '#7d4d8c', 14);
    const n = Math.round(10 * u);
    for (let i = 0; i < n; i++) {
      // 斜斜的一條帶子，中間讓出來
      const side = i % 2 ? 1 : -1;
      b.rock(w * (0.5 + side * (0.31 + 0.22 * pick(i, 41))), h * ((i + 0.5) / n + 0.05 * (pick(i, 42) - 0.5)), 11 + 20 * pick(i, 43), i, e, i % 3 ? '#472253' : '#4d2759', '#3e1e49');
    }
    // 右下最大的石頭：圓頂帳篷、吊臂、礦燈
    const big = 'M-104 34C-112 8 -84 -14 -60 -16L-22 -24L30 -20L72 -10C104 0 112 28 98 50L60 86L10 98L-54 84Z';
    const dome = 'M-46 -19A25 25 0 0 1 4 -23Z';
    const camp: Part[] = [
      [dome, e, 6], ['M44 -18V-66L6 -78M44 -66L62 -54', e, 9], ['M14 -76V-56', e, 5], ['M7 -56H21L18 -44H10Z', e, 6],
      [dome, '#5a2f67'], ['M44 -18V-66L6 -78M44 -66L62 -54', '#532a60', 4], ['M14 -76V-56', '#532a60', 1.8], ['M7 -56H21L18 -44H10Z', '#5a2f67'],
      ['M-26 -20V-31H-16V-21Z', '#7a4688'],
    ];
    b.put(w * 0.78, h * 0.86, u, -0.06, [[big, e, 7], ...camp, [big, '#4b2657'], [oval(-44, 26, 22, 14), '#3f1f4a'], [oval(28, 18, 13, 8), '#3f1f4a'], [oval(16, 62, 24, 13), '#3f1f4a']]);
    // 牽著繩子的小礦車
    b.put(w * 0.22, h * 0.3, u, 0.2, [['M-18 -10H18L13 10H-13Z', e, 6], ['M-14 -12L-6 -21L2 -14L9 -20L15 -12Z', e, 6], ['M-14 -12L-6 -21L2 -14L9 -20L15 -12Z', '#6a3a78'], ['M-18 -10H18L13 10H-13Z', '#532a60'], [disc(-7, 12, 4), e, 3], [disc(7, 12, 4), e, 3]]);
  },
};
/** 太空鯨魚：深青色的海，一隻睡著的大鯨魚，下面是雲做的海草床 */
const whale: Scene = {
  paint(b) {
    const { w, h, u } = b;
    const e = '#0a2934';
    b.base('#0f3a49');
    b.stars(24, '#2f7485', 17);
    const body = 'M-122 8C-120 -40 -62 -60 0 -52C50 -45 82 -20 110 -15C120 -26 130 -46 150 -48C152 -30 146 -14 132 -5C144 3 151 18 148 34C130 30 118 16 106 9C80 36 40 52 -12 54C-72 56 -120 46 -122 8Z';
    const belly = 'M-121 14C-96 30 -40 34 30 20C20 40 -20 53 -40 54C-80 53 -118 40 -121 14Z';
    const fin = 'M-34 24C-26 42 -22 66 -2 76C6 58 4 38 -4 22Z';
    b.put(w * 0.6, h * 0.3, u * 1.05, 0.14, [
      [body, e, 7], [body, '#154757'], [belly, '#1a5263'], ['M-108 28C-80 40 -40 44 0 36M-96 38C-74 48 -40 50 -14 46', '#154757', 2.6],
      [fin, e, 6], [fin, '#184e5f'], ['M-92 -2C-88 4 -80 4 -76 -2', e, 4], ['M-117 16C-108 22 -100 20 -94 14', e, 3.4],
      [disc(-20, -30, 4), '#1a5263'], [disc(6, -34, 6), '#1a5263'], [disc(28, -24, 3.4), '#1a5263'], [disc(-44, -34, 3), '#1a5263'],
    ]);
    // 水母慢慢浮上來
    const bell = 'M-20 4A20 22 0 0 1 20 4C14 9 8 3 0 7C-8 3 -14 9 -20 4Z';
    for (const [x, y, k] of [[0.14, 0.52, 1], [0.86, 0.6, 0.72], [0.1, 0.12, 0.6]] as const) {
      b.put(w * x, h * y, u * k, 0.12, [['M-12 6C-18 18 -6 26 -12 40M0 8C-6 20 6 30 0 46M12 6C6 18 18 26 12 38', '#144656', 5], [bell, e, 6], [bell, '#184e5f'], [oval(-7, -7, 4, 5), '#1f5b6d']]);
    }
    const bubbles = new Path2D();
    for (let i = 0; i < 12 * u; i++) {
      const r = (3 + 7 * pick(i, 51)) * u;
      const x = pick(i, 52) * w;
      const y = pick(i, 53) * h;
      bubbles.moveTo(x + r, y);
      bubbles.arc(x, y, r, 0, TAU);
    }
    b.line(bubbles, '#174f60', 2.4 * u);
    // 一根根直的海草，高低不同
    const weed = (from: number, step: number, top: number, c: string, seed: number) => {
      const p = new Path2D();
      for (let x = from * u, i = 0; x < w + 20; x += step * u * (0.6 + 0.8 * pick(i, seed)), i++) {
        const t = h * top * (0.55 + 0.6 * pick(i, seed + 1));
        const q = 9 * u;
        const y = h + EDGE;
        p.moveTo(x - q, y);
        for (let k = 0; k <= 8; k++) p.lineTo(x - q * (1 - k / 9) + Math.sin(k * 1.1 + i) * 6 * u, y - (t * k) / 8);
        for (let k = 8; k >= 0; k--) p.lineTo(x + q * (1 - k / 9) + Math.sin(k * 1.1 + i) * 6 * u, y - (t * k) / 8);
        p.closePath();
      }
      b.line(p, '#0c313e', 5 * u);
      b.fill(p, c);
    };
    weed(6, 62, 0.22, '#124250', 61);
    b.bank(h * 0.92, 30, '#144857', '#0c313e', 7);
    weed(30, 86, 0.16, '#174e5e', 66);
    b.bank(h * 0.975, 32, '#185264', '#0f3a48', 21);
  },
};
/** 太空廢船場：灰藍底，斷成兩截的大船、火箭、衛星和吊鉤 */
const wreck: Scene = {
  paint(b) {
    const { w, h, u } = b;
    const c = '#2f3459';
    const d = '#2a2e50';
    const e = '#1f2341';
    b.base('#272c4d');
    b.dots('#232846', 0.4, 5.8);
    b.stars(22, '#535b8c', 19);
    // 上面垂下來的吊鉤
    const hook = 'M0 0V22C0 32 -16 32 -16 20';
    for (const [x, y, k] of [[0.3, 0.2, 1], [0.9, 0.42, 0.8]] as const) {
      const rope = new Path2D();
      rope.moveTo(w * x, -EDGE);
      rope.lineTo(w * x, h * y);
      b.line(rope, e, 5 * u * k);
      b.put(w * x, h * y, u * k, 0, [[hook, e, 14], [hook, '#363b63', 7], ['M-9 -12H9V4H-9Z', e, 6], ['M-9 -12H9V4H-9Z', c]]);
    }
    const body = 'M0 -92C30 -62 34 -20 30 40H-30C-34 -20 -30 -62 0 -92Z';
    const fins = 'M-30 2L-58 48V70L-30 48ZM30 2L58 48V70L30 48Z';
    b.put(w * 0.17, h * 0.62, u, -0.55, [[fins, e, 7], [body, e, 7], [fins, d], [body, c], [disc(0, -22, 14), e, 5], [disc(0, -22, 14), d], ['M-30 16H30V28H-30Z', d]]);
    const wing = 'M-86 -17H-24V17H-86ZM24 -17H86V17H24Z';
    b.put(w * 0.78, h * 0.17, u * 0.85, 0.5, [[wing, e, 7], [wing, d], ['M-24 0H24', e, 9], ['M-20 -24H20V24H-20Z', e, 7], ['M-20 -24H20V24H-20Z', c], ['M-65 -17V17M-45 -17V17M45 -17V17M65 -17V17', c, 3], ['M0 -24V-44', e, 5], [disc(0, -46, 5), c]]);
    // 半埋在底下的大船，斷口是鋸齒，露出甲板
    const hull = 'M-150 60L-132 -4C-120 -34 -80 -46 -36 -46L34 -44L22 -26L42 -12L26 4L44 22L30 60Z';
    const tower = 'M-96 -40V-70H-52V-45ZM-84 -70V-88H-66V-70Z';
    const stern = 'M64 60L58 30L74 14L60 -4L78 -20L120 -14L150 6V60Z';
    b.put(w * 0.56, h - 44 * u, u * 1.12, -0.04, [
      [tower, e, 7], [tower, d], [hull, e, 7], [hull, c], [stern, e, 7], [stern, d], ['M-128 6C-80 -4 -20 -6 24 -2', e, 4],
      [panes([[-104, -26], [-84, -29], [-64, -31], [-44, -32], [-24, -32]], 9, 9), '#3f466f'], [panes([[-88, -60], [-74, -61], [-61, -61]], 6, 7), '#3f466f'], ['M86 0V40M106 2V40M126 8V40', e, 4],
    ]);
    const crate = 'M-17 -17H17V17H-17Z';
    b.put(w * 0.92, h * 0.7, u, 0.4, [[crate, e, 7], [crate, c], ['M-17 -17L17 17M17 -17L-17 17', d, 4]]);
    b.put(w * 0.06, h * 0.3, u * 0.8, -0.3, [[crate, e, 7], [crate, c], ['M-17 0H17', d, 5]]);
  },
};
/** 月面小鎮：靛藍的夜，圓頂屋、高塔和停在旁邊的火箭 */
const town: Scene = {
  paint(b) {
    const { w, h, u } = b;
    const e = '#10153a';
    b.base('#1a2152');
    b.stars(32, '#4d5aa4', 23);
    b.ringed(w * 0.2, h * 0.24, 30, -0.4, e, '#323c7d', '#2a3370', '#38428a');
    b.constellation(w * 0.76, h * 0.36, 1, [[-34, 28], [-30, -6], [0, -34], [30, -6], [34, 28], [0, 10]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]], '#28316c', '#4d5aa4');
    // 遠山
    const hills = new Path2D();
    hills.moveTo(-EDGE, h + EDGE);
    for (let i = 0; i <= 12; i++) hills.lineTo(-EDGE + (i / 12) * (w + EDGE * 2), h * (i % 2 ? 0.76 : 0.82) - pick(i, 61) * h * 0.03);
    hills.lineTo(w + EDGE, h + EDGE);
    b.line(hills, '#141a45', 6 * u);
    b.fill(hills, '#1f275d');
    // 鎮上的房子：高塔、圓頂、水塔，左右各一群
    const c = '#28306a';
    const tall = 'M-13 0V-74H13V0Z';
    const dome = 'M-34 0V-10A34 32 0 0 1 34 -10V0Z';
    const tank = 'M-15 -30H15V-54A15 9 0 0 0 -15 -54Z';
    const lamp = '#46509a';
    const block: Part[] = [
      ['M0 -74V-94', e, 5], [tall, e, 6], [tall, c], [panes([[-8, -64], [2, -64], [-8, -48], [2, -32], [-8, -32]]), lamp],
      ['M-46 0V-46H-20V0Z', e, 6], ['M-46 0V-46H-20V0Z', '#242c63'], [panes([[-40, -38], [-31, -38], [-40, -24]]), lamp],
      [dome, e, 6], [dome, '#2d3673'], ['M-6 0V-14A6 6 0 0 1 6 -14V0Z', e], [panes([[-22, -18], [16, -18]], 6, 6), lamp],
    ];
    const tower: Part[] = [['M-10 0L-6 -30M10 0L6 -30', e, 5], [tank, e, 6], [tank, c]];
    const ground = h * 0.865;
    b.put(w * 0.18, ground + 4 * u, u, 0, block);
    b.put(w * 0.18 + 66 * u, ground + 2 * u, u * 0.9, 0, tower);
    const ship = 'M0 -86C22 -62 24 -30 19 -6H-19C-24 -30 -22 -62 0 -86Z';
    const legs = 'M-18 -26L-34 0H-22L-14 -10ZM18 -26L34 0H22L14 -10Z';
    b.put(w * 0.84, ground + 4 * u, u, 0, [[legs, e, 6], [ship, e, 6], [legs, '#242c63'], [ship, '#2d3673'], [disc(0, -50, 8), e, 4], [disc(0, -50, 8), lamp], ['M-20 -22H20', e, 3]]);
    b.put(w * 0.84 - 74 * u, ground + 6 * u, u * 0.72, 0, [[dome, e, 7], [dome, c], ['M-6 0V-14A6 6 0 0 1 6 -14V0Z', e]]);
    // 月面
    const r = Math.max(w * 1.6, h * 0.9);
    b.line(disc(w * 0.5, h * 0.855 + r, r), e, 7 * u);
    b.fill(disc(w * 0.5, h * 0.855 + r, r), '#2c3573');
    const holes = new Path2D();
    for (const [x, y, k] of [[0.14, 0.95, 28], [0.4, 0.905, 18], [0.64, 0.965, 36], [0.88, 0.925, 20]] as const) holes.addPath(oval(w * x, h * y, k * u, k * u * 0.36));
    b.fill(holes, '#252d65');
  },
};

// ---------- 頭目的暴風眼 ----------

/** 往畫面中間捲進去的雲牆：外面全滿，中間留一個洞，洞口的半徑沿著一圈慢慢變大，接起來像漩渦 */
function wall(b: Board, k: number, bump: number, turn: number, seed: number): Path2D {
  const { w, h, u } = b;
  const p = new Path2D();
  p.rect(-EDGE, -EDGE, w + EDGE * 2, h + EDGE * 2);
  const n = Math.round(((w + h) * 1.5 * k) / (bump * u));
  const at = (i: number): [number, number] => {
    const a = turn - (i / n) * TAU;
    const q = k * (0.9 + 0.22 * (i / n));
    return [w * (0.5 + 0.5 * q * Math.cos(a)), h * (0.48 + 0.5 * q * Math.sin(a))];
  };
  p.moveTo(...at(0));
  for (let i = 1; i <= n; i++) p.lineTo(...at(i));
  p.closePath();
  for (let i = 0; i < n; i++) {
    const [x, y] = at(i);
    const r = bump * u * (0.6 + 0.65 * pick(i, seed));
    p.moveTo(x + r, y);
    p.arc(x, y, r, 0, TAU);
  }
  return p;
}
/** 從邊緣捲上來的觸手。curl 是尾巴往哪邊捲 */
function tentacle(len: number, wide: number, curl: number): [Path2D, Path2D] {
  const mid: Spot[] = [];
  let x = 0;
  let y = 0;
  let a = -Math.PI / 2 - curl * 0.55;
  const N = 34;
  for (let i = 0; i <= N; i++) {
    mid.push([x, y]);
    const t = i / N;
    a += curl * (t < 0.45 ? 0.045 : 0.045 + (t - 0.45) * 0.62);
    x += (Math.cos(a) * len) / N;
    y += (Math.sin(a) * len) / N;
  }
  const side = (i: number, s: number): Spot => {
    const [x0, y0] = mid[Math.max(0, i - 1)]!;
    const [x1, y1] = mid[Math.min(N, i + 1)]!;
    const d = Math.hypot(x1 - x0, y1 - y0) || 1;
    const q = s * wide * (1 - 0.86 * (i / N));
    return [mid[i]![0] - ((y1 - y0) / d) * q, mid[i]![1] + ((x1 - x0) / d) * q];
  };
  const p = new Path2D();
  for (let i = 0; i <= N; i++) p.lineTo(...side(i, 1));
  for (let i = N; i >= 0; i--) p.lineTo(...side(i, -1));
  p.closePath();
  const cups = new Path2D();
  for (let i = 3; i < N - 3; i += 3) {
    const [cx, cy] = side(i, curl > 0 ? 0.5 : -0.5);
    const r = wide * 0.26 * (1 - 0.8 * (i / N));
    cups.moveTo(cx + r, cy);
    cups.arc(cx, cy, r, 0, TAU);
  }
  return [p, cups];
}
/** 裂成兩半的星球：斷面是同一條鋸齒 */
const CRACK: readonly Spot[] = [[0.12, -1], [-0.1, -0.62], [0.16, -0.36], [-0.14, -0.05], [0.1, 0.24], [-0.12, 0.52], [0.06, 1]];
function half(r: number, right: boolean): Path2D {
  const p = new Path2D();
  p.arc(0, 0, r, -Math.PI / 2 + 0.12, Math.PI / 2 - 0.06, !right);
  for (const [x, y] of [...CRACK].reverse()) p.lineTo(x * r, y * r * 0.99);
  p.closePath();
  return p;
}
const RIFTS = ['M2 -74L-9 -40L7 -28L-8 6L8 16L-4 70L22 12L6 2L20 -32L6 -42Z', 'M0 -48L-10 -14L4 -8L-6 44L16 -10L4 -18Z'] as const;
const broken = (b: Board): Spot => [b.w * 0.73, b.h * 0.25];

function storm(rage: boolean): Scene {
  // 發怒時整片雲帶轉成酒紅，裂縫亮起來
  const c = rage
    ? { base: '#3b0d3a', walls: ['#4a1040', '#5a1341', '#3a0a2e'], rim: ['#2b0829', '#360a2e', '#210519'], world: '#64204f', world2: '#4b1540', edge: '#22061d', rift: '#a02c6e', limb: '#25061d', cup: '#4a0f38' }
    : { base: '#2b0f41', walls: ['#251038', '#311650', '#1f0a30'], rim: ['#1d0a2d', '#1f0c33', '#12041e'], world: '#472563', world2: '#371a50', edge: '#180726', rift: '#54307a', limb: '#170524', cup: '#331648' };
  return {
    paint(b) {
      const { w, h, u } = b;
      b.base(c.base);
      b.stars(16, rage ? '#8c3670' : '#6b3f8c', 27);
      const cloud = (i: 0 | 1 | 2, k: number, bump: number, turn: number, seed: number) => {
        const p = wall(b, k, bump, turn, seed);
        b.line(p, c.rim[i]!, 7 * u);
        b.fill(p, c.walls[i]!);
      };
      cloud(0, 0.98, 30, 2.4, 71);
      // 碎掉的星球卡在雲裡
      const [x, y] = broken(b);
      const r = 74;
      for (const right of [false, true]) {
        const s = right ? 1 : -1;
        b.put(x + s * 9 * u, y - s * 7 * u, u, s * 0.09 + 0.35, [[half(r, right), c.edge, 7], [half(r, right), right ? c.world2 : c.world], [right ? oval(38, -22, 13, 11) : oval(-36, 14, 17, 14), right ? c.world : c.world2], [right ? oval(26, 32, 8, 7) : oval(-22, -34, 9, 8), right ? c.world : c.world2]]);
      }
      for (const [dx, dy, q, s] of [[-92, 34, 13, 3], [-74, 62, 8, 5], [70, 70, 11, 7]] as const) b.put(x + dx * u, y + dy * u, u, s, [[boulder(q, s), c.edge, 6], [boulder(q, s), c.world2]]);
      cloud(1, 1.13, 34, 0.5, 75);
      cloud(2, 1.3, 38, 4.2, 79);
      // 從下緣和右上角伸進來的觸手，只在邊上
      for (const [tx, ty, len, wide, curl, rot] of [[0.03, 1.03, 250, 25, 1, 0.22], [0.98, 1.04, 210, 22, -1, -0.12], [1.05, 0.55, 150, 17, -1, -1.25], [-0.05, 0.36, 130, 15, 1, 1.35]] as const) {
        const [arm, cups] = tentacle(len, wide, curl);
        b.put(w * tx, h * ty, u, rot, [[arm, c.rim[0]!, 7], [arm, c.limb], [cups, c.cup]]);
      }
      if (rage) for (const p of rifts(b)) b.line(p, c.edge, 7 * u);
    },
    live(g, b, time) {
      const { w, h, u } = b;
      // 碎石慢慢往上飄，發怒時比較多也比較快
      const n = rage ? 12 : 5;
      const p = new Path2D();
      for (let i = 0; i < n; i++) {
        const v = (rage ? 26 : 8) * (0.5 + pick(i, 91));
        const span = h + 60 * u;
        const y = h + 30 * u - ((pick(i, 92) * span + time * v * u) % span);
        const x = w * pick(i, 93) + Math.sin(time * 0.5 + i) * 10 * u;
        p.addPath(PEBBLES[i % 3]!, new DOMMatrix().translate(x, y).rotate(time * 14 * (i % 2 ? 1 : -1) + i * 50).scale(u * (0.6 + 0.7 * pick(i, 94))));
      }
      g.strokeStyle = c.edge;
      g.lineWidth = 5 * u;
      g.stroke(p);
      g.fillStyle = c.world2;
      g.fill(p);
      if (!rage) return;
      // 裂縫一明一暗
      g.fillStyle = c.rift;
      g.globalAlpha = 0.74 + 0.24 * Math.sin(time * 3);
      for (const q of rifts(b)) g.fill(q);
      g.globalAlpha = 1;
    },
  };
}
const pebble = (seed: number) => boulder(9, seed);
/** 第一次用到才建立：測試會在沒有畫布的環境載入 */
let PEBBLES: Path2D[] = [];
let riftKey = '';
let riftPaths: Path2D[] = [];
/** 空間的裂縫：靠邊的兩道，加上碎星球中間那道 */
function rifts(b: Board): Path2D[] {
  const key = `${b.w}x${b.h}`;
  if (key === riftKey) return riftPaths;
  riftKey = key;
  const [x, y] = broken(b);
  riftPaths = ([[RIFTS[0], x, y, 0.95, 0.35], [RIFTS[0], b.w * 0.13, b.h * 0.6, 1, -0.2], [RIFTS[1], b.w * 0.86, b.h * 0.76, 1, 0.3]] as const).map(([d, px, py, k, rot]) => {
    const p = new Path2D();
    p.addPath(new Path2D(d), new DOMMatrix().translate(px, py).rotate((rot * 180) / Math.PI).scale(k * b.u));
    return p;
  });
  return riftPaths;
}

/** 全部的場景。名稱就是指定背景時用的代號 */
export const SCENES = { isles, ringed, rocks, whale, wreck, town, storm: storm(false), stormRage: storm(true) } satisfies Record<string, Scene>;
export type SceneId = keyof typeof SCENES;
/** 平常的波次照這個順序輪流 */
const ROTATION: readonly SceneId[] = ['isles', 'ringed', 'rocks', 'whale', 'wreck', 'town'];

export const isBossWave = (wave: number): boolean => wave > 0 && wave % WAVE.bossEvery === 0;
/** 沒有特別指定時，這一波用哪個場景 */
export function sceneFor(wave: number, rage = false): SceneId {
  if (isBossWave(wave)) return rage ? 'stormRage' : 'storm';
  const n = Math.max(0, wave - 1);
  return ROTATION[(n - Math.floor(n / WAVE.bossEvery)) % ROTATION.length]!;
}
function compile(id: SceneId, w: number, h: number): Board {
  if (!PEBBLES.length) PEBBLES = [1, 2, 3].map(pebble);
  const b = new Board(w, h);
  SCENES[id].paint(b);
  return b;
}
function paint(g: G, { ops }: Board): void {
  for (const [p, c, w] of ops) {
    if (w > 0) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.stroke(p);
    } else {
      g.fillStyle = c;
      g.fill(p);
    }
  }
}


const WIPE = 0.5;
const STRIPS = 14;

/** 現在這一波的背景。只用一張畫布：換景時直接在上面斜著擦過去 */
export class Backdrop {
  private c: HTMLCanvasElement | null = null;
  private g!: G;
  private id: SceneId | null = null;
  private key = '';
  private board!: Board;
  private next: Board | null = null;
  private done = 0;
  private wipeT = 0;

  /** 沒有正在換景 */
  shows(id: SceneId): boolean {
    return this.id === id && this.next === null;
  }

  draw(ctx: G, id: SceneId, w: number, h: number, dpr: number, dx: number, dy: number, dt: number, time: number): void {
    const key = `${w}x${h}@${dpr}`;
    if (key !== this.key || !this.c) {
      this.key = key;
      const cw = Math.round((w + EDGE * 2) * dpr);
      const ch = Math.round((h + EDGE * 2) * dpr);
      if (!this.c) [this.c, this.g] = sheet(cw, ch);
      this.c.width = cw;
      this.c.height = ch;
      this.g.lineJoin = this.g.lineCap = 'round';
      this.begin();
      paint(this.g, (this.board = compile(id, w, h)));
      this.id = id;
      this.next = null;
    } else if (id !== this.id) {
      this.id = id;
      this.next = this.board = compile(id, w, h);
      this.done = this.wipeT = 0;
    }
    if (this.next) this.wipe(w, h, dt);
    // 對齊整數像素，貼整張圖最快也最清楚
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const x = Math.round((clamp(dx, -EDGE, EDGE) - EDGE) * dpr);
    const y = Math.round((clamp(dy, -EDGE, EDGE) - EDGE) * dpr);
    ctx.drawImage(this.c, x, y);
    const { live }: Scene = SCENES[id];
    if (!live || this.next) return;
    ctx.lineJoin = 'round';
    ctx.setTransform(dpr, 0, 0, dpr, x + EDGE * dpr, y + EDGE * dpr);
    live(ctx, this.board, time);
  }

  private begin(): void {
    const d = Number(this.key.split('@')[1]);
    this.g.setTransform(d, 0, 0, d, EDGE * d, EDGE * d);
  }

  private wipe(w: number, h: number, dt: number): void {
    const { g } = this;
    this.wipeT += Math.min(dt, 1 / 30);
    const to = Math.min(STRIPS, Math.ceil((this.wipeT / WIPE) * STRIPS));
    this.begin();
    const lean = h * 0.35;
    const span = (w + lean + EDGE * 2) / STRIPS;
    if (to > this.done) {
      // 斜邊往前多蓋一點，不留接縫
      const x0 = -EDGE + this.done * span - 2;
      const x1 = -EDGE + to * span;
      g.save();
      g.beginPath();
      g.moveTo(x0, -EDGE);
      g.lineTo(x1, -EDGE);
      g.lineTo(x1 - lean, h + EDGE);
      g.lineTo(x0 - lean, h + EDGE);
      g.clip();
      paint(g, this.next!);
      g.restore();
      this.done = to;
    }
    if (this.done >= STRIPS) this.next = null;
  }
}

/** 成績圖用的一張方形背景 */
export function postcard(size: number, id: SceneId): HTMLCanvasElement {
  const [c, g] = sheet(size, size);
  const k = size / 640;
  g.scale(k, k);
  const b = compile(id, 640, 640);
  paint(g, b);
  (SCENES[id] as Scene).live?.(g, b, 0);
  return c;
}

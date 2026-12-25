import { WAVE } from '../sim/config.ts';
import { clamp } from '../sim/rules.ts';
import { disc, oval, pick, sheet, star, TAU, type G } from './ink.ts';

/**
 * 每一波的背景：平塗的大塊圖案，亮度壓得很低，不搶前景。
 * 一個景先整理成一串「路徑加顏色」，整張畫或一條一條擦上去都用同一份。
 */
type Op = readonly [path: Path2D, color: string, width: number];

class Board {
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
  put(x: number, y: number, k: number, rot: number, parts: readonly (readonly [Path2D | string, string, number?])[]): void {
    const m = new DOMMatrix().translate(x, y).rotate((rot * 180) / Math.PI).scale(k);
    for (const [d, c, w] of parts) {
      const p = new Path2D();
      p.addPath(typeof d === 'string' ? new Path2D(d) : d, m);
      this.ops.push([p, c, (w ?? 0) * k]);
    }
  }
  base(c: string): void {
    const p = new Path2D();
    p.rect(0, 0, this.w, this.h);
    this.fill(p, c);
  }
  /** 從一點散開的集中線 */
  rays(x: number, y: number, n: number, c: string, from: number, seed = 3): void {
    this.fill(rayPath(x, y, n, from, this.w + this.h, 0, seed), c);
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
  stars(n: number, c: string, seed: number): void {
    const p = new Path2D();
    for (let i = 0; i < n * this.u; i++) {
      const k = (i % 5 === 0 ? 1.35 : 0.75) * this.u ** 0.5;
      p.addPath(star(4, 1.6, 6), new DOMMatrix().translate(pick(i, seed) * this.w, pick(i, seed + 1) * this.h).scale(k));
    }
    this.fill(p, c);
  }
  cloud(x: number, y: number, k: number, c: string): void {
    const p = new Path2D();
    for (const [a, b, r] of [[-46, 6, 24], [-16, -10, 32], [24, -4, 28], [54, 10, 19]] as const) {
      p.moveTo(a + r, b);
      p.arc(a, b, r, 0, TAU);
    }
    p.rect(-46, 6, 100, 24);
    this.put(x, y, k * this.u, 0, [[p, c]]);
  }
  /** 有描邊的星球：兩個色階加幾個坑 */
  planet(x: number, y: number, r: number, edge: string, a: string, b: string): void {
    const shade = new Path2D();
    // 月牙形的暗面
    shade.arc(0, 0, r, -0.55, 2.2);
    shade.arc(-r * 0.34, -r * 0.3, r * 1.02, 1.75, -0.1, true);
    shade.closePath();
    const holes = new Path2D();
    for (const [hx, hy, hr] of [[-0.42, -0.3, 0.2], [0.12, -0.6, 0.13], [-0.1, 0.22, 0.12], [-0.66, 0.2, 0.09]] as const) {
      holes.moveTo((hx + hr) * r, hy * r);
      holes.arc(hx * r, hy * r, hr * r, 0, TAU);
    }
    this.put(x, y, this.u, 0, [[disc(0, 0, r), edge, 6], [disc(0, 0, r), a], [shade, b], [holes, b]]);
  }
}
function rayPath(x: number, y: number, n: number, from: number, len: number, turn: number, seed: number): Path2D {
  const p = new Path2D();
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * TAU + pick(i, seed) * 0.1;
    const q = 0.035 + pick(i, seed + 2) * 0.03;
    p.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from);
    p.lineTo(x + Math.cos(a - q) * len, y + Math.sin(a - q) * len);
    p.lineTo(x + Math.cos(a + q) * len, y + Math.sin(a + q) * len);
  }
  return p;
}

type Scene = (b: Board) => void;

/** 紫色雲海：放射線、網點、雲、小星球 */
const clouds: Scene = (b) => {
  const { w, h } = b;
  b.base('#2a2163');
  b.dots('#241b57', 0.42, 6.2);
  b.rays(w * 0.52, h * 0.32, 26, '#31276f', 96);
  b.cloud(w * 0.07, h * 0.665, 1.25, '#362b78');
  b.cloud(w * 0.97, h * 0.9, 1.6, '#362b78');
  b.cloud(w * 0.2, h * 0.965, 1.3, '#3b307f');
  b.planet(w * 0.94, h * 0.17, 40, '#1b1445', '#40348a', '#362b78');
  b.stars(24, '#5c50a0', 1);
};
/** 大環星：深藍底，左下一顆戴環的大行星 */
const ringed: Scene = (b) => {
  const { w, h, u } = b;
  b.base('#152c55');
  b.dots('#11264b', 0.5, 6);
  // 斜斜的流星尾巴
  const streak = new Path2D();
  for (let i = 0; i < 9 * u; i++) {
    const x = pick(i, 31) * w * 1.2;
    const y = pick(i, 32) * h;
    const l = (60 + pick(i, 33) * 120) * u;
    streak.moveTo(x, y);
    streak.lineTo(x - l, y + l * 0.55);
    streak.lineTo(x - l * 0.97, y + l * 0.55 + 4 * u);
    streak.lineTo(x + 2, y + 6 * u);
  }
  b.fill(streak, '#1a3564');
  const x = w * 0.16;
  const y = h * 0.78;
  const belt = (r: number, q: number, up: boolean) => {
    const p = new Path2D();
    p.ellipse(0, 0, r, r * 0.26, 0, up ? Math.PI : 0, up ? TAU : Math.PI);
    p.ellipse(0, 0, q, q * 0.22, 0, up ? TAU : Math.PI, up ? Math.PI : 0, true);
    p.closePath();
    return p;
  };
  b.put(x, y, u, -0.32, [[belt(168, 120, true), '#10244a', 6], [belt(168, 120, true), '#1e3c6d']]);
  b.planet(x, y, 92, '#10244a', '#1f3f70', '#193560');
  b.put(x, y, u, -0.32, [[belt(168, 120, false), '#10244a', 6], [belt(168, 120, false), '#24467c']]);
  b.planet(w * 0.86, h * 0.24, 22, '#10244a', '#1e3c6d', '#193560');
  b.stars(26, '#436da8', 11);
};
/** 隕石帶：莓紅底，滿天有坑的石頭 */
const rocks: Scene = (b) => {
  const { w, h, u } = b;
  b.base('#3a1a44');
  b.dots('#32153c', 0.36, 5.6);
  const n = Math.round(11 * u);
  for (let i = 0; i < n; i++) {
    // 斜斜的一條帶子，中間讓出來
    const t = (i + 0.5) / n;
    const side = i % 2 ? 1 : -1;
    const x = w * (0.5 + side * (0.3 + 0.24 * pick(i, 41)));
    const y = h * (t + 0.05 * (pick(i, 42) - 0.5));
    const r = 16 + 30 * pick(i, 43);
    const p = new Path2D();
    for (let j = 0; j < 9; j++) {
      const a = (j / 9) * TAU;
      const q = r * (0.8 + 0.34 * pick(j + i * 9, 44));
      p.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    p.closePath();
    const holes = new Path2D();
    for (const [hx, hy, hr] of [[-0.3, -0.2, 0.24], [0.32, 0.1, 0.17], [-0.05, 0.42, 0.13]] as const) {
      holes.moveTo((hx + hr) * r, hy * r);
      holes.arc(hx * r, hy * r, hr * r, 0, TAU);
    }
    b.put(x, y, u, pick(i, 45) * 6, [[p, '#260f2f', 6], [p, i % 3 ? '#4d2659' : '#552c62'], [holes, '#40204c']]);
  }
  b.stars(22, '#7d4d8c', 14);
};
/** 糖果漩渦：深青底，兩個大螺旋 */
const swirl: Scene = (b) => {
  const { w, h, u } = b;
  b.base('#0f3a49');
  b.dots('#0c323f', 0.45, 6);
  const spin = (x: number, y: number, r: number, n: number, dir: number, c: string) => {
    const p = new Path2D();
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU;
      const at = (t: number, off: number): [number, number] => {
        const a = a0 + dir * (t * 4.4 + off);
        return [Math.cos(a) * r * t, Math.sin(a) * r * t];
      };
      p.moveTo(0, 0);
      for (let k = 1; k <= 26; k++) p.lineTo(...at(k / 26, 0));
      for (let k = 26; k >= 1; k--) p.lineTo(...at(k / 26, 0.62 * Math.min(1, (1 - k / 26) * 3)));
      p.closePath();
    }
    b.put(x, y, u, 0, [[p, c]]);
  };
  spin(w * 0.86, h * 0.26, 210, 5, 1, '#144656');
  spin(w * 0.1, h * 0.82, 250, 5, -1, '#144656');
  const bubbles = new Path2D();
  for (let i = 0; i < 12 * u; i++) {
    const r = (4 + 11 * pick(i, 51)) * u;
    const x = pick(i, 52) * w;
    const y = pick(i, 53) * h;
    bubbles.moveTo(x + r, y);
    bubbles.arc(x, y, r, 0, TAU);
  }
  b.line(bubbles, '#1a5566', 3 * u);
  b.stars(18, '#2f7485', 17);
};
/** 太空廢船場：灰藍底，火箭、齒輪和衛星的影子 */
const junk: Scene = (b) => {
  const { w, h, u } = b;
  b.base('#272c4d');
  b.dots('#212644', 0.4, 5.8);
  const c = '#2f3459';
  const d = '#2a2e50';
  const e = '#1f2341';
  const gear = star(9, 34, 44, 0, () => 1);
  const wheel = (x: number, y: number, k: number, r: number) => b.put(x, y, k * u, r, [[gear, e, 7], [disc(0, 0, 36), e, 7], [gear, c], [disc(0, 0, 36), c], [disc(0, 0, 17), d], [disc(0, 0, 8), e]]);
  wheel(w * 0.05, h * 0.36, 1.5, 0.3);
  wheel(w * 0.98, h * 0.6, 1.15, 0.8);
  const body = 'M0 -92C30 -62 34 -20 30 40H-30C-34 -20 -30 -62 0 -92Z';
  const fins = 'M-30 2L-58 48V70L-30 48ZM30 2L58 48V70L30 48Z';
  b.put(w * 0.2, h * 0.8, u * 1.15, -0.55, [[fins, e, 7], [body, e, 7], [fins, d], [body, c], [disc(0, -22, 14), e, 5], [disc(0, -22, 14), d], ['M-30 16H30V28H-30Z', d]]);
  const wing = 'M-86 -17H-24V17H-86ZM24 -17H86V17H24Z';
  b.put(w * 0.82, h * 0.17, u * 0.85, 0.5, [[wing, e, 7], [wing, d], ['M-24 0H24', e, 9], ['M-20 -24H20V24H-20Z', e, 7], ['M-20 -24H20V24H-20Z', c], ['M-65 -17V17M-45 -17V17M45 -17V17M65 -17V17', c, 3], ['M0 -24V-44', e, 5], [disc(0, -46, 5), c]]);
  b.put(w * 0.72, h * 0.93, u, 0.2, [['M-60 20C-50 -14 50 -14 60 20Z', e, 7], ['M-60 20C-50 -14 50 -14 60 20Z', c], ['M-40 8H40', d, 6]]);
  b.stars(20, '#535b8c', 19);
};
/** 月面：靛藍的夜，下緣是滿是坑洞的大月亮 */
const moon: Scene = (b) => {
  const { w, h, u } = b;
  b.base('#1a2152');
  b.rays(w * 0.5, h * 1.05, 22, '#1f275c', 60, 7);
  const r = Math.max(w * 0.95, h * 0.5);
  const y = h * 0.84 + r;
  const hills = new Path2D();
  hills.moveTo(0, h);
  for (let i = 0; i <= 14; i++) hills.lineTo((i / 14) * w, h * (i % 2 ? 0.8 : 0.865) - pick(i, 61) * h * 0.035);
  hills.lineTo(w, h);
  b.line(hills, '#10153a', 6 * u);
  b.fill(hills, '#242c66');
  b.line(disc(w * 0.5, y, r), '#10153a', 7 * u);
  b.fill(disc(w * 0.5, y, r), '#2c3573');
  const holes = new Path2D();
  for (const [x, dy, k] of [[0.16, 0.945, 30], [0.4, 0.9, 20], [0.62, 0.97, 38], [0.86, 0.93, 24], [0.5, 0.985, 12]] as const) holes.addPath(oval(w * x, h * dy, k * u, k * u * 0.36));
  b.fill(holes, '#232b62');
  // 插在月面上的旗子
  b.put(w * 0.76, h * 0.885, u, 0.08, [['M0 0V-58', '#10153a', 6], ['M2 -56H38L29 -45L38 -34H2Z', '#10153a', 6], ['M2 -56H38L29 -45L38 -34H2Z', '#3b4588']]);
  b.planet(w * 0.14, h * 0.27, 30, '#10153a', '#343e80', '#2a3370');
  b.stars(30, '#4d5aa4', 23);
};
/** 頭目：近黑的洋紅，四邊長滿尖牙，像在牠嘴裡。放射線另外畫，跟著頭目走 */
const lair: Scene = (b) => {
  const { w, h, u } = b;
  b.base('#290d3d');
  b.dots('#220934', 0.3, 5.4);
  const jaws = (deep: number, c: string, seed: number) => {
    const p = new Path2D();
    const side = (n: number, put: (t: number, d: number) => [number, number]) => {
      p.moveTo(...put(0, -40));
      for (let i = 0; i < n; i++) {
        p.lineTo(...put(i / n, 0));
        p.lineTo(...put((i + 0.5) / n, deep * u * (0.6 + 0.6 * pick(i, seed))));
      }
      p.lineTo(...put(1, 0));
      p.lineTo(...put(1, -40));
      p.closePath();
    };
    const nx = Math.round(w / (54 * u));
    const ny = Math.round(h / (60 * u));
    side(nx, (t, d) => [t * w, d]);
    side(nx, (t, d) => [t * w, h - d]);
    side(ny, (t, d) => [d, t * h]);
    side(ny, (t, d) => [w - d, t * h]);
    b.fill(p, c);
  };
  jaws(104, '#33114b', 71);
  jaws(66, '#1a0628', 75);
  b.stars(18, '#6b2f86', 27);
};

const SCENES = [clouds, ringed, rocks, swirl, junk, moon];
export const isBossWave = (wave: number): boolean => wave > 0 && wave % WAVE.bossEvery === 0;
function sceneOf(wave: number): Scene {
  if (isBossWave(wave)) return lair;
  const n = Math.max(0, wave - 1);
  return SCENES[(n - Math.floor(n / WAVE.bossEvery)) % SCENES.length]!;
}
function compile(wave: number, w: number, h: number): Op[] {
  const b = new Board(w, h);
  sceneOf(wave)(b);
  return b.ops;
}
function paint(g: G, ops: Op[]): void {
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

/** 比畫面多畫的邊，給視差和震動用（CSS 像素） */
const EDGE = 20;
const WIPE = 0.5;
const STRIPS = 14;

/** 現在這一波的背景。只用一張畫布：換景時直接在上面斜著擦過去 */
export class Backdrop {
  private c: HTMLCanvasElement | null = null;
  private g!: G;
  private wave = -1;
  private key = '';
  private next: Op[] | null = null;
  private done = 0;
  private wipeT = 0;

  /** 沒有正在換景 */
  shows(wave: number): boolean {
    return this.wave === wave && this.next === null;
  }

  draw(ctx: G, wave: number, w: number, h: number, dpr: number, dx: number, dy: number, dt: number): void {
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
      paint(this.g, compile(wave, w, h));
      this.wave = wave;
      this.next = null;
    } else if (wave !== this.wave) {
      this.wave = wave;
      this.next = compile(wave, w, h);
      this.done = this.wipeT = 0;
    }
    if (this.next) this.wipe(w, h, dt);
    // 對齊整數像素，貼整張圖最快也最清楚
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.c, Math.round((clamp(dx, -EDGE, EDGE) - EDGE) * dpr), Math.round((clamp(dy, -EDGE, EDGE) - EDGE) * dpr));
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

/** 從頭目身上散開、慢慢轉的放射線 */
export function drawBossRays(g: G, x: number, y: number, w: number, h: number, u: number, time: number, rage: boolean, grow: number): void {
  g.globalAlpha = rage ? 0.42 : 0.3;
  g.fillStyle = rage ? '#7d1152' : '#58207c';
  g.fill(rayPath(x, y, rage ? 24 : 18, 60 * u, (w + h) * grow, time * (rage ? 0.16 : 0.06), 5));
  g.globalAlpha = 1;
}

/** 成績圖用的一張方形背景 */
export function postcard(size: number, wave: number): HTMLCanvasElement {
  const [c, g] = sheet(size, size);
  const k = size / 640;
  g.scale(k, k);
  paint(g, compile(wave, 640, 640));
  if (isBossWave(wave)) drawBossRays(g, 320, 250, 640, 640, 1, 0, false, 1);
  return c;
}

import { OUT } from './palette.ts';

/** 粗線卡通的畫筆：先描粗邊、再平塗、最多加一層硬邊陰影。沒有漸層、高光和打光。 */
export type G = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;
/** 標準描邊粗細（世界單位） */
export const W = 3.4;

const paths = new Map<string, Path2D>();
export function P(d: string): Path2D {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
}
const as = (d: Path2D | string): Path2D => (typeof d === 'string' ? P(d) : d);

export const disc = (x: number, y: number, r: number): Path2D => oval(x, y, r, r);
export function oval(x: number, y: number, a: number, b: number, rot = 0): Path2D {
  const p = new Path2D();
  p.ellipse(x, y, a, b, rot, 0, TAU);
  return p;
}
export function pill(x: number, y: number, w: number, h: number, r = Math.min(w, h) / 2): Path2D {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
}
/** 尖角與凹處交錯的星形；jag 讓每根刺長短不同 */
export function star(n: number, r0: number, r1: number, turn = 0, jag: (i: number) => number = () => 1): Path2D {
  const p = new Path2D();
  for (let i = 0; i < n * 2; i++) {
    const a = turn + (i / (n * 2)) * TAU;
    const r = i % 2 ? r0 : r1 * jag(i / 2);
    p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  p.closePath();
  return p;
}
/** 雲朵形：一圈大小不一的圓鼓起來。大面積的爆炸和底板都用它，不用尖角 */
export function puffy(n: number, a: number, b: number, bump: number, seed = 1): Path2D {
  const p = oval(0, 0, a, b);
  for (let i = 0; i < n; i++) {
    // 間距和大小都不規則，才不會像一朵花
    const t = ((i + 0.75 * pick(i, seed)) / n) * TAU;
    const r = bump * (0.55 + 0.95 * pick(i, seed + 1));
    p.moveTo(Math.cos(t) * a + r, Math.sin(t) * b);
    p.arc(Math.cos(t) * a, Math.sin(t) * b, r, 0, TAU);
  }
  return p;
}
/** 固定的假亂數，0 到 1 */
export const pick = (i: number, s: number): number => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

let hot = false;
/** 裡面畫的顏色都往白色推六成，墨線不變：被打到的那一瞬間 */
export function bright(f: () => void): void {
  hot = true;
  f();
  hot = false;
}
const lit = (c: string): string => (!hot || c === OUT ? c : `#${[1, 3, 5].map((k) => Math.round(255 - (255 - parseInt(c.slice(k, k + 2), 16)) * 0.4).toString(16).padStart(2, '0')).join('')}`);

export function fill(g: G, d: Path2D | string, c: string): void {
  g.fillStyle = lit(c);
  g.fill(as(d));
}
export function line(g: G, d: Path2D | string, c = OUT, w = 2): void {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.stroke(as(d));
}
/** 墨線加平塗。shade 是硬邊陰影：把亮面往 off 移，露出一塊暗面 */
export function ink(g: G, d: Path2D | string, c: string, shade?: string, off: readonly [number, number] = [2, -4], w = W): void {
  const p = as(d);
  line(g, p, OUT, w * 2);
  fill(g, p, shade ?? c);
  if (shade) inside(g, p, () => {
    g.translate(off[0], off[1]);
    fill(g, p, c);
  });
}
/** 只在這個形狀裡面畫 */
export function inside(g: G, d: Path2D | string, f: () => void): void {
  g.save();
  g.clip(as(d));
  f();
  g.restore();
}
/** 上下對稱各畫一次；s 是 1 的那次在上面（亮面） */
export function both(g: G, f: (s: 1 | -1) => void): void {
  f(1);
  g.save();
  g.scale(1, -1);
  f(-1);
  g.restore();
}
export function at(g: G, x: number, y: number, rot: number, k: number, f: () => void, ky = k): void {
  g.save();
  g.translate(x, y);
  if (rot) g.rotate(rot);
  g.scale(k, ky);
  f();
  g.restore();
}
/** 沿 a 方向伸縮，和物件本身的朝向無關：擠壓與拉伸都用它 */
export function squash(g: G, a: number, along: number, across: number): void {
  g.rotate(a);
  g.scale(along, across);
  g.rotate(-a);
}

// ---------- 小貼圖 ----------

export type Box = readonly [x0: number, y0: number, x1: number, y1: number];
export interface Art {
  box: Box;
  draw(g: G): void;
}
export interface Sprite {
  c: HTMLCanvasElement;
  x: number; y: number; w: number; h: number;
}
export function sheet(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const g = c.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  return [c, g];
}

/** 一整套貼圖：第一次用到才畫，s 是一單位幾像素。平塗的向量一張不到一毫秒 */
export class Sheet<K extends string> {
  private got = new Map<K, Sprite>();
  readonly s: number;
  /** 畫面上一單位實際是幾個像素；要對齊像素貼的東西用這個大小畫 */
  pixel = 1;
  private art: Record<K, Art>;

  constructor(s: number, art: Record<K, Art>) {
    this.s = s;
    this.art = art;
  }

  get(id: K): Sprite {
    let p = this.got.get(id);
    if (p) return p;
    const { box: [x, y, x1, y1], draw } = this.art[id];
    const [c, g] = sheet((x1 - x) * this.s, (y1 - y) * this.s);
    g.setTransform(this.s, 0, 0, this.s, -x * this.s, -y * this.s);
    draw(g);
    p = { c, x, y, w: c.width / this.s, h: c.height / this.s };
    this.got.set(id, p);
    return p;
  }

  /** 先畫好一張還沒用過的；都好了回傳 false */
  warm(ids: readonly K[]): boolean {
    const id = ids.find((k) => !this.got.has(k));
    if (id === undefined) return false;
    this.get(id);
    return true;
  }
}
/** 貼在目前座標的原點 */
export const stamp = (g: G, p: Sprite): void => g.drawImage(p.c, p.x, p.y, p.w, p.h);

import type { ShipId } from '../../src/sim/ships.ts';

/** 風格樣張共用：場面配置、小工具。只給 scripts/styles.ts 用，遊戲不會載入這裡。 */
export type G = CanvasRenderingContext2D;
export type FoeId = 'seeker' | 'gunner' | 'splitter' | 'mini';
export const TAU = Math.PI * 2;
/** 碰撞半徑，近看圖會畫出來對照 */
export const RADIUS = { ship: 14, seeker: 15, gunner: 17, splitter: 25, mini: 10, boss: 46, bullet: 7 };

/** 每種風格要會畫的東西。單位是世界單位，朝右，原點是碰撞圓心。 */
export interface Style {
  id: string;
  name: string;
  /** 背景和場地邊框，單位是 CSS 像素；hole 是頭目位置 */
  back(g: G, w: number, h: number, hole: { x: number; y: number }): void;
  frame(g: G, w: number, h: number): void;
  /** fire 是正在開火 */
  ship(g: G, id: ShipId, o: { hurt: boolean; fire: boolean }): void;
  /** ready 是出招前的蓄勢，0 到 1 */
  foe(g: G, id: FoeId, ready: number): void;
  /** 頭目面向玩家，不旋轉；look 是玩家方向 */
  boss(g: G, look: number, rage: boolean): void;
  bolt(g: G): void;
  bullet(g: G): void;
  shard(g: G): void;
  /** 擊破瞬間，約 0.08 秒時的樣子 */
  boom(g: G, id: FoeId): void;
  /** 砲手瞄準線、裂核衝刺路線、自己船周圍的冷卻環 */
  aim(g: G, len: number): void;
  lane(g: G, len: number, r: number): void;
  ring(g: G, k: number): void;
  icon(g: G, id: 'scatter' | 'tail' | 'mine'): void;
  /** 介面樣式 */
  css: string;
}

/** 場面：位置是場地比例。舊版、立體版和三種樣張都用這一份 */
export const LAYOUT = {
  view: { w: 390, h: 844 },
  ship: { at: [0.46, 0.83], aim: -1.25 },
  boss: { at: [0.52, 0.32], k: 0.35 },
  foes: [
    ['seeker', 0.17, 0.43, 1.0, 'move'], ['seeker', 0.86, 0.6, 2.3, 'move'], ['gunner', 0.85, 0.44, 2.25, 'aim'],
    ['splitter', 0.24, 0.6, 1.05, 'aim'], ['splitter', 0.8, 0.76, 3.6, 'move'], ['mini', 0.55, 0.55, 1.5, 'move'], ['mini', 0.1, 0.74, 0.3, 'move'],
  ] as [FoeId, number, number, number, 'move' | 'aim'][],
  shots: [[0.49, 0.765, -1.25], [0.515, 0.715, -1.25], [0.54, 0.665, -1.25], [0.565, 0.615, -1.25]] as [number, number, number][],
  bullets: [[0.33, 0.5], [0.66, 0.47], [0.75, 0.66], [0.4, 0.68], [0.62, 0.83], [0.2, 0.86], [0.92, 0.88], [0.45, 0.42]] as [number, number][],
  shards: [[0.3, 0.79], [0.72, 0.9], [0.12, 0.53]] as [number, number][],
  boom: { kind: 'gunner' as FoeId, at: [0.64, 0.7] as [number, number] },
};

export const P = (d: string) => new Path2D(d);
export const disc = (x: number, y: number, r: number): Path2D => {
  const p = new Path2D();
  p.arc(x, y, r, 0, TAU);
  return p;
};
export const oval = (x: number, y: number, a: number, b: number, rot = 0): Path2D => {
  const p = new Path2D();
  p.ellipse(x, y, a, b, rot, 0, TAU);
  return p;
};
export const pill = (x: number, y: number, w: number, h: number, r = Math.min(w, h) / 2): Path2D => {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
};
export function fill(g: G, p: Path2D | string, c: string | CanvasGradient): void {
  g.fillStyle = c;
  g.fill(typeof p === 'string' ? P(p) : p);
}
export function line(g: G, p: Path2D | string, c: string, w: number): void {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.stroke(typeof p === 'string' ? P(p) : p);
}
/** 上下對稱各畫一次 */
export function both(g: G, f: (side: 1 | -1) => void): void {
  f(1);
  g.save();
  g.scale(1, -1);
  f(-1);
  g.restore();
}
export function at(g: G, x: number, y: number, rot: number, k: number, f: () => void): void {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(k, k);
  f();
  g.restore();
}
/** 只在這個形狀裡面畫 */
export function inside(g: G, p: Path2D | string, f: () => void): void {
  g.save();
  g.clip(typeof p === 'string' ? P(p) : p);
  f();
  g.restore();
}
/** 尖角與圓谷交錯的星形 */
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
/** 斜的環繞過本體：環先整圈畫好，再用這個範圍裁本體，前半圈自然留在上面，不會有接縫 */
export function behindBelt(g: G, tilt: number, cut: number, inner: [number, number], outer: [number, number], f: () => void): void {
  const p = new Path2D();
  p.moveTo(-300, -300);
  p.lineTo(300, -300);
  p.lineTo(300, cut);
  p.ellipse(0, cut, inner[0], inner[1], 0, 0, Math.PI);
  p.lineTo(-300, cut);
  p.closePath();
  p.moveTo(-300, 300);
  p.lineTo(-300, cut);
  p.ellipse(0, cut, outer[0], outer[1], 0, Math.PI, 0, true);
  p.lineTo(300, cut);
  p.lineTo(300, 300);
  p.closePath();
  g.save();
  g.rotate(tilt);
  g.clip(p);
  g.rotate(-tilt);
  f();
  g.restore();
}
/** 固定的假亂數 */
export const pick = (i: number, s: number): number => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

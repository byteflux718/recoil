import { COURSE, TERRAIN } from '../sim/config.ts';
import { exitOpen } from '../sim/course.ts';
import type { Shape } from '../sim/levels.ts';
import { middle } from '../sim/terrain.ts';
import type { Cargo, LiveBlock, World } from '../sim/types.ts';
import { disc, fill, ink, inside, line, oval, P, pick, pill, TAU, W, type G } from './ink.ts';
import { COLOR, OUT, WHITE } from './palette.ts';

/**
 * 關卡的地形和目標物：牆、反彈牆、尖刺、箱子、風、傳送門、出口、貨艙。
 * 辨識靠形狀，不只靠顏色：
 *   牆是鋪了鉚釘的鋼板；反彈牆是有彈簧紋的藍色橡皮；尖刺是一排白牙；箱子有木板和釘子，越打越裂。
 * 都用墨色粗描邊，背景裝飾不用墨色，所以不會混在一起；橘紅只留給敵彈。
 */
const C = {
  wall: '#8d88bd', wallDark: '#5f5a92', seam: '#4b4678',
  rubber: '#4a78ff', rubberDark: '#2c4fc4', spring: '#cfe0ff',
  gum: '#8c1c4a', gumDark: '#5e1133',
  wood: '#cf9455', woodDark: '#94602f', grain: '#6e4420',
  wind: '#d9d2ff', gate: ['#ffcf9e', '#a9dcff', '#d3f59a'], hole: '#241a4d', tie: '#a89fe0',
};

function path(s: Shape, grow = 0, round = 7): Path2D {
  if (s.at === 'box') return pill(s.x - grow, s.y - grow, s.w + grow * 2, s.h + grow * 2, Math.max(0, Math.min(round, s.w / 2 + grow, s.h / 2 + grow)));
  if (s.at === 'disc') return disc(s.x, s.y, s.r + grow);
  const p = new Path2D();
  const a = Math.atan2(s.y1 - s.y, s.x1 - s.x);
  p.arc(s.x, s.y, s.r + grow, a + Math.PI / 2, a - Math.PI / 2);
  p.arc(s.x1, s.y1, s.r + grow, a - Math.PI / 2, a + Math.PI / 2);
  p.closePath();
  return p;
}
/** 沿著長軸的座標系：u 沿著長邊、v 是厚度，方便排花紋 */
function axis(s: Shape): { x: number; y: number; a: number; long: number; thick: number } {
  const { x, y } = middle(s);
  if (s.at === 'disc') return { x, y, a: 0, long: s.r * 2, thick: s.r * 2 };
  if (s.at === 'bar') return { x, y, a: Math.atan2(s.y1 - s.y, s.x1 - s.x), long: Math.hypot(s.x1 - s.x, s.y1 - s.y) + s.r * 2, thick: s.r * 2 };
  return s.w >= s.h ? { x, y, a: 0, long: s.w, thick: s.h } : { x, y, a: Math.PI / 2, long: s.h, thick: s.w };
}

export class TerrainArt {
  private world: World | null = null;
  private walls: Path2D | null = null;
  private seams = new Path2D();
  private bolts = new Path2D();
  private paths = new WeakMap<LiveBlock, { body: Path2D; more: Path2D }>();

  /** 在敵人、子彈和船的下面畫。flip 是直向時 x、y 對調；time 在減少動態效果時傳 0 */
  draw(g: G, world: World, flip: boolean, time: number): void {
    const { terrain: t, course: c } = world;
    if (!c) return;
    if (this.world !== world) {
      this.world = world;
      this.walls = null;
    }
    g.save();
    g.lineCap = g.lineJoin = 'round';
    if (t) for (const [i, w] of t.winds.entries()) this.wind(g, w, i, time);
    if (c.level.goal.kind === 'escort') this.rail(g, c.level.goal.path);
    if (t) {
      t.gates.forEach((q, i) => this.gate(g, q.x, q.y, i, flip, time));
      this.steel(g, t.blocks);
      for (const b of t.blocks) if (b.kind === 'spikes') this.spikes(g, b);
      for (const b of t.blocks) if (b.kind === 'bumper') this.rubber(g, b);
      for (const b of t.blocks) if (b.kind === 'crate') this.crate(g, b);
    }
    if (c.level.goal.kind === 'exit') this.exit(g, c.level.goal.x, c.level.goal.y, exitOpen(world) || c.outro > 0 || c.result?.win === true, flip, time);
    if (c.cargo) this.cargo(g, c.cargo, flip, time);
    g.restore();
  }

  /** 實心牆不會變：路徑只算一次，全部一起塗 */
  private steel(g: G, blocks: readonly LiveBlock[]): void {
    if (!this.walls) {
      this.walls = new Path2D();
      this.seams = new Path2D();
      this.bolts = new Path2D();
      for (const b of blocks) {
        if (b.kind !== 'wall') continue;
        this.walls.addPath(path(b));
        const { x, y, a, long, thick } = axis(b);
        const m = new DOMMatrix().translate(x, y).rotate((a * 180) / Math.PI);
        const n = Math.max(1, Math.round(long / 92));
        const seams = new Path2D();
        const bolts = new Path2D();
        for (let i = 1; i < n; i++) {
          const u = (i / n - 0.5) * long;
          seams.moveTo(u, -thick / 2);
          seams.lineTo(u, thick / 2);
        }
        for (let i = 0; i < n; i++) for (const e of [-1, 1]) {
          const u = ((i + 0.5) / n - 0.5) * long + e * (long / n / 2 - 11);
          for (const v of thick > 60 ? [-thick / 2 + 13, thick / 2 - 13] : [0]) {
            bolts.moveTo(u + 2.6, v);
            bolts.arc(u, v, 2.6, 0, TAU);
          }
        }
        this.seams.addPath(seams, m);
        this.bolts.addPath(bolts, m);
      }
    }
    line(g, this.walls, OUT, W * 2);
    fill(g, this.walls, C.wallDark);
    inside(g, this.walls, () => {
      g.translate(-5, -5);
      fill(g, this.walls!, C.wall);
      g.translate(5, 5);
      line(g, this.seams, C.seam, 3);
      fill(g, this.bolts, C.seam);
    });
  }

  private cached(b: LiveBlock, make: () => { body: Path2D; more: Path2D }): { body: Path2D; more: Path2D } {
    let p = this.paths.get(b);
    if (!p) this.paths.set(b, (p = make()));
    return p;
  }

  /** 橡皮：彈簧紋，被撞到時鼓一下 */
  private rubber(g: G, b: LiveBlock): void {
    const { x, y, a, long, thick } = axis(b);
    const { body, more } = this.cached(b, () => {
      const spring = new Path2D();
      const n = Math.max(3, Math.round(long / 17));
      for (let i = 0; i <= n; i++) {
        const u = (i / n - 0.5) * (long - thick);
        const v = (i % 2 ? 0.24 : -0.24) * thick;
        if (i) spring.lineTo(u, v);
        else spring.moveTo(u, v);
      }
      return { body: pill(-long / 2, -thick / 2, long, thick), more: spring };
    });
    g.save();
    g.translate(x, y);
    g.rotate(a);
    if (b.flash > 0) g.scale(1, 1 + b.flash * 3.4);
    ink(g, body, C.rubber, C.rubberDark, [0, -thick * 0.22]);
    line(g, more, C.spring, 4);
    g.restore();
  }

  /** 尖刺：深紅底座，四周露出一圈白牙。牙尖就是會扎到的位置 */
  private spikes(g: G, b: LiveBlock): void {
    const { body, more } = this.cached(b, () => {
      const teeth = new Path2D();
      const long = 16;
      for (const [x0, y0, x1, y1] of edges(b)) {
        const d = Math.hypot(x1 - x0, y1 - y0);
        const n = Math.max(1, Math.round(d / 24));
        const ux = (x1 - x0) / d;
        const uy = (y1 - y0) / d;
        for (let i = 0; i < n; i++) {
          const s0 = (i / n) * d;
          const s1 = ((i + 1) / n) * d;
          // 底邊縮進去，尖端正好在碰撞邊界上
          teeth.moveTo(x0 + ux * s0 - uy * long, y0 + uy * s0 + ux * long);
          teeth.lineTo(x0 + (ux * (s0 + s1)) / 2 + uy * 2, y0 + (uy * (s0 + s1)) / 2 - ux * 2);
          teeth.lineTo(x0 + ux * s1 - uy * long, y0 + uy * s1 + ux * long);
          teeth.closePath();
        }
      }
      return { body: path(b, -9, 5), more: teeth };
    });
    line(g, more, OUT, 6.8);
    fill(g, more, WHITE);
    ink(g, body, C.gum, C.gumDark, [-2, -3], 2.4);
  }

  /** 箱子：木板加交叉的木條，耐久越低裂痕越多 */
  private crate(g: G, b: LiveBlock): void {
    const s = b.at === 'box' ? b : null;
    if (!s) return;
    const { body, more } = this.cached(b, () => {
      const frame = new Path2D();
      const p = 9;
      frame.rect(s.x + p, s.y + p, s.w - p * 2, s.h - p * 2);
      frame.moveTo(s.x + p, s.y + p);
      frame.lineTo(s.x + s.w - p, s.y + s.h - p);
      frame.moveTo(s.x + s.w - p, s.y + p);
      frame.lineTo(s.x + p, s.y + s.h - p);
      return { body: path(b, -1, 4), more: frame };
    });
    g.save();
    if (b.flash > 0) g.translate(Math.sin(b.flash * 90) * 2.4, 0);
    ink(g, body, b.flash > 0.05 ? '#f0c48e' : C.wood, C.woodDark, [-3, -4]);
    line(g, more, C.grain, 3);
    const hurt = 1 - b.life / (b.hp ?? TERRAIN.crateHp);
    const cracks = new Path2D();
    for (let i = 0; i < Math.ceil(hurt * 4); i++) {
      let x = s.x + s.w * (0.25 + 0.5 * pick(i, 3));
      let y = s.y + s.h * (0.15 + 0.7 * pick(i, 5));
      cracks.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        x += (pick(i * 5 + k, 7) - 0.5) * 24;
        y += (pick(i * 5 + k, 9) - 0.5) * 24;
        cracks.lineTo(x, y);
      }
    }
    line(g, cracks, OUT, 3.4);
    g.restore();
  }

  /** 風：平行的短線往同一個方向飄，前端有小箭頭 */
  private wind(g: G, w: { x: number; y: number; w: number; h: number; vx: number; vy: number }, id: number, time: number): void {
    const v = Math.hypot(w.vx, w.vy);
    const ux = w.vx / v;
    const uy = w.vy / v;
    const long = Math.abs(ux) * w.w + Math.abs(uy) * w.h;
    const wide = Math.abs(uy) * w.w + Math.abs(ux) * w.h;
    const lines = new Path2D();
    const heads = new Path2D();
    const n = Math.round((w.w * w.h) / 26000);
    for (let i = 0; i < n; i++) {
      const side = ((i + 0.2 + 0.6 * pick(i, id + 2)) / n - 0.5) * wide;
      const at = ((pick(i, id + 5) * long + time * v * (0.9 + 0.5 * pick(i, id + 8))) % long) - long / 2;
      const size = (22 + 26 * pick(i, id + 11)) * Math.min(1, (long / 2 - Math.abs(at)) / 60);
      if (size < 6) continue;
      const x = w.x + w.w / 2 + ux * at - uy * side;
      const y = w.y + w.h / 2 + uy * at + ux * side;
      lines.moveTo(x - ux * size, y - uy * size);
      lines.lineTo(x, y);
      heads.moveTo(x - ux * 8 - uy * 6, y - uy * 8 + ux * 6);
      heads.lineTo(x, y);
      heads.lineTo(x - ux * 8 + uy * 6, y - uy * 8 - ux * 6);
    }
    g.globalAlpha = 0.5;
    line(g, lines, C.wind, 3);
    line(g, heads, C.wind, 3);
    g.globalAlpha = 1;
  }

  /** 傳送門：同一對用同一個顏色和同一個記號 */
  private gate(g: G, x: number, y: number, i: number, flip: boolean, time: number): void {
    const pair = i >> 1;
    const color = C.gate[pair % C.gate.length]!;
    const r = TERRAIN.gateR + 4;
    ink(g, disc(x, y, r), color);
    line(g, disc(x, y, r - 9), OUT, 3);
    fill(g, disc(x, y, r - 9), C.hole);
    // 往裡面轉的兩道弧
    const swirl = new Path2D();
    for (const k of [0, 1]) {
      const a = time * 2.4 + k * Math.PI;
      swirl.moveTo(x + Math.cos(a) * 20, y + Math.sin(a) * 20);
      swirl.arc(x, y, 20, a, a + 1.5);
    }
    line(g, swirl, color, 3.4);
    upright(g, x, y, flip, () => fill(g, pair % 2 ? P('M-8 -8H8V8H-8Z') : P('M0 -10L10 7H-10Z'), color));
  }

  /** 出口：黑白格子的環，像終點線；還沒開時中間是鎖 */
  private exit(g: G, x: number, y: number, open: boolean, flip: boolean, time: number): void {
    const r = COURSE.exitR + 6;
    line(g, disc(x, y, r), OUT, W * 2);
    fill(g, disc(x, y, r), open ? WHITE : '#8f8bb5');
    const dark = new Path2D();
    const turn = open ? time * 0.5 : 0;
    for (let i = 0; i < 8; i++) {
      const a = turn + (i * TAU) / 8;
      dark.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      dark.arc(x, y, r, a, a + TAU / 16);
      dark.arc(x, y, r - 12, a + TAU / 16, a, true);
      dark.closePath();
    }
    fill(g, dark, OUT);
    line(g, disc(x, y, r - 12), OUT, 3.4);
    fill(g, disc(x, y, r - 12), open ? '#3b2f86' : C.hole);
    if (!open) {
      upright(g, x, y, flip, () => {
        line(g, P('M-7 -3V-9A7 7 0 0 1 7 -9V-3'), OUT, 8);
        line(g, P('M-7 -3V-9A7 7 0 0 1 7 -9V-3'), '#c9c4ea', 3.6);
        ink(g, P('M-11 -3H11V13H-11Z'), '#c9c4ea', '#8f8bb5', [-2, -3], 2.4);
        fill(g, disc(0, 5, 2.8), OUT);
      });
      return;
    }
    // 旗子跳一跳，叫人過來
    upright(g, x, y + 0, flip, () => {
      g.translate(0, Math.abs(Math.sin(time * 4)) * -4);
      line(g, P('M-7 15V-17'), OUT, 6);
      line(g, P('M-7 15V-17'), WHITE, 2.4);
      ink(g, P('M-6 -17L15 -9L-6 -1Z'), COLOR.pop, '#e0a92c', [-1, -3], 2.4);
    });
  }

  /** 貨艙的軌道：枕木加一條線，終點是格子旗柱 */
  private rail(g: G, way: readonly (readonly [number, number])[]): void {
    const track = new Path2D();
    const ties = new Path2D();
    way.forEach(([x, y], i) => {
      if (!i) return void track.moveTo(x, y);
      track.lineTo(x, y);
      const [px, py] = way[i - 1]!;
      const d = Math.hypot(x - px, y - py);
      const ux = (x - px) / d;
      const uy = (y - py) / d;
      for (let s = 12; s < d; s += 24) {
        ties.moveTo(px + ux * s - uy * 9, py + uy * s + ux * 9);
        ties.lineTo(px + ux * s + uy * 9, py + uy * s - ux * 9);
      }
    });
    g.globalAlpha = 0.75;
    line(g, ties, OUT, 7);
    line(g, ties, C.tie, 3);
    line(g, track, OUT, 7);
    line(g, track, C.tie, 3);
    g.globalAlpha = 1;
    const [x, y] = way.at(-1)!;
    ink(g, disc(x, y, 30), WHITE);
    const dark = new Path2D();
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      dark.moveTo(x, y);
      dark.arc(x, y, 30, a, a + TAU / 12);
      dark.closePath();
    }
    fill(g, dark, OUT);
    ink(g, disc(x, y, 15), COLOR.pop, undefined, undefined, 2.4);
  }

  /** 貨艙：自己人的白色加青色，圓滾滾的小車，頭上一排血量 */
  private cargo(g: G, q: Cargo, flip: boolean, time: number): void {
    const rush = Math.min(1, q.boost / 90);
    g.save();
    if (q.safe > 0 && Math.floor(time * 14) % 2 === 0) g.globalAlpha = 0.55;
    g.translate(q.x, q.y);
    g.save();
    g.rotate(q.angle);
    g.scale(1 + 0.1 * rush, 1 - 0.08 * rush);
    for (const v of [-19, 19]) for (const u of [-13, 13]) ink(g, disc(u, v, 6), COLOR.steel, COLOR.steel2, [-1, -2], 2.6);
    ink(g, pill(-26, -20, 52, 40, 13), WHITE, '#b9c3e6', [-2, -4]);
    fill(g, P('M4 -20H10V20H4ZM-10 -20H-4V20H-10Z'), COLOR.ship);
    g.restore();
    upright(g, 0, 0, flip, () => {
      const scared = q.safe > 0;
      ink(g, oval(-8, -2, 6, scared ? 8 : 6.5), WHITE, undefined, undefined, 2);
      ink(g, oval(8, -2, 6, scared ? 8 : 6.5), WHITE, undefined, undefined, 2);
      fill(g, disc(-7, -1, 2.8), OUT);
      fill(g, disc(7, -1, 2.8), OUT);
      line(g, scared ? P('M-4 11Q0 7 4 11') : P('M-5 9Q0 13 5 9'), OUT, 2.6);
      for (let i = 0; i < q.maxHp; i++) {
        const x = (i - (q.maxHp - 1) / 2) * 12;
        ink(g, pill(x - 4, -44, 8, 10, 3), i < q.hp ? COLOR.ship : '#4b4872', undefined, undefined, 2.2);
      }
    });
    g.restore();
  }
}

/** 畫不能跟著座標對調的東西 */
function upright(g: G, x: number, y: number, flip: boolean, f: () => void): void {
  g.save();
  g.translate(x, y);
  if (flip) g.transform(0, 1, 1, 0, 0, 0);
  f();
  g.restore();
}

/** 形狀外圍的邊，順著走時外面在左手邊；圓和長條的弧用短線段接 */
function edges(s: Shape): [number, number, number, number][] {
  const pts: [number, number][] = [];
  if (s.at === 'box') pts.push([s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]);
  else {
    const [x1, y1] = s.at === 'bar' ? [s.x1, s.y1] : [s.x, s.y];
    const a = Math.atan2(y1 - s.y, x1 - s.x);
    const n = Math.max(4, Math.round((Math.PI * s.r) / 19));
    for (let i = 0; i <= n; i++) pts.push([x1 + Math.cos(a - Math.PI / 2 + (i / n) * Math.PI) * s.r, y1 + Math.sin(a - Math.PI / 2 + (i / n) * Math.PI) * s.r]);
    for (let i = 0; i <= n; i++) pts.push([s.x + Math.cos(a + Math.PI / 2 + (i / n) * Math.PI) * s.r, s.y + Math.sin(a + Math.PI / 2 + (i / n) * Math.PI) * s.r]);
  }
  return pts.map((p, i) => [...p, ...pts[(i + 1) % pts.length]!] as [number, number, number, number]).filter(([a, b, c, d]) => Math.hypot(c - a, d - b) > 1);
}

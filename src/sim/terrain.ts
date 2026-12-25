import { TERRAIN } from './config.ts';
import type { Level, Shape } from './levels.ts';
import { clamp } from './rules.ts';
import type { Body, LiveBlock, Nav, Terrain, World } from './types.ts';

/**
 * 地形的幾何、碰撞和找路。所有形狀都換算成「到表面的距離和方向」，圓形的東西碰到什麼都用同一套算法。
 *
 * 不會穿牆的理由：每一步最多移動 8.2 單位（船）或 10.5 單位（子彈）。船和敵人的半徑都比一步大，
 * 圓心還在牆外就會被推回來；子彈走的是整條線段，不看單一位置。牆至少要多厚由關卡檢查負責。
 */
export interface Contact {
  /** 圓心到表面的距離；負的是在裡面 */
  d: number;
  nx: number;
  ny: number;
}

/** 點到形狀表面的距離，以及往外的方向 */
export function probe(s: Shape, x: number, y: number): Contact {
  if (s.at === 'box') {
    const hx = s.w / 2;
    const hy = s.h / 2;
    const dx = x - s.x - hx;
    const dy = y - s.y - hy;
    const qx = Math.abs(dx) - hx;
    const qy = Math.abs(dy) - hy;
    const sx = dx < 0 ? -1 : 1;
    const sy = dy < 0 ? -1 : 1;
    if (qx > 0 && qy > 0) {
      const d = Math.hypot(qx, qy);
      return { d, nx: (sx * qx) / d, ny: (sy * qy) / d };
    }
    return qx > qy ? { d: qx, nx: sx, ny: 0 } : { d: qy, nx: 0, ny: sy };
  }
  let cx = s.x;
  let cy = s.y;
  if (s.at === 'bar') {
    const ax = s.x1 - s.x;
    const ay = s.y1 - s.y;
    const t = clamp(((x - s.x) * ax + (y - s.y) * ay) / (ax * ax + ay * ay || 1), 0, 1);
    cx += ax * t;
    cy += ay * t;
  }
  const d = Math.hypot(x - cx, y - cy);
  // 正好在中心線上時隨便選一個固定的方向
  return d === 0 ? { d: -s.r, nx: 0, ny: -1 } : { d: d - s.r, nx: (x - cx) / d, ny: (y - cy) / d };
}

export interface Hit extends Contact {
  block: LiveBlock;
}
/** 離最近的地形多遠。空曠時回傳 null */
export function nearestBlock(t: Terrain, x: number, y: number): Hit | null {
  let block: LiveBlock | null = null;
  let best = Infinity;
  for (const b of t.blocks) {
    // 外框就比目前最近的遠，不用細算
    const far = b.at === 'box' ? Math.max(b.x - x, x - b.x - b.w, b.y - y, y - b.y - b.h)
      : b.at === 'bar' ? Math.max(Math.min(b.x, b.x1) - x, x - Math.max(b.x, b.x1), Math.min(b.y, b.y1) - y, y - Math.max(b.y, b.y1)) - b.r : -Infinity;
    if (far >= best) continue;
    const { d } = probe(b, x, y);
    if (d >= best) continue;
    best = d;
    block = b;
  }
  return block && { ...probe(block, x, y), block };
}

export interface March {
  x: number; y: number;
  hit: Hit;
}
/** 半徑 r 的圓沿線段走，第一個碰到什麼。一路暢通回傳 null */
export function march(t: Terrain, x0: number, y0: number, x1: number, y1: number, r: number): March | null {
  const len = Math.hypot(x1 - x0, y1 - y0);
  let at = 0;
  // 每次前進「到最近表面的距離」，所以不可能跳過薄牆
  for (let i = 0; i < 200; i++) {
    const k = len === 0 ? 0 : at / len;
    const x = x0 + (x1 - x0) * k;
    const y = y0 + (y1 - y0) * k;
    const hit = nearestBlock(t, x, y);
    if (!hit) return null;
    const gap = hit.d - r;
    if (gap <= 0.01) {
      // 正在離開的方向不算碰到，剛反彈完才不會又撞一次
      if (len === 0 || (x1 - x0) * hit.nx + (y1 - y0) * hit.ny < 0) return { x, y, hit };
      at += 1;
    } else at += Math.max(gap, 0.25);
    if (at >= len) return null;
  }
  return null;
}
/** 兩點之間沒有被地形擋住；r 是走過去的東西有多寬 */
export const sees = (t: Terrain | null, x0: number, y0: number, x1: number, y1: number, r = 0): boolean => {
  if (!t) return true;
  const len = Math.hypot(x1 - x0, y1 - y0);
  let at = 0;
  while (at < len) {
    const hit = nearestBlock(t, x0 + ((x1 - x0) * at) / len, y0 + ((y1 - y0) * at) / len);
    if (!hit) return true;
    if (hit.d <= r) return false;
    at += Math.max(1, hit.d - r);
  }
  return true;
};

export interface Bump {
  block: LiveBlock;
  x: number; y: number; nx: number; ny: number;
  /** 撞上去的速度 */
  speed: number;
}
/**
 * 把圓推出地形並反彈，回傳撞得最重的一次。keep 是一般牆的反彈比例。
 * 角落可能同時碰到兩塊，所以重複幾次；真的夾住就退回上一步的位置。
 */
export function collide(t: Terrain, b: Body, keep: number): Bump | null {
  let best: Bump | null = null;
  for (let i = 0; i < 6; i++) {
    const hit = nearestBlock(t, b.x, b.y);
    if (!hit || hit.d >= b.r - 1e-6) return best;
    const { nx, ny, block } = hit;
    b.x += nx * (b.r - hit.d);
    b.y += ny * (b.r - hit.d);
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const { bumper, spikeKeep } = TERRAIN;
      const out = block.kind === 'bumper' ? Math.max(-vn * bumper.keep, bumper.min) : -vn * (block.kind === 'spikes' ? spikeKeep : keep);
      b.vx += (out - vn) * nx;
      b.vy += (out - vn) * ny;
    }
    if (!best || -vn > best.speed) best = { block, x: b.x - nx * b.r, y: b.y - ny * b.r, nx, ny, speed: Math.max(0, -vn) };
  }
  const hit = nearestBlock(t, b.x, b.y);
  if (hit && hit.d < b.r - 2) {
    b.x = b.px;
    b.y = b.py;
    b.vx = b.vy = 0;
  }
  return best;
}

/** 這個位置的風速；沒有風是 null */
export function windAt(t: Terrain, x: number, y: number): { vx: number; vy: number } | null {
  let vx = 0;
  let vy = 0;
  for (const w of t.winds) {
    if (x < w.x || y < w.y || x > w.x + w.w || y > w.y + w.h) continue;
    vx += w.vx;
    vy += w.vy;
  }
  return vx || vy ? { vx, vy } : null;
}
/** 風把東西的速度拉向風速；grip 是每秒拉多少 */
export function blow(t: Terrain, b: Body, grip: number, dt: number): void {
  const w = windAt(t, b.x, b.y);
  if (!w) return;
  const k = 1 - Math.exp(-grip * dt);
  b.vx += (w.vx - b.vx) * k;
  b.vy += (w.vy - b.vy) * k;
}

/** 進了傳送門就移到另一邊，速度和相對位置不變。回傳有沒有傳送 */
export function teleport(t: Terrain, b: Body): boolean {
  if (b.gate !== undefined) {
    const g = t.gates[b.gate]!;
    if (Math.hypot(b.x - g.x, b.y - g.y) > TERRAIN.gateR + 4) delete b.gate;
    return false;
  }
  for (const g of t.gates) {
    if (Math.hypot(b.x - g.x, b.y - g.y) > TERRAIN.gateR) continue;
    const out = t.gates[g.to]!;
    const dx = out.x - g.x;
    const dy = out.y - g.y;
    b.x += dx;
    b.y += dy;
    b.px = b.x;
    b.py = b.y;
    b.gate = g.to;
    return true;
  }
  return false;
}

// ---------- 找路 ----------

const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]] as const;

/** 每一格的代價：靠牆太近不能走，尖刺旁邊能不走就不走。crates 是箱子格的代價，0 是不能走 */
export function tolls(w: number, h: number, t: Terrain, crates = 0): Pick<Nav, 'cols' | 'rows' | 'toll'> {
  const { cell, clearance } = TERRAIN;
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const toll: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cell;
      const y = (j + 0.5) * cell;
      let v = 1;
      for (const b of t.blocks) {
        const { d } = probe(b, x, y);
        if (d < clearance) v = b.kind === 'crate' && crates && v ? Math.max(v, crates) : 0;
        else if (d < 44 && b.kind === 'spikes' && v) v = Math.max(v, 4);
        if (!v) break;
      }
      toll.push(v);
    }
  }
  return { cols, rows, toll };
}

/** 從目標往外算每一格的距離和下一步。傳送門的兩邊相連 */
export function route(nav: Pick<Nav, 'cols' | 'rows' | 'toll'>, t: Terrain, tx: number, ty: number): Nav {
  const { cols, rows, toll } = nav;
  const cost = new Array<number>(cols * rows).fill(Infinity);
  const next = new Array<number>(cols * rows).fill(-1);
  const buckets: number[][] = [];
  const add = (c: number, v: number, from: number) => {
    if (v >= cost[c]!) return;
    cost[c] = v;
    next[c] = from;
    (buckets[v] ??= []).push(c);
  };
  const links = new Map<number, number>();
  t.gates.forEach((g) => links.set(cellAt(nav, g.x, g.y), cellAt(nav, t.gates[g.to]!.x, t.gates[g.to]!.y)));
  add(cellAt(nav, tx, ty), 0, -1);
  for (let v = 0; v < buckets.length; v++) {
    const list = buckets[v];
    if (!list) continue;
    for (const c of list) {
      if (cost[c] !== v) continue;
      const x = c % cols;
      const y = (c - x) / cols;
      for (const [dx, dy, d] of DIRS) {
        const i = x + dx;
        const j = y + dy;
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
        const n = j * cols + i;
        if (!toll[n]) continue;
        // 斜走不能擦過牆角
        if (dx && dy && (!toll[y * cols + i] || !toll[j * cols + x])) continue;
        add(n, v + d * toll[n]!, c);
      }
      const over = links.get(c);
      if (over !== undefined) add(over, v + 10, c);
    }
  }
  return { cols, rows, toll, cost, next };
}
export function cellAt({ cols, rows }: Pick<Nav, 'cols' | 'rows'>, x: number, y: number): number {
  const { cell } = TERRAIN;
  return clamp(Math.floor(y / cell), 0, rows - 1) * cols + clamp(Math.floor(x / cell), 0, cols - 1);
}

/** 從這裡往目標該朝哪個方向走；完全走不到時回傳 null */
export function heading(t: Terrain, nav: Nav, x: number, y: number): number | null {
  const { cell } = TERRAIN;
  let c = cellAt(nav, x, y);
  if (nav.cost[c] === Infinity) {
    // 站在牆邊的格子上：先走到附近走得通的格子
    let best = Infinity;
    const cx = c % nav.cols;
    const cy = (c - cx) / nav.cols;
    for (let j = Math.max(0, cy - 2); j <= Math.min(nav.rows - 1, cy + 2); j++) {
      for (let i = Math.max(0, cx - 2); i <= Math.min(nav.cols - 1, cx + 2); i++) {
        const n = j * nav.cols + i;
        const v = nav.cost[n]! + 6 * Math.hypot(i - cx, j - cy);
        if (v < best) {
          best = v;
          c = n;
        }
      }
    }
    if (best === Infinity) return null;
  } else {
    // 多看兩格，走起來才不會一格一格轉
    for (let k = 0; k < 3; k++) {
      const n = nav.next[c]!;
      if (n < 0) break;
      const far = Math.abs((n % nav.cols) - (c % nav.cols)) > 1 || Math.abs(n - c) > nav.cols + 1;
      if (far) {
        // 下一步是穿過傳送門
        const g = t.gates.find((q) => cellAt(nav, q.x, q.y) === c);
        if (g) return Math.atan2(g.y - y, g.x - x);
        break;
      }
      c = n;
    }
  }
  const i = c % nav.cols;
  return Math.atan2(((c - i) / nav.cols + 0.5) * cell - y, (i + 0.5) * cell - x);
}

export function makeTerrain(level: Level): Terrain | null {
  // 貨艙也算地形：子彈要打得到它
  if (!level.blocks.length && !level.winds?.length && !level.portals?.length && level.goal.kind !== 'escort') return null;
  const t: Terrain = {
    blocks: level.blocks.map((b) => ({ ...b, life: b.hp ?? TERRAIN.crateHp, flash: 0 })),
    winds: level.winds ?? [],
    gates: (level.portals ?? []).flatMap(({ a, b }, i) => [{ x: a[0], y: a[1], to: i * 2 + 1 }, { x: b[0], y: b[1], to: i * 2 }]),
    nav: { cols: 0, rows: 0, toll: [], cost: [], next: [] },
    navT: 0,
  };
  t.nav = { ...t.nav, ...tolls(level.w, level.h, t) };
  return t;
}

export function stepTerrain(world: World, dt: number): void {
  const t = world.terrain;
  if (!t) return;
  for (const b of t.blocks) b.flash = Math.max(0, b.flash - dt);
  t.navT -= dt;
  if (t.navT > 0) return;
  t.navT = TERRAIN.rethink;
  t.nav = route(t.nav, t, world.player.x, world.player.y);
}

/** 打箱子；打破就移除，並重算敵人能走的路 */
export function hitCrate(world: World, b: LiveBlock, dmg: number): void {
  const t = world.terrain;
  if (!t || b.kind !== 'crate' || b.life <= 0) return;
  b.life -= dmg;
  b.flash = 0.1;
  if (b.life > 0) return;
  t.blocks = t.blocks.filter((q) => q !== b);
  t.nav = { ...t.nav, ...tolls(world.w, world.h, t) };
  t.navT = 0;
  world.events.push({ type: 'crateBreak', ...middle(b) });
}
export function middle(s: Shape): { x: number; y: number } {
  if (s.at === 'box') return { x: s.x + s.w / 2, y: s.y + s.h / 2 };
  return s.at === 'bar' ? { x: (s.x + s.x1) / 2, y: (s.y + s.y1) / 2 } : { x: s.x, y: s.y };
}
/** 爆炸範圍內的箱子都受損 */
export function blastCrates(world: World, x: number, y: number, r: number, dmg: number): void {
  for (const b of world.terrain?.blocks ?? []) if (b.kind === 'crate' && probe(b, x, y).d < r) hitCrate(world, b, dmg);
}

/** 反彈後的速度：對表面法線鏡射 */
export function reflect(b: { vx: number; vy: number }, nx: number, ny: number): void {
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return;
  b.vx -= 2 * vn * nx;
  b.vy -= 2 * vn * ny;
}
/** 子彈對地形用較小的半徑：貼著牆開槍時不會一出槍口就消失 */
export const shotR = (r: number): number => Math.min(r, 6);

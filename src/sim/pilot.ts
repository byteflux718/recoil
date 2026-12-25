import type { Bot } from './bots.ts';
import { bossPull } from './boss.ts';
import { along, exitOpen } from './course.ts';
import { BOSS, COURSE, SHIP, STEP, TERRAIN } from './config.ts';
import { handling } from './handling.ts';
import { choose } from './growth.ts';
import { Rng } from './rng.ts';
import { applyBrake, applyRecoil, clamp, limitSpeed } from './rules.ts';
import { cellAt, collide, march, nearestBlock, probe, route, sees, tolls, windAt } from './terrain.ts';
import type { Body, Enemy, Input, Nav, Terrain, World } from './types.ts';
import type { CardId } from './upgrades.ts';
import { step } from './world.ts';

/**
 * 會玩關卡的自動玩家，只用來驗證關卡和量難度，遊戲本身不會用到。
 * 每 react 秒決定一次：對每個方向、每種開火長度，先用真正的手感公式模擬接下來會飛到哪，再挑分數最高的。
 * 它只知道畫面上看得到的東西，不知道腳本接下來會出什麼。
 */
/** [反應秒數, 瞄準誤差（弧度）]，和量無盡模式用的三種程度相同 */
export const SKILL = { 生手: [0.5, 0.35], 普通: [0.3, 0.16], 熟練: [0.12, 0.05] } as const;
export type Skill = keyof typeof SKILL;

interface Ghost extends Body {
  spike: number;
  bumps: number;
  shots: number;
  /** 第幾秒飛進出口；沒有是 Infinity */
  done: number;
  /** 每 0.1 秒的位置 */
  path: [number, number][];
}
const DT = 1 / 40;

/** 想像往 aim 開火 burst 秒、之後放手，總共 T 秒的飛行 */
function imagine(w: World, aim: number, burst: number, T: number): Ghost {
  const p = w.player;
  const { gun, terrain: t } = w;
  const hand = handling(w);
  const g: Ghost = { x: p.x, y: p.y, px: p.x, py: p.y, vx: p.vx, vy: p.vy, r: SHIP.r, spike: 0, bumps: 0, shots: 0, done: Infinity, path: [] };
  const goal = w.course?.level.goal;
  const open = exitOpen(w);
  const pull = bossPull(w);
  let next = gun.windup ? Math.max(p.gunCd, (1 - p.wind) * gun.interval) : p.gunCd;
  let heat = p.hot ? 1 : p.heat;
  let ammo = w.course?.ammo ?? Infinity;
  let free = 0;
  const bouncy = t !== null && t.blocks.some((b) => b.kind === 'bumper');
  for (let i = 0, n = Math.round(T / DT); i < n; i++) {
    const at = i * DT;
    const firing = at < burst && ammo > 0;
    if (gun.heat) heat = clamp(heat + (firing && heat < 1 ? DT / gun.heat.time : -DT / gun.heat.cool), 0, 1);
    while (firing && next <= at && ammo > 0 && !(gun.heat && heat >= 1)) {
      if (gun.brakeGain > 1) applyBrake(g, aim, gun.recoil * hand.push, gun.brakeGain, hand.cap);
      else applyRecoil(g, aim, gun.recoil * hand.push, hand.cap);
      if (bouncy && echo(t, g, aim)) applyRecoil(g, aim, gun.selfPush * hand.push, hand.cap);
      g.shots++;
      ammo--;
      next += gun.interval;
    }
    const rub = (firing ? hand.drag : hand.coast);
    const wind = t && windAt(t, g.x, g.y);
    const k = Math.exp(-(wind ? rub + TERRAIN.windGrip : rub) * DT);
    g.vx = (wind?.vx ?? 0) + (g.vx - (wind?.vx ?? 0)) * k;
    g.vy = (wind?.vy ?? 0) + (g.vy - (wind?.vy ?? 0)) * k;
    if (pull > 0) {
      const a = Math.atan2(w.boss!.y - g.y, w.boss!.x - g.x);
      g.vx += Math.cos(a) * pull * DT;
      g.vy += Math.sin(a) * pull * DT;
    }
    const v = Math.hypot(g.vx, g.vy);
    if (v > hand.cap) limitSpeed(g, hand.cap + (v - hand.cap) * Math.exp(-SHIP.overDrag * DT));
    g.px = g.x;
    g.py = g.y;
    g.x += g.vx * DT;
    g.y += g.vy * DT;
    if (g.x < g.r || g.x > w.w - g.r) {
      g.x = clamp(g.x, g.r, w.w - g.r);
      g.vx *= -gun.bounce;
    }
    if (g.y < g.r || g.y > w.h - g.r) {
      g.y = clamp(g.y, g.r, w.h - g.r);
      g.vy *= -gun.bounce;
    }
    // 離牆還有多遠：走完這段距離之前不可能撞到，不用每步都算
    free -= Math.hypot(g.vx, g.vy) * DT;
    if (t && free <= 0) {
      const wall = nearestBlock(t, g.x, g.y);
      free = wall ? wall.d - g.r : Infinity;
      const b = free <= 0 ? collide(t, g, gun.bounce) : null;
      if (b) {
        g.bumps++;
        if (b.block.kind === 'spikes' && p.invuln < at) g.spike = Math.max(g.spike, 1.2 - at / T);
      }
    }
    if (t) {
      for (const q of t.gates) {
        if (g.gate !== undefined || Math.hypot(q.x - g.x, q.y - g.y) > TERRAIN.gateR) continue;
        const out = t.gates[q.to]!;
        g.x += out.x - q.x;
        g.y += out.y - q.y;
        g.gate = q.to;
        free = 0;
      }
    }
    if (open && goal?.kind === 'exit' && g.done === Infinity && Math.hypot(g.x - goal.x, g.y - goal.y) < COURSE.exitR) g.done = at;
    if (i % 4 === 3) g.path.push([g.x, g.y]);
  }
  return g;
}

/** 往 aim 開的子彈會不會從反彈牆彈回來打到自己 */
function echo(t: Terrain, g: Body, aim: number): boolean {
  const c = Math.cos(aim);
  const s = Math.sin(aim);
  const m = march(t, g.x, g.y, g.x + c * 700, g.y + s * 700, 5);
  if (m?.hit.block.kind !== 'bumper') return false;
  const { nx, ny } = m.hit;
  const vn = c * nx + s * ny;
  const rx = c - 2 * vn * nx;
  const ry = s - 2 * vn * ny;
  const dx = g.x - m.x;
  const dy = g.y - m.y;
  return dx * rx + dy * ry > 0 && Math.abs(dx * ry - dy * rx) < SHIP.r + 4;
}

interface Target {
  x: number; y: number;
  e: Enemy;
  /** 記下這個位置時敵人在哪 */
  ex: number; ey: number;
}
/** 打得到的敵人，包含穿過傳送門才打得到的：從玩家看過去，它在門的另一邊對應的位置 */
function targets(w: World): Target[] {
  const p = w.player;
  const out: Target[] = [];
  for (const e of w.enemies) {
    if (e.hp <= 0 || e.boss?.mode === 'intro') continue;
    if (sees(w.terrain, p.x, p.y, e.x, e.y, 5)) out.push({ x: e.x, y: e.y, e, ex: e.x, ey: e.y });
    for (const g of w.terrain?.gates ?? []) {
      const q = w.terrain!.gates[g.to]!;
      const x = e.x + g.x - q.x;
      const y = e.y + g.y - q.y;
      const len = Math.hypot(x - p.x, y - p.y);
      const k = ((g.x - p.x) * (x - p.x) + (g.y - p.y) * (y - p.y)) / (len * len);
      if (k <= 0 || k >= 1 || Math.hypot(p.x + (x - p.x) * k - g.x, p.y + (y - p.y) * k - g.y) > TERRAIN.gateR - 6) continue;
      if (sees(w.terrain, p.x, p.y, g.x, g.y, 5) && sees(w.terrain, q.x, q.y, e.x, e.y, 5)) out.push({ x, y, e, ex: e.x, ey: e.y });
    }
  }
  return out;
}

export function pilotBot(seed: number, react: number, wobble: number): Bot {
  const rng = new Rng(seed);
  let next = 0;
  let out: Input = { aim: 0, fire: false, heavy: false };
  let until = 0;
  /** 正在打誰，以及這次瞄偏多少：人的手會一直跟著目標，不是瞄一次就不動 */
  let prey: Target | null = null;
  let slip = 0;
  let nav: Nav | null = null;
  let key = '';
  /** 上一次有前進是什麼時候：一直省子彈不動就放寬 */
  let gem: { x: number; y: number } | null = null;
  let left = -1;
  let bestCost = Infinity;
  let bestAt = 0;

  /** 還沒撿的碎片要照什麼順序撿：全部排一遍，挑最短的。之後的路程也要算進子彈預算 */
  let after = 0;
  const tour = (w: World, goal: { x: number; y: number }): { x: number; y: number } | null => {
    const { terrain: t } = w;
    const p = w.player;
    const gems = w.shards.filter((s) => s.gem);
    if (gems.length > 4 || !t) {
      after = 0;
      return gems.reduce<{ x: number; y: number } | null>((a, b) => (a && Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b), null);
    }
    const base = tolls(w.w, w.h, t, 5);
    const maps = new Map([...gems, goal].map((q) => [q, route(base, t, q.x, q.y)]));
    const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => maps.get(b)!.cost[cellAt(base, a.x, a.y)]!;
    let best = Infinity;
    let first: { x: number; y: number } | null = null;
    const walk = (at: { x: number; y: number }, left: typeof gems, sum: number, head: { x: number; y: number } | null, start: number): void => {
      if (sum >= best) return;
      if (!left.length) {
        const total = sum + dist(at, goal);
        if (total >= best) return;
        best = total;
        first = head;
        after = total - start;
        return;
      }
      for (const g of left) {
        const d = dist(at, g);
        walk(g, left.filter((q) => q !== g), sum + d, head ?? g, head ? start : d);
      }
    };
    walk(p, gems, 0, null, 0);
    // 貼著牆時那一格算走不到，就先去第一個
    return first ?? gems[0] ?? null;
  };

  /** 往目標的路線。箱子走得過去，只是要先打破 */
  const plan = (w: World): Nav | null => {
    const c = w.course!;
    const { goal } = c.level;
    let to: readonly [number, number] | null = null;
    if (goal.kind === 'exit' && !exitOpen(w)) {
      if (left !== c.shards) {
        left = c.shards;
        gem = tour(w, goal);
      }
      to = gem && [gem.x, gem.y];
    } else if (goal.kind === 'exit') {
      to = [goal.x, goal.y];
      after = 0;
    }
    else if (c.cargo) {
      // 跟在貨艙後面，往前打的子彈才會推到它
      const at = along(goal.kind === 'escort' ? goal.path : [], Math.max(0, c.cargo.s - 90));
      to = [at.x, at.y];
    } else if (w.terrain && w.enemies.length && !targets(w).length) to = [w.enemies[0]!.x, w.enemies[0]!.y];
    if (!to || !w.terrain) return to ? { cols: 0, rows: 0, toll: [], cost: [], next: [] } : null;
    const k = `${w.terrain.blocks.length}/${exitOpen(w)}/${Math.round(to[0] / 20)}/${Math.round(to[1] / 20)}`;
    if (k !== key || !nav) {
      key = k;
      nav = route(tolls(w.w, w.h, w.terrain, 5), w.terrain, to[0], to[1]);
    }
    return nav;
  };

  return (w) => {
    if (out.heavy) out = { ...out, heavy: false };
    const p = w.player;
    if (w.t >= next) {
      next = w.t + react * (0.85 + 0.3 * rng.next());
      decide(w);
    }
    if (prey && prey.e.hp > 0) {
      const { e } = prey;
      // 目標從傳送門看過去時位置是平移的
      const x = prey.x + e.x - prey.ex;
      const y = prey.y + e.y - prey.ey;
      const lead = Math.min(0.35, Math.hypot(x - p.x, y - p.y) / w.gun.speed);
      out = { ...out, aim: Math.round((Math.atan2(y + e.vy * lead - p.y, x + e.vx * lead - p.x) + slip) * 1000) / 1000 };
    }
    // 重錘：先蓄滿按著，要開砲時才放開
    if (w.gun.windup) return { ...out, fire: w.t >= until || p.wind < 1 || p.gunCd > 0 };
    return { ...out, fire: w.t < until };
  };

  function decide(w: World): void {
    const p = w.player;
    const c = w.course!;
    const t = w.terrain;
    const goal = c.level.goal;
    const puzzle = c.ammo < Infinity;
    const T = puzzle ? 1.7 : goal.kind === 'exit' ? 0.95 : 0.7;
    const way = plan(w);
    const greedy = c.level.stars.some((s) => s.kind === 'shards' && c.shards < s.min);
    const flat = way !== null && way.cols === 0;
    const costAt = (x: number, y: number): number => {
      if (!way) return 0;
      if (flat) return goal.kind === 'exit' ? Math.hypot(goal.x - x, goal.y - y) / 2 : 0;
      const { cell } = TERRAIN;
      const u = x / cell - 0.5;
      const v = y / cell - 0.5;
      let sum = 0;
      let mass = 0;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const a = clamp(Math.floor(u) + i, 0, way.cols - 1);
        const b = clamp(Math.floor(v) + j, 0, way.rows - 1);
        const q = way.cost[b * way.cols + a]!;
        if (q === Infinity) continue;
        const m = Math.max(0.02, (1 - Math.abs(u - a)) * (1 - Math.abs(v - b)));
        sum += q * m;
        mass += m;
      }
      if (mass) return sum / mass;
      // 貼著牆的格子：借附近走得通的
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const q = way.cost[clamp(Math.round(v) + j, 0, way.rows - 1) * way.cols + clamp(Math.round(u) + i, 0, way.cols - 1)]!;
        sum = Math.min(sum || Infinity, q + 8 * Math.hypot(i, j));
      }
      return Math.min(sum, 1e4);
    };
    const here = costAt(p.x, p.y);
    if (here + after < bestCost - 5) {
      bestCost = here + after;
      bestAt = w.t;
    }
    const patience = clamp(1 - (w.t - bestAt - 2) / 3, 0, 1);
    const foes = targets(w);
    const danger = (x: number, y: number, at: number): number => {
      let s = 0;
      for (const e of w.enemies) {
        if (e.boss) {
          const reach = e.boss.mode === 'inhale' ? BOSS.inhaleR + 10 : e.r + 45;
          s += 2.2 * Math.exp(-Math.max(0, Math.hypot(e.x - x, e.y - y) - reach) / 60);
          continue;
        }
        s += (e.kind === 'splitter' ? 1.4 : 1) * Math.exp(-Math.hypot(e.x + e.vx * at - x, e.y + e.vy * at - y) / 60);
      }
      for (const b of w.enemyShots) s += Math.exp(-Math.hypot(b.x + b.vx * at - x, b.y + b.vy * at - y) / 40);
      for (const m of w.warnings) s += 0.35 * Math.exp(-Math.hypot(m.x - x, m.y - y) / 80);
      for (const z of w.zones) s += 1.6 * Math.exp(-Math.max(0, Math.hypot(z.x - x, z.y - y) - z.r) / 25);
      if (t) {
        const b = nearestSpike(t, x, y);
        if (b < 80) s += 0.6 * Math.exp(-Math.max(0, b - SHIP.r) / 22);
      }
      const edge = Math.min(x, y, w.w - x, w.h - y);
      return goal.kind === 'exit' ? s : s + 0.3 * Math.exp(-Math.max(0, edge) / 60);
    };
    const crate = t && way && !flat ? nextCrate(w, t, way) : null;
    const tries: [number, number][] = [[0, 0]];
    // 重錘一次決定一砲或連續幾砲
    const one = (1 - p.wind) * w.gun.interval + 0.03;
    const bursts = w.gun.windup ? (puzzle ? [one, one + w.gun.interval, one + 2 * w.gun.interval] : [one, T]) : puzzle ? [w.gun.interval * 0.5, 0.35, 0.8, 1.4] : [Math.min(0.12, T), T];
    for (let i = 0; i < 24; i++) for (const b of bursts) tries.push([(i / 24) * Math.PI * 2, b]);
    const aimAt = (x: number, y: number) => tries.push([Math.atan2(y - p.y, x - p.x), w.gun.windup ? one : T]);
    for (const f of foes) aimAt(f.x + f.e.vx * 0.15, f.y + f.e.vy * 0.15);
    if (crate) aimAt(crate.x, crate.y);
    if (c.cargo) aimAt(c.cargo.x, c.cargo.y);

    let best = -Infinity;
    let aimed: Target | null = null;
    for (const [aim, burst] of tries) {
      aimed = null;
      const g = imagine(w, aim, burst, T);
      let score = -4.5 * g.spike;
      let i = 0;
      let bad = 0;
      let lure = 0;
      for (const [x, y] of g.path) {
        i++;
        if (!puzzle && i % 2 === 0) bad += danger(x, y, i * 0.1);
        if (i === 4) for (const s of w.shards) {
          if (!w.growth && s.life > 1e6) continue;
          lure = Math.max(lure, Math.exp(-Math.hypot(s.x - x, s.y - y) / (greedy ? 260 : 110)));
        }
      }
      score += (greedy ? 1.5 : 0.4) * lure - (4 * bad) / Math.max(1, Math.floor(g.path.length / 2));
      if (way) {
        const gain = here - costAt(g.x, g.y);
        if (goal.kind === 'exit') {
          if (g.done < Infinity) score += 6 - g.done;
          if (puzzle) {
            // 剩下的路要用剩下的子彈走完：每一發都要換到夠多的前進
            const fair = (here + after) / Math.max(1, c.ammo);
            score += g.done < Infinity ? -0.02 * g.shots : (gain - 0.8 * patience * fair * g.shots) / Math.max(20, 6 * fair);
            // 要先打破箱子時，被後座力推遠一點沒關係
          } else score += Math.max(crate && burst > 0 ? -0.4 : -Infinity, gain / 55);
        } else score += clamp(gain / 90, -1, 1);
      }
      if (burst > 0 && !puzzle) {
        let hit = 0;
        aimed = null;
        for (const f of foes) {
          const d = Math.hypot(f.x - p.x, f.y - p.y);
          const reach = Math.asin(Math.min(1, (f.e.r + 6) / Math.max(d, 30)));
          const off = Math.abs(Math.atan2(Math.sin(Math.atan2(f.y - p.y, f.x - p.x) - aim), Math.cos(Math.atan2(f.y - p.y, f.x - p.x) - aim)));
          if (off > reach + 0.05 || d > w.gun.speed * w.gun.shotLife + f.e.r) continue;
          const near = c.cargo ? Math.exp(-Math.hypot(f.e.x - c.cargo.x, f.e.y - c.cargo.y) / 130) : 0;
          const worth = 0.5 + 60 / (d + 100) + near;
          if (worth <= hit) continue;
          hit = worth;
          aimed = f;
        }
        if (crate && Math.cos(Math.atan2(crate.y - p.y, crate.x - p.x) - aim) > 0.985) hit = Math.max(hit, 1.1);
        if (c.cargo) {
          const a = Math.atan2(c.cargo.y - p.y, c.cargo.x - p.x);
          const d = Math.hypot(c.cargo.x - p.x, c.cargo.y - p.y);
          if (Math.cos(a - aim) > Math.cos(Math.min(0.5, 20 / d)) && Math.cos(aim - c.cargo.angle) > 0.4) hit = Math.max(hit, 0.75);
        }
        score += hit;
      }
      // 發呆太久就隨便動一下，人也不會一直不動
      if (w.t - bestAt > 6 && burst > 0) score += 1;
      if (score > best) {
        best = score;
        until = w.t + burst;
        // 沒有敵人時有時間慢慢瞄，誤差減半
        const shake = w.enemies.length || w.warnings.length ? wobble : wobble / 2;
        slip = rng.range(-shake, shake);
        prey = aimed;
        out = { aim: Math.round((aim + slip) * 1000) / 1000, fire: burst > 0, heavy: false };
      }
    }
    if (c.level.heavy && p.heavyCd === 0) {
      const soon = danger(p.x + p.vx * 0.2, p.y + p.vy * 0.2, 0.2);
      const safe = imagine(w, out.aim, 0, 0.6).spike === 0;
      if (soon > 0.95 && safe) out.heavy = true;
    }
  }
}

function nearestSpike(t: Terrain, x: number, y: number): number {
  let d = Infinity;
  for (const b of t.blocks) if (b.kind === 'spikes') d = Math.min(d, probe(b, x, y).d);
  return d;
}

/** 路線前方要打破的箱子；看得到才算 */
function nextCrate(w: World, t: Terrain, nav: Nav): { x: number; y: number } | null {
  const { cell } = TERRAIN;
  const p = w.player;
  let c = clamp(Math.floor(p.y / cell), 0, nav.rows - 1) * nav.cols + clamp(Math.floor(p.x / cell), 0, nav.cols - 1);
  for (let i = 0; i < 26 && c >= 0; i++, c = nav.next[c]!) {
    const x = ((c % nav.cols) + 0.5) * cell;
    const y = (Math.floor(c / nav.cols) + 0.5) * cell;
    const hit = nearestBlock(t, x, y);
    if (hit?.block.kind !== 'crate' || hit.d > 10) continue;
    const m = march(t, p.x, p.y, x, y, 5);
    return !m || m.hit.block === hit.block ? { x, y } : null;
  }
  return null;
}

// ---------- 跑一關、記錄、重播 ----------

/** 操作紀錄：[持續幾步, 瞄準角度, 按鍵]；按鍵 1 開火、2 重擊、4 取消。[-1, i] 是選第 i 張卡 */
export type Log = (readonly [steps: number, aim: number, keys: number] | readonly [-1, number])[];

export interface Run {
  world: World;
  log: Log;
  /** 超過時間還沒過關也沒失敗 */
  stuck: boolean;
}
export function playLevel(world: World, bot: Bot, pick: (offer: CardId[]) => number, limit = 120, watch?: (w: World) => void): Run {
  const log: [number, number, number][] = [];
  const all: Log = log as Log;
  for (let i = 0; i < limit / STEP && !world.over; i++) {
    if (world.offer) {
      const k = pick(world.offer);
      (all as (readonly number[])[]).push([-1, k]);
      choose(world, k);
      continue;
    }
    const raw = bot(world);
    // 角度取到千分之一弧度，紀錄檔才不會太大
    const input = { ...raw, aim: Math.round(raw.aim * 1000) / 1000 };
    const keys = (input.fire ? 1 : 0) | (input.heavy ? 2 : 0) | (input.cancel ? 4 : 0);
    const last = log.at(-1);
    if (last && last[0] > 0 && last[1] === input.aim && last[2] === keys) last[0]++;
    else log.push([1, input.aim, keys]);
    step(world, input, STEP);
    watch?.(world);
  }
  return { world, log: all, stuck: !world.over };
}
/** 照紀錄重播 */
export function replay(world: World, log: Log): World {
  for (const [n, a, keys] of log) {
    if (n === -1) {
      if (!choose(world, a)) throw new Error('這時沒有卡可以選，紀錄和規則對不上');
      continue;
    }
    for (let i = 0; i < n; i++) step(world, { aim: a, fire: (keys! & 1) > 0, heavy: (keys! & 2) > 0, cancel: (keys! & 4) > 0 }, STEP);
  }
  return world;
}

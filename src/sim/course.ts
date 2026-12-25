import { spawnBoss } from './boss.ts';
import { starMet, type FailReason, type LevelResult, type WinReason } from './campaign.ts';
import { COURSE, SPAWN, STEP } from './config.ts';
import type { Goal, Level } from './levels.ts';
import { circlesHit, clamp } from './rules.ts';
import type { ShipId } from './ships.ts';
import type { Body, Cargo, Course, Shot, World } from './types.ts';
import { stepCamping, stepWarnings } from './waves.ts';

/** 關卡的進行：敵人出場腳本、目標判定、子彈數、貨艙。地形在 terrain.ts，資料格式在 levels.ts。 */
export function makeCourse(level: Level, ship: ShipId): Course {
  return {
    level, t: 0, shots: 0, hurts: 0, shards: 0, ammo: level.ammo?.[ship] ?? Infinity,
    group: 0, groupT: 0, cargo: level.goal.kind === 'escort' ? makeCargo(level.goal) : null,
    dryT: 0, stillT: 0, outro: 0, result: null,
  };
}

/** 同一關每次都用同一個種子：出現的敵人和卡片固定，練得起來，紀錄也重播得出來 */
export function levelSeed(id: string): number {
  let h = 0x811c9dc5;
  for (const c of `recoil-level:${id}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

export function stepCourse(world: World, dt: number): void {
  const c = world.course!;
  if (c.outro > 0) return;
  c.t += dt;
  const { goal } = c.level;
  if (goal.kind === 'boss' && !world.boss && world.bossesDown === 0) spawnBoss(world, goal.hp);
  stepScript(world, dt);
  stepWarnings(world, dt);
  // 只有要待著打的關卡才禁止賴在牆邊；其他關卡本來就要貼著牆飛
  if (goal.kind === 'survive' || goal.kind === 'boss') stepCamping(world, dt);
  if (c.cargo) stepCargo(world, c.cargo, dt);
}

function stepScript(world: World, dt: number): void {
  const c = world.course!;
  const { script = [], loop } = c.level;
  c.groupT += dt;
  const g = script[c.group];
  if (!g) {
    if (loop && script.length) c.group = 0;
    return;
  }
  // 頭目不算在「場上剩幾隻」裡
  const alive = world.enemies.length + world.warnings.length - (world.boss ? 1 : 0);
  const first = c.t - c.groupT < 1e-6;
  // 清光敵人的關卡不用乾等；其他目標照時間來，打得快可以喘口氣
  const early = alive <= (g.left ?? (c.level.goal.kind === 'clear' ? 0 : -1));
  if (c.groupT < g.wait && (first || !early || c.groupT < 0.4)) return;
  // 重複出場時場上不會越積越多
  if (loop && alive > 7) return;
  for (const [kind, x, y] of g.foes) {
    world.warnings.push({ x, y, kind, t: SPAWN.warn });
    world.events.push({ type: 'warn', x, y, kind });
  }
  c.group++;
  c.groupT = 0;
}

// ---------- 貨艙 ----------

function makeCargo(goal: Extract<Goal, { kind: 'escort' }>): Cargo {
  const [x, y] = goal.path[0]!;
  const length = goal.path.slice(1).reduce((n, [a, b], i) => n + Math.hypot(a - goal.path[i]![0], b - goal.path[i]![1]), 0);
  const c: Cargo = { x, y, px: x, py: y, vx: 0, vy: 0, r: COURSE.cargo.r, s: 0, length, hp: goal.hp, maxHp: goal.hp, boost: 0, safe: 0, angle: 0 };
  c.angle = along(goal.path, 0).angle;
  return c;
}
/** 沿路線走了 s 之後的位置和方向 */
export function along(path: readonly (readonly [number, number])[], s: number): { x: number; y: number; angle: number } {
  let rest = s;
  for (let i = 1; ; i++) {
    const [x0, y0] = path[i - 1]!;
    const [x1, y1] = path[i]!;
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (rest <= d || i === path.length - 1) {
      const k = clamp(rest / d, 0, 1);
      return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, angle: Math.atan2(y1 - y0, x1 - x0) };
    }
    rest -= d;
  }
}
function stepCargo(world: World, q: Cargo, dt: number): void {
  const goal = world.course!.level.goal as Extract<Goal, { kind: 'escort' }>;
  q.px = q.x;
  q.py = q.y;
  q.safe = Math.max(0, q.safe - dt);
  q.boost *= Math.exp(-COURSE.cargo.fade * dt);
  q.s = Math.min(q.length, q.s + (goal.speed + q.boost) * dt);
  const at = along(goal.path, q.s);
  q.vx = (at.x - q.x) / dt;
  q.vy = (at.y - q.y) / dt;
  Object.assign(q, at);
  for (const e of world.enemies) {
    if (e.hp <= 0 || e.boss || !circlesHit(q.x, q.y, q.r, e.x, e.y, e.r)) continue;
    // 敵人撞上貨艙就同歸於盡：每放過一隻最多扣一格，不會被同一隻咬到底
    e.hp = 0;
    world.events.push({ type: 'vanish', x: e.x, y: e.y, kind: e.kind });
    hurtCargo(world, q);
  }
  for (const b of world.enemyShots) {
    if (b.dead || !circlesHit(q.x, q.y, q.r, b.x, b.y, b.r)) continue;
    b.dead = true;
    hurtCargo(world, q);
  }
}
function hurtCargo(world: World, q: Cargo): void {
  if (q.safe > 0) return;
  q.safe = COURSE.cargo.safe;
  q.hp--;
  world.events.push({ type: 'cargoHurt', x: q.x, y: q.y, hp: q.hp });
}
/** 子彈打在貨艙上不會傷到它，順著路線的方向就推它一把 */
export function pushCargo(world: World, q: Cargo, s: Shot): void {
  const v = Math.hypot(s.vx, s.vy) || 1;
  const k = (s.vx * Math.cos(q.angle) + s.vy * Math.sin(q.angle)) / v;
  const impulse = s.heavy ? 220 : world.gun.recoil / world.gun.pellets;
  if (k > 0.2) q.boost = Math.min(COURSE.cargo.boost, q.boost + impulse * k * COURSE.cargo.push);
  world.events.push({ type: 'cargoPush', x: s.x, y: s.y });
}
/** 敵人追誰：貨艙比較近、而且看得到時就追貨艙 */
export const preyOf = (world: World, x: number, y: number): Body => {
  const p = world.player;
  const q = world.course?.cargo;
  return q && Math.hypot(q.x - x, q.y - y) < Math.hypot(p.x - x, p.y - y) ? q : p;
};

// ---------- 子彈數 ----------

/** 扣一發。沒子彈時回傳 false，不能開槍 */
export function spendShot(world: World): boolean {
  const c = world.course;
  if (!c || c.outro > 0) return true;
  if (c.ammo <= 0) return false;
  c.ammo--;
  c.shots++;
  if (c.ammo === 0) world.events.push({ type: 'ammoOut' });
  else if (c.ammo <= COURSE.ammoLow) world.events.push({ type: 'ammoLow', left: c.ammo });
  return true;
}
export const outOfAmmo = (world: World): boolean => world.course !== null && world.course.ammo <= 0;

// ---------- 判定 ----------

/** 每一步最後檢查：同一步又死又過關時算失敗，因為受傷先結算 */
export function judge(world: World, dt: number): void {
  const c = world.course;
  if (!c || c.result) return;
  const p = world.player;
  const { goal } = c.level;
  if (c.outro > 0) {
    // 收尾：無敵；飛到出口的被吸進去
    p.invuln = 9;
    if (goal.kind === 'exit') {
      const k = Math.exp(-9 * dt);
      p.x = goal.x + (p.x - goal.x) * k;
      p.y = goal.y + (p.y - goal.y) * k;
      p.vx = p.vy = 0;
    }
    c.outro -= dt;
    if (c.outro <= 0) finish(world, true, WIN[goal.kind]);
    return;
  }
  if (world.over) return finish(world, false, 'hull');
  if (c.cargo && c.cargo.hp <= 0) return finish(world, false, 'cargo');
  if (reached(world, goal)) {
    c.outro = goal.kind === 'boss' ? COURSE.bossOutro : COURSE.outro;
    p.invuln = 9;
    for (const e of world.enemies) world.events.push({ type: 'vanish', x: e.x, y: e.y, kind: e.kind });
    for (const b of world.enemyShots) world.events.push({ type: 'bulletCleared', x: b.x, y: b.y });
    world.enemies = [];
    world.enemyShots = [];
    world.warnings = [];
    world.zones = [];
    const at = goal.kind === 'exit' ? goal : c.cargo ?? p;
    world.events.push({ type: 'goal', x: at.x, y: at.y });
    return;
  }
  if (c.ammo > 0) return;
  // 子彈用完：還在滑行就等它停；一直不停（例如在風裡繞圈）也有期限
  c.dryT += dt;
  const flying = world.shots.some((s) => s.push > 0 || world.enemies.length > 0);
  c.stillT = flying || Math.hypot(p.vx, p.vy) > COURSE.stillSpeed ? 0 : c.stillT + dt;
  if (c.stillT >= COURSE.still || c.dryT >= COURSE.dry) finish(world, false, 'ammo');
}
/** 出口開了沒；不是飛到出口的關卡也回傳 false */
export function exitOpen(world: World): boolean {
  const c = world.course;
  return c?.level.goal.kind === 'exit' && c.shards >= (c.level.goal.need ?? 0);
}
const WIN: Record<Goal['kind'], WinReason> = { exit: 'exit', clear: 'cleared', survive: 'survived', escort: 'delivered', boss: 'bossDown' };

function reached(world: World, goal: Goal): boolean {
  const c = world.course!;
  switch (goal.kind) {
    case 'exit': return exitOpen(world) && circlesHit(world.player.x, world.player.y, 0, goal.x, goal.y, COURSE.exitR);
    case 'clear': return c.group >= (c.level.script?.length ?? 0) && world.enemies.length + world.warnings.length === 0;
    case 'survive': return c.t >= goal.seconds - STEP / 2;
    case 'escort': return c.cargo!.s >= c.cargo!.length;
    case 'boss': return world.bossesDown > 0;
  }
}

const TEXT: Record<WinReason | FailReason, string> = {
  exit: '抵達出口', cleared: '敵人清光了', survived: '撐過去了', delivered: '貨艙安全送達', bossDown: '擊破奇點',
  hull: '飛船被打壞了', ammo: '子彈用完，停在半路', cargo: '貨艙被打壞了',
};
function finish(world: World, win: boolean, reason: WinReason | FailReason): void {
  const c = world.course!;
  const star = (i: 0 | 1 | 2) => win && starMet(c.level.stars[i], world.ship, c);
  const result: LevelResult = {
    level: c.level.id, ship: world.ship, win, reason, text: TEXT[reason], stars: [star(0), star(1), star(2)],
    time: c.t, shots: c.shots, hurts: c.hurts, shards: c.shards, score: world.score,
  };
  c.result = result;
  c.outro = 0;
  world.over = true;
  world.events.push({ type: 'levelEnd', result });
}

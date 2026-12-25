import {
  COMBO, ENEMY, GUN, GUNNER, HEAVY, REF_AREA, SHARD, SHIP, SPAWN, SPLITTER, type EnemyKind,
} from './config.ts';
import { Rng } from './rng.ts';
import {
  applyRecoil, circlesHit, clamp, difficulty, lerp, limitSpeed, multiplier, segmentHitsCircle,
} from './rules.ts';

/** px/py 是上一步的位置，給繪圖內插用。 */
interface Body {
  x: number; y: number; px: number; py: number; vx: number; vy: number; r: number;
}
export interface Player extends Body {
  aim: number;
  hp: number;
  invuln: number;
  gunCd: number;
  heavyCd: number;
  /** 0 = 沒有蓄力；1 = 蓄滿 */
  charge: number;
  charging: boolean;
}
export type EnemyState = 'move' | 'aim' | 'dash';
export interface Enemy extends Body {
  id: number;
  kind: EnemyKind;
  hp: number;
  age: number;
  angle: number;
  state: EnemyState;
  timer: number;
  spin: number;
  flash: number;
}
export interface Shot extends Body {
  dmg: number;
  heavy: boolean;
  dead: boolean;
  fresh: boolean;
  /** 重擊會貫穿，記住打過誰，避免每一步重複扣血 */
  hit: number[];
}
export interface EnemyShot extends Body {
  dead: boolean;
  age: number;
}
export interface Shard extends Body {
  life: number;
}
export interface Warning {
  x: number; y: number; kind: Exclude<EnemyKind, 'mini'>; t: number;
}
export interface Input {
  aim: number;
  fire: boolean;
  heavy: boolean;
}
export type GameEvent =
  | { type: 'shot'; x: number; y: number; aim: number }
  | { type: 'heavy'; x: number; y: number; aim: number; power: number; radius: number }
  | { type: 'heavyReady' }
  | { type: 'hit'; x: number; y: number; kind: EnemyKind; angle: number }
  | { type: 'kill'; x: number; y: number; kind: EnemyKind; angle: number; score: number; combo: number; mult: number; heavy: boolean }
  | { type: 'warn'; x: number; y: number; kind: EnemyKind }
  | { type: 'spawn'; x: number; y: number; kind: EnemyKind }
  | { type: 'enemyShot'; x: number; y: number }
  | { type: 'dash'; x: number; y: number }
  | { type: 'wall'; x: number; y: number; nx: number; ny: number; speed: number }
  | { type: 'shotWall'; x: number; y: number }
  | { type: 'bulletCleared'; x: number; y: number }
  | { type: 'shard'; x: number; y: number; score: number }
  | { type: 'comboBreak'; combo: number }
  | { type: 'hurt'; x: number; y: number; hp: number }
  | { type: 'death'; x: number; y: number };

export interface World {
  w: number;
  h: number;
  rng: Rng;
  t: number;
  over: boolean;
  /** 開始畫面的示範用：不出怪、不受傷 */
  demo: boolean;
  player: Player;
  enemies: Enemy[];
  shots: Shot[];
  enemyShots: EnemyShot[];
  shards: Shard[];
  warnings: Warning[];
  score: number;
  kills: number;
  combo: number;
  comboT: number;
  maxCombo: number;
  spawnT: number;
  nextId: number;
  events: GameEvent[];
}

export function createWorld(seed: number, w: number, h: number, demo = false): World {
  const x = w / 2;
  const y = h / 2;
  return {
    w, h, rng: new Rng(seed), t: 0, over: false, demo,
    player: {
      x, y, px: x, py: y, vx: 0, vy: 0, r: SHIP.r, aim: 0, hp: SHIP.hp,
      invuln: 0, gunCd: 0, heavyCd: 0, charge: 0, charging: false,
    },
    enemies: [], shots: [], enemyShots: [], shards: [], warnings: [],
    score: 0, kills: 0, combo: 0, comboT: 0, maxCombo: 0,
    spawnT: SPAWN.firstDelay, nextId: 1, events: [],
  };
}

/** 視窗縮放或手機轉向：把所有東西等比搬到新場地，不會有人被留在牆外。 */
export function resizeWorld(world: World, w: number, h: number): void {
  const sx = w / world.w;
  const sy = h / world.h;
  const p = world.player;
  for (const b of [p, ...world.enemies, ...world.shots, ...world.enemyShots, ...world.shards]) {
    b.x *= sx;
    b.y *= sy;
    b.px = b.x;
    b.py = b.y;
  }
  for (const m of world.warnings) {
    m.x *= sx;
    m.y *= sy;
  }
  world.w = w;
  world.h = h;
}

export function addEnemy(world: World, kind: EnemyKind, x: number, y: number): Enemy {
  const { rng } = world;
  const e: Enemy = {
    id: world.nextId++, kind, x, y, px: x, py: y, vx: 0, vy: 0, r: ENEMY[kind].r, hp: ENEMY[kind].hp,
    age: 0, angle: rng.angle(), state: 'move', spin: rng.next() < 0.5 ? -1 : 1, flash: 0,
    timer: kind === 'gunner' ? rng.range(0.9, 1.6) : kind === 'splitter' ? rng.range(1, 1.9) : 0,
  };
  if (kind === 'splitter') {
    e.vx = Math.cos(e.angle) * 70;
    e.vy = Math.sin(e.angle) * 70;
  }
  world.enemies.push(e);
  return e;
}

/** 推進一個固定時間步。這一步發生的事放在 world.events，畫面和音效只讀事件。 */
export function step(world: World, input: Input, dt: number): void {
  world.events = [];
  if (!world.over) {
    world.t += dt;
    stepPlayer(world, input, dt);
    stepCombo(world, dt);
    if (!world.demo) stepSpawns(world, dt);
  }
  stepEnemies(world, dt);
  stepShots(world, dt);
  if (!world.over) {
    stepShards(world, dt);
    if (!world.demo) checkPlayerHit(world);
  }
}

function stepPlayer(world: World, input: Input, dt: number): void {
  const p = world.player;
  p.px = p.x;
  p.py = p.y;
  p.aim = input.aim;
  p.invuln = Math.max(0, p.invuln - dt);
  p.gunCd = Math.max(0, p.gunCd - dt);
  if (p.heavyCd > 0) {
    p.heavyCd = Math.max(0, p.heavyCd - dt);
    if (p.heavyCd === 0) world.events.push({ type: 'heavyReady' });
  }

  if (input.heavy && p.heavyCd === 0) {
    p.charging = true;
    p.charge = Math.min(1, p.charge + dt / HEAVY.chargeTime);
  } else if (p.charging) {
    fireHeavy(world);
  } else if (input.fire && p.gunCd === 0) {
    fireGun(world);
  }

  p.vx *= Math.exp(-SHIP.drag * dt);
  p.vy *= Math.exp(-SHIP.drag * dt);
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > SHIP.lightCap) {
    limitSpeed(p, SHIP.lightCap + (speed - SHIP.lightCap) * Math.exp(-SHIP.overDrag * dt));
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const v = bounce(world, p, SHIP.bounce);
  if (v) world.events.push(v);
}

/** 碰牆反彈；有撞到時回傳撞擊事件。 */
function bounce(world: World, b: Body, keep: number): Extract<GameEvent, { type: 'wall' }> | null {
  let nx = 0;
  let ny = 0;
  let speed = 0;
  if (b.x < b.r || b.x > world.w - b.r) {
    nx = b.x < b.r ? 1 : -1;
    speed = Math.abs(b.vx);
    b.x = clamp(b.x, b.r, world.w - b.r);
    b.vx = nx * speed * keep;
  }
  if (b.y < b.r || b.y > world.h - b.r) {
    ny = b.y < b.r ? 1 : -1;
    speed = Math.max(speed, Math.abs(b.vy));
    b.y = clamp(b.y, b.r, world.h - b.r);
    b.vy = ny * Math.abs(b.vy) * keep;
  }
  return nx || ny ? { type: 'wall', x: b.x - nx * b.r, y: b.y - ny * b.r, nx, ny, speed } : null;
}

function addShot(world: World, aim: number, speed: number, r: number, dmg: number, heavy: boolean): Shot {
  const p = world.player;
  const x = p.x + Math.cos(aim) * GUN.muzzle;
  const y = p.y + Math.sin(aim) * GUN.muzzle;
  // px/py 從船身開始，貼在船鼻前面的敵人也打得到
  const s: Shot = {
    x, y, px: p.x, py: p.y, vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, r, dmg, heavy, dead: false, fresh: true, hit: [],
  };
  world.shots.push(s);
  return s;
}

function fireGun(world: World): void {
  const p = world.player;
  p.gunCd = GUN.interval;
  const s = addShot(world, p.aim + world.rng.range(-GUN.spread, GUN.spread), GUN.speed, GUN.r, GUN.dmg, false);
  const v = { x: p.vx, y: p.vy };
  applyRecoil(v, p.aim, GUN.recoil, SHIP.lightCap);
  p.vx = v.x;
  p.vy = v.y;
  world.events.push({ type: 'shot', x: s.x, y: s.y, aim: p.aim });
}

function fireHeavy(world: World): void {
  const p = world.player;
  const power = p.charge;
  p.charging = false;
  p.charge = 0;
  p.heavyCd = HEAVY.cooldown;
  p.gunCd = GUN.interval;
  p.invuln = Math.max(p.invuln, HEAVY.invuln);
  const s = addShot(world, p.aim, HEAVY.speed, lerp(...HEAVY.r, power), lerp(...HEAVY.dmg, power), true);
  const v = { x: p.vx, y: p.vy };
  applyRecoil(v, p.aim, lerp(...HEAVY.recoil, power), SHIP.hardCap);
  p.vx = v.x;
  p.vy = v.y;
  const radius = lerp(...HEAVY.blast, power);
  world.events.push({ type: 'heavy', x: s.x, y: s.y, aim: p.aim, power, radius });
  shockwave(world, radius, HEAVY.blastPush);
}

/** 以玩家為中心清掉敵彈、推開敵人。 */
function shockwave(world: World, radius: number, push: number): void {
  const p = world.player;
  for (const b of world.enemyShots) {
    if (!b.dead && circlesHit(p.x, p.y, radius, b.x, b.y, b.r)) {
      b.dead = true;
      world.events.push({ type: 'bulletCleared', x: b.x, y: b.y });
    }
  }
  for (const e of world.enemies) {
    if (!circlesHit(p.x, p.y, radius, e.x, e.y, e.r)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
    e.vx += ((e.x - p.x) / d) * push;
    e.vy += ((e.y - p.y) / d) * push;
  }
}

function stepCombo(world: World, dt: number): void {
  if (world.combo === 0) return;
  world.comboT -= dt;
  if (world.comboT <= 0) {
    world.events.push({ type: 'comboBreak', combo: world.combo });
    world.combo = 0;
    world.comboT = 0;
  }
}

function stepSpawns(world: World, dt: number): void {
  const d = difficulty(world.t);
  world.spawnT -= dt;
  const alive = world.enemies.length + world.warnings.length;
  if (alive === 0) world.spawnT = Math.min(world.spawnT, 0.15);
  if (world.spawnT <= 0) {
    // 小場地（手機）同樣數量會更擠，所以出怪稍慢
    const crowd = clamp(Math.sqrt(REF_AREA / (world.w * world.h)), 0.8, 1.35);
    world.spawnT = d.spawnInterval * crowd * world.rng.range(0.8, 1.2);
    const n = world.rng.next() < d.pairChance ? 2 : 1;
    for (let i = 0; i < n && alive + i < d.maxAlive; i++) addWarning(world, pickKind(world, d.weights));
  }

  const p = world.player;
  world.warnings = world.warnings.filter((m) => {
    m.t -= dt;
    if (m.t > 0) return true;
    // 預告結束時玩家剛好在上面：等玩家離開才真的出現
    if (circlesHit(m.x, m.y, SPAWN.holdDist, p.x, p.y, 0)) return true;
    addEnemy(world, m.kind, m.x, m.y);
    world.events.push({ type: 'spawn', x: m.x, y: m.y, kind: m.kind });
    return false;
  });
}

function pickKind(world: World, weights: Record<Warning['kind'], number>): Warning['kind'] {
  const kinds = Object.keys(weights) as Warning['kind'][];
  let roll = world.rng.next() * kinds.reduce((s, k) => s + weights[k], 0);
  for (const k of kinds) {
    roll -= weights[k];
    if (roll < 0) return k;
  }
  return 'seeker';
}

function addWarning(world: World, kind: Warning['kind']): void {
  const { rng, player: p } = world;
  let best = { x: 0, y: 0, d: -1 };
  // 隨機試幾個點，取第一個夠遠的；都不夠遠就取最遠的
  for (let i = 0; i < 12 && best.d < SPAWN.minDist; i++) {
    const x = rng.range(SPAWN.wall, world.w - SPAWN.wall);
    const y = rng.range(SPAWN.wall, world.h - SPAWN.wall);
    const d = Math.hypot(x - p.x, y - p.y);
    if (d > best.d) best = { x, y, d };
  }
  world.warnings.push({ x: best.x, y: best.y, kind, t: SPAWN.warn });
  world.events.push({ type: 'warn', x: best.x, y: best.y, kind });
}

function turnToward(from: number, to: number, max: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + clamp(d, -max, max);
}

function stepEnemies(world: World, dt: number): void {
  const p = world.player;
  const d = difficulty(world.t);
  const es = world.enemies;
  for (const e of es) {
    e.px = e.x;
    e.py = e.y;
    e.age += dt;
    e.flash = Math.max(0, e.flash - dt);
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy) || 1;
    // 玩家死後敵人慢慢停下
    if (world.over) steer(e, 0, 0, 200 * dt);
    else if (e.kind === 'seeker') {
      const v = 160 * d.speed;
      steer(e, (dx / dist) * v, (dy / dist) * v, 430 * d.speed * dt);
      e.angle = turnToward(e.angle, Math.atan2(e.vy, e.vx), 9 * dt);
    } else if (e.kind === 'mini') {
      const v = 195 * d.speed;
      const a = Math.atan2(dy, dx) + Math.sin(e.age * 5 + e.id) * 0.8;
      steer(e, Math.cos(a) * v, Math.sin(a) * v, 330 * dt);
      e.angle += 7 * e.spin * dt;
    } else if (e.kind === 'gunner') stepGunner(world, e, dx, dy, dist, d.fireRate, d.fanShots, d.speed, dt);
    else stepSplitter(world, e, dx, dy, d.speed, dt);

    e.x += e.vx * dt;
    e.y += e.vy * dt;
    const hitWall = bounce(world, e, e.kind === 'splitter' ? 1 : 0.6);
    if (hitWall && e.state === 'dash') {
      world.events.push(hitWall);
      e.state = 'move';
      e.timer = SPLITTER.drift;
      e.vx *= 0.35;
      e.vy *= 0.35;
    }
  }
  separate(es, dt);
}

function steer(e: Enemy, tx: number, ty: number, max: number): void {
  const dx = tx - e.vx;
  const dy = ty - e.vy;
  const d = Math.hypot(dx, dy);
  const k = d > max ? max / d : 1;
  e.vx += dx * k;
  e.vy += dy * k;
}

/** 砲手：維持距離、繞著玩家橫移，開火前停下並亮出瞄準線。 */
function stepGunner(
  world: World, e: Enemy, dx: number, dy: number, dist: number, rate: number, fan: number, speed: number, dt: number,
): void {
  e.timer -= dt;
  const toP = Math.atan2(dy, dx);
  if (e.state === 'move') {
    const radial = clamp((dist - GUNNER.range) / 90, -1, 1);
    const v = 120 * speed;
    const tx = (dx / dist) * radial * v - (dy / dist) * e.spin * v * 0.6;
    const ty = (dy / dist) * radial * v + (dx / dist) * e.spin * v * 0.6;
    steer(e, tx, ty, 320 * dt);
    e.angle = turnToward(e.angle, toP, 5 * dt);
    if (e.timer <= 0) {
      e.state = 'aim';
      e.timer = GUNNER.windup;
    }
    return;
  }
  steer(e, 0, 0, 500 * dt);
  e.angle = turnToward(e.angle, toP, 1.6 * dt);
  if (e.timer > 0) return;
  e.state = 'move';
  e.timer = (GUNNER.period / rate) * world.rng.range(0.85, 1.15);
  if (world.rng.next() < 0.4) e.spin *= -1;
  for (let i = 0; i < fan; i++) {
    const a = e.angle + (i - (fan - 1) / 2) * GUNNER.fan;
    const x = e.x + Math.cos(a) * e.r;
    const y = e.y + Math.sin(a) * e.r;
    world.enemyShots.push({
      x, y, px: x, py: y, vx: Math.cos(a) * GUNNER.bulletSpeed, vy: Math.sin(a) * GUNNER.bulletSpeed,
      r: GUNNER.bulletR, dead: false, age: 0,
    });
  }
  e.vx -= Math.cos(e.angle) * 130;
  e.vy -= Math.sin(e.angle) * 130;
  world.events.push({ type: 'enemyShot', x: e.x, y: e.y });
}

/** 裂核：漂浮，鎖定方向後直線衝刺；死掉裂成小碎核。 */
function stepSplitter(world: World, e: Enemy, dx: number, dy: number, speed: number, dt: number): void {
  e.timer -= dt;
  if (e.state === 'move') {
    e.angle += 0.7 * e.spin * dt;
    const s = Math.hypot(e.vx, e.vy) || 1;
    steer(e, (e.vx / s) * 70, (e.vy / s) * 70, 300 * dt);
    if (e.timer <= 0) {
      e.state = 'aim';
      e.timer = SPLITTER.aim / Math.min(1.4, speed);
      e.angle = Math.atan2(dy, dx);
    }
  } else if (e.state === 'aim') {
    steer(e, 0, 0, 400 * dt);
    if (e.timer <= 0) {
      e.state = 'dash';
      e.timer = SPLITTER.dash;
      e.vx = Math.cos(e.angle) * SPLITTER.dashSpeed;
      e.vy = Math.sin(e.angle) * SPLITTER.dashSpeed;
      world.events.push({ type: 'dash', x: e.x, y: e.y });
    }
  } else if (e.timer <= 0) {
    e.state = 'move';
    e.timer = SPLITTER.drift / Math.min(1.6, speed);
  }
}

/** 敵人互相推開，避免疊成一點而看不清楚。 */
function separate(es: Enemy[], dt: number): void {
  for (let i = 0; i < es.length; i++) {
    for (let j = i + 1; j < es.length; j++) {
      const a = es[i]!;
      const b = es[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r + 6;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = ((min - d) / d) * Math.min(1, 9 * dt) * 0.5;
      a.x -= dx * push;
      a.y -= dy * push;
      b.x += dx * push;
      b.y += dy * push;
    }
  }
}

function stepShots(world: World, dt: number): void {
  for (const s of world.shots) {
    // 剛射出的子彈 px/py 留在船身，讓第一步就檢查船鼻到槍口這一段
    if (s.fresh) s.fresh = false;
    else {
      s.px = s.x;
      s.py = s.y;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    for (const e of world.enemies) {
      if (e.hp <= 0 || s.hit.includes(e.id)) continue;
      if (!segmentHitsCircle(s.px, s.py, s.x, s.y, e.x, e.y, e.r + s.r)) continue;
      damage(world, e, s.dmg, Math.atan2(s.vy, s.vx), s.heavy);
      if (!s.heavy) {
        s.dead = true;
        break;
      }
      s.hit.push(e.id);
    }
    if (!s.dead && (s.x < 0 || s.y < 0 || s.x > world.w || s.y > world.h)) {
      s.dead = true;
      world.events.push({ type: 'shotWall', x: clamp(s.x, 0, world.w), y: clamp(s.y, 0, world.h) });
    }
  }
  for (const b of world.enemyShots) {
    b.px = b.x;
    b.py = b.y;
    b.age += dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < 0 || b.y < 0 || b.x > world.w || b.y > world.h) b.dead = true;
  }
  world.shots = world.shots.filter((s) => !s.dead);
  world.enemyShots = world.enemyShots.filter((b) => !b.dead);
  world.enemies = world.enemies.filter((e) => e.hp > 0);
}

export function damage(world: World, e: Enemy, dmg: number, angle: number, heavy: boolean): void {
  e.hp -= dmg;
  e.flash = 0.09;
  // 衝刺中的裂核不會被打退，否則預告的路線就不準了
  if (e.state !== 'dash') {
    const push = (heavy ? 260 : 55) * (15 / e.r);
    e.vx += Math.cos(angle) * push;
    e.vy += Math.sin(angle) * push;
  }
  if (e.hp > 0) world.events.push({ type: 'hit', x: e.x, y: e.y, kind: e.kind, angle });
  else kill(world, e, angle, heavy);
}

function kill(world: World, e: Enemy, angle: number, heavy: boolean): void {
  const { rng } = world;
  if (!world.over) registerKill(world);
  const mult = multiplier(world.combo);
  const score = ENEMY[e.kind].score * mult;
  if (!world.over) world.score += score;
  world.events.push({ type: 'kill', x: e.x, y: e.y, kind: e.kind, angle, score, combo: world.combo, mult, heavy });
  for (let i = 0; i < ENEMY[e.kind].shards; i++) {
    const a = rng.angle();
    const v = rng.range(40, 130);
    world.shards.push({
      x: e.x, y: e.y, px: e.x, py: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: SHARD.r, life: SHARD.life,
    });
  }
  if (e.kind === 'splitter') {
    const base = rng.angle();
    for (let i = 0; i < SPLITTER.minis; i++) {
      const a = base + (i / SPLITTER.minis) * Math.PI * 2;
      const m = addEnemy(world, 'mini', e.x + Math.cos(a) * 14, e.y + Math.sin(a) * 14);
      m.vx = Math.cos(a) * 290;
      m.vy = Math.sin(a) * 290;
    }
  }
}

/** 連擊加一並重設計時；倍率在加一之後計算。 */
export function registerKill(world: World): void {
  world.kills++;
  world.combo++;
  world.comboT = COMBO.window;
  world.maxCombo = Math.max(world.maxCombo, world.combo);
}

function stepShards(world: World, dt: number): void {
  const p = world.player;
  world.shards = world.shards.filter((s) => {
    s.px = s.x;
    s.py = s.y;
    s.life -= dt;
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < p.r + s.r + 6) {
      const score = SHARD.score * multiplier(world.combo);
      world.score += score;
      if (p.heavyCd > 0) {
        p.heavyCd = Math.max(0, p.heavyCd - SHARD.cooldownCut);
        if (p.heavyCd === 0) world.events.push({ type: 'heavyReady' });
      }
      world.events.push({ type: 'shard', x: s.x, y: s.y, score });
      return false;
    }
    s.vx *= Math.exp(-2.2 * dt);
    s.vy *= Math.exp(-2.2 * dt);
    if (d < SHARD.magnet) {
      s.vx += (dx / d) * 2600 * dt;
      s.vy += (dy / d) * 2600 * dt;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    bounce(world, s, 0.6);
    return s.life > 0;
  });
}

function checkPlayerHit(world: World): void {
  const p = world.player;
  if (p.invuln > 0) return;
  for (const b of world.enemyShots) {
    if (circlesHit(p.x, p.y, SHIP.hitR, b.x, b.y, b.r)) {
      b.dead = true;
      hurtPlayer(world, b.x, b.y);
      return;
    }
  }
  for (const e of world.enemies) {
    if (e.hp > 0 && circlesHit(p.x, p.y, SHIP.hitR, e.x, e.y, e.r * 0.9)) {
      hurtPlayer(world, e.x, e.y);
      return;
    }
  }
}

export function hurtPlayer(world: World, fromX: number, fromY: number): void {
  const p = world.player;
  p.hp--;
  p.charging = false;
  p.charge = 0;
  if (p.hp <= 0) {
    world.over = true;
    world.events.push({ type: 'death', x: p.x, y: p.y });
    return;
  }
  p.invuln = SHIP.invuln;
  const d = Math.hypot(p.x - fromX, p.y - fromY) || 1;
  p.vx = ((p.x - fromX) / d) * SHIP.hitKnock;
  p.vy = ((p.y - fromY) / d) * SHIP.hitKnock;
  world.events.push({ type: 'hurt', x: p.x, y: p.y, hp: p.hp });
  shockwave(world, 190, 380);
}

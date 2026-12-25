import { BOSS, COMBO, ENEMY, SHARD, SHIP, SPLITTER, type EnemyKind } from './config.ts';
import { SHIPS } from './ships.ts';
import { blastCrates, sees } from './terrain.ts';
import { applyRecoil, circlesHit, clamp, multiplier } from './rules.ts';
import type { Body, Enemy, GameEvent, World } from './types.ts';

export function addEnemy(world: World, kind: EnemyKind, x: number, y: number): Enemy {
  const { rng } = world;
  const e: Enemy = {
    id: world.nextId++, kind, x, y, px: x, py: y, vx: 0, vy: 0, r: ENEMY[kind].r, hp: ENEMY[kind].hp,
    age: 0, angle: rng.angle(), state: 'move', spin: rng.next() < 0.5 ? -1 : 1, flash: 0,
    ramCd: 0, burnCd: 0, boss: null,
    timer: kind === 'gunner' ? rng.range(0.9, 1.6) : kind === 'splitter' ? rng.range(1, 1.9) : 0,
  };
  if (kind === 'splitter') {
    e.vx = Math.cos(e.angle) * 70;
    e.vy = Math.sin(e.angle) * 70;
  }
  world.enemies.push(e);
  return e;
}

/** 碰牆反彈；有撞到時回傳撞擊事件。 */
export function bounce(world: World, b: Body, keep: number): Extract<GameEvent, { type: 'wall' }> | null {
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

/** 以玩家為中心清掉敵彈、推開敵人。 */
export function shockwave(world: World, radius: number, push: number): void {
  const p = world.player;
  for (const b of world.enemyShots) {
    if (!b.dead && circlesHit(p.x, p.y, radius, b.x, b.y, b.r)) {
      b.dead = true;
      world.events.push({ type: 'bulletCleared', x: b.x, y: b.y });
    }
  }
  for (const e of world.enemies) {
    if (e.boss || !circlesHit(p.x, p.y, radius, e.x, e.y, e.r)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
    e.vx += ((e.x - p.x) / d) * push;
    e.vy += ((e.y - p.y) / d) * push;
  }
}

export function damage(world: World, e: Enemy, dmg: number, angle: number, heavy: boolean): void {
  // 登場中的頭目還打不動
  if (e.boss?.mode === 'intro') return;
  e.hp -= dmg;
  e.flash = 0.09;
  // 衝刺中的裂核不會被打退，否則預告的路線就不準了
  if (e.state !== 'dash' && !e.boss) {
    const push = (heavy ? 260 : 55) * (15 / e.r);
    e.vx += Math.cos(angle) * push;
    e.vy += Math.sin(angle) * push;
  }
  // 頭目戰很久才會有擊殺，所以打中頭目也能維持連擊
  if (e.boss && world.combo > 0) world.comboT = Math.max(world.comboT, COMBO.window * 0.6);
  if (e.hp > 0) world.events.push({ type: 'hit', x: e.x, y: e.y, kind: e.kind, angle });
  else kill(world, e, angle, heavy);
}

export function kill(world: World, e: Enemy, angle: number, heavy: boolean): void {
  const { rng } = world;
  if (!world.over) registerKill(world);
  if (e.boss) {
    downBoss(world, e);
    return;
  }
  const mult = multiplier(world.combo);
  const score = ENEMY[e.kind].score * mult;
  if (!world.over) world.score += score;
  world.events.push({ type: 'kill', x: e.x, y: e.y, kind: e.kind, angle, score, combo: world.combo, mult, heavy });
  dropShards(world, e, ENEMY[e.kind].shards, 130);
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

function dropShards(world: World, e: Enemy, n: number, speed: number): void {
  const { rng } = world;
  for (let i = 0; i < n; i++) {
    const a = rng.angle();
    const v = rng.range(40, speed);
    world.shards.push({
      x: e.x, y: e.y, px: e.x, py: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: SHARD.r, life: SHARD.life,
    });
  }
}

export function downBoss(world: World, e: Enemy): void {
  const score = ENEMY.boss.score * e.boss!.level * multiplier(world.combo);
  world.score += score;
  world.boss = null;
  world.bossesDown++;
  const p = world.player;
  p.hp = Math.min(p.maxHp, p.hp + BOSS.heal);
  // 同一瞬間飛來的子彈不該搶走勝利
  p.invuln = Math.max(p.invuln, 3);
  dropShards(world, e, BOSS.shards, 420);
  world.events.push({ type: 'bossDown', x: e.x, y: e.y, score });
}

/** 連擊加一並重設計時；倍率在加一之後計算。 */
export function registerKill(world: World): void {
  world.kills++;
  world.combo++;
  world.comboT = COMBO.window;
  world.maxCombo = Math.max(world.maxCombo, world.combo);
}

export function hurtPlayer(world: World, fromX: number, fromY: number): void {
  const p = world.player;
  p.hp--;
  if (world.course) world.course.hurts++;
  p.charging = false;
  p.charge = 0;
  if (p.hp <= 0) {
    world.over = true;
    world.events.push({ type: 'death', x: p.x, y: p.y });
    return;
  }
  p.invuln = SHIPS[world.ship].grace;
  const d = Math.hypot(p.x - fromX, p.y - fromY) || 1;
  p.vx = ((p.x - fromX) / d) * SHIP.hitKnock;
  p.vy = ((p.y - fromY) / d) * SHIP.hitKnock;
  world.events.push({ type: 'hurt', x: p.x, y: p.y, hp: p.hp });
  shockwave(world, 190, 380);
}

/** 爆炸：傷害半徑內的敵人，把玩家推開但不傷玩家（自己的地雷） */
export function ownBlast(world: World, x: number, y: number, r: number, dmg: number, push: number): void {
  const p = world.player;
  world.events.push({ type: 'blast', x, y, r, own: true });
  for (const e of world.enemies) {
    if (e.hp > 0 && circlesHit(x, y, r, e.x, e.y, e.r) && sees(world.terrain, x, y, e.x, e.y)) damage(world, e, dmg, Math.atan2(e.y - y, e.x - x), true);
  }
  blastCrates(world, x, y, r, dmg);
  for (const b of world.enemyShots) if (circlesHit(x, y, r, b.x, b.y, b.r)) b.dead = true;
  const d = Math.hypot(p.x - x, p.y - y);
  if (d < r) applyRecoil(p, Math.atan2(y - p.y, x - p.x), push * (1 - (d / r) * 0.6), SHIP.hardCap);
}

/** 敵方爆炸：玩家在圈內就受傷 */
export function blastPlayer(world: World, x: number, y: number, r: number): void {
  const p = world.player;
  world.events.push({ type: 'blast', x, y, r, own: false });
  // 躲在地形後面就炸不到；擋下爆炸的箱子會碎
  const safe = !sees(world.terrain, x, y, p.x, p.y);
  blastCrates(world, x, y, r, 99);
  if (!world.over && !world.demo && !safe && p.invuln <= 0 && circlesHit(x, y, r, p.x, p.y, SHIP.hitR * 0.5)) hurtPlayer(world, x, y);
}

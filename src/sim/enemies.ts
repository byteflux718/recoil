import { GUNNER, SPLITTER } from './config.ts';
import { clamp } from './rules.ts';
import type { Enemy, World } from './types.ts';

export function turnToward(from: number, to: number, max: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + clamp(d, -max, max);
}

export function steer(e: Enemy, tx: number, ty: number, max: number): void {
  const dx = tx - e.vx;
  const dy = ty - e.vy;
  const d = Math.hypot(dx, dy);
  const k = d > max ? max / d : 1;
  e.vx += dx * k;
  e.vy += dy * k;
}

/** 砲手：維持距離、繞著玩家橫移，開火前停下並亮出瞄準線。 */
export function stepGunner(
  world: World, e: Enemy, dx: number, dy: number, dist: number, rate: number, fan: number, speed: number, dt: number, clear = true,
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
    // 中間有牆就先繞過去，看得到才瞄準
    if (e.timer <= 0 && clear) {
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
export function stepSplitter(world: World, e: Enemy, dx: number, dy: number, speed: number, dt: number, clear = true): void {
  e.timer -= dt;
  if (e.state === 'move') {
    e.angle += 0.7 * e.spin * dt;
    const s = Math.hypot(e.vx, e.vy) || 1;
    // 平常隨便漂；中間有牆時改往玩家的方向繞
    const d = Math.hypot(dx, dy) || 1;
    if (clear) steer(e, (e.vx / s) * 70, (e.vy / s) * 70, 300 * dt);
    else steer(e, (dx / d) * 95, (dy / d) * 95, 300 * dt);
    if (e.timer <= 0 && clear) {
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
export function separate(es: Enemy[], dt: number): void {
  for (let i = 0; i < es.length; i++) {
    for (let j = i + 1; j < es.length; j++) {
      const a = es[i]!;
      const b = es[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r + 6;
      if (a.boss || b.boss) continue;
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

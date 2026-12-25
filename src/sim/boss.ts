import { BOSS, ENEMY } from './config.ts';
import { addEnemy, blastPlayer } from './combat.ts';
import { blastCrates } from './terrain.ts';
import { steer } from './enemies.ts';
import { clamp } from './rules.ts';
import type { BossMode, BossState, Enemy, World } from './types.ts';
import { thrustNow } from './handling.ts';

/**
 * 頭目「奇點」：一直把玩家往自己吸。
 * - 環形彈幕：先亮出缺口方向，再往四周射一圈子彈。
 * - 深吸：吸力大增，同時亮出爆炸範圍，結束時引爆。
 * - 低血量：吸力變強、環形彈幕連射兩圈，並多一招追著玩家的連環轟炸。
 */
export function spawnBoss(world: World, hp: number = ENEMY.boss.hp): void {
  const p = world.player;
  const level = world.bossesDown + 1;
  const spots = [[0.5, 0.5], [0.3, 0.35], [0.7, 0.35], [0.3, 0.65], [0.7, 0.65]].map(([a, b]) => {
    const x = clamp(world.w * a!, 90, world.w - 90);
    const y = clamp(world.h * b!, 90, world.h - 90);
    return { x, y, d: Math.hypot(x - p.x, y - p.y) };
  });
  // 中央夠遠就用中央，不然挑離玩家最遠的點
  const at = spots[0]!.d >= BOSS.minDist ? spots[0]! : spots.reduce((a, b) => (b.d > a.d ? b : a));
  const e = addEnemy(world, 'boss', at.x, at.y);
  e.hp = Math.round(hp * (1 + BOSS.hpGrow * (level - 1)));
  e.boss = {
    mode: 'intro', last: 'intro', t: BOSS.intro, dur: BOSS.intro, maxHp: e.hp, level, rage: false,
    gap: 0, step: 0, pull: 0, goalX: at.x, goalY: at.y,
  };
  world.boss = e;
  world.events.push({ type: 'bossIntro', x: at.x, y: at.y });
}

/** 這一刻的吸力（加速度），永遠低於玩家連射推力。 */
export function bossPull(world: World): number {
  const e = world.boss;
  const b = e?.boss;
  if (!e || !b || b.mode === 'intro') return 0;
  const base = b.mode === 'inhale' ? BOSS.pull.inhale : BOSS.pull.idle;
  const d = Math.hypot(e.x - world.player.x, e.y - world.player.y);
  const fade = clamp(1.15 - d / 1100, 0.45, 1);
  return Math.min(base * (b.rage ? BOSS.pull.rage : 1) * fade, thrustNow(world) * BOSS.pullCap);
}

function enter(world: World, e: Enemy, b: BossState, mode: BossMode, dur: number): void {
  b.mode = mode;
  b.t = b.dur = dur;
  if (mode !== 'rest') world.events.push({ type: 'bossTell', x: e.x, y: e.y, mode });
}

export function stepBoss(world: World, e: Enemy, dt: number): void {
  const b = e.boss!;
  const p = world.player;
  const rng = world.plan?.boss ?? world.rng;
  b.t -= dt;
  e.angle += dt * (b.rage ? 1.5 : 0.8);
  b.pull = 0;
  if (b.mode === 'intro') {
    if (b.t <= 0) enter(world, e, b, 'rest', 0.8);
    return;
  }
  b.pull = bossPull(world);

  if (!b.rage && e.hp < b.maxHp * BOSS.rageAt) {
    b.rage = true;
    world.events.push({ type: 'bossRage', x: e.x, y: e.y });
  }

  // 擋路的箱子直接壓碎
  blastCrates(world, e.x, e.y, e.r, 99);
  // 慢慢漂向場地中段的隨機點；出招時停下
  const gx = b.goalX - e.x;
  const gy = b.goalY - e.y;
  const gd = Math.hypot(gx, gy);
  if (gd < 12) {
    b.goalX = world.w * rng.range(0.3, 0.7);
    b.goalY = world.h * rng.range(0.32, 0.68);
  }
  const v = b.mode === 'rest' ? BOSS.speed * (b.rage ? 1.6 : 1) : 0;
  steer(e, (gx / (gd || 1)) * v, (gy / (gd || 1)) * v, 90 * dt);

  if (b.mode === 'barrage' && b.step < BOSS.barrage && b.dur - b.t >= b.step * BOSS.barrageGap) {
    // 瞄準玩家照目前速度會到的地方
    addZone(world, p.x + p.vx * 0.35, p.y + p.vy * 0.35, BOSS.barrageR, BOSS.barrageWarn);
    b.step++;
  }
  if (b.mode === 'ring' && b.rage && b.step === 0 && b.t <= 0.45) {
    ring(world, e, b.gap);
    b.step = 1;
  }
  if (b.t > 0) return;

  if (b.mode === 'rest') {
    const moves: BossMode[] = b.rage ? ['ring', 'inhale', 'barrage'] : ['ring', 'inhale'];
    // 輪流出招，不會連續兩次同一招
    const options = moves.filter((m) => m !== b.last);
    const mode = options[Math.floor(rng.next() * options.length)]!;
    b.gap = Math.atan2(p.y - e.y, p.x - e.x) + rng.range(-1.1, 1.1);
    b.step = 0;
    b.last = mode;
    if (mode === 'ring') enter(world, e, b, mode, BOSS.ringTell + (b.rage ? 0.45 : 0));
    else if (mode === 'inhale') enter(world, e, b, mode, BOSS.inhale);
    else enter(world, e, b, mode, BOSS.barrage * BOSS.barrageGap + 0.3);
    return;
  }
  if (b.mode === 'ring') ring(world, e, b.gap + (b.rage ? 0.5 : 0));
  if (b.mode === 'inhale') blastPlayer(world, e.x, e.y, BOSS.inhaleR);
  enter(world, e, b, 'rest', BOSS.rest * (b.rage ? 0.7 : 1));
}

function ring(world: World, e: Enemy, gap: number): void {
  const n = BOSS.ringShots;
  for (let i = 0; i < n; i++) {
    const a = gap + (i / n) * Math.PI * 2;
    const off = Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap)));
    if (off < BOSS.ringGap / 2) continue;
    const x = e.x + Math.cos(a) * e.r;
    const y = e.y + Math.sin(a) * e.r;
    world.enemyShots.push({
      x, y, px: x, py: y, vx: Math.cos(a) * BOSS.ringSpeed, vy: Math.sin(a) * BOSS.ringSpeed, r: 7, dead: false, age: 0,
    });
  }
  world.events.push({ type: 'bossRing', x: e.x, y: e.y });
}

export function addZone(world: World, x: number, y: number, r: number, warn: number): void {
  const z = { x: clamp(x, 0, world.w), y: clamp(y, 0, world.h), r, t: warn, dur: warn };
  world.zones.push(z);
  world.events.push({ type: 'zone', x: z.x, y: z.y, r });
}

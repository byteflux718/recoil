import { bossPull, stepBoss } from './boss.ts';
import { bounce, damage, hurtPlayer, blastPlayer, ownBlast, shockwave } from './combat.ts';
import { CAP, GUN, HEAVY, SHARD, SHIP, SPAWN, SPLITTER } from './config.ts';
import { separate, steer, stepGunner, stepSplitter, turnToward } from './enemies.ts';
import { Rng } from './rng.ts';
import { applyBrake, applyRecoil, circlesHit, clamp, difficulty, lerp, limitSpeed, multiplier, segmentHitsCircle } from './rules.ts';
import { SHIPS, type ShipId } from './ships.ts';
import type { Enemy, Input, Shot, World } from './types.ts';
import { handling, ramSpeedNow, TAP } from './handling.ts';
import { loadout, noUpgrades } from './upgrades.ts';
import { stepWaves, threat, waveLength } from './waves.ts';

export interface WorldOptions {
  ship?: ShipId;
  /** 每日挑戰用：出怪順序不受玩家影響 */
  planned?: boolean;
}

export function createWorld(seed: number, w: number, h: number, demo = false, o: WorldOptions = {}): World {
  const ship = o.ship ?? 'comet';
  const x = w / 2;
  const y = h / 2;
  return {
    w, h, rng: new Rng(seed), ship, plan: o.planned ? { seed: seed >>> 0, beat: 0, boss: new Rng(seed ^ 0x2f6e2b1) } : null, t: 0, over: false, demo,
    player: {
      x, y, px: x, py: y, vx: 0, vy: 0, r: SHIP.r, aim: 0, hp: SHIP.hp,
      invuln: 0, gunCd: 0, heavyCd: 0, charge: 0, charging: false, wind: 0, heat: 0, hot: false,
      maxHp: SHIP.hp, campT: 0, campX: x, campY: y,
    },
    enemies: [], shots: [], enemyShots: [], shards: [], warnings: [], zones: [], mines: [], flames: [], flameT: 0,
    score: 0, kills: 0, combo: 0, comboT: 0, maxCombo: 0,
    spawnT: SPAWN.firstDelay, nextId: 1, events: [],
    wave: 1, phase: 'fight', waveT: waveLength(1), waveNew: true, boss: null, bossesDown: 0,
    cardRng: new Rng(seed ^ 0x5bd1e995), offer: null, upgrades: noUpgrades(), picked: [], gun: loadout(noUpgrades(), ship),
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
  for (const m of [...world.warnings, ...world.zones, ...world.mines, ...world.flames]) {
    m.x *= sx;
    m.y *= sy;
  }
  if (world.boss?.boss) {
    world.boss.boss.goalX *= sx;
    world.boss.boss.goalY *= sy;
  }
  world.w = w;
  world.h = h;
}

/** 推進一個固定時間步。這一步發生的事放在 world.events，畫面和音效只讀事件。選卡時整個世界凍結。 */
export function step(world: World, input: Input, dt: number): void {
  world.events = [];
  if (world.offer) return;
  if (!world.over) {
    world.t += dt;
    stepPlayer(world, input, dt);
    stepCombo(world, dt);
    if (!world.demo) stepWaves(world, dt);
  }
  stepEnemies(world, dt);
  stepZones(world, dt);
  stepMines(world, dt);
  stepFlames(world, dt);
  stepShots(world, dt);
  if (!world.over) {
    stepShards(world, dt);
    if (!world.demo) checkPlayerHit(world);
  }
  world.enemies = world.enemies.filter((e) => e.hp > 0);
}

function stepPlayer(world: World, input: Input, dt: number): void {
  const p = world.player;
  const { gun } = world;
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
  } else if (gun.windup) {
    if (input.fire) {
      const before = p.wind;
      p.wind = Math.min(1, p.wind + dt / gun.interval);
      if (before < 1 && p.wind === 1) world.events.push({ type: 'windFull' });
    } else if (input.cancel) {
      p.wind = 0;
    } else if (p.wind > 0 && p.gunCd === 0) {
      fireGun(world, p.wind);
      p.wind = 0;
    }
  } else if (input.fire && p.gunCd === 0 && !p.hot) {
    fireGun(world);
  }
  if (gun.heat) {
    const firing = input.fire && !p.hot && !p.charging;
    p.heat = clamp(p.heat + (firing ? dt / gun.heat.time : -dt / gun.heat.cool), 0, 1);
    if (p.heat === 1) {
      p.hot = true;
      world.events.push({ type: 'overheat', x: p.x, y: p.y });
    } else if (p.heat <= gun.heat.resume) p.hot = false;
  }

  // 重錘放開才射，若放開就煞車會煞掉剛得到的推力，所以改成蓄滿後按著才算停火
  const coasting = !p.charging && (gun.windup ? p.wind >= 1 : !input.fire);
  const hand = handling(world);
  const drag = Math.exp(-(coasting ? hand.coast : hand.drag) * dt);
  p.vx *= drag;
  p.vy *= drag;
  const pull = bossPull(world);
  if (pull > 0) {
    const a = Math.atan2(world.boss!.y - p.y, world.boss!.x - p.x);
    p.vx += Math.cos(a) * pull * dt;
    p.vy += Math.sin(a) * pull * dt;
  }
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > hand.cap) {
    limitSpeed(p, Math.min(SHIP.hardCap, hand.cap + (speed - hand.cap) * Math.exp(-SHIP.overDrag * dt)));
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const hit = bounce(world, p, gun.bounce);
  if (hit) world.events.push(hit);
}

function addShot(world: World, aim: number, speed: number, r: number, dmg: number, more: Partial<Shot> = {}): void {
  if (world.shots.length >= CAP.shots) return;
  const p = world.player;
  world.shots.push({
    // px/py 從船身開始，貼在船鼻前面的敵人也打得到
    x: p.x + Math.cos(aim) * GUN.muzzle, y: p.y + Math.sin(aim) * GUN.muzzle, px: p.x, py: p.y,
    vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, r, dmg,
    heavy: false, dead: false, fresh: true, bounces: 0, bounced: false, pierce: 0, homing: false, life: 3, push: 0, hit: [],
    ...more,
  });
}

/** wind 是蓄力比例；連射的船永遠是 1 */
function fireGun(world: World, wind = 1): void {
  const power = Math.max(TAP.dmg, wind);
  const push = lerp(TAP.push, 1, wind);
  const p = world.player;
  const { gun } = world;
  p.gunCd = gun.windup ? TAP.cd : gun.interval;
  for (const back of gun.tail ? [0, Math.PI] : [0]) {
    for (let i = 0; i < gun.pellets; i++) {
      const fan = (i - (gun.pellets - 1) / 2) * gun.spread;
      addShot(world, p.aim + back + fan + world.rng.range(-gun.spray, gun.spray), gun.speed, gun.r * (0.5 + power / 2), gun.dmg * power, {
        bounces: gun.bounces, pierce: power < 1 ? 0 : gun.pierce, life: gun.shotLife, push: (gun.selfPush * push) / gun.pellets,
      });
    }
    world.events.push({
      type: 'shot', x: p.x + Math.cos(p.aim + back) * GUN.muzzle, y: p.y + Math.sin(p.aim + back) * GUN.muzzle, aim: p.aim + back,
      power: (SHIPS[world.ship].recoil * push) / GUN.recoil,
    });
  }
  const { shock } = SHIPS[world.ship];
  if (shock > 0) shockwave(world, shock * wind, 300 * wind);
  const hand = handling(world);
  if (gun.brakeGain > 1) {
    if (applyBrake(p, p.aim, gun.recoil * hand.push, gun.brakeGain, hand.cap)) world.events.push({ type: 'brake', x: p.x, y: p.y });
  } else applyRecoil(p, p.aim, gun.recoil * push * hand.push, hand.cap);
}

/** 碎片回擊：從船射出追蹤彈，沒有後座力 */
function addSeekShot(world: World, i: number): void {
  if (!world.enemies.some((e) => e.hp > 0)) return;
  addShot(world, world.player.aim + (i ? 2.2 : -2.2), 640, 5, 2, { homing: true, life: 1.8 });
}

function fireHeavy(world: World): void {
  const p = world.player;
  const { gun } = world;
  const power = p.charge;
  p.charging = false;
  p.charge = 0;
  p.heavyCd = gun.heavyCd;
  p.gunCd = GUN.interval;
  p.invuln = Math.max(p.invuln, HEAVY.invuln);
  addShot(world, p.aim, HEAVY.speed, lerp(...HEAVY.r, power), lerp(...HEAVY.dmg, power), { heavy: true, pierce: Infinity });
  applyRecoil(p, p.aim, lerp(...HEAVY.recoil, power), SHIP.hardCap);
  const radius = lerp(...HEAVY.blast, power);
  world.events.push({
    type: 'heavy', x: p.x + Math.cos(p.aim) * GUN.muzzle, y: p.y + Math.sin(p.aim) * GUN.muzzle, aim: p.aim, power, radius,
  });
  shockwave(world, radius, HEAVY.blastPush);
  if (gun.mineDmg > 0 && world.mines.length < CAP.mines) world.mines.push({ x: p.x, y: p.y, t: MINE_FUSE });
}

const MINE_FUSE = 1.5;

function stepMines(world: World, dt: number): void {
  world.mines = world.mines.filter((m) => {
    m.t -= dt;
    // 裝填 0.3 秒後，敵人靠近就提早引爆
    const armed = m.t < MINE_FUSE - 0.3;
    if (m.t > 0 && !(armed && world.enemies.some((e) => circlesHit(m.x, m.y, 55, e.x, e.y, e.r)))) return true;
    ownBlast(world, m.x, m.y, world.gun.mineR, world.gun.mineDmg, 420);
    return false;
  });
}

function stepZones(world: World, dt: number): void {
  world.zones = world.zones.filter((z) => {
    z.t -= dt;
    if (z.t > 0) return true;
    blastPlayer(world, z.x, z.y, z.r);
    return false;
  });
}

/** 尾焰：飛得夠快時沿路留下火，敵人碰到會燒傷 */
function stepFlames(world: World, dt: number): void {
  const p = world.player;
  const { gun } = world;
  if (gun.flameLife > 0 && !world.over) {
    world.flameT -= dt;
    if (world.flameT <= 0 && Math.hypot(p.vx, p.vy) > 180) {
      world.flameT = 0.045;
      if (world.flames.length < CAP.flames) world.flames.push({ x: p.x, y: p.y, life: gun.flameLife });
    }
  }
  if (world.flames.length === 0) return;
  world.flames = world.flames.filter((f) => (f.life -= dt) > 0);
  for (const e of world.enemies) {
    if (e.hp <= 0 || e.burnCd > 0) continue;
    if (!world.flames.some((f) => circlesHit(f.x, f.y, 17, e.x, e.y, e.r))) continue;
    e.burnCd = 0.22;
    damage(world, e, gun.flameDmg, e.angle + Math.PI, false);
  }
}

function stepCombo(world: World, dt: number): void {
  if (world.combo === 0 || world.phase !== 'fight') return;
  world.comboT -= dt;
  if (world.comboT <= 0) {
    world.events.push({ type: 'comboBreak', combo: world.combo });
    world.combo = 0;
    world.comboT = 0;
  }
}

function stepEnemies(world: World, dt: number): void {
  const p = world.player;
  const d = difficulty(threat(world));
  const es = world.enemies;
  for (const e of es) {
    e.px = e.x;
    e.py = e.y;
    e.age += dt;
    e.flash = Math.max(0, e.flash - dt);
    e.ramCd = Math.max(0, e.ramCd - dt);
    e.burnCd = Math.max(0, e.burnCd - dt);
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy) || 1;
    // 玩家死後敵人慢慢停下
    if (world.over) steer(e, 0, 0, 200 * dt);
    else if (e.kind === 'boss') stepBoss(world, e, dt);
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

function stepShots(world: World, dt: number): void {
  const p = world.player;
  for (const s of world.shots) {
    // 剛射出的子彈 px/py 留在船身，讓第一步就檢查船鼻到槍口這一段
    if (s.fresh) s.fresh = false;
    else {
      s.px = s.x;
      s.py = s.y;
    }
    s.life -= dt;
    if (s.life <= 0) {
      s.dead = true;
      continue;
    }
    if (s.homing) home(world, s, dt);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    for (const e of world.enemies) {
      if (e.hp <= 0 || s.hit.includes(e.id)) continue;
      if (!segmentHitsCircle(s.px, s.py, s.x, s.y, e.x, e.y, e.r + s.r)) continue;
      damage(world, e, s.dmg, Math.atan2(s.vy, s.vx), s.heavy);
      if (s.pierce <= 0) {
        s.dead = true;
        break;
      }
      s.pierce--;
      s.hit.push(e.id);
    }
    if (s.dead) continue;
    if (s.bounced && !world.over && segmentHitsCircle(s.px, s.py, s.x, s.y, p.x, p.y, p.r + s.r)) {
      // 自己的反彈彈不會傷人，但會再推船一把
      const a = Math.atan2(s.vy, s.vx);
      applyRecoil(p, a + Math.PI, s.push * handling(world).push, handling(world).cap);
      world.events.push({ type: 'selfPush', x: s.x, y: s.y, angle: a });
      s.dead = true;
      continue;
    }
    if (s.x >= 0 && s.y >= 0 && s.x <= world.w && s.y <= world.h) continue;
    world.events.push({ type: 'shotWall', x: clamp(s.x, 0, world.w), y: clamp(s.y, 0, world.h) });
    if (s.bounces <= 0) {
      s.dead = true;
      continue;
    }
    s.bounces--;
    if (!s.bounced) s.dmg /= 2;
    s.bounced = true;
    s.hit = [];
    if (s.x < 0 || s.x > world.w) s.vx = -s.vx;
    if (s.y < 0 || s.y > world.h) s.vy = -s.vy;
    s.x = clamp(s.x, 0, world.w);
    s.y = clamp(s.y, 0, world.h);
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
}

function home(world: World, s: Shot, dt: number): void {
  let best = Infinity;
  let to = 0;
  for (const e of world.enemies) {
    const d = Math.hypot(e.x - s.x, e.y - s.y);
    if (e.hp <= 0 || d >= best) continue;
    best = d;
    to = Math.atan2(e.y - s.y, e.x - s.x);
  }
  if (best === Infinity) return;
  const v = Math.hypot(s.vx, s.vy);
  const a = turnToward(Math.atan2(s.vy, s.vx), to, 9 * dt);
  s.vx = Math.cos(a) * v;
  s.vy = Math.sin(a) * v;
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
      for (let i = 0; i < world.gun.seekers; i++) addSeekShot(world, i);
      world.events.push({ type: 'shard', x: s.x, y: s.y, score });
      return false;
    }
    s.vx *= Math.exp(-2.2 * dt);
    s.vy *= Math.exp(-2.2 * dt);
    if (d < world.gun.magnet || world.phase === 'clear') {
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
  const ramming = Math.hypot(p.vx, p.vy) >= ramSpeedNow(world);
  for (const e of world.enemies) {
    if (e.hp <= 0 || e.boss?.mode === 'intro') continue;
    // 剛撞過的敵人還沒分開時，不會反過來傷到玩家
    if (!ramming && e.ramCd <= 0 && p.invuln > 0) continue;
    const reach = ramming ? p.r + 4 : SHIP.hitR;
    if (!circlesHit(p.x, p.y, reach, e.x, e.y, e.r * (ramming ? 1 : 0.9)) || e.ramCd > 0) continue;
    if (ramming) {
      ram(world, e);
      continue;
    }
    if (p.invuln > 0) continue;
    hurtPlayer(world, e.x, e.y);
    return;
  }
  if (p.invuln > 0) return;
  for (const b of world.enemyShots) {
    if (circlesHit(p.x, p.y, SHIP.hitR, b.x, b.y, b.r)) {
      b.dead = true;
      hurtPlayer(world, b.x, b.y);
      return;
    }
  }
}

/** 衝撞裝甲：夠快時撞傷敵人而不受傷，但會被減速（撞頭目則被彈開） */
function ram(world: World, e: Enemy): void {
  const p = world.player;
  const a = Math.atan2(p.vy, p.vx);
  e.ramCd = 0.5;
  damage(world, e, world.gun.ramDmg, a, true);
  world.events.push({ type: 'ram', x: (p.x + e.x) / 2, y: (p.y + e.y) / 2 });
  if (e.boss) {
    const out = Math.atan2(p.y - e.y, p.x - e.x);
    p.vx = Math.cos(out) * 420;
    p.vy = Math.sin(out) * 420;
  } else {
    p.vx *= 0.82;
    p.vy *= 0.82;
  }
}

import { addZone, spawnBoss } from './boss.ts';
import { addEnemy } from './combat.ts';
import { BOSS, CAMP, OPENING, REF_AREA, SPAWN, WAVE, type SpawnKind } from './config.ts';
import { circlesHit, clamp, difficulty } from './rules.ts';
import { Rng } from './rng.ts';
import type { Warning, World } from './types.ts';
import { drawOffer, isUpgrade, loadout } from './upgrades.ts';

export const isBossWave = (wave: number) => wave % WAVE.bossEvery === 0;
export const waveLength = (wave: number) => Math.min(WAVE.max, WAVE.base + WAVE.grow * (wave - 1));

/** 打倒頭目後難度直接往前跳，不只跟著時間走 */
export const threat = (world: World) => world.course?.level.threat ?? world.t + world.bossesDown * 12;

/** 每日挑戰選敵人種類時用的難度：只看第幾波，所以每個人都一樣 */
export function plannedThreat(wave: number): number {
  let t = 0;
  for (let i = 1; i < wave; i++) t += isBossWave(i) ? 40 : waveLength(i);
  return t + waveLength(wave) / 2;
}

/** 這一批出怪用的亂數。每日挑戰由種子、波次、批次算出，和玩家之前做了什麼無關。 */
function nextBeat(world: World): Rng {
  const { plan } = world;
  if (!plan) return world.rng;
  return new Rng(Math.imul(plan.seed ^ Math.imul(world.wave, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(++plan.beat, 0xc2b2ae35));
}

export function stepWaves(world: World, dt: number): void {
  if (world.waveNew) {
    world.waveNew = false;
    world.events.push({ type: 'wave', wave: world.wave, boss: isBossWave(world.wave) });
    if (isBossWave(world.wave)) spawnBoss(world);
    else if (world.wave === 1) for (let i = 0; i < OPENING; i++) addWarning(world, 'seeker', nextBeat(world));
  }
  if (world.phase === 'clear') {
    world.waveT -= dt;
    if (world.waveT > 0) return;
    world.phase = 'pick';
    world.offer = drawOffer(world.upgrades, world.cardRng);
    world.events.push({ type: 'offer' });
    return;
  }

  if (isBossWave(world.wave)) {
    if (!world.boss) return clearWave(world, WAVE.bossClear);
    stepBossAdds(world, dt);
  } else {
    world.waveT -= dt;
    if (world.waveT <= 0) return clearWave(world, WAVE.clear);
    stepSpawns(world, dt);
  }
  stepWarnings(world, dt);
  stepCamping(world, dt);
}

/** 撐過一波：場上的敵人和子彈全部消失（不計分），留下的碎片會飛向玩家 */
function clearWave(world: World, seconds: number): void {
  for (const e of world.enemies) world.events.push({ type: 'vanish', x: e.x, y: e.y, kind: e.kind });
  for (const b of world.enemyShots) world.events.push({ type: 'bulletCleared', x: b.x, y: b.y });
  world.enemies = [];
  world.enemyShots = [];
  world.warnings = [];
  world.zones = [];
  const p = world.player;
  p.hp = Math.min(p.maxHp, p.hp + WAVE.heal);
  world.phase = 'clear';
  world.waveT = seconds;
  world.events.push({ type: 'waveClear', x: p.x, y: p.y });
}

/** 選第 i 張卡並立刻開始下一波。沒有卡可選或編號不對時回傳 false。 */
export function choose(world: World, i: number): boolean {
  const id = world.offer?.[i];
  if (!id) return false;
  const p = world.player;
  world.offer = null;
  world.picked.push(id);
  if (isUpgrade(id)) {
    world.upgrades[id]++;
    world.gun = loadout(world.upgrades, world.ship);
    if (id === 'hull') p.hp++;
    p.maxHp = world.gun.maxHp;
  } else if (id === 'repair') p.hp = Math.min(p.maxHp, p.hp + 2);
  else if (id === 'bonus') world.score += 500 * world.wave;

  world.wave++;
  world.phase = 'fight';
  world.waveT = waveLength(world.wave);
  world.waveNew = true;
  world.spawnT = 0.35;
  // 選卡時放開的重擊不該在開場突然射出去
  p.charging = false;
  p.charge = 0;
  p.wind = 0;
  if (world.plan) world.plan.beat = 0;
  p.campT = 0;
  p.invuln = Math.max(p.invuln, id === 'shield' ? 6 : 0.8);
  return true;
}

function stepSpawns(world: World, dt: number): void {
  const d = difficulty(threat(world));
  world.spawnT -= dt;
  const alive = world.enemies.length + world.warnings.length;
  if (alive === 0) world.spawnT = Math.min(world.spawnT, 0.15);
  if (world.spawnT > 0) return;
  // 小場地（手機）同樣數量會更擠，所以出怪稍慢
  const crowd = clamp(Math.sqrt(REF_AREA / (world.w * world.h)), 0.8, 1.45);
  const rng = nextBeat(world);
  const mix = world.plan ? difficulty(plannedThreat(world.wave)) : d;
  world.spawnT = d.spawnInterval * crowd * rng.range(0.8, 1.2);
  const n = rng.next() < mix.pairChance ? 2 : 1;
  for (let i = 0; i < n && alive + i < d.maxAlive; i++) addWarning(world, pickKind(rng, mix.weights), rng);
}

/** 頭目戰只來少量追獵者，讓連擊接得下去 */
function stepBossAdds(world: World, dt: number): void {
  if (world.boss?.boss?.mode === 'intro') return;
  world.spawnT -= dt;
  if (world.spawnT > 0) return;
  world.spawnT = BOSS.adds.every;
  if (world.enemies.length - 1 + world.warnings.length < BOSS.adds.max) addWarning(world, 'seeker', nextBeat(world));
}

export function stepWarnings(world: World, dt: number): void {
  const p = world.player;
  world.warnings = world.warnings.filter((m) => {
    m.t -= dt;
    if (m.t > 0) return true;
    // 預告結束時玩家剛好在上面：等玩家離開才真的出現
    if (circlesHit(m.x, m.y, SPAWN.holdDist, p.x, p.y, 0)) {
      if (world.course) moveWarning(world, m, dt);
      return true;
    }
    const e = addEnemy(world, m.kind, m.x, m.y);
    e.hp = Math.round(e.hp * difficulty(threat(world)).tough);
    world.events.push({ type: 'spawn', x: m.x, y: m.y, kind: m.kind });
    return false;
  });
}

/** 關卡裡玩家擋在出口上兩秒，就換到這一關離玩家最遠的出口。敵人才不會永遠出不來 */
function moveWarning(world: World, m: Warning, dt: number): void {
  m.held = (m.held ?? 0) + dt;
  if (m.held < 2) return;
  const p = world.player;
  const spots = (world.course!.level.script ?? []).flatMap((g) => g.foes);
  const far = spots.reduce((a, b) => (Math.hypot(b[1] - p.x, b[2] - p.y) > Math.hypot(a[1] - p.x, a[2] - p.y) ? b : a));
  Object.assign(m, { x: far[1], y: far[2], t: SPAWN.warn, held: 0 });
  world.events.push({ type: 'warn', x: m.x, y: m.y, kind: m.kind });
}

/** 貼著牆待在同一塊太久，就在腳下預告一次轟炸，逼玩家往牆開槍離開 */
export function stepCamping(world: World, dt: number): void {
  const p = world.player;
  const edge = Math.min(p.x, p.y, world.w - p.x, world.h - p.y);
  if (edge > CAMP.edge || Math.hypot(p.x - p.campX, p.y - p.campY) > CAMP.roam) {
    p.campT = 0;
    p.campX = p.x;
    p.campY = p.y;
    return;
  }
  p.campT += dt;
  if (p.campT < CAMP.patience) return;
  p.campT -= CAMP.repeat;
  addZone(world, p.x, p.y, CAMP.r, CAMP.warn);
}

function pickKind(rng: Rng, weights: Record<SpawnKind, number>): SpawnKind {
  const kinds = Object.keys(weights) as SpawnKind[];
  let roll = rng.next() * kinds.reduce((s, k) => s + weights[k], 0);
  for (const k of kinds) {
    roll -= weights[k];
    if (roll < 0) return k;
  }
  return 'seeker';
}

export function addWarning(world: World, kind: SpawnKind, rng: Rng): void {
  const p = world.player;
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

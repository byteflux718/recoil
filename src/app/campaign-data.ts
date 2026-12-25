/**
 * 介面取用關卡規則的唯一入口。
 *
 * 【暫時的假資料】真正的規則在 levels 分支的 src/sim。合併後把整個檔案換成下面的內容，介面的其他檔案都不用改：
 *
 *   import type { Growth } from '../sim/campaign.ts';
 *   import { gainXp, xpNeed } from '../sim/growth.ts';
 *   import type { World } from '../sim/types.ts';
 *
 *   export * from '../sim/campaign.ts';
 *   export type { Block, Level, Shape, Star } from '../sim/levels.ts';
 *   export { choose } from '../sim/waves.ts';
 *   export { createLevelWorld, step } from '../sim/world.ts';
 *   export const growthOf = (w: World): Growth | null => w.growth;
 *
 *   // 瀏覽器檢查和截圖用：直接跳到某個結果
 *   export function cheat(world: World, what: 'win' | 'fail' | 'levelUp'): void {
 *     const p = world.player;
 *     if (what === 'levelUp') gainXp(world, world.growth!.need + xpNeed(world.growth!.level + 1));
 *     else if (what === 'win') Object.assign(world.course!, { t: 18.4, hurts: 1, outro: 0.01 });
 *     else {
 *       Object.assign(p, { hp: 1, invuln: 0 });
 *       world.enemyShots.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, r: 40, dead: false, age: 1 });
 *     }
 *   }
 *
 * 下面的型別和函式名稱照抄 levels 分支，只有內容是假的：沒有地形、數值隨便填。
 */
import { addEnemy } from '../sim/combat.ts';
import { spawnBoss } from '../sim/boss.ts';
import type { SpawnKind } from '../sim/config.ts';
import type { ShipId } from '../sim/ships.ts';
import type { Input, World } from '../sim/types.ts';
import { drawOffer, isUpgrade, loadout } from '../sim/upgrades.ts';
import { choose as chooseWave } from '../sim/waves.ts';
import { createWorld, step as simStep } from '../sim/world.ts';

export type ByShip = Readonly<Record<ShipId, number>>;
export type Shape =
  | { readonly at: 'box'; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  | { readonly at: 'bar'; readonly x: number; readonly y: number; readonly x1: number; readonly y1: number; readonly r: number }
  | { readonly at: 'disc'; readonly x: number; readonly y: number; readonly r: number };
export type BlockKind = 'wall' | 'bumper' | 'spikes' | 'crate';
export type Block = Shape & { readonly kind: BlockKind; readonly hp?: number };
export type Goal =
  | { readonly kind: 'exit'; readonly x: number; readonly y: number }
  | { readonly kind: 'clear' }
  | { readonly kind: 'survive'; readonly seconds: number }
  | { readonly kind: 'escort'; readonly path: readonly (readonly [x: number, y: number])[]; readonly speed: number; readonly hp: number }
  | { readonly kind: 'boss'; readonly hp: number };
export type Star = { readonly kind: 'clear' } | { readonly kind: 'noHurt' } | { readonly kind: 'time'; readonly max: number } | { readonly kind: 'shots'; readonly max: ByShip } | { readonly kind: 'shards'; readonly min: number };
export interface Level {
  readonly id: string; readonly world: number; readonly no: number; readonly name: string; readonly hint: string;
  readonly kind: 'lesson' | 'action' | 'puzzle' | 'boss';
  readonly w: number; readonly h: number; readonly start: readonly [x: number, y: number];
  readonly goal: Goal; readonly stars: readonly [Star, Star, Star];
  readonly scene: 'isles' | 'ringed' | 'rocks' | 'whale' | 'wreck' | 'town' | 'storm';
  readonly upgrades: boolean; readonly heavy: boolean; readonly ammo: ByShip | null;
  readonly ease: number; readonly threat: number;
  readonly blocks: readonly Block[];
  readonly winds?: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly vx: number; readonly vy: number }[];
  readonly portals?: readonly { readonly a: readonly [x: number, y: number]; readonly b: readonly [x: number, y: number] }[];
  readonly gems?: readonly (readonly [x: number, y: number])[];
  readonly script?: readonly { readonly wait: number; readonly left?: number; readonly foes: readonly (readonly [SpawnKind, number, number])[] }[];
  readonly loop?: boolean;
}

export const RULES = 3;
export interface Growth { level: number; xp: number; need: number; pending: number }
export type WinReason = 'exit' | 'cleared' | 'survived' | 'delivered' | 'bossDown';
export type FailReason = 'hull' | 'ammo' | 'cargo';
export type StarState = 'kept' | 'lost' | 'won';
export interface GoalProgress { kind: Goal['kind']; done: number; total: number; text: string }
export interface LevelResult {
  level: string; ship: ShipId; win: boolean; reason: WinReason | FailReason; text: string;
  stars: readonly [boolean, boolean, boolean]; time: number; shots: number; hurts: number; score: number;
}
export interface LevelStatus {
  level: Level; goal: GoalProgress; ammo: { left: number; total: number } | null; cargo: { hp: number; maxHp: number } | null;
  stars: readonly [StarState, StarState, StarState]; time: number; shots: number; hurts: number; finishing: boolean; result: LevelResult | null;
}
export interface LevelRecord { stars: [boolean, boolean, boolean]; bestTime: number | null; tries: number }
export type CampaignProgress = Record<string, LevelRecord>;

// ---------- 假的十關 ----------

const box = (kind: BlockKind, x: number, y: number, w: number, h: number, hp?: number): Block =>
  ({ at: 'box', kind, x, y, w, h, ...(hp ? { hp } : {}) });
const bar = (kind: BlockKind, x: number, y: number, x1: number, y1: number, r = 12): Block => ({ at: 'bar', kind, x, y, x1, y1, r });
const by = (comet: number, puck: number, flare: number, hammer: number): ByShip => ({ comet, puck, flare, hammer });
const line = (x0: number, y0: number, x1: number, y1: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / (n - 1)), Math.round(y0 + ((y1 - y0) * i) / (n - 1))]);

/** 場地都用同一個大小，和每日挑戰相同：一眼看得完，不需要鏡頭 */
const size = { world: 1, w: 1040, h: 560 } as const;

export const LEVELS: readonly Level[] = [
  {
    ...size, id: 'w1-1', no: 1, name: '反方向', hint: '想去右邊，就往左邊開槍。', kind: 'lesson', scene: 'isles',
    start: [120, 200], goal: { kind: 'exit', x: 930, y: 400 },
    stars: [{ kind: 'clear' }, { kind: 'time', max: 18 }, { kind: 'shots', max: by(90, 34, 160, 26) }],
    upgrades: false, heavy: false, ammo: null, ease: 0, threat: 0,
    blocks: [box('wall', 330, 0, 36, 300), box('wall', 670, 260, 36, 300)],
    gems: [...line(190, 280, 300, 400, 3), ...line(350, 440, 520, 380, 3), ...line(560, 260, 690, 150, 3), ...line(800, 200, 900, 330, 3)],
  },
  {
    ...size, id: 'w1-2', no: 2, name: '越打越遠', hint: '打它的時候，你正在離開它。', kind: 'action', scene: 'ringed',
    start: [520, 280], goal: { kind: 'clear' },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 32 }],
    upgrades: true, heavy: true, ammo: null, ease: 0, threat: 4, blocks: [],
    script: [
      { wait: 1, foes: [['seeker', 900, 200], ['seeker', 940, 280], ['seeker', 900, 360]] },
      { wait: 7, foes: [['seeker', 140, 200], ['seeker', 100, 280], ['seeker', 140, 360]] },
      { wait: 8, foes: [['seeker', 420, 70], ['seeker', 520, 60], ['seeker', 620, 70]] },
      { wait: 8, foes: [['seeker', 420, 490], ['seeker', 520, 500], ['seeker', 620, 490]] },
      { wait: 8, foes: [['seeker', 940, 120], ['seeker', 940, 440], ['seeker', 100, 120], ['seeker', 100, 440]] },
    ],
  },
  {
    ...size, id: 'w1-3', no: 3, name: '煞車', hint: '往前進的方向開槍，就停得下來。', kind: 'action', scene: 'rocks',
    start: [80, 85], goal: { kind: 'exit', x: 950, y: 475 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 24 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.1, threat: 8,
    blocks: [
      box('wall', 0, 170, 800, 26), box('wall', 240, 364, 800, 26),
      box('spikes', 1012, 30, 28, 300), box('spikes', 0, 230, 28, 300),
    ],
    gems: [...line(240, 85, 760, 85, 4), ...line(800, 280, 280, 280, 4), ...line(280, 475, 780, 475, 4)],
    script: [
      { wait: 7, foes: [['seeker', 940, 280]] },
      { wait: 6, foes: [['seeker', 940, 90], ['seeker', 100, 85]] },
      { wait: 9, foes: [['seeker', 900, 280], ['seeker', 500, 85]] },
    ],
  },
  {
    ...size, id: 'w1-4', no: 4, name: '撞牆轉彎', hint: '子彈就是燃料。讓牆幫你轉彎。', kind: 'puzzle', scene: 'wreck',
    start: [90, 470], goal: { kind: 'exit', x: 300, y: 90 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'shots', max: by(26, 9, 60, 7) }],
    upgrades: false, heavy: false, ammo: by(40, 14, 90, 11), ease: 0.4, threat: 0,
    blocks: [
      box('wall', 180, 180, 600, 200),
      bar('wall', 880, 560, 1040, 400, 14), bar('wall', 1040, 160, 880, 0, 14),
      box('spikes', 0, 20, 28, 250),
    ],
  },
  {
    ...size, id: 'w1-5', no: 5, name: '逆風', hint: '風往右吹，就往右開槍頂住。', kind: 'action', scene: 'whale',
    start: [420, 280], goal: { kind: 'survive', seconds: 35 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'shards', min: 14 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.3, threat: 16,
    blocks: [box('spikes', 1012, 40, 28, 480)],
    winds: [{ x: 0, y: 0, w: 1040, h: 560, vx: 100, vy: 0 }],
    script: [
      { wait: 1, foes: [['seeker', 880, 180], ['seeker', 880, 380]] },
      { wait: 5, foes: [['gunner', 900, 280]] },
      { wait: 5, foes: [['seeker', 880, 100], ['seeker', 880, 460], ['seeker', 900, 280]] },
      { wait: 6, foes: [['gunner', 860, 120], ['seeker', 860, 440]] },
      { wait: 6, foes: [['seeker', 140, 280], ['seeker', 880, 200], ['seeker', 880, 360]] },
    ],
    loop: true,
  },
  {
    ...size, id: 'w1-6', no: 6, name: '拆出一條路', hint: '箱子打得破。打完記得轉身飛過去。', kind: 'action', scene: 'town',
    start: [100, 280], goal: { kind: 'exit', x: 960, y: 100 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 30 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.4, threat: 22,
    blocks: [
      box('wall', 280, 0, 34, 200), box('wall', 280, 360, 34, 200), box('crate', 277, 200, 40, 80), box('crate', 277, 280, 40, 80),
      box('wall', 540, 180, 34, 380), box('crate', 537, 20, 40, 80), box('crate', 537, 100, 40, 80),
      box('wall', 790, 0, 34, 380), box('crate', 787, 380, 40, 80), box('crate', 787, 460, 40, 80),
    ],
    script: [
      { wait: 1, foes: [['seeker', 60, 80], ['seeker', 60, 480]] },
      { wait: 4, foes: [['gunner', 430, 470], ['seeker', 430, 280]] },
      { wait: 12, foes: [['seeker', 60, 280], ['gunner', 680, 120]] },
      { wait: 9, foes: [['splitter', 680, 420], ['seeker', 60, 280]] },
      { wait: 9, foes: [['gunner', 930, 400], ['seeker', 430, 280]] },
    ],
  },
  {
    ...size, id: 'w1-7', no: 7, name: '一發當兩發', hint: '子彈從橡皮牆彈回來，會再推你一次。', kind: 'puzzle', scene: 'isles',
    start: [90, 90], goal: { kind: 'exit', x: 940, y: 90 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'shots', max: by(20, 8, 44, 6) }],
    upgrades: false, heavy: false, ammo: by(30, 12, 70, 9), ease: 0.5, threat: 0,
    blocks: [
      box('wall', 260, 0, 34, 380), box('wall', 740, 0, 34, 380),
      box('bumper', 30, 0, 130, 24), box('bumper', 0, 420, 24, 120), box('bumper', 860, 536, 150, 24),
      box('spikes', 460, 200, 120, 28),
    ],
  },
  {
    ...size, id: 'w1-8', no: 8, name: '推一把', hint: '打貨艙不會壞，它會跑得更快。', kind: 'action', scene: 'rocks',
    start: [90, 330], goal: { kind: 'escort', path: [[70, 440], [430, 440], [430, 130], [970, 130]], speed: 17, hp: 5 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 38 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.6, threat: 26,
    blocks: [box('wall', 180, 190, 140, 140), box('wall', 560, 260, 300, 120)],
    script: [
      { wait: 1.5, foes: [['seeker', 500, 500], ['seeker', 420, 60]] },
      { wait: 6, foes: [['seeker', 960, 460], ['seeker', 960, 60], ['gunner', 700, 470]] },
      { wait: 7, foes: [['seeker', 80, 80], ['seeker', 520, 500], ['seeker', 700, 60]] },
      { wait: 7, foes: [['splitter', 940, 460], ['gunner', 80, 100]] },
    ],
    loop: true,
  },
  {
    ...size, id: 'w1-9', no: 9, name: '隔牆開火', hint: '子彈和你都能穿過傳送門。', kind: 'action', scene: 'ringed',
    start: [120, 280], goal: { kind: 'clear' },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 48 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.75, threat: 34,
    blocks: [box('wall', 503, 0, 34, 560)],
    portals: [{ a: [420, 130], b: [620, 430] }, { a: [420, 430], b: [620, 130] }],
    script: [
      { wait: 1, foes: [['gunner', 900, 130], ['gunner', 900, 430]] },
      { wait: 9, foes: [['seeker', 960, 280], ['seeker', 860, 200], ['seeker', 860, 360]] },
      { wait: 8, foes: [['splitter', 900, 280], ['gunner', 940, 100]] },
      { wait: 10, foes: [['gunner', 90, 90], ['gunner', 90, 470], ['seeker', 960, 280]] },
      { wait: 10, foes: [['seeker', 960, 160], ['seeker', 960, 400], ['seeker', 80, 160], ['seeker', 80, 400]] },
    ],
  },
  {
    ...size, id: 'w1-10', no: 10, name: '奇點', hint: '柱子擋得住爆炸，但只能擋幾次。', kind: 'boss', scene: 'storm',
    start: [150, 280], goal: { kind: 'boss', hp: 130 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 60 }],
    upgrades: true, heavy: true, ammo: null, ease: 1, threat: 40,
    blocks: [box('crate', 175, 90, 56, 90, 14), box('crate', 809, 90, 56, 90, 14), box('crate', 175, 380, 56, 90, 14), box('crate', 809, 380, 56, 90, 14)],
    script: [
      { wait: 4, foes: [['seeker', 80, 60], ['seeker', 960, 60]] },
      { wait: 5, foes: [['seeker', 80, 500], ['seeker', 960, 500]] },
      { wait: 5, foes: [['seeker', 520, 50], ['seeker', 960, 280]] },
    ],
    loop: true,
  },
];
export const WORLD_NAMES: Readonly<Record<number, string>> = { 1: '漂流帶' };
export const levelById = (id: string): Level | null => LEVELS.find((l) => l.id === id) ?? null;
export const nextLevel = (level: Level): Level | null => LEVELS[LEVELS.indexOf(level) + 1] ?? null;

/** 測試和截圖用：直接走到某個時刻。合併後照真的規則改寫 */
export function cheat(world: World, what: 'win' | 'fail' | 'levelUp'): void {
  const c = courses.get(world)!;
  if (what === 'levelUp') Object.assign(c.growth!, { level: 3, pending: 2 }), (world.offer = drawOffer(world.upgrades, world.cardRng));
  else if (what === 'win') Object.assign(c, { t: 18.4, outro: 0.01, hurts: 1 });
  else Object.assign(world.player, { hp: 1, invuln: 0 }), world.zones.push({ x: world.player.x, y: world.player.y, r: 300, t: 0.05, dur: 1 });
}

// ---------- 假的規則 ----------

interface Course { level: Level; t: number; shots: number; hurts: number; ammo: number; done: number; outro: number; result: LevelResult | null; growth: Growth | null; left: number }
const courses = new WeakMap<World, Course>();

export function createLevelWorld(level: Level, ship: ShipId): World {
  const w = createWorld(7, level.w, level.h, false, { ship });
  const p = w.player;
  [p.x, p.y] = [p.px, p.py] = [level.start[0], level.start[1]];
  w.waveNew = false;
  courses.set(w, { level, t: 0, shots: 0, hurts: 0, ammo: level.ammo?.[ship] ?? Infinity, done: 0, outro: 0, result: null, growth: level.upgrades ? { level: 1, xp: 0, need: 3, pending: 0 } : null, left: 0 });
  for (const [kind, x, y] of level.goal.kind === 'boss' ? [] : (level.script?.[0]?.foes ?? [])) addEnemy(w, kind, x, y);
  for (const [x, y] of level.gems ?? []) w.shards.push({ x, y, px: x, py: y, vx: 0, vy: 0, r: 6, life: 99 });
  if (level.goal.kind === 'boss') spawnBoss(w);
  return w;
}
export const growthOf = (w: World): Growth | null => courses.get(w)?.growth ?? null;

export function step(world: World, input: Input, dt: number): void {
  const c = courses.get(world);
  if (!c) return simStep(world, input, dt);
  world.waveT = world.spawnT = 1e9;
  world.phase = 'fight';
  simStep(world, { ...input, fire: input.fire && c.ammo > 0, heavy: input.heavy && c.level.heavy }, dt);
  if (world.offer || c.result) return;
  const { goal } = c.level;
  const p = world.player;
  if (!c.outro) c.t += dt;
  for (const e of world.events) {
    if (e.type === 'shot') { c.shots++; c.ammo--; }
    if (e.type === 'hurt' || e.type === 'death') c.hurts++;
    if (e.type === 'shard' && c.growth && ++c.growth.xp >= c.growth.need) {
      Object.assign(c.growth, { xp: 0, need: c.growth.need + 2, level: c.growth.level + 1, pending: 1 });
      world.offer = drawOffer(world.upgrades, world.cardRng);
    }
  }
  c.left = world.enemies.length;
  const won = goal.kind === 'exit' ? Math.hypot(p.x - goal.x, p.y - goal.y) < 50 : goal.kind === 'clear' ? c.left === 0 : goal.kind === 'survive' ? c.t >= goal.seconds : goal.kind === 'escort' ? c.t * goal.speed >= 700 : world.bossesDown > 0;
  if (won && !c.outro) c.outro = 0.8;
  const stuck = c.ammo <= 0 && Math.hypot(p.vx, p.vy) < 5 && !won;
  if (c.outro) c.outro = Math.max(1e-6, c.outro - dt);
  if (!world.over && !stuck && c.outro !== 1e-6) return;
  const win = c.outro > 0;
  world.over = true;
  const [a, b] = c.level.stars.slice(1).map((s) => win && starAlive(s, world.ship, c.t, c.shots, c.hurts)) as [boolean, boolean];
  const reason = win ? ({ exit: 'exit', clear: 'cleared', survive: 'survived', escort: 'delivered', boss: 'bossDown' } as const)[goal.kind] : stuck ? 'ammo' : 'hull';
  c.result = { level: c.level.id, ship: world.ship, win, reason, text: win ? '過關了' : stuck ? '子彈用完了' : '船被打壞了', stars: [win, a, b], time: c.t, shots: c.shots, hurts: c.hurts, score: world.score };
}
export function choose(world: World, i: number): boolean {
  const c = courses.get(world);
  const id = world.offer?.[i];
  if (!c) return chooseWave(world, i);
  if (!id) return false;
  world.offer = null;
  world.picked.push(id);
  c.growth!.pending = 0;
  if (isUpgrade(id)) {
    world.upgrades[id]++;
    world.gun = loadout(world.upgrades, world.ship);
    world.player.maxHp = world.gun.maxHp;
  }
  return true;
}
export function levelStatus(world: World): LevelStatus | null {
  const c = courses.get(world);
  if (!c) return null;
  const { level } = c;
  const state = (s: Star, i: number): StarState => (c.result ? (c.result.stars[i] ? 'won' : 'lost') : starAlive(s, world.ship, c.t, c.shots, c.hurts) ? 'kept' : 'lost');
  return {
    level, goal: progressOf(world, c), ammo: level.ammo ? { left: Math.max(0, c.ammo), total: level.ammo[world.ship] } : null,
    cargo: level.goal.kind === 'escort' ? { hp: 4, maxHp: 6 } : null, stars: [state(level.stars[0], 0), state(level.stars[1], 1), state(level.stars[2], 2)],
    time: c.t, shots: c.shots, hurts: c.hurts, finishing: c.outro > 0, result: c.result,
  };
}
function progressOf(world: World, c: Course): GoalProgress {
  const { goal, script } = c.level;
  const total = script?.[0]?.foes.length ?? 1;
  if (goal.kind === 'exit') return { kind: 'exit', done: c.outro ? 1 : 0, total: 1, text: '飛到出口' };
  if (goal.kind === 'clear') return { kind: 'clear', done: Math.max(0, total - c.left), total, text: `剩 ${c.left} 隻` };
  if (goal.kind === 'survive') return { kind: 'survive', done: c.t, total: goal.seconds, text: `再撐 ${Math.ceil(goal.seconds - c.t)} 秒` };
  if (goal.kind === 'escort') return { kind: 'escort', done: c.t * goal.speed, total: 700, text: `貨艙 ${Math.floor(c.t * goal.speed / 7)}%` };
  return { kind: 'boss', done: goal.hp - (world.boss?.hp ?? 0), total: goal.hp, text: '打倒奇點' };
}
export function starAlive(s: Star, ship: ShipId, time: number, shots: number, hurts: number): boolean {
  switch (s.kind) {
    case 'clear': return true;
    case 'noHurt': return hurts === 0;
    case 'time': return time <= s.max;
    case 'shots': return shots <= s.max[ship];
    case 'shards': return true;
  }
}
export function goalText(level: Level): string {
  const { goal } = level;
  switch (goal.kind) {
    case 'exit': return '飛到出口';
    case 'clear': return '清光敵人';
    case 'survive': return `撐過 ${goal.seconds} 秒`;
    case 'escort': return '把貨艙送到終點';
    case 'boss': return '打倒奇點';
  }
}
export function starText(s: Star, ship: ShipId): string {
  switch (s.kind) {
    case 'clear': return '過關';
    case 'noHurt': return '沒受傷';
    case 'time': return `${s.max} 秒內過關`;
    case 'shots': return `最多用 ${s.max[ship]} 發子彈`;
    case 'shards': return `撿到 ${s.min} 顆碎片`;
  }
}
export const starCount = (r: LevelRecord | undefined): number => (r ? r.stars.filter(Boolean).length : 0);
export const cleared = (p: CampaignProgress, level: Level): boolean => p[level.id]?.stars[0] ?? false;
export function levelUnlocked(p: CampaignProgress, level: Level): boolean {
  const i = LEVELS.indexOf(level);
  const before = LEVELS[i - 1];
  if (i <= 0 || !before || cleared(p, level) || cleared(p, before)) return true;
  const earlier = LEVELS[i - 2];
  return before.kind === 'puzzle' && (!earlier || cleared(p, earlier));
}
export function unlockText(p: CampaignProgress, level: Level): string {
  if (levelUnlocked(p, level)) return '';
  const i = LEVELS.indexOf(level);
  const before = LEVELS[i - 1]!;
  const need = before.kind === 'puzzle' && LEVELS[i - 2] ? LEVELS[i - 2]! : before;
  return `先過第 ${need.no} 關「${need.name}」`;
}
export function recordResult(p: CampaignProgress, r: LevelResult): [boolean, boolean, boolean] {
  const rec = (p[r.level] ??= { stars: [false, false, false], bestTime: null, tries: 0 });
  rec.tries++;
  const fresh = r.stars.map((s, i) => s && !rec.stars[i]) as [boolean, boolean, boolean];
  if (!r.win) return [false, false, false];
  rec.stars = rec.stars.map((s, i) => s || r.stars[i]!) as [boolean, boolean, boolean];
  rec.bestTime = rec.bestTime === null ? r.time : Math.min(rec.bestTime, r.time);
  return fresh;
}

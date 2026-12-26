// 新舊美術對照：同一個場面、同一個種子，每個打包檔各截一張，再左右併排。
// 用法：node scripts/compare.ts <名稱=舊的 html，可用逗號接好幾個> [場面名稱開頭 ...]；新的固定是 dist/index.html，輸出到 artifacts/compare/。
// 舊版的截圖會留著重複使用。第一個參數寫 - 就只截新版、不併排，修改素材時比較快。
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';

const [old, ...only] = process.argv.slice(2);
const OUT = 'artifacts/compare';
mkdirSync(OUT, { recursive: true });
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const LAND = { ...PHONE, viewport: { width: 844, height: 390 } };
const DESK = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const SAVE = { version: 1, wave: 9, bosses: 3, ship: 'comet', plays: { comet: 9, puck: 9, flare: 9, hammer: 9 }, streak: 3, lastDay: 0, days: {} };

type Foe = [kind: string, x: number, y: number, angle: number, state?: string, timer?: number];
interface Scene {
  view: object;
  /** 縮小場地等於拉近鏡頭；不給就用正常大小 */
  zoom?: [number, number];
  ship?: string;
  wave?: number;
  hp?: number;
  aim?: number;
  /** 座標都是場地的比例 */
  at?: [number, number];
  vel?: [number, number];
  foes?: Foe[];
  /** 自己的子彈、敵彈、碎片、預告、轟炸區、地雷 */
  shots?: [number, number, number][];
  bullets?: [number, number][];
  shards?: [number, number][];
  warns?: [string, number, number, number][];
  zones?: [number, number, number, number][];
  bossAt?: [number, number];
  boss?: { mode: string; k: number; rage?: boolean; hp?: number };
  up?: Record<string, number>;
  /** 最後送出的事件，每 40 毫秒一輪 */
  events?: object[][];
  /** 一直重複送事件，截圖時一定看得到開火 */
  loop?: boolean;
  wait?: number;
  clean?: boolean;
  /** 其他畫面：直接操作介面 */
  ui?: string;
}
const mix = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i));
/** 固定的假亂數，新舊兩邊才會一樣 */
const h = (i: number, s: number) => (Math.sin(i * 127.1 + s * 311.7) * 43758.5453) % 1 * 0.5 + 0.5;
const KINDS = ['seeker', 'gunner', 'splitter', 'mini'];
const crowd = (n: number, s: number): Foe[] => Array.from({ length: n }, (_, i) => {
  const kind = KINDS[i % 4]!;
  const aim = i % 3 === 0 && (kind === 'gunner' || kind === 'splitter');
  return [kind, 0.06 + 0.88 * h(i, s), 0.1 + 0.62 * h(i, s + 3), h(i, s + 5) * 6.28, aim ? 'aim' : 'move', 0.2];
});
const kill = (kind: string, x: number, y: number) => ({ type: 'kill', kind, x, y, angle: 0.4, score: 200, combo: 6, mult: 2, heavy: false });
const shot = (power: number) => ({ type: 'shot', x: 0.5, y: 0.5, aim: 0, power, self: true });
const close = (ship: string, power: number, hp = 4): Scene => ({ view: { ...DESK, viewport: { width: 640, height: 460 } }, zoom: [170, 122], ship, hp, at: [0.44, 0.5], aim: -0.35, clean: true, events: [[shot(power)]], loop: true, wait: 400 });

const PLAY: Scene = {
  view: PHONE, ship: 'comet', wave: 3, at: [0.5, 0.72], aim: -1.2, vel: [-60, 190], hp: 3,
  foes: [['seeker', 0.3, 0.42, 1.2], ['seeker', 0.72, 0.5, 2.1], ['gunner', 0.82, 0.3, 2], ['gunner', 0.16, 0.24, 1.1, 'aim', 0.15], ['splitter', 0.5, 0.24, 1.5, 'aim', 0.25], ['mini', 0.62, 0.38, 1.9], ['mini', 0.4, 0.55, 1]],
  shots: [[0.53, 0.66, -1.2], [0.56, 0.59, -1.2], [0.6, 0.52, -1.2], [0.63, 0.45, -1.2]],
  bullets: [[0.7, 0.62], [0.24, 0.5], [0.33, 0.66], [0.86, 0.46]], shards: [[0.2, 0.8], [0.76, 0.76], [0.6, 0.86]],
  warns: [['seeker', 0.18, 0.62, 0.3], ['splitter', 0.86, 0.66, 0.5]], up: { scatter: 1, mine: 1 },
  events: [[kill('gunner', 0.42, 0.33)], [shot(1)], [shot(1)]], wait: 90,
};
const bossScene = (view: object, mode: string, k: number, rage = false): Scene => ({
  view, wave: 4, at: [0.42, 0.82], aim: -1.4, vel: [0, 60], hp: 3, boss: { mode, k, rage, hp: rage ? 0.3 : 0.8 },
  foes: [['seeker', 0.14, 0.3, 0.9], ['gunner', 0.86, 0.72, 3.4]], shots: [[0.44, 0.74, -1.4], [0.46, 0.66, -1.4]],
  bullets: rage ? [[0.2, 0.62], [0.7, 0.72], [0.8, 0.3], [0.3, 0.2]] : [], up: { scatter: 1, tail: 1, cannon: 1 }, events: [[shot(1)]], wait: 500,
});
const CHAOS: Scene = {
  view: PHONE, wave: 6, at: [0.45, 0.8], aim: -1, vel: [-200, 200], hp: 2, foes: crowd(26, 1), bullets: mix(48, (i) => [h(i, 9), 0.08 + 0.88 * h(i, 11)]),
  shards: mix(9, (i) => [h(i, 13), h(i, 14)]), shots: Array.from({ length: 14 }, (_, i) => [0.48 + 0.03 * i, 0.75 - 0.045 * i, -1 + (i % 3) * 0.12] as [number, number, number]),
  zones: [[0.68, 0.72, 84, 0.6]], up: { scatter: 2, ricochet: 1, trail: 1 },
  events: Array.from({ length: 6 }, (_, i) => [kill(KINDS[i % 4]!, h(i, 21), 0.2 + 0.5 * h(i, 22)), kill(KINDS[(i + 1) % 4]!, h(i, 23), 0.2 + 0.6 * h(i, 24)), shot(1)]), wait: 60,
};
/** 當初挑風格用的樣張場面，成品要和 artifacts/styles/b-scene.png 對得上 */
const SAMPLE: Scene = {
  view: PHONE, wave: 4, at: [0.46, 0.83], aim: -1.25, hp: 3, boss: { mode: 'rest', k: 0.35, hp: 0.78 }, bossAt: [0.52, 0.32],
  foes: [
    ['seeker', 0.17, 0.43, 1, 'move', 0.12], ['seeker', 0.86, 0.6, 2.3, 'move', 0.12], ['gunner', 0.85, 0.44, 2.25, 'aim', 0.12], ['splitter', 0.24, 0.6, 1.05, 'aim', 0.12],
    ['splitter', 0.8, 0.76, 3.6, 'move', 0.12], ['mini', 0.55, 0.55, 1.5, 'move', 0.12], ['mini', 0.1, 0.74, 0.3, 'move', 0.12],
  ],
  shots: [[0.49, 0.765, -1.25], [0.515, 0.715, -1.25], [0.54, 0.665, -1.25], [0.565, 0.615, -1.25]],
  bullets: [[0.33, 0.5], [0.66, 0.47], [0.75, 0.66], [0.4, 0.68], [0.62, 0.83], [0.2, 0.86], [0.92, 0.88], [0.45, 0.42]],
  shards: [[0.3, 0.79], [0.72, 0.9], [0.12, 0.53]], up: { scatter: 1, tail: 1, mine: 1 },
  events: [[shot(1)], [kill('gunner', 0.64, 0.7)], [shot(1)]], wait: 900,
};
/** 每一種背景配一個普通場面：bg 是手機直向，bgd 桌面，bgl 手機橫向 */
const BACKS: Record<string, Scene> = {};
for (const [tag, view] of [['bg', PHONE], ['bgd', DESK], ['bgl', LAND]] as const) {
  for (const wave of [1, 2, 3, 5, 6, 7]) BACKS[`${tag}-${wave}`] = { ...PLAY, view, wave };
  BACKS[`${tag}-4`] = bossScene(view, 'rest', 0.3);
  BACKS[`${tag}-4-rage`] = bossScene(view, 'rest', 0.3, true);
}
const SCENES: Record<string, Scene> = {
  ...BACKS,
  'ship-comet': close('comet', 1), 'ship-puck': close('puck', 2.6), 'ship-flare': close('flare', 0.56), 'ship-hammer': close('hammer', 4.8),
  'hurt-comet': { ...close('comet', 1, 1), wait: 900 }, 'hurt-hammer': { ...close('hammer', 4.8, 1), wait: 900 },
  foes: { view: DESK, zoom: [330, 206], clean: true, at: [0.1, 0.86], aim: -0.7, foes: [['seeker', 0.16, 0.34, 0.35], ['gunner', 0.4, 0.36, 0.5], ['splitter', 0.65, 0.36, 0.3], ['mini', 0.88, 0.34, 0.5], ['gunner', 0.42, 0.78, 2.7, 'aim', 0.1], ['splitter', 0.68, 0.78, 2.7, 'aim', 0.1]], bullets: [[0.27, 0.8]], shards: [[0.9, 0.76]] },
  'portrait-play': PLAY, 'desktop-play': { ...PLAY, view: DESK, ship: 'hammer', wave: 2 }, 'landscape-play': { ...PLAY, view: LAND, ship: 'puck', wave: 5 },
  'portrait-chaos': CHAOS, 'desktop-chaos': { ...CHAOS, view: DESK, wave: 7, ship: 'flare' },
  'boss-1-rest': bossScene(PHONE, 'rest', 0.3), 'boss-2-ring': bossScene(PHONE, 'ring', 0.75), 'boss-3-inhale': bossScene(PHONE, 'inhale', 0.6),
  'boss-4-barrage-rage': { ...bossScene(PHONE, 'barrage', 0.6, true), zones: [[0.3, 0.86, 84, 0.7], [0.66, 0.8, 84, 0.3]] }, 'boss-5-ring-rage': bossScene(DESK, 'ring', 0.5, true), 'boss-6-intro': bossScene(DESK, 'intro', 0.7), 'boss-7-inhale-land': bossScene(LAND, 'inhale', 0.7, true),
  style: SAMPLE,
  'ui-title-portrait': { view: PHONE, ui: 'title' }, 'ui-title-desktop': { view: DESK, ui: 'title' }, 'ui-title-landscape': { view: LAND, ui: 'title' },
  'ui-ships-portrait': { view: PHONE, ui: 'ships' }, 'ui-ships-desktop': { view: DESK, ui: 'ships' }, 'ui-ships-landscape': { view: LAND, ui: 'ships' },
  'ui-pick-portrait': { view: PHONE, ui: 'pick' }, 'ui-pick-desktop': { view: DESK, ui: 'pick' }, 'ui-pick-landscape': { view: LAND, ui: 'pick' },
  'ui-results-portrait': { view: PHONE, ui: 'results' }, 'ui-results-desktop': { view: DESK, ui: 'results' }, 'ui-share-portrait': { view: PHONE, ui: 'share' }, 'ui-share-card': { view: DESK, ui: 'share' },
};
for (const [tag, view] of [['portrait', PHONE], ['desktop', DESK], ['landscape', LAND]] as const) {
  // new- 開頭的是舊版沒有的畫面，只截新版
  for (const ui of ['daily', 'paused']) SCENES[`ui-${ui}-${tag}`] = { view, ui };
  for (const ui of ['map', 'brief', 'brief-puzzle', 'brief-boss', 'level', 'level-ammo', 'level-up', 'win', 'fail', 'settings', 'settings-restore']) SCENES[`new-${ui}-${tag}`] = { view, ui };
}
SCENES['ui-results-landscape'] = { view: LAND, ui: 'results' };

const browser = await chromium.launch();
async function take(file: string, s: Scene, name: string): Promise<string> {
  const ctx = await browser.newContext({ locale: 'zh-TW', ...s.view });
  await ctx.addInitScript((v) => localStorage.setItem('recoil.save', v), JSON.stringify(SAVE));
  await ctx.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => console.log(`${name} 錯誤：${e.message}`));
  await p.goto(`file://${resolve(file)}#debug&seed=7`);
  if (s.ui) await screen(p, s.ui, name);
  else {
    await p.click('#start');
    await p.waitForTimeout(150);
    await p.evaluate(stage, { ...s });
    await p.waitForTimeout(s.wait ?? 450);
  }
  const path = `${OUT}/${name}.png`;
  await p.screenshot({ path });
  await ctx.close();
  return path;
}

async function screen(p: Page, ui: string, name: string): Promise<void> {
  if (ui === 'title') return void (await p.waitForTimeout(4200));
  if (name.startsWith('new-')) return level(p, ui);
  if (ui === 'daily') {
    await p.click('#to-daily');
    return void (await p.waitForTimeout(300));
  }
  if (ui === 'paused') {
    await p.click('#start');
    await p.waitForTimeout(1500);
    await p.keyboard.press('Escape');
    return void (await p.waitForTimeout(300));
  }
  if (ui === 'ships') {
    await p.click('#to-ships');
    return void (await p.waitForTimeout(300));
  }
  await p.click('#start');
  await p.evaluate((u) => {
    const w = (window as any).__recoil.world;
    Object.assign(w.upgrades, { scatter: 2, tail: 1, mine: 1, hull: 1, ram: 1 });
    w.picked = ['scatter', 'scatter', 'tail', 'mine', 'hull', 'ram'];
    w.score = 128450;
    w.maxCombo = 87;
    w.wave = 7;
    w.bossesDown = 1;
    w.player.invuln = 9;
    if (u === 'pick') w.waveT = 0;
    else { w.player.invuln = 0; w.player.hp = 1; w.zones.push({ x: w.player.x, y: w.player.y, r: 200, t: 0.2, dur: 1 }); }
  }, ui);
  await p.waitForFunction((u) => (window as any).__recoil.phase === u, ui === 'pick' ? 'picking' : 'results', { timeout: 20000 });
  await p.waitForTimeout(1500);
  if (ui === 'share') {
    await p.click('#to-share');
    await p.waitForTimeout(600);
    if (name.includes('card')) {
      const src = await p.getAttribute('#s-img', 'src');
      await p.setViewportSize({ width: 1080, height: 1350 });
      await p.setContent(`<body style="margin:0"><img src="${src}" width="1080">`);
      await p.waitForTimeout(150);
    }
  }
}

/** 關卡、設定的畫面：先放好幾關的紀錄，再走到那個畫面 */
async function level(p: Page, ui: string): Promise<void> {
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('recoil.data') ?? '{"version":2,"wave":9,"bosses":3,"games":40,"best":{"2":98760,"3":45000}}');
    d.levels = { 'w1-1': { stars: [true, true, true], bestTime: 9.4, tries: 3 }, 'w1-2': { stars: [true, false, true], bestTime: 28.1, tries: 2 }, 'w1-3': { stars: [true, false, false], bestTime: 31, tries: 5 }, 'w1-4': { stars: [true, true, false], bestTime: 22, tries: 9 }, 'w1-5': { stars: [false, false, false], bestTime: null, tries: 2 } };
    localStorage.setItem('recoil.data', JSON.stringify(d));
  });
  await p.reload();
  if (ui.startsWith('settings')) {
    await p.click('#to-settings');
    if (ui === 'settings') return void (await p.waitForTimeout(300));
    const code = await p.evaluate(() => { const g = (window as any).__recoil; return g.backup(); });
    await p.click('#set-paste');
    await p.fill('#set-code', code);
    await p.click('#set-check');
    await p.locator('#set-restore').scrollIntoViewIfNeeded();
    return void (await p.waitForTimeout(300));
  }
  await p.click('#to-map');
  await p.waitForTimeout(400);
  if (ui === 'map') return;
  const id = ui === 'brief-puzzle' || ui === 'level-ammo' ? 'w1-4' : ui === 'brief-boss' ? 'w1-10' : 'w1-3';
  if (id === 'w1-10') await p.evaluate(() => (window as any).__recoil.openBrief('w1-10'));
  else await p.click(`[data-level="${id}"]`);
  await p.waitForTimeout(300);
  if (ui.startsWith('brief')) return;
  await p.click('#b-start');
  await p.waitForTimeout(ui.startsWith('level') ? 3200 : 600);
  if (ui === 'level-up') {
    await p.evaluate(() => (window as any).__recoil.cheat('levelUp'));
    await p.waitForFunction(() => (window as any).__recoil.phase === 'picking');
    return void (await p.waitForTimeout(900));
  }
  if (ui.startsWith('level')) return;
  await p.evaluate((u) => (window as any).__recoil.cheat(u), ui);
  await p.waitForFunction(() => (window as any).__recoil.phase === 'verdict');
  await p.waitForTimeout(2300);
}

/** 在頁面裡把遊戲凍住，擺成指定的場面 */
function stage(s: Scene): void {
  const g = (window as any).__recoil;
  const { fx, renderer: r } = g;
  const w = g.world;
  fx.hitstop = 1e9;
  if (s.zoom) {
    r.arena = { w: s.zoom[0], h: s.zoom[1] };
    r.maxBake = 7;
    dispatchEvent(new Event('resize'));
  }
  if (s.clean) document.head.insertAdjacentHTML('beforeend', '<style>#hud,#wave,#tools,#banner,#coach,#heavy{display:none!important}</style>');
  const p = w.player;
  const X = (x: number) => x * w.w;
  const Y = (y: number) => y * w.h;
  w.ship = s.ship ?? 'comet';
  Object.assign(w.upgrades, s.up ?? {});
  w.picked = Object.keys(s.up ?? {});
  w.gun = g.loadout(w.upgrades, w.ship);
  w.wave = s.wave ?? 1;
  w.waveNew = false;
  w.score = 21600;
  w.combo = 14;
  w.comboT = 2;
  w.warnings = [];
  p.hp = s.hp ?? 4;
  p.heavyCd = 1;
  p.aim = s.aim ?? 0;
  [p.vx, p.vy] = s.vel ?? [0, 0];
  p.x = p.px = X(s.at?.[0] ?? 0.5);
  p.y = p.py = Y(s.at?.[1] ?? 0.5);
  if (s.vel) fx.trail = Array.from({ length: 24 }, (_, i) => ({ x: p.x - (p.vx * 0.5 * (24 - i)) / 24, y: p.y - (p.vy * 0.5 * (24 - i)) / 24, life: 0.5 + i / 48 }));
  const R: Record<string, number> = { seeker: 15, gunner: 17, splitter: 25, mini: 10, boss: 46 };
  const foe = (kind: string, x: number, y: number, angle: number, state = 'move', timer = 1) => ({
    id: w.nextId++, kind, x, y, px: x, py: y, vx: Math.cos(angle) * 60, vy: Math.sin(angle) * 60, r: R[kind], hp: 9, age: 3, angle, state, timer, spin: 1, flash: 0, ramCd: 0, burnCd: 0, boss: null,
  });
  w.enemies = (s.foes ?? []).map(([k, x, y, a, st, t]) => foe(k, X(x), Y(y), a, st, t));
  if (s.boss) {
    const b = s.boss;
    const e: any = foe('boss', X(s.bossAt?.[0] ?? 0.52), Y(s.bossAt?.[1] ?? 0.45), 2);
    e.hp = 165 * (b.hp ?? 1);
    e.boss = { mode: b.mode, last: 'rest', t: 1 - b.k, dur: 1, maxHp: 165, level: 1, rage: !!b.rage, gap: 1.9, step: 0, pull: b.mode === 'inhale' ? 330 : 130, goalX: 0, goalY: 0 };
    w.enemies.push(e);
    w.boss = e;
  }
  // 跳波太突然，背景還在換、貼圖還沒畫好；先空畫到就緒
  for (let i = 0; i < 400 && r.settled && !r.settled(w); i++) r.draw(w, fx, { alpha: 1, crosshair: null, demo: false, time: performance.now() / 1000 + i / 30 });
  const shape = { ship: w.ship, speed: w.gun.speed, r: w.gun.r };
  w.shots = (s.shots ?? []).map(([x, y, a]) => ({ x: X(x), y: Y(y), px: X(x), py: Y(y), vx: Math.cos(a) * shape.speed, vy: Math.sin(a) * shape.speed, r: shape.r, dmg: 1, heavy: false, dead: false, fresh: false, bounces: 0, bounced: false, pierce: 0, homing: false, life: w.gun.shotLife * 0.6, push: 0, hit: [] }));
  w.enemyShots = (s.bullets ?? []).map(([x, y], i) => ({ x: X(x), y: Y(y), px: X(x), py: Y(y), vx: 60, vy: 30, r: 7, dead: false, age: i * 0.13 }));
  w.shards = (s.shards ?? []).map(([x, y]) => ({ x: X(x), y: Y(y), px: X(x), py: Y(y), vx: 0, vy: 0, r: 6, life: 5 }));
  w.warnings = (s.warns ?? []).map(([kind, x, y, t]) => ({ kind, x: X(x), y: Y(y), t }));
  w.zones = (s.zones ?? []).map(([x, y, r2, k]) => ({ x: X(x), y: Y(y), r: r2, t: 1 - k, dur: 1 }));
  const send = (list: object[]) => {
    const ev = list.map((e: any) => (e.self ? { ...e, aim: p.aim, x: p.x + Math.cos(p.aim) * 20, y: p.y + Math.sin(p.aim) * 20 } : { ...e, x: X(e.x), y: Y(e.y) }));
    fx.consume(ev);
    fx.hitstop = 1e9;
  };
  if (s.loop) setInterval(() => send(s.events![0]!), s.ship === 'hammer' || s.ship === 'puck' ? 130 : 40);
  else (s.events ?? []).forEach((list, i) => setTimeout(send, Math.max(0, (s.wait ?? 450) - 40 * (s.events!.length - i)), list));
}

const t0 = Date.now();
async function run(name: string, s: Scene): Promise<void> {
  const now = await take('dist/index.html', s, `${name}.new`);
  if (old === '-' || name.startsWith('new-')) return;
  const all: [string, string][] = [];
  for (const [label, file] of old!.split(',').map((x) => x.split('=') as [string, string])) {
    const before = `${name}.${basename(file, '.html')}`;
    if (!existsSync(`${OUT}/${before}.png`)) await take(file, s, before);
    all.push([label, `${OUT}/${before}.png`]);
  }
  all.push(['新版', now]);
  // 併排加標籤
  const uri = (f: string) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
  const { width } = name === 'ui-share-card' ? { width: 1080 } : (s.view as typeof PHONE).viewport;
  const dpr = name === 'ui-share-card' ? 1 : (s.view as typeof PHONE).deviceScaleFactor;
  const half = width > 900 ? (width - 12) / 2 : width;
  const c = await browser.newContext({ viewport: { width: (half + 12) * all.length - 12, height: 100 }, deviceScaleFactor: dpr });
  const page = await c.newPage();
  await page.setContent(`<body style="margin:0;background:#fff;display:flex;gap:12px;font:700 20px 'Noto Sans CJK TC',sans-serif">${all.map(([t, f]) => `<div><div style="padding:6px 10px">${t}</div><img src="${uri(f)}" style="display:block;width:${half}px"></div>`).join('')}`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  await c.close();
}
// 三頁一起截，等待動畫的時間可以重疊
const queue = Object.entries(SCENES).filter(([name]) => !only.length || only.some((o) => name.startsWith(o)));
await Promise.all([0, 1, 2].map(async () => {
  for (let next = queue.shift(); next; next = queue.shift()) await run(...next);
}));
console.log(`完成，${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
await browser.close();

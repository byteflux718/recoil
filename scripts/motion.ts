// 逐格檢查動作：接管每一個畫面，讓真正的遊戲一格一格跑，把同一個角色連續幾格裁下來排成一列。
// 用法：node scripts/motion.ts [段落名稱開頭 ...]；輸出 artifacts/motion-<組>.png。加 reduced 會打開「減少動態效果」。
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

interface Clip {
  group: 'ship' | 'foe' | 'boss';
  name: string;
  ship?: string;
  /** 場地大小，越小鏡頭越近 */
  arena: [number, number];
  /** 裁下來的範圍（世界單位）和每隔幾格取一張 */
  crop: number;
  every: number;
  /** 前幾格不截 */
  skip?: number;
  /** 開場布置；在頁面裡執行 */
  setup: string;
  /** 每一格都執行，i 是第幾格 */
  each?: string;
  /** 鏡頭看哪裡 */
  look?: string;
}
const foe = (kind: string, x: number, y: number, more = '') => `foe('${kind}', ${x}, ${y}, {${more}})`;
const boss = (mode: string, dur: number, rage = false) => `const b = foe('boss', 300, 210, {}); b.hp = ${rage ? 40 : 150}; b.boss = { mode: '${mode}', last: 'rest', t: ${dur}, dur: ${dur}, maxHp: 165, level: 1, rage: ${rage}, gap: 1.9, step: 0, pull: 130, goalX: 300, goalY: 210 }; w.boss = b; w.wave = 4; w.player.x = w.player.px = 90; w.player.y = w.player.py = 360`;
const BOSS_VIEW = { group: 'boss' as const, arena: [600, 430] as [number, number], crop: 250, look: 'w.boss || last' };
const CLIPS: Clip[] = [
  { group: 'ship', name: '彗星：連射再急轉', arena: [500, 360], crop: 120, every: 3, setup: 'p.x = 250; aim(3); fire(true)', each: 'if (i === 18) aim(-0.4)' },
  { group: 'ship', name: '彗星：撞牆', arena: [500, 360], crop: 120, every: 2, setup: 'p.x = p.px = 440; p.vx = 520; aim(3.1)' },
  { group: 'ship', name: '彗星：受擊，剩一格', arena: [500, 360], crop: 120, every: 4, setup: 'p.hp = 2; aim(-0.5); w.enemyShots.push({ x: 300, y: 180, px: 300, py: 180, vx: -200, vy: 0, r: 7, dead: false, age: 0 })' },
  { group: 'ship', name: '彗星：蓄力重擊', arena: [500, 360], crop: 170, every: 4, setup: 'aim(-0.3)', each: 'if (i === 2) heavy(true); if (i === 30) heavy(false)' },
  { group: 'ship', name: '冰壺：開一槍滑出去', ship: 'puck', arena: [500, 360], crop: 120, every: 3, setup: 'aim(3); fire(true)' },
  { group: 'ship', name: '火舌：噴火', ship: 'flare', arena: [500, 360], crop: 150, every: 3, setup: 'aim(2.6); fire(true)' },
  { group: 'ship', name: '重錘：蓄力、放開', ship: 'hammer', arena: [500, 360], crop: 150, every: 5, setup: 'aim(2.8); fire(true)', each: 'if (i === 40) fire(false)' },
  { group: 'foe', name: '追獵者：靠近、咬', arena: [500, 360], crop: 130, every: 5, setup: `p.hp = p.maxHp = 9; ${foe('seeker', 330, 180)}; aim(1.5)`, look: 'w.enemies[0] || last' },
  { group: 'foe', name: '追獵者：中彈', arena: [500, 360], crop: 130, every: 2, setup: `const e = ${foe('seeker', 330, 180, 'hp: 4')}; aim(0); fire(true)`, each: 'p.x = p.px = 180; p.vx = 0', look: 'w.enemies[0] || last' },
  { group: 'foe', name: '追獵者：擊破', arena: [500, 360], crop: 170, every: 2, skip: 6, setup: `${foe('seeker', 330, 180, 'hp: 1')}; aim(0); fire(true)`, each: 'p.x = p.px = 180; p.vx = 0', look: 'w.enemies[0] || last' },
  { group: 'foe', name: '砲手：瞄準、開火', arena: [500, 360], crop: 130, every: 7, setup: `const e = ${foe('gunner', 330, 180)}; e.state = 'aim'; e.timer = 0.9; e.angle = 3.14; aim(1.5); p.x = p.px = 80`, look: 'w.enemies[0] || last' },
  { group: 'foe', name: '裂核：張殼、衝刺', arena: [500, 360], crop: 170, every: 7, setup: `const e = ${foe('splitter', 330, 180)}; e.state = 'aim'; e.timer = 0.75; e.angle = 3.14; aim(1.5); p.y = p.py = 300; p.hp = 9`, look: 'w.enemies[0] || last' },
  { group: 'foe', name: '裂核：擊破', arena: [500, 360], crop: 190, every: 3, skip: 6, setup: `${foe('splitter', 330, 180, 'hp: 1')}; aim(0); fire(true)`, each: 'p.x = p.px = 180; p.vx = 0', look: 'last' },
  { group: 'foe', name: '碎核：慌張亂跑', arena: [500, 360], crop: 110, every: 3, setup: `${foe('mini', 330, 180)}; aim(1.5)`, look: 'w.enemies[0] || last' },
  { group: 'foe', name: '出怪預告到登場', arena: [500, 360], crop: 150, every: 6, setup: `w.warnings.push({ kind: 'gunner', x: 330, y: 180, t: 0.8 }); keep = true; aim(1.5); last = { x: 330, y: 180 }`, look: 'last' },
  { ...BOSS_VIEW, name: '頭目：登場', every: 12, setup: boss('intro', 2) },
  { ...BOSS_VIEW, name: '頭目：憋氣後環形彈幕', every: 7, setup: boss('ring', 0.95) },
  { ...BOSS_VIEW, name: '頭目：深吸', every: 14, setup: boss('inhale', 2.6) },
  { ...BOSS_VIEW, name: '頭目：轟炸', every: 14, setup: boss('barrage', 4) },
  { ...BOSS_VIEW, name: '頭目：中彈到發怒', every: 5, setup: boss('rest', 9), each: 'if (i === 12) w.boss.hp = 72; if (i === 10) w.boss.flash = 0.1' },
  { ...BOSS_VIEW, name: '頭目：發怒環形彈幕', every: 7, setup: boss('ring', 0.95, true) },
  { ...BOSS_VIEW, name: '頭目：擊破', crop: 330, every: 8, skip: 4, setup: `${boss('rest', 9, true)}; b.hp = 1; p.x = p.px = 130; p.y = p.py = 210; aim(0); fire(true)`, look: 'w.boss || last' },
];

const args = process.argv.slice(2);
const reduced = args.includes('reduced');
const only = args.filter((a) => a !== 'reduced');
mkdirSync('artifacts', { recursive: true });
const CELLS = 13;
const browser = await chromium.launch();

async function row(c: Clip): Promise<string> {
  const p = await browser.newPage({ viewport: { width: c.arena[0] * 2 + 16, height: c.arena[1] * 2 + 16 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  p.on('pageerror', (e) => console.log(`${c.name} 錯誤：${e.message}`));
  await p.addInitScript(() => {
    // 畫面由我們一格一格推；時鐘也跟著走，才不會受機器快慢影響
    const w = window as any;
    w.now = 1000;
    w.requestAnimationFrame = (f: any) => ((w.next = f), 1);
    performance.now = () => w.now;
    w.tick = () => { w.now += 1000 / 60; const f = w.next; f(w.now); };
  });
  // 沒玩過的人會直接進第 1 關；這裡要停在開始畫面
  await p.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
  await p.goto(`file://${resolve('dist/index.html')}#debug&seed=7`);
  const url = await p.evaluate(({ c, cells }) => {
    const win = window as any;
    const g = win.__recoil;
    const r = g.renderer;
    win.tick();
    r.arena = { w: c.arena[0], h: c.arena[1] };
    (document.getElementById('start') as HTMLElement).click();
    r.arena = { w: c.arena[0], h: c.arena[1] };
    dispatchEvent(new Event('resize'));
    for (let i = 0; i < 60; i++) win.tick();
    const w = g.world;
    const p = w.player;
    w.ship = c.ship ?? 'comet';
    w.gun = g.loadout(w.upgrades, w.ship);
    w.enemies.length = w.warnings.length = w.shots.length = 0;
    w.t = 200;
    w.waveT = 99;
    Object.assign(p, { x: 250, y: 180, px: 250, py: 180, vx: 0, vy: 0, invuln: 0 });
    const canvas = document.getElementById('game') as HTMLCanvasElement;
    let last: any = { x: 330, y: 180 };
    let keep = false;
    let down = false;
    let angle = 0;
    const mouse = (type: string) => {
      const q = r.toScreen(p.x + Math.cos(angle) * 150, p.y + Math.sin(angle) * 150);
      canvas.dispatchEvent(new PointerEvent(type, { clientX: q.x, clientY: q.y, buttons: down ? 1 : 0, button: 0, pointerType: 'mouse', bubbles: true, pointerId: 1 }));
    };
    const aim = (a: number) => { angle = a; mouse('pointermove'); };
    const fire = (on: boolean) => { down = on; mouse(on ? 'pointerdown' : 'pointerup'); };
    const heavy = (on: boolean) => dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'Space' }));
    const R: Record<string, number> = { seeker: 15, gunner: 17, splitter: 25, mini: 10, boss: 46 };
    const mine = new Set<number>();
    const foe = (kind: string, x: number, y: number, more: object) => {
      const e = { id: w.nextId++, kind, x, y, px: x, py: y, vx: 0, vy: 0, r: R[kind], hp: 5, age: 3, angle: Math.PI, state: 'move', timer: 2, spin: 1, flash: 0, ramCd: 0, burnCd: 0, boss: null, ...more };
      mine.add(e.id);
      w.enemies.push(e);
      return e;
    };
    const tools = { g, w, p, aim, fire, heavy, foe };
    const body = `const { g, w, p, aim, fire, heavy, foe } = T;`;
    // 段落的內容就寫在這個檔案裡，不是外來的字串
    const setup = new Function('T', 'S', `${body} let { keep, last } = S; ${c.setup}; S.keep = keep; S.last = last;`);
    const each = new Function('T', 'i', `${body} ${c.each ?? ''}`);
    const look = new Function('T', 'last', `${body} return ${c.look ?? 'p'};`);
    const S = { keep, last };
    setup(tools, S);
    ({ keep, last } = S);
    const out = document.createElement('canvas');
    const size = 150;
    out.width = size * cells;
    out.height = size;
    const o = out.getContext('2d')!;
    let n = 0;
    for (let i = 0; n < cells; i++) {
      each(tools, i);
      if (!keep) {
        w.warnings = w.warnings.filter(() => false);
        w.enemies = w.enemies.filter((e: any) => mine.has(e.id) || (e.kind === 'mini' && c.name.startsWith('裂核')));
      }
      mouse('pointermove');
      win.tick();
      const at = look(tools, last);
      last = { x: at.x, y: at.y };
      if (i < (c.skip ?? 0) || (i - (c.skip ?? 0)) % c.every) continue;
      const q = r.toScreen(at.x, at.y);
      const s = c.crop * r.scale;
      const k = canvas.width / innerWidth;
      o.fillStyle = '#160f2e';
      o.fillRect(n * size, 0, size, size);
      o.drawImage(canvas, (q.x - s / 2) * k, (q.y - s / 2) * k, s * k, s * k, n * size, 0, size - 2, size);
      n++;
    }
    return out.toDataURL();
  }, { c, cells: CELLS });
  await p.close();
  return url;
}

const rows = new Map<Clip, string>();
const list = CLIPS.filter((c) => !only.length || only.some((o) => c.name.startsWith(o) || c.group === o));
const queue = [...list];
await Promise.all([0, 1].map(async () => {
  for (let c = queue.shift(); c; c = queue.shift()) rows.set(c, await row(c));
}));
for (const group of new Set(list.map((c) => c.group))) {
  const mine = list.filter((c) => c.group === group);
  const p = await browser.newPage({ viewport: { width: 150 * CELLS, height: 100 } });
  await p.setContent(`<body style="margin:0;background:#160f2e;color:#fff;font:700 17px 'Noto Sans CJK TC',sans-serif">${mine.map((c) => `<div style="padding:5px 8px 3px">${c.name}（每 ${c.every} 格取一張）</div><img style="display:block" src="${rows.get(c)}">`).join('')}`);
  const name = `artifacts/motion-${group}${reduced ? '-reduced' : ''}.png`;
  writeFileSync(name, await p.screenshot({ fullPage: true }));
  console.log(name);
  await p.close();
}
await browser.close();

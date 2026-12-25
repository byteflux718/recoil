// 量每一層的繪圖成本：同一個最亂的頭目戰場面，畫完立刻讀回一個像素，逼瀏覽器真的畫完再計時。
// 用法：node scripts/drawcost.ts <html> [layers]；加 layers 會逐層關掉，看各省下幾毫秒。
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const [file, layers] = process.argv.slice(2);
const browser = await chromium.launch();
for (const [name, view] of [
  ['手機 390x844 2x', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }],
  ['桌面 1440x900 1x', { viewport: { width: 1440, height: 900 } }],
] as const) {
  const p = await browser.newPage(view);
  // 沒玩過的人會直接進第 1 關；這裡要停在開始畫面
  await p.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
  await p.goto(`file://${resolve(file!)}#debug&seed=7`);
  await p.click('#start');
  await p.waitForTimeout(1500);
  const out = await p.evaluate(async (each) => {
    const g = (window as any).__recoil;
    const { world: w, fx, renderer: r } = g;
    // 停掉遊戲自己的迴圈，只量這裡畫的
    window.requestAnimationFrame = () => 0;
    fx.hitstop = 1e9;
    await new Promise((f) => setTimeout(f, 100));
    let s = 5;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const kinds = ['seeker', 'gunner', 'splitter', 'mini'];
    const foe = (kind: string, rad: number, boss: any = null) => {
      const x = rnd() * w.w, y = rnd() * w.h;
      return { id: w.nextId++, kind, x, y, px: x, py: y, vx: 60, vy: 0, r: rad, hp: 50, age: 3, angle: rnd() * 6, state: 'move', timer: 1, spin: 1, flash: 0, ramCd: 0, burnCd: 0, boss };
    };
    Object.assign(w.upgrades, { scatter: 2, tail: 1, trail: 2, mine: 2 });
    w.gun = g.loadout(w.upgrades, w.ship);
    w.wave = 4;
    w.warnings = [];
    w.enemies = Array.from({ length: 36 }, (_, i) => foe(kinds[i % 4]!, 16));
    w.boss = foe('boss', 46, { mode: 'inhale', last: 'rest', t: 0.5, dur: 1, maxHp: 1, level: 1, rage: true, gap: 0, step: 0, pull: 330, goalX: 0, goalY: 0 });
    Object.assign(w.boss, { x: w.w / 2, y: w.h / 2, px: w.w / 2, py: w.h / 2 });
    w.enemies.push(w.boss);
    w.enemyShots = Array.from({ length: 70 }, () => { const x = rnd() * w.w, y = rnd() * w.h; return { x, y, px: x, py: y, vx: 60, vy: 30, r: 7, dead: false, age: rnd() }; });
    w.shots = Array.from({ length: 25 }, () => { const x = rnd() * w.w, y = rnd() * w.h; return { x, y, px: x, py: y, vx: 900, vy: 500, r: 5, heavy: false, homing: false, life: 1 }; });
    w.flames = Array.from({ length: 16 }, () => ({ x: rnd() * w.w, y: rnd() * w.h, life: 0.5 }));
    for (let i = 0; i < 90; i++) {
      if (i % 8 === 0) fx.update(1 / 60, w);
      fx.consume([{ type: 'kill', x: rnd() * w.w, y: rnd() * w.h, kind: kinds[i % 4], angle: rnd() * 6, score: 100, combo: 9, mult: 3, heavy: false }]);
    }
    const canvas = document.getElementById('game') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    let time = 10;
    const run = (n: number) => {
      const all: number[] = [];
      for (let i = 0; i < n; i++) {
        const t = performance.now();
        r.draw(w, fx, { alpha: 0.5, crosshair: null, demo: false, time: (time += 1 / 60) });
        ctx.getImageData(5, 5, 1, 1);
        all.push(performance.now() - t);
      }
      return all.sort((a, b) => a - b)[n >> 1]!;
    };
    // 等素材都備妥、背景淡入完，才量平常的成本
    for (let i = 0; i < 2000 && r.settled && !r.settled(w); i++) run(1);
    for (let i = 0; i < 25; i++) {
      time += 0.08;
      run(1);
    }
    run(15);
    const base = run(30);
    const res: Record<string, number> = { 全部: +base.toFixed(1), 粒子: fx.particleCount(), 煙: fx.puffs?.length ?? 0, 殘骸: fx.debris?.length ?? 0 };
    if (!each) return res;
    const off = (o: any, k: string, label = k) => {
      const had = Object.hasOwn(o, k);
      const f = o[k];
      o[k] = () => {};
      const t = run(16);
      if (had) o[k] = f;
      else delete o[k];
      res[label] = +(base - t).toFixed(1);
    };
    for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(r))) if (/^draw./.test(k)) off(r, k);
    for (const [k, label] of [['back', '背景'], ['troupe', '小敵人'], ['boss', '頭目']] as const) if (r[k]?.draw) off(r[k], 'draw', label);
    off(fx.grid, 'draw', '格線');
    // 頭目波的背景比平常多花多少（飄動的碎石和裂縫）
    w.wave = 3;
    for (let i = 0; i < 40; i++) run(1);
    res.頭目波背景 = +(base - run(16)).toFixed(1);
    return res;
  }, layers === 'layers');
  console.log(name, JSON.stringify(out));
  await p.close();
}
await browser.close();

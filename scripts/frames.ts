// 比較不同版本在最混亂的頭目戰能畫幾張：同一頁先量剛跳進場面時（素材可能還在補算），等素材就緒後再量一次。
// 用法：node scripts/frames.ts <phone|desktop> <輪數> <html ...>；各版本輪流跑，排除機器忽快忽慢。不要和別的工作同時跑。
import { basename, resolve } from 'node:path';
import { chromium } from 'playwright';

const [where, rounds, ...files] = process.argv.slice(2);
const view = where === 'phone' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
const SECONDS = 4;
const got: Record<string, { 開局: number[]; 就緒: number[]; 最長停頓: number[] }> = {};
const browser = await chromium.launch();
for (let i = 0; i < Number(rounds); i++) {
  // 奇數輪倒過來跑，免得固定排在後面的吃虧
  for (const file of i % 2 ? [...files].reverse() : files) {
    const p = await browser.newPage(view);
    // 沒玩過的人會直接進第 1 關；這裡要停在開始畫面
    await p.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
    await p.addInitScript(() => {
      let s = 7;
      Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    });
    await p.goto(`file://${resolve(file)}#debug&seed=7`);
    await p.click('#start');
    const r = await p.evaluate(async (seconds) => {
      const g = (window as any).__recoil;
      const w = g.world;
      // 掉幀時遊戲會自動降解析度，鎖住才比得出畫圖本身的差別
      const top = g.renderer.maxDpr;
      Object.defineProperty(g.renderer, 'maxDpr', { get: () => top, set: () => {} });
      const sleep = (ms: number) => new Promise((f) => setTimeout(f, ms));
      w.player.hp = 1e9;
      await sleep(1500);
      Object.assign(w.upgrades, { scatter: 2, ricochet: 2, tail: 1, trail: 2, mine: 2, seek: 2 });
      w.gun = g.loadout(w.upgrades, w.ship);
      w.wave = 4;
      w.waveNew = true;
      while (!w.boss) await sleep(30);
      w.boss.hp = w.boss.boss.maxHp = 1e9;
      w.boss.boss.rage = true;
      w.t = 120;
      const kinds = ['seeker', 'gunner', 'splitter', 'mini'];
      const crowd = () => {
        while (w.enemies.length < 37) {
          const i = w.nextId++;
          const x = Math.random() * w.w, y = Math.random() * w.h;
          w.enemies.push({ id: i, kind: kinds[i % 4], x, y, px: x, py: y, vx: 0, vy: 0, r: 16, hp: 50, age: 3, angle: 0, state: 'move', timer: 1, spin: 1, flash: 0, ramCd: 0, burnCd: 0, boss: null });
        }
        while (w.enemyShots.length < 60) {
          const x = Math.random() * w.w, y = Math.random() * w.h;
          w.enemyShots.push({ x, y, px: x, py: y, vx: 60, vy: 30, r: 7, dead: false, age: 0 });
        }
        for (let i = 0; i < 6; i++) g.fx.consume([{ type: 'kill', x: Math.random() * w.w, y: Math.random() * w.h, kind: kinds[i % 4], angle: 0, score: 100, combo: 9, mult: 3, heavy: false }]);
        g.fx.hitstop = 0;
      };
      const measure = async () => {
        const timer = setInterval(crowd, 60);
        await sleep(700);
        g.frames.length = 0;
        const t = performance.now();
        await sleep(seconds * 1000);
        const n = (g.frames.length / (performance.now() - t)) * 1000;
        const worst = Math.max(...g.frames.map((x: any) => x.gap));
        clearInterval(timer);
        return [n, worst];
      };
      const [cold, worst] = await measure();
      // 背景換好、不再有素材要做。立體版（r.space）和現在的版本問法不同，最舊的版本沒有素材
      const r = g.renderer;
      const t = performance.now();
      const ready = () => (r.settled ? r.settled(w) : !r.space || (r.space.shows(4) && r.kit.warm(w.ship) === false));
      while (performance.now() - t < 20000 && !ready()) await sleep(100);
      await sleep(1500);
      const [warm] = await measure();
      return { cold, warm, worst };
    }, SECONDS);
    const o = (got[basename(file)] ??= { 開局: [], 就緒: [], 最長停頓: [] });
    o.開局.push(+r.cold!.toFixed(1));
    o.就緒.push(+r.warm!.toFixed(1));
    o.最長停頓.push(Math.round(r.worst!));
    await p.close();
  }
}
for (const [k, v] of Object.entries(got)) console.log(where, k, '每秒張數', JSON.stringify(v));
await browser.close();

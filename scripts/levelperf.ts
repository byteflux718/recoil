// 關卡裡能畫幾張，和無盡模式比：同一個打包檔，船一直開火轉圈、不會死，量第 6 秒開始的 6 秒。
// 用法：node scripts/levelperf.ts <phone|desktop> [輪數] [解析度倍數]。不要和別的工作同時跑。
// 平常會頂到螢幕的 60 張；倍數給 5 之類的大數字，畫不滿 60 張時才比得出哪個比較重。
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const [where = 'phone', rounds = '1', dpr] = process.argv.slice(2);
const view: { viewport: { width: number; height: number }; deviceScaleFactor?: number } = where === 'phone' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
if (dpr) view.deviceScaleFactor = Number(dpr);
const SCENES = ['w1-8', 'w1-9', 'w1-10', '無盡第 3 波', '無盡頭目'];
const got: Record<string, string[]> = {};
const browser = await chromium.launch();
for (let i = 0; i < Number(rounds); i++) {
  for (const scene of i % 2 ? [...SCENES].reverse() : SCENES) {
    const p = await browser.newPage(view);
    await p.addInitScript(() => {
      localStorage.setItem('recoil.data', JSON.stringify({ version: 2, games: 9, levels: Object.fromEntries(Array.from({ length: 10 }, (_, k) => [`w1-${k + 1}`, { stars: [true, false, false], bestTime: 50, tries: 1 }])) }));
      localStorage.setItem('recoil.settings', JSON.stringify({ version: 1, music: false, sfx: false }));
    });
    await p.goto(`file://${resolve('dist/index.html')}#debug&seed=7`);
    const r = await p.evaluate(async ({ scene, dpr }) => {
      const g = (window as any).__recoil;
      const sleep = (ms: number) => new Promise((f) => setTimeout(f, ms));
      // 掉幀時會自動降解析度，鎖住才比得出來
      const top = dpr ?? g.renderer.maxDpr;
      Object.defineProperty(g.renderer, 'maxDpr', { get: () => top, set: () => {} });
      if (scene.startsWith('w1')) g.startLevel(scene);
      else {
        document.getElementById('start')!.click();
        g.world.wave = scene === '無盡頭目' ? 4 : 3;
        g.world.waveNew = true;
        g.world.t = 60;
      }
      const w = g.world;
      const c = document.getElementById('game')!;
      const spin = setInterval(() => {
        w.player.hp = 1e6;
        w.player.invuln = 1;
        if (w.course?.cargo) w.course.cargo.hp = 6;
        if (w.growth) w.growth.xp = 0;
        if (w.boss) w.boss.hp = Math.max(w.boss.hp, 60);
        const a = performance.now() / 700;
        const s = g.renderer.toScreen(w.player.x, w.player.y);
        for (const type of ['pointermove', 'pointerdown']) c.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', pointerId: 1, buttons: 1, clientX: s.x + Math.cos(a) * 150, clientY: s.y + Math.sin(a) * 150 }));
      }, 50);
      await sleep(6000);
      for (let k = 0; k < 50 && !g.renderer.settled(w); k++) await sleep(100);
      g.frames.length = 0;
      const t = performance.now();
      let foes = 0;
      let n = 0;
      while (performance.now() - t < 6000) {
        await sleep(100);
        foes += w.enemies.length;
        n++;
      }
      const fps = (g.frames.length / (performance.now() - t)) * 1000;
      const mean = (k: string) => g.frames.reduce((s: number, f: any) => s + f[k], 0) / g.frames.length;
      clearInterval(spin);
      return { fps, sim: mean('sim'), draw: mean('draw'), foes: foes / n, phase: g.phase };
    }, { scene, dpr: dpr ? Number(dpr) : null });
    (got[scene] ??= []).push(`${r.fps.toFixed(1)} 張/秒（規則 ${r.sim.toFixed(1)}、繪圖 ${r.draw.toFixed(1)} 毫秒，平均 ${r.foes.toFixed(1)} 隻${r.phase === 'playing' ? '' : `，停在 ${r.phase}`}）`);
    await p.close();
  }
}
for (const [k, v] of Object.entries(got)) console.log(where, k.padEnd(8), v.join('　|　'));
await browser.close();

// 量開啟速度和素材造成的停頓：多久看得到第一個畫面、之後最長的停頓、畫布總共佔多少記憶體。
// 用法：node scripts/startup.ts <html ...>。CPU 放慢 4 倍，接近中階手機。
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const browser = await chromium.launch();
for (const file of process.argv.slice(2)) {
  for (const [name, view] of [['手機 390x844 2x', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }], ['桌面 1440x900 1x', { viewport: { width: 1440, height: 900 } }]] as const) {
    const p = await browser.newPage(view);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // 沒玩過的人會直接進第 1 關；這裡要停在開始畫面
    await p.addInitScript(() => localStorage.setItem('recoil.plays', '9'));
    await p.addInitScript(() => {
      const w = window as any;
      w.sheets = [];
      const make = document.createElement.bind(document);
      document.createElement = ((t: string, o: any) => { const e = make(t, o); if (t === 'canvas') w.sheets.push(new WeakRef(e)); return e; }) as any;
      w.long = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) w.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
      const raf = requestAnimationFrame.bind(window);
      raf(() => raf(() => (w.first = performance.now())));
      // 各項素材第一次看得到的時間
      w.seen = {};
      const look = () => {
        const r = w.__recoil?.renderer;
        const mark = (k: string, ok: boolean) => { if (ok) w.seen[k] ??= Math.round(performance.now()); };
        if (r?.settled && w.__recoil.world) mark('全部素材', r.settled(w.__recoil.world));
        mark('換船縮圖', !!document.querySelector('#to-ships image'));
        if (performance.now() < 6000) raf(look);
      };
      raf(look);
    });
    await p.goto(`file://${resolve(file)}#debug&seed=7`);
    await p.waitForTimeout(6000);
    const title = await p.evaluate(() => ({ 第一個畫面: Math.round((window as any).first), ...(window as any).seen, 開頭最長停頓: Math.max(...(window as any).long.splice(0).map((l: number[]) => l[1])) }));
    await p.click('#start');
    await p.waitForTimeout(6000);
    await p.evaluate(() => { const w = (window as any).__recoil.world; w.player.invuln = 99; w.wave = 3; w.waveT = 0; (window as any).jumped = Math.round(performance.now()); });
    await p.waitForTimeout(3500);
    // 先回收，才不會把已經丟掉的畫布也算進去
    await cdp.send('HeapProfiler.collectGarbage');
    const rest = await p.evaluate(() => {
      const w = window as any;
      const px = [...w.sheets.map((r: any) => r.deref()), document.getElementById('game')].filter(Boolean).reduce((n: number, c: any) => n + c.width * c.height, 0);
      return { 玩起來最長的幾次: w.long.sort((a: number[], b: number[]) => b[1]! - a[1]!).slice(0, 4), 跳波時間: w.jumped, 畫布MB: +((px * 4) / 1048576).toFixed(1) };
    });
    console.log(file, name, JSON.stringify({ ...title, ...rest }));
    await p.close();
  }
}
await browser.close();

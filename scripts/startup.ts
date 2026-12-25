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
    await p.addInitScript(() => {
      const w = window as any;
      w.sheets = [];
      const make = document.createElement.bind(document);
      document.createElement = ((t: string, o: any) => { const e = make(t, o); if (t === 'canvas') w.sheets.push(new WeakRef(e)); return e; }) as any;
      w.long = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) w.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
      const raf = requestAnimationFrame.bind(window);
      raf(() => raf(() => (w.first = performance.now())));
    });
    await p.goto(`file://${resolve(file)}#debug&seed=7`);
    await p.waitForTimeout(6000);
    const title = await p.evaluate(() => ({ 第一個畫面: Math.round((window as any).first), 開頭的長工作: (window as any).long.splice(0) }));
    await p.click('#start');
    await p.waitForTimeout(6000);
    await p.evaluate(() => { const w = (window as any).__recoil.world; w.player.invuln = 99; w.wave = 3; w.waveT = 0; });
    await p.waitForTimeout(3500);
    const rest = await p.evaluate(() => {
      const w = window as any;
      const px = [...w.sheets.map((r: any) => r.deref()), document.getElementById('game')].filter(Boolean).reduce((n: number, c: any) => n + c.width * c.height, 0);
      return { 玩起來的長工作: w.long, 畫布MB: +((px * 4) / 1048576).toFixed(1) };
    });
    console.log(file, name, JSON.stringify({ ...title, ...rest }));
    await p.close();
  }
}
await browser.close();

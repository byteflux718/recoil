// 瀏覽器測試共用的工具：開打包後的單一檔案、讀狀態、截圖、收集錯誤與網路請求。
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type BrowserContextOptions, type Page } from 'playwright';

const FILE = `file://${resolve('dist/index.html')}`;
const OUT = 'artifacts';
mkdirSync(OUT, { recursive: true });

let failed = 0;
export const check = (name: string, ok: boolean, info: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '通過' : '失敗'}  ${name}  ${info === '' ? '' : JSON.stringify(info)}`);
};

const browser = await chromium.launch();
const problems: string[] = [];
export async function open(opts: BrowserContextOptions, hash = 'debug&seed=7', init?: () => void, now?: string): Promise<Page> {
  const ctx = await browser.newContext({ locale: 'zh-TW', ...opts });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()} ${m.text()}`));
  page.on('request', (r) => {
    if (!r.url().startsWith('file://') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) problems.push(`request ${r.url()}`);
  });
  if (now) await page.clock.setFixedTime(new Date(now));
  await page.goto(`${FILE}#${hash}`);
  return page;
}

export const state = (p: Page) =>
  p.evaluate(() => {
    const g = (window as any).__recoil;
    const { world: w, renderer: r, phase } = g;
    const pl = w.player;
    let near: any = null;
    for (const e of w.enemies) {
      const d = Math.hypot(e.x - pl.x, e.y - pl.y);
      if (!near || d < near.d) near = { d, ...r.toScreen(e.x, e.y), angle: Math.atan2(e.y - pl.y, e.x - pl.x) };
    }
    return {
      phase, t: w.t, score: w.score, kills: w.kills, hp: pl.hp, vx: pl.vx, vy: pl.vy, heavyCd: pl.heavyCd,
      ship: r.toScreen(pl.x, pl.y), near, wave: w.wave, picked: w.picked, offer: w.offer, bossesDown: w.bossesDown,
      boss: w.boss && { ...r.toScreen(w.boss.x, w.boss.y), hp: w.boss.hp, mode: w.boss.boss.mode, rage: w.boss.boss.rage }, enemies: w.enemies.length, w: w.w, h: w.h,
      inside: pl.x >= 0 && pl.y >= 0 && pl.x <= w.w && pl.y <= w.h,
    };
  });
export const phaseIs = (p: Page, phase: string, timeout = 60000) =>
  p.waitForFunction((x) => (window as any).__recoil.phase === x, phase, { timeout });
/** 這一波馬上結束，不用等 */
export const endWave = (p: Page) => p.evaluate(() => { const w = (window as any).__recoil.world; w.player.invuln = 5; w.waveT = 0; });
/** 卡片文字有沒有超出卡片或畫面，最小字級多大 */
export const cardLayout = (p: Page) =>
  p.evaluate(() => {
    let min = 99;
    let ok = true;
    for (const c of document.querySelectorAll('.card')) {
      const b = c.getBoundingClientRect();
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) ok = false;
      for (const t of c.querySelectorAll('b,.gain,.cost')) {
        const q = t.getBoundingClientRect();
        if (q.left < b.left || q.right > b.right || q.bottom > b.bottom || t.scrollWidth > t.clientWidth + 1) ok = false;
        min = Math.min(min, parseFloat(getComputedStyle(t).fontSize));
      }
    }
    return { ok, min };
  });
export const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/${name}.png` });

/** 收尾：檢查整段過程的錯誤和網路請求 */
export async function finish(): Promise<never> {
  check('console 沒有錯誤，也沒有網路請求', problems.length === 0, problems.slice(0, 5));
  await browser.close();
  process.exit(failed ? 1 : 0);
}

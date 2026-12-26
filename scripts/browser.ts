// 瀏覽器測試共用的工具：開打包後的單一檔案、讀狀態、截圖、收集錯誤與網路請求。
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, webkit, type BrowserContextOptions, type Page } from 'playwright';

const FILE = `file://${resolve('dist/index.html')}`;
const OUT = 'artifacts';
mkdirSync(OUT, { recursive: true });

let failed = 0;
export const check = (name: string, ok: boolean, info: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '通過' : '失敗'}  ${name}  ${info === '' ? '' : JSON.stringify(info)}`);
};

/** BROWSER=webkit 用 Safari 的核心跑同一套檢查。它和真的 iPhone 仍不一樣：字型、網址列、多指觸控都不同 */
export const ENGINE = process.env.BROWSER === 'webkit' ? 'webkit' : 'chromium';
const browser = await { chromium, webkit }[ENGINE].launch();
const problems: string[] = [];
/** isNew：從來沒玩過。不給就當成玩過的人，會停在開始畫面 */
export async function open({ isNew = false, ...opts }: BrowserContextOptions & { isNew?: boolean }, hash = 'debug&seed=7', init?: () => void, now?: string, url = `${FILE}#${hash}`): Promise<Page> {
  // WebKit 沒有剪貼簿權限這個選項，改用假的剪貼簿，只驗證寫進去的內容。沒有顯示卡的機器畫高解析度太慢，版面只看 CSS 像素，1 倍就夠
  const clip = ENGINE === 'webkit' && opts.permissions?.some((x) => x.startsWith('clipboard')) === true;
  if (ENGINE === 'webkit') {
    delete opts.permissions;
    opts.deviceScaleFactor = 1;
  }
  const ctx = await browser.newContext({ locale: 'zh-TW', ...opts });
  if (clip) await ctx.addInitScript(() => {
    let text = '';
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void (text = t), readText: async () => text } });
  });
  if (!isNew) await ctx.addInitScript(() => localStorage.getItem('recoil.plays') ?? localStorage.setItem('recoil.plays', '0'));
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()} ${m.text()}`));
  page.on('request', (r) => {
    // 同網域的檢查會用本機伺服器
    if (!r.url().startsWith('file://') && !(url.startsWith('http') && new URL(r.url()).origin === new URL(url).origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) problems.push(`request ${r.url()}`);
  });
  if (now) await page.clock.setFixedTime(new Date(now));
  await page.goto(url);
  return page;
}

export interface Finger { x: number; y: number; id: number }
/**
 * 多指觸控。Chromium 走 CDP，是瀏覽器真正的觸控輸入；WebKit 沒有這種介面，
 * 改成在手指底下的元素發出 pointer 事件，之後的事件都送給同一個元素（等於 pointer capture）。
 */
export async function fingers(p: Page): Promise<(type: 'touchStart' | 'touchMove' | 'touchEnd', points: Finger[]) => Promise<unknown>> {
  if (ENGINE === 'chromium') {
    const cdp = await p.context().newCDPSession(p);
    return (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  return (type, points) => p.evaluate(([kind, list]) => {
    const held = ((window as any).held ??= new Map<number, Element>()) as Map<number, Element>;
    for (const { x, y, id } of list) {
      const fresh = kind === 'touchStart' && !held.has(id);
      if (fresh) held.set(id, document.elementFromPoint(x, y) ?? document.body);
      const at = held.get(id);
      if (!at || (kind === 'touchStart' && !fresh)) continue;
      const name = { touchStart: 'pointerdown', touchMove: 'pointermove', touchEnd: 'pointerup' }[kind];
      at.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, pointerId: id + 100, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, buttons: kind === 'touchEnd' ? 0 : 1 }));
      if (kind === 'touchEnd') held.delete(id);
    }
  }, [type, points] as const);
}

export const PHONE = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
export const PORTRAIT = { ...PHONE, viewport: { width: 390, height: 844 } };
export const LANDSCAPE = { ...PHONE, viewport: { width: 844, height: 390 } };
export const DESKTOP = { viewport: { width: 1440, height: 900 } };
/** 換一份存檔重新開啟。剛寫進 localStorage 就重新載入，偶爾會讀到舊的，所以載入後確認過才往下走 */
export async function reloadWith(p: Page, data: object, hash?: string): Promise<void> {
  const text = JSON.stringify(data);
  for (let i = 0; i < 4; i++) {
    await p.evaluate(([d, h]) => { localStorage.setItem('recoil.data', d!); if (h) history.replaceState(null, '', `#${h}`); }, [text, hash] as const);
    await p.reload();
    await p.waitForFunction(() => (window as any).__recoil);
    if ((await p.evaluate(() => localStorage.getItem('recoil.data'))) === text) return;
  }
  throw new Error('存檔換不過去');
}
/** 現在的存檔 */
export const saved = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('recoil.data') ?? 'null'));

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
/** 等遊戲裡過了幾秒。不看真的時間，畫面慢的引擎也一樣 */
export const played = (p: Page, seconds: number) =>
  p.evaluate((s) => new Promise<void>((done) => {
    const from = (window as any).__recoil.world.t;
    const end = performance.now() + 8000;
    const step = (): unknown => ((window as any).__recoil.world.t - from >= s || performance.now() > end ? done() : requestAnimationFrame(step));
    step();
  }), seconds);
/** 等畫面切換後不收按鍵的那一下過去。和主迴圈一樣一格最多算 0.1 秒 */
export const keysReady = (p: Page) =>
  p.evaluate(() => new Promise<void>((done) => {
    let sum = 0;
    let last = performance.now();
    const step = (now: number): void => {
      sum += Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (sum >= 0.45) done();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }));
export const phaseIs = (p: Page, phase: string, timeout = 60000) =>
  p.waitForFunction((x) => (window as any).__recoil.phase === x, phase, { timeout });
/** 這一波馬上結束，不用等；清場時補一次升級，下一波開始前就會出卡 */
export const endWave = async (p: Page) => {
  await p.evaluate(() => { const w = (window as any).__recoil.world; w.player.invuln = 5; w.waveT = 0; });
  await p.waitForFunction(() => (window as any).__recoil.world.phase === 'clear');
  // 剩下的碎片拿掉，才會剛好只升一級
  await p.evaluate(() => { const w = (window as any).__recoil.world; w.shards.length = 0; if (w.growth) Object.assign(w.growth, { xp: 0, pending: 1 }); });
};
/**
 * 記下每一槍的遊戲時間和之後的最高船速，並讓場上一直沒有敵人，船放在中央不動。
 * 檢查「有沒有開槍、有沒有被推動」時用它：看遊戲裡發生的事，不看過了幾毫秒，機器忙的時候也不會誤判。
 */
export const watchShots = (p: Page) =>
  p.evaluate(() => {
    const g = (window as any).__recoil;
    const log = ((window as any).log = { shots: [] as number[], peak: 0, x: 0, y: 0 });
    const w = g.world;
    const pl = w.player;
    Object.assign(pl, { x: w.w / 2, y: w.h / 2, px: w.w / 2, py: w.h / 2, vx: 0, vy: 0 });
    Object.assign(log, { x: pl.x, y: pl.y });
    // 刪掉蓋上去的那一層，原本的 consume 就回來了
    delete g.fx.consume;
    const consume = g.fx.consume.bind(g.fx);
    g.fx.consume = (events: any[]) => {
      const now = (window as any).log;
      const { world } = g;
      for (const e of events) if (e.type === 'shot') now.shots.push(world.t);
      now.peak = Math.max(now.peak, Math.hypot(world.player.vx, world.player.vy));
      world.enemies.length = world.warnings.length = world.enemyShots.length = 0;
      consume(events);
    };
  });
/** 看完了，敵人恢復正常出現 */
export const unwatchShots = (p: Page) => p.evaluate(() => { delete (window as any).__recoil.fx.consume; });
/** 從 watchShots 開始到現在的紀錄 */
export const shotLog = (p: Page) =>
  p.evaluate(() => {
    const { shots, peak, x, y } = (window as any).log;
    const { world: w } = (window as any).__recoil;
    return { shots: shots as number[], peak: peak as number, moved: Math.hypot(w.player.x - x, w.player.y - y), v: Math.hypot(w.player.vx, w.player.vy), wind: w.player.wind, interval: w.gun.interval };
  });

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

/** 目前畫面上的文字和按鈕：有沒有超出畫面、互相重疊，最小字級多大 */
export const layout = (p: Page) =>
  p.evaluate(() => {
    const root = document.getElementById(document.body.dataset.phase!.replace('picking', 'pick'))!;
    const bad: string[] = [];
    let min = 99;
    const boxes: { b: DOMRect; t: string; n: HTMLElement }[] = [];
    for (const n of root.querySelectorAll<HTMLElement>('*')) {
      const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
      const b = n.getBoundingClientRect();
      if (!own || b.width === 0 || n.closest('svg, .sr, #map-scroll')) continue;
      const t = n.textContent!.trim().slice(0, 14);
      min = Math.min(min, parseFloat(getComputedStyle(n).fontSize));
      if (b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) bad.push(`超出 ${t}`);
      if (n.scrollWidth > n.clientWidth + 2 && getComputedStyle(n).display !== 'inline') bad.push(`切到 ${t}`);
      for (const o of boxes) {
        if (Math.min(b.right, o.b.right) - Math.max(b.left, o.b.left) > 2 && Math.min(b.bottom, o.b.bottom) - Math.max(b.top, o.b.top) > 3
          && !o.n.contains(n)) bad.push(`重疊 ${o.t} / ${t}`);
      }
      boxes.push({ b, t, n });
    }
    // 手指要按得到：每個按鈕至少 44×44
    if (document.body.classList.contains('touch')) {
      for (const n of root.querySelectorAll<HTMLElement>('button')) {
        const b = n.getBoundingClientRect();
        if (b.width > 0 && Math.min(b.width, b.height) < 43.5) bad.push(`太小 ${n.id || n.textContent!.trim().slice(0, 10)} ${Math.round(b.width)}×${Math.round(b.height)}`);
      }
    }
    return { min, bad };
  });
export async function look(p: Page, name: string): Promise<void> {
  await p.waitForTimeout(350);
  await shot(p, name);
  const l = await layout(p);
  check(`版面 ${name}`, l.bad.length === 0 && l.min >= 14, l);
}

/** 收尾：檢查整段過程的錯誤和網路請求 */
export async function finish(): Promise<never> {
  check('console 沒有錯誤，也沒有網路請求', problems.length === 0, problems.slice(0, 5));
  await browser.close();
  process.exit(failed ? 1 : 0);
}

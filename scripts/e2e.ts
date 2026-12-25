// 用真的瀏覽器玩打包後的單一檔案（用真實滑鼠和觸控輸入，狀態從 #debug 讀）。用法：npm run e2e -- <desktop|mobile|perf>，截圖存到 artifacts/。
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type BrowserContextOptions, type Page } from 'playwright';

const part = process.argv[2] ?? 'desktop';
const FILE = `file://${resolve('dist/index.html')}`;
const OUT = 'artifacts';
mkdirSync(OUT, { recursive: true });

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '通過' : '失敗'}  ${name}  ${info === '' ? '' : JSON.stringify(info)}`);
};

const browser = await chromium.launch();
const problems: string[] = [];
async function open(opts: BrowserContextOptions, hash = 'debug&seed=7', init?: () => void): Promise<Page> {
  const ctx = await browser.newContext({ locale: 'zh-TW', ...opts });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()} ${m.text()}`));
  page.on('request', (r) => {
    if (!r.url().startsWith('file://') && !r.url().startsWith('data:')) problems.push(`request ${r.url()}`);
  });
  await page.goto(`${FILE}#${hash}`);
  return page;
}

const state = (p: Page) =>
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
      ship: r.toScreen(pl.x, pl.y), near, enemies: w.enemies.length, w: w.w, h: w.h,
      inside: pl.x >= 0 && pl.y >= 0 && pl.x <= w.w && pl.y <= w.h,
    };
  });
const phaseIs = (p: Page, phase: string, timeout = 60000) =>
  p.waitForFunction((x) => (window as any).__recoil.phase === x, phase, { timeout });
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/${name}.png` });

if (part === 'desktop') {
  const p = await open({ viewport: { width: 1440, height: 900 } });
  await p.waitForTimeout(1500);
  await shot(p, 'desktop-title');
  check('開始前沒有建立聲音', await p.evaluate(() => (window as any).__recoil.sound.ctx === null));

  await p.click('#start');
  await phaseIs(p, 'playing');
  let s = await state(p);
  await p.mouse.move(s.ship.x + 300, s.ship.y);
  await p.mouse.down();
  await p.waitForTimeout(700);
  s = await state(p);
  check('往右開槍，船往左飛', s.vx < -100 && Math.abs(s.vy) < 80, { vx: Math.round(s.vx), vy: Math.round(s.vy) });

  let snapped = false;
  for (let i = 0; i < 700; i++) {
    s = await state(p);
    if (s.phase !== 'playing') break;
    // 靠牆時往牆開槍彈回場中，其他時候打最近的敵人
    const edge = Math.min(s.ship.x, s.ship.y, 1440 - s.ship.x, 900 - s.ship.y);
    if (edge < 190) await p.mouse.move(s.ship.x + (s.ship.x - 720) * 2, s.ship.y + (s.ship.y - 450) * 2);
    else if (s.near) await p.mouse.move(s.near.x, s.near.y);
    if (!snapped && s.t > 24 && s.enemies >= 4) {
      await shot(p, 'desktop-play');
      snapped = true;
    }
    if (s.kills >= 12 && snapped) break;
    await p.waitForTimeout(35);
  }
  check('能擊殺得分', s.kills > 0 && s.score > 0, { kills: s.kills, score: s.score, t: s.t });

  if (s.phase === 'playing') {
    await p.mouse.up();
    await p.waitForFunction(() => (window as any).__recoil.world.player.heavyCd === 0);
    await p.mouse.down({ button: 'right' });
    await p.waitForTimeout(450);
    await p.mouse.up({ button: 'right' });
    await p.waitForTimeout(60);
    await shot(p, 'desktop-heavy');
    s = await state(p);
    check('右鍵重擊會進入冷卻', s.heavyCd > 0, s.heavyCd);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    const a = await state(p);
    await shot(p, 'desktop-paused');
    await p.waitForTimeout(500);
    const b = await state(p);
    check('暫停時時間不動', a.phase === 'paused' && a.t === b.t);
    await p.click('#resume');
    await p.waitForTimeout(400);
    check('繼續後時間前進', (await state(p)).t > b.t);
  }
  // 只剩一格，等敵人真的撞上來
  await p.evaluate(() => ((window as any).__recoil.world.player.hp = 1));
  await phaseIs(p, 'results');
  await p.waitForTimeout(500);
  await shot(p, 'desktop-results');
  s = await state(p);
  const best = await p.evaluate(() => Number(localStorage.getItem('recoil.best')));
  check('會死亡並結算，最高分有存', s.hp === 0 && best === s.score, { t: s.t, best });

  await p.keyboard.press('r');
  await p.waitForTimeout(100);
  s = await state(p);
  check('按一鍵立刻重來，狀態乾淨', s.phase === 'playing' && s.score === 0 && s.hp === 4 && s.kills === 0 && s.t < 0.3);
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  check('切到背景會自動暫停', (await state(p)).phase === 'paused');
  await p.reload();
  check('重新載入後仍顯示最高分', (await p.textContent('#title-best'))!.replace(/\D/g, '') === String(best));
} else if (part === 'mobile') {
  const opts = { hasTouch: true, isMobile: true, deviceScaleFactor: 3 };
  const p = await open({ ...opts, viewport: { width: 390, height: 844 } });
  await p.waitForTimeout(1500);
  await shot(p, 'portrait-title');
  await p.tap('#start');
  await phaseIs(p, 'playing');
  const cdp = await p.context().newCDPSession(p);
  const touch = (type: string, pts: { x: number; y: number; id: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts });
  const o = { x: 130, y: 640 };
  await touch('touchStart', [{ ...o, id: 1 }]);
  await touch('touchMove', [{ x: o.x, y: o.y - 50, id: 1 }]);
  await p.waitForTimeout(700);
  let s = await state(p);
  check('往上拖曳，船往下飛', s.vy > 100, { vx: Math.round(s.vx), vy: Math.round(s.vy) });
  let snapped = false;
  for (let i = 0; i < 700 && s.phase === 'playing'; i++) {
    s = await state(p);
    if (s.near) {
      await touch('touchMove', [{ x: o.x + Math.cos(s.near.angle) * 50, y: o.y + Math.sin(s.near.angle) * 50, id: 1 }]);
    }
    if (!snapped && s.t > 12 && s.enemies >= 2) {
      await shot(p, 'portrait-play');
      snapped = true;
      const hold = { x: o.x, y: o.y - 50, id: 1 };
      await p.waitForFunction(() => (window as any).__recoil.world.player.heavyCd === 0);
      await touch('touchStart', [hold, { x: 300, y: 400, id: 2 }]);
      await p.waitForTimeout(250);
      // CDP 的 touchEnd 列出的是要放開的手指
      await touch('touchEnd', [{ x: 300, y: 400, id: 2 }]);
      await p.waitForTimeout(80);
      const h = await state(p);
      check('第二指放開後重擊', h.heavyCd > 0, h.heavyCd);
      await p.setViewportSize({ width: 844, height: 390 });
      await p.waitForTimeout(500);
      const r = await state(p);
      check('遊戲中轉成橫向，船仍在場內', r.inside && r.w > r.h, { w: Math.round(r.w), h: Math.round(r.h) });
      await shot(p, 'landscape-play');
      break;
    }
    await p.waitForTimeout(35);
  }
  check('跑過第二指與轉向的檢查', snapped);
  check('觸控能擊殺得分', s.kills > 0, { kills: s.kills, t: s.t });
  await touch('touchEnd', []);
  await p.evaluate(() => ((window as any).__recoil.world.player.hp = 1));
  await phaseIs(p, 'results');
  await p.waitForTimeout(500);
  await shot(p, 'landscape-results');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  await shot(p, 'portrait-results');
  await p.tap('#again');
  await p.waitForTimeout(100);
  check('點按鈕重來', (await state(p)).phase === 'playing');
  const l = await open({ ...opts, viewport: { width: 844, height: 390 } });
  await l.waitForTimeout(1500);
  await shot(l, 'landscape-title');
} else {
  // localStorage 壞掉
  const b = await open({ viewport: { width: 1280, height: 720 } }, 'debug', () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await b.click('#start');
  await phaseIs(b, 'results', 40000);
  await b.waitForTimeout(500);
  await b.keyboard.press('Space');
  await b.waitForTimeout(100);
  check('localStorage 不能用時仍可玩完並重來', (await state(b)).phase === 'playing');
  await b.close();

  // 減少動態
  const m = await open({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  await m.click('#start');
  await m.evaluate(() => (window as any).__recoil.fx.consume([{ type: 'hurt', x: 300, y: 300, hp: 2 }]));
  const rm = await m.evaluate(() => { const f = (window as any).__recoil.fx; return [f.reduced, f.shake]; });
  check('減少動態時震動很小', rm[0] === true && rm[1] < 0.1, rm);
  await m.close();

  // 音量：把最吵的情況離線算出來
  const a = await open({ viewport: { width: 1280, height: 720 } });
  const peaks = await a.evaluate(async () => {
    const { Sound } = (window as any).__recoil;
    const at = { x: 0, y: 0, aim: 0, angle: 0, power: 1, radius: 1, nx: 1, ny: 0, speed: 600, hp: 1 };
    const kill = { ...at, type: 'kill', kind: 'splitter', combo: 12, mult: 4, score: 1, heavy: true };
    const sets: Record<string, object[]> = {
      連射: [{ ...at, type: 'shot' }], 擊殺: [kill], 重擊: [{ ...at, type: 'heavy' }], 死亡: [{ ...at, type: 'death' }],
      全部同時: ['shot', 'heavy', 'hurt', 'death', 'dash', 'enemyShot', 'wall'].map((type) => ({ ...at, type })).concat(kill as any),
    };
    const out: Record<string, number> = {};
    for (const [name, ev] of Object.entries(sets)) {
      const ctx = new OfflineAudioContext(1, 44100 * 2, 44100);
      const s = new Sound(false);
      s.attach(ctx);
      // 讓壓縮器先穩定下來再發聲，和實際遊玩一致
      void ctx.suspend(0.5).then(() => { s.consume(ev); return ctx.resume(); });
      const d = (await ctx.startRendering()).getChannelData(0);
      out[name] = +d.reduce((m, v) => Math.max(m, Math.abs(v)), 0).toFixed(2);
    }
    return out;
  });
  check('每種音效都有聲音而且不破音', Object.values(peaks).every((v) => v > 0.01 && v < 1), peaks);
  await a.close();

  // 大量敵人、子彈和粒子
  for (const [name, opts] of [
    ['桌面 1440x900 1x', { viewport: { width: 1440, height: 900 } }],
    ['手機 390x844 2x', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }],
  ] as const) {
    const p = await open(opts);
    await p.click('#start');
    await phaseIs(p, 'playing');
    const load = await p.evaluate(async () => {
      const g = (window as any).__recoil;
      const w = g.world;
      w.player.hp = 1e9;
      await new Promise((r) => setTimeout(r, 2500));
      const gaps = g.frames.slice(-100).map((x: any) => x.gap).sort((a: number, b: number) => a - b);
      w.t = 120;
      while (w.enemies.length === 0) await new Promise((r) => setTimeout(r, 50));
      const proto = structuredClone(w.enemies[0]);
      const kinds = ['seeker', 'gunner', 'splitter', 'mini'];
      let peak = 0;
      const timer = setInterval(() => {
        while (w.enemies.length < 36) {
          const i = w.nextId++;
          w.enemies.push({ ...proto, id: i, kind: kinds[i % 4], hp: 50, r: 16, timer: 1, x: Math.random() * w.w, y: Math.random() * w.h });
        }
        while (w.enemyShots.length < 60) {
          const x = Math.random() * w.w, y = Math.random() * w.h;
          w.enemyShots.push({ x, y, px: x, py: y, vx: 60, vy: 30, r: 7, dead: false, age: 0 });
        }
        for (let i = 0; i < 6; i++) {
          g.fx.consume([{ type: 'kill', x: Math.random() * w.w, y: Math.random() * w.h, kind: kinds[i % 4], angle: 0, score: 100, combo: 9, mult: 3, heavy: false }]);
        }
        g.fx.hitstop = 0;
        peak = Math.max(peak, g.fx.particleCount());
      }, 60);
      await new Promise((r) => setTimeout(r, 1500));
      g.frames.length = 0;
      await new Promise((r) => setTimeout(r, 5000));
      clearInterval(timer);
      const q = (k: string, f: number) => +g.frames.map((x: any) => x[k]).sort((a: number, b: number) => a - b)[Math.floor(f * (g.frames.length - 1))].toFixed(2);
      return {
        n: g.frames.length, 剛開局畫面間隔中位: +gaps[Math.floor(gaps.length / 2)].toFixed(1), 粒子: peak, 敵人: w.enemies.length, 敵彈: w.enemyShots.length, 模擬中位: q('sim', 0.5), 模擬95: q('sim', 0.95),
        繪圖指令中位: q('draw', 0.5), 繪圖指令95: q('draw', 0.95), 畫面間隔中位: q('gap', 0.5), 畫面間隔95: q('gap', 0.95),
      };
    });
    console.log(`量測  ${name}（毫秒）`, JSON.stringify(load));
    await shot(p, `stress-${opts.viewport.width}`);
    await p.close();
  }
}
check('console 沒有錯誤，也沒有網路請求', problems.length === 0, problems.slice(0, 5));
await browser.close();
process.exit(failed ? 1 : 0);

// 第三版的瀏覽器測試：每日挑戰、分享、選船，以及正常速度的完整一局。由 e2e.ts 載入。
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { skilledBot } from '../src/sim/bots.ts';
import { DAILY_ARENA, dayShip, dayText, parseDay } from '../src/sim/daily.ts';
import { SHIP_IDS } from '../src/sim/ships.ts';
import type { World } from '../src/sim/types.ts';
import { check, endWave, finish, open, phaseIs, shot, shotLog, state, watchShots } from './browser.ts';

const part = process.argv[2]!;
const PHONE = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const PORTRAIT = { ...PHONE, viewport: { width: 390, height: 844 } };
const LANDSCAPE = { ...PHONE, viewport: { width: 844, height: 390 } };
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const saved = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('recoil.save') ?? 'null'));

/** 目前畫面上的文字和按鈕：有沒有超出畫面、互相重疊，最小字級多大 */
const layout = (p: Page) =>
  p.evaluate(() => {
    const root = document.getElementById(document.body.dataset.phase!)!;
    const bad: string[] = [];
    let min = 99;
    const boxes: { b: DOMRect; t: string; n: HTMLElement }[] = [];
    for (const n of root.querySelectorAll<HTMLElement>('*')) {
      const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
      const b = n.getBoundingClientRect();
      if (!own || b.width === 0 || n.closest('svg')) continue;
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
    return { min, bad };
  });
async function look(p: Page, name: string): Promise<void> {
  await p.waitForTimeout(350);
  await shot(p, name);
  const l = await layout(p);
  check(`版面 ${name}`, l.bad.length === 0 && l.min >= 14, l);
}
/** 快速結束這一局：只剩一格血，等敵人撞上來 */
async function die(p: Page): Promise<void> {
  await p.evaluate(() => { const w = (window as any).__recoil.world; w.player.hp = 1; w.player.invuln = 0; });
  await phaseIs(p, 'results');
}
const seedSave = (save: object) => `localStorage.getItem('recoil.save') ?? localStorage.setItem('recoil.save', ${JSON.stringify(JSON.stringify(save))})`;
const ALL = { version: 1, wave: 6, bosses: 1, dailies: 3 };
const withSave = (save: object) => new Function(seedSave(save)) as () => void;

async function daily(): Promise<void> {
  // 換日前 12 秒開始
  const p = await open(DESKTOP, 'debug', undefined, '2026-12-27T15:59:48Z');
  await p.click('#to-daily');
  await look(p, 'daily-desktop');
  check('顯示日期和倒數', (await p.textContent('#d-date')) === '2026-12-27' && (await p.textContent('#d-left'))!.includes('00:00:12'), await p.textContent('#d-left'));
  await p.keyboard.press('Space');
  await phaseIs(p, 'playing');
  const w = await p.evaluate(() => { const x = (window as any).__recoil.world; return { ship: x.ship, w: x.w, h: x.h }; });
  check('固定場地和當天的船', w.w === DAILY_ARENA.w && w.h === DAILY_ARENA.h && w.ship === dayShip(parseDay('2026-12-27')!), w);
  await p.waitForTimeout(500);
  const s0 = await state(p);
  await p.mouse.move(s0.ship.x + 300, s0.ship.y);
  await p.mouse.down();
  await p.waitForTimeout(900);
  await p.mouse.up();
  await p.waitForTimeout(1500);
  await shot(p, 'daily-desktop-play');
  // 局中跨過換日
  await p.clock.setFixedTime(new Date('2026-12-27T16:00:30Z'));
  await die(p);
  let s = await saved(p);
  check('跨過換日，成績算在開始那天', s.days['2026-12-27']?.tries === 1 && !s.days['2026-12-28'] && s.streak === 1 && s.dailies === 1, s);
  check('每日成績不影響一般模式最高分', (await p.evaluate(() => localStorage.getItem('recoil.best'))) === null);
  await look(p, 'daily-desktop-results');
  await p.waitForTimeout(400);
  await p.keyboard.press('Space');
  check('換日後再來一局會先提示新的一天', (await state(p)).phase === 'daily' && (await p.textContent('#d-date')) === '2026-12-28');
  await p.waitForTimeout(400);
  await p.keyboard.press('Space');
  await phaseIs(p, 'playing');
  await die(p);
  s = await saved(p);
  check('連續兩天', s.streak === 2 && s.days['2026-12-28'].tries === 1, s.streak);
  await p.click('#results .to-title');
  check('回主選單', (await state(p)).phase === 'title');
  // 開著每日畫面時換日
  await p.click('#to-daily');
  await p.clock.setFixedTime(new Date('2026-12-28T16:00:01Z'));
  await p.waitForFunction(() => document.getElementById('d-date')!.textContent === '2026-12-29');
  check('停在每日畫面時換日會自動換成新的', (await p.textContent('#d-note'))!.includes('換日'));
  await p.close();

  // 連結
  const now = '2027-01-10T04:00:00Z';
  const old = await open(PORTRAIT, 'debug&daily=2027-01-05', undefined, now);
  await look(old, 'daily-portrait-expired');
  check('過期連結打開那天並清楚標示', (await old.textContent('#d-date')) === '2027-01-05' && (await old.textContent('#d-note'))!.includes('不算進連續天數'));
  await old.tap('#d-start');
  await phaseIs(old, 'playing');
  const flip = await old.evaluate(() => { const g = (window as any).__recoil; return { flip: g.renderer.flip, scale: g.renderer.scale, w: g.world.w, ship: g.world.ship }; });
  check('直向時同一個場地轉置顯示', flip.flip && flip.w === DAILY_ARENA.w && flip.ship === dayShip(parseDay('2027-01-05')!), flip);
  await old.waitForTimeout(1200);
  const cdp = await old.context().newCDPSession(old);
  const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  // 拖曳前後比，而且趁敵人還沒靠近：被撞到會橫移，就看不出方向
  const a = await state(old);
  await touch('touchStart', 150, 700);
  await touch('touchMove', 150, 640);
  await old.waitForTimeout(600);
  const b = await state(old);
  await touch('touchEnd', 150, 640);
  check('轉置後往上拖曳，船在螢幕上往下飛', b.ship.y > a.ship.y + 5 && Math.abs(b.ship.x - a.ship.x) < 5 && b.hp === a.hp, { a: a.ship, b: b.ship });
  await old.waitForTimeout(2500);
  await shot(old, 'daily-portrait-play');
  await die(old);
  s = await saved(old);
  check('過期的有記錄但不算連續天數', s.days['2027-01-05'].tries === 1 && s.streak === 0 && s.dailies === 0, s);
  await look(old, 'daily-portrait-results');
  await old.tap('#again');
  check('過期的再來一局仍是那天', (await state(old)).phase === 'playing');
  await old.close();

  for (const [bad, note] of [['2027-02-30', '無效'], ['%3Cimg%20src%3Dx%3E', '無效'], ['%E0%A4%A', '無效'], ['', '無效'], ['2030-01-01', '還沒到']] as const) {
    const q = await open(LANDSCAPE, `debug&daily=${bad}`, undefined, now);
    check(`亂填日期「${bad}」改開今天並說明`, (await q.textContent('#d-date')) === '2027-01-10' && (await q.textContent('#d-note'))!.includes(note));
    if (bad === '2027-02-30') {
      await look(q, 'daily-landscape');
      await q.evaluate(() => (location.hash = 'debug&daily=2027-01-09'));
      await q.waitForFunction(() => document.getElementById('d-date')!.textContent === '2027-01-09');
      await look(q, 'daily-landscape-expired');
      await q.tap('#d-today');
      check('可以改玩今天的', (await q.textContent('#d-date')) === '2027-01-10');
      await q.tap('#d-start');
      await phaseIs(q, 'playing');
      await q.waitForTimeout(3000);
      await shot(q, 'daily-landscape-play');
      await die(q);
      await look(q, 'daily-landscape-results');
    }
    await q.close();
  }
}

/** 開局提示不能蓋到船、敵人或手指。四艘船 × 三種畫面 × 一般與每日，各看 9 秒 */
async function hints(only: string, onlyShip?: string): Promise<void> {
  const views = { desktop: DESKTOP, portrait: PORTRAIT, landscape: LANDSCAPE };
  const view = views[only as 'desktop'];
  const first = parseDay('2026-12-25')!;
  const jobs = SHIP_IDS.filter((s) => !onlyShip || s === onlyShip).flatMap((ship) => [ship, dayText(first + Array.from({ length: 8 }, (_, i) => i).find((i) => dayShip(first + i) === ship)!)].map((what) => ({ ship, what })));
  const one = async ({ ship, what }: { ship: string; what: string }) => {
    const day = parseDay(what);
    const p = await open(view, day === null ? 'debug&seed=7' : `debug&daily=${what}`, withSave({ ...ALL, ship }), day === null ? undefined : `${what}T04:00:00Z`);
    await p.click(day === null ? '#start' : '#d-start');
    await phaseIs(p, 'playing');
    const seen = new Set<string>();
    let shown = 0;
    let hit = 0;
    const why = new Set<string>();
    let snapped = false;
    for (let i = 0; i < 75; i++) {
      // 偶爾開火，讓船離開中央
      if (i % 25 === 8) {
        await p.mouse.move(view.viewport.width / 2, view.viewport.height * (i % 50 === 8 ? 0.1 : 0.9));
        await p.mouse.down();
      }
      if (i % 25 === 16) await p.mouse.up();
      const r = await p.evaluate(() => {
        const g = (window as any).__recoil;
        const c = document.getElementById('coach')!;
        if (!c.classList.contains('show')) return null;
        const range = document.createRange();
        range.selectNodeContents(c);
        const b = range.getBoundingClientRect();
        const over = (o: any, pad: number) => {
          const q = g.renderer.toScreen(o.x, o.y);
          const k = pad * g.renderer.scale;
          return q.x > b.left - k && q.x < b.right + k && q.y > b.top - k && q.y < b.bottom + k;
        };
        const heavy = document.getElementById('heavy')!.getBoundingClientRect();
        const hud = [...document.querySelectorAll('#score,#hull i,#wave,#combo.live,#heavy')].map((n) => ({ id: n.id || 'hull', h: n.getBoundingClientRect() }))
          .find(({ h }) => h.width > 0 && h.left < b.right && h.right > b.left && h.top < b.bottom && h.bottom > b.top)?.id;
        const inside = b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight;
        return { text: c.textContent!, bad: [over(g.world.player, 16) && '船', g.world.enemies.some((e: any) => over(e, e.r)) && '敵人', hud && `介面 ${hud} ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`, !inside && '出界'].filter(Boolean).join('、'), heavy: heavy.width };
      });
      if (r) {
        shown++;
        seen.add(r.text);
        if (r.bad) {
          hit++;
          why.add(`${r.bad}：${r.text}`);
        }
        if (!snapped && i > 25) {
          snapped = true;
          await shot(p, `hint-${only}-${ship}${day === null ? '' : '-daily'}`);
        }
      }
      await p.waitForTimeout(100);
    }
    check(`提示不擋東西 ${only} ${ship}${day === null ? '' : ' 每日'}`, hit === 0 && shown > 25 && seen.size > 0, { 看得到的次數: shown, 擋到: hit, 擋到什麼: [...why], 提示: [...seen] });
    await p.close();
  };
  // 一次開兩頁，免得執行機太忙
  for (let i = 0; i < jobs.length; i += 2) await Promise.all(jobs.slice(i, i + 2).map(one));
}

/** 冰壺煞車與路線、重錘落點與取消蓄力、舊成績 */
async function feel(): Promise<void> {
  const p = await open(PORTRAIT, 'debug&seed=7', withSave({ ...ALL, ship: 'puck' }));
  await p.tap('#start');
  let cdp = await p.context().newCDPSession(p);
  const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await p.waitForTimeout(700);
  await touch('touchStart', 150, 690);
  await touch('touchMove', 150, 640);
  await p.waitForTimeout(700);
  await touch('touchEnd', 150, 640);
  await p.waitForTimeout(100);
  const a = await state(p);
  await shot(p, 'puck-path');
  await touch('touchStart', 150, 640);
  await touch('touchMove', 150, 695);
  await p.waitForFunction(() => (window as any).__recoil.world.player.gunCd > 0);
  await touch('touchEnd', 150, 695);
  await p.waitForTimeout(60);
  const b = await state(p);
  check('觸控冰壺：放手繼續滑，反向一槍就慢下來', a.vy > 120 && Math.abs(b.vy) < a.vy * 0.4, { 滑行: Math.round(a.vy), 煞車後: Math.round(b.vy) });
  await p.close();

  const h = await open(PORTRAIT, 'debug&seed=7', withSave({ ...ALL, ship: 'hammer' }));
  await h.tap('#start');
  cdp = await h.context().newCDPSession(h);
  await h.waitForTimeout(700);
  await touch('touchStart', 150, 690);
  await touch('touchMove', 190, 660);
  await h.waitForTimeout(700);
  await shot(h, 'hammer-landing');
  const wound = () => h.waitForFunction(() => (window as any).__recoil.world.player.wind > 0.5);
  const release = async (x: number, y: number) => {
    await wound();
    await watchShots(h);
    await touch('touchMove', x, y);
    await touch('touchEnd', x, y);
    // 等遊戲裡過了半秒，不是牆上的時鐘
    await h.evaluate(() => ((window as any).until = (window as any).__recoil.world.t + 0.5));
    await h.waitForFunction(() => (window as any).__recoil.world.t >= (window as any).until);
    return shotLog(h);
  };
  const c = await release(152, 688);
  check('觸控重錘：拖回中心放開就取消，不會開砲', c.wind === 0 && c.shots.length === 0 && c.peak < 5 && c.moved < 5, c);
  // 對照：同樣蓄力，在外面放開就要開一砲、把船推出去
  await touch('touchStart', 150, 690);
  await touch('touchMove', 190, 660);
  const d = await release(190, 660);
  check('觸控重錘：在外面放開就開一砲', d.wind === 0 && d.shots.length === 1 && d.peak > 100, d);
  await h.close();

  const o = await open(PORTRAIT, 'debug&daily=2026-12-25', withSave({ version: 1, days: { '2026-12-25': { best: 12340, tries: 2 } }, lastDay: 20812, streak: 1, dailies: 2 }), '2026-12-25T08:00:00Z');
  check('調整前的每日最佳仍看得到，另外標示', (await o.textContent('#d-info'))!.includes('12,340') && (await o.textContent('#d-best')) === '–' && (await o.textContent('#d-streak')) === '1');
  await look(o, 'daily-old-best');
  await o.close();
}

/** 給結算畫面一組看得出效果的成績 */
async function rich(p: Page): Promise<void> {
  await p.evaluate(() => {
    const w = (window as any).__recoil.world;
    w.score = 128450; w.maxCombo = 87; w.wave = 7; w.bossesDown = 1;
    Object.assign(w.upgrades, { scatter: 2, ricochet: 1, tail: 1, ram: 2, trail: 1, mine: 1, cannon: 2, hull: 1 });
  });
  await die(p);
}

async function share(): Promise<void> {
  const now = '2027-01-10T04:00:00Z';
  // 沒有系統分享：下載加複製
  const d = await open({ ...DESKTOP, permissions: ['clipboard-read', 'clipboard-write'] }, 'debug&daily=2027-01-10', undefined, now);
  await d.click('#d-start');
  await phaseIs(d, 'playing');
  await rich(d);
  await look(d, 'desktop-results-v3');
  await d.click('#to-share');
  await look(d, 'share-desktop');
  check('不支援系統分享時不顯示分享鈕', !(await d.isVisible('#s-share')));
  const [file] = await Promise.all([d.waitForEvent('download'), d.click('#s-save')]);
  await file.saveAs('artifacts/scorecard-daily.png');
  const png = readFileSync('artifacts/scorecard-daily.png');
  check('下載到 1080×1080 的 PNG', png.toString('latin1', 1, 4) === 'PNG' && png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1080, { 名稱: file.suggestedFilename(), KB: Math.round(png.length / 1024) });
  await d.waitForFunction(() => document.getElementById('s-status')!.textContent !== '');
  const clip = await d.evaluate(() => navigator.clipboard.readText());
  check('文字已複製，含分數和當天連結', clip.includes('128,') && clip.includes('https://byteflux718.github.io/recoil/#daily=2027-01-10'), { clip, 狀態: await d.textContent('#s-status') });
  await d.keyboard.press('Escape');
  check('Esc 回到結算', (await state(d)).phase === 'results');
  await d.close();

  // 完全不能複製時把文字顯示出來
  const n = await open(PORTRAIT, 'debug', () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    Object.defineProperty(navigator, 'share', { value: undefined });
    document.execCommand = () => false;
  });
  await n.tap('#start');
  await rich(n);
  await n.tap('#to-share');
  await Promise.all([n.waitForEvent('download'), n.tap('#s-save')]);
  await n.waitForTimeout(100);
  check('不能複製時顯示文字讓人自己複製', (await n.isVisible('#s-text')) && (await n.textContent('#s-status'))!.includes('自己複製'));
  await look(n, 'share-portrait-nocopy');
  await n.close();

  // 系統分享：成功、取消、出錯
  const m = await open(PORTRAIT, 'debug', () => {
    const g = window as any;
    g.calls = [];
    g.mode = 'ok';
    navigator.canShare = (x) => (x?.files?.length ?? 0) > 0;
    navigator.share = async (x) => {
      g.calls.push({ text: x!.text, name: x!.files![0]!.name, type: x!.files![0]!.type, size: x!.files![0]!.size, active: navigator.userActivation.isActive });
      if (g.mode === 'cancel') throw new DOMException('no', 'AbortError');
      if (g.mode === 'fail') throw new DOMException('no', 'NotAllowedError');
    };
  });
  await m.tap('#start');
  await rich(m);
  await look(m, 'portrait-results-v3');
  await m.tap('#to-share');
  await look(m, 'share-portrait');
  await m.tap('#s-share');
  await m.waitForTimeout(100);
  const c = (await m.evaluate(() => (window as any).calls))[0];
  check('系統分享帶圖片和文字', c.type === 'image/png' && c.size > 20000 && c.active && c.text.includes('128,') && c.text.endsWith('https://byteflux718.github.io/recoil/'), c);
  check('分享成功有回饋', (await m.textContent('#s-status')) === '已分享');
  await m.evaluate(() => { (window as any).mode = 'cancel'; document.getElementById('s-status')!.textContent = ''; });
  await m.tap('#s-share');
  await m.waitForTimeout(100);
  check('取消分享不當成錯誤，也不會下載', (await m.textContent('#s-status')) === '' && (await state(m)).phase === 'share');
  await m.evaluate(() => ((window as any).mode = 'fail'));
  await Promise.all([m.waitForEvent('download'), m.tap('#s-share')]);
  check('分享出錯時退回下載', true);
  const src = await m.getAttribute('#s-img', 'src');
  (await import('node:fs')).writeFileSync('artifacts/scorecard-normal.png', Buffer.from(src!.split(',')[1]!, 'base64'));
  await m.setViewportSize({ width: 844, height: 390 });
  await look(m, 'share-landscape');
  await m.tap('#s-back');
  await look(m, 'landscape-results-v3');
  // 聊天軟體縮圖大小
  await m.setViewportSize({ width: 390, height: 844 });
  await m.setContent(`<body style="margin:0;background:#8cabd9;padding:20px"><img src="${src}" width="180"><br><br><img src="${src}" width="260">`);
  await shot(m, 'scorecard-thumb');
}

async function ships(): Promise<void> {
  const p = await open(DESKTOP);
  await look(p, 'desktop-title');
  await p.click('#to-ships');
  await look(p, 'ships-desktop-locked');
  await p.click('[data-ship="puck"]', { force: true });
  await p.keyboard.press('3');
  check('未解鎖的點了、按鍵都不能選', (await state(p)).phase === 'ships');
  check('看得到解鎖條件', (await p.textContent('#ship-list'))!.includes('到達第 3 波') && (await p.textContent('#ship-list'))!.includes('0 / 3'));
  await p.keyboard.press('Escape');
  await p.keyboard.press('Space');
  await phaseIs(p, 'playing');
  // 走到第 3 波解鎖（讓每一波馬上結束）
  for (let i = 0; i < 2; i++) {
    await endWave(p);
    await phaseIs(p, 'picking');
    await p.waitForTimeout(350);
    await p.keyboard.press('1');
  }
  await p.waitForFunction(() => document.getElementById('banner')!.textContent!.includes('解鎖新飛船：冰壺'));
  await p.waitForTimeout(400);
  await shot(p, 'unlock-banner');
  await die(p);
  await look(p, 'unlock-results');
  await p.click('#r-unlock');
  await look(p, 'ships-desktop');
  await p.keyboard.press('2');
  check('鍵盤選船後回主選單', (await state(p)).phase === 'title' && (await saved(p)).ship === 'puck');
  await p.reload();
  await p.keyboard.press('Enter');
  await phaseIs(p, 'playing');
  check('重新載入後記得選過的船', (await p.evaluate(() => (window as any).__recoil.world.ship)) === 'puck');
  await p.close();

  const m = await open(PORTRAIT, 'debug&seed=7', withSave(ALL));
  await look(m, 'portrait-title');
  await m.tap('#to-ships');
  await look(m, 'ships-portrait');
  await m.setViewportSize({ width: 844, height: 390 });
  await look(m, 'ships-landscape');
  await m.tap('[data-ship="hammer"]');
  await look(m, 'landscape-title');
  await m.setViewportSize({ width: 390, height: 844 });
  await m.tap('#start');
  const cdp = await m.context().newCDPSession(m);
  const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await m.waitForTimeout(500);
  await touch('touchStart', 120, 640);
  await touch('touchMove', 170, 640);
  await m.waitForTimeout(900);
  const a = await m.evaluate(() => { const w = (window as any).__recoil.world; return { wind: w.player.wind, shots: w.shots.length }; });
  await shot(m, 'hammer-wind');
  await touch('touchEnd', 170, 640);
  await m.waitForTimeout(120);
  const b = await state(m);
  check('觸控重錘：按住蓄滿、放開射擊並往反方向飛', a.wind === 1 && a.shots === 0 && b.vx < -120, { ...a, vx: Math.round(b.vx) });
  await m.close();

  // 火舌：滑鼠連噴到過熱
  const f = await open({ viewport: { width: 1280, height: 720 } }, 'debug&seed=7', withSave({ ...ALL, ship: 'flare' }));
  await f.click('#start');
  await f.mouse.move(1000, 300);
  await f.mouse.down();
  await f.waitForTimeout(1600);
  await shot(f, 'flare-play');
  await f.waitForFunction(() => (window as any).__recoil.world.player.hot, null, { timeout: 8000 });
  await f.waitForTimeout(150);
  await shot(f, 'flare-hot');
  check('火舌噴太久會過熱', true);
  await f.close();

  // 壞掉的存檔
  for (const text of ['{oops', '{"version":99,"wave":"x","ship":"nope","days":5}']) {
    const q = await open({ viewport: { width: 1280, height: 720 } }, 'debug', new Function(`localStorage.setItem('recoil.save', ${JSON.stringify(text)}); localStorage.setItem('recoil.best', '4321')`) as () => void);
    check('存檔壞掉仍保留最高分', (await q.textContent('#title-best'))!.includes('4,321'));
    await q.click('#start');
    await phaseIs(q, 'playing');
    await die(q);
    check('存檔壞掉仍能玩完一局', (await saved(q)).version === 1);
    await q.close();
  }
}

/**
 * 正常速度、不改任何數值，自動玩家用真的滑鼠或觸控玩一整局。
 * 用法：full <mouse|touch> <船|日期> [自動玩家種子] [stop]；給日期就是玩那天的每日挑戰，加 stop 則打倒頭目就停。
 */
async function full(input: string, what: string, seed: number, stopAtBoss: boolean): Promise<void> {
  const touchMode = input === 'touch';
  const day = parseDay(what);
  const view = touchMode ? PORTRAIT : { viewport: { width: 1280, height: 720 } };
  const p = day === null
    ? await open(view, `debug&seed=${seed}`, withSave({ ...ALL, ship: what }))
    : await open(view, `debug&daily=${what}`, undefined, `${what}T04:00:00Z`);
  const go = day === null ? '#start' : '#d-start';
  await (touchMode ? p.tap(go) : p.click(go));
  await phaseIs(p, 'playing');
  const cdp = await p.context().newCDPSession(p);
  const o = { x: 195, y: 700 };
  type Pt = { x: number; y: number; id: number };
  const touch = (type: string, touchPoints: Pt[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints });
  const bot = skilledBot(seed, 0, 0.05);
  let down = false;
  let last = { x: o.x, y: o.y, id: 1 };
  let steps = 0;
  let want: number | null = null;
  let off = 0;
  let aimed = 0;
  const hurts: string[] = [];
  let hp = 4;
  const t0 = Date.now();
  // 每次讀取都重新送出整個場面，自動玩家在瀏覽器外面做決定
  const read = () => p.evaluate(() => {
    const g = (window as any).__recoil;
    const { rng, cardRng, plan, events, ...w } = g.world;
    const { x, y } = g.renderer.toScreen(w.player.x, w.player.y);
    return { phase: g.phase as string, w, flip: g.renderer.flip as boolean, ship: { x, y } };
  });
  let s = await read();
  while (Date.now() - t0 < 400000) {
    s = await read();
    if (s.phase === 'results' || (stopAtBoss && s.w.bossesDown > 0)) break;
    if (s.w.player.hp < hp) hurts.push(`${s.w.t.toFixed(0)}秒`);
    hp = s.w.player.hp;
    if (s.phase === 'picking') {
      if (down) await (touchMode ? touch('touchEnd', [last]) : p.mouse.up());
      down = false;
      want = null;
      await p.waitForTimeout(700);
      await (touchMode ? p.tap('.card') : p.keyboard.press('1'));
      await p.waitForTimeout(60);
      continue;
    }
    if (s.phase !== 'playing') {
      await p.waitForTimeout(50);
      continue;
    }
    if (want !== null) {
      aimed++;
      if (Math.cos(s.w.player.aim - want) < 0.9) off++;
    }
    const i = bot(s.w as unknown as World);
    const aim = s.flip ? Math.PI / 2 - i.aim : i.aim;
    steps++;
    if (touchMode) {
      const at = { x: o.x + Math.cos(aim) * 50, y: o.y + Math.sin(aim) * 50, id: 1 };
      // 放開重錘前先轉到要打的方向
      if (!down && (i.fire || i.heavy)) await touch('touchStart', [{ ...o, id: 1 }]);
      if (down || i.fire || i.heavy) await touch('touchMove', [at]);
      if (i.heavy) {
        await touch('touchStart', [at, { x: 330, y: 500, id: 2 }]);
        await touch('touchEnd', [{ x: 330, y: 500, id: 2 }]);
      }
      if (!i.fire && (down || i.heavy)) await touch('touchEnd', [at]);
      last = at;
    } else {
      const { ship } = s;
      const r = Math.min(...[
        Math.cos(aim) > 0 ? (1275 - ship.x) / Math.cos(aim) : (5 - ship.x) / Math.cos(aim),
        Math.sin(aim) > 0 ? (715 - ship.y) / Math.sin(aim) : (5 - ship.y) / Math.sin(aim), 220,
      ].filter((v) => v > 0));
      await p.mouse.move(ship.x + Math.cos(aim) * Math.max(10, r), ship.y + Math.sin(aim) * Math.max(10, r));
      if (i.fire !== down) await (i.fire ? p.mouse.down() : p.mouse.up());
      if (i.heavy) {
        await p.mouse.down({ button: 'right' });
        await p.mouse.up({ button: 'right' });
      }
    }
    want = i.fire ? i.aim : null;
    down = i.fire;
  }
  await shot(p, `full-${input}-${what}`);
  const { w } = s;
  const secs = (Date.now() - t0) / 1000;
  check(`正常速度完整一局 ${input} ${what}`, w.over || (stopAtBoss && w.bossesDown > 0), {
    船: w.ship, 遊戲秒數: Math.round(w.t), 實際秒數: Math.round(secs), 波: w.wave, 分數: w.score, 打倒頭目: w.bossesDown, 強化: w.picked,
    受傷: hurts, 每秒決策: +(steps / secs).toFixed(0), 方向沒跟上: `${off}/${aimed}`,
  });
}

if (part === 'daily') await daily();
else if (part === 'share') await share();
else if (part === 'ships') await ships();
else if (part === 'hints') await hints(process.argv[3] ?? 'portrait', process.argv[4]);
else if (part === 'feel') await feel();
else await full(process.argv[3] ?? 'mouse', process.argv[4] ?? 'comet', Number(process.argv[5] ?? 11), process.argv[6] === 'stop');
await finish();

// 每個畫面 × 每種手機大小：文字有沒有溢出、被切掉或互相重疊。由 e2e.ts 載入。
//   screens [尺寸片段]     例：screens 367×646、screens 橫向；不給就全部
// 斷行規則 Safari 和 Chromium 不同，所以兩種核心都要跑：前面加 BROWSER=webkit。
import type { Page } from 'playwright';
import { LEVELS } from '../src/sim/campaign.ts';
import { dayShip, dayText, FIRST_DAY } from '../src/sim/daily.ts';
import { SHIP_IDS } from '../src/sim/ships.ts';
import { check, ENGINE, finish, open, phaseIs, PHONE, shot, state } from './browser.ts';

type G = any;
const VIEWS: [string, number, number][] = [
  // 430×745 是 430 寬的 iPhone 在 Safari 裡扣掉網址列和工具列之後大約剩下的大小
  ['320×568', 320, 568], ['367×646', 367, 646], ['390×664', 390, 664], ['390×844', 390, 844], ['430×745', 430, 745], ['430×932', 430, 932],
  ['橫向 568×320', 568, 320], ['橫向 664×390', 664, 390], ['橫向 844×390', 844, 390], ['橫向 932×430', 932, 430],
  // iPhone 橫向在 Safari 裡有網址列時的高度
  ['橫向 844×340', 844, 340],
];

/** 目前畫面上所有看得到的文字。回傳有問題的地方 */
const audit = (p: Page) =>
  p.evaluate(() => {
    type R = { left: number; top: number; right: number; bottom: number };
    const bad = new Set<string>();
    const open = [...document.querySelectorAll<HTMLElement>('.screen')].filter((s) => getComputedStyle(s).display !== 'none');
    const seen = (e: Element): boolean => {
      for (let q: Element | null = e; q; q = q.parentElement) {
        const s = getComputedStyle(q);
        if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.15) return false;
      }
      return !e.closest('.sr, svg');
    };
    // 有全螢幕介面時只看它和右上角的按鈕，底下的戰鬥資訊已經被蓋掉
    const roots = [...(open.length ? open : [document.body]), document.getElementById('tools')!];
    const top = (e: Element) => (open.length ? roots.some((r) => r.contains(e)) : !e.closest('.screen'));
    const scrolls = (e: Element): HTMLElement | null => {
      for (let q = e.parentElement; q; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflowY)) return q;
      return null;
    };
    const cut = (r: R, m: R) => ({ left: Math.max(r.left, m.left), top: Math.max(r.top, m.top), right: Math.min(r.right, m.right), bottom: Math.min(r.bottom, m.bottom) });
    const hit = (a: R, b: R) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
    const texts: { of: Element; r: R; t: string }[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let small = 99;
    const min: string[] = [];
    while (walk.nextNode()) {
      const n = walk.currentNode as Text;
      const e = n.parentElement!;
      if (!n.data.trim() || ['SCRIPT', 'STYLE', 'TEXTAREA'].includes(e.tagName) || !top(e) || !seen(e)) continue;
      const t = n.data.trim().slice(0, 12);
      const size = parseFloat(getComputedStyle(e).fontSize);
      if (size < small) { small = size; min[0] = t; }
      const range = document.createRange();
      range.selectNodeContents(n);
      const box = scrolls(e);
      const lines = [...range.getClientRects()].filter((q) => q.width >= 1);
      // 換行換得不好看：標點被擠到行首，或同一句的最後一行只剩一兩個字
      if (lines.length >= 2 && /[\u4e00-\u9fff]/.test(n.data)) {
        const rows: string[] = [];
        let y = -99;
        for (let i = 0; i < n.length; i++) {
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          const q = range.getBoundingClientRect();
          if (q.width < 1) continue;
          if (Math.abs(q.top - y) > size * 0.6) { rows.push(''); y = q.top; }
          rows[rows.length - 1] += n.data[i];
        }
        range.selectNodeContents(n);
        if (rows.slice(1).some((w) => /^[，。、：；！？）]/.test(w.trim()))) bad.add(`標點在行首：${rows.join('/')}`);
        if (rows.length > 1 && rows.at(-1)!.replace(/[^\u4e00-\u9fff\w]/g, '').length < 2) bad.add(`最後一行只剩一個字：${rows.join('/')}`);
      }
      if (lines.length >= 3 && Math.max(...lines.map((q) => q.width)) < size * 2.3) bad.add(`被擠成直排：${t}`);
      for (const q of range.getClientRects()) {
        if (q.width < 1) continue;
        // 行框比字高，只看字真正的高度
        const mid = (q.top + q.bottom) / 2;
        const r: R = { left: q.left, right: q.right, top: mid - size * 0.46, bottom: mid + size * 0.46 };
        // 橫向的地圖可以左右捲
        const wide = box !== null && box.scrollWidth > box.clientWidth + 1 && box.id === 'map-scroll';
        if (!wide && (r.left < -0.5 || r.right > innerWidth + 0.5)) bad.add(`超出畫面左右：${t}`);
        if (!box && (r.top < -0.5 || r.bottom > innerHeight + 0.5)) bad.add(`超出畫面上下：${t}`);
        if (box && (q.top + box.scrollTop < box.getBoundingClientRect().top - 1 || q.bottom + box.scrollTop > box.getBoundingClientRect().top + box.scrollHeight + 1)) bad.add(`捲不到：${t}`);
        for (let c: Element | null = e; c && c !== document.body; c = c.parentElement) {
          const s = getComputedStyle(c);
          const b = c.getBoundingClientRect();
          // 有框或有底色的就是看得到的容器；細條和經驗條那種沒有字
          const framed = (parseFloat(s.borderLeftWidth) > 0 || s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none') && s.display !== 'inline';
          if (framed && b.width > 0 && !c.classList.contains('screen') && (r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 1 || r.bottom > b.bottom + 1)) bad.add(`超出 ${c.id || c.className || c.tagName}：${t}`);
          if (/hidden|clip/.test(s.overflowX) && (r.left < b.left - 1 || r.right > b.right + 1)) bad.add(`被切掉：${t}`);
        }
        texts.push({ of: e, r: box ? cut(r, box.getBoundingClientRect()) : r, t });
      }
    }
    // 文字和文字、文字和別的按鈕或圖
    for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) if (hit(a.r, b.r) && a.of.id !== 'map-note' && b.of.id !== 'map-note') bad.add(`字重疊：${a.t} / ${b.t}`);
    const things = [...document.querySelectorAll<HTMLElement>('button, #s-img, .preview, .hull-svg, .card-icon, .big, .switch, input, textarea, #hull i, #lv-stars .star, #ammo svg, .bar, #heavy, #r-score, .chip')]
      .filter((e) => top(e) && e.getBoundingClientRect().width > 0 && (e.tagName === 'svg' ? seen(e.parentElement!) : seen(e)));
    for (const e of things) {
      const b = e.getBoundingClientRect();
      const name = e.id || e.className.toString().split(' ')[0] || e.tagName;
      const box = scrolls(e);
      // 沒有字的裝飾（飛船、星星）容許圖框的空白稍微出去
      const r = box ? cut(b, box.getBoundingClientRect()) : b;
      const map = e.closest('#map-scroll') !== null;
      if (e.tagName !== 'svg' && !map && (b.left < -0.5 || b.right > innerWidth + 0.5 || (!box && (b.top < -0.5 || b.bottom > innerHeight + 0.5)))) bad.add(`超出畫面：${name}`);
      // 地圖的節點：字在節點旁邊，飛船就停在字的對面
      const pad = e.classList.contains('hull-svg') || e.classList.contains('big') ? 0.16 : e.classList.contains('node') ? 0.12 : 0;
      const m = { left: r.left + b.width * pad, right: r.right - b.width * pad, top: r.top + b.height * pad, bottom: r.bottom - b.height * pad };
      // 地圖的說明有自己的底板，本來就疊在節點上面
      for (const t of texts) if (!e.contains(t.of) && t.of.id !== 'map-note' && hit(t.r, m)) bad.add(`字被蓋到：${t.t} / ${name}`);
      if (e.tagName === 'BUTTON') for (const o of things) if (o !== e && o.tagName === 'BUTTON' && !e.contains(o) && hit(r, o.getBoundingClientRect()) && !o.classList.contains('node') && things.indexOf(o) > things.indexOf(e)) bad.add(`按鈕重疊：${name} / ${o.id || o.textContent!.trim().slice(0, 8)}`);
    }
    return { bad: [...bad], small, min: min[0], texts: texts.length };
  });

const ALL = { version: 2, games: 40, wave: 6, bosses: 2, dailies: 5, best: { 2: 98760, 3: 1234567 } };
const done = (n: number, stars = [true, true, false]) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`w1-${i + 1}`, { stars, bestTime: 21.4, tries: 3 }]));

async function view([tag, width, height]: [string, number, number]): Promise<void> {
  // WebKit 在沒有顯示卡的機器上畫 2 倍圖太慢；版面只看 CSS 像素，1 倍就夠
  const p = await open({ ...PHONE, ...(ENGINE === 'webkit' && { deviceScaleFactor: 1 }), viewport: { width, height } }, 'debug&seed=7', undefined, '2026-12-26T02:00:00Z');
  p.setDefaultTimeout(ENGINE === 'webkit' ? 25000 : 8000);
  const from = Date.now();
  const wrong: string[] = [];
  let looked = 0;
  let words = 0;
  let small = 99;
  let smallest = '';
  /** 看一次目前的畫面；snap 才存圖 */
  const see = async (name: string, snap = true): Promise<void> => {
    await p.waitForTimeout(70);
    // 慢的機器也要等到真的畫過兩格
    await p.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
    const r = await audit(p);
    looked++;
    words += r.texts;
    if (r.small < small) [small, smallest] = [r.small, `${name}：${r.min}`];
    wrong.push(...r.bad.map((b) => `${name}　${b}`));
    if (r.texts === 0) wrong.push(`${name}　沒有字`);
    if (snap) await shot(p, `scr-${ENGINE}-${width}x${height}-${name}`);
  };
  /** 換一份存檔重新開啟 */
  const load = async (data: object, hash = 'debug&seed=7') => {
    // 剛寫進 localStorage 就重新載入，偶爾會讀到舊的：載入後確認過才往下走
    for (let i = 0; i < 4; i++) {
      await p.evaluate(([d, h]) => { localStorage.setItem('recoil.data', d); history.replaceState(null, '', `#${h}`); }, [JSON.stringify(data), hash] as const);
      await p.reload();
      await p.waitForFunction(() => (window as G).__recoil);
      if ((await p.evaluate(() => localStorage.getItem('recoil.data'))) === JSON.stringify(data)) return;
    }
    throw new Error('存檔換不過去');
  };
  const g = <T>(f: (x: any) => T, x?: unknown) => p.evaluate(f as (x: any) => T, x);
  const level = (id: string) => g((x) => { const r = (window as G).__recoil; r.startLevel(x); r.world.player.invuln = 99; }, id);
  const over = async () => {
    for (let i = 0; i < 40 && (await state(p)).phase !== 'results'; i++) {
      // 剛好升級就先選完；還沒死就再炸一次
      if ((await state(p)).phase === 'picking') {
        if (await p.isVisible('#cards.armed')) await p.tap('.card');
      } else await g(() => { const { world: w } = (window as G).__recoil; if (w.over) return; w.player.hp = 1; w.player.invuln = 0; w.zones.push({ x: w.player.x, y: w.player.y, r: 400, t: 0.02, dur: 1 }); });
      await p.waitForTimeout(250);
    }
    await phaseIs(p, 'results', 3000);
    await p.waitForTimeout(300);
  };

  // 主選單、選船、地圖
  await load({ ...ALL, bosses: 0, dailies: 1, wave: 2, best: { 2: 98760 }, levels: done(6) });
  await see('主選單');
  await p.tap('#to-ships');
  await see('選船-沒解鎖');
  await p.tap('#ships .to-title');
  await p.tap('#to-map');
  await see('地圖');
  await p.tap('.node.locked', { force: true });
  await see('地圖-鎖住', false);
  await load({ ...ALL, levels: done(10) });
  await p.tap('#to-ships');
  await see('選船');
  await p.tap('#ships .to-title');
  // 開始前：十關 × 目前的船，加上沒解鎖的說明
  for (const ship of ['comet', 'hammer']) {
    await load({ ...ALL, ship, levels: done(10) });
    for (const l of LEVELS) {
      await g((x) => (window as G).__recoil.openBrief(x), l.id);
      await see(`開始前-${l.no}${ship === 'comet' ? '' : '-重錘'}`, ship === 'comet' && [1, 4, 8].includes(l.no));
    }
  }
  await load({ ...ALL, bosses: 0, dailies: 1, wave: 2, games: 1, levels: done(9) });
  for (const id of ['puck', 'flare', 'hammer']) {
    await g((x) => (window as G).__recoil.openBrief(x), 'w1-8');
    await p.tap(`.ship-pick[data-ship="${id}"]`, { force: true });
    await see(`開始前-${id}沒解鎖`, false);
  }
  // 遊戲中：開場的字（還沒上手的人多一行）、資訊最多的時候
  for (const l of LEVELS) {
    await level(l.id);
    await p.waitForTimeout(220);
    await see(`第${l.no}關-開場`);
    await g(() => {
      const w = (window as G).__recoil.world;
      w.player.maxHp = w.player.hp = 6;
      if (w.growth) w.growth.level = 12;
      if (w.course.cargo) w.course.cargo.s = w.course.cargo.length * 0.88;
      w.course.t = 754;
      document.getElementById('banner')!.classList.remove('show');
    });
    await p.waitForTimeout(260);
    await see(`第${l.no}關`);
    // 場地裡不該有任何常駐的字
    const inside = await g(() => {
      const { renderer: r, world: w } = (window as G).__recoil;
      const [a, b] = [r.toScreen(0, 0), r.toScreen(w.w, w.h)];
      return [...document.querySelectorAll('#hull i, #lv-time, #xp b, #ammo b, #wave-name, #pause, #coach.show')].filter((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const q = e.id === 'pause' || e.tagName === 'I' ? e.getBoundingClientRect() : range.getBoundingClientRect();
        return q.width > 0 && q.left < b.x - 1 && q.right > a.x + 1 && q.top < b.y - 1 && q.bottom > a.y + 1;
      }).map((e) => e.id || 'hull');
    });
    if (inside.length) wrong.push(`第 ${l.no} 關　資訊蓋到場地：${[...new Set(inside)].join('、')}`);
  }
  // 暫停、設定
  await g(() => Object.assign((window as G).__recoil.world.upgrades, { scatter: 2, ricochet: 1, tail: 1, ram: 2, trail: 1, mine: 1, brake: 1, cannon: 2, seek: 1, hull: 2 }));
  await p.tap('#pause');
  await see('暫停-關卡');
  await p.tap('#p-settings');
  await see('設定-遊戲中');
  await p.tap('#set-back');
  // 升級選卡：十三張卡輪流出現
  const cards = ['scatter', 'ricochet', 'tail', 'ram', 'trail', 'mine', 'brake', 'cannon', 'seek', 'hull', 'repair', 'shield', 'bonus', 'scatter', 'seek'];
  for (const ship of ['comet', 'hammer']) {
    for (let i = 0; i < (ship === 'comet' ? cards.length : 3); i += 3) {
      await level('w1-2');
      await g(([offer, s]) => {
        const w = (window as G).__recoil.world;
        w.ship = s;
        Object.assign(w.upgrades, { scatter: 1, ricochet: 1, tail: 1, ram: 1, trail: 1, mine: 1, brake: 1, cannon: 1, seek: 1, hull: 1 });
        Object.assign(w.growth, { level: 12, pending: 2 });
        w.offer = offer;
      }, [ship === 'comet' ? cards.slice(i, i + 3) : ['scatter', 'brake', 'cannon'], ship] as const);
      await phaseIs(p, 'picking', 5000);
      await p.waitForSelector('#cards.armed');
      await see(`選卡-${ship === 'comet' ? i / 3 + 1 : '重錘'}`, i < 6);
    }
  }
  // 過關、沒過關
  for (const n of [1, 4, 5, 8, 10]) {
    await load({ ...ALL, bosses: n === 10 ? 0 : 2, levels: done(9, [true, false, true]) });
    await level(`w1-${n}`);
    await g((x) => (window as G).__recoil.cheat(x), 'win');
    await phaseIs(p, 'verdict', 9000);
    await p.waitForTimeout(1500);
    await see(`過關-${n}`, n < 5);
  }
  await level('w1-8');
  await g((x) => (window as G).__recoil.cheat(x), 'fail');
  await phaseIs(p, 'verdict', 9000);
  await see('沒過關');
  // 設定和還原
  await load({ ...ALL, levels: done(10) });
  const code = await g(() => (window as G).__recoil.backup() as string);
  await p.tap('#to-settings');
  await see('設定');
  await p.tap('#set-paste');
  await see('還原-貼上');
  await p.fill('#set-code', '哈囉');
  await p.tap('#set-check');
  await see('還原-錯誤', false);
  await p.fill('#set-code', code);
  await p.tap('#set-check');
  await see('還原-確認');
  await p.tap('#set-restore');
  await see('還原-完成', false);
  // 每日挑戰：四艘船各一天，加上過期、亂填、還沒到的說明
  const today = '2026-12-26';
  for (const ship of SHIP_IDS) {
    const day = Array.from({ length: 30 }, (_, i) => FIRST_DAY + i).find((d) => dayShip(d) === ship)!;
    await load({ ...ALL, days: { [dayText(day)]: { best: { 2: 12340, 3: 987654 }, tries: 12 } }, streak: 23, lastDay: day }, `debug&daily=${dayText(day)}`);
    await see(`每日-${ship}`, ship === 'hammer');
  }
  for (const [name, link] of [['亂填', '2027-02-30'], ['還沒到', '2030-01-01'], ['過期', '2026-12-25'], ['今天', today]] as const) {
    await load({ ...ALL, days: { [today]: { best: { 2: 123400 }, tries: 2 } } }, `debug&daily=${link}`);
    await see(`每日-${name}`, name === '過期' || name === '今天');
  }
  // 每日挑戰遊戲中、結算、分享
  await p.tap('#d-start');
  await see('每日-開場');
  await g(() => { const w = (window as G).__recoil.world; Object.assign(w, { score: 1234567, maxCombo: 1288, wave: 24, bossesDown: 11 }); });
  await over();
  await see('每日-結算');
  await p.tap('#to-share');
  await p.waitForFunction(() => (document.getElementById('s-img') as HTMLImageElement).naturalWidth > 0);
  await see('分享-每日');
  // 無盡：提示、分數和連擊很多、頭目、暫停、結算、分享
  await load({ version: 2, games: 0, wave: 1, best: { 2: 98760 }, levels: done(1) });
  await p.tap('#start');
  await p.waitForTimeout(500);
  await see('無盡-開場');
  await g(() => { const w = (window as G).__recoil.world; Object.assign(w, { t: 40, score: 1234567, combo: 1288, comboT: 2.6, maxCombo: 1288, wave: 12 }); w.player.invuln = 9; w.player.maxHp = w.player.hp = 6; w.picked = Array(12).fill('scatter'); Object.assign(w.upgrades, { scatter: 2, ricochet: 1, tail: 1, ram: 2, trail: 1, mine: 1, brake: 1, cannon: 2, seek: 1, hull: 2 }); });
  await p.waitForTimeout(250);
  await see('無盡');
  // 頭目的血條比較寬
  await g(() => { document.getElementById('wave')!.classList.add('boss'); document.getElementById('wave-name')!.textContent = '奇點'; });
  await see('無盡-頭目');
  await p.tap('#pause');
  await see('暫停-無盡');
  await p.tap('#resume');
  await g(() => { const w = (window as G).__recoil.world; w.bossesDown = 11; w.events.length = 0; });
  await over();
  await see('無盡-結算');
  await p.tap('#to-share');
  await p.waitForFunction(() => (document.getElementById('s-img') as HTMLImageElement).naturalWidth > 0);
  await p.waitForTimeout(ENGINE === 'webkit' ? 900 : 100);
  await see('分享');
  await g(() => { document.getElementById('s-text')!.classList.add('need'); document.getElementById('s-status')!.textContent = '圖片已下載。這個瀏覽器不能自動複製，請自己複製下面的文字。'; });
  await see('分享-不能複製');
  check(`${ENGINE} ${tag} 所有畫面的文字`, wrong.length === 0 && small >= 13 && (await state(p)).phase === 'share', { 看了幾個畫面: looked, 秒: Math.round((Date.now() - from) / 1000), 幾段文字: words, 最小字級: `${small}（${smallest}）`, 問題: wrong.length, bad: wrong.slice(0, 120) });
  await p.close();
}

const only = process.argv[3] ?? '';
const queue = VIEWS.filter(([t]) => t.includes(only));
const one = async () => { for (let v = queue.shift(); v; v = queue.shift()) await view(v); };
await Promise.all([one(), one()]);
await finish();

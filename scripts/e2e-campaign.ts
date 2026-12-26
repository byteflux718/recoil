// 整套關卡的瀏覽器檢查。由 e2e.ts 載入。
//   campaign <touch|mouse> [自動玩家種子]  （SKILL=普通 換程度，SIZE=390x664 換螢幕，LAST=2 只打到第 2 關） 全新玩家從第 1 關一路打到第 10 關：真的滑鼠或觸控、正常速度、正常血量，只從 #debug 讀狀態
//   levels-fit                              十關在各種螢幕大小下，資訊和按鈕不蓋到場地；疊在場地上的重擊鈕不蓋到終點；場地夠大
//   levels-touch                            手機直向：重擊鈕旁邊開火、拖過按鈕、兩指一起按都不會誤觸
//   trial <正式版.html>                      正式版和這一版放在同一個網域，存檔互不影響
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { LEVELS } from '../src/sim/campaign.ts';
import { pilotBot, SKILL } from '../src/sim/pilot.ts';
import type { World } from '../src/sim/types.ts';
import { check, DESKTOP, ENGINE, fingers, finish, layout, open, phaseIs, PHONE, PORTRAIT, saved, shot, state, type Finger } from './browser.ts';

type G = any;
const [part, arg, more] = process.argv.slice(2);
/** 每一關最能看出點子的時刻，截圖用 */
const AT = [2.5, 6, 5, 2.2, 13, 7, 1.6, 12, 9, 14];

const read = (p: Page) => p.evaluate(() => {
  const g = (window as G).__recoil;
  const { rng, cardRng, plan, events, ...w } = g.world;
  const { x, y } = g.renderer.toScreen(w.player.x, w.player.y);
  const b = document.getElementById('heavy')!.getBoundingClientRect();
  return { phase: g.phase as string, w, flip: g.renderer.flip as boolean, ship: { x, y }, heavy: { x: b.x + b.width / 2, y: b.y + b.height / 2 }, view: { w: innerWidth, h: innerHeight } };
});

interface Played { win: boolean; why: string; time: number; hurts: number; stars: string; picks: number; stuck: boolean }
/** 用真的輸入玩一關到結算。snap 是要截圖的遊戲時間 */
async function play(p: Page, touch: Awaited<ReturnType<typeof fingers>>, touchMode: boolean, seed: number, snap?: { at: number; name: string }): Promise<Played> {
  const [react, wobble] = SKILL[(process.env.SKILL ?? '熟練') as keyof typeof SKILL];
  const bot = pilotBot(seed, react, wobble);
  let down = false;
  let last: Finger = { x: 0, y: 0, id: 1 };
  let picks = 0;
  let next = 0;
  let stuck = false;
  let seen = false;
  const t0 = Date.now();
  for (;;) {
    const s = await read(p);
    if (Date.now() - t0 > (ENGINE === 'webkit' ? 400000 : 240000)) throw new Error(`四分鐘還沒結束：${s.phase} ${s.w.t}`);
    const o = { x: s.view.w / 2, y: s.view.h * 0.8 };
    if (s.phase === 'verdict' || s.phase === 'dying' || s.phase === 'picking') {
      if (down) await (touchMode ? touch('touchEnd', [last]) : p.mouse.up());
      down = false;
      if (s.phase === 'verdict') {
        const r = s.w.course.result;
        return { win: r.win, why: r.text, time: +r.time.toFixed(1), hurts: r.hurts, stars: r.stars.map((x: boolean) => (x ? '★' : '☆')).join(''), picks, stuck };
      }
      if (s.phase === 'picking') {
        await p.waitForSelector('#cards.armed');
        if (!picks++ && snap) await shot(p, `${snap.name}-pick`);
        const card = p.locator('.card').nth((seed + picks) % 3);
        await (touchMode ? card.tap() : card.click());
      }
      await p.waitForTimeout(60);
      continue;
    }
    if (s.phase !== 'playing') throw new Error(`玩到一半變成 ${s.phase}`);
    if (!seen && s.w.t > 4.5) {
      // 開場的字過了就要完全不見，變淡也不行
      seen = true;
      stuck = await p.evaluate(() => Number(getComputedStyle(document.getElementById('banner')!).opacity) > 0);
    }
    // 第一次開啟時世界停著，等第一槍
    const i = bot(s.w as unknown as World);
    if (s.w.t === 0) i.fire = true;
    const aim = s.flip ? Math.PI / 2 - i.aim : i.aim;
    if (touchMode) {
      const at = { x: o.x + Math.cos(aim) * 50, y: o.y + Math.sin(aim) * 50, id: 1 };
      if (!down && i.fire) await touch('touchStart', [{ ...o, id: 1 }]);
      if (down || i.fire) await touch('touchMove', [at]);
      if (!i.fire && down) await touch('touchEnd', [at]);
      // 按的是畫面上真的那顆重擊鈕
      if (i.heavy && s.heavy.x) {
        const btn = { ...s.heavy, id: 2 };
        await touch('touchStart', i.fire ? [at, btn] : [btn]);
        await touch('touchEnd', [btn]);
      }
      last = at;
    } else {
      const k = 160;
      const to = { x: s.ship.x + Math.cos(aim) * k, y: s.ship.y + Math.sin(aim) * k };
      // 游標不能出視窗：往同一個方向縮短
      const f = Math.min(1, ...[[to.x - s.ship.x, s.ship.x, s.view.w], [to.y - s.ship.y, s.ship.y, s.view.h]].map(([d, a, n]) => (d! > 0 ? (n! - 4 - a!) / d! : d! < 0 ? (4 - a!) / d! : 1)));
      await p.mouse.move(s.ship.x + (to.x - s.ship.x) * f, s.ship.y + (to.y - s.ship.y) * f);
      if (i.fire !== down) await (i.fire ? p.mouse.down() : p.mouse.up());
      if (i.heavy) {
        await p.mouse.down({ button: 'right' });
        await p.mouse.up({ button: 'right' });
      }
    }
    down = i.fire;
    if (snap && s.w.t >= snap.at && next === 0) {
      next = 1;
      await shot(p, snap.name);
    }
  }
}

async function campaign(input: string, seed: number): Promise<void> {
  const touchMode = input === 'touch';
  const press = (sel: string) => (touchMode ? p.tap(sel) : p.click(sel));
  const [width, height] = (process.env.SIZE ?? '').split('x').map(Number);
  const until = Number(process.env.LAST ?? LEVELS.length);
  // 測試用的 WebKit 沒有硬體加速，兩倍解析度一秒只有五格
  const tag = `${ENGINE === 'webkit' ? 'webkit-' : ''}${input}${process.env.SIZE ? `-${process.env.SIZE}` : ''}`;
  const p = await open({ ...(touchMode ? PORTRAIT : DESKTOP), ...(width && height ? { viewport: { width, height } } : {}), ...(ENGINE === 'webkit' ? { deviceScaleFactor: 1 } : {}), isNew: true }, 'debug');
  const touch = await fingers(p);
  const first = await read(p);
  check('全新玩家直接在第 1 關，等第一槍', first.phase === 'playing' && first.w.course.level.id === 'w1-1' && first.w.t === 0);
  const rows: string[] = [];
  const from = Date.now();
  let game = 0;
  for (const l of LEVELS.slice(0, until)) {
    const name = `play-${tag}-${String(l.no).padStart(2, '0')}`;
    let r: Played;
    let tries = 0;
    do {
      r = await play(p, touch, touchMode, seed + l.no * 31 + tries * 7, tries ? undefined : { at: AT[l.no - 1]!, name });
      tries++;
      game += r.time;
      rows.push(`第 ${l.no} 關 第 ${tries} 次 ${r.win ? '過關' : `沒過（${r.why}）`} ${r.time} 秒 ${r.stars} 受傷 ${r.hurts} 選卡 ${r.picks}`);
      console.log(rows.at(-1));
      if (!r.win) {
        await press('#v-main');
        await phaseIs(p, 'playing', 3000);
      }
    } while (!r.win && tries < 15);
    check(`第 ${l.no} 關過關`, r.win, { 試了幾次: tries });
    check(`第 ${l.no} 關開場的字沒有留在場上`, !r.stuck);
    if (!r.win) break;
    await p.waitForTimeout(1700);
    if (l.no === 1 || l.no === 10) await shot(p, `${name}-win`);
    const rec = (await saved(p)).levels[l.id];
    check(`第 ${l.no} 關存檔`, rec.stars[0] === true && rec.tries === tries, rec);
    if (l.no === until && until < LEVELS.length) return;
    const next = LEVELS[l.no];
    if (!next) {
      check('最後一關的按鈕是回地圖', (await p.textContent('#v-main')) === '回地圖');
      await press('#v-main');
    } else if (l.no % 3 === 0) {
      // 每三關走一次地圖，其他直接按下一關
      await press('#v-map');
      await phaseIs(p, 'map', 3000);
      await p.waitForTimeout(400);
      await shot(p, `${name}-map`);
      await press('.node.now');
    } else await press('#v-main');
    if (!next) break;
    await phaseIs(p, 'brief', 3000);
    check(`接到第 ${next.no} 關的開始前`, (await p.textContent('#brief-h')) === next.name);
    await p.waitForTimeout(250);
    await shot(p, `play-${tag}-${String(next.no).padStart(2, '0')}-brief`);
    await press('#b-start');
    await phaseIs(p, 'playing', 3000);
  }
  await phaseIs(p, 'map', 5000);
  await p.waitForTimeout(400);
  await shot(p, `play-${tag}-end-map`);
  const s = await saved(p);
  check('十關都過了，地圖和存檔一致', LEVELS.every((l) => s.levels[l.id]?.stars[0]) && (await p.locator('.node.locked').count()) === 0, { 星星: await p.textContent('#map-stars'), 遊戲秒數: Math.round(game), 實際秒數: Math.round((Date.now() - from) / 1000) });
}

/** 十關 × 各種螢幕：資訊、按鈕和場地的框互不重疊；也看血量加滿、強化一堆時 */
/** 場地至少要佔畫面多寬（%） */
const WIDE: Record<string, number> = { '367×646': 88, '430×745': 87.5, '390×664': 85.5, '390×844': 97, '430×932': 97 };
async function fit(only = ''): Promise<void> {
  const phone = (w: number, h: number) => ({ ...PHONE, viewport: { width: w, height: h } });
  const views: [string, object][] = [
    // 390×664、360×640 是手機瀏覽器有網址列和工具列時真正剩下的大小
    ['360×640', phone(360, 640)], ['367×646', phone(367, 646)], ['390×664', phone(390, 664)], ['390×844', phone(390, 844)], ['412×839', phone(412, 839)], ['320×568', phone(320, 568)],
    ['430×745', phone(430, 745)], ['430×932', phone(430, 932)], ['橫向 568×320', phone(568, 320)], ['橫向 664×390', phone(664, 390)], ['橫向 844×390', phone(844, 390)], ['橫向 932×430', phone(932, 430)],
    ['平板直向 768×1024', phone(768, 1024)], ['平板橫向 1024×768', phone(1024, 768)],
    ['1280×720', { viewport: { width: 1280, height: 720 } }], ['1440×900', DESKTOP], ['1920×950', { viewport: { width: 1920, height: 950 } }],
  ];
  const queue = views.filter(([t]) => t.includes(only));
  const one = async (): Promise<void> => {
    for (let v = queue.shift(); v; v = queue.shift()) {
      const [tag, view] = v;
      const p = await open(view, 'debug&seed=7');
      const bad: string[] = [];
      let hints = 0;
      let scale = 0;
      let wide = 0;
      let high = 0;
      for (const l of LEVELS) {
        await p.evaluate((x) => {
          const d = { version: 2, levels: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`w1-${i + 1}`, { stars: [true, false, false], bestTime: 50, tries: 1 }])) };
          localStorage.setItem('recoil.data', JSON.stringify(d));
          location.hash = 'debug&seed=7';
          return x;
        }, l.id);
        if (l.no === 1) await p.reload();
        await p.evaluate((x) => {
          const g = (window as G).__recoil;
          g.startLevel(x);
          // 停住敵人和船，只看版面
          g.world.player.invuln = 99;
        }, l.id);
        for (const full of [false, true]) {
          if (full) await p.evaluate(() => {
            const w = (window as G).__recoil.world;
            w.player.maxHp = w.player.hp = 6;
            if (w.growth) {
              Object.assign(w.upgrades, { scatter: 2, ricochet: 1, tail: 1, mine: 1, trail: 1, hull: 2 });
              w.picked = ['scatter', 'ricochet', 'tail', 'mine', 'trail', 'hull', 'scatter', 'hull'];
            }
          });
          else if ((await p.isVisible('#banner.show')) && (await p.textContent('#banner em')) === l.hint) hints++;
          await p.waitForTimeout(120);
          // 慢的機器也要等到真的畫過，才量得到這一關的字
          await p.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
          const r = await p.evaluate(() => {
            const g = (window as G).__recoil;
            const a = g.renderer.toScreen(0, 0);
            const b = g.renderer.toScreen(g.world.w, g.world.h);
            const field = { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
            const list = [...document.querySelectorAll('#hull i,#lv-stars .star,#lv-time,#ammo b,#xp b,#xp .bar,#build .chip,#wave-name,#wave .bar,#tools button,#heavy')]
              .map((e) => { const q = document.createRange(); q.selectNodeContents(e); if (e.id !== 'wave-name') return { id: e.closest('[id]')!.id, b: e.getBoundingClientRect() as DOMRect | { left: number; top: number; right: number; bottom: number; width: number } }; const r = q.getBoundingClientRect(); const air = parseFloat(getComputedStyle(e).fontSize) * 0.22; return { id: 'wave-name', b: { left: r.left, right: r.right, width: r.width, top: r.top + air, bottom: r.bottom - air } }; });
            const see = list.filter((h) => h.b.width > 0);
            type R = { left: number; top: number; right: number; bottom: number };
            const hit = (m: R, n: R) => m.left < n.right - 1 && m.right > n.left + 1 && m.top < n.bottom - 1 && m.bottom > n.top + 1;
            const out: string[] = [];
            for (const [i, h] of see.entries()) {
              const over = document.body.classList.contains('heavy-over') && h.id === 'heavy';
              if (hit(h.b, field) && !over) out.push(`${h.id} 蓋到場地`);
              if (h.b.left < 0 || h.b.top < 0 || h.b.right > innerWidth + 0.5 || h.b.bottom > innerHeight + 0.5) out.push(`${h.id} 出界`);
              for (const k of see.slice(i + 1)) if (k.id !== h.id && hit(h.b, k.b)) out.push(`${h.id}/${k.id}`);
            }
            // 終點和重擊鈕：兩個圓不能碰到
            const { goal } = g.world.course.level;
            const end = goal.kind === 'exit' ? [goal.x, goal.y] : goal.kind === 'escort' ? goal.path.at(-1) : null;
            const heavy = document.getElementById('heavy')!.getBoundingClientRect();
            if (end && heavy.width) {
              const q = g.renderer.toScreen(end[0], end[1]);
              if (Math.hypot(q.x - heavy.x - heavy.width / 2, q.y - heavy.y - heavy.height / 2) < heavy.width / 2 + 40 * g.renderer.scale) out.push('重擊鈕蓋到終點');
            }
            return { out: [...new Set(out)], scale: g.renderer.scale as number, wide: (100 * (field.right - field.left)) / innerWidth, high: (100 * (field.bottom - field.top)) / innerHeight };
          });
          ({ scale, wide, high } = r);
          bad.push(...r.out.map((x) => `第 ${l.no} 關${full ? '（全滿）' : ''} ${x}`));
          if (full && [3, 4, 10].includes(l.no)) await shot(p, `fit-${tag.replace(/[^\d×]/g, '')}-${l.no}`);
        }
      }
      check(`關卡版面 ${tag}`, bad.length === 0 && hints === 10 && Math.max(wide, high) >= 84 && wide >= (WIDE[tag] ?? 0), { 看到提示的關卡: hints, 場地縮放: +scale.toFixed(3), 佔畫面寬: `${wide.toFixed(1)}%`, 佔畫面高: `${high.toFixed(1)}%`, bad: bad.slice(0, 12) });
      if ('isMobile' in view) {
        // 無盡模式：分數到百萬、連擊三位數，也不能伸到按鈕或波次下面
        await p.evaluate(() => (document.getElementById('start') as HTMLElement).click());
        const crowd: string[] = [];
        for (const [score, combo] of [[123456, 24], [1234567, 128]] as const) {
          await p.evaluate(([a, b]) => { const w = (window as G).__recoil.world; Object.assign(w, { score: a, combo: b, comboT: 2.6 }); w.player.invuln = 9; }, [score, combo] as const);
          await p.waitForTimeout(120);
          crowd.push(...await p.evaluate(() => {
            const list = ['score', 'mult', 'combo-n', 'mute', 'pause', 'wave-name'].map((id) => { const e = document.getElementById(id)!; const q = document.createRange(); q.selectNodeContents(e); return { id, b: e.tagName === 'BUTTON' ? e.getBoundingClientRect() : q.getBoundingClientRect() }; });
            const out: string[] = [];
            for (const [i, m] of list.entries()) for (const n of list.slice(i + 1)) if (n.id !== 'combo-n' || m.id !== 'mult') if (m.b.left < n.b.right && m.b.right > n.b.left && m.b.top < n.b.bottom && m.b.bottom > n.b.top) out.push(`${m.id}/${n.id}`);
            return out;
          }));
          await shot(p, `fit-${tag.replace(/[^\d×]/g, '')}-endless-${combo}`);
        }
        check(`無盡模式的分數和連擊沒被蓋到 ${tag}`, crowd.length === 0, crowd);
        // 開始前：每一關的目標都在一行內
        const wrap: string[] = [];
        for (const l of LEVELS) {
          await p.evaluate((x) => (window as G).__recoil.openBrief(x), l.id);
          const h = await p.evaluate(() => { const q = document.createRange(); const g = document.querySelector('.goal')!; q.selectNodeContents(g); return { lines: Math.round(q.getBoundingClientRect().height / parseFloat(getComputedStyle(g).fontSize) / 1.6), over: g.scrollWidth > g.clientWidth + 1 }; });
          const t = await layout(p);
          if (h.over || (h.lines > 1 && !tag.startsWith('橫向'))) wrap.push(`第 ${l.no} 關 ${JSON.stringify(h)}`);
          // 很矮的畫面可以捲動，只看左右和重疊
          wrap.push(...t.bad.filter((b) => !b.startsWith('超出')).map((b) => `第 ${l.no} 關 ${b}`));
          if (l.no === 4) await shot(p, `fit-${tag.replace(/[^\d×]/g, '')}-brief`);
        }
        check(`開始前的版面 ${tag}`, wrap.length === 0, wrap.slice(0, 8));
      }
      await p.close();
    }
  };
  await Promise.all([one(), one()]);
}

/** 重擊鈕疊在場地上時，手指不會誤觸 */
async function noSlip(): Promise<void> {
  const all = Object.fromEntries(LEVELS.map((l) => [l.id, { stars: [true, false, false], bestTime: 50, tries: 1 }]));
  const save = `localStorage.setItem('recoil.data', ${JSON.stringify(JSON.stringify({ version: 2, games: 9, levels: all }))})`;
  for (const id of ['w1-6', 'w1-3']) {
    const p = await open({ ...PHONE, viewport: { width: 367, height: 646 } }, 'debug&seed=7', new Function(save) as () => void);
    const touch = await fingers(p);
    const start = async () => {
      await p.evaluate((x) => { const g = (window as G).__recoil; g.startLevel(x); g.world.player.invuln = 99; }, id);
      await p.waitForTimeout(500);
    };
    await start();
    const info = await read(p);
    const side = info.heavy.x < 367 / 2 ? 1 : -1;
    const now = () => p.evaluate(() => { const { player: q, course: c } = (window as G).__recoil.world; return { 蓄力: q.charging as boolean, 冷卻: q.heavyCd as number, 槍數: c.shots as number, phase: (window as G).__recoil.phase as string }; });
    // 1. 從按鈕的方框角落（圓形外面）開始拖：是開火，不是重擊
    const corner = { x: info.heavy.x + side * 27, y: info.heavy.y - 27, id: 1 };
    await touch('touchStart', [corner]);
    await touch('touchMove', [{ ...corner, y: corner.y - 45 }]);
    await p.waitForTimeout(350);
    let s = await now();
    check(`${id} 緊貼重擊鈕旁邊開火，不會變成重擊`, !s.蓄力 && s.冷卻 === 0 && s.槍數 > 0, s);
    // 2. 按著開火的手指拖過按鈕再放開
    await touch('touchMove', [{ x: info.heavy.x, y: info.heavy.y, id: 1 }]);
    await p.waitForTimeout(200);
    const mid = await now();
    await touch('touchEnd', [{ x: info.heavy.x, y: info.heavy.y, id: 1 }]);
    await p.waitForTimeout(150);
    s = await now();
    check(`${id} 開火的手指拖過重擊鈕、在上面放開，都不會重擊`, !mid.蓄力 && !s.蓄力 && s.冷卻 === 0, { mid, s });
    // 3. 一指開火、另一指按重擊鈕
    await start();
    const far = { x: 367 / 2 + side * 60, y: 430, id: 1 };
    const btn = { ...info.heavy, id: 2 };
    await touch('touchStart', [far]);
    await touch('touchMove', [{ ...far, y: 380 }]);
    await p.waitForTimeout(200);
    await touch('touchStart', [{ ...far, y: 380 }, btn]);
    await p.waitForTimeout(250);
    const hold = await now();
    await touch('touchEnd', [btn]);
    await p.waitForTimeout(120);
    s = await now();
    check(`${id} 第二指按重擊鈕，放開才擊發`, hold.蓄力 && s.冷卻 > 0 && !s.蓄力, { hold, s });
    const shots = s.槍數;
    // 看遊戲裡有沒有再開槍，不看過了幾毫秒：機器慢的時候一秒只有幾格
    await p.waitForFunction((n) => (window as G).__recoil.world.course.shots > n, shots, { timeout: 5000 }).catch(() => {});
    s = await now();
    check(`${id} 重擊之後，第一指的開火沒有斷`, s.槍數 > shots, { 前: shots, 後: s.槍數 });
    await touch('touchEnd', [{ ...far, y: 380 }]);
    // 4. 場地右上角往內一點開始拖，不會按到暫停
    const top = await p.evaluate(() => { const g = (window as G).__recoil; return g.renderer.toScreen(g.renderer.flip ? 0 : g.world.w, g.renderer.flip ? g.world.h : 0); });
    await touch('touchStart', [{ x: top.x - 14, y: top.y + 14, id: 1 }]);
    await touch('touchEnd', [{ x: top.x - 14, y: top.y + 14, id: 1 }]);
    await p.waitForTimeout(100);
    check(`${id} 在場地右上角開火不會按到暫停`, (await now()).phase === 'playing');
    await p.tap('#pause');
    check(`${id} 暫停鈕按得到`, (await now()).phase === 'paused');
    await p.close();
  }
}

/** 正式版在 /，這一版在 /batch1/：同一個瀏覽器來回開 */
async function trial(official: string): Promise<void> {
  const PORT = 5197;
  const pages: Record<string, string> = { '/': official, '/batch1/': 'dist/index.html' };
  const server = createServer((q, r) => {
    const file = pages[(q.url ?? '').split('?')[0]!];
    r.writeHead(file ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(file ? readFileSync(file) : '');
  });
  await new Promise<void>((f) => server.listen(PORT, '127.0.0.1', f));
  const at = (path: string) => `http://127.0.0.1:${PORT}${path}#debug`;
  const p = await open({ ...DESKTOP, isNew: true }, 'debug', undefined, undefined, at('/'));
  const touch = await fingers(p);
  const go = async (path: string) => { await p.goto('about:blank'); await p.goto(at(path)); };
  const keys = () => p.evaluate(() => Object.fromEntries(['save', 'best', 'plays', 'muted'].map((k) => [k, localStorage.getItem(`recoil.${k}`)])));
  /** 正式版畫面上看得到的東西 */
  const seen = async () => {
    await go('/');
    const title = await p.textContent('#title-best');
    const mute = await p.getAttribute('#mute', 'aria-pressed');
    await p.click('#to-ships');
    const ships = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ship-card')].map((c) => `${c.dataset.ship}${c.classList.contains('locked') ? ' 鎖' : ''}${c.getAttribute('aria-pressed') === 'true' ? ' 選' : ''}`));
    await p.click('#ships .to-title');
    await p.click('#to-daily');
    const daily = await p.evaluate(() => ['d-date', 'd-best', 'd-tries', 'd-streak'].map((id) => document.getElementById(id)!.textContent));
    await p.click('#daily .to-title');
    return { title, mute, ships, daily };
  };
  /** 給定分數，這一局馬上結束。這時剛好出卡就先選完 */
  const end = async (score: number) => {
    for (let i = 0; i < 30 && (await state(p)).phase !== 'results'; i++) {
      if ((await state(p)).phase === 'picking') {
        await p.waitForTimeout(700);
        await p.keyboard.press('1');
      } else await p.evaluate((n) => { const w = (window as G).__recoil.world; if (w.over) return; w.score = n; w.player.hp = 1; w.player.invuln = 0; w.zones.push({ x: w.player.x, y: w.player.y, r: 400, t: 0.02, dur: 1 }); }, score);
      await p.waitForTimeout(300);
    }
    await phaseIs(p, 'results', 3000);
    await p.waitForTimeout(400);
    await p.click('#results .to-title');
  };
  const endless = async (waves: number, score: number) => {
    await p.click('#start');
    await phaseIs(p, 'playing');
    for (let i = 0; i < waves; i++) {
      await p.evaluate(() => { const { world: w } = (window as G).__recoil; w.player.invuln = 9; w.waveT = 0; w.enemies.length = 0; });
      await p.waitForFunction((n) => { const g = (window as G).__recoil; return g.phase === 'picking' || g.world.wave > n; }, i + 1, { timeout: 20000 });
      while ((await state(p)).phase === 'picking') {
        await p.waitForTimeout(700);
        await p.keyboard.press('1');
        await p.waitForTimeout(60);
      }
      await p.waitForFunction((n) => (window as G).__recoil.world.wave > n, i + 1, { timeout: 20000 });
    }
    if (waves >= 3) {
      // 頭目只剩一點血，真的開槍打倒
      await p.waitForFunction(() => (window as G).__recoil.world.boss?.boss.mode === 'rest', undefined, { timeout: 20000 });
      await p.evaluate(() => { const w = (window as G).__recoil.world; w.boss.hp = 0.5; w.player.invuln = 30; w.player.hp = 4; });
      for (let i = 0; i < 100 && !(await state(p)).bossesDown; i++) {
        const { boss } = await state(p);
        if (boss) await p.mouse.move(boss.x, boss.y);
        await p.mouse.down();
        await p.waitForTimeout(60);
      }
      await p.mouse.up();
    }
    await end(score);
  };
  const dailyRun = async (score: number) => {
    await p.click('#to-daily');
    await p.click('#d-start');
    await phaseIs(p, 'playing');
    await p.waitForTimeout(300);
    await end(score);
  };

  // 1. 用正式版自己的存檔流程產生一份真的存檔
  await endless(3, 43210);
  await dailyRun(8765);
  await dailyRun(4321);
  await p.click('#to-ships');
  await p.click('.ship-card[data-ship="flare"]');
  await p.keyboard.press('m');
  const a = await seen();
  const raw = await keys();
  check('正式版有最高分、解鎖兩艘船、每日紀錄和靜音', a.title!.includes('43,210') && a.ships.filter((s) => !s.includes('鎖')).length === 3 && a.daily[1] === '8,765' && a.daily[2] === '2' && a.mute === 'true', a);

  // 2. 試玩版：沿用進度，玩兩關、一局無盡、一局每日，再改船、改設定
  await go('/batch1/');
  check('試玩版認得是舊玩家，停在開始畫面', (await state(p)).phase === 'title');
  check('試玩版看得到舊的最高分，並標明是改版前', (await p.textContent('#title-best'))!.includes('43,210') && (await p.textContent('#title-best'))!.includes('改版前'), await p.textContent('#title-best'));
  check('試玩版沿用靜音', (await p.getAttribute('#mute', 'aria-pressed')) === 'true');
  await p.click('#to-daily');
  check('試玩版的每日把舊成績分開寫', (await p.textContent('#d-best')) === '–' && (await p.textContent('#d-old'))!.includes('8,765'), await p.textContent('#d-old'));
  await p.click('#daily .to-title');
  for (const l of LEVELS.slice(0, 3)) {
    await p.click('#to-map');
    await p.click('.node.now');
    await p.click('#b-start');
    let r: Played;
    let n = 0;
    do {
      r = await play(p, touch, false, 50 + l.no + n);
      if (!r.win) await p.click('#v-main');
    } while (!r.win && ++n < 6);
    check(`試玩版打完第 ${l.no} 關`, r.win, r);
    await p.click('#v-map');
    await p.click('#map .to-title');
  }
  await endless(1, 99999);
  await dailyRun(77777);
  await p.keyboard.press('m');
  await p.click('#to-ships');
  await p.click('.ship-card[data-ship="puck"]');
  const mine = await saved(p);
  check('試玩版的紀錄另外存', mine.best[3] === 99999 && mine.best[2] === 43210 && Object.keys(mine.levels).length === 3 && mine.ship === 'puck', { best: mine.best, ship: mine.ship });
  const between = await keys();
  check('正式版的四份存檔一個字都沒變', JSON.stringify(between) === JSON.stringify(raw), Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v?.length ?? 0])));

  // 3. 回正式版：畫面和存檔都要一樣，也還能繼續玩、繼續破紀錄
  const b = await seen();
  check('回到正式版，最高分、飛船、每日、靜音都和原本一樣', JSON.stringify(b) === JSON.stringify(a), b);
  await endless(1, 54321);
  await dailyRun(9000);
  const c = await seen();
  check('正式版照常破自己的紀錄', c.title!.includes('54,321') && c.daily[1] === '9,000' && c.daily[2] === '3', c);

  // 4. 再開試玩版：兩邊的新紀錄都在
  await go('/batch1/');
  await p.click('#to-ships');
  await p.click('.ship-card[data-ship="comet"]');
  const d = await saved(p);
  const today = Object.keys(d.days)[0]!;
  check('之後在正式版打的新紀錄會併進來，試玩版自己的不變', d.best[2] === 54321 && d.best[3] === 99999 && d.days[today].best[2] === 9000 && d.days[today].best[3] === 77777 && Object.keys(d.levels).length === 3, { best: d.best, 每日: d.days[today] });
  await p.close();
  server.close();
}

if (part === 'campaign') await campaign(arg ?? 'mouse', Number(more ?? 3));
else if (part === 'levels-fit') await fit(arg);
else if (part === 'levels-touch') await noSlip();
else await trial(arg ?? 'artifacts/base/main.html');
await finish();

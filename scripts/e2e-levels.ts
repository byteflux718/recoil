// 關卡、第一次開啟、設定和備份的瀏覽器檢查。由 e2e.ts 載入。只檢查介面，不檢查關卡難度。
import type { Page } from 'playwright';
import { check, DESKTOP, finish, LANDSCAPE, look, open, phaseIs, PORTRAIT, saved, shot, state } from './browser.ts';

const part = process.argv[2]!;
const VIEWS = { desktop: DESKTOP, portrait: PORTRAIT, landscape: LANDSCAPE };
type G = any;
const status = (p: Page) => p.evaluate(() => (window as G).__recoil.status);
const cheat = (p: Page, what: string) => p.evaluate((w) => (window as G).__recoil.cheat(w), what);
/** 升級的卡一張一張選完；選了幾張 */
async function pickAll(p: Page, press: () => Promise<void>): Promise<number> {
  let n = 0;
  for (; (await state(p)).phase === 'picking' && n < 9; n++) {
    await p.waitForSelector('#cards.armed');
    await press();
    await p.waitForTimeout(80);
  }
  return n;
}
/** 過了前四關，第五關玩過沒過 */
const PLAYED = {
  version: 2, wave: 9, bosses: 3, games: 40, best: { 2: 98760 }, coins: 7, codex: ['seeker'],
  levels: {
    'w1-1': { stars: [true, true, true], bestTime: 9.4, tries: 3 }, 'w1-2': { stars: [true, false, true], bestTime: 28.1, tries: 2 },
    'w1-3': { stars: [true, false, false], bestTime: 31, tries: 5 }, 'w1-4': { stars: [true, true, false], bestTime: 22, tries: 9 },
    'w1-5': { stars: [false, false, false], bestTime: null, tries: 2 },
  },
};
const withData = (data: object, more = '') =>
  new Function(`localStorage.getItem('recoil.data') ?? localStorage.setItem('recoil.data', ${JSON.stringify(JSON.stringify(data))});${more}`) as () => void;

async function first(): Promise<void> {
  // 從來沒玩過：不經過開始畫面，直接站在第 1 關裡
  const p = await open({ ...DESKTOP, isNew: true }, 'debug');
  let s = await state(p);
  check('第一次開啟直接進第 1 關', s.phase === 'playing' && (await status(p)).level.id === 'w1-1');
  await p.waitForTimeout(1200);
  s = await state(p);
  check('還沒開槍前世界停住，畫面上有教學', s.t === 0 && (await p.isVisible('#coach.show')) && (await p.textContent('#coach'))!.includes('左鍵'), { t: s.t, 文字: await p.textContent('#coach') });
  await shot(p, 'first-desktop');
  await p.mouse.move(400, 300);
  await p.mouse.down();
  await p.waitForTimeout(700);
  await p.mouse.up();
  check('第一槍之後開始', (await state(p)).t > 0.1 && (await status(p)).shots > 0);
  const sound = await p.evaluate(() => { const m = (window as G).__recoil.sound; return { ctx: m.ctx?.state, song: m.music?.want }; });
  check('第一次按下就有戰鬥音樂', sound.ctx === 'running' && sound.song === 'battle', sound);
  await p.keyboard.press('Escape');
  await p.click('#p-leave');
  check('離開後到地圖', (await state(p)).phase === 'map');
  await p.reload();
  check('第二次開啟停在開始畫面', (await state(p)).phase === 'title');
  await p.close();

  const m = await open({ ...PORTRAIT, isNew: true }, 'debug');
  await m.waitForTimeout(900);
  await shot(m, 'first-portrait');
  check('手機第一次開啟的教學寫拖曳', (await m.textContent('#coach'))!.includes('拖曳') && (await state(m)).t === 0);
  await m.close();
  const d = await open({ ...DESKTOP, isNew: true }, 'debug&daily=2027-01-10', undefined, '2027-01-10T04:00:00Z');
  check('朋友分享的每日連結仍然打開那天', (await state(d)).phase === 'daily');
  await d.close();

  // 每一種舊存檔都算玩過的人
  for (const [name, init] of [
    ['只有最高分', () => localStorage.setItem('recoil.best', '12345')],
    ['第一版進度', () => localStorage.setItem('recoil.save', '{"version":1,"ship":"hammer","wave":6,"bosses":1,"dailies":3,"days":{"2026-12-25":{"best":5000,"tries":2,"rules":2}},"lastDay":20812,"streak":4}')],
  ] as const) {
    const o = await open({ ...DESKTOP, isNew: true }, 'debug', init);
    check(`舊玩家（${name}）停在開始畫面`, (await state(o)).phase === 'title');
    if (name === '第一版進度') {
      await o.click('#to-ships');
      check('舊玩家解鎖的船都還在', (await o.locator('.ship-card:not(.locked)').count()) === 4 && (await o.getAttribute('[data-ship="hammer"]', 'aria-pressed')) === 'true');
      await o.keyboard.press('1');
      const now = await saved(o);
      check('存成新格式，舊的那份原封不動', now.version === 2 && now.days['2026-12-25'].best[2] === 5000 && (await o.evaluate(() => localStorage.getItem('recoil.save')))!.includes('"version":1'));
    }
    await o.close();
  }
}

async function levels(): Promise<void> {
  const p = await open(DESKTOP, 'debug&seed=7', withData(PLAYED));
  check('主要按鈕寫著接下來的關卡', (await p.textContent('#to-map'))!.includes('第 5 關'));
  await p.keyboard.press('Space');
  check('空白鍵進地圖', (await state(p)).phase === 'map');
  check('十關、名稱、星星數和鎖', (await p.locator('.node').count()) === 10 && (await p.locator('.node.locked').count()) === 5 && (await p.locator('.node-stars .on').count()) === 8 && (await p.textContent('#map-stars'))!.includes('8 / 30'));
  await p.click('[data-level="w1-8"]', { force: true });
  check('點鎖住的關卡只說明條件', (await state(p)).phase === 'map' && (await p.textContent('#map-note'))!.includes('先過第'), await p.textContent('#map-note'));
  // 焦點在剛才點的第 8 關
  for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft');
  const on = await p.evaluate(() => (document.activeElement as HTMLElement).dataset.level);
  await p.keyboard.press('Enter');
  check('方向鍵選關、Enter 打開', (await state(p)).phase === 'brief' && on === 'w1-5', on);
  await p.keyboard.press('Escape');
  check('Esc 回地圖', (await state(p)).phase === 'map');
  await p.click('[data-level="w1-3"]');
  const text = (await p.textContent('#brief-body'))!;
  check('開始前寫著名稱、目標和三顆星', ['煞車', '飛到出口', '過關', '沒受傷'].every((t) => text.includes(t)) && /\d+ 秒內過關/.test(text) && (await p.locator('.brief-stars .got').count()) === 1);
  await p.click('.ship-pick[data-ship="hammer"]', { force: true });
  check('沒解鎖的船選不了，會說明條件', (await p.textContent('#brief .how'))!.includes('還沒解鎖') && (await saved(p)).ship !== 'hammer');
  await p.click('.ship-pick[data-ship="puck"]');
  check('在這裡換船會記住', (await saved(p)).ship === 'puck');
  await p.click('#b-start');
  await phaseIs(p, 'playing');
  await p.waitForTimeout(400);
  const w = await p.evaluate(() => (window as G).__recoil.world.ship);
  check('按出發不會順便開槍', w === 'puck' && (await status(p)).shots === 0);

  // 升級三選一
  await cheat(p, 'levelUp');
  await phaseIs(p, 'picking');
  check('標題寫升級', (await p.textContent('#pick-h'))!.includes('升到 2 級'), await p.textContent('#pick-h'));
  const n = await pickAll(p, () => p.locator('.card').nth(1).click());
  check('選完接著打', (await state(p)).phase === 'playing' && n > 0 && (await state(p)).picked.length === n, { 選了幾張: n });

  // 過關：星星一顆一顆亮
  await cheat(p, 'win');
  await phaseIs(p, 'verdict');
  const lit: number[] = [];
  for (let i = 0; i < 16; i++) {
    lit.push(await p.locator('#v-stars .lit').count());
    await p.waitForTimeout(120);
  }
  check('過關的星星依序亮起來', lit[0] === 0 && lit.includes(1) && lit.at(-1) === 2, lit.join(''));
  let s = await saved(p);
  check('星星和最快時間累積存檔', s.levels['w1-3'].stars.join() === 'true,false,true' && s.levels['w1-3'].bestTime === 18.4 && s.levels['w1-3'].tries === 6 && s.coins === 7 && s.codex[0] === 'seeker', s.levels['w1-3']);
  check('按鈕是下一關', (await p.textContent('#v-main')) === '下一關');
  await p.click('#v-main');
  check('下一關先看說明', (await state(p)).phase === 'brief' && (await p.textContent('#brief-h')) === '撞牆轉彎');
  await p.keyboard.press('Enter');
  await phaseIs(p, 'playing');

  // 限量子彈
  await p.waitForTimeout(200);
  const total = (await status(p)).ammo.left;
  check('看得到剩幾發', (await p.textContent('#ammo'))!.includes(String(total)) && (await p.isHidden('#xp')));
  await p.mouse.move(1200, 200);
  await p.mouse.down();
  await p.waitForFunction((n) => (window as G).__recoil.status.ammo.left < n - 1, total);
  await p.mouse.up();
  await p.waitForTimeout(100);
  check('子彈用掉會跟著減少', (await p.textContent('#ammo b')) === String((await status(p)).ammo.left));

  // 失敗後一鍵重來
  for (const how of ['R', '空白鍵', '按鈕'] as const) {
    await cheat(p, 'fail');
    await phaseIs(p, 'verdict', 5000);
    if (how === 'R') {
      check('失敗畫面有原因和提示', (await p.textContent('#v-h')) === '沒過關' && (await p.textContent('#v-why'))!.length > 3 && (await p.textContent('#v-main')) === '再試一次');
      await p.keyboard.press('r');
    } else if (how === '空白鍵') {
      await p.waitForTimeout(400);
      await p.keyboard.press('Space');
    } else await p.click('#v-main');
    s = await state(p);
    check(`失敗後${how}馬上重來`, s.phase === 'playing' && s.t < 0.3 && s.hp > 1 && (await status(p)).shots === 0);
  }
  check('失敗不會動到星星', (await saved(p)).levels['w1-4'].stars.join() === 'true,true,false');
  await p.keyboard.press('Escape');
  await p.click('#p-leave');
  check('中途離開回地圖', (await state(p)).phase === 'map');
  await p.keyboard.press('Escape');
  await p.click('#start');
  await phaseIs(p, 'playing');
  check('回到無盡模式，不會留著關卡的資訊', (await p.isHidden('#lv-stars')) && (await p.isHidden('#ammo')) && (await p.isVisible('#score')) && (await p.isVisible('#wave .bar')) && (await status(p)) === null);
  await p.close();

  // 手機：點按鈕不會開槍，沒有重擊的關卡不顯示重擊鈕，轉向後仍正常
  const m = await open(PORTRAIT, 'debug&seed=7', withData(PLAYED));
  await m.tap('#to-map');
  const at = await m.evaluate(() => { const b = document.querySelector('.node.now')!.getBoundingClientRect(); return b.top > 0 && b.bottom < innerHeight; });
  check('直向地圖打開時看得到目前的關卡', at);
  await m.evaluate(() => document.getElementById('map-scroll')!.scrollTo(0, 0));
  await m.tap('[data-level="w1-4"]');
  await m.tap('#b-start');
  await m.waitForTimeout(500);
  check('沒有重擊的關卡不顯示重擊鈕', await m.isHidden('#heavy'));
  await m.tap('#pause');
  await m.tap('#resume');
  await m.waitForTimeout(400);
  check('點出發、暫停、繼續都不會開槍', (await status(m)).shots === 0 && (await state(m)).phase === 'playing');
  await m.setViewportSize(LANDSCAPE.viewport);
  await m.waitForTimeout(300);
  const side = await m.evaluate(() => {
    const g = (window as G).__recoil;
    const h = document.querySelector('.score-box')!.getBoundingClientRect();
    return { 資訊右緣: Math.round(h.right), 場地左緣: Math.round(g.renderer.toScreen(0, 0).x), 船在場內: g.world.player.x < g.world.w };
  });
  check('橫向的關卡資訊在場地外面', side.資訊右緣 <= side.場地左緣 && side.船在場內, side);
  await cheat(m, 'fail');
  await phaseIs(m, 'verdict', 5000);
  await m.waitForTimeout(200);
  await m.tap('#v-main');
  await m.waitForTimeout(400);
  check('點再試一次不會開槍', (await status(m)).shots === 0 && (await state(m)).phase === 'playing');
  await m.close();
}

/** 每個新畫面在三種尺寸的版面，加上十關開頭的提示不能擋到船和資訊 */
async function levelsLook(): Promise<void> {
  await Promise.all(Object.entries(VIEWS).map(async ([tag, view]) => {
    const p = await open(view, 'debug&seed=7', withData(PLAYED));
    const press = (sel: string) => (tag === 'desktop' ? p.click(sel) : p.tap(sel));
    await look(p, `lv-title-${tag}`);
    await press('#to-map');
    await look(p, `lv-map-${tag}`);
    for (const id of ['w1-4', 'w1-5', 'w1-10']) {
      await p.evaluate((x) => (window as G).__recoil.openBrief(x), id);
      await look(p, `lv-brief-${id}-${tag}`);
    }
    await p.evaluate(() => (window as G).__recoil.openBrief('w1-3'));
    await press('#b-start');
    await cheat(p, 'levelUp');
    await phaseIs(p, 'picking');
    await look(p, `lv-pick-${tag}`);
    await pickAll(p, () => press('.card'));
    await cheat(p, 'win');
    await phaseIs(p, 'verdict');
    await p.waitForTimeout(1500);
    await look(p, `lv-win-${tag}`);
    await press('#v-retry');
    await cheat(p, 'fail');
    await phaseIs(p, 'verdict');
    await look(p, `lv-fail-${tag}`);
    await press('#v-map');
    await press('#map .to-title');
    await press('#to-settings');
    await look(p, `lv-settings-${tag}`);
    await press('#set-back');
    await press('#start');
    await p.keyboard.press('Escape');
    await look(p, `lv-paused-${tag}`);
    await press('#p-settings');
    await look(p, `lv-settings-paused-${tag}`);
    // 十關全部打開
    await p.evaluate((d) => localStorage.setItem('recoil.data', JSON.stringify(d)), { ...PLAYED, levels: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`w1-${i + 1}`, { stars: [true, false, false], bestTime: 50, tries: 1 }])) });
    await p.reload();
    await p.evaluate(() => (window as G).__recoil.openBrief('w1-1'));
    const bad: string[] = [];
    let shown = 0;
    for (let n = 1; n <= 10; n++) {
      await p.evaluate((x) => { const g = (window as G).__recoil; g.startLevel(x); }, `w1-${n}`);
      if ((await status(p))?.level.no !== n) bad.push(`第 ${n} 關打不開`);
      await p.waitForTimeout(2300);
      const r = await p.evaluate(() => {
        const c = document.getElementById('coach')!;
        const hud = [...document.querySelectorAll('#hull i,#lv-stars,#ammo,#xp,#wave-name,#wave .bar,#tools button,#heavy')].map((e) => ({ id: e.id || e.parentElement!.id, b: e.getBoundingClientRect() })).filter((h) => h.b.width > 0);
        const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const out: string[] = [];
        for (const [i, h] of hud.entries()) {
          for (const k of hud.slice(i + 1)) if (h.id !== k.id && hit(h.b, k.b)) out.push(`${h.id}/${k.id}`);
          if (h.b.left < 0 || h.b.right > innerWidth || h.b.top < 0) out.push(`${h.id} 出界`);
        }
        const on = c.classList.contains('show');
        if (on) {
          const range = document.createRange();
          range.selectNodeContents(c);
          const b = range.getBoundingClientRect();
          for (const h of hud) if (hit(b, h.b)) out.push(`提示/${h.id}`);
          const g = (window as G).__recoil;
          const q = g.renderer.toScreen(g.world.player.x, g.world.player.y);
          if (q.x > b.left && q.x < b.right && q.y > b.top && q.y < b.bottom) out.push('提示/船');
        }
        return { on, out };
      });
      if (r.on) shown++;
      bad.push(...r.out.map((x) => `第 ${n} 關 ${x}`));
    }
    check(`關卡裡的資訊和提示互不遮擋 ${tag}`, bad.length === 0 && shown >= 4, { 看到提示的關卡: shown, bad });
    await p.close();
  }));
}

async function settings(): Promise<void> {
  const p = await open(DESKTOP, 'debug&seed=7', withData(PLAYED));
  await p.click('#to-settings');
  const sound = () => p.evaluate(() => { const s = (window as G).__recoil.sound; return { 音樂: s.music?.want ?? null, 音量: s.music?.level.gain.value as number, 音效: s.vol?.gain.value as number }; });
  await p.waitForTimeout(300);
  const a = await sound();
  check('設定畫面放著標題音樂', a.音樂 === 'title' && a.音量 > 0.1 && a.音效 > 0.1, a);
  await p.locator('#set-musicVolume').focus();
  await p.keyboard.press('Home');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(400);
  const b = await sound();
  check('鍵盤調音量，馬上變小聲', b.音量 < a.音量 * 0.2 && (await p.inputValue('#set-musicVolume')) === '5', b);
  await p.click('#set-sfx');
  await p.click('#set-shake');
  await p.waitForTimeout(300);
  const c = await sound();
  check('關掉音效，音樂照放', c.音效 < 0.01 && c.音樂 === 'title', c);
  await p.reload();
  await p.click('#to-settings');
  const kept = await p.evaluate(() => [...document.querySelectorAll('.switch')].map((x) => x.getAttribute('aria-checked')).join());
  check('重新開啟後設定都記得', kept === 'true,false,false,false' && (await p.inputValue('#set-musicVolume')) === '5', kept);
  check('沒有震動功能的裝置講清楚，而且不能開', (await p.textContent('#set-haptics-n'))!.includes('不支援震動') && (await p.getAttribute('#set-haptics', 'aria-disabled')) === 'true');
  await p.click('#set-music');
  await p.waitForTimeout(500);
  check('關掉音樂就停', (await sound()).音樂 === null);
  await p.keyboard.press('Escape');
  await p.keyboard.press('m');
  check('M 鍵和靜音鈕同步', (await p.getAttribute('#mute', 'aria-pressed')) === 'false');
  await p.keyboard.press('m');
  check('再按一次全部靜音', (await p.getAttribute('#mute', 'aria-pressed')) === 'true');

  // 遊戲中打開設定
  await p.click('#start');
  await p.waitForTimeout(300);
  await p.evaluate(() => { const g = (window as G).__recoil; g.fx.consume([{ type: 'hurt', x: 300, y: 300, hp: 2 }, { type: 'heavy', x: 300, y: 300, aim: 0, power: 1 }]); });
  const quiet = await p.evaluate(() => (window as G).__recoil.fx.shake);
  check('關掉畫面震動就不會晃', quiet === 0, quiet);
  await p.keyboard.press('Escape');
  const t = (await state(p)).t;
  await p.click('#p-settings');
  check('遊戲中的設定沒有備份區', await p.isHidden('#set-backup'));
  await p.click('#set-shake');
  await p.keyboard.press('Escape');
  check('關掉設定回到暫停，時間沒有前進', (await state(p)).phase === 'paused' && (await state(p)).t === t);
  await p.click('#resume');
  await p.evaluate(() => { const g = (window as G).__recoil; g.fx.consume([{ type: 'hurt', x: 300, y: 300, hp: 2 }]); });
  check('打開畫面震動馬上有效', (await p.evaluate(() => (window as G).__recoil.fx.shake)) > 0);
  await p.close();

  // 舊版的靜音設定沿用
  const o = await open({ ...DESKTOP, isNew: true }, 'debug', () => { localStorage.setItem('recoil.best', '100'); localStorage.setItem('recoil.muted', '1'); });
  await o.click('#to-settings');
  check('舊版按過靜音的人，音樂和音效都是關的', (await o.getAttribute('#set-music', 'aria-checked')) === 'false' && (await o.getAttribute('#set-sfx', 'aria-checked')) === 'false' && (await o.evaluate(() => (window as G).__recoil.sound.ctx)) === null);
  await o.close();

  // 震動
  const m = await open(PORTRAIT, 'debug&seed=7', withData(PLAYED, 'window.buzz = []; navigator.vibrate = (x) => { x && window.buzz.push([x].flat()); return true; };'));
  const buzz = () => m.evaluate(() => (window as G).buzz.splice(0) as number[][]);
  await m.tap('#start');
  await buzz();
  await m.waitForTimeout(400);
  const emit = (type: string) => m.evaluate((x) => { const g = (window as G).__recoil; g.world.enemies.length = 0; const w = g.world; if (x === 'hurt') { w.player.invuln = 0; w.zones.push({ x: w.player.x, y: w.player.y, r: 200, t: 0.02, dur: 1 }); } }, type);
  const cdp = await m.context().newCDPSession(m);
  const touch = (type: string, pts: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts });
  await touch('touchStart', [{ x: 150, y: 600, id: 1 }]);
  await touch('touchMove', [{ x: 150, y: 540, id: 1 }]);
  await m.waitForTimeout(900);
  await touch('touchEnd', [{ x: 150, y: 540, id: 1 }]);
  const shots = await buzz();
  await emit('hurt');
  await m.waitForFunction(() => (window as G).__recoil.world.player.hp < 4);
  await m.waitForTimeout(100);
  const hurt = await buzz();
  check('受傷會震，平常開槍不震', shots.length === 0 && hurt.length === 1, { 開槍: shots, 受傷: hurt });
  // 護送關：敵彈真的打中貨艙
  await m.evaluate(() => {
    localStorage.setItem('keep', localStorage.getItem('recoil.data')!);
    const all = JSON.parse(localStorage.getItem('recoil.data')!);
    all.levels['w1-7'] = { stars: [true, false, false], bestTime: 9, tries: 1 };
    localStorage.setItem('recoil.data', JSON.stringify(all));
  });
  await m.reload();
  await m.evaluate(() => { const g = (window as G).__recoil; g.startLevel('w1-8'); });
  await phaseIs(m, 'playing');
  await buzz();
  await m.waitForTimeout(400);
  await m.evaluate(() => { const w = (window as G).__recoil.world; const q = w.course.cargo; w.enemyShots.push({ x: q.x, y: q.y, px: q.x, py: q.y, vx: 0, vy: 0, r: 7, dead: false, age: 1 }); });
  await m.waitForFunction(() => (window as G).__recoil.status.cargo.hp === 5);
  await m.waitForTimeout(80);
  const crate = await buzz();
  check('貨艙受傷會震，和自己受傷的震法不同', crate.length === 1 && crate[0]!.length === 3, crate);
  await m.evaluate(() => localStorage.setItem('recoil.data', localStorage.getItem('keep')!));
  await m.reload();
  await m.tap('#start');
  await phaseIs(m, 'playing');
  await m.waitForTimeout(400);
  await m.tap('#pause');
  await m.tap('#p-settings');
  check('支援的手機說明什麼時候會震', (await m.textContent('#set-haptics-n'))!.includes('受傷'));
  await m.tap('#set-haptics');
  await m.tap('#set-back');
  await m.tap('#resume');
  await buzz();
  await m.waitForTimeout(1200);
  await emit('hurt');
  await m.waitForFunction(() => (window as G).__recoil.world.player.hp < 3);
  await m.waitForTimeout(100);
  check('關掉之後不震', (await buzz()).length === 0);
  await m.close();
  const i = await open({ ...PORTRAIT, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }, 'debug', () => Object.defineProperty(navigator, 'vibrate', { value: undefined }));
  await i.tap('#to-settings');
  check('iPhone 清楚寫不支援', (await i.textContent('#set-haptics-n'))!.includes('iPhone') && (await i.getAttribute('#set-haptics', 'aria-checked')) === 'false', await i.textContent('#set-haptics-n'));
  await i.close();
}

async function backup(): Promise<void> {
  const p = await open({ ...DESKTOP, permissions: ['clipboard-read', 'clipboard-write'] }, 'debug', withData(PLAYED));
  await p.click('#to-settings');
  await p.click('#set-copy');
  await p.waitForFunction(() => document.getElementById('set-status')!.textContent !== '');
  const code = await p.evaluate(() => navigator.clipboard.readText());
  check('一鍵複製備份碼', code.startsWith('RECOIL1-') && (await p.textContent('#set-status'))!.includes('已複製'), { 長度: code.length });
  await p.close();

  // 換一台：手機上已經有一些進度
  const other = { version: 2, games: 3, best: { 3: 700 }, wave: 2, levels: { 'w1-1': { stars: [true, false, false], bestTime: 15, tries: 1 } } };
  const m = await open(PORTRAIT, 'debug', withData(other));
  const raw = () => m.evaluate(() => localStorage.getItem('recoil.data'));
  const before = await raw();
  await m.tap('#to-settings');
  const flip = code.slice(0, 40) + (code[40] === 'A' ? 'B' : 'A') + code.slice(41);
  for (const [name, bad] of [['空白', '  '], ['不是備份碼', '哈囉'], ['少貼一段', code.slice(0, -9)], ['錯一個字', flip]] as const) {
    await m.tap('#set-paste');
    await m.fill('#set-code', bad);
    await m.tap('#set-check');
    const say = (await m.textContent('#set-status'))!;
    check(`${name}：說明原因，進度沒動`, say.includes('沒有改動') && (await m.isHidden('.set-confirm')) && (await raw()) === before, say);
  }
  await m.fill('#set-code', ` ${code.slice(0, 30)}\n${code.slice(30)} `);
  await m.tap('#set-check');
  check('貼上時夾到空白和換行也認得，先要求確認', (await m.isVisible('.set-confirm')) && (await raw()) === before && (await m.textContent('#set-compare'))!.includes('98,760'));
  await m.tap('#set-cancel');
  check('反悔就不動', (await raw()) === before && (await m.isHidden('.set-confirm')));
  await m.tap('#set-paste');
  await m.fill('#set-code', code);
  await m.tap('#set-check');
  await m.tap('#set-restore');
  const s = await saved(m);
  check('確定後整份還原，金幣和圖鑑也在', s.best[2] === 98760 && s.levels['w1-1'].bestTime === 9.4 && s.coins === 7 && s.codex[0] === 'seeker' && s.games === 40, await m.textContent('#set-status'));
  await m.tap('#set-back');
  check('開始畫面馬上是還原後的進度', (await m.textContent('#to-map'))!.includes('第 5 關'));
  await m.close();

  // 剪貼簿不能用：把碼顯示出來
  const n = await open(PORTRAIT, 'debug', withData(PLAYED, "Object.defineProperty(navigator, 'clipboard', { value: undefined }); document.execCommand = () => false;"));
  await n.tap('#to-settings');
  await n.tap('#set-copy');
  await n.waitForFunction(() => (document.getElementById('set-code') as HTMLTextAreaElement).value !== '');
  check('不能複製時顯示出來自己選', (await n.inputValue('#set-code')) === code && (await n.isVisible('#set-code')));
  await n.close();
}

await { first, levels, 'levels-look': levelsLook, settings, backup }[part as 'first']();
await finish();

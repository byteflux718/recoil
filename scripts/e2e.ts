// 用真的瀏覽器玩打包後的單一檔案（用真實滑鼠和觸控輸入，狀態從 #debug 讀）。
// 用法：npm run e2e -- <desktop|mobile|boss|perf|daily|share|ships|full|hints|feel|first|levels|levels-look|settings|backup|campaign|levels-fit|trial>，截圖存到 artifacts/。
import { cardLayout, check, endWave, finish, open, phaseIs, saved, shot, shotLog, state, unwatchShots, watchShots } from './browser.ts';

const part = process.argv[2] ?? 'desktop';
if (['daily', 'share', 'ships', 'full', 'hints', 'feel'].includes(part)) await import('./e2e-v3.ts');
else if (['first', 'levels', 'levels-look', 'settings', 'backup'].includes(part)) await import('./e2e-levels.ts');
else if (['campaign', 'levels-fit', 'trial'].includes(part)) await import('./e2e-campaign.ts');
else if (part === 'desktop') {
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
    if (!snapped && s.t > 9 && s.enemies >= 4) {
      await shot(p, 'desktop-play');
      snapped = true;
    }
    if (s.phase === 'picking') break;
    await p.waitForTimeout(35);
  }
  check('能擊殺得分', s.kills > 0 && s.score > 0, { kills: s.kills, score: s.score, t: s.t });

  // 按著開火時出卡：放開不會誤選，之後才能點
  await phaseIs(p, 'picking', 30000);
  const card = p.locator('.card').nth(1);
  const box = (await card.boundingBox())!;
  await p.mouse.move(box.x + 60, box.y + 60);
  await p.mouse.up();
  await p.mouse.down();
  await p.mouse.up();
  await p.waitForTimeout(100);
  check('剛出卡時放開和連點都不會誤選', (await state(p)).phase === 'picking');
  await p.waitForTimeout(700);
  await shot(p, 'desktop-pick');
  const lay = await cardLayout(p);
  check('桌面選卡文字沒被切到', lay.ok && lay.min >= 16, lay);
  const want = (await state(p)).offer[1];
  await p.mouse.down();
  await p.mouse.up();
  await p.waitForTimeout(80);
  s = await state(p);
  // 經驗值升級時卡片會在波次中途出現，不一定進到第二波
  const grows = await p.evaluate(() => Boolean((window as any).__recoil.world.growth));
  check('滑鼠選卡並立刻接著打', s.phase === 'playing' && s.picked[0] === want && (grows || s.wave === 2), s.picked);

  await p.mouse.down();
  await endWave(p);
  await phaseIs(p, 'picking');
  const third = (await state(p)).offer[2];
  await p.waitForSelector('#cards.armed');
  await watchShots(p);
  await p.keyboard.press('3');
  // 左鍵從選卡前就一直按著，這裡完全不再碰滑鼠：要自己連開四槍，而且真的把船推動
  await p.waitForFunction(() => (window as any).log.shots.length >= 4, undefined, { timeout: 15000 }).catch(() => {});
  s = await state(p);
  const held = await shotLog(p);
  await unwatchShots(p);
  const gaps = held.shots.slice(1).map((t, i) => t - held.shots[i]!);
  check('鍵盤 3 選卡，按著的連射不中斷', s.phase === 'playing' && s.picked[1] === third && held.shots.length >= 4 && Math.max(...gaps) < held.interval * 1.5 && held.peak > 60, { 強化: s.picked, 槍數: held.shots.length, 最長間隔: Math.max(...gaps).toFixed(3), 最高速度: Math.round(held.peak) });
  check('畫面上看得到兩個強化', (await p.locator('#build .chip').count()) === new Set(s.picked).size);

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
  const best = (await saved(p)).best[3];
  check('會死亡並結算，最高分有存', s.hp === 0 && best === s.score, { t: s.t, best });

  await p.keyboard.press('r');
  await p.waitForTimeout(100);
  s = await state(p);
  check('按一鍵立刻重來，狀態乾淨', s.phase === 'playing' && s.score === 0 && s.hp === 4 && s.kills === 0 && s.t < 0.3 && s.wave === 1 && s.picked.length === 0);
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
    if (!snapped && s.t > 5 && s.enemies >= 1) {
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
  await endWave(p);
  await phaseIs(p, 'picking');
  await touch('touchEnd', [{ ...o, id: 1 }]);
  await p.waitForTimeout(700);
  await shot(p, 'landscape-pick');
  let lay = await cardLayout(p);
  check('橫向選卡文字沒被切到', lay.ok && lay.min >= 16, lay);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  await shot(p, 'portrait-pick');
  lay = await cardLayout(p);
  check('直向選卡文字沒被切到', lay.ok && lay.min >= 16, lay);
  const want = (await state(p)).offer[0];
  await p.tap('.card');
  await p.waitForTimeout(100);
  const after = await state(p);
  check('觸控選卡', after.phase === 'playing' && after.picked[0] === want, after.picked);
  await p.setViewportSize({ width: 844, height: 390 });
  check('觸控能擊殺得分', s.kills > 0, { kills: s.kills, t: s.t });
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
} else if (part === 'boss') {
  // 桌面：選三張卡走到第四波，用滑鼠真的把頭目打倒
  const p = await open({ viewport: { width: 1440, height: 900 } });
  await p.click('#start');
  for (let i = 0; i < 3; i++) {
    await endWave(p);
    await phaseIs(p, 'picking');
    await p.waitForTimeout(350);
    await p.keyboard.press('1');
  }
  await p.waitForFunction(() => (window as any).__recoil.world.boss);
  await p.waitForTimeout(1300);
  await shot(p, 'desktop-boss-intro');
  // 模擬滑鼠反應慢，所以讓它多撐一會兒；頭目血量不改
  await p.evaluate(() => { const w = (window as any).__recoil.world; w.player.hp = 60; });
  await p.mouse.move(700, 300);
  await p.mouse.down();
  const seen = new Set<string>();
  const t0 = Date.now();
  let s = await state(p);
  while (s.boss && Date.now() - t0 < 75000) {
    // 離太遠就停火讓它吸回來，太近就朝它開槍退開；靠牆時往牆開槍
    const edge = Math.min(s.ship.x, s.ship.y, 1440 - s.ship.x, 900 - s.ship.y);
    if (edge < 110) await p.mouse.move(s.ship.x + (s.ship.x - 720) * 2, s.ship.y + (s.ship.y - 450) * 2);
    else await p.mouse.move(s.boss.x, s.boss.y);
    const key = s.boss.mode + (s.boss.rage ? '-rage' : '');
    if (!seen.has(key) && s.boss.mode !== 'rest' && s.boss.mode !== 'intro') {
      seen.add(key);
      await p.waitForTimeout(s.boss.mode === 'inhale' ? 900 : 450);
      await shot(p, `desktop-boss-${key}`);
    }
    await p.waitForTimeout(30);
    s = await state(p);
  }
  await p.waitForTimeout(250);
  await shot(p, 'desktop-boss-down');
  check('用滑鼠打倒頭目', s.bossesDown === 1, { 秒: Math.round((Date.now() - t0) / 1000), 招式: [...seen] });
  await p.mouse.up();
  await phaseIs(p, 'picking');
  await p.waitForTimeout(350);
  await p.keyboard.press('2');
  await p.waitForTimeout(200);
  s = await state(p);
  check('打贏後繼續到第五波', s.phase === 'playing' && s.wave === 5);
  await p.evaluate(() => ((window as any).__recoil.world.player.hp = 1));
  await phaseIs(p, 'results');
  await p.waitForTimeout(500);
  await shot(p, 'desktop-results-boss');
  check('結算有波數、強化和頭目', (await p.textContent('#r-boss')) === '擊破 1' && (await p.textContent('#r-wave'))!.includes('5') && (await p.locator('#r-build .chip').count()) > 0);
  await p.close();
  // 手機兩個方向的頭目戰
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await m.tap('#start');
  await m.evaluate(() => { const w = (window as any).__recoil.world; w.wave = 3; });
  await endWave(m);
  await phaseIs(m, 'picking');
  await m.waitForTimeout(600);
  await m.tap('.card');
  await m.waitForFunction(() => (window as any).__recoil.world.boss?.boss.mode === 'inhale', null, { timeout: 20000 });
  await m.waitForTimeout(700);
  await shot(m, 'portrait-boss');
  await m.setViewportSize({ width: 844, height: 390 });
  await m.waitForTimeout(400);
  await shot(m, 'landscape-boss');
} else {
  // localStorage 壞掉
  const b = await open({ viewport: { width: 1280, height: 720 } }, 'debug', () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  // 不能存檔就分不出是不是第一次來，會直接進第 1 關
  check('localStorage 不能用時直接進第 1 關', (await state(b)).phase === 'playing');
  await b.keyboard.press('Escape');
  await b.click('#p-leave');
  await b.click('#map .to-title');
  await b.click('#start');
  await phaseIs(b, 'results', 60000);
  await b.waitForTimeout(500);
  await b.keyboard.press('Space');
  await b.waitForTimeout(100);
  check('localStorage 不能用時仍可玩完並重來', (await state(b)).phase === 'playing');
  await b.close();
  const old = await open({ viewport: { width: 1280, height: 720 } }, 'debug', () => localStorage.setItem('recoil.best', '12345'));
  check('讀得到第一版的最高分', (await old.textContent('#title-best'))!.includes('12,345'));
  await old.close();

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
    const { Sound, settings } = (window as any).__recoil;
    const at = { x: 0, y: 0, aim: 0, angle: 0, power: 1, radius: 1, nx: 1, ny: 0, speed: 600, hp: 1 };
    const kill = { ...at, type: 'kill', kind: 'splitter', combo: 12, mult: 4, score: 1, heavy: true };
    const sets: Record<string, object[]> = {
      連射: [{ ...at, type: 'shot' }], 重錘: [{ ...at, type: 'shot', power: 5.3 }], 火舌: [{ ...at, type: 'shot', power: 0.56 }], 過熱: [{ ...at, type: 'overheat' }], 蓄滿: [{ ...at, type: 'windFull' }], 擊殺: [kill], 重擊: [{ ...at, type: 'heavy' }], 死亡: [{ ...at, type: 'death' }], 頭目登場: [{ ...at, type: 'bossIntro' }], 擊破: [{ ...at, type: 'bossDown' }], 爆炸: [{ ...at, type: 'blast' }], 出卡: [{ ...at, type: 'waveClear' }],
      全部同時: ['shot', 'heavy', 'hurt', 'death', 'dash', 'enemyShot', 'wall', 'blast', 'bossRing'].map((type) => ({ ...at, type })).concat(kill as any),
    };
    const out: Record<string, number> = {};
    // 雜訊取樣是隨機的，最吵的情況多算幾次取最大
    const all = Object.entries(sets);
    for (let i = 0; i < 24; i++) all.push(['全部同時', sets.全部同時!]);
    for (const [name, ev] of all) {
      const ctx = new OfflineAudioContext(1, 44100 * 2, 44100);
      const s = new Sound({ ...settings, music: false, sfx: true, sfxVolume: 1 });
      s.attach(ctx);
      // 讓壓縮器先穩定下來再發聲，和實際遊玩一致
      void ctx.suspend(0.5).then(() => { s.consume(ev); return ctx.resume(); });
      const d = (await ctx.startRendering()).getChannelData(0);
      out[name] = Math.max(out[name] ?? 0, +d.reduce((m, v) => Math.max(m, Math.abs(v)), 0).toFixed(2));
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
    await p.mouse.move(opts.viewport.width * 0.8, opts.viewport.height * 0.3);
    await p.mouse.down();
    const load = await p.evaluate(async () => {
      const g = (window as any).__recoil;
      const w = g.world;
      w.player.hp = 1e9;
      await new Promise((r) => setTimeout(r, 2500));
      const gaps = g.frames.slice(-100).map((x: any) => x.gap).sort((a: number, b: number) => a - b);
      // 頭目戰加上會製造最多東西的強化組合
      const lv = { scatter: 2, ricochet: 2, tail: 1, trail: 2, mine: 2, seek: 2 };
      Object.assign(w.upgrades, lv);
      w.gun = g.loadout(w.upgrades);
      w.wave = 4;
      w.waveNew = true;
      while (!w.boss) await new Promise((r) => setTimeout(r, 30));
      w.boss.hp = w.boss.boss.maxHp = 1e9;
      w.boss.boss.rage = true;
      w.t = 120;
      while (w.enemies.length === 0) await new Promise((r) => setTimeout(r, 50));
      const proto = { ...structuredClone(w.enemies.find((e: any) => !e.boss)), boss: null };
      const kinds = ['seeker', 'gunner', 'splitter', 'mini'];
      let peak = 0;
      let shots = 0;
      const timer = setInterval(() => {
        while (w.enemies.length < 37) {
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
        shots = Math.max(shots, w.shots.length);
        peak = Math.max(peak, g.fx.particleCount());
      }, 60);
      await new Promise((r) => setTimeout(r, 1500));
      g.frames.length = 0;
      await new Promise((r) => setTimeout(r, 5000));
      clearInterval(timer);
      const q = (k: string, f: number) => +g.frames.map((x: any) => x[k]).sort((a: number, b: number) => a - b)[Math.floor(f * (g.frames.length - 1))].toFixed(2);
      return {
        n: g.frames.length, 剛開局畫面間隔中位: +gaps[Math.floor(gaps.length / 2)].toFixed(1), 粒子: peak, 敵人: w.enemies.length, 敵彈: w.enemyShots.length, 自己的子彈: shots, 火焰: w.flames.length, 模擬中位: q('sim', 0.5), 模擬95: q('sim', 0.95),
        繪圖指令中位: q('draw', 0.5), 繪圖指令95: q('draw', 0.95), 畫面間隔中位: q('gap', 0.5), 畫面間隔95: q('gap', 0.95),
      };
    });
    console.log(`量測  ${name}（毫秒）`, JSON.stringify(load));
    await shot(p, `stress-${opts.viewport.width}`);
    await p.close();
  }
}
await finish();

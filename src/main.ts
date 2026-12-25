import './style.css';
import { Sound } from './app/audio.ts';
import { Demo, type Rect } from './app/demo.ts';
import { buildHtml, cardsHtml } from './app/cards.ts';
import { Controls } from './app/input.ts';
import { SHIP_TEXT, shipsHtml } from './app/hangar.ts';
import { currentStreak, finishDaily, startDaily, unlocked, unlockedShips, type Progress } from './app/progress.ts';
import type { RunSummary } from './app/scorecard.ts';
import { ShareCard, type ShareResult } from './app/share.ts';
import { load, loadBest, loadProgress, save, saveProgress } from './app/storage.ts';
import { Effects } from './render/effects.ts';
import { hullSvg } from './render/hulls.ts';
import { Renderer } from './render/renderer.ts';
import { COMBO, STEP } from './sim/config.ts';
import { createDailyWorld, DAILY_ARENA, dayAt, dayShip, dayText, FIRST_DAY, msToNextDay, readDayLink } from './sim/daily.ts';
import { clamp, multiplier } from './sim/rules.ts';
import { SHIP_IDS, type ShipId } from './sim/ships.ts';
import type { World } from './sim/types.ts';
import { loadout } from './sim/upgrades.ts';
import { choose, waveLength } from './sim/waves.ts';
import { createWorld, resizeWorld, step } from './sim/world.ts';

type Phase = 'title' | 'daily' | 'ships' | 'share' | 'playing' | 'picking' | 'paused' | 'dying' | 'results';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  canvas: $<HTMLCanvasElement>('game'), hud: $('hud'), score: $('score'), hull: $('hull'), combo: $('combo'),
  mult: $('mult'), comboN: $('combo-n'), comboBar: $('combo-bar'), coach: $('coach'), stick: $('stick'),
  heavy: $('heavy'), mute: $('mute'), pause: $('pause'), start: $('start'), resume: $('resume'),
  restart: $('restart'), again: $('again'), logo: $('logo'), stage: $('stage'), titleBest: $('title-best'),
  rScore: $('r-score'), rRecord: $('r-record'), rBest: $('r-best'), rCombo: $('r-combo'), rTime: $('r-time'), rWave: $('r-wave'), rBoss: $('r-boss'), rBuild: $('r-build'),
  build: $('build'), wave: $('wave'), waveName: $('wave-name'), waveBar: $('wave-bar'), banner: $('banner'),
  toDaily: $('to-daily'), toShips: $('to-ships'), shipList: $('ship-list'),
  dDate: $('d-date'), dNote: $('d-note'), dShip: $('d-ship'), dBest: $('d-best'), dTries: $('d-tries'), dStreak: $('d-streak'),
  dInfo: $('d-info'), dStart: $('d-start'), dToday: $('d-today'), dLeft: $('d-left'),
  rTitle: $('results-h'), rBestLabel: $('r-best-label'), rUnlock: $('r-unlock'), toShare: $('to-share'),
  sImg: $<HTMLImageElement>('s-img'), sShare: $('s-share'), sSave: $('s-save'), sStatus: $('s-status'), sText: $<HTMLTextAreaElement>('s-text'), sBack: $('s-back'),
  pick: $('pick'), pickH: $('pick-h'), cards: $('cards'),
};
const params = new URLSearchParams(location.hash.slice(1));

const renderer = new Renderer(el.canvas);
const fx = new Effects();
const sound = new Sound(load('muted') === '1');
const controls = new Controls(el.canvas, el.heavy, () => document.body.classList.toggle('touch', controls.touch));
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const fmt = new Intl.NumberFormat('zh-TW');

let phase: Phase = 'title';
let world: World;
let demo: Demo | null = null;
let best = loadBest();
let progress = loadProgress();
/** 正在玩的每日挑戰；onTime 是開始時就在當天，跨過換日仍算那一天。一般模式是 null */
let run: { day: number; onTime: boolean } | null = null;
/** 每日挑戰畫面顯示的日子 */
let day = 0;
/** 這局新解鎖的船 */
let fresh: ShipId[] = [];
let summary: RunSummary | null = null;
let card: ShareCard | null = null;
const today = () => dayAt(Date.now());
let acc = 0;
let lastFrame = 0;
/** 目前階段開始後經過的真實秒數 */
let phaseT = 0;
let logoKick = 0;
let slowFrames = 0;
/** 擊破頭目後的慢動作剩餘秒數 */
let slow = 0;
let bannerT = 0;

// ---------- 階段切換 ----------

function setPhase(p: Phase): void {
  phase = p;
  phaseT = 0;
  document.body.dataset.phase = p;
  // 隱藏的按鈕若還留著焦點，空白鍵會按到它
  (document.activeElement as HTMLElement | null)?.blur();
}

/** 改進度前先重讀，另一個分頁存的才不會被蓋掉。回傳新解鎖的船。 */
function record(change: (p: Progress) => void): ShipId[] {
  const before = unlockedShips(progress);
  progress = loadProgress();
  change(progress);
  saveProgress(progress);
  const got = unlockedShips(progress).filter((id) => !before.includes(id));
  fresh.push(...got);
  return got;
}
const unlockText = (ids: ShipId[]) => (ids.length ? `解鎖新飛船：${ids.map((id) => SHIP_TEXT[id].name).join('、')}` : '');

function showTitle(): void {
  setPhase('title');
  run = null;
  renderer.arena = null;
  layout();
  el.toShips.innerHTML = `${hullSvg(progress.ship)}換船`;
  el.titleBest.textContent = best > 0 ? `最高分 ${fmt.format(best)}` : '';
  demo = new Demo(renderer.worldW, renderer.worldH, stageRect(), progress.ship);
  world = demo.world;
  fx.reset(world.w, world.h);
}

/** 每日挑戰、選船都疊在開始畫面的示範上 */
function openOver(p: Phase): void {
  if (!demo) showTitle();
  setPhase(p);
}

function openShips(): void {
  openOver('ships');
  el.shipList.innerHTML = shipsHtml(progress);
}

function chooseShip(id: ShipId): void {
  if (phase !== 'ships' || !unlocked(progress, id)) return;
  record((p) => (p.ship = id));
  sound.unlock();
  sound.ui();
  showTitle();
}

function openDaily(which: number, note = ''): void {
  openOver('daily');
  day = which;
  const past = day !== today();
  const r = progress.days[dayText(day)];
  const ship = dayShip(day);
  el.dDate.textContent = dayText(day);
  el.dNote.textContent = past ? '這天已經過了。還是可以玩，但不算進連續天數。' : note;
  el.dShip.innerHTML = `${hullSvg(ship)}<span><b>${SHIP_TEXT[ship].name}</b>${SHIP_TEXT[ship].how}</span>`;
  el.dBest.textContent = r?.best ? fmt.format(r.best) : '–';
  el.dTries.textContent = String(r?.tries ?? 0);
  el.dStreak.textContent = String(currentStreak(progress, today()));
  el.dInfo.textContent = `第 ${day - FIRST_DAY + 1} 期。同一天大家的飛船、場地、出怪順序和抽卡規則都一樣，可以重複挑戰。${r?.old ? `飛船調整前的最佳是 ${fmt.format(r.old)} 分，手感不同，不能直接比。` : ''}`;
  el.dToday.hidden = !past;
  shownLeft = '';
  updateCountdown();
}

let shownLeft = '';
function updateCountdown(): void {
  const now = Date.now();
  // 開著畫面跨過換日：原本是今天的就換成新的一天
  if (el.dToday.hidden && day !== dayAt(now)) {
    openDaily(dayAt(now), '換日了，這是新的挑戰。');
    return;
  }
  const s = Math.ceil(msToNextDay(now) / 1000);
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  const text = `離下一次換日 ${two(s / 3600)}:${two((s / 60) % 60)}:${two(s % 60)}（UTC+8 午夜）`;
  if (text !== shownLeft) el.dLeft.textContent = shownLeft = text;
}

/** 網址帶 #daily=日期 時直接打開那天；看不懂的日期改開今天的 */
function openLink(): boolean {
  const link = readDayLink(new URLSearchParams(location.hash.slice(1)).get('daily'), today());
  if (link.status === 'none') return false;
  if (link.day !== null) openDaily(link.day);
  else openDaily(today(), link.status === 'future' ? '連結的那天還沒到，先玩今天的。' : '連結裡的日期無效，先玩今天的。');
  return true;
}

/** 重來一局：沿用目前的模式 */
function again(): void {
  if (!run) startGame();
  // 換日後「再來一局」改玩新的一天，不會不小心玩到不算數的
  else if (run.onTime && run.day !== today()) openDaily(today(), '換日了，這是新的挑戰。');
  else startGame(run.day);
}

/** 給日期就是每日挑戰，不給就是一般模式 */
function startGame(daily: number | null = null): void {
  demo = null;
  fresh = [];
  summary = card = null;
  const seed = params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 2 ** 32);
  run = daily === null ? null : { day: daily, onTime: daily === today() };
  renderer.arena = run ? DAILY_ARENA : null;
  layout();
  if (run) {
    world = createDailyWorld(run.day);
    record((p) => startDaily(p, run!.day));
  } else world = createWorld(seed, renderer.worldW, renderer.worldH, false, { ship: progress.ship });
  fx.reset(world.w, world.h);
  acc = 0;
  controls.release();
  shown.score = shown.hp = shown.maxHp = shown.combo = shown.picks = shown.wave = -1;
  slow = bannerT = 0;
  el.banner.classList.remove('show');
  planTips();
  sound.ice = world.ship === 'puck';
  setPhase('playing');
  sound.unlock();
  sound.ui();
  if (run) banner(`每日挑戰 ${dayText(run.day).slice(5).replace('-', '/')}`, `今天的飛船：${SHIP_TEXT[world.ship].name}`, 2);
}

function pauseGame(): void {
  if (phase !== 'playing') return;
  controls.release();
  // 放開按鍵不代表要開砲
  world.player.wind = 0;
  setPhase('paused');
  el.resume.focus({ preventScroll: true });
  sound.suspend();
}

function resumeGame(): void {
  if (phase !== 'paused') return;
  setPhase('playing');
  sound.unlock();
}

// ---------- 三選一 ----------

/** 卡片出現後多久才能選（秒）。滑鼠和觸控較久，因為玩家通常正按著開火 */
const ARM_KEY = 0.25;
const ARM_POINTER = 0.5;
let pressedCard = -1;

function openPick(): void {
  controls.dropHeavy();
  el.pickH.textContent = `撐過第 ${world.wave} 波，選一張強化`;
  el.cards.innerHTML = cardsHtml(world.offer!, world.upgrades, world.ship);
  el.cards.classList.remove('armed');
  pressedCard = -1;
  setPhase('picking');
}

function pick(i: number): void {
  if (phase !== 'picking' || !choose(world, i)) return;
  sound.ui();
  setPhase('playing');
}

const cardIndex = (e: Event) => Number((e.target as Element).closest<HTMLElement>('.card')?.dataset.i ?? -1);

// 必須是「卡片能選之後才按下」的那一次點擊；開火時按著的滑鼠放開不算
el.cards.addEventListener('pointerdown', (e) => {
  pressedCard = phaseT >= ARM_POINTER ? cardIndex(e) : -1;
});
el.cards.addEventListener('click', (e) => {
  const i = cardIndex(e);
  // detail 是 0 代表用鍵盤按下按鈕
  if (e.detail === 0 ? phaseT < ARM_KEY : i !== pressedCard) return;
  if (!controls.touch) controls.point(e.clientX, e.clientY);
  pick(i);
});
el.pick.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') controls.point(e.clientX, e.clientY);
});

function banner(title: string, sub = '', seconds = 1.3, boss = false): void {
  el.banner.children[0]!.textContent = title;
  el.banner.children[1]!.textContent = sub;
  el.banner.classList.toggle('boss', boss);
  el.banner.classList.add('show');
  bannerT = seconds;
}

let isRecord = false;
/** 死亡當下就存檔，之後馬上重來或關掉頁面也不會漏記 */
function settle(): void {
  save('plays', String((Number(load('plays')) || 0) + 1));
  record((p) => {
    p.plays[world.ship]++;
    if (run) isRecord = finishDaily(p, run.day, world.score, run.onTime);
  });
  if (!run) {
    isRecord = world.score > best;
    if (isRecord) save('best', String((best = world.score)));
  }
  const portrait = innerHeight > innerWidth;
  summary = {
    score: world.score, wave: world.wave, combo: world.maxCombo, bosses: world.bossesDown, upgrades: { ...world.upgrades },
    ship: world.ship, date: run ? dayText(run.day) : null,
    device: !controls.touch ? '電腦' : Math.min(innerWidth, innerHeight) >= 600 ? '平板' : portrait ? '手機直向' : '手機橫向',
  };
}

function showResults(): void {
  if (isRecord) sound.record();
  const rec = run && progress.days[dayText(run.day)];
  el.rTitle.textContent = run ? `每日挑戰 ${dayText(run.day)}` : '這局得分';
  el.rBestLabel.textContent = run ? `當天最佳（${rec?.tries ?? 1} 次）` : '最高分';
  el.rUnlock.textContent = fresh.length ? `${unlockText(fresh)}　去看看` : '';
  el.rScore.textContent = fmt.format(world.score);
  el.rRecord.textContent = isRecord ? (run ? '當天新紀錄！' : '新的最高分！') : '';
  el.rBest.textContent = fmt.format(rec ? rec.best : best);
  el.rCombo.textContent = String(world.maxCombo);
  const s = Math.floor(world.t);
  el.rTime.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  el.rWave.textContent = `第 ${world.wave} 波`;
  el.rBoss.textContent = world.bossesDown > 0 ? `擊破 ${world.bossesDown}` : world.boss ? '未擊破' : '沒遇到';
  el.rBuild.innerHTML = buildHtml(world.upgrades, true);
  setPhase('results');
}

// ---------- 分享 ----------

function openShare(): void {
  if (!summary || phase !== 'results') return;
  card ??= new ShareCard(summary);
  el.sImg.src = card.preview;
  el.sText.value = card.text;
  el.sText.classList.remove('need');
  el.sStatus.textContent = '';
  // 桌面的系統分享選單多半沒有聊天軟體，直接下載加複製比較實用
  el.sShare.hidden = !(controls.touch && card.canShare());
  el.sSave.className = el.sShare.hidden ? 'primary' : 'second';
  setPhase('share');
}

function shareDone(r: ShareResult): void {
  if (r === 'cancelled') return;
  el.sText.classList.toggle('need', r === 'copy-failed');
  el.sStatus.textContent = r === 'shared' ? '已分享' : r === 'copied' ? '圖片已下載，文字已複製' : '圖片已下載。這個瀏覽器不能自動複製，請自己複製下面的文字。';
}

el.toShare.addEventListener('click', openShare);
el.sShare.addEventListener('click', () => void card?.share().then(shareDone));
el.sSave.addEventListener('click', () => void card?.saveAndCopy().then(shareDone));
el.sBack.addEventListener('click', () => setPhase('results'));

// ---------- 版面 ----------

const probe = document.createElement('div');
probe.style.cssText =
  'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
document.body.append(probe);

function stageRect(): Rect {
  const r = el.stage.getBoundingClientRect();
  const a = renderer.toWorld(r.left, r.top);
  // 開始畫面隱藏時量不到，先用整個場地
  if (r.width === 0) return { x: 0, y: 0, w: renderer.worldW, h: renderer.worldH };
  return { x: a.x, y: a.y, w: r.width / renderer.scale, h: r.height / renderer.scale };
}

/** 依視窗和模式算出場地與縮放 */
function layout(): void {
  const c = getComputedStyle(probe);
  renderer.resize(innerWidth, innerHeight, devicePixelRatio || 1, {
    top: parseFloat(c.paddingTop) || 0, right: parseFloat(c.paddingRight) || 0,
    bottom: parseFloat(c.paddingBottom) || 0, left: parseFloat(c.paddingLeft) || 0,
  });
}

function resize(): void {
  layout();
  if (!world || (world.w === renderer.worldW && world.h === renderer.worldH)) return;
  resizeWorld(world, renderer.worldW, renderer.worldH);
  fx.trail = [];
  fx.grid.resize(world.w, world.h);
  demo?.setStage(stageRect());
}

// ---------- 介面更新 ----------

const shown = { score: -1, hp: -1, maxHp: -1, combo: -1, picks: -1, wave: -1 };

function updateHud(): void {
  const p = world.player;
  if (shown.score !== world.score) el.score.textContent = fmt.format((shown.score = world.score));
  if (shown.hp !== p.hp || shown.maxHp !== p.maxHp) {
    shown.hp = p.hp;
    shown.maxHp = p.maxHp;
    el.hull.replaceChildren(
      ...Array.from({ length: p.maxHp }, (_, i) => {
        const pip = document.createElement('i');
        if (i >= p.hp) pip.className = 'lost';
        return pip;
      }),
    );
    el.hull.classList.toggle('last', p.hp === 1);
  }
  if (shown.combo !== world.combo) {
    shown.combo = world.combo;
    el.combo.classList.toggle('live', world.combo > 1);
    if (world.combo > 0) {
      el.mult.textContent = `×${multiplier(world.combo)}`;
      el.comboN.textContent = `${world.combo} 連擊`;
    }
  }
  el.comboBar.style.transform = `scaleX(${clamp(world.comboT / COMBO.window, 0, 1)})`;
  if (shown.picks !== world.picked.length) {
    shown.picks = world.picked.length;
    el.build.innerHTML = buildHtml(world.upgrades);
  }
  const boss = world.boss;
  const wave = boss ? -2 : world.wave;
  if (shown.wave !== wave) {
    shown.wave = wave;
    el.waveName.textContent = boss ? '奇點' : `第 ${world.wave} 波`;
    el.wave.classList.toggle('boss', boss !== null);
  }
  let left = world.phase === 'fight' ? world.waveT / waveLength(world.wave) : 0;
  // 登場時血條從零充滿
  if (boss?.boss) left = boss.boss.mode === 'intro' ? 1 - boss.boss.t / boss.boss.dur : boss.hp / boss.boss.maxHp;
  el.waveBar.style.transform = `scaleX(${clamp(left, 0, 1)})`;
  // 船飛到資訊下面時讓開
  const at = renderer.toScreen(p.x, p.y);
  el.hud.classList.toggle('faded', at.y < 143 && at.x < 388);

  const heavyK = 1 - p.heavyCd / world.gun.heavyCd;
  el.heavy.style.setProperty('--k', heavyK.toFixed(3));
  el.heavy.classList.toggle('ready', heavyK >= 1);
  el.heavy.classList.toggle('down', p.charging);

  const s = controls.stick;
  el.stick.classList.toggle('show', s !== null);
  if (s) {
    el.stick.style.transform = `translate(${s.ox}px, ${s.oy}px)`;
    (el.stick.firstElementChild as HTMLElement).style.transform = `translate(${s.x - s.ox}px, ${s.y - s.oy}px)`;
  }
}

/** 前幾局在開頭依序提示操作：text 至少要看得到這麼久，from 是最早出現的時間 */
let tips: { text: string; from: number; left: number }[] = [];
function planTips(): void {
  const tip = (text: string, from: number, left = 4) => tips.push({ text, from, left });
  const novice = (Number(load('plays')) || 0) < 3;
  const { hint } = SHIP_TEXT[world.ship];
  tips = [];
  if (novice) tip(controls.touch ? '往敵人拖曳開火，船會往反方向飛' : '按住左鍵開火，船會往反方向飛', 0);
  if (hint && progress.plays[world.ship] < 2) tip(hint, 0);
  else if (novice && world.ship === 'comet') tip('輕點只推一小步，按住才會加速', 0);
  if (novice) tip(controls.touch ? '被包圍時：按住重擊鈕再放開' : '被包圍時：按住右鍵再放開', 11);
}

/** 提示要放的位置會不會蓋到船、敵人、即將出現的敵人或手指 */
function covers(r: DOMRect): boolean {
  const near = (x: number, y: number, pad: number) => x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  const at = (b: { x: number; y: number }, pad: number) => {
    const q = renderer.toScreen(b.x, b.y);
    return near(q.x, q.y, pad * renderer.scale);
  };
  const p = world.player;
  if (at(p, 46) || at({ x: p.x + p.vx * 0.3, y: p.y + p.vy * 0.3 }, 30)) return true;
  if (world.enemies.some((e) => at(e, e.r + 10)) || world.warnings.some((m) => at(m, 34)) || world.enemyShots.some((b) => at(b, 12))) return true;
  const s = controls.stick;
  return s !== null && near(s.ox, s.oy, 70);
}

let coachText = '';
function updateCoach(dt: number): void {
  while (tips[0] && tips[0].left <= 0) tips.shift();
  const tip = tips[0];
  let show = false;
  if (tip && phase === 'playing' && world.t >= tip.from && world.t < 28) {
    if (coachText !== tip.text) el.coach.textContent = coachText = tip.text;
    // 場地下方有空位（直向的每日挑戰）就放那裡，不然先放上面；都會擋到就先不顯示
    const spare = innerHeight - renderer.toScreen(renderer.worldW, renderer.worldH).y;
    const stay = el.coach.classList.contains('low');
    const order = spare > 56 ? [true, false] : el.coach.classList.contains('show') ? [stay, !stay] : [false, true];
    for (const low of order) {
      el.coach.classList.toggle('low', low);
      if (!low && bannerT > 0) continue;
      // 文字置中，只算文字真正佔到的範圍
      const range = document.createRange();
      range.selectNodeContents(el.coach);
      show = !covers(range.getBoundingClientRect());
      if (show) break;
    }
    if (show) tip.left -= dt;
  }
  el.coach.classList.toggle('show', show);
}

// ---------- 主迴圈 ----------

const frames: { gap: number; sim: number; draw: number }[] = [];

function timeScale(): number {
  if (slow > 0) return 0.3;
  if (phase === 'dying') return 0.3;
  // 開始和從暫停回來時緩緩加速，讓玩家有時間接手
  if (phase === 'playing') return clamp(0.25 + phaseT * 1.6, 0, 1);
  return 1;
}

function advance(dt: number): void {
  if (fx.hitstop > 0) {
    fx.hitstop -= dt;
    return;
  }
  acc += dt * timeScale();
  while (acc >= STEP) {
    acc -= STEP;
    const p = world.player;
    const input = demo ? demo.input(STEP) : controls.read(renderer.toScreen(p.x, p.y));
    if (!demo) input.aim = renderer.toWorldAngle(input.aim);
    step(world, input, STEP);
    if (!demo) controls.consumed();
    fx.consume(world.events);
    if (!demo) announce();
    if (!demo) sound.consume(world.events);
    else for (const e of world.events) if (e.type === 'shot') logoKick -= Math.cos(e.aim) * 9;
    if (world.over && phase === 'playing') {
      settle();
      setPhase('dying');
    }
    if (world.offer) {
      openPick();
      break;
    }
    if (fx.hitstop > 0) break;
  }
}

function announce(): void {
  for (const e of world.events) {
    const got = e.type === 'wave' && e.wave > progress.wave ? record((p) => (p.wave = Math.max(p.wave, e.wave)))
      : e.type === 'bossDown' ? record((p) => p.bosses++) : [];
    if (e.type === 'wave' && e.boss) banner('奇點接近中', '它會把你吸過去，朝它開槍就能退開', 2.6, true);
    else if (e.type === 'wave' && e.wave > 1) banner(`第 ${e.wave} 波`, unlockText(got), got.length ? 2.6 : 1.3);
    else if (e.type === 'bossDown') {
      banner('擊破奇點', unlockText(got), got.length ? 2.8 : 1.6, true);
      slow = 0.9;
    }
  }
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const gap = (now - lastFrame) / 1000;
  const dt = clamp(gap, 0, 0.1);
  lastFrame = now;
  phaseT += dt;
  if (phase === 'paused' && phaseT > 0.1) return;

  slow = Math.max(0, slow - dt);
  if (bannerT > 0 && phase === 'playing' && (bannerT -= dt) <= 0) el.banner.classList.remove('show');
  if (phase === 'picking' && phaseT >= ARM_POINTER) el.cards.classList.add('armed');

  const t0 = performance.now();
  if (phase !== 'paused' && phase !== 'results' && phase !== 'share' && phase !== 'picking') advance(dt);
  if (phase !== 'paused') fx.update(dt * (phase === 'dying' ? 0.55 : 1), world);
  const t1 = performance.now();

  const usesMouse = phase === 'playing' && !controls.touch && controls.mouse.seen;
  renderer.draw(world, fx, {
    alpha: clamp(acc / STEP, 0, 1),
    crosshair: usesMouse ? renderer.toWorld(controls.mouse.x, controls.mouse.y) : null,
    demo: demo !== null,
    time: now / 1000,
  });
  if (demo) {
    logoKick *= Math.exp(-9 * dt);
    el.logo.style.transform = motion.matches ? '' : `translateX(${logoKick.toFixed(2)}px)`;
  } else {
    updateHud();
    updateCoach(dt);
  }
  frames.push({ gap: gap * 1000, sim: t1 - t0, draw: performance.now() - t1 });
  if (frames.length > 600) frames.shift();

  if (phase === 'playing') {
    sound.pulse(world.t);
    adaptResolution(gap);
  }
  if (phase === 'daily') updateCountdown();
  if (phase === 'dying' && phaseT > 1.15) showResults();
}

/** 持續掉幀時降低解析度，手機上順暢比銳利重要 */
function adaptResolution(gap: number): void {
  slowFrames = gap > 0.022 && gap < 0.2 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
  if (slowFrames < 75 || Math.min(renderer.maxDpr, devicePixelRatio) <= 1) return;
  slowFrames = 0;
  renderer.maxDpr = Math.max(1, Math.min(renderer.maxDpr, devicePixelRatio) - 0.5);
  resize();
}

// ---------- 事件 ----------

function toggleMute(): void {
  sound.setMuted(!sound.muted);
  save('muted', sound.muted ? '1' : '0');
  syncMute();
  if (!sound.muted) {
    sound.unlock();
    sound.ui();
  }
}
function syncMute(): void {
  el.mute.setAttribute('aria-pressed', String(sound.muted));
}

el.start.addEventListener('click', () => startGame());
el.again.addEventListener('click', again);
el.restart.addEventListener('click', again);
el.toDaily.addEventListener('click', () => openDaily(today()));
el.dToday.addEventListener('click', () => openDaily(today()));
el.dStart.addEventListener('click', () => startGame(day));
el.toShips.addEventListener('click', openShips);
el.rUnlock.addEventListener('click', openShips);
el.shipList.addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('.ship-card')?.dataset.ship;
  if (id) chooseShip(id as ShipId);
});
for (const b of document.querySelectorAll('.to-title')) b.addEventListener('click', showTitle);
addEventListener('hashchange', () => {
  if (['title', 'daily', 'ships', 'results', 'share'].includes(phase)) openLink();
});
el.resume.addEventListener('click', resumeGame);
el.pause.addEventListener('click', pauseGame);
el.mute.addEventListener('click', () => {
  toggleMute();
  el.mute.blur();
});

addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
    if (e.code === 'Space') e.preventDefault();
    return;
  }
  const onButton = document.activeElement instanceof HTMLButtonElement;
  switch (e.code) {
    case 'Space':
    case 'Enter':
      if (phase === 'playing') {
        // 用 Tab 選到按鈕時讓按鈕正常運作
        if (onButton) return;
        if (e.code === 'Space') controls.pressHeavy('space');
        e.preventDefault();
      } else if (!onButton && phase === 'title') {
        e.preventDefault();
        startGame();
      } else if (!onButton && phase === 'daily' && phaseT > 0.25) {
        e.preventDefault();
        startGame(day);
      } else if (!onButton && phase === 'results' && phaseT > 0.35) {
        e.preventDefault();
        again();
      }
      break;
    case 'Digit1':
    case 'Digit2':
    case 'Digit3':
    case 'Digit4':
    case 'Numpad1':
    case 'Numpad2':
    case 'Numpad3':
    case 'Numpad4':
      if (phase === 'ships') chooseShip(SHIP_IDS[Number(e.code.at(-1)) - 1]!);
      else if (phaseT >= ARM_KEY) pick(Number(e.code.at(-1)) - 1);
      break;
    case 'KeyR':
      if (['playing', 'paused', 'dying', 'results'].includes(phase)) again();
      break;
    case 'KeyM':
      toggleMute();
      break;
    case 'Escape':
    case 'KeyP':
      if (phase === 'daily' || phase === 'ships') showTitle();
      else if (phase === 'share') setPhase('results');
      else if (phase === 'paused') resumeGame();
      else pauseGame();
      break;
  }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') controls.releaseHeavy('space');
});
addEventListener('blur', pauseGame);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseGame();
    sound.suspend();
  } else if (phase !== 'paused') sound.resume();
});
addEventListener('resize', resize);
// iOS 會忽略 touch-action 的雙指縮放
document.addEventListener('gesturestart', (e) => e.preventDefault());

const syncMotion = () => (fx.reduced = motion.matches);
motion.addEventListener('change', syncMotion);
syncMotion();
syncMute();
document.body.classList.toggle('touch', (controls.touch = matchMedia('(pointer: coarse)').matches));

showTitle();
openLink();
requestAnimationFrame((t) => {
  lastFrame = t;
  frame(t);
});

// 網址加 #debug 才有：自動測試用來讀狀態，一般遊玩不會出現
if (params.has('debug')) {
  Object.assign(window, {
    __recoil: { get world() { return world; }, get phase() { return phase; }, choose, loadout, frames, fx, renderer, sound, Sound },
  });
}

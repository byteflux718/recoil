import './style.css';
import { cheat, choose, createLevelWorld, growthOf, levelById, LEVELS, goalText, levelStatus, levelUnlocked, recordResult, step, unlockText as lockText, type Level, type LevelResult, type LevelStatus } from './app/campaign-data.ts';
import { briefHtml, canGoNext, currentLevel, hudStars, levelsOf, mapHtml, seconds, starsOf, verdictStars, WORLDS, worldTitle } from './app/campaign-ui.ts';
import { buildHtml, cardsHtml } from './app/cards.ts';
import { Demo, type Rect } from './app/demo.ts';
import { Haptics } from './app/haptics.ts';
import { Controls } from './app/input.ts';
import { levelLayout, type LevelLayout } from './app/level-layout.ts';
import { SHIP_TEXT, shipsHtml } from './app/hangar.ts';
import { encodeBackup } from './app/backup.ts';
import { bestBefore, bestNow, currentStreak, finishDaily, finishEndless, startDaily, UNLOCK, unlocked, unlockedShips, type BestByRules, type Progress } from './app/progress.ts';
import type { RunSummary } from './app/scorecard.ts';
import { SettingsScreen } from './app/settings-ui.ts';
import { isMuted, toggleMute } from './app/settings.ts';
import { ShareCard, type ShareResult } from './app/share.ts';
import { Sound } from './app/sound/sound.ts';
import { tensionOf } from './app/sound/tension.ts';
import { isNewPlayer, loadProgress, loadSettings, saveProgress, saveSettings } from './app/storage.ts';
import { phrase } from './app/text.ts';
import { Effects } from './render/effects.ts';
import { hullSvg } from './render/hulls.ts';
import { Renderer } from './render/renderer.ts';
import { COMBO, STEP } from './sim/config.ts';
import { createDailyWorld, DAILY_ARENA, dayAt, dayShip, dayText, FIRST_DAY, msToNextDay, readDayLink } from './sim/daily.ts';
import { clamp, multiplier } from './sim/rules.ts';
import { SHIP_IDS, type ShipId } from './sim/ships.ts';
import type { World } from './sim/types.ts';
import { loadout } from './sim/upgrades.ts';
import { waveLength } from './sim/waves.ts';
import { createWorld, resizeWorld } from './sim/world.ts';

type Phase = 'title' | 'map' | 'brief' | 'daily' | 'ships' | 'settings' | 'share' | 'playing' | 'picking' | 'paused' | 'dying' | 'results' | 'verdict';
/** 正在玩什麼。每日挑戰的 onTime 是開始時就在當天，跨過換日仍算那一天 */
type Run = { kind: 'endless' } | { kind: 'daily'; day: number; onTime: boolean } | { kind: 'level'; level: Level };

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
  pick: $('pick'), pickH: $('pick-h'), cards: $('cards'), rOld: $('r-old'), dOld: $('d-old'),
  toMap: $('to-map'), toSettings: $('to-settings'), map: $('map'), mapH: $('map-h'), mapStars: $('map-stars'), mapScroll: $('map-scroll'), mapPath: $('map-path'), mapNote: $('map-note'), mapPrev: $('map-prev'), mapNext: $('map-next'),
  brief: $('brief-body'), bStart: $('b-start'), bBack: $('b-back'), settings: $('settings'), setBack: $('set-back'), pSettings: $('p-settings'), pLeave: $('p-leave'), pBuild: $('p-build'),
  vLevel: $('v-level'), vTitle: $('v-h'), vWhy: $('v-why'), vStars: $('v-stars'), vTime: $('v-time'), vUnlock: $('v-unlock'), vMain: $('v-main'), vRetry: $('v-retry'), vMap: $('v-map'), vKeys: $('v-keys'),
  lvStars: $('lv-stars'), lvTime: $('lv-time'), ammo: $('ammo'), xp: $('xp'),
};
const params = new URLSearchParams(location.hash.slice(1));

const renderer = new Renderer(el.canvas);
const fx = new Effects();
const settings = loadSettings();
const sound = new Sound(settings);
const haptics = new Haptics(settings.haptics);
const controls = new Controls(el.canvas, el.heavy, () => {
  document.body.classList.toggle('touch', controls.touch);
  // 關卡替重擊鈕找的位置只有觸控才需要
  if (run.kind === 'level') resize();
});
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const fmt = new Intl.NumberFormat('zh-TW');

let phase: Phase = 'title';
let world: World;
let demo: Demo | null = null;
const firstTime = isNewPlayer();
let progress = loadProgress();
let run: Run = { kind: 'endless' };
/** 地圖正在看的世界、開始前正在看的關卡 */
let mapWorld = WORLDS[0]!;
let level: Level = LEVELS[0]!;
/** 上一次的關卡結算，和這次新拿到的星星 */
let verdict: { result: LevelResult; fresh: boolean[]; lit: number } | null = null;
/** 第一次開啟：世界先停住，等玩家第一次開槍才開始 */
let hold = false;
/** 選船、設定關掉之後回到哪裡 */
let backTo: Phase = 'title';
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
  music();
}

/** 現在該放哪一首、要不要悶住。結算沿用同一首，馬上重來時音樂不會斷 */
function music(): void {
  if (phase === 'settings' && backTo === 'paused') return sound.muffle(false);
  const idle = ['picking', 'paused', 'results', 'share'].includes(phase) || (phase === 'verdict' && !verdict?.result.win);
  sound.muffle(idle);
  if (idle || phase === 'dying') return;
  sound.play(phase !== 'playing' ? 'title' : world.boss ? 'boss' : 'battle');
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
  run = { kind: 'endless' };
  renderer.arena = renderer.scene = null;
  layout();
  const now = currentLevel(progress.levels);
  el.toMap.lastElementChild!.textContent = `第 ${now.no} 關　${now.name}`;
  el.toShips.innerHTML = `${hullSvg(progress.ship)}換船`;
  el.titleBest.textContent = bestLine(progress.best, '無盡最高分');
  demo = new Demo(renderer.worldW, renderer.worldH, stageRect(), progress.ship);
  world = demo.world;
  fx.reset(world.w, world.h);
}
/** 現在規則的最佳；只有舊規則的成績時照樣看得到，但會寫明是改版前的 */
function bestLine(b: BestByRules, name: string): string {
  const now = bestNow(b);
  const [old] = bestBefore(b);
  if (now) return `${name} ${fmt.format(now)}`;
  return old ? `${name} ${fmt.format(old.score)}（改版前）` : '';
}
const oldLine = (b: BestByRules | undefined): string => {
  const list = bestBefore(b);
  return list.length ? `舊規則的最佳：${list.map((o) => `${fmt.format(o.score)}（${o.name}）`).join('、')}。規則不同，不能直接比。` : '';
};

/** 地圖、每日挑戰、選船都疊在開始畫面的示範上 */
function openOver(p: Phase): void {
  if (!demo) showTitle();
  setPhase(p);
}

// ---------- 關卡 ----------

const upright = () => innerHeight > innerWidth;

function openMap(focus: Level = currentLevel(progress.levels)): void {
  openOver('map');
  mapWorld = focus.world;
  el.mapNote.textContent = '';
  drawMap(focus);
}
function drawMap(focus?: Level): void {
  const tall = upright();
  const all = levelsOf(mapWorld);
  el.mapH.textContent = worldTitle(mapWorld);
  el.mapStars.innerHTML = `<span class="sr">星星</span>★ ${starsOf(progress.levels, all)} / ${all.length * 3}`;
  el.mapPrev.hidden = el.mapNext.hidden = WORLDS.length < 2;
  el.mapPrev.toggleAttribute('disabled', mapWorld === WORLDS[0]);
  el.mapNext.toggleAttribute('disabled', mapWorld === WORLDS.at(-1));
  el.mapPath.innerHTML = mapHtml(progress, mapWorld, { w: el.mapScroll.clientWidth, h: el.mapScroll.clientHeight }, tall);
  el.map.classList.toggle('tall', tall);
  if (!focus) return;
  // 捲到目前的關卡置中
  const li = el.mapPath.querySelector<HTMLElement>(`[data-level="${focus.id}"]`)?.parentElement;
  if (li) el.mapScroll.scrollTo({ left: li.offsetLeft - el.mapScroll.clientWidth / 2, top: li.offsetTop - el.mapScroll.clientHeight / 2 });
}
const turnWorld = (by: number) => {
  mapWorld = WORLDS[WORLDS.indexOf(mapWorld) + by] ?? mapWorld;
  sound.ui();
  drawMap();
  el.mapScroll.scrollTo(0, 0);
};

function openBrief(l: Level): void {
  level = l;
  openOver('brief');
  drawBrief();
}
const drawBrief = () => (el.brief.innerHTML = briefHtml(progress, level, upright()));

function showVerdict(): void {
  const { result, fresh: got } = verdict!;
  const l = levelById(result.level)!;
  const next = result.win ? canGoNext(progress.levels, l) : null;
  const best = progress.levels[l.id]?.bestTime;
  el.vLevel.textContent = `第 ${l.no} 關　${l.name}`;
  el.vTitle.textContent = result.win ? '過關！' : '沒過關';
  el.vWhy.textContent = result.win ? '' : result.text;
  el.vStars.innerHTML = verdictStars(l, result, got, progress.levels[l.id]?.stars);
  el.vTime.textContent = result.win ? `花了 ${seconds(result.time)}${best && best < result.time ? `，最快 ${seconds(best)}` : '，目前最快'}` : l.hint;
  el.vUnlock.textContent = fresh.length ? `${unlockText(fresh)}　去看看` : '';
  // 主要按鈕：過關去下一關，沒過就馬上重試
  el.vMain.textContent = !result.win ? '再試一次' : next ? '下一關' : '回地圖';
  el.vRetry.hidden = !result.win;
  el.vMap.hidden = result.win && !next;
  el.vKeys.textContent = result.win ? '空白鍵繼續，R 再玩一次，Esc 回地圖' : '空白鍵或 R 馬上重來，Esc 回地圖';
  document.getElementById('verdict')!.classList.toggle('won', result.win);
  setPhase('verdict');
  if (result.win) sound.win();
  else sound.lose();
}
function verdictMain(): void {
  const l = levelById(verdict!.result.level)!;
  if (!verdict!.result.win) return startLevel(l);
  const next = canGoNext(progress.levels, l);
  if (next) openBrief(next);
  else openMap(l);
}

/** 三顆星一顆一顆亮起來 */
const LIGHT = [0.45, 0.9, 1.35];
function lightStars(): void {
  const v = verdict!;
  while (v.lit < 3 && phaseT >= LIGHT[v.lit]!) {
    const li = el.vStars.children[v.lit] as HTMLElement;
    if (v.result.stars[v.lit]) {
      li.classList.add('lit');
      sound.star(v.result.stars.slice(0, v.lit).filter(Boolean).length);
      haptics.buzz([15]);
    }
    v.lit++;
  }
}

/** 離開這一局 */
function leave(): void {
  sound.back();
  if (run.kind === 'level') openMap(run.level);
  else showTitle();
}

// ---------- 設定 ----------

const screen = new SettingsScreen(el.settings, {
  settings,
  changed(key) {
    saveSettings(settings);
    applySettings();
    sound.unlock();
    if (key === 'haptics') haptics.buzz([40]);
    else if (key === 'shake') sound.ui();
    // 音效有開關才聽得出差別，音樂本身就在響
    else if (key === 'sfx' || key === 'sfxVolume') sound.ui();
  },
  progress: () => (progress = loadProgress()),
  restore(p) {
    progress = p;
    return saveProgress(p);
  },
});
function applySettings(): void {
  sound.configure(settings);
  haptics.on = settings.haptics;
  if (!settings.haptics) haptics.stop();
  fx.quake = settings.shake;
  el.mute.setAttribute('aria-pressed', String(isMuted(settings)));
}
function openSettings(): void {
  backTo = phase === 'paused' ? 'paused' : 'title';
  if (backTo === 'title') openOver('settings');
  else setPhase('settings');
  // 局中不能還原進度：正在玩的這一局還沒結算
  el.settings.classList.toggle('in-game', backTo === 'paused');
  screen.open();
}
function closeSettings(): void {
  sound.back();
  if (backTo === 'paused') setPhase('paused');
  else showTitle();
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
  const top = bestNow(r?.best);
  el.dDate.textContent = dayText(day);
  el.dNote.innerHTML = phrase(past ? '這天已經過了。還是可以玩，但不算進連續天數。' : note);
  el.dShip.innerHTML = `${hullSvg(ship)}<span><b>${SHIP_TEXT[ship].name}</b>${phrase(SHIP_TEXT[ship].how)}</span>`;
  el.dBest.textContent = top ? fmt.format(top) : '–';
  el.dTries.textContent = String(r?.tries ?? 0);
  el.dStreak.textContent = String(currentStreak(progress, today()));
  el.dInfo.textContent = `第 ${day - FIRST_DAY + 1} 期。同一天大家的飛船、場地、出怪順序和抽卡規則都一樣，可以重複挑戰。`;
  el.dOld.textContent = oldLine(r?.best);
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
  if (run.kind === 'level') startLevel(run.level);
  else if (run.kind === 'endless') startGame();
  // 換日後「再來一局」改玩新的一天，不會不小心玩到不算數的
  else if (run.onTime && run.day !== today()) openDaily(today(), '換日了，這是新的挑戰。');
  else startGame(run.day);
}

/** 給日期就是每日挑戰，不給就是無盡模式 */
function startGame(daily: number | null = null): void {
  run = daily === null ? { kind: 'endless' } : { kind: 'daily', day: daily, onTime: daily === today() };
  renderer.scene = null;
  renderer.arena = run.kind === 'daily' ? DAILY_ARENA : null;
  layout();
  if (run.kind === 'daily') {
    world = createDailyWorld(run.day);
    record((p) => startDaily(p, daily!));
  } else {
    const seed = params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 2 ** 32);
    world = createWorld(seed, renderer.worldW, renderer.worldH, false, { ship: progress.ship });
  }
  begin();
  if (run.kind === 'daily') banner(`每日挑戰 ${dayText(run.day).slice(5).replace('-', '/')}`, `今天的飛船：${SHIP_TEXT[world.ship].name}`, 2);
}

function startLevel(l: Level): void {
  if (!levelUnlocked(progress.levels, l)) return;
  level = l;
  run = { kind: 'level', level: l };
  renderer.scene = l.scene;
  renderer.arena = { w: l.w, h: l.h };
  layout();
  world = createLevelWorld(l, progress.ship);
  begin();
  // 這一關的提示只在開場出現一次，之後場地上什麼都不留。還沒上手的人多一行操作
  const how = progress.games >= 3 ? ''
    : l.heavy ? (controls.touch ? '被包圍時：按住重擊鈕再放開' : '被包圍時：按住右鍵再放開')
      : controls.touch ? '按住螢幕拖曳就會開火' : '按住左鍵開火';
  banner(l.name, goalText(l), how ? 3.4 : 2.6, false, l.hint, how);
}

/** 新的一局開始，各種模式共用 */
function begin(): void {
  demo = null;
  fresh = [];
  summary = card = verdict = null;
  hold = false;
  fx.reset(world.w, world.h);
  acc = 0;
  controls.release();
  shown = { ...NOTHING };
  slow = bannerT = 0;
  el.banner.classList.remove('show');
  document.body.dataset.run = run.kind;
  document.body.classList.toggle('no-heavy', run.kind === 'level' && !run.level.heavy);
  planTips();
  sound.ice = world.ship === 'puck';
  setPhase('playing');
  sound.unlock();
  sound.ui();
}

function pauseGame(): void {
  if (phase !== 'playing') return;
  controls.release();
  el.pLeave.textContent = run.kind === 'level' ? '回地圖' : '回主選單';
  // 放開按鍵不代表要開砲
  world.player.wind = 0;
  el.pBuild.innerHTML = run.kind === 'level' ? buildHtml(world.upgrades) : '';
  setPhase('paused');
  el.resume.focus({ preventScroll: true });
  haptics.stop();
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
  const g = growthOf(world)!;
  // 一次升好幾級時一級一級選
  el.pickH.innerHTML = `<span class="lv-up">升到 ${g.level - g.pending + 1} 級！</span>選一張強化${g.pending > 1 ? `（還有 ${g.pending - 1} 張）` : ''}`;
  sound.levelUp();
  el.cards.innerHTML = cardsHtml(world.offer!, world.upgrades, world.ship);
  el.cards.classList.remove('armed');
  pressedCard = -1;
  setPhase('picking');
}

function pick(i: number): void {
  if (phase !== 'picking' || !choose(world, i)) return;
  sound.ui();
  if (world.offer) openPick();
  else setPhase('playing');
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

function banner(title: string, sub = '', seconds = 1.3, boss = false, hint = '', how = ''): void {
  [title, sub, hint, how].forEach((t, i) => (el.banner.children[i]!.innerHTML = phrase(t)));
  el.banner.classList.remove('dim');
  el.banner.classList.toggle('boss', boss);
  el.banner.classList.add('show');
  bannerT = seconds;
}

let isRecord = false;
/** 結束當下就存檔，之後馬上重來或關掉頁面也不會漏記 */
function settle(): void {
  const result = levelStatus(world)?.result ?? null;
  record((p) => {
    p.games++;
    p.plays[world.ship]++;
    if (result) verdict = { result, fresh: recordResult(p.levels, result), lit: 0 };
    else isRecord = run.kind === 'daily' ? finishDaily(p, run.day, world.score, run.onTime) : finishEndless(p, world.score);
  });
  if (result) return;
  summary = {
    score: world.score, wave: world.wave, combo: world.maxCombo, bosses: world.bossesDown, upgrades: { ...world.upgrades },
    ship: world.ship, date: run.kind === 'daily' ? dayText(run.day) : null,
    device: !controls.touch ? '電腦' : Math.min(innerWidth, innerHeight) >= 600 ? '平板' : upright() ? '手機直向' : '手機橫向',
  };
}

function showResults(): void {
  if (isRecord) sound.record();
  const daily = run.kind === 'daily' ? dayText(run.day) : null;
  const rec = daily === null ? null : progress.days[daily];
  const best = rec ? rec.best : progress.best;
  el.rTitle.textContent = daily ? `每日挑戰 ${daily}` : '無盡模式得分';
  el.rBestLabel.textContent = daily ? `當天最佳（${rec?.tries ?? 1} 次）` : '最高分';
  el.rUnlock.textContent = fresh.length ? `${unlockText(fresh)}　去看看` : '';
  el.rScore.textContent = fmt.format(world.score);
  el.rScore.classList.toggle('long', world.score >= 1e6);
  el.rRecord.textContent = isRecord ? (daily ? '當天新紀錄！' : '新的最高分！') : '';
  el.rOld.textContent = oldLine(best);
  el.rBest.textContent = fmt.format(bestNow(best));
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

/** 關卡的版面；其他模式是 null */
let fit: LevelLayout | null = null;
/** 依視窗和模式算出場地與縮放 */
function layout(): void {
  const c = getComputedStyle(probe);
  const inset = {
    top: parseFloat(c.paddingTop) || 0, right: parseFloat(c.paddingRight) || 0,
    bottom: parseFloat(c.paddingBottom) || 0, left: parseFloat(c.paddingLeft) || 0,
  };
  fit = run.kind === 'level' ? levelLayout(run.level, innerWidth, innerHeight, inset, controls.touch) : null;
  const { classList, style } = document.body;
  classList.toggle('strip', fit?.mode === 'strip');
  classList.toggle('side', fit?.mode === 'side');
  classList.toggle('large', (fit?.unit ?? 1) > 1);
  classList.toggle('heavy-over', fit?.heavy?.over === true);
  if (fit) {
    const { heavy, field, bar, unit } = fit;
    // 開場的字避開船和頭目。直向上下挪，橫向左右挪；都用場地長邊的比例算
    const { start, w, goal } = (run as { level: Level }).level;
    const mid = start[0] > w * 0.3;
    const boss = goal.kind === 'boss';
    const y = !fit.flip ? (field.h < 300 ? 0.39 : 0.42) : boss ? 0.76 : mid ? 0.2 : 0.4;
    const [x0, x1] = fit.flip ? [0, 1] : boss ? [0.62, 1] : mid ? [0, start[0] / w - 0.07] : [0.2, 1];
    const px = {
      '--bar': bar, '--u': unit, '--hx': heavy?.x ?? 0, '--hy': heavy?.y ?? 0, '--hs': heavy?.size ?? 0,
      '--by': field.y + field.h * y, '--fl': field.x + field.w * x0, '--fr': innerWidth - field.x - field.w * x1,
    };
    for (const [k, v] of Object.entries(px)) style.setProperty(k, `${v.toFixed(2)}px`);
  }
  renderer.resize(innerWidth, innerHeight, devicePixelRatio || 1, inset, fit && { ...fit.field, scale: fit.scale, flip: fit.flip });
}

function resize(): void {
  layout();
  if (phase === 'map') drawMap(currentLevel(progress.levels));
  if (phase === 'brief') drawBrief();
  if (!world || (world.w === renderer.worldW && world.h === renderer.worldH)) return;
  resizeWorld(world, renderer.worldW, renderer.worldH);
  fx.trail = [];
  fx.grid.resize(world.w, world.h);
  demo?.setStage(stageRect());
}

// ---------- 介面更新 ----------

/** 畫面上已經顯示的內容，一樣就不重畫 */
const NOTHING = { score: -1, hp: -1, maxHp: -1, combo: -1, picks: -1, wave: -1, level: -1, ammo: -1, stars: '', time: -1, goal: '' };
let shown = { ...NOTHING };

/** 經驗條；不能升級的模式不顯示 */
function updateGrowth(): void {
  const g = growthOf(world);
  el.xp.hidden = !g;
  if (!g) return;
  if (shown.level !== g.level) el.xp.firstElementChild!.textContent = `${(shown.level = g.level)} 級`;
  (el.xp.querySelector('i') as HTMLElement).style.transform = `scaleX(${clamp(g.xp / g.need, 0, 1).toFixed(3)})`;
}
/** 關卡專用：目標、三顆星、子彈數 */
function updateLevel(s: LevelStatus): void {
  const { goal, ammo, cargo } = s;
  const text = cargo ? `${goal.text}\n耐久 ${cargo.hp}/${cargo.maxHp}` : goal.text;
  if (shown.goal !== text) el.waveName.textContent = shown.goal = text;
  const boss = goal.kind === 'boss';
  // 頭目關的條是頭目剩下的血，其他是完成了多少
  // 只要飛到出口時沒有「一半」，不放空的條；要先撿碎片的才有進度
  el.waveBar.parentElement!.hidden = goal.kind === 'exit' && goal.total <= 1;
  el.waveBar.style.transform = `scaleX(${clamp(boss ? 1 - goal.done / goal.total : goal.done / goal.total, 0, 1).toFixed(3)})`;
  if (shown.wave !== Number(boss)) el.wave.classList.toggle('boss', Boolean((shown.wave = Number(boss))));
  el.wave.classList.toggle('two', cargo !== null);
  const stars = s.stars.join();
  if (shown.stars !== stars) {
    shown.stars = stars;
    el.lvStars.firstElementChild!.innerHTML = hudStars(s);
  }
  const t = Math.floor(s.time);
  if (shown.time !== t) el.lvTime.textContent = `${Math.floor((shown.time = t) / 60)}:${String(t % 60).padStart(2, '0')}`;
  const left = ammo?.left ?? -2;
  if (shown.ammo !== left) {
    shown.ammo = left;
    el.ammo.hidden = !ammo;
    el.ammo.children[1]!.textContent = String(left);
    el.ammo.classList.toggle('low', ammo !== null && left <= Math.max(2, ammo.total * 0.25));
  }
}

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
  updateGrowth();
  const status = levelStatus(world);
  if (status) updateLevel(status);
  else updateWave();
  // 船飛到資訊下面時讓開；場地外面的資訊不用讓
  const at = renderer.toScreen(p.x, p.y);
  el.hud.classList.toggle('faded', !fit && at.y < 143 && at.x < 388);
  // 疊在場地上的重擊鈕：船或敵人在下面時幾乎全透明
  const h = fit?.heavy;
  const under = (x: number, y: number) => Math.hypot(x - h!.x, y - h!.y) < h!.size / 2 + 18;
  el.heavy.classList.toggle('see', h?.over === true && (under(at.x, at.y) || world.enemies.some((e) => { const q = renderer.toScreen(e.x, e.y); return under(q.x, q.y); })));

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

/** 無盡和每日：第幾波、頭目的血 */
function updateWave(): void {
  const boss = world.boss;
  const wave = boss ? -2 : world.wave;
  if (shown.wave !== wave) {
    shown.wave = wave;
    el.waveName.textContent = boss ? '奇點' : `第 ${world.wave} 波`;
    el.wave.classList.toggle('boss', boss !== null);
    el.wave.classList.remove('two');
  }
  let left = world.phase === 'fight' ? world.waveT / waveLength(world.wave) : 0;
  // 登場時血條從零充滿
  if (boss?.boss) left = boss.boss.mode === 'intro' ? 1 - boss.boss.t / boss.boss.dur : boss.hp / boss.boss.maxHp;
  el.waveBar.parentElement!.hidden = false;
  el.waveBar.style.transform = `scaleX(${clamp(left, 0, 1)})`;
}

/** 前幾局在開頭依序提示操作：text 至少要看得到這麼久，from 是最早出現的時間 */
let tips: { text: string; from: number; left: number }[] = [];
function planTips(): void {
  const tip = (text: string, from: number, left = 4) => tips.push({ text, from, left });
  const novice = progress.games < 3;
  const { hint } = SHIP_TEXT[world.ship];
  tips = [];
  // 關卡的提示在開場的橫幅裡
  if (run.kind === 'level') return;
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

/** 文字置中時，只算文字真正佔到的範圍 */
function textRect(of: HTMLElement): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(of);
  return range.getBoundingClientRect();
}
let coachText = '';
function updateCoach(dt: number): void {
  while (tips[0] && tips[0].left <= 0) tips.shift();
  const tip = tips[0];
  let show = false;
  if (tip && phase === 'playing' && world.t >= tip.from && world.t < 28) {
    if (coachText !== tip.text) el.coach.innerHTML = phrase((coachText = tip.text));
    // 場地下方有空位（直向的每日挑戰）就放那裡，不然先放上面；都會擋到就先不顯示
    const spare = innerHeight - renderer.toScreen(renderer.worldW, renderer.worldH).y;
    const stay = el.coach.classList.contains('low');
    const order = spare > 56 ? [true, false] : el.coach.classList.contains('show') ? [stay, !stay] : [false, true];
    for (const low of order) {
      el.coach.classList.toggle('low', low);
      if (!low && bannerT > 0) continue;
      show = !covers(textRect(el.coach));
      if (show) break;
    }
    if (show) tip.left -= dt;
  }
  el.coach.classList.toggle('show', show);
}

// ---------- 主迴圈 ----------

/** 再過幾個畫面算下一段音色；0 是都好了 */
let toneIn = 2;
const frames: { gap: number; sim: number; draw: number }[] = [];

function timeScale(): number {
  if (slow > 0) return 0.3;
  if (phase === 'dying') return 0.3;
  // 開始和從暫停回來時緩緩加速，讓玩家有時間接手
  if (hold) return 0;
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
    if (!demo) {
      sound.consume(world.events);
      haptics.consume(world.events);
    }
    if (demo) for (const e of world.events) if (e.type === 'shot') logoKick -= Math.cos(e.aim) * 9;
    if (world.over && phase === 'playing') {
      settle();
      // 過關的收尾動畫規則已經播完了，不用再等
      if (verdict?.result.win) {
        showVerdict();
        break;
      }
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
    // 關卡裡也有頭目：登場時換音樂，發怒時換背景
    if (e.type === 'bossIntro' || e.type === 'bossDown') music();
    if (e.type === 'bossRage' && renderer.scene === 'storm') renderer.scene = 'stormRage';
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
  sound.tick(demo ? 0 : tensionOf(world), dt);
  if (phase === 'paused' && phaseT > 0.1) return;
  if (hold && phase === 'playing' && controls.busy) {
    // 第一次開槍，遊戲從這裡開始
    hold = false;
    phaseT = 0;
    bannerT = 1;
    sound.unlock();
  }

  slow = Math.max(0, slow - dt);
  if (bannerT > 0 && !hold && phase === 'playing' && (bannerT -= dt) <= 0) el.banner.classList.remove('show');
  if (phase === 'picking' && phaseT >= ARM_POINTER) el.cards.classList.add('armed');

  const t0 = performance.now();
  if (demo || phase === 'playing' || phase === 'dying') advance(dt);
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
    // 開場的字擋到船或敵人就變淡；還沒開始時不用
    if (fit && bannerT > 0) el.banner.classList.toggle('dim', !hold && covers(textRect(el.banner)));
  }
  // 畫面的素材都好了才輪到音色，開啟速度不受影響
  if (toneIn > 0 && --toneIn === 0 && (!renderer.settled(world) || sound.prepare())) toneIn = 2;
  frames.push({ gap: gap * 1000, sim: t1 - t0, draw: performance.now() - t1 });
  if (frames.length > 600) frames.shift();

  if (phase === 'playing') adaptResolution(gap);
  if (phase === 'verdict') lightStars();
  if (phase === 'daily') updateCountdown();
  if (phase === 'dying' && phaseT > (verdict ? 0.75 : 1.15)) (verdict ? showVerdict : showResults)();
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

let beforeMute: { music: boolean; sfx: boolean } | null = null;
function mute(): void {
  beforeMute = toggleMute(settings, beforeMute);
  saveSettings(settings);
  applySettings();
  screen.sync();
  sound.unlock();
  sound.ui();
}

/** 按鈕的動作；back 是往回走的聲音 */
const on = (b: HTMLElement, f: () => void, back = false) => b.addEventListener('click', () => {
  f();
  sound.unlock();
  if (back) sound.back();
  else sound.ui();
});
on(el.toMap, () => openMap());
on(el.toSettings, openSettings);
on(el.pSettings, openSettings);
el.setBack.addEventListener('click', closeSettings);
el.pLeave.addEventListener('click', leave);
on(el.bStart, () => startLevel(level));
on(el.bBack, () => openMap(level), true);
on(el.vMain, verdictMain);
on(el.vRetry, () => startLevel(levelById(verdict!.result.level)!));
on(el.vMap, () => openMap(levelById(verdict!.result.level)!), true);
el.mapPrev.addEventListener('click', () => turnWorld(-1));
el.mapNext.addEventListener('click', () => turnWorld(1));
el.mapPath.addEventListener('click', (e) => {
  const l = levelById((e.target as Element).closest<HTMLElement>('.node')?.dataset.level ?? '');
  if (!l) return;
  sound.unlock();
  if (levelUnlocked(progress.levels, l)) {
    openBrief(l);
    sound.ui();
  } else {
    el.mapNote.textContent = lockText(progress.levels, l);
    sound.back();
  }
});
el.brief.addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('.ship-pick')?.dataset.ship as ShipId | undefined;
  if (!id) return;
  if (!unlocked(progress, id)) {
    el.brief.querySelector('.how')!.innerHTML = phrase(`${SHIP_TEXT[id].name}還沒解鎖：${UNLOCK[id].text}`);
    return;
  }
  record((p) => (p.ship = id));
  sound.unlock();
  sound.ui();
  drawBrief();
  el.brief.querySelector<HTMLElement>(`[data-ship="${id}"]`)?.focus({ preventScroll: true });
});
el.start.addEventListener('click', () => startGame());
el.again.addEventListener('click', again);
el.restart.addEventListener('click', again);
on(el.toDaily, () => openDaily(today()));
on(el.dToday, () => openDaily(today()));
el.dStart.addEventListener('click', () => startGame(day));
on(el.toShips, openShips);
on(el.rUnlock, openShips);
on(el.vUnlock, openShips);
el.shipList.addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('.ship-card')?.dataset.ship;
  if (id) chooseShip(id as ShipId);
});
for (const b of document.querySelectorAll<HTMLElement>('.to-title')) on(b, showTitle, true);
addEventListener('hashchange', () => {
  if (['title', 'map', 'brief', 'daily', 'ships', 'results', 'verdict', 'share'].includes(phase)) openLink();
});
el.resume.addEventListener('click', resumeGame);
el.pause.addEventListener('click', pauseGame);
el.mute.addEventListener('click', () => {
  mute();
  el.mute.blur();
});

/** 空白鍵和 Enter 在各個畫面等於按下最主要的按鈕 */
const MAIN: Partial<Record<Phase, () => void>> = {
  title: () => openMap(), map: () => openBrief(currentLevel(progress.levels)), brief: () => startLevel(level), verdict: verdictMain,
};
/** 地圖上用方向鍵換關卡 */
function stepNode(by: number): void {
  const all = [...el.mapPath.querySelectorAll<HTMLElement>('.node')];
  const i = all.indexOf(document.activeElement as HTMLElement);
  const from = i < 0 ? all.findIndex((n) => n.classList.contains('now')) - by : i;
  all[clamp(from + by, 0, all.length - 1)]?.focus();
}

addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
    if (e.code === 'Space') e.preventDefault();
    return;
  }
  const at = document.activeElement;
  // 正在輸入備份碼或調音量時，除了 Esc 都交給那個欄位
  if ((at instanceof HTMLTextAreaElement || at instanceof HTMLInputElement) && e.code !== 'Escape') return;
  const onButton = at instanceof HTMLButtonElement;
  switch (e.code) {
    case 'Space':
    case 'Enter':
      if (phase === 'playing') {
        // 用 Tab 選到按鈕時讓按鈕正常運作
        if (onButton) return;
        if (e.code === 'Space') controls.pressHeavy('space');
        e.preventDefault();
      } else if (!onButton && phaseT >= (phase === 'verdict' ? 0.35 : 0) && MAIN[phase]) {
        e.preventDefault();
        MAIN[phase]!();
        sound.unlock();
        sound.ui();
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
      if (['playing', 'paused', 'dying', 'results', 'verdict'].includes(phase)) again();
      break;
    case 'KeyM':
      mute();
      break;
    case 'ArrowLeft':
    case 'ArrowUp':
    case 'ArrowRight':
    case 'ArrowDown':
      if (phase === 'map') {
        e.preventDefault();
        stepNode(e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 1);
      }
      break;
    case 'Escape':
    case 'KeyP':
      if (phase === 'daily' || phase === 'ships' || phase === 'map') {
        showTitle();
        sound.back();
      } else if (phase === 'settings') closeSettings();
      else if (phase === 'brief') openMap(level);
      else if (phase === 'verdict') leave();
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
// 瀏覽器只准在玩家動手之後出聲：在任何地方點一下就開始放音樂
for (const t of ['pointerup', 'keydown'] as const) addEventListener(t, () => sound.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseGame();
    sound.suspend();
  } else sound.resume();
});
addEventListener('resize', resize);
// iOS 會忽略 touch-action 的雙指縮放
document.addEventListener('gesturestart', (e) => e.preventDefault());

const syncMotion = () => (fx.reduced = motion.matches);
motion.addEventListener('change', syncMotion);
syncMotion();
applySettings();
document.body.classList.toggle('touch', (controls.touch = matchMedia('(pointer: coarse)').matches));

showTitle();
if (!openLink() && firstTime) {
  // 第一次開啟直接進第 1 關；之後再開就從主選單開始
  saveProgress(progress);
  startLevel(LEVELS[0]!);
  hold = true;
}
requestAnimationFrame((t) => {
  lastFrame = t;
  frame(t);
});

// 網址加 #debug 才有：自動測試用來讀狀態，一般遊玩不會出現
if (params.has('debug')) {
  Object.assign(window, {
    __recoil: { get world() { return world; }, get phase() { return phase; }, choose, loadout, frames, fx, renderer, sound, Sound, settings, get status() { return levelStatus(world); },
      backup: () => encodeBackup(progress), openBrief: (id: string) => openBrief(levelById(id)!), startLevel: (id: string) => startLevel(levelById(id)!), cheat: (what: 'win' | 'fail' | 'levelUp') => cheat(world, what),
    },
  });
}

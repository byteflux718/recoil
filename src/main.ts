import './style.css';
import { Sound } from './app/audio.ts';
import { Demo, type Rect } from './app/demo.ts';
import { buildHtml, cardsHtml } from './app/cards.ts';
import { Controls } from './app/input.ts';
import { load, loadBest, save } from './app/storage.ts';
import { Effects } from './render/effects.ts';
import { Renderer } from './render/renderer.ts';
import { COMBO, STEP } from './sim/config.ts';
import { clamp, multiplier } from './sim/rules.ts';
import type { World } from './sim/types.ts';
import { loadout } from './sim/upgrades.ts';
import { choose, waveLength } from './sim/waves.ts';
import { createWorld, resizeWorld, step } from './sim/world.ts';

type Phase = 'title' | 'playing' | 'picking' | 'paused' | 'dying' | 'results';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  canvas: $<HTMLCanvasElement>('game'), hud: $('hud'), score: $('score'), hull: $('hull'), combo: $('combo'),
  mult: $('mult'), comboN: $('combo-n'), comboBar: $('combo-bar'), coach: $('coach'), stick: $('stick'),
  heavy: $('heavy'), mute: $('mute'), pause: $('pause'), start: $('start'), resume: $('resume'),
  restart: $('restart'), again: $('again'), logo: $('logo'), stage: $('stage'), titleBest: $('title-best'),
  rScore: $('r-score'), rRecord: $('r-record'), rBest: $('r-best'), rCombo: $('r-combo'), rTime: $('r-time'), rWave: $('r-wave'), rBoss: $('r-boss'), rBuild: $('r-build'),
  build: $('build'), wave: $('wave'), waveName: $('wave-name'), waveBar: $('wave-bar'), banner: $('banner'),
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
}

function showTitle(): void {
  setPhase('title');
  el.titleBest.textContent = best > 0 ? `最高分 ${fmt.format(best)}` : '';
  demo = new Demo(renderer.worldW, renderer.worldH, stageRect());
  world = demo.world;
  fx.reset(world.w, world.h);
}

function startGame(): void {
  demo = null;
  const seed = params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 2 ** 32);
  world = createWorld(seed, renderer.worldW, renderer.worldH);
  fx.reset(world.w, world.h);
  acc = 0;
  controls.release();
  shown.score = shown.hp = shown.maxHp = shown.combo = shown.picks = shown.wave = -1;
  slow = bannerT = 0;
  el.banner.classList.remove('show');
  setPhase('playing');
  sound.unlock();
  sound.ui();
  (document.activeElement as HTMLElement | null)?.blur();
}

function pauseGame(): void {
  if (phase !== 'playing') return;
  controls.release();
  setPhase('paused');
  el.resume.focus({ preventScroll: true });
  sound.suspend();
}

function resumeGame(): void {
  if (phase !== 'paused') return;
  setPhase('playing');
  sound.unlock();
  el.resume.blur();
}

// ---------- 三選一 ----------

/** 卡片出現後多久才能選（秒）。滑鼠和觸控較久，因為玩家通常正按著開火 */
const ARM_KEY = 0.25;
const ARM_POINTER = 0.5;
let pressedCard = -1;

function openPick(): void {
  controls.dropHeavy();
  el.pickH.textContent = `撐過第 ${world.wave} 波，選一張強化`;
  el.cards.innerHTML = cardsHtml(world.offer!, world.upgrades);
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

function showResults(): void {
  const record = world.score > best;
  if (record) {
    best = world.score;
    save('best', String(best));
    sound.record();
  }
  el.rScore.textContent = fmt.format(world.score);
  el.rRecord.textContent = record ? '新的最高分！' : '';
  el.rBest.textContent = fmt.format(best);
  el.rCombo.textContent = String(world.maxCombo);
  const s = Math.floor(world.t);
  el.rTime.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  el.rWave.textContent = `第 ${world.wave} 波`;
  el.rBoss.textContent = world.bossesDown > 0 ? `擊破 ${world.bossesDown}` : world.boss ? '未擊破' : '沒遇到';
  el.rBuild.innerHTML = buildHtml(world.upgrades, true);
  setPhase('results');
}

// ---------- 版面 ----------

const probe = document.createElement('div');
probe.style.cssText =
  'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
document.body.append(probe);

function stageRect(): Rect {
  const r = el.stage.getBoundingClientRect();
  const a = renderer.toWorld(r.left, r.top);
  return { x: a.x, y: a.y, w: r.width / renderer.scale, h: r.height / renderer.scale };
}

function resize(): void {
  const c = getComputedStyle(probe);
  renderer.resize(innerWidth, innerHeight, devicePixelRatio || 1, {
    top: parseFloat(c.paddingTop) || 0, right: parseFloat(c.paddingRight) || 0,
    bottom: parseFloat(c.paddingBottom) || 0, left: parseFloat(c.paddingLeft) || 0,
  });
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
  el.hud.classList.toggle('faded', p.y * renderer.scale < 135 && p.x * renderer.scale < 380);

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
  updateCoach();
}

/** 前幾局在開頭提示操作 */
const plays = Number(load('plays')) || 0;
let coachText = '';
function updateCoach(): void {
  let text = '';
  if (plays < 3 && !world.over) {
    if (world.t < 5) text = controls.touch ? '往敵人拖曳開火，船會往反方向飛' : '按住左鍵開火，船會往反方向飛';
    else if (world.t > 11 && world.t < 16) text = controls.touch ? '被包圍時：按住重擊鈕再放開' : '被包圍時：按住右鍵再放開';
  }
  if (text === coachText) return;
  coachText = text;
  if (text) el.coach.textContent = text;
  el.coach.classList.toggle('show', text !== '');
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
    step(world, input, STEP);
    if (!demo) controls.consumed();
    fx.consume(world.events);
    if (!demo) announce();
    if (!demo) sound.consume(world.events);
    else for (const e of world.events) if (e.type === 'shot') logoKick -= Math.cos(e.aim) * 9;
    if (world.over && phase === 'playing') {
      save('plays', String((Number(load('plays')) || 0) + 1));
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
    if (e.type === 'wave' && e.boss) banner('奇點接近中', '它會把你吸過去，朝它開槍就能退開', 2.6, true);
    else if (e.type === 'wave' && e.wave > 1) banner(`第 ${e.wave} 波`);
    else if (e.type === 'bossDown') {
      banner('擊破奇點', '', 1.6, true);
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
  if (phase !== 'paused' && phase !== 'results' && phase !== 'picking') advance(dt);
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
  } else updateHud();
  frames.push({ gap: gap * 1000, sim: t1 - t0, draw: performance.now() - t1 });
  if (frames.length > 600) frames.shift();

  if (phase === 'playing') {
    sound.pulse(world.t);
    adaptResolution(gap);
  }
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

el.start.addEventListener('click', startGame);
el.again.addEventListener('click', startGame);
el.restart.addEventListener('click', startGame);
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
      } else if (!onButton && phase === 'results' && phaseT > 0.35) {
        e.preventDefault();
        startGame();
      }
      break;
    case 'Digit1':
    case 'Digit2':
    case 'Digit3':
    case 'Numpad1':
    case 'Numpad2':
    case 'Numpad3':
      if (phaseT >= ARM_KEY) pick(Number(e.code.at(-1)) - 1);
      break;
    case 'KeyR':
      if (phase !== 'title') startGame();
      break;
    case 'KeyM':
      toggleMute();
      break;
    case 'Escape':
    case 'KeyP':
      if (phase === 'paused') resumeGame();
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

resize();
showTitle();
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

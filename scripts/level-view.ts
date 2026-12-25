// 開發用的關卡檢視：不是正式介面，沒有選單和結算。
//   ?level=4        第幾關；ship=puck 換船
//   &bot=熟練        讓自動玩家玩（生手、普通、熟練），seed=3 換一局
//   &at=8           先快轉到第幾秒；加 &freeze 就停在那裡（截圖用）
// 鍵盤：R 重來、N 下一關、B 上一關、P 暫停、1 2 3 選卡。
import { Controls } from '../src/app/input.ts';
import { Effects } from '../src/render/effects.ts';
import { Renderer } from '../src/render/renderer.ts';
import { randomPick, type Bot } from '../src/sim/bots.ts';
import { goalText, LEVELS, levelStatus, starText } from '../src/sim/campaign.ts';
import { STEP } from '../src/sim/config.ts';
import { choose } from '../src/sim/growth.ts';
import { pilotBot, SKILL, type Skill } from '../src/sim/pilot.ts';
import { isShip } from '../src/sim/ships.ts';
import { createLevelWorld, step } from '../src/sim/world.ts';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const note = document.getElementById('note')!;
const renderer = new Renderer(canvas);
const fx = new Effects();
const controls = new Controls(canvas, document.getElementById('heavy')!, () => {});
const level = LEVELS[Number(q.get('level') ?? 1) - 1] ?? LEVELS[0]!;
const shipName = q.get('ship');
const ship = isShip(shipName) ? shipName : 'comet';
const skill = q.get('bot') as Skill | null;
const seed = Number(q.get('seed') ?? 1);
const freeze = q.has('freeze');

let world = createLevelWorld(level, ship);
let bot: Bot | null = null;
let pick = randomPick(seed);
let paused = false;

function reset(): void {
  world = createLevelWorld(level, ship);
  const [react, wobble] = SKILL[skill ?? '普通'];
  bot = skill ? pilotBot(seed * 7919 + level.no, react, wobble) : null;
  pick = randomPick(seed * 31 + 5);
  fx.reset(world.w, world.h);
}
function resize(): void {
  renderer.arena = { w: level.w, h: level.h };
  renderer.resize(innerWidth, innerHeight, devicePixelRatio || 1, { top: 0, right: 0, bottom: 0, left: 0 });
}
function advance(seconds: number, show: boolean): void {
  for (let n = Math.round(seconds / STEP); n > 0; n--) {
    if (world.offer) {
      if (!bot) return;
      choose(world, pick(world.offer));
      continue;
    }
    const p = world.player;
    const input = bot ? bot(world) : controls.read(renderer.toScreen(p.x, p.y));
    if (!bot) input.aim = renderer.toWorldAngle(input.aim);
    step(world, input, STEP);
    controls.consumed();
    if (show || n * STEP < 1.5) {
      fx.consume(world.events);
      if (!show && n % 2 === 0) fx.update(STEP * 2, world);
    }
  }
}
function caption(): string {
  const s = levelStatus(world)!;
  const g = world.growth;
  return [
    `${level.no} ${level.name}　${level.hint}`,
    `${goalText(level)}　${s.goal.text}${s.ammo ? `　子彈 ${s.ammo.left}/${s.ammo.total}` : ''}　血 ${world.player.hp}/${world.player.maxHp}${g ? `　Lv${g.level} ${g.xp}/${g.need}` : ''}　${s.time.toFixed(1)} 秒　${s.shots} 發`,
    level.stars.map((x, i) => `${s.stars[i] === 'lost' ? '✕' : s.stars[i] === 'won' ? '★' : '☆'}${starText(x, ship)}`).join('　'),
    world.offer ? `選卡 ${world.offer.map((c, i) => `${i + 1} ${c}`).join('　')}` : s.result ? `${s.result.win ? '過關' : '失敗'}：${s.result.text}（R 重來）` : '',
  ].join('\n');
}

addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  const go = (no: number) => {
    q.set('level', String(no));
    location.search = q.toString();
  };
  if (e.code === 'KeyR') reset();
  else if (e.code === 'KeyN') go(Math.min(LEVELS.length, level.no + 1));
  else if (e.code === 'KeyB') go(Math.max(1, level.no - 1));
  else if (e.code === 'KeyP') paused = !paused;
  else if (/^Digit[123]$/.test(e.code)) choose(world, Number(e.code.at(-1)) - 1);
  else if (e.code === 'Space') controls.pressHeavy('space');
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') controls.releaseHeavy('space');
});

resize();
reset();
advance(Number(q.get('at') ?? 0), false);
let last = performance.now();
let acc = 0;
let frames = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused && !freeze) {
    if (fx.hitstop > 0) fx.hitstop -= dt;
    else {
      acc += dt;
      const n = Math.floor(acc / STEP);
      acc -= n * STEP;
      advance(n * STEP, true);
    }
    fx.update(dt, world);
  }
  const { mouse, touch } = controls;
  renderer.draw(world, fx, { alpha: freeze ? 1 : acc / STEP, crosshair: mouse.seen && !touch ? renderer.toWorld(mouse.x, mouse.y) : null, demo: false, time: freeze ? 3 + frames / 30 : now / 1000 });
  note.textContent = caption();
  if (renderer.settled(world) && ++frames === 3) document.title = 'ready';
}
requestAnimationFrame(frame);
Object.assign(window, { get world() { return world; } });

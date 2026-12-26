import { hullSvg } from '../render/hulls.ts';
import { SHIP_IDS, type ShipId } from '../sim/ships.ts';
import {
  cleared, goalText, LEVELS, levelUnlocked, nextLevel, starCount, starText, unlockText, WORLD_NAMES,
  type Block, type CampaignProgress, type Level, type LevelResult, type LevelStatus,
} from './campaign-data.ts';
import { SHIP_TEXT } from './hangar.ts';
import { unlocked, type Progress } from './progress.ts';
import { phrase } from './text.ts';

/** 關卡地圖、開始前、結算的內容。都是把資料變成 HTML，切換和按鍵在 main.ts。 */

const STAR = 'M12 1.6l3.100 6.500 7.100.9-5.200 5 1.300 7.100L12 17.600l-6.300 3.500L7 14 1.800 9l7.100-.9z';
export const starSvg = (cls = ''): string => `<svg class="star ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR}"/></svg>`;
const LOCK = '<svg class="lock-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.500 11V7.500a4.500 4.500 0 0 1 9 0V11" fill="none"/><path d="M5 10.500h14v10.500H5z"/></svg>';

export const WORLDS = [...new Set(LEVELS.map((l) => l.world))];
export const levelsOf = (world: number): Level[] => LEVELS.filter((l) => l.world === world);
export const starsOf = (p: CampaignProgress, list: readonly Level[]): number => list.reduce((n, l) => n + starCount(p[l.id]), 0);
/** 接下來該玩的：第一個已解鎖但還沒過的；全過了就是最後一關 */
export const currentLevel = (p: CampaignProgress): Level => LEVELS.find((l) => !cleared(p, l) && levelUnlocked(p, l)) ?? LEVELS.at(-1)!;
export const canGoNext = (p: CampaignProgress, level: Level): Level | null => {
  const next = nextLevel(level);
  return next && levelUnlocked(p, next) ? next : null;
};
const KIND: Record<Level['kind'], string> = { lesson: '教學', action: '動作', puzzle: '解謎', boss: '頭目' };
export const seconds = (t: number): string => (t < 60 ? `${t.toFixed(1)} 秒` : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);

// ---------- 地圖 ----------

/** 四種小星球輪流用，頭目另有一種；畫在 100×100 裡，顏色由樣式決定 */
const ORBS = [
  '<circle class="body" cx="50" cy="50" r="40"/><g clip-path="url(#orb)"><path class="low" d="M4 62C30 78 74 74 96 44V96H4z"/></g><circle class="dent" cx="34" cy="34" r="8"/><circle class="dent" cx="68" cy="30" r="5"/><circle class="dent" cx="26" cy="58" r="4"/>',
  '<circle class="body" cx="50" cy="50" r="40"/><g clip-path="url(#orb)"><path class="low" d="M4 62C30 78 74 74 96 44V96H4z"/><path class="dent" d="M0 24Q50 40 100 20V30Q50 50 0 34z"/></g><path class="belt" d="M10 62C-14 82 24 84 62 66S108 26 88 34"/>',
  '<path class="body" d="M22 20 50 10l26 10 14 28-10 30-28 12-30-10L10 52z"/><path class="low" d="M10 52l24 6 22 14 34-24-10 30-28 12-30-10z"/><circle class="dent" cx="38" cy="32" r="7"/><circle class="dent" cx="66" cy="36" r="5"/>',
  '<circle class="body" cx="50" cy="50" r="40"/><g clip-path="url(#orb)"><path class="low" d="M4 62C30 78 74 74 96 44V96H4z"/><path class="dent" d="M12 30q12-10 24 0t24 0 24 0v8q-12 10-24 0t-24 0-24 0z"/></g>',
];
const BOSS_ORB = '<path class="body" d="M24 26 14 4l24 12a42 42 0 0 1 24 0L86 4 76 26a40 40 0 1 1-52 0z"/><path class="low" d="M10 58c24 18 60 14 80-8 2 26-16 46-40 46S10 80 10 58z"/>';

export interface MapSize { w: number; h: number }
interface Spot { x: number; y: number }

/** 直向由上往下蛇行，橫向由左往右起伏；畫面放不下就捲動 */
function route(n: number, { w, h }: MapSize, tall: boolean): { at: Spot[]; w: number; h: number } {
  if (tall) {
    const step = 118;
    const mid = w / 2;
    const swing = Math.min(92, w / 2 - 78);
    return { at: Array.from({ length: n }, (_, i) => ({ x: mid + swing * Math.sin(i * 1.25 - 0.9), y: 74 + i * step })), w, h: Math.max(h, 74 + (n - 1) * step + 96) };
  }
  const step = Math.max(116, Math.min(170, (w - 190) / Math.max(1, n - 1)));
  const wide = Math.max(w, step * (n - 1) + 190);
  const swing = Math.max(0, Math.min(110, (h - 190) / 2));
  const x0 = (wide - step * (n - 1)) / 2;
  return { at: Array.from({ length: n }, (_, i) => ({ x: x0 + i * step, y: h / 2 - 16 - swing * Math.sin(i * 1.15 + 0.5) })), w: wide, h };
}
function curve(at: readonly Spot[], tall: boolean): string {
  return at.map((p, i) => {
    const q = at[i - 1];
    if (!q) return `M${p.x} ${p.y}`;
    return tall ? `C${q.x} ${(q.y + p.y) / 2} ${p.x} ${(q.y + p.y) / 2} ${p.x} ${p.y}` : `C${(q.x + p.x) / 2} ${q.y} ${(q.x + p.x) / 2} ${p.y} ${p.x} ${p.y}`;
  }).join('');
}

/** 一個世界的地圖 */
export function mapHtml(p: Progress, world: number, size: MapSize, tall: boolean): string {
  const list = levelsOf(world);
  const { at, w, h } = route(list.length, size, tall);
  const here = currentLevel(p.levels);
  const upTo = Math.max(1, list.findIndex((l) => !cleared(p.levels, l)) + 1 || list.length);
  const nodes = list.map((l, i) => {
    const open = levelUnlocked(p.levels, l);
    const n = starCount(p.levels[l.id]);
    const { x, y } = at[i]!;
    const now = l === here;
    const state = open ? `${n} 顆星${now ? '，下一關' : ''}` : `未解鎖，${unlockText(p.levels, l)}`;
    const cls = ['node', l.kind, open ? 'open' : 'locked', now ? 'now' : '', n > 0 ? 'done' : '', tall ? (x < w / 2 ? 'say-right' : 'say-left') : 'say-below'].join(' ');
    return `<li style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px"><button type="button" class="${cls}" data-level="${l.id}" ${open ? '' : 'aria-disabled="true"'} aria-label="第 ${l.no} 關 ${l.name}，${KIND[l.kind]}，${state}">
      <span class="orb"><svg viewBox="-6 -6 112 112" aria-hidden="true">${l.kind === 'boss' ? BOSS_ORB : ORBS[i % ORBS.length]}</svg>${open ? `<b>${l.no}</b>` : LOCK}</span>
      ${now ? `<span class="you">${hullSvg(p.ship)}</span>` : ''}
      <span class="node-text"><span class="node-name">${l.name}</span><span class="node-stars">${[0, 1, 2].map((k) => starSvg(p.levels[l.id]?.stars[k] ? 'on' : '')).join('')}</span></span>
    </button></li>`;
  }).join('');
  return `<svg class="route" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><clipPath id="orb"><circle cx="50" cy="50" r="40"/></clipPath></defs>
      <path class="edge" d="${curve(at, tall)}"/><path class="dash" d="${curve(at, tall)}"/><path class="dash past" d="${curve(at.slice(0, upTo), tall)}"/></svg>
    <ol class="nodes" style="width:${w}px;height:${h}px">${nodes}</ol>`;
}
export const worldTitle = (world: number): string => `第 ${world} 世界　${WORLD_NAMES[world] ?? ''}`;

// ---------- 開始前 ----------

const shapeSvg = (b: Block, cls: string): string =>
  b.at === 'box' ? `<rect class="${cls}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10"/>`
    : b.at === 'disc' ? `<circle class="${cls}" cx="${b.x}" cy="${b.y}" r="${b.r}"/>`
      : `<path class="${cls} bar-shape" d="M${b.x} ${b.y}L${b.x1} ${b.y1}" style="stroke-width:${b.r * 2}"/>`;
/** 場地縮圖。tall 是手機直向：和遊戲裡一樣把 x、y 對調 */
export function previewSvg(l: Level, ship: ShipId, tall: boolean): string {
  const [w, h] = tall ? [l.h, l.w] : [l.w, l.h];
  const spot = ([x, y]: readonly [number, number]) => (tall ? [y, x] : [x, y]);
  const g = l.goal;
  let mark = '';
  if (g.kind === 'exit') mark = `<circle class="pv-exit" cx="${g.x}" cy="${g.y}" r="44"/><circle class="pv-exit in" cx="${g.x}" cy="${g.y}" r="18"/>`;
  if (g.kind === 'escort') mark = `<path class="pv-path" d="M${g.path.map((q) => q.join(' ')).join('L')}"/><circle class="pv-exit in" cx="${g.path.at(-1)![0]}" cy="${g.path.at(-1)![1]}" r="26"/>`;
  const foes = (l.script ?? []).flatMap((s) => s.foes).map(([, x, y]) => `<circle class="pv-foe" cx="${x}" cy="${y}" r="17"/>`).join('');
  const gems = (l.gems ?? []).map(([x, y]) => `<path class="pv-gem" d="M${x} ${y - 17}l11 17-11 17-11-17z"/>`).join('');
  const boss = g.kind === 'boss' ? `<circle class="pv-foe boss" cx="${l.w * 0.68}" cy="${l.h / 2}" r="62"/>` : '';
  const air = (l.winds ?? []).map((v) => `<rect class="pv-wind" x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}"/>${[0.22, 0.5, 0.78].map((k) => {
    // 三道風，箭頭朝風吹的方向
    const a = (Math.atan2(v.vy, v.vx) * 180) / Math.PI;
    const [x, y] = Math.abs(v.vx) > Math.abs(v.vy) ? [v.x + v.w / 2, v.y + v.h * k] : [v.x + v.w * k, v.y + v.h / 2];
    return `<path class="pv-gust" transform="translate(${x} ${y}) rotate(${a})" d="M-90 0H70M40-26 70 0 40 26"/>`;
  }).join('')}`).join('') + (l.portals ?? []).flatMap((q) => [q.a, q.b]).map(([x, y]) => `<ellipse class="pv-portal" cx="${x}" cy="${y}" rx="24" ry="40"/>`).join('');
  const [sx, sy] = spot(l.start);
  const k = 2.1;
  return `<svg class="preview" viewBox="-14 -14 ${w + 28} ${h + 28}" aria-hidden="true"><rect class="pv-field" x="0" y="0" width="${w}" height="${h}" rx="26"/>
    <g ${tall ? 'transform="matrix(0 1 1 0 0 0)"' : ''}>${air}${mark}${l.blocks.map((b) => shapeSvg(b, `pv-${b.kind}`)).join('')}${gems}${foes}${boss}</g>
    <svg x="${sx! - 33 * k}" y="${sy! - 28 * k}" width="${66 * k}" height="${56 * k}">${hullSvg(ship)}</svg></svg>`;
}

export function briefHtml(p: Progress, l: Level, tall: boolean): string {
  const r = p.levels[l.id];
  const { ship } = p;
  const notes = [
    l.ammo ? `子彈只有 ${l.ammo[ship]} 發` : '',
    l.heavy ? '' : '不能用重擊',
    l.upgrades ? '撿碎片可以升級' : '',
  ].filter(Boolean);
  const stars = l.stars.map((s, i) => `<li class="${r?.stars[i] ? 'got' : ''}">${starSvg(r?.stars[i] ? 'on' : '')}<span>${starText(s, ship)}</span>${r?.stars[i] ? '<i class="sr">（已拿到）</i>' : ''}</li>`).join('');
  const ships = SHIP_IDS.map((id) => {
    const open = unlocked(p, id);
    return `<button type="button" class="ship-pick${open ? '' : ' locked'}" data-ship="${id}" aria-pressed="${id === ship}" ${open ? '' : 'aria-disabled="true"'} aria-label="${SHIP_TEXT[id].name}${open ? '' : '，未解鎖'}">${hullSvg(id)}<span>${open ? SHIP_TEXT[id].name : '？'}</span></button>`;
  }).join('');
  return `<div class="brief-head"><p class="kicker">第 ${l.no} 關・${KIND[l.kind]}</p><h2 id="brief-h">${l.name}</h2></div>
    <div class="brief-map">${previewSvg(l, ship, tall)}</div>
    <div class="brief-goal"><p class="goal"><span>目標</span><b>${phrase(goalText(l))}</b></p><p class="hint">${phrase(l.hint)}</p>${notes.length ? `<p class="notes">${notes.map((n) => `<span>${n}</span>`).join('')}</p>` : ''}</div>
    <ul class="brief-stars" aria-label="三顆星的條件">${stars}</ul>
    <div class="brief-ships"><div class="ship-picks" role="group" aria-label="選船">${ships}</div><p class="how">${phrase(SHIP_TEXT[ship].how)}</p></div>`;
}

// ---------- 遊戲中 ----------

/** 左上角：三顆星還拿不拿得到 */
export const hudStars = (s: LevelStatus): string => s.stars.map((k) => starSvg(k === 'lost' ? '' : 'on')).join('');

// ---------- 結算 ----------

export function verdictStars(l: Level, r: LevelResult, fresh: readonly boolean[], had: readonly boolean[] | undefined): string {
  return l.stars.map((s, i) => `<li class="${r.stars[i] ? 'win' : had?.[i] ? 'had' : 'miss'}" data-i="${i}">
      <span class="big">${starSvg()}${starSvg('on')}</span><span class="why">${phrase(starText(s, r.ship))}</span>${fresh[i] ? '<em>新拿到</em>' : !r.stars[i] && had?.[i] ? '<em>之前拿過</em>' : ''}</li>`).join('');
}

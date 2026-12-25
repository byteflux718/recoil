import { GUNNER, SPLITTER } from '../sim/config.ts';
import { clamp } from '../sim/rules.ts';
import type { ShipId } from '../sim/ships.ts';
import type { Enemy } from '../sim/types.ts';
import { SHIPS, type ArtId, type FoeFace, type ShipFace, type Wear } from './cast.ts';
import { line, sheet, squash, stamp, TAU, type Box, type G, type Sheet, type Sprite } from './ink.ts';
import { FOE, OUT } from './palette.ts';

/** 角色怎麼動：零件的擺動、表情、擠壓拉伸。只看遊戲狀態，不會改它。 */
type Art = Sheet<ArtId>;

/** 彈一下：t 是開始後幾秒，回傳 1 → 負 → 0 的阻尼振動 */
export const boing = (t: number): number => (t > 0.5 ? 0 : Math.exp(-11 * t) * Math.cos(27 * t));
/** 每隔幾秒眨一次眼，每隻的節奏不同 */
const blinking = (time: number, id: number): boolean => (time * (0.3 + (id % 5) * 0.03) + id * 0.617) % 1 < 0.035;

export interface FoeLook {
  /** 擺動用的時間 */
  t: number;
  /** 預備攻擊的程度，0 到 1 */
  ready: number;
  /** 嘴或外殼張開的程度，0 到 1 */
  open: number;
  /** 砲管被開火推回來的程度 */
  kick: number;
  face: 'open' | 'blink' | 'hit' | 'aim' | 'dash';
  /** 裂核的眼睛看哪裡（相對身體的角度） */
  look: number;
}
export const CALM: FoeLook = { t: 0, ready: 0, open: 0, kick: 0, face: 'open', look: 0 };

function put(g: G, art: Art, id: ArtId, x: number, y: number, rot = 0, sx = 1, sy = sx): void {
  g.save();
  g.translate(x, y);
  if (rot) g.rotate(rot);
  if (sx !== 1 || sy !== 1) g.scale(sx, sy);
  stamp(g, art.get(id));
  g.restore();
}

/**
 * 常見的姿勢整隻合成一張：場上三四十隻時，一隻貼一張比貼五六個零件快很多。
 * 擺動分成一圈 BEATS 格，第一次用到時才合成。
 */
const BEATS = 8;
const poses = new WeakMap<Art, Map<string, Sprite>>();
function pose(g: G, art: Art, key: string, [x, y, x1, y1]: Box, draw: (g: G) => void): void {
  let all = poses.get(art);
  if (!all) poses.set(art, (all = new Map()));
  let p = all.get(key);
  if (!p) {
    const [c, q] = sheet((x1 - x) * art.s, (y1 - y) * art.s);
    q.setTransform(art.s, 0, 0, art.s, -x * art.s, -y * art.s);
    draw(q);
    all.set(key, (p = { c, x, y, w: c.width / art.s, h: c.height / art.s }));
  }
  stamp(g, p);
}
/**
 * 一直在轉的東西：先畫好一圈的每個角度，之後對齊像素直接貼，比每次旋轉便宜二十倍。
 * turn 是轉多少會重複；正在變形、變大或左右相反時回傳 false，改用平常的畫法。
 */
function spun(g: G, art: Art, key: string, r: number, turn: number, steps: number, draw: (g: G) => void): boolean {
  const m = g.getTransform();
  const k = art.pixel;
  if (Math.abs(m.a - m.d) + Math.abs(m.b + m.c) > k * 0.02 || Math.abs(Math.hypot(m.a, m.b) - k) > k * 0.01) return false;
  const n = ((Math.round((Math.atan2(m.b, m.a) / turn) * steps) % steps) + steps) % steps;
  let all = poses.get(art);
  if (!all) poses.set(art, (all = new Map()));
  const id = `${key}@${n}/${k}`;
  let p = all.get(id);
  if (!p) {
    const size = Math.ceil(r * k) * 2;
    const [c, q] = sheet(size, size);
    q.setTransform(k, 0, 0, k, size / 2, size / 2);
    q.rotate((n / steps) * turn);
    draw(q);
    all.set(id, (p = { c, x: 0, y: 0, w: size, h: size }));
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(p.c, Math.round(m.e) - p.w / 2, Math.round(m.f) - p.h / 2);
  g.setTransform(m);
  return true;
}
/** 擺動到一圈的第幾格；speed 是每秒幾弧度 */
const beat = (t: number, speed: number, n = BEATS): number => ((Math.floor(((t * speed) / TAU) * n) % n) + n) % n;

/** 在目前座標的原點畫一隻敵人，朝右 */
export function drawFoe(g: G, art: Art, kind: Enemy['kind'], o: FoeLook): void {
  const { t, ready } = o;
  const face: FoeFace = o.face === 'hit' ? 'hit' : o.face === 'blink' ? 'blink' : 'open';
  if (kind === 'seeker') {
    const jaw = o.open > 0.66 ? 2 : o.open > 0.25 ? 1 : 0;
    // 眨眼和受擊只有一瞬間，擺動粗一點看不出來
    const n = beat(t, 12, face === 'open' ? BEATS : 2);
    pose(g, art, `seeker/${jaw}/${face}/${n}`, [-33, -33, 31, 33], (q) => {
      const a = (n / (face === 'open' ? BEATS : 2)) * TAU;
      const flap = Math.sin(a) * 0.3;
      put(q, art, 'seeker/tail', 0, Math.sin(a + 1) * 1.5, Math.sin(a + 1) * 0.12);
      put(q, art, 'seeker/wingA', -1, -2, flap);
      put(q, art, 'seeker/wingB', -1, 2, -flap, 1, -1);
      put(q, art, `seeker/${jaw}/${face}`, 0, 0);
    });
  } else if (kind === 'gunner') {
    if (ready === 0 && o.kick < 0.04) {
      const n = beat(t, 8, face === 'open' ? BEATS : 2);
      const a = (n / (face === 'open' ? BEATS : 2)) * TAU;
      pose(g, art, `gunner/${face}/${n}`, [-28, -31, 37, 31], (q) => gunner(q, art, face, Math.sin(a) * 0.34, 0, 0));
    } else {
      gunner(g, art, o.face === 'aim' ? 'aim' : face, Math.sin(t * 8) * 0.34 * (1 - ready), ready, o.kick);
      if (ready > 0) put(g, art, 'spark', 34 - ready * 4 - o.kick * 11, 0, t * 5, 0.18 + ready * 0.62);
    }
  } else if (kind === 'splitter') {
    // 蓄勢時三塊殼整個張開，半單位一格
    const step = Math.round(1 + o.open * 14);
    const plate = face === 'hit' ? 'splitter/plateHit' : 'splitter/plate';
    const edge = 39 + step / 2;
    const plates = (q: G) => {
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3;
        put(q, art, plate, (Math.cos(a) * step) / 2, (Math.sin(a) * step) / 2, a);
      }
    };
    if (step > 1 || face === 'hit' || !spun(g, art, plate, edge, TAU / 3, 24, plates)) pose(g, art, `${plate}/${step}`, [-edge, -edge, edge, edge], plates);
    const wide = o.face === 'aim';
    g.save();
    g.rotate(o.look);
    if (wide) {
      // 盯上目標時眼睛瞪大、瞳孔縮小
      g.scale(1.08 + ready * 0.12, 1.08 + ready * 0.12);
      stamp(g, art.get('splitter/ball'));
      put(g, art, 'splitter/iris', 4, 0, 0, 0.78 - ready * 0.22);
    } else {
      const lid = face === 'hit' ? 'hit' : o.face === 'dash' ? 'angry' : face === 'blink' ? 'blink' : 'sleepy';
      pose(g, art, `eye/${lid}`, [-17, -17, 17, 17], (q) => {
        stamp(q, art.get('splitter/ball'));
        put(q, art, 'splitter/iris', 4, 0);
        stamp(q, art.get(`lid/${lid}`));
      });
    }
    g.restore();
  } else {
    // 嚇得左右亂抖
    const w = Math.sin(t * 15);
    g.save();
    g.rotate(w * 0.3);
    const body = (q: G) => stamp(q, art.get(`mini/${face}`));
    if (face === 'hit' || !spun(g, art, `mini/${face}`, 24, TAU, 40, body)) body(g);
    g.restore();
  }
}
/** 走路時四隻腳交替，瞄準時撐開站穩；kick 是開火把砲管和身體往後推 */
function gunner(g: G, art: Art, face: FoeFace | 'aim', walk: number, ready: number, kick: number): void {
  const brace = ready * 0.35;
  put(g, art, 'gunner/legA', 7, -15.5, -0.7 + walk + brace);
  put(g, art, 'gunner/legA', -13, -13, -2.3 + walk - brace);
  put(g, art, 'gunner/legB', 7, 15.5, 0.7 + walk - brace);
  put(g, art, 'gunner/legB', -13, 13, 2.3 + walk + brace);
  put(g, art, 'gunner/barrel', -ready * 4 - kick * 11, 0, 0, 1, 1 + ready * 0.12 + kick * 0.25);
  put(g, art, `gunner/${face}`, -kick * 5, 0, 0, 1 - kick * 0.14, 1 + kick * 0.12);
}

/** 一隻敵人上一刻的樣子：受擊、開火、張嘴都要記住才能接著動 */
interface Pose {
  hitT: number;
  flash: number;
  aiming: boolean;
  kick: number;
  open: number;
  look: number;
}

export class Troupe {
  private poses = new WeakMap<Enemy, Pose>();

  /** 在 (x,y) 畫一隻活著的敵人 */
  draw(g: G, art: Art, e: Enemy, x: number, y: number, at: { px: number; py: number; time: number; dt: number; reduced: boolean }): void {
    let p = this.poses.get(e);
    if (!p) this.poses.set(e, (p = { hitT: 9, flash: 0, aiming: false, kick: 0, open: 0, look: e.angle }));
    const { time, dt, reduced } = at;
    const soft = reduced ? 0.25 : 1;
    const aiming = e.state === 'aim';
    p.hitT = e.flash > p.flash ? 0 : p.hitT + dt;
    p.flash = e.flash;
    if (p.aiming && !aiming && e.kind === 'gunner') p.kick = 1;
    p.aiming = aiming;
    p.kick *= Math.exp(-8 * dt);

    const t = time * (reduced ? 0.4 : 1) + e.id * 1.7;
    const hit = p.hitT < 0.12;
    const speed = Math.hypot(e.vx, e.vy);
    const dist = Math.hypot(at.px - x, at.py - y);
    let ready = 0;
    let want = 0;
    let face: FoeLook['face'] = hit ? 'hit' : blinking(time, e.id) ? 'blink' : 'open';
    // along 沿著朝向拉長
    let along = 1;
    if (e.kind === 'gunner') {
      ready = aiming ? clamp(1 - e.timer / GUNNER.windup, 0, 1) : 0;
      if (aiming && !hit) face = 'aim';
      along = 1 - ready * 0.07 * soft;
    } else if (e.kind === 'splitter') {
      ready = aiming ? clamp(1 - e.timer / SPLITTER.aim, 0, 1) : 0;
      want = aiming ? 0.35 + 0.65 * ready : 0;
      if (aiming && !hit) face = 'aim';
      else if (e.state === 'dash') {
        if (!hit) face = 'dash';
        along = 1 + 0.2 * soft;
      }
    } else if (e.kind === 'seeker') {
      // 靠近就張大嘴，貼身時連咬
      want = dist < 80 ? 0.5 + 0.5 * Math.sin(time * 26) : dist < 190 ? 1 : 0.32 + 0.3 * Math.sin(t * 3);
      along = 1 + Math.min(0.1, speed / 2600) * soft;
    }
    p.open += (want - p.open) * (1 - Math.exp((dist < 80 ? -40 : -14) * dt));
    // 裂核的眼睛平常盯著玩家，蓄勢後鎖定方向
    const to = e.state === 'move' ? Math.atan2(at.py - y, at.px - x) : e.angle;
    p.look += Math.atan2(Math.sin(to - p.look), Math.cos(to - p.look)) * (1 - Math.exp(-9 * dt));

    // 出場從小彈到大；受擊瞬間被壓扁再彈回來
    const born = e.age < 0.4 ? 1 - boing(e.age * 1.1) * 0.75 : 1;
    const hurt = boing(p.hitT) * 0.34 * soft;
    const shake = e.kind === 'splitter' && aiming ? ready * 2 * soft : hit ? 1.6 * soft : 0;
    g.save();
    g.translate(x + Math.sin(time * 61 + e.id) * shake, y + Math.cos(time * 53 + e.id) * shake);
    if (e.state === 'dash') this.rush(g, e, x);
    g.rotate(e.angle);
    g.scale(born * along * (1 - hurt), (born / Math.sqrt(along)) * (1 + hurt * 0.8));
    drawFoe(g, art, e.kind, { t, ready, open: p.open, kick: p.kick, face, look: p.look - e.angle });
    g.restore();
  }

  /** 衝刺的速度線 */
  private rush(g: G, e: Enemy, seed: number): void {
    g.save();
    g.rotate(Math.atan2(e.vy, e.vx));
    let d = '';
    for (const [y, a, b] of [[-19, 30, 62], [-7, 36, 88], [6, 34, 74], [18, 28, 58]] as const) d += `M${-a} ${y}H${-b - (Math.floor(seed) % 3) * 6}`;
    line(g, new Path2D(d), OUT, 7);
    line(g, new Path2D(d), FOE.splitter[0], 3);
    g.restore();
  }
}

// ---------- 自己的船 ----------

export interface ShipLook {
  id: ShipId;
  wear: Wear;
  face: ShipFace;
  /** 砲管後退幾單位、砲口火焰大小、兩側噴口大小，0 就不畫 */
  back: number;
  muzzle: number;
  thrust: number;
  /** 後面也有一門砲 */
  tail: boolean;
  /** 換火焰形狀用 */
  beat: number;
}

/** 在目前座標的原點畫自己的船，朝右 */
export function drawShip(g: G, art: Art, o: ShipLook): void {
  const s = SHIPS[o.id];
  const flame = (x: number, y: number, a: number, k: number, wide: number) => put(g, art, `flame/${o.beat % 3 as 0 | 1 | 2}`, x, y, a, k, wide);
  if (o.thrust > 0.05) for (const [x, y, a] of s.vents) flame(x, y, a, 0.62 * o.thrust, 0.5 * Math.min(1, o.thrust));
  if (o.muzzle > 0) for (const [x, y] of s.muzzle) flame(x - o.back - 2, y, 0, s.flame * o.muzzle, s.flame * (0.55 + 0.45 * o.muzzle));
  if (o.tail) put(g, art, `${o.id}/gun`, -2, 0, Math.PI, 0.86);
  put(g, art, `${o.id}/gun`, -o.back, 0);
  stamp(g, art.get(`${o.id}/${o.wear}/${o.face}`));
}

/** 船的擠壓拉伸：開火、撞牆、急煞、急轉都推它一下，之後自己彈回來 */
export class Jelly {
  private a = 0;
  private k = 0;
  private t = 9;

  /** 沿 a 方向壓扁 k（負的是拉長）；比正在進行的小就忽略 */
  poke(a: number, k: number): void {
    if (Math.abs(k) < Math.abs(this.k * boing(this.t)) * 0.8) return;
    this.a = a;
    this.k = k;
    this.t = 0;
  }
  step(dt: number): void {
    this.t += dt;
  }
  reset(): void {
    this.t = 9;
  }
  /** 套用到畫布；run 是沿行進方向拉長的程度 */
  apply(g: G, soft: number, heading: number, run: number): void {
    const s = clamp(this.k * boing(this.t) * soft, -0.4, 0.4);
    if (run > 0.005) squash(g, heading, 1 + run * soft, 1 - run * soft * 0.6);
    if (Math.abs(s) > 0.004) squash(g, this.a, 1 - s, 1 + s * 0.8);
  }
}

/** 一段有墨線的線條，介面類的標示都用它 */
export function wire(g: G, p: Path2D, c: string, w: number, alpha = 1): void {
  g.globalAlpha = alpha;
  line(g, p, OUT, w + 3.6);
  line(g, p, c, w);
  g.globalAlpha = 1;
}

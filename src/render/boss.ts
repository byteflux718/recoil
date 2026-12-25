import { BOSS } from '../sim/config.ts';
import { clamp } from '../sim/rules.ts';
import type { Enemy } from '../sim/types.ts';
import { boing } from './acting.ts';
import { at, disc, fill, ink, inside, line, oval, P, star, TAU, type G } from './ink.ts';
import { COLOR, FOE, OUT, WHITE } from './palette.ts';

/** 頭目「奇點」：長角的黑球套著一個大環。全場只有一隻，直接用向量畫，表情才能連續變化。半徑 46。 */
export interface BossLook {
  /** 眼睛張開 0 到 1.2；眉毛 1 是生氣、-1 是驚訝 */
  eye: number;
  brow: number;
  iris: number;
  /** 嘴巴寬度、張開的程度；maw 是深吸時的大洞，0 到 1；grit 是咬緊 */
  mouth: number;
  jaw: number;
  maw: number;
  grit: boolean;
  /** 環的大小、傾斜、轉到哪裡 */
  ring: number;
  tilt: number;
  spin: number;
  rage: boolean;
  /** 打叉的眼睛 */
  dead: boolean;
  white: boolean;
  lookX: number;
  lookY: number;
  time: number;
}
export const GRIN: BossLook = {
  eye: 1, brow: 0.2, iris: 1, mouth: 1, jaw: 1, maw: 0, grit: false, ring: 1, tilt: -0.22, spin: 0, rage: false, dead: false, white: false, lookX: 0, lookY: 4, time: 0,
};

const RING = (() => {
  const p = new Path2D();
  p.ellipse(0, 0, 112, 36, 0, 0, TAU);
  p.ellipse(0, 0, 64, 17, 0, TAU, 0, true);
  return p;
})();
const RING_TOP = (() => {
  const p = new Path2D();
  p.ellipse(0, -4, 108, 32, 0, 0, TAU);
  p.ellipse(0, -1, 74, 20, 0, TAU, 0, true);
  return p;
})();
/** 本體露出來的範圍：環的前半圈要留在上面 */
const BEHIND = (() => {
  const p = new Path2D();
  p.moveTo(-400, -400);
  p.lineTo(400, -400);
  p.lineTo(400, 4);
  p.ellipse(0, 4, 60, 11, 0, 0, Math.PI);
  p.lineTo(-400, 4);
  p.closePath();
  p.moveTo(-400, 400);
  p.lineTo(-400, 4);
  p.ellipse(0, 4, 116, 36, 0, Math.PI, 0, true);
  p.lineTo(400, 4);
  p.lineTo(400, 400);
  p.closePath();
  return p;
})();
/** 發怒時環上長出的刺 */
const SPIKES = (() => {
  const p = new Path2D();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + 0.1;
    const pt = (b: number, k: number): [number, number] => [Math.cos(b) * 112 * k, Math.sin(b) * 36 * k];
    p.moveTo(...pt(a - 0.09, 0.95));
    p.lineTo(...pt(a, 1.24));
    p.lineTo(...pt(a + 0.09, 0.95));
    p.closePath();
  }
  return p;
})();

export function drawBossArt(g: G, o: BossLook): void {
  // 中彈的瞬間整隻換成亮色，臉和墨線照舊
  const [ringA, ringB] = o.white ? ['#ffd3ee', '#ff9ad6'] : o.rage ? ['#ff3fa6', '#8d1470'] : FOE.boss;
  const [skin, dark] = o.white ? ['#b996f0', '#8a62cf'] : o.rage ? ['#a0145c', '#560b3c'] : ['#3b1a5e', '#22103d'];
  g.save();
  g.rotate(o.tilt);
  g.scale(o.ring, o.ring);
  if (o.rage) ink(g, SPIKES, '#ffd0ec', undefined, undefined, 4);
  line(g, RING, OUT, 8);
  fill(g, RING, ringB);
  fill(g, RING_TOP, ringA);
  // 環上的速度線，看得出在轉
  g.setLineDash([46, 52]);
  g.lineDashOffset = -o.spin * 90;
  line(g, oval(0, -3, 92, 26), ringB, 3.4);
  g.setLineDash([24, 60]);
  g.lineDashOffset = -o.spin * 120;
  line(g, oval(0, -4, 101, 30), ringB, 3);
  g.setLineDash([]);
  g.restore();

  g.save();
  g.rotate(o.tilt);
  g.scale(o.ring, o.ring);
  g.clip(BEHIND);
  g.scale(1 / o.ring, 1 / o.ring);
  g.rotate(-o.tilt);
  const horn = o.rage ? 'M18 -38C24 -58 40 -72 62 -74C50 -64 48 -48 41 -27Z' : 'M20 -38C26 -52 38 -62 54 -60C46 -54 44 -44 40 -28Z';
  for (const s of [1, -1]) {
    g.save();
    g.scale(s, 1);
    ink(g, horn, '#efe6ff', '#c3b1f2', [-3, -4], 3.4);
    if (o.rage) inside(g, horn, () => fill(g, 'M40 -90H80V-50L58 -56L52 -62L44 -64Z', ringA));
    g.restore();
  }
  ink(g, disc(0, 0, 46), skin, dark, [0, -10], 4);
  if (o.rage) line(g, 'M-44 -2L-35 -2L-31 5L-24 3M44 -2L35 -1L32 6L25 4M-12 -44L-9 -36L-14 -31', '#ff7cc4', 2.6);
  eye(g, o);
  g.restore();
  if (o.maw > 0.02) maw(g, o);
  else grin(g, o);
}

function eye(g: G, o: BossLook): void {
  const y = -9;
  if (o.dead) {
    ink(g, 'M-31 -8C-24 -30 24 -30 31 -8C22 8 -22 8 -31 -8Z', WHITE, undefined, undefined, 3);
    return line(g, 'M-9 -19L9 -1M9 -19L-9 -1', OUT, 6);
  }
  if (o.eye < 0.14) return line(g, P(`M-29 ${y + 3}C-20 ${y + 12} 20 ${y + 12} 29 ${y + 3}`), OUT, 6);
  const up = -8 - 19 * o.eye;
  const lens = new Path2D(`M-31 -8C-24 ${up} 24 ${up} 31 -8C22 ${-8 + 14 * o.eye} -22 ${-8 + 14 * o.eye} -31 -8Z`);
  const mid = o.brow >= 0 ? -13 + 2 * o.brow : -13 + 21 * o.brow;
  const side = -21 - 3 * Math.abs(o.brow);
  ink(g, lens, WHITE, undefined, undefined, 3);
  inside(g, lens, () => {
    fill(g, disc(o.lookX, y + o.lookY, 12 * o.iris), o.rage ? '#ff3f9a' : '#ffd23f');
    fill(g, oval(o.lookX, y + o.lookY, 4 * o.iris, 10 * o.iris), OUT);
    fill(g, `M-40 -60H40V${side + 7}L0 ${mid - 7}L-40 ${side + 7}Z`, o.rage ? '#560b3c' : '#22103d');
  });
  line(g, `M-34 ${side}L0 ${mid}L34 ${side}`, OUT, 6.5);
}

const zigzag = (n: number, w: number, y0: number, y1: number) => {
  let d = `M${-w} ${y0 - 4}L${-w} ${y0}`;
  for (let i = 0; i < n; i++) d += `L${-w + ((i + 0.5) / n) * w * 2} ${y1}L${-w + ((i + 1) / n) * w * 2} ${y0}`;
  return `${d}L${w} ${y0 - 4}Z`;
};
function grin(g: G, o: BossLook): void {
  const w = 29 * o.mouth;
  const deep = 25 * o.jaw;
  const jaw = new Path2D(`M${-w} 17C${-w * 0.62} 24 ${w * 0.62} 24 ${w} 17C${w * 0.93} ${17 + deep * 0.7} ${w * 0.48} ${17 + deep} 0 ${17 + deep}C${-w * 0.48} ${17 + deep} ${-w * 0.93} ${17 + deep * 0.7} ${-w} 17Z`);
  ink(g, jaw, o.rage ? '#3d0628' : '#7c1552', undefined, undefined, 3);
  inside(g, jaw, () => {
    if (o.grit) {
      // 咬緊：整排牙，中間一條縫
      fill(g, 'M-40 10H40V60H-40Z', WHITE);
      line(g, `M-40 ${19 + deep * 0.5}H40M-18 10V60M-6 10V60M6 10V60M18 10V60`, OUT, 2.6);
      return;
    }
    fill(g, zigzag(4, w + 1, 18, 18 + Math.min(14, deep * 0.6)), WHITE);
    g.save();
    g.translate(0, 34 + deep);
    g.scale(1, -1);
    fill(g, zigzag(4, w * 0.8, 16, 16 + Math.min(10, deep * 0.36)), WHITE);
    g.restore();
  });
}
/** 深吸時整個下半身變成一個洞 */
function maw(g: G, o: BossLook): void {
  const k = o.maw;
  const rx = 18 + 17 * k;
  const ry = 9 + 18 * k;
  const y = 21;
  ink(g, oval(0, y, rx, ry), '#4a0c33', undefined, undefined, 4);
  inside(g, oval(0, y, rx, ry), () => {
    for (let i = 0; i < 3; i++) {
      const f = 1 - ((o.time * 1.6 + i / 3) % 1);
      line(g, oval(0, y, rx * f, ry * f), FOE.boss[0], 3.2 * f + 1);
    }
    fill(g, oval(0, y, rx * 0.26, ry * 0.26), OUT);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.31;
      const q = (b: number, m: number): [number, number] => [Math.cos(b) * rx * m, y + Math.sin(b) * ry * m];
      const p = new Path2D();
      p.moveTo(...q(a - 0.24, 1.08));
      p.lineTo(...q(a, 0.66));
      p.lineTo(...q(a + 0.24, 1.08));
      ink(g, p, WHITE, undefined, undefined, 1.4);
    }
  });
}

/** 記住上一刻，讓表情平滑變化 */
export class BossActor {
  private now: BossLook = { ...GRIN };
  private flash = 0;
  private hitT = 9;
  private mode = '';
  /** 這一招開始、或剛放完一招後過了多久 */
  private since = 0;

  draw(g: G, e: Enemy, x: number, y: number, flip: boolean, player: { x: number; y: number }, time: number, dt: number, reduced: boolean): void {
    const b = e.boss!;
    const n = this.now;
    const soft = reduced ? 0.25 : 1;
    const k = clamp(1 - b.t / b.dur, 0, 1);
    if (this.mode !== b.mode) {
      this.mode = b.mode;
      this.since = 0;
    } else this.since += dt;
    this.hitT = e.flash > this.flash ? 0 : this.hitT + dt;
    this.flash = e.flash;

    const want: BossLook = { ...GRIN, rage: b.rage, brow: b.rage ? 1.6 : 0.2, tilt: -0.22 + Math.sin(time * 1.3) * 0.05 * soft };
    let sx = 1;
    let sy = 1;
    let shake = 0;
    let bob = Math.sin(time * 2.1) * 3 * soft;
    let speed = b.rage ? 1.7 : 1;
    if (b.mode === 'rest') {
      // 剛放完一招會得意地笑；其他時候偶爾眨眼
      if (this.since < 0.5) Object.assign(want, { jaw: 1.35, mouth: 1.1 });
      else if ((time * 0.31) % 1 < 0.04) want.eye = 0;
    } else if (b.mode === 'ring') {
      // 憋氣：環縮緊、咬牙、整個鼓起來發抖
      Object.assign(want, { eye: 0.62, brow: 1.4, grit: true, jaw: 0.72, mouth: 1.05, iris: 0.8, ring: 1 - 0.13 * k });
      sx = 1 + 0.09 * k;
      sy = 1 - 0.05 * k;
      shake = 2.4 * k * soft;
      speed = 1 + 4 * k;
    } else if (b.mode === 'inhale') {
      // 深吸：瞇著眼，下半身變成一個洞
      Object.assign(want, { eye: 0.42, brow: -0.25, maw: 0.55 + 0.45 * k, ring: 0.96 + 0.05 * Math.sin(time * 14) * soft });
      sy = 1 + (0.05 + 0.03 * Math.sin(time * 14)) * soft;
      sx = 1 / sy;
      speed = -3.4;
    } else if (b.mode === 'barrage') {
      // 大吼著指揮轟炸：眼睛瞪大、環劇烈搖晃，每一發跳一下
      Object.assign(want, { eye: 1.25, brow: -0.7, iris: 0.55, jaw: 1.55, mouth: 1.12, tilt: -0.22 + Math.sin(time * 9) * 0.22 * soft });
      const beat = ((b.dur - b.t) / BOSS.barrageGap) % 1;
      bob = -10 * Math.abs(Math.sin(beat * Math.PI)) * soft;
      sy = 1 + 0.08 * Math.sin(beat * TAU) * soft;
      sx = 1 / sy;
    }
    // 剛射出一圈：環往外彈開
    const pop = b.mode === 'rest' && this.since < 0.4 ? boing(this.since) * 0.2 * soft : 0;

    const to = flip ? Math.atan2(player.x - x, player.y - y) : Math.atan2(player.y - y, player.x - x);
    want.lookX = Math.cos(to) * 8;
    want.lookY = 1 + Math.sin(to) * 4;
    const ease = 1 - Math.exp(-13 * dt);
    for (const key of ['eye', 'brow', 'iris', 'mouth', 'jaw', 'maw', 'ring', 'tilt', 'lookX', 'lookY'] as const) n[key] += (want[key] - n[key]) * ease;
    // 眨眼要快
    if (want.eye === 0) n.eye = 0;
    n.grit = want.grit;
    n.rage = b.rage;
    n.spin += dt * speed * (reduced ? 0.4 : 1);
    n.time = time * (reduced ? 0.4 : 1);
    n.white = this.hitT < 0.06 && !reduced;

    let size = 1 + pop;
    if (b.mode === 'intro') {
      size = this.intro(g, x, y, k, time, n);
      if (size <= 0) return;
    }
    const jolt = boing(this.hitT) * 0.045 * soft;
    g.save();
    g.translate(x + Math.sin(time * 67) * shake, y + Math.cos(time * 59) * shake);
    // 直向的每日挑戰座標對調，臉還是要朝上
    if (flip) g.transform(0, 1, 1, 0, 0, 0);
    g.translate(0, bob);
    g.scale(size * sx * (1 + jolt), size * sy * (1 - jolt));
    drawBossArt(g, n);
    g.restore();
    if (b.mode === 'ring') tellRing(g, e, x, y);
  }

  /** 登場：先裂開一個洞，閉著眼鑽出來，最後猛然睜眼 */
  private intro(g: G, x: number, y: number, k: number, time: number, n: BossLook): number {
    const hole = k < 0.25 ? k / 0.25 : clamp(1 - (k - 0.45) / 0.2, 0, 1);
    if (hole > 0.01) at(g, x, y, time * 1.6, hole * 1.7, () => {
      ink(g, star(11, 40, 62, 0, (i) => 0.86 + 0.28 * Math.sin(i * 2.4)), '#3b1a5e', undefined, undefined, 4);
      fill(g, star(11, 26, 42, 0.2), OUT);
    });
    if (k < 0.2) return 0;
    const awake = k > 0.62;
    n.eye = awake ? 1.25 - 0.25 * clamp((k - 0.62) / 0.2, 0, 1) : 0;
    n.brow = awake ? 1 : 0;
    n.jaw = awake ? 1.3 : 0.45;
    n.mouth = awake ? 1.1 : 0.7;
    n.maw = 0;
    n.grit = false;
    n.ring = awake ? 1 + boing((k - 0.62) * 2) * 0.3 : 0.55;
    n.lookX = 0;
    n.lookY = 3;
    const grow = clamp((k - 0.2) / 0.25, 0, 1);
    return awake ? 1 + boing((k - 0.62) * 2) * 0.16 : grow < 1 ? 0.95 * grow * (1.25 - 0.25 * grow) : 0.95;
  }
}

/** 環形彈幕預告：帶刺的弧是會射出子彈的方向，兩條綠線之間是缺口 */
export function tellRing(g: G, e: Enemy, x: number, y: number): void {
  const b = e.boss!;
  const k = clamp(1 - b.t / b.dur, 0, 1);
  const half = BOSS.ringGap / 2;
  const rr = e.r + 30 + 14 * (1 - k);
  const arc = new Path2D();
  arc.arc(x, y, rr, b.gap + half, b.gap - half + TAU);
  const thorns = new Path2D();
  for (let i = 0; i < BOSS.ringShots; i++) {
    const a = b.gap + (i / BOSS.ringShots) * TAU;
    if (Math.abs(Math.atan2(Math.sin(a - b.gap), Math.cos(a - b.gap))) < half) continue;
    const q = rr + 10 + 13 * k;
    thorns.moveTo(x + Math.cos(a - 0.07) * rr, y + Math.sin(a - 0.07) * rr);
    thorns.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    thorns.lineTo(x + Math.cos(a + 0.07) * rr, y + Math.sin(a + 0.07) * rr);
  }
  g.lineCap = 'butt';
  line(g, thorns, OUT, 5);
  line(g, arc, OUT, 11 + 4 * k);
  line(g, arc, k > 0.75 && Math.floor(b.t * 24) % 2 ? WHITE : COLOR.threat, 4 + 5 * k);
  fill(g, thorns, COLOR.threat);
  g.lineCap = 'round';
  const gate = new Path2D();
  for (const a of [b.gap - half, b.gap + half]) {
    gate.moveTo(x + Math.cos(a) * (rr - 6), y + Math.sin(a) * (rr - 6));
    gate.lineTo(x + Math.cos(a) * (rr + 80), y + Math.sin(a) * (rr + 80));
  }
  line(g, gate, OUT, 9);
  line(g, gate, COLOR.shard, 4);
}

/** 擊破演出，t 是擊破後幾秒：先愣住打叉、鼓脹發抖，再炸開 */
export const FALL = 0.62;
export function drawBossFall(g: G, t: number, reduced: boolean): void {
  if (t > FALL) return;
  const k = t / FALL;
  const soft = reduced ? 0.2 : 1;
  g.translate(Math.sin(t * 80) * 5 * k * soft, Math.cos(t * 70) * 5 * k * soft);
  const s = 1 + 0.32 * k * k;
  g.scale(s * (1 + 0.06 * Math.sin(t * 60) * soft), s * (1 - 0.06 * Math.sin(t * 60) * soft));
  drawBossArt(g, {
    ...GRIN, rage: true, dead: true, mouth: 0.62, jaw: 1.1 + 0.3 * Math.sin(t * 45), ring: 1 + 0.12 * k, tilt: -0.22 + Math.sin(t * 38) * 0.25 * soft, spin: t * 6,
    white: !reduced && k > 0.2 && Math.floor(t * 18) % 2 === 1,
  });
}

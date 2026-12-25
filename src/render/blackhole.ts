import { BOSS } from '../sim/config.ts';
import { clamp, lerp } from '../sim/rules.ts';
import type { Enemy } from '../sim/types.ts';
import type { Painter } from './bake.ts';
import type { Kit } from './models.ts';
import { Noise, sheet, smooth, type Chore } from './noise.ts';
import { COLOR } from './palette.ts';
import { Space } from './space.ts';

const TAU = Math.PI * 2;
/** 吸積盤的外緣是本體半徑的幾倍、壓扁的比例、傾斜角度 */
const REACH = 3;
const FLAT = 0.36;
const TILT = -0.32;
/** 吸積盤內緣（貼圖比例），剛好貼著黑洞 */
const INNER = 0.34;
/** 背景被扭曲的範圍，是本體半徑的幾倍 */
const BEND = 3.6;

/** 吸積盤：沿著旋轉方向拉長的氣流，內圈白熱、外圈暗紫 */
function* disk(size: number, seed: number, fierce: number): Chore<HTMLCanvasElement> {
  const [c, ctx] = sheet(size, size);
  const n = c.width;
  const img = ctx.createImageData(n, n);
  const f = new Noise(seed);
  for (let y = 0, i = 0; y < n; y++) {
    if (y % 8 === 7) yield;
    for (let x = 0; x < n; x++, i += 4) {
      const u = (x + 0.5) / n * 2 - 1;
      const v = (y + 0.5) / n * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      if (r > 1 || r < INNER) continue;
      const a = Math.atan2(v, u) + 2.6 * Math.log(r);
      const cx = Math.cos(a) * 1.7;
      const cy = Math.sin(a) * 1.7;
      const streak = f.fbm(cx + r * 11 + 20, cy - r * 9 + 20, 4);
      const clump = f.fbm(cx * 1.2 + 70, cy * 1.2 + r * 3, 3);
      const t = 1 - (r - INNER) / (1 - INNER);
      const heat = t ** 1.05 * (0.42 + smooth(0.32, 0.72, streak) * 1.25) * (0.62 + clump * (0.8 + fierce));
      const e = clamp(heat, 0, 1.25);
      const alpha = smooth(INNER, INNER + 0.05, r) * smooth(1, 0.66, r) * clamp(0.2 + e * 1.6, 0, 1) * smooth(0.25, 0.5, streak + t * 0.45);
      // 暗紫、洋紅、粉白
      img.data[i] = lerp(70, 226, smooth(0, 0.45, e)) + smooth(0.45, 1, e) * 40;
      img.data[i + 1] = lerp(24, 62, smooth(0, 0.45, e)) + smooth(0.4, 0.95, e) * 178;
      img.data[i + 2] = lerp(112, 178, smooth(0, 0.45, e)) + smooth(0.45, 1, e) * 62;
      img.data[i + 3] = alpha * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** 虹膜：由外往內的細絲 */
function iris(size: number, hot: boolean): HTMLCanvasElement {
  const [c, ctx] = sheet(size, size);
  const n = c.width;
  const img = ctx.createImageData(n, n);
  const f = new Noise(5);
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i += 4) {
      const u = (x + 0.5) / n * 2 - 1;
      const v = (y + 0.5) / n * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      if (r > 1) continue;
      const a = Math.atan2(v, u);
      const s = f.fbm(Math.cos(a) * 5 + 9, Math.sin(a) * 5 + 9 + r * 0.9, 3);
      const e = smooth(0.3, 0.7, s) * (1 - r * 0.45) + smooth(0.55, 0.3, r) * 0.5;
      // 平時是冷的紫，發怒和出招時燒成粉白
      img.data[i] = hot ? 150 + e * 130 : 90 + e * 150;
      img.data[i + 1] = hot ? 30 + e * 200 : 24 + e * 130;
      img.data[i + 2] = hot ? 90 + e * 160 : 110 + e * 160;
      img.data[i + 3] = smooth(1, 0.82, r) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** 柔邊的光，只給吸積盤和重擊這類真的在發光的東西 */
export function halo(color: string): HTMLCanvasElement {
  const [c, g] = sheet(96, 96);
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grad.addColorStop(0, `${color}cc`);
  grad.addColorStop(0.35, `${color}44`);
  grad.addColorStop(1, `${color}00`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  return c;
}

export class BlackHole {
  private calm: HTMLCanvasElement | null = null;
  private wild: HTMLCanvasElement | null = null;
  private eye: HTMLCanvasElement | null = null;
  private eyeHot: HTMLCanvasElement | null = null;
  private light: HTMLCanvasElement | null = null;
  private spin = 0;
  private open = 0;
  private claws = 0;
  private lookX = 0;
  private lookY = 0;

  private job: Chore<void> | null = null;

  /** 分段準備貼圖，做到 deadline 為止；都好了回傳 false。k 是每單位幾像素 */
  prepare(k: number, deadline: number): boolean {
    if (this.light) return false;
    this.job ??= this.build(k);
    while (!this.job.next().done) if (performance.now() >= deadline) return true;
    this.job = null;
    return false;
  }

  private *build(k: number): Chore<void> {
    const size = Math.min(420, 46 * REACH * 2 * k);
    this.calm = yield* disk(size, 21, 0.2);
    this.wild = yield* disk(size, 58, 1);
    yield;
    this.eye = iris(72, false);
    this.eyeHot = iris(72, true);
    this.light = halo('#d63fb4');
  }

  private patch: CanvasRenderingContext2D | null = null;
  private age = 0;
  private drawn = 0;

  /** 黑洞周圍被扭曲的星空。扭曲很慢，所以每四個畫面才重畫一次小圖，其他時候只貼上 */
  lens(ctx: CanvasRenderingContext2D, space: Space, x: number, y: number, r: number, ox: number, oy: number, dpr: number): void {
    const half = r * BEND;
    // 背景本來就是柔的，一半解析度就夠
    const k = dpr * 0.5;
    const size = Math.ceil(half * 2 * k);
    if (!this.patch || this.patch.canvas.width < size) this.patch = sheet(size * 1.1, size * 1.1)[1];
    const { patch } = this;
    if (this.age++ % 4 === 0 || Math.abs(this.drawn - r) > r * 0.04) {
      this.drawn = r;
      patch.setTransform(1, 0, 0, 1, 0, 0);
      patch.clearRect(0, 0, patch.canvas.width, patch.canvas.height);
      patch.setTransform(k, 0, 0, k, (half - x) * k, (half - y) * k);
      this.warp(patch, space, x, y, r, ox, oy);
    }
    ctx.drawImage(patch.canvas, 0, 0, size, size, x - half, y - half, half * 2, half * 2);
  }

  /** 越靠近中心，看到的越是另一邊的星空 */
  private warp(ctx: CanvasRenderingContext2D, space: Space, x: number, y: number, r: number, ox: number, oy: number): void {
    const p = space.plate;
    if (!p) return;
    const L = ox * 0.25 - Space.margin;
    const T = oy * 0.25 - Space.margin;
    const bands = [BEND, 3.1, 2.7, 2.35, 2.05, 1.8];
    bands.forEach((outer, i) => {
      const inner = bands[i + 1] ?? 1;
      const mid = (outer + inner) / 2;
      // 重力透鏡：看到的半徑 θ 對應原本的 θ − E²/θ
      const zoom = 1 + (1 / Math.max(0.2, 1 - 1.75 / (mid * mid)) - 1) * Math.min(1, (BEND - mid) / 0.9);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, outer * r, 0, TAU);
      ctx.arc(x, y, inner * r, 0, TAU, true);
      ctx.clip();
      ctx.drawImage(p.canvas, x + (L - x) * zoom, y + (T - y) * zoom, p.w * zoom, p.h * zoom);
      ctx.restore();
    });
    // 越靠近越暗，順便蓋掉一圈圈扭曲之間的接縫
    const dark = ctx.createRadialGradient(x, y, r, x, y, r * BEND);
    dark.addColorStop(0, '#04010aee');
    dark.addColorStop(0.5, '#04010a88');
    dark.addColorStop(1, '#04010a00');
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(x, y, r * BEND, 0, TAU);
    ctx.fill();
  }

  draw(
    pen: Painter, kit: Kit, e: Enemy, x: number, y: number, look: { x: number; y: number }, time: number, dt: number, calm: boolean,
  ): void {
    const { ctx } = pen;
    const b = e.boss!;
    const grow = b.mode === 'intro' ? clamp(1 - b.t / b.dur, 0.02, 1) ** 2 : 1;
    const k = clamp(1 - b.t / b.dur, 0, 1);
    const inhale = b.mode === 'inhale';
    const beat = inhale ? 1 - 0.07 * Math.sin(time * 22) * (calm ? 0.3 : 1) : 1 + 0.02 * Math.sin(time * 4);
    const r = e.r * grow * beat;
    const rate = (b.rage ? 1.5 : 0.8) * (inhale ? 3.2 : b.mode === 'ring' ? 1.7 : 1) * (calm ? 0.35 : 1);
    this.spin = b.mode === 'intro' && b.t > b.dur - 0.05 ? 0 : this.spin + rate * dt;
    const ease = 1 - Math.exp(-7 * dt);
    const want = b.mode === 'intro' ? smooth(0.65, 1, k) * 0.6 : b.mode === 'rest' ? 0.42 : inhale ? 1 : 0.85;
    this.open += (want - this.open) * ease;
    this.claws += ((b.rage ? 1 : 0) - this.claws) * (1 - Math.exp(-3 * dt));
    const d = Math.hypot(look.x - x, look.y - y) || 1;
    this.lookX += (((look.x - x) / d) * r * 0.15 - this.lookX) * ease;
    this.lookY += (((look.y - y) / d) * r * 0.15 - this.lookY) * ease;

    if (this.prepare(kit.s, performance.now() + 10)) {
      // 通常早就準備好了；真的來不及就先畫黑洞本體，不停下來等
      pen.reset();
      ctx.fillStyle = '#030208';
      ctx.strokeStyle = '#ffe3f8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      return;
    }
    const tex = b.rage ? this.wild! : this.calm!;
    // 深吸時盤面被拉向中心：變窄、變亮
    const size = r * REACH * (inhale ? 1.12 - 0.2 * k : 1);
    const wobble = b.rage && !calm ? Math.sin(time * 9) * 0.03 : 0;
    const tilt = TILT + wobble;

    pen.reset();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (b.rage ? 0.75 : 0.5) * grow;
    ctx.drawImage(this.light!, x - r * 2.5, y - r * 1.9, r * 5, r * 3.8);
    if (inhale) {
      // 往中心捲的氣流
      const f = 1 - ((time * 0.9) % 1);
      ctx.globalAlpha = 0.3 * Math.sin(f * Math.PI);
      pen.at(x, y, -this.spin * 0.6, (r * (1.3 + f * 1.3)) / tex.width);
      ctx.drawImage(tex, -tex.width, -tex.height, tex.width * 2, tex.height * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    const sheetAt = (squash: number, turn: number, scale: number) => {
      pen.at(x, y, tilt, 1, squash);
      ctx.rotate(turn);
      ctx.drawImage(tex, -size * scale, -size * scale, size * 2 * scale, size * 2 * scale);
    };
    // 後半的盤面被重力彎到上方，變成包住黑洞的光環
    sheetAt(FLAT, this.spin, 1);
    sheetAt(0.94, this.spin * 0.8 + 1, 0.56);

    // 事件視界：這個黑色圓就是碰撞範圍
    pen.reset();
    ctx.fillStyle = '#030208';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    this.drawEye(pen, b.mode, x, y, r, b.rage, k, time, calm);
    ctx.lineWidth = Math.max(1, r * 0.055);
    ctx.strokeStyle = '#ffe3f8';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.01, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = r * 0.12;
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#ff7fdc';
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 前半的盤面橫過下緣
    ctx.save();
    pen.at(x, y, tilt, 1, FLAT);
    ctx.beginPath();
    ctx.rect(-size, r * 0.9, size * 2, size);
    ctx.clip();
    ctx.rotate(this.spin);
    ctx.drawImage(tex, -size, -size, size * 2, size * 2);
    ctx.restore();

    if (this.claws > 0.02) {
      const sprite = kit.part('claw');
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.4 + e.angle * 0.12;
        const grip = Math.sin(time * 2.6 + i * 1.9) * 0.12 * (calm ? 0.3 : 1);
        const out = r * (0.5 + 0.28 * this.claws + grip * 0.2);
        // 從裡面伸出來，尖端勾回邊緣
        pen.put(sprite, x + Math.cos(a) * out, y + Math.sin(a) * out, a + (i % 2 ? 0.3 : -0.3) + grip, this.claws * 1.45 * grow, i % 2 === 1);
      }
      pen.reset();
    }
    if (e.flash > 0) {
      ctx.globalAlpha = calm ? 0.2 : 0.5;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = r * 0.14;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.97, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private drawEye(pen: Painter, mode: string, x: number, y: number, r: number, rage: boolean, k: number, time: number, calm: boolean): void {
    const { ctx } = pen;
    const cx = x + this.lookX;
    const cy = y + this.lookY - r * 0.1;
    if (mode === 'inhale') {
      // 張開的喉嚨：一圈圈往內縮
      ctx.lineWidth = r * 0.05;
      for (let i = 0; i < 4; i++) {
        const f = 1 - ((time * 1.5 + i / 4) % 1);
        ctx.globalAlpha = (1 - f) * 0.9;
        ctx.strokeStyle = '#ff86dd';
        ctx.beginPath();
        ctx.arc(x + this.lookX * (1 - f), y + this.lookY * (1 - f), r * f * 0.95, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const eyes: [number, number, number][] = mode === 'barrage' ? [[0, -0.52, 0.5], [-0.46, -0.02, 0.5], [0.46, -0.02, 0.5]] : [[0, 0, 1]];
    for (const [ox, oy, s] of eyes) {
      const w = r * 0.64 * s;
      const open = Math.max(0.06, this.open) * (rage ? 1.1 : 1);
      pen.at(cx + ox * r, cy + oy * r, 0, 1, 1);
      ctx.drawImage(rage || mode === 'ring' ? this.eyeHot! : this.eye!, -w, -w * open, w * 2, w * 2 * open);
      ctx.fillStyle = '#05010a';
      ctx.beginPath();
      const slit = mode === 'inhale' ? 0.62 : mode === 'ring' ? 0.12 + 0.12 * k : 0.2;
      ctx.ellipse(this.lookX * 0.25, this.lookY * 0.25, w * slit, w * open * (mode === 'inhale' ? 0.62 : 0.86), 0, 0, TAU);
      ctx.fill();
    }
    pen.reset();
    if (rage) {
      // 裂縫從邊緣往內
      ctx.strokeStyle = '#ffd6f4';
      ctx.lineWidth = Math.max(1, r * 0.035);
      ctx.globalAlpha = calm ? 0.8 : 0.65 + 0.35 * Math.sin(time * 13);
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * TAU) / 5 + 0.7;
        ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.lineTo(x + Math.cos(a + 0.16) * r * 0.86, y + Math.sin(a + 0.16) * r * 0.86);
        ctx.lineTo(x + Math.cos(a - 0.05) * r * 0.76, y + Math.sin(a - 0.05) * r * 0.76);
        ctx.lineTo(x + Math.cos(a + 0.1) * r * 0.62, y + Math.sin(a + 0.1) * r * 0.62);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** 環形彈幕預告：帶刺的弧是會射出子彈的方向，兩條綠線之間是缺口 */
  tellRing(ctx: CanvasRenderingContext2D, e: Enemy, x: number, y: number): void {
    const b = e.boss!;
    const k = clamp(1 - b.t / b.dur, 0, 1);
    const half = BOSS.ringGap / 2;
    const rr = e.r + 30 + 14 * (1 - k);
    const arc = (w: number, color: string, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(x, y, rr, b.gap + half, b.gap - half + TAU);
      ctx.stroke();
    };
    ctx.lineCap = 'butt';
    arc(10 + 5 * k, '#08040c', 0.75);
    arc(4 + 5 * k, COLOR.threat, 0.45 + 0.55 * k);
    ctx.fillStyle = COLOR.threat;
    ctx.beginPath();
    for (let i = 0; i < BOSS.ringShots; i++) {
      const a = b.gap + (i / BOSS.ringShots) * TAU;
      if (Math.abs(Math.atan2(Math.sin(a - b.gap), Math.cos(a - b.gap))) < half) continue;
      const p = rr + 4;
      const q = rr + 10 + 10 * k;
      ctx.moveTo(x + Math.cos(a - 0.05) * p, y + Math.sin(a - 0.05) * p);
      ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      ctx.lineTo(x + Math.cos(a + 0.05) * p, y + Math.sin(a + 0.05) * p);
    }
    ctx.fill();
    ctx.lineCap = 'round';
    for (const [w, color] of [[7, '#08040c'], [3, COLOR.shard]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const a of [b.gap - half, b.gap + half]) {
        ctx.moveTo(x + Math.cos(a) * (rr - 6), y + Math.sin(a) * (rr - 6));
        ctx.lineTo(x + Math.cos(a) * (rr + 80), y + Math.sin(a) * (rr + 80));
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

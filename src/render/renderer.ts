import { HEAVY, SPAWN, SPLITTER, GUNNER, BOSS } from '../sim/config.ts';
import { forecast } from '../sim/handling.ts';
import { clamp, lerp } from '../sim/rules.ts';
import type { Enemy, World } from '../sim/types.ts';
import type { Effects } from './effects.ts';
import { drawHull } from './hulls.ts';
import { COLOR, ENEMY_COLOR } from './palette.ts';

const TAU = Math.PI * 2;
const MARGIN = 8;

export interface Insets {
  top: number; right: number; bottom: number; left: number;
}
export interface FrameOptions {
  /** 兩個模擬步之間的內插比例 */
  alpha: number;
  crosshair: { x: number; y: number } | null;
  /** 開始畫面的方向說明 */
  demo: boolean;
  time: number;
}

/** 把世界畫到畫布上。只讀狀態，不修改遊戲。 */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private glows = new Map<string, HTMLCanvasElement>();
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;
  /** 掉幀時會調低，最低到 1 倍解析度 */
  maxDpr = 2;
  scale = 1;
  offX = 0;
  offY = 0;
  worldW = 1;
  worldH = 1;
  /** 每日挑戰的固定場地；null 時場地大小跟著視窗 */
  arena: { w: number; h: number } | null = null;
  /** 直向螢幕顯示橫向的固定場地：畫面的 x、y 對調，遊戲規則完全不變 */
  flip = false;

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
  }

  /** 依視窗大小決定場地。小螢幕看到的場地較小，物件才不會縮到看不清楚。 */
  resize(cssW: number, cssH: number, deviceRatio: number, inset: Insets): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = Math.max(1, Math.min(deviceRatio, this.maxDpr));
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    const w = Math.max(80, cssW - inset.left - inset.right - MARGIN * 2);
    const h = Math.max(80, cssH - inset.top - inset.bottom - MARGIN * 2);
    if (this.arena) {
      const { w: aw, h: ah } = this.arena;
      this.flip = h > w;
      const [sw, sh] = this.flip ? [ah, aw] : [aw, ah];
      this.scale = Math.min(w / sw, h / sh);
      this.offX = inset.left + MARGIN + (w - sw * this.scale) / 2;
      this.offY = inset.top + MARGIN + (h - sh * this.scale) / 2;
      this.worldW = aw;
      this.worldH = ah;
      return;
    }
    this.flip = false;
    this.scale = Math.max(0.72, Math.sqrt((w * h) / 920000));
    // 極小的視窗仍保留最低限度的場地
    this.scale = Math.min(this.scale, Math.min(w, h) / 380);
    this.offX = inset.left + MARGIN;
    this.offY = inset.top + MARGIN;
    this.worldW = w / this.scale;
    this.worldH = h / this.scale;
  }

  toWorld(x: number, y: number): { x: number; y: number } {
    const a = (x - this.offX) / this.scale;
    const b = (y - this.offY) / this.scale;
    return this.flip ? { x: b, y: a } : { x: a, y: b };
  }

  toScreen(x: number, y: number): { x: number; y: number } {
    const [a, b] = this.flip ? [y, x] : [x, y];
    return { x: a * this.scale + this.offX, y: b * this.scale + this.offY };
  }

  /** 螢幕上的角度換成場地裡的角度 */
  toWorldAngle(a: number): number {
    return this.flip ? Math.PI / 2 - a : a;
  }

  private glow(color: string, x: number, y: number, r: number, alpha: number): void {
    let g = this.glows.get(color);
    if (!g) {
      g = document.createElement('canvas');
      g.width = g.height = 96;
      const c = g.getContext('2d')!;
      const grad = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      grad.addColorStop(0, `${color}cc`);
      grad.addColorStop(0.35, `${color}44`);
      grad.addColorStop(1, `${color}00`);
      c.fillStyle = grad;
      c.fillRect(0, 0, 96, 96);
      this.glows.set(color, g);
    }
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(g, x - r, y - r, r * 2, r * 2);
    this.ctx.globalAlpha = 1;
  }

  draw(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx } = this;
    const k = this.dpr * this.scale;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    const s = fx.shake * fx.shake * 20;
    const sx = Math.sin(o.time * 71) * s + fx.kickX;
    const sy = Math.cos(o.time * 83) * s + fx.kickY;
    if (this.flip) ctx.setTransform(0, k, k, 0, this.offX * this.dpr + sy * k, this.offY * this.dpr + sx * k);
    else ctx.setTransform(k, 0, 0, k, this.offX * this.dpr + sx * k, this.offY * this.dpr + sy * k);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    fx.grid.draw(ctx);
    this.drawDanger(world, fx, o);
    this.drawWalls(world, fx);
    this.drawTrail(fx, world.ship === 'puck');
    this.drawFlames(world, o);
    this.drawZones(world);
    this.drawShards(world, o);
    this.drawWarnings(world, o);
    this.drawTelegraphs(world, o);
    this.drawParticles(fx);
    this.drawShots(world, o);
    for (const e of world.enemies) if (e.boss) this.drawBoss(e, o, fx);
    for (const e of world.enemies) if (!e.boss) this.drawEnemy(e, o);
    this.drawEnemyShots(world, o);
    if (fx.shipVisible && !world.demo && !world.over) this.drawForecast(world);
    if (fx.shipVisible) this.drawShip(world, fx, o);
    this.drawRings(fx);
    this.drawPopups(fx);
    if (o.demo) this.drawDemoArrows(world);
    if (o.crosshair) this.drawCrosshair(o.crosshair.x, o.crosshair.y, world);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const white = fx.reduced ? 0 : fx.heavyFlash * 0.12 + Math.max(0, fx.hurtFlash - 0.8) * 1.2;
    if (white > 0) {
      ctx.globalAlpha = white;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, this.cssW, this.cssH);
      ctx.globalAlpha = 1;
    }
  }

  private drawWalls(world: World, fx: Effects): void {
    const { ctx } = this;
    const danger = world.player.hp === 1 && !world.demo;
    ctx.strokeStyle = danger ? COLOR.threat : '#3d6bff';
    ctx.globalAlpha = 0.16 + fx.hurtFlash * 0.3;
    ctx.lineWidth = 9;
    ctx.strokeRect(0, 0, world.w, world.h);
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, world.w, world.h);
    ctx.globalAlpha = 1;
  }

  /** twin：冰壺在冰上留下兩道刻痕，其他船是一條尾跡 */
  private drawTrail(fx: Effects, twin: boolean): void {
    const { ctx } = this;
    const t = fx.trail;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = COLOR.ship;
    // 半透明線段的圓頭會疊出一顆顆亮點，所以這裡用平頭
    ctx.lineCap = 'butt';
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1]!;
      const b = t[i]!;
      ctx.globalAlpha = b.life * b.life * 0.42;
      ctx.lineWidth = twin ? 3 : 1 + b.life * 11;
      ctx.beginPath();
      if (twin) {
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const ox = ((b.y - a.y) / d) * 9;
        const oy = (-(b.x - a.x) / d) * 9;
        for (const k of [1, -1]) {
          ctx.moveTo(a.x + ox * k, a.y + oy * k);
          ctx.lineTo(b.x + ox * k, b.y + oy * k);
        }
      } else {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawShards(world: World, o: FrameOptions): void {
    const { ctx } = this;
    for (const s of world.shards) {
      // 快消失時閃爍
      if (s.life < 1.5 && Math.floor(s.life * 8) % 2 === 0) continue;
      const x = lerp(s.px, s.x, o.alpha);
      const y = lerp(s.py, s.y, o.alpha);
      this.glow(COLOR.shard, x, y, 15, 0.7);
      const w = 4.5 * Math.abs(Math.cos(o.time * 3 + s.r + x * 0.01)) + 1;
      ctx.fillStyle = COLOR.shard;
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x, y + 7);
      ctx.lineTo(x - w, y);
      ctx.fill();
    }
  }

  private drawWarnings(world: World, o: FrameOptions): void {
    const { ctx } = this;
    for (const m of world.warnings) {
      const k = clamp(1 - m.t / SPAWN.warn, 0, 1);
      const color = ENEMY_COLOR[m.kind];
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.25 + 0.55 * k;
      ctx.beginPath();
      ctx.arc(0, 0, lerp(62, 26, k), 0, TAU);
      ctx.stroke();
      ctx.rotate(o.time * 2.4);
      const r = lerp(46, 20, k);
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r, (i * TAU) / 4, (i * TAU) / 4 + 0.7);
        ctx.stroke();
      }
      ctx.restore();
      // 中間先露出敵人的輪廓，看得出會冒出哪一種
      ctx.globalAlpha = 0.2 + 0.6 * k;
      this.enemyShape(m.kind, m.x, m.y, m.kind === 'gunner' ? Math.PI / 4 : -Math.PI / 2, lerp(0.4, 0.8, k));
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** 敵人的攻擊預告：砲手的瞄準線、裂核的衝刺路線 */
  private drawTelegraphs(world: World, o: FrameOptions): void {
    const { ctx } = this;
    for (const e of world.enemies) {
      if (e.state !== 'aim' || e.boss) continue;
      const x = lerp(e.px, e.x, o.alpha);
      const y = lerp(e.py, e.y, o.alpha);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(e.angle);
      if (e.kind === 'gunner') {
        const k = 1 - e.timer / GUNNER.windup;
        ctx.strokeStyle = COLOR.threat;
        ctx.globalAlpha = 0.2 + 0.5 * k;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([10, 9]);
        ctx.beginPath();
        ctx.moveTo(e.r, 0);
        ctx.lineTo(e.r + 330, 0);
        ctx.stroke();
      } else {
        const k = clamp(1 - e.timer / SPLITTER.aim, 0, 1);
        const len = SPLITTER.dashSpeed * SPLITTER.dash;
        ctx.fillStyle = ENEMY_COLOR.splitter;
        ctx.globalAlpha = 0.1;
        ctx.fillRect(0, -e.r, len, e.r * 2);
        ctx.globalAlpha = 0.2;
        ctx.fillRect(0, -e.r, len * k, e.r * 2);
        ctx.strokeStyle = ENEMY_COLOR.splitter;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 1; i <= 3; i++) {
          const cx = (len * i) / 3.4;
          ctx.moveTo(cx - 9, -11);
          ctx.lineTo(cx + 3, 0);
          ctx.lineTo(cx - 9, 11);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawParticles(fx: Effects): void {
    const { ctx } = this;
    ctx.globalCompositeOperation = 'lighter';
    for (const [color, list] of fx.particles) {
      if (list.length === 0) continue;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      // 依剩餘壽命分三段透明度，每段一次畫完，比逐顆設定快很多
      for (let band = 0; band < 3; band++) {
        ctx.globalAlpha = 0.25 + band * 0.32;
        ctx.lineWidth = 1.3 + band * 0.7;
        ctx.beginPath();
        for (const p of list) {
          const f = p.life / p.max;
          if (p.chunk || Math.min(2, Math.floor(f * 3)) !== band) continue;
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.028 - 0.5, p.y - p.vy * 0.028);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      for (const p of list) {
        if (!p.chunk) continue;
        const r = p.size * (p.life / p.max);
        for (let i = 0; i < 3; i++) {
          const a = p.rot + (i * TAU) / 3;
          if (i === 0) ctx.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
          else ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
        }
        ctx.closePath();
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 火舌的子彈畫成越飛越散的火焰，看得出射程到哪裡 */
  private drawTongues(world: World, o: FrameOptions): void {
    const { ctx } = this;
    ctx.globalCompositeOperation = 'lighter';
    for (const s of world.shots) {
      if (s.heavy || s.homing) continue;
      const x = lerp(s.px, s.x, o.alpha);
      const y = lerp(s.py, s.y, o.alpha);
      const age = clamp(1 - s.life / world.gun.shotLife, 0, 1);
      this.glow(COLOR.flame, x, y, 14 + 24 * age, 0.95 - 0.65 * age);
      ctx.fillStyle = '#d8f6ff';
      ctx.globalAlpha = 0.9 * (1 - age);
      ctx.beginPath();
      ctx.arc(x, y, 3 + 5 * age, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawShots(world: World, o: FrameOptions): void {
    const { ctx } = this;
    const tongues = world.ship === 'flare';
    if (tongues) this.drawTongues(world, o);
    for (const homing of [false, true]) {
      ctx.beginPath();
      let thick = 1;
      for (const s of world.shots) {
        if (s.heavy || s.homing !== homing || (tongues && !homing)) continue;
        const x = lerp(s.px, s.x, o.alpha);
        const y = lerp(s.py, s.y, o.alpha);
        ctx.moveTo(x, y);
        ctx.lineTo(x - s.vx * 0.021, y - s.vy * 0.021);
        thick = s.r / 5;
      }
      ctx.strokeStyle = homing ? COLOR.shard : COLOR.ship;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 9 * thick;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = homing ? '#e2fff0' : '#e6fdff';
      ctx.lineWidth = 3 * thick;
      ctx.stroke();
    }
    for (const s of world.shots) {
      if (!s.heavy) continue;
      const x = lerp(s.px, s.x, o.alpha);
      const y = lerp(s.py, s.y, o.alpha);
      this.glow(COLOR.ship, x, y, s.r * 3.4, 1);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      ctx.fillStyle = COLOR.ship;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.moveTo(-s.r * 5, 0);
      ctx.lineTo(0, -s.r);
      ctx.arc(0, 0, s.r, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, s.r * 0.72, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /** 自己留下的火和地雷 */
  private drawFlames(world: World, o: FrameOptions): void {
    const { ctx } = this;
    ctx.globalCompositeOperation = 'lighter';
    for (const f of world.flames) {
      const k = f.life / world.gun.flameLife;
      this.glow(COLOR.flame, f.x, f.y, 14 + 14 * k, 0.75 * k);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const m of world.mines) {
      ctx.strokeStyle = COLOR.flame;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, world.gun.mineR, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      this.glow(COLOR.flame, m.x, m.y, 30, 1);
      ctx.fillStyle = Math.sin(o.time * 30) > 0 ? '#ffffff' : COLOR.flame;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 8, 0, TAU);
      ctx.fill();
    }
  }

  /** 爆炸預告：外圈是範圍，裡面填滿時引爆 */
  private danger(x: number, y: number, r: number, k: number): void {
    const { ctx } = this;
    ctx.fillStyle = ctx.strokeStyle = COLOR.threat;
    ctx.globalAlpha = 0.1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(x, y, r * clamp(k, 0, 1), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  private drawZones(world: World): void {
    for (const z of world.zones) this.danger(z.x, z.y, z.r, 1 - z.t / z.dur);
    const e = world.boss;
    if (e?.boss?.mode === 'inhale') this.danger(e.x, e.y, BOSS.inhaleR, 1 - e.boss.t / e.boss.dur);
  }

  private drawBoss(e: Enemy, o: FrameOptions, fx: Effects): void {
    const { ctx } = this;
    const b = e.boss!;
    const color = ENEMY_COLOR.boss;
    const x = lerp(e.px, e.x, o.alpha);
    const y = lerp(e.py, e.y, o.alpha);
    const grow = b.mode === 'intro' ? clamp(1 - b.t / b.dur, 0.02, 1) ** 2 : 1;
    const beat = b.mode === 'inhale' ? 1 - 0.08 * Math.sin(o.time * 22) : 1 + 0.03 * Math.sin(o.time * 4);
    const r = e.r * grow * beat;
    this.glow(color, x, y, r * 4.2, b.rage ? 1 : 0.7);

    // 吸積盤：三層反向旋轉的弧
    ctx.strokeStyle = color;
    for (let i = 0; i < 3; i++) {
      const spin = e.angle * (i % 2 ? -1.5 : 1.8) + i;
      ctx.lineWidth = (5 - i) * grow;
      ctx.globalAlpha = 0.9 - i * 0.25;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(x, y, r * (1.18 + i * 0.24), spin + (k * TAU) / 3, spin + (k * TAU) / 3 + 1.3 - i * 0.25);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = e.flash > 0 && !fx.reduced ? '#5a2a55' : '#030408';
    ctx.strokeStyle = e.flash > 0 ? '#ffffff' : color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    if (b.rage) {
      // 低血量：核心裂開
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = e.angle * 0.6 + (k * TAU) / 5;
        ctx.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25);
        ctx.lineTo(x + Math.cos(a + 0.35) * r * 0.6, y + Math.sin(a + 0.35) * r * 0.6);
        ctx.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
      }
      ctx.stroke();
    }

    if (b.mode === 'ring') {
      // 紅弧是會射出子彈的方向，留空的缺口是安全方向
      const k = clamp(1 - b.t / b.dur, 0, 1);
      const half = BOSS.ringGap / 2;
      const rr = r + 30 + 14 * (1 - k);
      ctx.strokeStyle = COLOR.threat;
      ctx.globalAlpha = 0.35 + 0.65 * k;
      ctx.lineWidth = 4 + 5 * k;
      ctx.beginPath();
      ctx.arc(x, y, rr, b.gap + half, b.gap - half + TAU);
      ctx.stroke();
      ctx.strokeStyle = COLOR.shard;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (const a of [b.gap - half, b.gap + half]) {
        ctx.moveTo(x + Math.cos(a) * (rr - 6), y + Math.sin(a) * (rr - 6));
        ctx.lineTo(x + Math.cos(a) * (rr + 80), y + Math.sin(a) * (rr + 80));
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** 建立敵人外形的路徑；每種輪廓都不同，不靠顏色也分得出來。 */
  private enemyShape(kind: Enemy['kind'], x: number, y: number, angle: number, size = 1): void {
    const { ctx } = this;
    const at = (a: number, r: number, move: boolean) => {
      const px = x + Math.cos(angle + a) * r * size;
      const py = y + Math.sin(angle + a) * r * size;
      if (move) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    };
    ctx.beginPath();
    if (kind === 'seeker') {
      at(0, 21, true);
      at(2.45, 19, false);
      at(Math.PI, 7, false);
      at(-2.45, 19, false);
    } else if (kind === 'gunner') {
      for (let i = 0; i < 4; i++) at((i * TAU) / 4 + Math.PI / 4, 22, i === 0);
    } else {
      const n = kind === 'splitter' ? 6 : 3;
      const r = kind === 'splitter' ? 28 : 13;
      for (let i = 0; i < n; i++) at((i * TAU) / n, r, i === 0);
    }
    ctx.closePath();
  }

  private drawEnemy(e: Enemy, o: FrameOptions): void {
    const { ctx } = this;
    const x = lerp(e.px, e.x, o.alpha);
    const y = lerp(e.py, e.y, o.alpha);
    const color = ENEMY_COLOR[e.kind];
    const pop = e.age < 0.18 ? 0.5 + (e.age / 0.18) * 0.5 : 1;
    this.glow(color, x, y, e.r * 2.6, e.state === 'dash' ? 1 : 0.55);
    this.enemyShape(e.kind, x, y, e.angle, pop);
    ctx.fillStyle = e.flash > 0 ? '#ffffff' : '#10122a';
    ctx.fill();
    ctx.strokeStyle = e.flash > 0 ? '#ffffff' : color;
    ctx.lineWidth = 3;
    ctx.stroke();
    if (e.flash > 0) return;

    ctx.lineWidth = 2;
    const c = Math.cos(e.angle);
    const s = Math.sin(e.angle);
    if (e.kind === 'gunner') {
      const charge = e.state === 'aim' ? 1 - e.timer / GUNNER.windup : 0;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + c * 25, y + s * 25);
      ctx.stroke();
      ctx.fillStyle = charge > 0 ? COLOR.threat : color;
      ctx.beginPath();
      ctx.arc(x, y, 5 + charge * 5, 0, TAU);
      ctx.fill();
    } else if (e.kind === 'splitter') {
      // 裂縫：看得出它會裂成三塊
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = e.angle + (i * TAU) / 3;
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (e.kind === 'seeker') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + c * 4, y + s * 4, 3.4, 0, TAU);
      ctx.fill();
    }
  }

  private drawEnemyShots(world: World, o: FrameOptions): void {
    const { ctx } = this;
    for (const b of world.enemyShots) {
      const x = lerp(b.px, b.x, o.alpha);
      const y = lerp(b.py, b.y, o.alpha);
      const r = b.r + Math.sin(b.age * 18) * 1;
      this.glow(COLOR.threat, x, y, 24, 0.9);
      ctx.fillStyle = COLOR.threat;
      ctx.beginPath();
      ctx.arc(x, y, r + 1.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff3e8';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.55, 0, TAU);
      ctx.fill();
    }
  }

  private drawShip(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx } = this;
    const p = world.player;
    const x = lerp(p.px, p.x, o.alpha);
    const y = lerp(p.py, p.y, o.alpha);
    this.glow(COLOR.ship, x, y, 48, 0.6);

    // 重擊的冷卻環：滿一圈就能用；蓄力時變成往內收的白圈
    if (!world.demo) {
      const ready = 1 - p.heavyCd / Math.max(HEAVY.cooldown, world.gun.heavyCd);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = ready >= 1 ? COLOR.ship : '#6b83b8';
      ctx.globalAlpha = ready >= 1 ? 0.55 : 0.75;
      ctx.beginPath();
      ctx.arc(x, y, 27, -Math.PI / 2, -Math.PI / 2 + TAU * ready);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (p.charging) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2 + p.charge * 3;
        ctx.globalAlpha = 0.4 + p.charge * 0.6;
        ctx.beginPath();
        ctx.arc(x, y, lerp(58, 27, p.charge), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
        this.glow('#ffffff', x + Math.cos(p.aim) * 22, y + Math.sin(p.aim) * 22, 10 + p.charge * 22, 0.9);
      }
      this.drawGauge(world, x, y, o);
    }

    const blink = p.invuln > 0 && !fx.reduced && Math.floor(o.time * 16) % 2 === 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.aim);
    if (fx.muzzle > 0) {
      const m = fx.muzzle;
      const big = 1 + fx.muzzlePower * 2.2;
      ctx.fillStyle = COLOR.ship;
      ctx.globalAlpha = 0.7 * m;
      ctx.beginPath();
      ctx.moveTo(18, -7 * big);
      ctx.lineTo(18 + 34 * m * big, 0);
      ctx.lineTo(18, 7 * big);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = m;
      ctx.beginPath();
      ctx.moveTo(17, -3.5 * big);
      ctx.lineTo(17 + 20 * m * big, 0);
      ctx.lineTo(17, 3.5 * big);
      ctx.fill();
    }
    ctx.globalAlpha = blink ? 0.45 : 1;
    // 槍管會被每一發往後推
    ctx.translate(-fx.muzzle * (2.5 + fx.muzzlePower * 6), 0);
    // 全場只有自己是實心的，混亂時一眼就找得到
    drawHull(ctx, world.ship, COLOR.ship, '#ffffff');
    ctx.restore();
  }

  /** 冰壺的滑行路線、重錘放開後的落點 */
  private drawForecast(world: World): void {
    const { ctx } = this;
    const path = forecast(world);
    if (path.length === 0) return;
    ctx.fillStyle = ctx.strokeStyle = COLOR.ship;
    path.forEach((q, i) => {
      ctx.globalAlpha = 0.75 - (i / path.length) * 0.5;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 3, 0, TAU);
      ctx.fill();
    });
    const end = path.at(-1)!;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(end.x, end.y, 12, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** 重錘的蓄力、火舌的熱度，畫在船旁邊，不用移開視線 */
  private drawGauge(world: World, x: number, y: number, o: FrameOptions): void {
    const { ctx } = this;
    const p = world.player;
    if (p.wind > 0 && !p.charging) {
      const full = p.wind >= 1;
      const c = Math.cos(p.aim);
      const s = Math.sin(p.aim);
      this.glow('#ffffff', x + c * 28, y + s * 28, 8 + p.wind * 20, 0.9);
      // 瞄準線越長代表力道越大，蓄滿時變粗
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = full ? 0.95 : 0.55;
      ctx.lineWidth = full ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(x + c * 34, y + s * 34);
      ctx.lineTo(x + c * (34 + 56 * p.wind), y + s * (34 + 56 * p.wind));
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (p.heat > 0.02) {
      const { heat } = world.gun;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#2a3866';
      ctx.beginPath();
      ctx.arc(x, y, 36, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = p.hot ? (Math.sin(o.time * 24) > 0 ? '#ffffff' : '#8fa3d1') : p.heat > 0.75 ? '#ffffff' : COLOR.flame;
      ctx.beginPath();
      ctx.arc(x, y, 36, -Math.PI / 2, -Math.PI / 2 + TAU * p.heat);
      ctx.stroke();
      if (p.hot && heat) {
        // 退到這條刻度就能再噴
        const a = -Math.PI / 2 + TAU * heat.resume;
        ctx.strokeStyle = COLOR.shard;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30);
        ctx.lineTo(x + Math.cos(a) * 43, y + Math.sin(a) * 43);
        ctx.stroke();
      }
    }
  }

  private drawRings(fx: Effects): void {
    const { ctx } = this;
    for (const r of fx.rings) {
      const k = 1 - r.life / r.max;
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k) + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, lerp(r.r, r.to, 1 - (1 - k) ** 3), 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawPopups(fx: Effects): void {
    const { ctx } = this;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of fx.popups) {
      ctx.globalAlpha = clamp(p.life * 2.6, 0, 0.9);
      ctx.fillStyle = p.color;
      ctx.font = `700 ${p.size}px system-ui, sans-serif`;
      if (this.flip) {
        // 座標對調會讓文字鏡射，這裡再對調一次轉正
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.transform(0, 1, 1, 0, 0, 0);
        ctx.fillText(p.text, 0, 0);
        ctx.restore();
      } else ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawCrosshair(x: number, y: number, world: World): void {
    const { ctx } = this;
    const ready = world.player.heavyCd === 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4;
      ctx.moveTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7);
      ctx.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14);
    }
    ctx.stroke();
    ctx.fillStyle = ready ? COLOR.ship : '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** 開始畫面：標出子彈方向和船的方向相反 */
  private drawDemoArrows(world: World): void {
    const { ctx } = this;
    const p = world.player;
    const speed = Math.hypot(p.vx, p.vy);
    // 反向開槍煞車時兩個方向相同，標出來只會混淆
    if (speed < 90 || Math.cos(p.aim) * p.vx > 0) return;
    const a = Math.atan2(p.vy, p.vx);
    ctx.save();
    ctx.globalAlpha = clamp((speed - 90) / 140, 0, 1);
    ctx.strokeStyle = ctx.fillStyle = COLOR.shard;
    ctx.lineWidth = 4;
    const x0 = p.x + Math.cos(a) * 40;
    const y0 = p.y + Math.sin(a) * 40;
    const x1 = p.x + Math.cos(a) * 86;
    const y1 = p.y + Math.sin(a) * 86;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.moveTo(x1 - Math.cos(a - 0.7) * 14, y1 - Math.sin(a - 0.7) * 14);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 - Math.cos(a + 0.7) * 14, y1 - Math.sin(a + 0.7) * 14);
    ctx.stroke();
    ctx.font = '700 17px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = (text: string, x: number) => ctx.fillText(text, clamp(x, 50, world.w - 50), p.y - 32);
    label('船飛這邊', p.x + Math.cos(a) * 66);
    ctx.fillStyle = COLOR.ship;
    label('子彈打這邊', p.x + Math.cos(p.aim) * 82);
    ctx.restore();
  }

  /** 受擊與只剩一格時的紅色邊緣。畫在敵人和船的下面，才不會遮住它們。 */
  private drawDanger(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx } = this;
    const low = world.player.hp === 1 && !world.over && !world.demo ? 0.22 + (fx.reduced ? 0 : Math.sin(o.time * 5) * 0.06) : 0;
    const red = Math.max(low, fx.hurtFlash * (fx.reduced ? 0.25 : 0.7));
    if (red > 0) {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const m = Math.hypot(this.cssW, this.cssH) / 2;
      const g = ctx.createRadialGradient(this.cssW / 2, this.cssH / 2, m * 0.45, this.cssW / 2, this.cssH / 2, m);
      g.addColorStop(0, '#ff304000');
      g.addColorStop(1, '#ff3040');
      ctx.globalAlpha = red;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
      ctx.restore();
    }
  }
}

import { BOSS, GUNNER, HEAVY, SPAWN, SPLITTER, WAVE } from '../sim/config.ts';
import { clamp, lerp } from '../sim/rules.ts';
import type { Enemy, World } from '../sim/types.ts';
import { forecast, ramSpeedNow } from '../sim/handling.ts';
import { Painter } from './bake.ts';
import { BlackHole } from './blackhole.ts';
import type { Effects } from './effects.ts';
import { FxArt, type ArtId } from './fx-art.ts';
import { warmIcons } from './icons.ts';
import { Kit, SHIP_MODELS } from './models.ts';
import { COLOR, ENEMY_COLOR } from './palette.ts';
import { Space } from './space.ts';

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

/** 敵人姿勢的記憶：砲手開火後的砲管後退，只給畫面用 */
interface Pose {
  aiming: boolean;
  kick: number;
  open: number;
}

/** 把世界畫到畫布上。只讀狀態，不修改遊戲。素材的做法見 docs/ART.md。 */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private pen: Painter;
  private kit = new Kit(2);
  private art = new FxArt(2);
  private space = new Space();
  private hole = new BlackHole();
  private poses = new WeakMap<Enemy, Pose>();
  private last = 0;
  private dt = 0;
  private beat = 0;
  /** 素材最多烘焙到一單位幾像素 */
  maxBake = 3.4;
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
    this.pen = new Painter(this.ctx);
  }

  /** 縮放變很多才重新烘焙；掉幀時降低解析度就直接縮小現有的 */
  private bake(): void {
    const s = clamp(this.dpr * this.scale * 1.15, 1.2, this.maxBake);
    if (s < this.kit.s * 1.2 && s > this.kit.s * 0.45) return;
    this.kit = new Kit(s);
    this.art = new FxArt(s);
    this.hole = new BlackHole();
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
      this.bake();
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
    this.bake();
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
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(this.art.halo(color), x - r, y - r, r * 2, r * 2);
    this.ctx.globalAlpha = 1;
  }

  /** 在 (x,y) 朝 rot 貼一張小圖 */
  private stamp(id: ArtId, x: number, y: number, rot: number, sx = 1, sy = sx): void {
    const p = this.art.stamp(id);
    this.pen.at(x, y, rot, sx, sy);
    this.ctx.drawImage(p.c, p.x, p.y, p.w, p.h);
  }

  /**
   * 把還沒用到的素材先算好，每個畫面只花一點點時間，才不會在戰鬥中頓一下。
   * 順序：這艘船和敵人、火花、強化圖示、下一波的景、頭目。
   */
  private warm(world: World): void {
    // 已經掉幀就隔幾張才做一次
    const still = world.offer !== null || world.over;
    const busy = !world.demo && !still;
    if (busy && this.dt > 0.02 && this.beat++ % 3 > 0) return;
    const until = performance.now() + (world.demo ? (this.kit.ready(world.ship) ? 9 : 24) : still ? 8 : 2);
    const next = world.wave + 1;
    while (performance.now() < until) {
      if (still && warmIcons()) continue;
      if (this.kit.warm(world.ship) || this.art.warm()) continue;
      if (warmIcons()) continue;
      if (this.space.shows(world.wave) && this.space.prepare(next, this.cssW, this.cssH, this.dpr, until)) continue;
      if (next % WAVE.bossEvery === 0 && this.hole.prepare(this.kit.s, until)) continue;
      break;
    }
  }

  draw(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx, pen, dpr } = this;
    const k = dpr * this.scale;
    this.dt = clamp(o.time - this.last, 0, 0.1);
    this.last = o.time;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const s = fx.shake * fx.shake * 20;
    const sx = Math.sin(o.time * 71) * s + fx.kickX;
    const sy = Math.cos(o.time * 83) * s + fx.kickY;
    const [ox, oy] = this.flip ? [sy * this.scale, sx * this.scale] : [sx * this.scale, sy * this.scale];
    // 視差：船往哪飛，背景就往反方向移一點
    const p = world.player;
    const at = this.toScreen(lerp(p.px, p.x, o.alpha), lerp(p.py, p.y, o.alpha));
    const far = fx.reduced ? 0 : 1;
    const bx = clamp((0.5 - at.x / this.cssW) * 34 * far + ox * 0.6, -44, 44);
    const by = clamp((0.5 - at.y / this.cssH) * 34 * far + oy * 0.6, -44, 44);
    this.space.draw(ctx, world.wave, this.cssW, this.cssH, dpr, bx, by, this.dt);
    if (world.boss) {
      const b = this.toScreen(world.boss.x, world.boss.y);
      const intro = world.boss.boss!.mode === 'intro' ? 1 - world.boss.boss!.t / world.boss.boss!.dur : 1;
      this.hole.lens(ctx, this.space, b.x + ox, b.y + oy, world.boss.r * this.scale * Math.max(0.02, intro ** 2), bx, by, dpr);
    }

    if (this.flip) pen.base(0, k, k, 0, (this.offX + ox) * dpr, (this.offY + oy) * dpr);
    else pen.base(k, 0, 0, k, (this.offX + ox) * dpr, (this.offY + oy) * dpr);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    fx.grid.draw(ctx);
    this.drawDanger(world, fx, o);
    this.drawWalls(world, fx);
    this.drawTrail(fx, world.ship === 'puck');
    this.drawFlames(world, o);
    this.drawZones(world, o);
    this.drawWarnings(world, o);
    this.drawTelegraphs(world, o);
    this.drawPuffs(fx);
    this.drawDebris(fx);
    this.drawShards(world, o);
    this.drawParticles(fx);
    this.drawShots(world, o);
    for (const e of world.enemies) if (e.boss) this.drawBoss(e, world, o, fx);
    for (const e of world.enemies) if (!e.boss) this.drawEnemy(e, world, o, fx);
    pen.reset();
    ctx.globalAlpha = 1;
    this.drawRings(fx);
    this.drawPopups(fx);
    if (fx.shipVisible && !world.demo && !world.over) this.drawForecast(world);
    // 標題先出現，示範的船慢幾個畫面沒關係；戰鬥中一定要有船
    if (fx.shipVisible && (!world.demo || this.kit.ready(world.ship))) this.drawShip(world, fx, o);
    // 敵彈永遠在最上層
    this.drawEnemyShots(world, o);
    if (o.demo) this.drawDemoArrows(world);
    if (o.crosshair) this.drawCrosshair(o.crosshair.x, o.crosshair.y, world);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const white = fx.reduced ? 0 : fx.heavyFlash * 0.1 + Math.max(0, fx.hurtFlash - 0.8) * 1.1;
    if (white > 0) {
      ctx.globalAlpha = white;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, this.cssW, this.cssH);
      ctx.globalAlpha = 1;
    }
    this.warm(world);
  }

  /** 場地邊界：外側壓暗，金屬框加角落的白色護角；亮線就是真正會撞到的位置 */
  private drawWalls(world: World, fx: Effects): void {
    const { ctx } = this;
    const { w, h } = world;
    const danger = world.player.hp === 1 && !world.demo;
    ctx.fillStyle = '#03050b';
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.rect(-900, -900, w + 1800, h + 1800);
    ctx.rect(w, 0, -w, h);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = COLOR.rail;
    ctx.lineWidth = 7;
    ctx.strokeRect(-4.5, -4.5, w + 9, h + 9);
    ctx.strokeStyle = '#0b111c';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-5, -5, w + 10, h + 10);
    ctx.strokeStyle = danger ? COLOR.threat : fx.hurtFlash > 0.4 ? '#ffffff' : COLOR.railLight;
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, w, h);
    // 護角和每隔一段的燈
    ctx.strokeStyle = '#c4cfdb';
    ctx.lineWidth = 5;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    const c = 34;
    for (const [x, y, dx, dy] of [[-3.5, -3.5, 1, 1], [w + 3.5, -3.5, -1, 1], [w + 3.5, h + 3.5, -1, -1], [-3.5, h + 3.5, 1, -1]] as const) {
      ctx.moveTo(x + dx * c, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * c);
    }
    ctx.stroke();
    ctx.strokeStyle = danger ? COLOR.threat : COLOR.ship;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    const nx = Math.max(2, Math.round(w / 170));
    const ny = Math.max(2, Math.round(h / 170));
    for (let i = 1; i < nx; i++) for (const y of [-4.5, h + 4.5]) {
      ctx.moveTo((w * i) / nx - 7, y);
      ctx.lineTo((w * i) / nx + 7, y);
    }
    for (let i = 1; i < ny; i++) for (const x of [-4.5, w + 4.5]) {
      ctx.moveTo(x, (h * i) / ny - 7);
      ctx.lineTo(x, (h * i) / ny + 7);
    }
    ctx.stroke();
    ctx.lineCap = ctx.lineJoin = 'round';
  }

  /** twin：冰壺在冰上留下兩道刻痕，其他船是一條尾跡 */
  private drawTrail(fx: Effects, twin: boolean): void {
    const { ctx } = this;
    const t = fx.trail;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = twin ? '#a9dcff' : '#4fb4e6';
    // 半透明線段的圓頭會疊出一顆顆亮點，所以這裡用平頭
    ctx.lineCap = 'butt';
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1]!;
      const b = t[i]!;
      ctx.globalAlpha = b.life * b.life * (twin ? 0.45 : 0.26);
      ctx.lineWidth = twin ? 2.4 : 1 + b.life * 9;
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
    const { pen } = this;
    const gem = this.kit.part('crystal');
    for (const s of world.shards) {
      // 快消失時閃爍
      if (s.life < 1.5 && Math.floor(s.life * 8) % 2 === 0) continue;
      const x = lerp(s.px, s.x, o.alpha);
      const y = lerp(s.py, s.y, o.alpha);
      const turn = Math.cos(o.time * 3 + x * 0.01);
      // 慢慢自轉的晶體；最窄時仍看得出是菱形
      pen.at(x, y, 0, this.flip ? 1 : 0.45 + 0.55 * Math.abs(turn), this.flip ? 0.45 + 0.55 * Math.abs(turn) : 1);
      if (this.flip) this.ctx.rotate(Math.PI / 2);
      gem.blit(this.ctx, gem.frame(this.flip ? Math.PI / 2 : 0, false));
    }
    pen.reset();
  }

  /** 出怪預告：空間裂口往內收，裡面的影子就是會冒出來的敵人 */
  private drawWarnings(world: World, o: FrameOptions): void {
    const { ctx, pen } = this;
    for (const m of world.warnings) {
      const k = clamp(1 - m.t / SPAWN.warn, 0, 1);
      const color = ENEMY_COLOR[m.kind];
      ctx.fillStyle = '#04030a';
      ctx.globalAlpha = 0.3 + 0.45 * k;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 10 + 24 * k, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.25 + 0.6 * k;
      this.foe(m.kind, m.x, m.y, m.kind === 'gunner' ? Math.PI / 2 : -Math.PI / 2, lerp(0.35, 0.85, k), o.time, 0, 0);
      pen.reset();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.2 + 0.5 * k;
      ctx.beginPath();
      ctx.arc(m.x, m.y, lerp(62, 30, k), 0, TAU);
      ctx.stroke();
      // 四個往內指的尖角
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.4 + 0.5 * k;
      const r = lerp(58, 27, k);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = o.time * 2 + (i * TAU) / 4;
        ctx.moveTo(m.x + Math.cos(a) * (r - 7), m.y + Math.sin(a) * (r - 7));
        ctx.lineTo(m.x + Math.cos(a - 0.17) * (r + 6), m.y + Math.sin(a - 0.17) * (r + 6));
        ctx.lineTo(m.x + Math.cos(a + 0.17) * (r + 6), m.y + Math.sin(a + 0.17) * (r + 6));
      }
      ctx.fill();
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
        ctx.globalAlpha = 0.08;
        ctx.fillRect(0, -e.r, len, e.r * 2);
        ctx.globalAlpha = 0.14;
        ctx.fillRect(0, -e.r, len * k, e.r * 2);
        ctx.globalAlpha = 0.45;
        ctx.fillRect(0, -e.r - 0.8, len, 1.6);
        ctx.fillRect(0, e.r - 0.8, len, 1.6);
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
    for (const [color, list] of fx.particles) {
      if (list.length === 0) continue;
      ctx.strokeStyle = color;
      // 依剩餘壽命分三段透明度，每段一次畫完，比逐顆設定快很多
      for (let band = 0; band < 3; band++) {
        ctx.globalAlpha = 0.25 + band * 0.32;
        ctx.lineWidth = 1.1 + band * 0.6;
        ctx.beginPath();
        for (const p of list) {
          const f = p.life / p.max;
          if (Math.min(2, Math.floor(f * 3)) !== band) continue;
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.026 - 0.5, p.y - p.vy * 0.026);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawPuffs(fx: Effects): void {
    const { ctx } = this;
    for (const q of fx.puffs) {
      const f = q.life / q.max;
      ctx.globalAlpha = Math.min(1, f * 2.2);
      this.art.puff(ctx, q.tint, 1 - f, q.rot > 3.14 ? 1 : 0, q.x, q.y, lerp(q.to, q.from, f * f));
    }
    ctx.globalAlpha = 1;
  }

  private drawDebris(fx: Effects): void {
    const { ctx, pen, kit } = this;
    for (const d of fx.debris) {
      const f = d.life / d.max;
      const sp = d.part === 'hull' ? kit.hull(d.ship, 2) : d.part === 'gun' ? kit.gun(d.ship) : kit.part(d.part);
      ctx.globalAlpha = Math.min(0.85, f * 1.3);
      pen.put(sp, d.x, d.y, d.rot, d.scale * (0.5 + 0.5 * f), d.mirror);
    }
    ctx.globalAlpha = 1;
    pen.reset();
  }

  /** 火舌的子彈畫成越飛越散的火焰，看得出射程到哪裡 */
  private drawTongues(world: World, o: FrameOptions): void {
    const { ctx, pen } = this;
    ctx.globalCompositeOperation = 'lighter';
    for (const s of world.shots) {
      if (s.heavy || s.homing) continue;
      const x = lerp(s.px, s.x, o.alpha);
      const y = lerp(s.py, s.y, o.alpha);
      const age = clamp(1 - s.life / world.gun.shotLife, 0, 1);
      const a = Math.atan2(s.vy, s.vx);
      // 火舌：越遠越寬、越淡
      ctx.globalAlpha = 0.9 * (1 - age) ** 1.3;
      this.stamp('torch', x - Math.cos(a) * 22, y - Math.sin(a) * 22, a, 0.85 + age * 0.4, 0.5 + age * 1.1);
      const r = 9 + 20 * age;
      ctx.globalAlpha = 0.7 - 0.55 * age;
      pen.reset();
      this.art.puff(ctx, 'fire', age * 0.5, s.vx % 2 > 0 ? 1 : 0, x, y, r);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    pen.reset();
  }

  private drawShots(world: World, o: FrameOptions): void {
    const tongues = world.ship === 'flare';
    if (tongues) this.drawTongues(world, o);
    // 各船的子彈圖和它的基準半徑
    const [id, unit] = ({ comet: ['bolt', 5], puck: ['slug', 8], flare: ['bolt', 5], hammer: ['shell', 18] } as const)[world.ship];
    for (const s of world.shots) {
      if (tongues && !s.heavy && !s.homing) continue;
      const x = lerp(s.px, s.x, o.alpha);
      const y = lerp(s.py, s.y, o.alpha);
      const a = Math.atan2(s.vy, s.vx);
      if (s.heavy) {
        this.pen.reset();
        this.glow(COLOR.ship, x, y, s.r * 2.6, 0.7);
        this.stamp('heavy', x, y, a, s.r / 11);
      } else if (s.homing) this.stamp('seek', x, y, a);
      else this.stamp(id, x, y, a, s.r / unit);
    }
    this.pen.reset();
  }

  /** 自己留下的火和地雷 */
  private drawFlames(world: World, o: FrameOptions): void {
    const { ctx, pen } = this;
    if (world.flames.length) {
      ctx.globalCompositeOperation = 'lighter';
      world.flames.forEach((f, i) => {
        const k = f.life / world.gun.flameLife;
        const r = 12 + 12 * k;
        ctx.globalAlpha = 0.8 * k;
        this.art.puff(ctx, 'fire', (1 - k) * 0.5, i % 2, f.x, f.y, r);
      });
      ctx.globalCompositeOperation = 'source-over';
      pen.reset();
    }
    for (const m of world.mines) {
      ctx.strokeStyle = COLOR.flame;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 7]);
      ctx.beginPath();
      ctx.arc(m.x, m.y, world.gun.mineR, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      pen.put(this.kit.part('mine'), m.x, m.y, o.time * 1.5);
      pen.reset();
      ctx.fillStyle = Math.sin(o.time * 30) > 0 ? '#ffffff' : COLOR.flame;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 3, 0, TAU);
      ctx.fill();
    }
  }

  /** 爆炸預告：外圈是範圍，裡面填滿時引爆 */
  private danger(x: number, y: number, r: number, k: number, time: number): void {
    const { ctx } = this;
    ctx.fillStyle = ctx.strokeStyle = COLOR.threat;
    ctx.globalAlpha = 0.09;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.arc(x, y, r * clamp(k, 0, 1), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    // 瞄準鏡的刻度，隨時間往內收
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + time * 0.5;
      const p = r - 4;
      const q = r - 14 - Math.min(22, r * 0.2) * (0.4 + k);
      ctx.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      ctx.lineTo(x + Math.cos(a - 7 / r) * p, y + Math.sin(a - 7 / r) * p);
      ctx.lineTo(x + Math.cos(a + 7 / r) * p, y + Math.sin(a + 7 / r) * p);
    }
    ctx.globalAlpha = 0.6;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawZones(world: World, o: FrameOptions): void {
    const t = o.time;
    for (const z of world.zones) this.danger(z.x, z.y, z.r, 1 - z.t / z.dur, t);
    const e = world.boss;
    if (e?.boss?.mode === 'inhale') this.danger(e.x, e.y, BOSS.inhaleR, 1 - e.boss.t / e.boss.dur, t);
  }

  private drawBoss(e: Enemy, world: World, o: FrameOptions, fx: Effects): void {
    const x = lerp(e.px, e.x, o.alpha);
    const y = lerp(e.py, e.y, o.alpha);
    this.hole.draw(this.pen, this.kit, e, x, y, world.player, o.time, this.dt, fx.reduced);
    this.pen.reset();
    if (e.boss!.mode === 'ring') this.hole.tellRing(this.ctx, e, x, y);
  }

  /**
   * 組出一隻敵人。sway 是擺動的時間；ready 是預備攻擊的程度（0 到 1）；
   * open 是大顎或甲殼張開的程度；kick 是砲管被開火推回來的程度。
   */
  private foe(kind: Enemy['kind'], x: number, y: number, rot: number, size: number, sway: number, ready: number, open: number, kick = 0, flash = false): void {
    const { pen, kit } = this;
    const c = Math.cos(rot) * size;
    const s = Math.sin(rot) * size;
    const put = (id: Parameters<Kit['part']>[0], px: number, py: number, r: number, mirror = false, k = 1) =>
      pen.put(kit.part(id), x + c * px - s * py, y + s * px + c * py, rot + r, size * k, mirror, flash);
    if (kind === 'seeker') {
      const flap = Math.sin(sway * 11) * 0.24;
      put('seekerJaw', 12.5, -4, -0.15 - open * 0.7);
      put('seekerJaw', 12.5, 4, 0.15 + open * 0.7, true);
      put('seekerFin', -2, -6, flap);
      put('seekerFin', -2, 6, -flap, true);
      put('seekerBody', 0, 0, Math.sin(sway * 11 + 1) * 0.05);
    } else if (kind === 'gunner') {
      // 走路時四隻腳交替，瞄準時撐開站穩
      const walk = Math.sin(sway * 7) * 0.22 * (1 - ready);
      const brace = ready * 0.3;
      put('gunnerLeg', 7, -11.5, -0.95 + walk + brace);
      put('gunnerLeg', 7, 11.5, 0.95 + walk - brace, true);
      put('gunnerLeg', -9, -12, -2.2 + walk - brace, true);
      put('gunnerLeg', -9, 12, 2.2 + walk + brace);
      put('gunnerBarrel', 6 + ready * 3 - kick * 9, 0, 0);
      put('gunnerShell', -kick * 2, 0, 0);
    } else if (kind === 'splitter') {
      put('splitterCore', 0, 0, sway * 0.6, false, 0.92 + 0.08 * Math.sin(sway * 5) + ready * 0.25);
      const out = 0.8 + 0.7 * Math.sin(sway * 2.2) + open * 5.5;
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3;
        put('splitterPlate', Math.cos(a) * out, Math.sin(a) * out, a);
      }
    } else put('mini', 0, 0, 0, false, 1 + 0.06 * Math.sin(sway * 9));
  }

  private drawEnemy(e: Enemy, world: World, o: FrameOptions, fx: Effects): void {
    const { ctx, pen } = this;
    const x = lerp(e.px, e.x, o.alpha);
    const y = lerp(e.py, e.y, o.alpha);
    const pop = e.age < 0.18 ? 0.5 + (e.age / 0.18) * 0.5 : 1;
    let pose = this.poses.get(e);
    if (!pose) this.poses.set(e, (pose = { aiming: false, kick: 0, open: 0 }));
    const aiming = e.state === 'aim';
    if (pose.aiming && !aiming && e.kind === 'gunner') pose.kick = 1;
    pose.aiming = aiming;
    pose.kick *= Math.exp(-9 * this.dt);
    let ready = 0;
    let want = 0;
    if (e.kind === 'gunner') ready = aiming ? clamp(1 - e.timer / GUNNER.windup, 0, 1) : 0;
    else if (e.kind === 'splitter') {
      ready = aiming ? clamp(1 - e.timer / SPLITTER.aim, 0, 1) : 0;
      want = aiming ? 1 : e.state === 'dash' ? -0.25 : 0;
    } else if (e.kind === 'seeker') want = Math.hypot(world.player.x - x, world.player.y - y) < 165 ? 0.75 + 0.25 * Math.sin(o.time * 16) : 0.1;
    pose.open += (want - pose.open) * (1 - Math.exp(-12 * this.dt));

    const sway = o.time * (fx.reduced ? 0.4 : 1) + e.id * 1.7;
    // 裂核蓄勢時發抖
    const shiver = e.kind === 'splitter' && aiming && !fx.reduced ? ready * 1.6 : 0;
    const jx = Math.sin(o.time * 61 + e.id) * shiver;
    const jy = Math.cos(o.time * 53 + e.id) * shiver;
    if (e.state === 'dash') {
      // 衝刺的殘影
      const sp = Math.hypot(e.vx, e.vy) || 1;
      for (const [d, a] of [[44, 0.16], [22, 0.32]] as const) {
        ctx.globalAlpha = a;
        this.foe(e.kind, x - (e.vx / sp) * d, y - (e.vy / sp) * d, e.angle, pop, sway, 0, pose.open);
      }
      ctx.globalAlpha = 1;
    }
    this.foe(e.kind, x + jx, y + jy, e.angle, pop, sway, ready, pose.open, pose.kick, e.flash > 0 && !fx.reduced);
    if (e.kind === 'gunner' && ready > 0) {
      // 砲口聚能
      pen.reset();
      const mx = x + Math.cos(e.angle) * 31;
      const my = y + Math.sin(e.angle) * 31;
      this.glow(COLOR.threat, mx, my, 8 + 16 * ready, 0.9);
      ctx.fillStyle = '#fff3e0';
      ctx.beginPath();
      ctx.arc(mx, my, 1.5 + 4 * ready, 0, TAU);
      ctx.fill();
    }
  }

  private drawEnemyShots(world: World, o: FrameOptions): void {
    if (world.enemyShots.length === 0) return;
    const { ctx } = this;
    const strip = this.art.pearl(this.dpr * this.scale);
    const size = strip.height;
    const m = this.pen.matrix;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const b of world.enemyShots) {
      const x = lerp(b.px, b.x, o.alpha);
      const y = lerp(b.py, b.y, o.alpha);
      const turn = Math.floor(b.age * 26) % FxArt.turns;
      ctx.drawImage(strip, turn * size, 0, size, size, Math.round(m[0] * x + m[2] * y + m[4] - size / 2), Math.round(m[1] * x + m[3] * y + m[5] - size / 2), size, size);
    }
    this.pen.reset();
  }

  private drawShip(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx } = this;
    const p = world.player;
    const x = lerp(p.px, p.x, o.alpha);
    const y = lerp(p.py, p.y, o.alpha);
    // 很淡的青光墊在船下，混亂時一眼找得到自己
    this.glow(COLOR.ship, x, y, 44, 0.42);
    // 重擊的冷卻環：滿一圈就能用；蓄力時變成往內收的白圈
    if (!world.demo) {
      const ready = 1 - p.heavyCd / Math.max(HEAVY.cooldown, world.gun.heavyCd);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = ready >= 1 ? COLOR.ship : '#6b83b8';
      ctx.globalAlpha = ready >= 1 ? 0.5 : 0.75;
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
      }
      this.drawGauge(world, x, y, o);
    }

    const m = SHIP_MODELS[world.ship];
    const { pen, kit } = this;
    const c = Math.cos(p.aim);
    const n = Math.sin(p.aim);
    const spot = (px: number, py: number): [number, number] => [x + c * px - n * py, y + n * px + c * py];
    const jet = world.ship === 'flare' ? 'torch' : 'jet';
    const flick = fx.reduced ? 1 : 0.85 + 0.3 * Math.abs(Math.sin(o.time * 47));
    // 船頭兩側的反衝噴口：開火時和砲口一起往前噴，船就往後退
    if (fx.thrust > 0.05) {
      for (const [vx, vy, va] of m.vents) this.stamp(jet, ...spot(vx, vy), p.aim + va, 0.42 * fx.thrust * flick, 0.42 * Math.min(1, fx.thrust));
    }
    if (fx.muzzle > 0) {
      const big = 1 + fx.muzzlePower * 1.8;
      ctx.globalAlpha = Math.min(1, fx.muzzle * 1.6);
      for (const [mx, my] of m.muzzle) this.stamp(jet, ...spot(mx - 4, my), p.aim, 0.75 * big * (0.5 + 0.5 * fx.muzzle), 0.7 * big);
    }
    // 蓄力時砲口聚光
    const hold = Math.max(p.charging ? p.charge : 0, p.wind);
    const blink = p.invuln > 0 && !fx.reduced && Math.floor(o.time * 16) % 2 === 0;
    ctx.globalAlpha = blink ? 0.45 : 1;
    // 砲管被每一發往後推；重錘蓄力時慢慢往後拉
    const back = fx.muzzle * (3 + fx.muzzlePower * 6) + p.wind * 4;
    const kick = fx.muzzle * (0.8 + fx.muzzlePower * 3);
    if (world.gun.tail) pen.put(kit.gun(world.ship), ...spot(-1 + fx.muzzle * 3, 0), p.aim + Math.PI, 0.82);
    pen.put(kit.gun(world.ship), ...spot(-back, 0), p.aim);
    pen.put(kit.hull(world.ship, p.hp === 1 ? 2 : p.hp < p.maxHp ? 1 : 0), ...spot(-kick, 0), p.aim);
    pen.reset();
    ctx.globalAlpha = 1;
    if (hold > 0) for (const [mx, my] of m.muzzle) this.glow('#bff6ff', ...spot(mx - back + 2, my), 7 + hold * 17, 0.95);
    // 護盾：很久的無敵才畫罩子，受傷後的短暫無敵只閃爍
    if (p.invuln > 1.6 && !world.demo) {
      ctx.strokeStyle = ctx.fillStyle = COLOR.ship;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) ctx.lineTo(x + Math.cos((i * TAU) / 6 + o.time * 0.6) * 24, y + Math.sin((i * TAU) / 6 + o.time * 0.6) * 24);
      ctx.globalAlpha = 0.1;
      ctx.fill();
      ctx.globalAlpha = 0.7;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // 衝撞裝甲：速度夠了，船前出現弓形震波
    const speed = Math.hypot(p.vx, p.vy);
    if (world.gun.ramDmg > 0 && speed >= ramSpeedNow(world)) {
      const a = Math.atan2(p.vy, p.vx);
      ctx.strokeStyle = '#ffffff';
      for (const [r, w, al] of [[24, 3.4, 0.9], [30, 1.8, 0.45]] as const) {
        ctx.lineWidth = w;
        ctx.globalAlpha = al;
        ctx.beginPath();
        ctx.arc(x, y, r, a - 0.85, a + 0.85);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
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
      // 瞄準線越長代表力道越大，蓄滿時變粗
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = full ? 0.95 : 0.55;
      ctx.lineWidth = full ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(x + c * 40, y + s * 40);
      ctx.lineTo(x + c * (40 + 50 * p.wind), y + s * (40 + 50 * p.wind));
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
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalAlpha = red;
      ctx.drawImage(this.art.vignette(), 0, 0, this.cssW, this.cssH);
      ctx.globalAlpha = 1;
      this.pen.reset();
    }
  }
}

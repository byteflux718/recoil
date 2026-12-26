import { BOSS, GUNNER, HEAVY, SPAWN, SPLITTER } from '../sim/config.ts';
import { clamp, lerp } from '../sim/rules.ts';
import type { World } from '../sim/types.ts';
import { forecast, ramSpeedNow } from '../sim/handling.ts';
import { boing, CALM, drawFoe, drawShip, Troupe, wire } from './acting.ts';
import { BossActor, drawBossFall, FALL } from './boss.ts';
import { ART, COMMON, drawBoom, drawBullet, shipSet, type ArtId, type ShipFace, type Wear } from './cast.ts';
import type { Effects } from './effects.ts';
import { disc, fill, line, P, sheet, Sheet, squash, stamp, star, TAU, type G, type Sprite } from './ink.ts';
import { COLOR, FOE, OUT, WHITE } from './palette.ts';
import { Backdrop, isBossWave, sceneFor, type SceneId } from './scenery.ts';
import { TerrainArt } from './terrain.ts';

const MARGIN = 8;
const FONT = '"PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", system-ui, sans-serif';
/** 敵彈的刺每 1/7 圈就重複，轉這幾格就夠 */
const TURNS = 6;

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

/** 船畫得比碰撞圈大一點，手機上才認得出來；船身仍貼著碰撞圈 */
const SHIP_SIZE = 1.12;
/** 彗星子彈的三層外形（墨線、青色、白芯），朝右的 x、y 依序排 */
const BOLT = [
  [[-25, 0, -10, -7.4, 3, -7.4, 9, -5.8, 12.4, 0, 9, 5.8, 3, 7.4, -10, 7.4], OUT],
  [[-20, 0, -9, -5, 2.5, -5, 7.5, -3.6, 10, 0, 7.5, 3.6, 2.5, 5, -9, 5], COLOR.ship],
  [[-5.4, 0, -4, -2, 5, -2, 6.8, 0, 5, 2, -4, 2], WHITE],
] as const;
const HOLE = star(11, 24, 37, 0, (i) => 0.86 + 0.28 * Math.sin(i * 2.4));
const BANG = 'M-7 -22H7L4 5H-4ZM-5 14A5 5 0 1 0 5 14A5 5 0 1 0 -5 14Z';

/** 把世界畫到畫布上。只讀狀態，不修改遊戲。素材的做法見 docs/ART.md。 */
export class Renderer {
  private ctx: G;
  private art = new Sheet<ArtId>(2, ART);
  private back = new Backdrop();
  private troupe = new Troupe();
  private boss = new BossActor();
  private terrain = new TerrainArt();
  /** 敵彈各個角度排成一條，直接對齊像素貼上 */
  private pearls: HTMLCanvasElement | null = null;
  private pearlK = 0;
  private words = new Map<string, Sprite>();
  private last = 0;
  private dt = 0;
  private aim = 0;
  /** 貼圖最多畫到一單位幾像素 */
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

  /** 指定背景；null 就依波次輪流 */
  scene: SceneId | null = null;
  private stormy = false;

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
  }

  /** 縮放變很多才重畫貼圖；掉幀時降低解析度就直接縮小現有的 */
  private bake(): void {
    const s = clamp(this.dpr * this.scale * 1.1, 1.2, this.maxBake);
    if (s > this.art.s * 1.2 || s < this.art.s * 0.45) this.art = new Sheet<ArtId>(s, ART);
    this.art.pixel = this.dpr * this.scale;
  }
  /** 這一刻該顯示哪個背景。頭目發怒就換成紅色的暴風，打倒後維持到這一波結束 */
  private sceneOf(world: World): SceneId {
    const own = world.course?.level.scene;
    if (own && !this.scene) return own === 'storm' && world.boss?.boss?.rage ? 'stormRage' : own;
    this.stormy = isBossWave(world.wave) && (world.boss ? world.boss.boss!.rage : this.stormy);
    return this.scene ?? sceneFor(world.wave, this.stormy);
  }
  /** 這一波要用的東西都畫好了 */
  settled(world: World): boolean {
    return this.back.shows(this.sceneOf(world)) && !this.art.warm([...shipSet(world.ship), ...COMMON]);
  }

  /** 依視窗大小決定場地。小螢幕看到的場地較小，物件才不會縮到看不清楚。 */
  resize(cssW: number, cssH: number, deviceRatio: number, inset: Insets, place: { x: number; y: number; scale: number; flip: boolean } | null = null): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = Math.max(1, Math.min(deviceRatio, this.maxDpr));
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    if (this.arena && place) {
      // 關卡的位置由 app/level-layout.ts 算好
      ({ x: this.offX, y: this.offY, scale: this.scale, flip: this.flip } = place);
      ({ w: this.worldW, h: this.worldH } = this.arena);
      this.bake();
      return;
    }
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

  /** 之後的座標都是場地座標。直向的每日挑戰把 x、y 對調 */
  private toField(ox = 0, oy = 0): void {
    const k = this.dpr * this.scale;
    const x = (this.offX + ox) * this.dpr;
    const y = (this.offY + oy) * this.dpr;
    if (this.flip) this.ctx.setTransform(0, k, k, 0, x, y);
    else this.ctx.setTransform(k, 0, 0, k, x, y);
  }
  /** 在 (x,y) 畫不能跟著座標對調的東西：文字和驚嘆號 */
  private upright(x: number, y: number, f: () => void): void {
    this.ctx.save();
    this.ctx.translate(x, y);
    if (this.flip) this.ctx.transform(0, 1, 1, 0, 0, 0);
    f();
    this.ctx.restore();
  }
  private put(p: Sprite, x: number, y: number, rot: number, sx = 1, sy = sx): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    stamp(ctx, p);
    ctx.restore();
  }

  draw(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx, dpr } = this;
    this.dt = clamp(o.time - this.last, 0, 0.1);
    this.last = o.time;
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
    const { cssW, cssH } = this;
    this.back.draw(ctx, this.sceneOf(world), cssW, cssH, dpr, (0.5 - at.x / cssW) * 18 * far + ox * 0.6, (0.5 - at.y / cssH) * 18 * far + oy * 0.6, this.dt, fx.reduced ? 0 : o.time);

    this.toField(ox, oy);
    ctx.lineJoin = ctx.lineCap = 'round';
    // 場地外看得到背景，所以場上的東西不能畫出邊界
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, world.w, world.h);
    ctx.clip();
    fx.grid.draw(ctx, '#a99fe0');
    this.terrain.draw(ctx, world, this.flip, fx.reduced ? 0 : o.time);
    this.drawTrail(fx, world.ship === 'puck');
    this.drawFlames(world, o);
    this.drawZones(world, o);
    this.drawWarnings(world, o);
    this.drawTelegraphs(world, o);
    this.drawRings(fx);
    this.drawPuffs(fx);
    this.drawShards(world, o);
    this.drawBooms(fx);
    this.drawShots(world, o);
    for (const e of world.enemies) {
      if (e.boss) this.boss.draw(ctx, e, lerp(e.px, e.x, o.alpha), lerp(e.py, e.y, o.alpha), this.flip, p, o.time, this.dt, fx.reduced);
    }
    const look = { px: p.x, py: p.y, time: o.time, dt: this.dt, reduced: fx.reduced };
    for (const e of world.enemies) if (!e.boss) this.troupe.draw(ctx, this.art, e, lerp(e.px, e.x, o.alpha), lerp(e.py, e.y, o.alpha), look);
    if (fx.fall && fx.fall.t < FALL) this.upright(fx.fall.x, fx.fall.y, () => drawBossFall(ctx, fx.fall!.t, fx.reduced));
    this.drawDebris(fx);
    this.drawParticles(fx);
    ctx.restore();
    this.drawWalls(world, fx, o);
    if (fx.shipVisible && !world.demo && !world.over) this.drawForecast(world);
    if (fx.shipVisible) this.drawPlayer(world, fx, o);
    this.drawPopups(fx);
    // 敵彈永遠在最上層
    this.drawEnemyShots(world, o);
    if (o.demo) this.drawDemoArrows(world);
    if (o.crosshair) this.drawCrosshair(o.crosshair.x, o.crosshair.y, world);

    const white = fx.reduced ? 0 : fx.heavyFlash * 0.1 + Math.max(0, fx.hurtFlash - 0.8) * 1.1;
    if (white > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = white;
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.globalAlpha = 1;
    }
    // 還沒用到的貼圖每個畫面先畫一兩張，不等到戰鬥中才畫
    for (let i = 0; i < (world.demo ? 4 : 2) && this.art.warm([...shipSet(world.ship), ...COMMON]); i++);
  }

  /** 場地邊界：同一張背景延伸到場地外面但壓暗，一圈黃線就是真正會撞到的位置。受擊閃白、只剩一格變紅 */
  private drawWalls(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx } = this;
    const { w, h } = world;
    const last = world.player.hp === 1 && !world.demo && !world.over;
    ctx.fillStyle = OUT;
    ctx.globalAlpha = 0.5;
    for (const [x, y, a, b] of [[-900, -900, w + 1800, 900], [-900, h, w + 1800, 900], [-900, 0, 900, h], [w, 0, 900, h]] as const) ctx.fillRect(x, y, a, b);
    ctx.globalAlpha = 1;
    // 直邊用方塊、四個角才畫弧線：一整圈圓角框的路徑和畫面一樣大，每格都畫太貴。圓角要小，場地的角才不會露出框外
    const R = 6;
    const corners = [[0, 0, 2], [w, 0, 3], [w, h, 0], [0, h, 1]] as const;
    const cx = (x: number) => (x ? w - R : R);
    const cy = (y: number) => (y ? h - R : R);
    const beat = last && !fx.reduced ? 1.5 + 1.5 * Math.sin(o.time * 6) : 0;
    const edge = (c: string, t: number) => {
      ctx.fillStyle = ctx.strokeStyle = c;
      for (const at of [0, h]) ctx.fillRect(R, at - t / 2, w - R * 2, t);
      for (const at of [0, w]) ctx.fillRect(at - t / 2, R, t, h - R * 2);
      ctx.lineWidth = t;
      for (const [x, y, q] of corners) {
        ctx.beginPath();
        ctx.arc(cx(x), cy(y), R, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
        ctx.stroke();
      }
    };
    edge(OUT, 9 + beat * 2);
    edge(fx.hurtFlash > 0.4 ? WHITE : last ? COLOR.threat : COLOR.pop, 3.4 + beat);
    // 受擊和危急時，四個角各跳出一個紅色三角
    const red = Math.max(last ? 0.55 : 0, fx.hurtFlash);
    if (red > 0) {
      const d = 60 * red + beat * 3;
      const tips = new Path2D();
      for (const [x, y, dx, dy] of [[0, 0, 1, 1], [w, 0, -1, 1], [w, h, -1, -1], [0, h, 1, -1]] as const) {
        tips.moveTo(x, y);
        tips.lineTo(x + dx * d, y);
        tips.lineTo(x + dx * d * 0.28, y + dy * d * 0.28);
        tips.lineTo(x, y + dy * d);
        tips.closePath();
      }
      ctx.globalAlpha = 0.7;
      fill(ctx, tips, COLOR.threat);
      ctx.globalAlpha = 1;
    }
  }

  /** 尾跡是一條越來越細的色帶；冰壺在冰上留下兩道刻痕 */
  private drawTrail(fx: Effects, twin: boolean): void {
    const { ctx } = this;
    const t = fx.trail;
    if (t.length < 3) return;
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1]!;
      const b = t[i]!;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < 0.4) continue;
      const k = (twin ? 10 : 7.5 * b.life) / d;
      left.push([b.x + (b.y - a.y) * k, b.y - (b.x - a.x) * k]);
      right.push([b.x - (b.y - a.y) * k, b.y + (b.x - a.x) * k]);
    }
    if (left.length < 2) return;
    ctx.globalAlpha = 0.38;
    ctx.beginPath();
    if (twin) {
      for (const side of [left, right]) side.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = '#bfe9ff';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      for (const [x, y] of left) ctx.lineTo(x, y);
      for (const [x, y] of right.reverse()) ctx.lineTo(x, y);
      ctx.fillStyle = COLOR.ship;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawShards(world: World, o: FrameOptions): void {
    const gem = this.art.get('shard');
    for (const s of world.shards) {
      // 快消失時閃爍
      if (s.life < 1.5 && Math.floor(s.life * 8) % 2 === 0) continue;
      const x = lerp(s.px, s.x, o.alpha);
      const y = lerp(s.py, s.y, o.alpha);
      // 像硬幣一樣轉，最窄時仍看得出是菱形
      const turn = 0.55 + 0.45 * Math.abs(Math.cos(o.time * 3.4 + x * 0.01));
      this.upright(x, y, () => {
        this.ctx.scale(turn, 1.08 - turn * 0.08);
        stamp(this.ctx, gem);
      });
    }
  }

  /** 出怪預告：帶刺的洞越開越大，裡面看得到要出來的是誰，四個箭頭往內收 */
  private drawWarnings(world: World, o: FrameOptions): void {
    const { ctx } = this;
    for (const m of world.warnings) {
      const k = clamp(1 - m.t / SPAWN.warn, 0, 1);
      const [color] = FOE[m.kind];
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.save();
      ctx.rotate(o.time * 1.4);
      ctx.scale(0.3 + 0.7 * k, 0.3 + 0.7 * k);
      line(ctx, HOLE, color, 6);
      fill(ctx, HOLE, OUT);
      ctx.restore();
      ctx.save();
      ctx.rotate(m.kind === 'gunner' ? Math.PI / 2 : -Math.PI / 2);
      const s = lerp(0.3, 0.86, k) * (1 + 0.05 * Math.sin(o.time * 18));
      ctx.scale(s, s);
      ctx.globalAlpha = 0.45 + 0.55 * k;
      drawFoe(ctx, this.art, m.kind, { ...CALM, t: o.time, open: 0.5 });
      ctx.restore();
      const r = lerp(66, 40, k);
      const arrows = new Path2D();
      for (let i = 0; i < 4; i++) {
        const a = o.time * 1.6 + (i * TAU) / 4;
        arrows.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        arrows.lineTo(Math.cos(a - 0.16) * (r + 14), Math.sin(a - 0.16) * (r + 14));
        arrows.lineTo(Math.cos(a + 0.16) * (r + 14), Math.sin(a + 0.16) * (r + 14));
        arrows.closePath();
      }
      line(ctx, arrows, OUT, 5);
      fill(ctx, arrows, color);
      ctx.restore();
    }
  }

  /** 敵人的攻擊預告：砲手的瞄準線、裂核的衝刺路線 */
  private drawTelegraphs(world: World, o: FrameOptions): void {
    const { ctx } = this;
    for (const e of world.enemies) {
      if (e.state !== 'aim' || e.boss) continue;
      ctx.save();
      ctx.translate(lerp(e.px, e.x, o.alpha), lerp(e.py, e.y, o.alpha));
      ctx.rotate(e.angle);
      if (e.kind === 'gunner') {
        // 虛線往玩家跑，越接近開火越粗
        const k = 1 - e.timer / GUNNER.windup;
        ctx.setLineDash([13, 13]);
        ctx.lineDashOffset = -o.time * 90;
        ctx.globalAlpha = 0.45 + 0.55 * k;
        const d = P('M36 0H352');
        line(ctx, d, OUT, 5.4 + 1.6 * k);
        line(ctx, d, '#ff7a4a', 2 + 1.6 * k);
      } else {
        const k = clamp(1 - e.timer / SPLITTER.aim, 0, 1);
        const len = SPLITTER.dashSpeed * SPLITTER.dash;
        const { r } = e;
        ctx.fillStyle = FOE.splitter[0];
        ctx.globalAlpha = 0.24;
        ctx.fillRect(0, -r, len, r * 2);
        ctx.globalAlpha = 0.3;
        ctx.fillRect(0, -r, len * k, r * 2);
        ctx.globalAlpha = 0.9;
        const rail = new Path2D();
        rail.moveTo(0, -r);
        rail.lineTo(len, -r);
        rail.moveTo(0, r);
        rail.lineTo(len, r);
        line(ctx, rail, OUT, 4.6);
        line(ctx, rail, FOE.splitter[0], 1.8);
        for (let i = 1; i <= 3; i++) {
          // 箭頭依序亮起
          const x = (len * i) / 3.4 + 5 * Math.sin(o.time * 12 - i);
          const on = k * 3.4 > i;
          const d = new Path2D(`M${x - 9} -13L${x + 7} 0L${x - 9} 13L${x - 3} 0Z`);
          line(ctx, d, OUT, 4.4);
          fill(ctx, d, on ? WHITE : '#c9b2ff');
        }
      }
      ctx.restore();
    }
  }

  /** 火花：頭粗尾尖的小三角，墨色打底，越飛越細。同色的一次畫完 */
  private drawParticles(fx: Effects): void {
    const { ctx } = this;
    for (const [color, list] of fx.particles) {
      if (list.length === 0) continue;
      const ink = new Path2D();
      const body = new Path2D();
      const dart = (d: Path2D, p: (typeof list)[number], w: number, more: number) => {
        const v = Math.hypot(p.vx, p.vy) || 1;
        const ux = p.vx / v;
        const uy = p.vy / v;
        const back = v * 0.036 + 3 + more;
        const x = p.x + ux * more;
        const y = p.y + uy * more;
        d.moveTo(x - uy * w, y + ux * w);
        d.lineTo(x + uy * w, y - ux * w);
        d.lineTo(x - ux * (back + more), y - uy * (back + more));
      };
      for (const p of list) {
        const w = 0.6 + 1.7 * (p.life / p.max);
        if (w > 1.5) dart(ink, p, w + 1.7, 1.7);
        dart(body, p, w, 0);
      }
      fill(ctx, ink, OUT);
      fill(ctx, body, color);
    }
  }

  /** 煙先脹後縮，不變淡 */
  private drawPuffs(fx: Effects): void {
    for (const q of fx.puffs) {
      const f = 1 - q.life / q.max;
      const k = (q.size / 20) * (f < 0.25 ? 0.4 + 2.4 * f : ((1 - f) / 0.75) ** 0.7);
      this.put(this.art.get(`puff/${q.tint}`), q.x, q.y, q.rot + f * 1.2, k);
    }
  }

  /** 漫畫爆炸：小亮點、炸到最大、中空的一圈往外散 */
  private drawBooms(fx: Effects): void {
    const { ctx } = this;
    for (const b of fx.booms) {
      if (b.wait > 0) continue;
      const f = 1 - b.life / b.max;
      const frame = f < 0.2 ? 0 : f < 0.56 ? 1 : 2;
      const k = frame === 0 ? 0.8 + f * 2.2 : frame === 1 ? 1.06 - Math.abs(f - 0.34) * 0.4 : 1.02 + (f - 0.56) * 0.5;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot + f * 0.5);
      ctx.scale((b.size / 46) * k, (b.size / 46) * k);
      drawBoom(ctx, frame, b.tint, b.size > 85);
      ctx.restore();
    }
  }

  private drawDebris(fx: Effects): void {
    for (const d of fx.debris) {
      const f = d.life / d.max;
      this.put(this.art.get(d.art), d.x, d.y, d.rot, d.scale * Math.min(1, f * 2.6));
    }
  }

  /** 一團團疊在一起的火：先全部描邊、再塗色、最後白芯，看起來是連成一片的一把火 */
  private blobs(list: readonly (readonly [x: number, y: number, r: number, core: number])[], color: string): void {
    const { ctx } = this;
    for (const [c, grow] of [[OUT, 2.8], [color, 0], [WHITE, -1]] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      for (const [x, y, r, core] of list) {
        const q = grow < 0 ? r * core : r + grow;
        if (q < 0.6) continue;
        ctx.moveTo(x + q, y);
        ctx.arc(x, y, q, 0, TAU);
      }
      ctx.fill();
    }
  }

  private drawShots(world: World, o: FrameOptions): void {
    const { art } = this;
    const at = (s: { px: number; x: number; py: number; y: number }): [number, number] => [lerp(s.px, s.x, o.alpha), lerp(s.py, s.y, o.alpha)];
    const tongues = world.ship === 'flare';
    if (tongues) {
      // 火舌：越飛越大團，到射程盡頭就縮掉，看得出打得到哪裡
      const fire: [number, number, number, number][] = [];
      for (const s of world.shots) {
        if (s.heavy || s.homing) continue;
        const [x, y] = at(s);
        const age = clamp(1 - s.life / world.gun.shotLife, 0, 1);
        const v = Math.hypot(s.vx, s.vy) || 1;
        const r = (6 + 11 * age) * (age > 0.8 ? (1 - age) / 0.2 : 1);
        fire.push([x, y, r, 0.62 - 0.6 * age]);
        // 後面再接兩團，整把火才連得起來
        for (const back of [15, 29]) if (age > 0.1) fire.push([x - (s.vx / v) * back, y - (s.vy / v) * back, r * 0.86, 0.55 - 0.6 * age]);
      }
      this.blobs(fire, COLOR.flame);
    }
    // 各船的子彈圖和它的基準半徑
    const [id, unit] = ({ comet: ['bolt', 5], puck: ['slug', 8], flare: ['bolt', 5], hammer: ['shell', 18] } as const)[world.ship];
    const bolts: [number, number, number, number][] = [];
    for (const s of world.shots) {
      if (tongues && !s.heavy && !s.homing) continue;
      const a = Math.atan2(s.vy, s.vx);
      const [x, y] = at(s);
      if (s.heavy) this.put(art.get('heavy'), x, y, a, s.r / 11, (s.r / 11) * (1 + 0.08 * Math.sin(o.time * 60)));
      else if (s.homing) this.put(art.get('seek'), x, y, a);
      else if (id === 'bolt') bolts.push([x, y, a, s.r / unit]);
      else this.put(art.get(id), x, y, a, s.r / unit);
    }
    if (bolts.length) this.drawBolts(bolts);
  }

  /** 彗星的子彈一次會有上百發：全部排進同一個路徑，描邊、上色、白芯各塗一次就好 */
  private drawBolts(list: readonly (readonly [x: number, y: number, a: number, k: number])[]): void {
    for (const [shape, color] of BOLT) {
      const d = new Path2D();
      for (const [x, y, a, k] of list) {
        const c = Math.cos(a) * k;
        const s = Math.sin(a) * k;
        for (let i = 0; i < shape.length; i += 2) {
          const u = shape[i]!;
          const v = shape[i + 1]!;
          if (i) d.lineTo(x + c * u - s * v, y + s * u + c * v);
          else d.moveTo(x + c * u - s * v, y + s * u + c * v);
        }
      }
      fill(this.ctx, d, color);
    }
  }

  /** 自己留下的火和地雷 */
  private drawFlames(world: World, o: FrameOptions): void {
    const { ctx } = this;
    if (world.flames.length) {
      this.blobs(world.flames.map((f, i) => {
        const k = f.life / world.gun.flameLife;
        return [f.x + Math.sin(o.time * 13 + i) * 2, f.y + Math.cos(o.time * 11 + i) * 2, 3 + 12 * Math.sqrt(k), 0.7 * k] as const;
      }), COLOR.flame);
    }
    for (const m of world.mines) {
      ctx.setLineDash([12, 11]);
      ctx.lineDashOffset = -o.time * 24;
      wire(ctx, disc(m.x, m.y, world.gun.mineR), COLOR.flame, 2.4, 0.7);
      ctx.setLineDash([]);
      // 快引爆時睜眼、一脹一縮
      const soon = m.t < 0.5;
      const s = 1.05 + (soon ? 0.16 : 0.04) * Math.sin(o.time * (soon ? 34 : 7));
      this.upright(m.x, m.y, () => {
        ctx.scale(s, s);
        stamp(ctx, this.art.get(soon ? 'mine/1' : 'mine/0'));
      });
    }
  }

  /** 爆炸預告：虛線圈是範圍，裡面填滿時引爆；中央的驚嘆號越跳越快 */
  private danger(x: number, y: number, r: number, k: number, time: number, mark: boolean): void {
    const { ctx } = this;
    ctx.globalAlpha = 0.15;
    fill(ctx, disc(x, y, r), COLOR.threat);
    ctx.globalAlpha = 0.26;
    fill(ctx, disc(x, y, r * clamp(k, 0, 1)), COLOR.threat);
    ctx.globalAlpha = 1;
    ctx.setLineDash([16, 11]);
    ctx.lineDashOffset = time * 20;
    wire(ctx, disc(x, y, r), COLOR.threat, 3.4);
    ctx.setLineDash([]);
    // 四個往內收的箭頭
    const tips = new Path2D();
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + time * 0.5;
      const q = r - 16 - Math.min(20, r * 0.16) * k;
      tips.moveTo(x + Math.cos(a) * (q - 13), y + Math.sin(a) * (q - 13));
      tips.lineTo(x + Math.cos(a - 9 / r) * q, y + Math.sin(a - 9 / r) * q);
      tips.lineTo(x + Math.cos(a + 9 / r) * q, y + Math.sin(a + 9 / r) * q);
      tips.closePath();
    }
    line(ctx, tips, OUT, 5);
    fill(ctx, tips, COLOR.threat);
    if (!mark) return;
    this.upright(x, y, () => {
      const s = 1 + 0.16 * Math.abs(Math.sin(time * (5 + 9 * k)));
      ctx.scale(s, s);
      line(ctx, BANG, OUT, 8);
      fill(ctx, BANG, WHITE);
    });
  }

  private drawZones(world: World, o: FrameOptions): void {
    for (const z of world.zones) this.danger(z.x, z.y, z.r, 1 - z.t / z.dur, o.time, true);
    const e = world.boss;
    if (e?.boss?.mode === 'inhale') this.danger(e.x, e.y, BOSS.inhaleR, 1 - e.boss.t / e.boss.dur, o.time, false);
  }

  private drawEnemyShots(world: World, o: FrameOptions): void {
    if (world.enemyShots.length === 0) return;
    const { ctx } = this;
    const k = this.dpr * this.scale;
    const size = Math.ceil(36 * k);
    if (!this.pearls || this.pearlK !== k) {
      const [c, g] = sheet(size * TURNS, size);
      for (let i = 0; i < TURNS; i++) {
        g.setTransform(k, 0, 0, k, size * (i + 0.5), size / 2);
        drawBullet(g, ((i / TURNS) * TAU) / 7);
      }
      this.pearls = c;
      this.pearlK = k;
    }
    const m = ctx.getTransform();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const b of world.enemyShots) {
      const x = lerp(b.px, b.x, o.alpha);
      const y = lerp(b.py, b.y, o.alpha);
      const turn = Math.floor(b.age * 24) % TURNS;
      ctx.drawImage(this.pearls, turn * size, 0, size, size, Math.round(m.a * x + m.c * y + m.e - size / 2), Math.round(m.b * x + m.d * y + m.f - size / 2), size, size);
    }
    ctx.setTransform(m);
  }

  private drawPlayer(world: World, fx: Effects, o: FrameOptions): void {
    const { ctx } = this;
    const p = world.player;
    const x = lerp(p.px, p.x, o.alpha);
    const y = lerp(p.py, p.y, o.alpha);
    // 重擊的冷卻環：滿一圈就能用；蓄力時變成往內收的白圈
    if (!world.demo) {
      const ready = 1 - p.heavyCd / Math.max(HEAVY.cooldown, world.gun.heavyCd);
      line(ctx, disc(x, y, 36), OUT, 6);
      const arc = new Path2D();
      arc.arc(x, y, 36, -Math.PI / 2, -Math.PI / 2 + TAU * ready);
      line(ctx, arc, ready >= 1 ? COLOR.ship : '#8f8bd0', 3);
      if (p.charging) wire(ctx, disc(x, y, lerp(66, 36, p.charge)), p.charge >= 1 ? COLOR.pop : WHITE, 2.4 + p.charge * 3);
      this.drawGauge(world, x, y, o);
    }

    const hold = Math.max(p.charging ? p.charge : 0, p.wind);
    const wear: Wear = world.demo || p.hp >= p.maxHp ? 0 : p.hp === 1 ? 2 : 1;
    const blink = (o.time * 0.29) % 1 < 0.035;
    const face: ShipFace = fx.ouch > 0 ? 'ouch' : hold > 0.15 || fx.thrust > 0.55 ? 'fire' : blink ? 'blink' : wear === 2 ? 'worry' : 'calm';
    // 急轉時身體跟著甩一下
    const swing = Math.atan2(Math.sin(p.aim - this.aim), Math.cos(p.aim - this.aim));
    this.aim = p.aim;
    if (Math.abs(swing) > 0.8) fx.jelly.poke(p.aim + Math.PI / 2, 0.16);

    const soft = fx.reduced ? 0.25 : 1;
    const speed = Math.hypot(p.vx, p.vy);
    const kick = fx.muzzle * (1 + fx.muzzlePower * 5);
    ctx.save();
    ctx.translate(x - Math.cos(p.aim) * kick, y - Math.sin(p.aim) * kick);
    // 蓄滿時發抖
    if (hold > 0.6 && !fx.reduced) ctx.translate(Math.sin(o.time * 90) * hold, Math.cos(o.time * 77) * hold);
    fx.jelly.apply(ctx, soft, Math.atan2(p.vy, p.vx), Math.min(0.13, speed / 4600));
    if (hold > 0) squash(ctx, p.aim, 1 - 0.13 * hold * soft, 1 + 0.1 * hold * soft);
    ctx.rotate(p.aim);
    ctx.scale(SHIP_SIZE, SHIP_SIZE);
    if (p.invuln > 0 && !fx.reduced && Math.floor(o.time * 16) % 2 === 0) ctx.globalAlpha = 0.45;
    drawShip(ctx, this.art, {
      id: world.ship, wear, face, tail: world.gun.tail, beat: Math.floor(o.time * 30),
      back: fx.muzzle * (4 + fx.muzzlePower * 8) + p.wind * 5, muzzle: fx.muzzle > 0.08 ? (0.45 + 0.55 * fx.muzzle) * (1 + fx.muzzlePower * 0.7) : 0, thrust: fx.thrust,
    });
    // 蓄力時砲口聚出一顆星
    if (hold > 0) this.put(this.art.get('spark'), 34, 0, o.time * 6, 0.35 + hold * 0.7);
    ctx.restore();

    // 護盾：很久的無敵才畫泡泡，受傷後的短暫無敵只閃爍
    if (p.invuln > 1.6 && !world.demo) {
      const wob = fx.reduced ? 0 : Math.sin(o.time * 7) * 0.05;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1 + wob, 1 - wob);
      ctx.globalAlpha = 0.2;
      fill(ctx, disc(0, 0, 31), COLOR.ship);
      ctx.setLineDash([30, 9]);
      ctx.lineDashOffset = o.time * 40;
      wire(ctx, disc(0, 0, 31), WHITE, 3.4);
      ctx.setLineDash([]);
      ctx.restore();
    }
    // 衝撞裝甲：速度夠了，船前頂著一道弓形衝擊波
    if (world.gun.ramDmg > 0 && speed >= ramSpeedNow(world)) {
      const push = 1 + 0.06 * Math.sin(o.time * 40);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.scale(push, push);
      line(ctx, 'M8 -34C34 -26 40 -10 42 0C40 10 34 26 8 34C24 20 27 10 27 0C27 -10 24 -20 8 -34Z', OUT, 6);
      fill(ctx, 'M8 -34C34 -26 40 -10 42 0C40 10 34 26 8 34C24 20 27 10 27 0C27 -10 24 -20 8 -34Z', COLOR.pop);
      ctx.restore();
    }
  }

  /** 冰壺的滑行路線、重錘放開後的落點 */
  private drawForecast(world: World): void {
    const { ctx } = this;
    const path = forecast(world);
    if (path.length === 0) return;
    const dots = new Path2D();
    path.forEach((q, i) => {
      const r = 4 - (i / path.length) * 2;
      dots.moveTo(q.x + r, q.y);
      dots.arc(q.x, q.y, r, 0, TAU);
    });
    line(ctx, dots, OUT, 3.6);
    fill(ctx, dots, WHITE);
    const end = path.at(-1)!;
    wire(ctx, disc(end.x, end.y, 13), COLOR.ship, 3);
  }

  /** 重錘的蓄力、火舌的熱度，畫在船旁邊，不用移開視線 */
  private drawGauge(world: World, x: number, y: number, o: FrameOptions): void {
    const { ctx } = this;
    const p = world.player;
    if (p.wind > 0 && !p.charging) {
      const full = p.wind >= 1;
      const c = Math.cos(p.aim);
      const s = Math.sin(p.aim);
      // 箭頭越長代表力道越大，蓄滿時變黃
      const tip = 48 + 50 * p.wind;
      const arrow = new Path2D();
      arrow.moveTo(x + c * 46, y + s * 46);
      arrow.lineTo(x + c * tip, y + s * tip);
      arrow.moveTo(x + c * (tip - 9) - s * 9, y + s * (tip - 9) + c * 9);
      arrow.lineTo(x + c * tip, y + s * tip);
      arrow.lineTo(x + c * (tip - 9) + s * 9, y + s * (tip - 9) - c * 9);
      wire(ctx, arrow, full ? COLOR.pop : WHITE, full ? 5 : 3.4);
    }
    if (p.heat > 0.02) {
      const { heat } = world.gun;
      wire(ctx, disc(x, y, 45), '#4b4180', 2, 0.8);
      const arc = new Path2D();
      arc.arc(x, y, 45, -Math.PI / 2, -Math.PI / 2 + TAU * p.heat);
      wire(ctx, arc, p.hot ? (Math.sin(o.time * 24) > 0 ? WHITE : '#8f8bd0') : p.heat > 0.75 ? COLOR.pop : COLOR.flame, 5);
      if (p.hot && heat) {
        // 退到這條刻度就能再噴
        const a = -Math.PI / 2 + TAU * heat.resume;
        const mark = new Path2D();
        mark.moveTo(x + Math.cos(a) * 38, y + Math.sin(a) * 38);
        mark.lineTo(x + Math.cos(a) * 53, y + Math.sin(a) * 53);
        wire(ctx, mark, COLOR.shard, 4);
      }
    }
  }

  /** 震波：墨線夾著一圈實色，越擴越細 */
  private drawRings(fx: Effects): void {
    for (const r of fx.rings) {
      const k = 1 - r.life / r.max;
      const w = r.width * (1 - k) ** 0.8;
      const p = disc(r.x, r.y, lerp(r.r, r.to, 1 - (1 - k) ** 3));
      line(this.ctx, p, OUT, w + 3 * (1 - k));
      line(this.ctx, p, r.color, w);
    }
  }

  private drawPopups(fx: Effects): void {
    const { ctx } = this;
    for (const p of fx.popups) {
      // 彈出來，最後縮掉
      const age = p.max - p.life;
      const s = (1 - boing(age * 1.3) * 0.6) * clamp(p.life * 7, 0, 1);
      if (s < 0.05) continue;
      const word = this.word(p.text, p.size, p.color);
      this.upright(p.x, p.y, () => {
        ctx.scale(s, s);
        stamp(ctx, word);
      });
    }
  }
  /** 有墨線的字很貴，畫一次就留著；分數常常重複 */
  private word(text: string, size: number, color: string): Sprite {
    const k = this.dpr * this.scale;
    const key = `${text}/${Math.round(size)}/${color}/${k}`;
    let p = this.words.get(key);
    if (p) return p;
    const { ctx } = this;
    const font = `900 ${Math.round(size)}px ${FONT}`;
    ctx.font = font;
    const w = ctx.measureText(text).width + size * 0.5 + 8;
    const h = size * 1.7;
    const [c, g] = sheet(w * k, h * k);
    g.setTransform(k, 0, 0, k, (w / 2) * k, (h / 2) * k);
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.strokeStyle = OUT;
    g.lineWidth = 3 + size * 0.18;
    g.strokeText(text, 0, 0);
    g.fillStyle = color;
    g.fillText(text, 0, 0);
    if (this.words.size > 30) this.words.clear();
    p = { c, x: -w / 2, y: -h / 2, w: c.width / k, h: c.height / k };
    this.words.set(key, p);
    return p;
  }

  private drawCrosshair(x: number, y: number, world: World): void {
    const { ctx } = this;
    const ready = world.player.heavyCd === 0;
    const d = new Path2D();
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4;
      d.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
      d.lineTo(x + Math.cos(a) * 17, y + Math.sin(a) * 17);
    }
    wire(ctx, d, WHITE, 3.4);
    line(ctx, disc(x, y, 2.4), OUT, 4);
    fill(ctx, disc(x, y, 2.4), ready ? COLOR.pop : WHITE);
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
    const x0 = p.x + Math.cos(a) * 46;
    const y0 = p.y + Math.sin(a) * 46;
    const x1 = p.x + Math.cos(a) * 94;
    const y1 = p.y + Math.sin(a) * 94;
    const arrow = new Path2D();
    arrow.moveTo(x0, y0);
    arrow.lineTo(x1, y1);
    arrow.moveTo(x1 - Math.cos(a - 0.7) * 16, y1 - Math.sin(a - 0.7) * 16);
    arrow.lineTo(x1, y1);
    arrow.lineTo(x1 - Math.cos(a + 0.7) * 16, y1 - Math.sin(a + 0.7) * 16);
    line(ctx, arrow, OUT, 11);
    line(ctx, arrow, COLOR.shard, 5.5);
    ctx.font = `900 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = (text: string, x: number, c: string) => {
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 6;
      ctx.strokeText(text, clamp(x, 56, world.w - 56), p.y - 40);
      ctx.fillStyle = c;
      ctx.fillText(text, clamp(x, 56, world.w - 56), p.y - 40);
    };
    label('船飛這邊', p.x + Math.cos(a) * 72, COLOR.shard);
    label('子彈打這邊', p.x + Math.cos(p.aim) * 84, COLOR.flame);
    ctx.restore();
  }
}

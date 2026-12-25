import type { ShipId } from '../sim/ships.ts';
import type { GameEvent, World } from '../sim/types.ts';
import { Grid } from './grid.ts';
import { PIECES, type PartId } from './models.ts';
import { COLOR, ENEMY_COLOR } from './palette.ts';
import type { EnemyKind } from '../sim/config.ts';

interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; drag: number;
  /** 碎片會旋轉，火花是沿速度方向的線 */
  chunk: boolean; rot: number;
}
/** 爆開的零件：敵人用自己的零件，船用船身、砲管和陶瓷碎塊 */
interface Debris {
  part: PartId | 'hull' | 'gun'; ship: ShipId;
  x: number; y: number; vx: number; vy: number; rot: number; spin: number; life: number; max: number; scale: number; mirror: boolean;
}
/** 一團火或煙：先是 tint 的顏色，再變成暗色的煙 */
interface Puff {
  x: number; y: number; vx: number; vy: number; rot: number; life: number; max: number; from: number; to: number; tint: Tint;
}
export type Tint = EnemyKind | 'smoke' | 'blue' | 'fire' | 'threat';
interface Ring {
  x: number; y: number; r: number; to: number; life: number; max: number; color: string; width: number;
}
interface Popup {
  x: number; y: number; text: string; life: number; size: number; color: string;
}
interface TrailPoint {
  x: number; y: number; life: number;
}

const MAX_PARTICLES = 700;
const MAX_DEBRIS = 36;
const MAX_RINGS = 26;
const MAX_PUFFS = 30;
const TRAIL_LIFE = 0.5;

/** 所有只跟「感覺」有關的東西：粒子、震動、停格、閃光。只讀遊戲事件，不會改變遊戲狀態。 */
export class Effects {
  /** 依顏色分組，畫的時候同色一次畫完 */
  particles = new Map<string, Particle[]>();
  rings: Ring[] = [];
  popups: Popup[] = [];
  trail: TrailPoint[] = [];
  debris: Debris[] = [];
  puffs: Puff[] = [];
  /** 反衝噴口的火有多大：每一發推上去，停火就熄 */
  thrust = 0;
  grid = new Grid();
  reduced = false;
  shake = 0;
  kickX = 0;
  kickY = 0;
  /** 受擊紅光、重擊白光，0 到 1 */
  hurtFlash = 0;
  heavyFlash = 0;
  /** 槍口火光與槍管後退，1 到 0 */
  muzzle = 0;
  muzzlePower = 0;
  shipVisible = true;
  /** 剩餘停格秒數，由主迴圈扣 */
  hitstop = 0;
  private streaks = 0;
  private stopGap = 0;
  private count = 0;
  private leak = 0;
  private ship: ShipId = 'comet';

  reset(w: number, h: number): void {
    this.particles.clear();
    this.rings = [];
    this.popups = [];
    this.trail = [];
    this.debris = [];
    this.puffs = [];
    this.thrust = 0;
    this.grid.resize(w, h);
    this.shake = this.kickX = this.kickY = this.hurtFlash = this.heavyFlash = this.muzzle = this.muzzlePower = 0;
    this.hitstop = this.stopGap = this.count = 0;
    this.shipVisible = true;
  }

  particleCount(): number {
    return this.count;
  }

  private emit(color: string, p: Particle): void {
    if (this.count >= MAX_PARTICLES) return;
    this.count++;
    const list = this.particles.get(color);
    if (list) list.push(p);
    else this.particles.set(color, [p]);
  }

  private burst(
    x: number, y: number, color: string, n: number, speed: number,
    o: { angle?: number; spread?: number; life?: number; size?: number; chunk?: boolean; drag?: number } = {},
  ): void {
    const { angle = 0, spread = Math.PI, life = 0.5, size = 2.2, chunk = false, drag = 3.2 } = o;
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() * 2 - 1) * spread;
      const v = speed * (0.25 + 0.75 * Math.random());
      const max = life * (0.5 + 0.5 * Math.random());
      this.emit(color, {
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, size: size * (0.6 + 0.7 * Math.random()),
        drag, chunk, rot: Math.random() * 6.28,
      });
    }
  }

  private puff(x: number, y: number, tint: Tint, n: number, size: number, speed: number, life = 0.6): void {
    if (this.puffs.length + n > MAX_PUFFS) this.puffs.splice(0, this.puffs.length + n - MAX_PUFFS);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = speed * Math.random();
      const max = life * (0.7 + 0.5 * Math.random());
      const to = size * (0.7 + 0.6 * Math.random());
      this.puffs.push({
        x: x + Math.cos(a) * size * 0.25, y: y + Math.sin(a) * size * 0.25, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        rot: a, life: max, max, from: to * 0.35, to, tint,
      });
    }
  }

  private shed(part: Debris['part'], x: number, y: number, rot: number, vx: number, vy: number, life: number, scale = 1, mirror = false, spin = 7): void {
    if (this.debris.length >= MAX_DEBRIS) this.debris.shift();
    const max = life * (0.8 + 0.4 * Math.random());
    this.debris.push({ part, ship: this.ship, x, y, vx, vy, rot, spin: (Math.random() * 2 - 1) * spin, life: max, max, scale, mirror });
  }

  private ring(x: number, y: number, to: number, color: string, max = 0.4, width = 3, from = 4): void {
    if (this.rings.length >= MAX_RINGS) this.rings.shift();
    this.rings.push({ x, y, r: from, to, life: max, max, color, width });
  }

  private addShake(v: number): void {
    this.shake = Math.min(1, this.shake + v * (this.reduced ? 0.12 : 1));
  }

  private stop(seconds: number, important = false): void {
    // 連續擊殺時不要一直停格，不然會像掉幀
    if (!important && this.stopGap > 0) return;
    this.hitstop = Math.max(this.hitstop, seconds);
    this.stopGap = 0.16;
  }

  consume(events: GameEvent[]): void {
    for (const e of events) this.on(e);
  }

  private on(e: GameEvent): void {
    switch (e.type) {
      case 'shot': {
        const dx = Math.cos(e.aim);
        const dy = Math.sin(e.aim);
        this.muzzle = 1;
        const big = Math.max(1, Math.min(4, e.power));
        this.muzzlePower = (big - 1) / 5;
        this.thrust = Math.max(this.thrust, Math.min(1.25, 0.6 + 0.2 * e.power));
        this.burst(e.x, e.y, COLOR.ship, Math.round(2 * big), 420 + 60 * (big - 1), { angle: e.aim, spread: 0.35, life: 0.16, size: 1.8 });
        this.grid.push(e.x, e.y, 80 + 30 * big, 0, dx * 70 * Math.min(big, e.power), dy * 70 * Math.min(big, e.power));
        // 重錘蓄夠力時震開身邊的敵人
        if (e.power > 3.2) {
          this.ring(e.x - dx * 20, e.y - dy * 20, 30 * e.power, COLOR.ship, 0.28, 4, 18);
          this.puff(e.x + dx * 16, e.y + dy * 16, 'fire', 2, 30, 90, 0.35);
          this.addShake(0.12);
        }
        this.kick(-dx * 1.6 * Math.min(4, e.power), -dy * 1.6 * Math.min(4, e.power));
        break;
      }
      case 'heavy': {
        const dx = Math.cos(e.aim);
        const dy = Math.sin(e.aim);
        this.muzzle = 1;
        this.muzzlePower = 0.5 + e.power * 0.5;
        this.thrust = 1.6;
        this.burst(e.x, e.y, COLOR.heavy, 26, 900, { angle: e.aim, spread: 0.55, life: 0.4, size: 3 });
        this.puff(e.x + dx * 22, e.y + dy * 22, 'fire', 5, 46, 130, 0.45);
        this.burst(e.x, e.y, COLOR.ship, 18, 380, { life: 0.5 });
        this.ring(e.x, e.y, e.radius, COLOR.ship, 0.35, 5);
        this.grid.push(e.x, e.y, 300, 420, dx * 260, dy * 260);
        this.kick(-dx * 13, -dy * 13);
        this.addShake(0.35 + e.power * 0.25);
        this.heavyFlash = 0.5 + e.power * 0.5;
        this.stop(0.045, true);
        break;
      }
      case 'brake':
        this.ring(e.x, e.y, 34, '#ffffff', 0.25, 4, 16);
        this.burst(e.x, e.y, '#ffffff', 12, 260, { life: 0.3 });
        break;
      case 'windFull':
        this.muzzle = Math.max(this.muzzle, 0.5);
        break;
      case 'overheat':
        this.burst(e.x, e.y, '#c9d6f5', 10, 200, { life: 0.7, size: 3 });
        this.puff(e.x, e.y, 'smoke', 6, 34, 70, 0.9);
        this.popups.push({ x: e.x, y: e.y - 48, text: '過熱', life: 1.2, size: 24, color: '#ffffff' });
        break;
      case 'hit':
        this.burst(e.x, e.y, ENEMY_COLOR[e.kind], 4, 260, { angle: e.angle + Math.PI, spread: 0.8, life: 0.25, size: 1.8 });
        break;
      case 'kill': {
        const c = ENEMY_COLOR[e.kind];
        const big = e.kind === 'splitter' ? 1.6 : e.kind === 'mini' ? 0.55 : 1;
        this.burst(e.x, e.y, c, Math.round(10 * big), 430, { life: 0.5, angle: e.angle, spread: 2.4 });
        this.burst(e.x, e.y, '#ffffff', Math.round(4 * big), 520, { life: 0.2, size: 2 });
        this.puff(e.x, e.y, e.kind, e.kind === 'splitter' ? 3 : e.kind === 'mini' ? 1 : 2, 40 * Math.sqrt(big), 50);
        this.ring(e.x, e.y, 46 * big, c, 0.26, 2);
        // 碎成自己的零件，往子彈飛的方向散開
        const face = Math.random() * 6.28;
        for (const [part, px, py, rot, mirror] of e.kind === 'boss' ? [] : PIECES[e.kind]) {
          const ox = Math.cos(face) * px - Math.sin(face) * py;
          const oy = Math.sin(face) * px + Math.cos(face) * py;
          const v = 90 + Math.random() * 130;
          const out = Math.hypot(ox, oy) < 1 ? e.angle : Math.atan2(oy, ox);
          this.shed(part, e.x + ox, e.y + oy, face + rot, Math.cos(out) * v + Math.cos(e.angle) * 90, Math.sin(out) * v + Math.sin(e.angle) * 90, 0.65, 1, mirror, 10);
        }
        this.grid.push(e.x, e.y, 150 * big, 260 * big);
        this.addShake(0.13 * big);
        this.stop(e.heavy ? 0.06 : 0.03);
        this.popups.push({
          x: e.x, y: e.y - 12, text: `${e.score}`, life: 0.7, size: 12 + Math.min(9, e.mult * 1.4), color: '#e9eef5',
        });
        break;
      }
      case 'spawn':
        this.ring(e.x, e.y, 40, ENEMY_COLOR[e.kind], 0.3, 2);
        this.puff(e.x, e.y, e.kind, 1, 46, 0, 0.35);
        this.grid.push(e.x, e.y, 110, -160);
        break;
      case 'enemyShot':
        this.burst(e.x, e.y, COLOR.threat, 5, 180, { life: 0.25 });
        break;
      case 'dash':
        this.ring(e.x, e.y, 60, ENEMY_COLOR.splitter, 0.3, 3);
        this.grid.push(e.x, e.y, 150, 220);
        break;
      case 'wall':
        if (e.speed > 120) {
          const k = Math.min(1, e.speed / 700);
          this.burst(e.x, e.y, COLOR.ship, Math.round(4 + 10 * k), 320 * k + 60, {
            angle: Math.atan2(e.ny, e.nx), spread: 1.2, life: 0.35,
          });
          this.kick(-e.nx * 7 * k, -e.ny * 7 * k);
          this.grid.push(e.x + e.nx * 30, e.y + e.ny * 30, 130, 0, -e.nx * 240 * k, -e.ny * 240 * k);
        }
        break;
      case 'shotWall':
        this.burst(e.x, e.y, COLOR.ship, 2, 160, { life: 0.18, size: 1.5 });
        break;
      case 'bulletCleared':
        this.burst(e.x, e.y, COLOR.threat, 5, 200, { life: 0.3 });
        break;
      case 'shard':
        this.burst(e.x, e.y, COLOR.shard, 4, 150, { life: 0.3 });
        break;
      case 'hurt':
        this.burst(e.x, e.y, COLOR.ship, 18, 480, { life: 0.6 });
        this.puff(e.x, e.y, 'smoke', 4, 44, 80, 0.8);
        for (let i = 0; i < 5; i++) this.scrap(e.x, e.y, 220, 0.9);
        this.ring(e.x, e.y, 190, COLOR.threat, 0.45, 5);
        this.grid.push(e.x, e.y, 320, 700);
        this.addShake(0.65);
        this.hurtFlash = 1;
        this.stop(0.11, true);
        break;
      case 'waveClear':
        this.ring(e.x, e.y, 900, COLOR.shard, 0.7, 6);
        this.grid.push(e.x, e.y, 700, 520);
        this.addShake(0.2);
        break;
      case 'vanish':
        this.burst(e.x, e.y, ENEMY_COLOR[e.kind], 8, 260, { life: 0.5 });
        break;
      case 'zone':
        this.ring(e.x, e.y, e.r, COLOR.threat, 0.3, 3, e.r * 1.7);
        break;
      case 'blast': {
        const c = e.own ? COLOR.flame : COLOR.threat;
        this.burst(e.x, e.y, c, 20, e.r * 4.5, { life: 0.5, size: 3 });
        this.puff(e.x, e.y, e.own ? 'blue' : 'threat', 9, e.r * 0.95, e.r * 1.1, 0.6);
        this.burst(e.x, e.y, '#ffffff', 8, e.r * 4, { life: 0.25 });
        this.ring(e.x, e.y, e.r, c, 0.4, 7);
        this.grid.push(e.x, e.y, e.r * 2, 520);
        this.addShake(0.32);
        break;
      }
      case 'ram':
        this.burst(e.x, e.y, '#ffffff', 14, 620, { life: 0.3, size: 3 });
        this.ring(e.x, e.y, 60, COLOR.ship, 0.25, 5);
        this.grid.push(e.x, e.y, 170, 380);
        this.addShake(0.3);
        this.stop(0.05);
        break;
      case 'selfPush':
        this.burst(e.x, e.y, COLOR.ship, 7, 300, { angle: e.angle, spread: 0.9, life: 0.3 });
        this.ring(e.x, e.y, 34, COLOR.ship, 0.22, 3);
        break;
      case 'bossIntro':
        this.ring(e.x, e.y, 20, ENEMY_COLOR.boss, 1.9, 8, 520);
        this.ring(e.x, e.y, 20, '#ffffff', 1.4, 3, 340);
        break;
      case 'bossRing':
        this.ring(e.x, e.y, 130, COLOR.threat, 0.35, 6, 40);
        this.grid.push(e.x, e.y, 340, 480);
        this.addShake(0.22);
        break;
      case 'bossRage':
        this.burst(e.x, e.y, ENEMY_COLOR.boss, 40, 700, { life: 0.8 });
        this.puff(e.x, e.y, 'boss', 8, 120, 200, 0.8);
        this.ring(e.x, e.y, 420, ENEMY_COLOR.boss, 0.7, 8);
        this.grid.push(e.x, e.y, 520, 900);
        this.addShake(0.6);
        this.stop(0.12, true);
        break;
      case 'bossDown':
        this.burst(e.x, e.y, ENEMY_COLOR.boss, 110, 900, { life: 1.5, drag: 1.7, size: 3 });
        this.burst(e.x, e.y, '#ffffff', 50, 1200, { life: 0.8 });
        this.puff(e.x, e.y, 'boss', 22, 170, 330, 1.5);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * 6.28 + Math.random() * 0.6;
          const v = 180 + Math.random() * 220;
          this.shed('claw', e.x + Math.cos(a) * 40, e.y + Math.sin(a) * 40, a, Math.cos(a) * v, Math.sin(a) * v, 2, 1, i % 2 === 0, 5);
        }
        for (const [r, life] of [[180, 0.5], [420, 0.9], [900, 1.4]] as const) this.ring(e.x, e.y, r, ENEMY_COLOR.boss, life, 9);
        this.popups.push({ x: e.x, y: e.y - 20, text: `${e.score}`, life: 1.8, size: 38, color: '#ffffff' });
        this.grid.push(e.x, e.y, 900, 1700);
        this.addShake(1);
        this.heavyFlash = 1;
        this.stop(0.22, true);
        break;
      case 'death':
        this.burst(e.x, e.y, COLOR.ship, 50, 640, { life: 1.3, drag: 1.8 });
        this.puff(e.x, e.y, 'blue', 10, 80, 190, 1);
        this.puff(e.x, e.y, 'smoke', 6, 70, 70, 1.8);
        this.shed('hull', e.x, e.y, Math.random() * 6.28, Math.random() * 80 - 40, Math.random() * 80 - 40, 2.6, 1, false, 3);
        this.shed('gun', e.x, e.y, Math.random() * 6.28, Math.random() * 400 - 200, Math.random() * 400 - 200, 2, 1, false, 9);
        for (let i = 0; i < 14; i++) this.scrap(e.x, e.y, 380, 1.8);
        this.burst(e.x, e.y, '#ffffff', 24, 820, { life: 0.5 });
        this.ring(e.x, e.y, 330, COLOR.ship, 0.8, 6);
        this.ring(e.x, e.y, 170, '#ffffff', 0.5, 4);
        this.grid.push(e.x, e.y, 520, 1300);
        this.addShake(1);
        this.hurtFlash = 1;
        this.shipVisible = false;
        this.stop(0.16, true);
        break;
    }
  }

  /** 船掉下來的一塊陶瓷裝甲 */
  private scrap(x: number, y: number, speed: number, life: number): void {
    const a = Math.random() * 6.28;
    const v = speed * (0.3 + 0.7 * Math.random());
    this.shed('scrap', x, y, a, Math.cos(a) * v, Math.sin(a) * v, life, 0.5 + Math.random() * 0.8, false, 12);
  }

  private kick(x: number, y: number): void {
    if (this.reduced) return;
    this.kickX += x;
    this.kickY += y;
  }

  update(dt: number, world: World): void {
    this.stopGap = Math.max(0, this.stopGap - dt);
    this.shake = Math.max(0, this.shake - dt * 1.9);
    this.kickX *= Math.exp(-16 * dt);
    this.kickY *= Math.exp(-16 * dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.4);
    this.heavyFlash = Math.max(0, this.heavyFlash - dt * 6);
    this.muzzle = Math.max(0, this.muzzle - dt * 13);
    this.thrust = Math.max(0, this.thrust - dt * (2.2 + this.thrust * 4));
    this.ship = world.ship;
    const boss = world.boss;
    if (boss?.boss && boss.boss.pull > 0 && !world.offer) {
      const { pull } = boss.boss;
      this.grid.pull(boss.x, boss.y, 430, pull * 9 * dt);
      // 往中心流的光絲，密度就是吸力
      this.streaks += pull * dt * (this.reduced ? 0.12 : 0.3);
      while (this.streaks >= 1) {
        this.streaks--;
        const a = Math.random() * 6.28;
        const d = 170 + Math.random() * 260;
        const v = d * (1.2 + pull / 260);
        const life = (d - boss.r) / v;
        this.emit(ENEMY_COLOR.boss, {
          x: boss.x + Math.cos(a) * d, y: boss.y + Math.sin(a) * d, vx: -Math.cos(a + 0.35) * v, vy: -Math.sin(a + 0.35) * v,
          life, max: life, size: 2, drag: 0, chunk: false, rot: 0,
        });
      }
    }
    this.grid.update(Math.min(dt, 1 / 40));
    // 受損的船漏煙，只剩一格時還會冒火花
    const p = world.player;
    if (this.shipVisible && !world.demo && p.hp <= 2 && p.hp < p.maxHp && (this.leak -= dt) <= 0) {
      this.leak = (p.hp === 1 ? 0.09 : 0.2) * (this.reduced ? 3 : 1);
      this.puff(p.x - Math.cos(p.aim) * 8, p.y - Math.sin(p.aim) * 8, 'smoke', 1, p.hp === 1 ? 20 : 14, 24, 0.7);
      if (p.hp === 1) this.burst(p.x, p.y, '#ffe2a8', 1, 150, { life: 0.3, size: 1.5 });
    }
    const slow = Math.exp(-1.7 * dt);
    this.debris = this.debris.filter((d) => {
      d.vx *= slow;
      d.vy *= slow;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += d.spin * dt;
      return (d.life -= dt) > 0;
    });
    this.puffs = this.puffs.filter((q) => {
      q.vx *= slow;
      q.vy *= slow;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      return (q.life -= dt) > 0;
    });

    this.count = 0;
    for (const list of this.particles.values()) {
      let n = 0;
      for (const p of list) {
        p.life -= dt;
        if (p.life <= 0) continue;
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0 || p.x > world.w) p.vx = -p.vx;
        if (p.y < 0 || p.y > world.h) p.vy = -p.vy;
        p.rot += 5 * dt;
        list[n++] = p;
      }
      list.length = n;
      this.count += n;
    }
    this.rings = this.rings.filter((r) => (r.life -= dt) > 0);
    this.popups = this.popups.filter((p) => {
      p.y -= 38 * dt;
      return (p.life -= dt) > 0;
    });

    this.trail = this.trail.filter((t) => (t.life -= dt / TRAIL_LIFE) > 0);
    if (this.shipVisible) this.trail.push({ x: world.player.x, y: world.player.y, life: 1 });
  }
}

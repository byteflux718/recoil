import type { EnemyKind } from '../sim/config.ts';
import type { ShipId } from '../sim/ships.ts';
import type { GameEvent, World } from '../sim/types.ts';
import { Grid } from './grid.ts';
import { Jelly } from './acting.ts';
import { FALL } from './boss.ts';
import type { ArtId, BoomTint, PuffTint } from './cast.ts';
import { COLOR, FOE, WHITE } from './palette.ts';

interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; drag: number;
}
/** 炸飛的零件：敵人用自己的翅膀、砲管和眼珠，船用船身和砲管 */
interface Debris {
  art: ArtId; x: number; y: number; vx: number; vy: number; rot: number; spin: number; life: number; max: number; scale: number;
}
/** 一團卡通煙：很快脹大，再縮到不見，不會變淡 */
interface Puff {
  x: number; y: number; vx: number; vy: number; rot: number; life: number; max: number; size: number; tint: PuffTint;
}
/** 漫畫爆炸：亮點、炸開、中空的一圈，三格就收掉 */
interface Boom {
  x: number; y: number; rot: number; size: number; life: number; max: number; tint: BoomTint; wait: number;
}
interface Ring {
  x: number; y: number; r: number; to: number; life: number; max: number; color: string; width: number;
}
interface Popup {
  x: number; y: number; text: string; life: number; max: number; size: number; color: string;
}
interface TrailPoint {
  x: number; y: number; life: number;
}

/** 每種敵人炸開後飛出來的零件 */
const BITS: Record<EnemyKind, readonly ArtId[]> = {
  seeker: ['seeker/wingA', 'seeker/wingB', 'bit/seeker', 'bit/eye', 'bit/fang'],
  gunner: ['bit/gunner', 'gunner/barrel', 'bit/gunner', 'gunner/legA', 'gunner/legB'],
  splitter: ['splitter/plate', 'bit/eye', 'splitter/plate', 'bit/mini', 'splitter/plate', 'bit/mini'],
  mini: ['bit/mini', 'bit/mini'],
  boss: [],
};
// 上限訂得低：同時太多爆炸只會擋住敵彈，手機也畫不動。滿了就丟掉最舊的
const MAX_PARTICLES = 220;
const MAX_DEBRIS = 18;
const MAX_BOOMS = 9;
const MAX_RINGS = 12;
const MAX_PUFFS = 14;
const MAX_POPUPS = 12;
const TRAIL_LIFE = 0.5;

/** 所有只跟「感覺」有關的東西：爆炸、煙、飛散的零件、震動、停格、閃光。只讀遊戲事件，不會改變遊戲狀態。 */
export class Effects {
  /** 依顏色分組，畫的時候同色一次畫完 */
  particles = new Map<string, Particle[]>();
  rings: Ring[] = [];
  popups: Popup[] = [];
  trail: TrailPoint[] = [];
  debris: Debris[] = [];
  puffs: Puff[] = [];
  booms: Boom[] = [];
  /** 船的擠壓拉伸 */
  jelly = new Jelly();
  /** 受傷的表情還剩幾秒 */
  ouch = 0;
  /** 頭目被打倒後留在原地演完最後一幕 */
  fall: { x: number; y: number; t: number } | null = null;
  /** 反衝噴口的火有多大：每一發推上去，停火就熄 */
  thrust = 0;
  grid = new Grid();
  reduced = false;
  /** 設定裡的「畫面震動」 */
  quake = true;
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
  private lastX = 0;
  private lastY = 0;
  private steam = 0;
  private ship: ShipId = 'comet';

  reset(w: number, h: number): void {
    this.particles.clear();
    this.rings = [];
    this.popups = [];
    this.trail = [];
    this.debris = [];
    this.puffs = [];
    this.booms = [];
    this.fall = null;
    this.jelly.reset();
    this.thrust = this.ouch = 0;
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
    o: { angle?: number; spread?: number; life?: number; drag?: number } = {},
  ): void {
    const { angle = 0, spread = Math.PI, life = 0.5, drag = 3.2 } = o;
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() * 2 - 1) * spread;
      const v = speed * (0.25 + 0.75 * Math.random());
      const max = life * (0.5 + 0.5 * Math.random());
      this.emit(color, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, drag });
    }
  }

  private puff(x: number, y: number, tint: PuffTint, n: number, size: number, speed: number, life = 0.4): void {
    if (this.puffs.length + n > MAX_PUFFS) this.puffs.splice(0, this.puffs.length + n - MAX_PUFFS);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = speed * (0.5 + 0.5 * Math.random());
      const max = life * (0.7 + 0.5 * Math.random());
      this.puffs.push({
        x: x + Math.cos(a) * size * 0.4, y: y + Math.sin(a) * size * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        rot: a, life: max, max, size: size * (0.7 + 0.5 * Math.random()), tint,
      });
    }
  }

  /** size 是炸開時的半徑；wait 秒後才開始 */
  private boom(x: number, y: number, tint: BoomTint, size: number, max = 0.26, wait = 0): void {
    if (this.booms.length >= MAX_BOOMS) this.booms.shift();
    this.booms.push({ x, y, rot: Math.random() * 6.28, size, life: max, max, tint, wait });
  }

  private shed(art: ArtId, x: number, y: number, rot: number, vx: number, vy: number, life: number, scale = 1, spin = 9): void {
    if (this.debris.length >= MAX_DEBRIS) this.debris.shift();
    const max = life * (0.8 + 0.4 * Math.random());
    this.debris.push({ art, x, y, vx, vy, rot, spin: (Math.random() < 0.5 ? -1 : 1) * spin * (0.5 + 0.5 * Math.random()), life: max, max, scale });
  }
  /** 一把零件往外撒，順著 angle 偏一點 */
  private scatter(list: readonly ArtId[], x: number, y: number, speed: number, life: number, angle = 0, push = 0, scale = 1): void {
    const turn = Math.random() * 6.28;
    list.forEach((art, i) => {
      const a = turn + (i / list.length) * 6.28 + (Math.random() - 0.5) * 0.5;
      const v = speed * (0.6 + 0.6 * Math.random());
      this.shed(art, x + Math.cos(a) * 12, y + Math.sin(a) * 12, a, Math.cos(a) * v + Math.cos(angle) * push, Math.sin(a) * v + Math.sin(angle) * push, life, scale);
    });
  }

  private ring(x: number, y: number, to: number, color: string, max = 0.4, width = 3, from = 4): void {
    if (this.rings.length >= MAX_RINGS) this.rings.shift();
    this.rings.push({ x, y, r: from, to, life: max, max, color, width });
  }

  private addShake(v: number): void {
    if (this.quake) this.shake = Math.min(1, this.shake + v * (this.reduced ? 0.12 : 1));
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
        this.burst(e.x, e.y, COLOR.ship, Math.round(2 * big), 420 + 60 * (big - 1), { angle: e.aim, spread: 0.35, life: 0.16 });
        this.grid.push(e.x, e.y, 80 + 30 * big, 0, dx * 70 * Math.min(big, e.power), dy * 70 * Math.min(big, e.power));
        // 重錘蓄夠力時震開身邊的敵人
        if (e.power > 3.2) {
          this.ring(e.x - dx * 20, e.y - dy * 20, 30 * e.power, COLOR.ship, 0.28, 5, 18);
          this.puff(e.x + dx * 30, e.y + dy * 30, 'blue', 2, 16, 150, 0.26);
          this.addShake(0.12);
        }
        this.jelly.poke(e.aim, Math.min(0.42, 0.1 + 0.07 * e.power));
        this.kick(-dx * 1.6 * Math.min(4, e.power), -dy * 1.6 * Math.min(4, e.power));
        break;
      }
      case 'heavy': {
        const dx = Math.cos(e.aim);
        const dy = Math.sin(e.aim);
        this.muzzle = 1;
        this.muzzlePower = 0.5 + e.power * 0.5;
        this.thrust = 1.6;
        this.burst(e.x, e.y, WHITE, 26, 900, { angle: e.aim, spread: 0.55, life: 0.4 });
        this.boom(e.x + dx * 26, e.y + dy * 26, 'blue', 34 + 26 * e.power, 0.22);
        this.puff(e.x, e.y, 'blue', 4, 20, 190, 0.35);
        this.jelly.poke(e.aim, 0.42);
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
        this.jelly.poke(Math.atan2(e.y - this.lastY, e.x - this.lastX), 0.4);
        this.ring(e.x, e.y, 38, WHITE, 0.25, 4, 16);
        this.burst(e.x, e.y, WHITE, 12, 260, { life: 0.3 });
        break;
      case 'windFull':
        this.muzzle = Math.max(this.muzzle, 0.5);
        break;
      case 'overheat':
        this.puff(e.x, e.y, 'smoke', 6, 15, 110, 0.7);
        this.popups.push({ x: e.x, y: e.y - 48, text: '過熱', life: 1.2, max: 1.2, size: 25, color: COLOR.pop });
        break;
      case 'hit':
        this.burst(e.x, e.y, FOE[e.kind][0], 4, 260, { angle: e.angle + Math.PI, spread: 0.8, life: 0.25 });
        break;
      case 'kill': {
        const c = FOE[e.kind][0];
        const big = e.kind === 'splitter' ? 1.6 : e.kind === 'mini' ? 0.55 : 1;
        this.boom(e.x, e.y, 'pop', e.kind === 'splitter' ? 56 : e.kind === 'mini' ? 24 : 40, 0.2 + 0.05 * big);
        // 衝擊線往外射，零件順著子彈的方向飛
        this.burst(e.x, e.y, WHITE, Math.round(6 * big), 620, { life: 0.2, drag: 5 });
        this.burst(e.x, e.y, c, Math.round(5 * big), 430, { life: 0.32, angle: e.angle, spread: 1.6 });
        this.puff(e.x, e.y, 'smoke', e.kind === 'splitter' ? 4 : e.kind === 'mini' ? 1 : 2, 13 * Math.sqrt(big), 150, 0.32);
        this.ring(e.x, e.y, 52 * big, WHITE, 0.2, 3, 14);
        this.scatter(BITS[e.kind], e.x, e.y, 250, e.kind === 'mini' ? 0.4 : 0.6, e.angle, 120);
        this.grid.push(e.x, e.y, 150 * big, 260 * big);
        this.addShake(0.13 * big);
        this.stop(e.heavy ? 0.06 : 0.03);
        this.popups.push({
          x: e.x, y: e.y - 26 * Math.max(0.7, big), text: `${e.score}`, life: 0.7, max: 0.7, size: 12 + Math.min(10, e.mult * 1.3), color: WHITE,
        });
        break;
      }
      case 'spawn':
        this.ring(e.x, e.y, 40, FOE[e.kind][0], 0.3, 2);
        this.puff(e.x, e.y, 'steam', 3, 10, 130, 0.3);
        this.grid.push(e.x, e.y, 110, -160);
        break;
      case 'enemyShot':
        this.burst(e.x, e.y, FOE.gunner[0], 5, 180, { life: 0.25 });
        break;
      case 'dash':
        this.ring(e.x, e.y, 60, FOE.splitter[0], 0.3, 3);
        this.grid.push(e.x, e.y, 150, 220);
        break;
      case 'wall':
        if (e.speed > 120) {
          const k = Math.min(1, e.speed / 700);
          this.burst(e.x, e.y, COLOR.ship, Math.round(4 + 10 * k), 320 * k + 60, {
            angle: Math.atan2(e.ny, e.nx), spread: 1.2, life: 0.35,
          });
          this.kick(-e.nx * 7 * k, -e.ny * 7 * k);
          this.jelly.poke(Math.atan2(e.ny, e.nx), 0.16 + 0.24 * k);
          if (k > 0.45) this.puff(e.x, e.y, 'smoke', 2, 9, 120, 0.3);
          this.grid.push(e.x + e.nx * 30, e.y + e.ny * 30, 130, 0, -e.nx * 240 * k, -e.ny * 240 * k);
        }
        break;
      case 'portal':
        this.ring(e.x, e.y, 14, WHITE, 0.25, 4, 40);
        this.ring(e.toX, e.toY, 52, WHITE, 0.3, 4, 18);
        // 尾跡不能從一邊連到另一邊
        if (e.who === 'ship') this.trail = [];
        break;
      case 'block': {
        if (e.who === 'ship') {
          this.on({ type: 'wall', x: e.x, y: e.y, nx: e.nx, ny: e.ny, speed: e.kind === 'bumper' ? e.speed + 260 : e.speed });
          if (e.kind === 'bumper') this.ring(e.x, e.y, 46, WHITE, 0.22, 4, 10);
        } else if (e.who === 'shot') {
          this.burst(e.x, e.y, e.kind === 'crate' ? '#cf9455' : COLOR.ship, e.kind === 'wall' ? 2 : 4, 190, { life: 0.22, angle: Math.atan2(e.ny, e.nx), spread: 1.1 });
        }
        break;
      }
      case 'crateBreak':
        this.boom(e.x, e.y, 'pop', 38, 0.22);
        this.burst(e.x, e.y, '#cf9455', 16, 420, { life: 0.5 });
        this.puff(e.x, e.y, 'smoke', 4, 14, 170, 0.4);
        this.grid.push(e.x, e.y, 150, 260);
        this.addShake(0.2);
        break;
      case 'cargoPush':
        this.burst(e.x, e.y, WHITE, 4, 200, { life: 0.2 });
        break;
      case 'cargoHurt':
        this.boom(e.x, e.y, 'ash', 40, 0.22);
        this.puff(e.x, e.y, 'dark', 3, 12, 150, 0.45);
        this.addShake(0.3);
        break;
      case 'exitOpen':
      case 'goal':
        this.ring(e.x, e.y, e.type === 'goal' ? 260 : 120, COLOR.pop, 0.5, 7, 30);
        this.burst(e.x, e.y, COLOR.pop, 26, 460, { life: 0.6 });
        this.grid.push(e.x, e.y, 320, 420);
        break;
      case 'levelUp':
        this.ring(e.x, e.y, 90, COLOR.shard, 0.4, 6, 20);
        this.burst(e.x, e.y, COLOR.shard, 18, 380, { life: 0.5 });
        break;
      case 'shotWall':
        this.burst(e.x, e.y, COLOR.ship, 2, 160, { life: 0.18 });
        break;
      case 'bulletCleared':
        this.burst(e.x, e.y, WHITE, 5, 200, { life: 0.3 });
        break;
      case 'shard':
        this.burst(e.x, e.y, COLOR.shard, 4, 150, { life: 0.3 });
        break;
      case 'hurt':
        this.burst(e.x, e.y, COLOR.ship, 18, 480, { life: 0.6 });
        this.boom(e.x, e.y, 'ash', 46, 0.22);
        this.puff(e.x, e.y, 'dark', 4, 14, 170, 0.5);
        this.scatter(['bit/hull', 'bit/hull', 'bit/hull', 'bit/hull'], e.x, e.y, 260, 0.8);
        this.jelly.poke(0.8, 0.42);
        this.ouch = 0.7;
        this.ring(e.x, e.y, 190, WHITE, 0.45, 5);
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
        this.burst(e.x, e.y, FOE[e.kind][0], 8, 260, { life: 0.5 });
        break;
      case 'zone':
        this.ring(e.x, e.y, e.r, COLOR.threat, 0.3, 3, e.r * 1.7);
        break;
      case 'blast': {
        // 橘紅只代表「還會打到你」，炸完就換成灰白
        const c = e.own ? COLOR.flame : WHITE;
        this.burst(e.x, e.y, c, 20, e.r * 4.5, { life: 0.5 });
        this.boom(e.x, e.y, e.own ? 'blue' : 'ash', Math.min(e.r * 1.05, 130), 0.28);
        this.puff(e.x, e.y, e.own ? 'blue' : 'smoke', 6, e.r * 0.2, e.r * 2.4, 0.4);
        this.burst(e.x, e.y, WHITE, 8, e.r * 4, { life: 0.25 });
        this.ring(e.x, e.y, e.r, c, 0.4, 7);
        this.grid.push(e.x, e.y, e.r * 2, 520);
        this.addShake(0.32);
        break;
      }
      case 'ram':
        this.burst(e.x, e.y, WHITE, 14, 620, { life: 0.3 });
        this.ring(e.x, e.y, 60, COLOR.ship, 0.25, 5);
        this.boom(e.x, e.y, 'blue', 34, 0.2);
        this.grid.push(e.x, e.y, 170, 380);
        this.addShake(0.3);
        this.stop(0.05);
        break;
      case 'selfPush':
        this.burst(e.x, e.y, COLOR.ship, 7, 300, { angle: e.angle, spread: 0.9, life: 0.3 });
        this.ring(e.x, e.y, 34, COLOR.ship, 0.22, 3);
        break;
      case 'bossIntro':
        this.ring(e.x, e.y, 20, FOE.boss[0], 1.9, 8, 520);
        this.ring(e.x, e.y, 20, WHITE, 1.4, 3, 340);
        break;
      case 'bossRing':
        this.ring(e.x, e.y, 130, FOE.boss[0], 0.35, 6, 40);
        this.grid.push(e.x, e.y, 340, 480);
        this.addShake(0.22);
        break;
      case 'bossRage':
        this.burst(e.x, e.y, FOE.boss[0], 40, 700, { life: 0.8 });
        this.boom(e.x, e.y, 'boss', 130, 0.34);
        this.puff(e.x, e.y, 'steam', 10, 24, 420, 0.7);
        this.ring(e.x, e.y, 420, FOE.boss[0], 0.7, 8);
        this.grid.push(e.x, e.y, 520, 900);
        this.addShake(0.6);
        this.stop(0.12, true);
        break;
      case 'bossDown':
        // 先愣住、鼓脹，零星爆幾下，最後整個炸開
        this.fall = { x: e.x, y: e.y, t: 0 };
        for (let i = 0; i < 7; i++) {
          const a = i * 2.4;
          this.boom(e.x + Math.cos(a) * 52, e.y + Math.sin(a) * 40, 'pop', 26 + 8 * (i % 3), 0.2, 0.06 + i * 0.075);
        }
        this.ring(e.x, e.y, 180, WHITE, 0.4, 9);
        this.popups.push({ x: e.x, y: e.y - 96, text: `${e.score}`, life: 1.9, max: 1.9, size: 42, color: COLOR.pop });
        this.grid.push(e.x, e.y, 900, 1700);
        this.addShake(1);
        this.heavyFlash = 1;
        this.stop(0.22, true);
        break;
      case 'death':
        this.burst(e.x, e.y, COLOR.ship, 50, 640, { life: 1.3, drag: 1.8 });
        this.boom(e.x, e.y, 'blue', 96, 0.36);
        this.boom(e.x, e.y, 'pop', 60, 0.3, 0.12);
        this.puff(e.x, e.y, 'smoke', 8, 22, 260, 0.8);
        this.puff(e.x, e.y, 'dark', 4, 18, 120, 1.1);
        // 船打著轉飛走，臉還是痛的
        this.shed(`${this.ship}/2/ouch`, e.x, e.y, Math.random() * 6.28, Math.random() * 200 - 100, Math.random() * 200 - 100, 2.6, 1.15, 7);
        this.shed(`${this.ship}/gun`, e.x, e.y, Math.random() * 6.28, Math.random() * 400 - 200, Math.random() * 400 - 200, 2, 1, 12);
        this.scatter(Array<ArtId>(10).fill('bit/hull'), e.x, e.y, 380, 1.6);
        this.burst(e.x, e.y, WHITE, 24, 820, { life: 0.5 });
        this.ring(e.x, e.y, 330, COLOR.ship, 0.8, 6);
        this.ring(e.x, e.y, 170, WHITE, 0.5, 4);
        this.grid.push(e.x, e.y, 520, 1300);
        this.addShake(1);
        this.hurtFlash = 1;
        this.shipVisible = false;
        this.stop(0.16, true);
        break;
    }
  }

  /** 頭目最後整個炸開：角、環的碎塊、牙齒和眼珠滿天飛 */
  private shatter(x: number, y: number): void {
    this.boom(x, y, 'boss', 210, 0.42);
    this.boom(x, y, 'pop', 120, 0.34, 0.07);
    this.burst(x, y, WHITE, 26, 1200, { life: 0.5 });
    this.burst(x, y, FOE.boss[0], 46, 900, { life: 1, drag: 1.9 });
    this.puff(x, y, 'steam', 12, 40, 620, 0.9);
    this.scatter(['bit/horn', 'bit/ring', 'bit/fang', 'bit/ring', 'bit/horn', 'bit/fang', 'bit/ring', 'bit/fang', 'bit/ring', 'bit/fang'], x, y, 420, 1.9);
    this.shed('bit/eye', x, y, 0, Math.random() * 160 - 80, -260, 2.2, 2.4, 8);
    for (const [r, life] of [[260, 0.45], [520, 0.8], [950, 1.2]] as const) this.ring(x, y, r, life < 0.5 ? WHITE : FOE.boss[0], life, 11, 40);
    this.grid.push(x, y, 700, 1400);
    this.addShake(0.8);
  }

  private kick(x: number, y: number): void {
    if (this.reduced || !this.quake) return;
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
    this.lastX = world.player.px;
    this.lastY = world.player.py;
    this.jelly.step(dt);
    this.ouch = Math.max(0, this.ouch - dt);
    if (this.fall && this.fall.t < FALL && (this.fall.t += dt) >= FALL) this.shatter(this.fall.x, this.fall.y);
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
        this.emit(FOE.boss[0], {
          x: boss.x + Math.cos(a) * d, y: boss.y + Math.sin(a) * d, vx: -Math.cos(a + 0.35) * v, vy: -Math.sin(a + 0.35) * v,
          life, max: life, drag: 0,
        });
      }
    }
    // 發怒的頭目兩邊噴蒸氣
    if (boss?.boss?.rage && boss.boss.mode !== 'intro' && (this.steam -= dt) <= 0) {
      this.steam = this.reduced ? 0.9 : 0.24;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.puff(boss.x + side * 50, boss.y - 26, 'steam', 1, 13, 70, 0.55);
    }
    this.grid.update(Math.min(dt, 1 / 40));
    // 受損的船漏煙，只剩一格時還會冒火花
    const p = world.player;
    if (this.shipVisible && !world.demo && p.hp <= 2 && p.hp < p.maxHp && (this.leak -= dt) <= 0) {
      this.leak = (p.hp === 1 ? 0.15 : 0.32) * (this.reduced ? 3 : 1);
      this.puff(p.x - Math.cos(p.aim) * 14, p.y - Math.sin(p.aim) * 14, 'dark', 1, p.hp === 1 ? 10 : 7, 34, 0.6);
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

    this.booms = this.booms.filter((b) => {
      if (b.wait > 0) b.wait -= dt;
      else b.life -= dt;
      return b.life > 0;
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
        list[n++] = p;
      }
      list.length = n;
      this.count += n;
    }
    this.rings = this.rings.filter((r) => (r.life -= dt) > 0);
    if (this.popups.length > MAX_POPUPS) this.popups.splice(0, this.popups.length - MAX_POPUPS);
    this.popups = this.popups.filter((p) => {
      p.y -= 38 * dt;
      return (p.life -= dt) > 0;
    });

    this.trail = this.trail.filter((t) => (t.life -= dt / TRAIL_LIFE) > 0);
    if (this.shipVisible) this.trail.push({ x: world.player.x, y: world.player.y, life: 1 });
  }
}

import { BOSS, STEP } from './config.ts';
import { Rng } from './rng.ts';
import { handling, thrustNow } from './handling.ts';
import type { Input, World } from './types.ts';
import { bossPull } from './boss.ts';
import { type CardId } from './upgrades.ts';
import { choose } from './waves.ts';
import { step } from './world.ts';

/** 自動玩家：只用來量難度，遊戲本身不會用到。 */
export type Bot = (world: World) => Input;

/** 完全不動 */
export const idleBot = (): Bot => () => ({ aim: 0, fire: false, heavy: false });

/** 亂打：一直開火，隨機換方向，偶爾亂放重擊 */
export function randomBot(seed: number): Bot {
  const rng = new Rng(seed);
  let aim = 0;
  let next = 0;
  let heavy = false;
  return (w) => {
    if (w.t >= next) {
      next = w.t + rng.range(0.2, 0.9);
      aim = rng.angle();
      heavy = rng.next() < 0.12;
    }
    return release(w, { aim, fire: true, heavy });
  };
}

/** 只會瞄準最近的敵人，不管自己飛去哪 */
export function aimBot(seed: number): Bot {
  const rng = new Rng(seed);
  let aim = 0;
  let next = 0;
  return (w) => {
    if (w.t >= next) {
      next = w.t + 0.16;
      const p = w.player;
      const e = nearest(w);
      if (e) aim = Math.atan2(e.y - p.y, e.x - p.x) + rng.range(-0.12, 0.12);
    }
    return release(w, { aim, fire: w.enemies.length > 0, heavy: false });
  };
}

function nearest(w: World) {
  const p = w.player;
  let best = null;
  let bd = Infinity;
  for (const e of w.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

/** 重錘要放開才會射：蓄滿就放開一步 */
const release = (w: World, i: Input): Input => (w.gun.windup && w.player.wind >= 1 ? { ...i, fire: false } : i);

/** 會同時考慮攻擊和閃躲的玩家；每 react 秒才重新決定一次，瞄準有誤差 */
export function skilledBot(seed: number, react = 0.18, wobble = 0.08, taps = false): Bot {
  const rng = new Rng(seed);
  let out: Input = { aim: 0, fire: false, heavy: false };
  let next = 0;
  /** 重錘遇到危險時不等蓄滿，先放開小推一下 */
  let hurry = false;
  const release = (w: World, i: Input): Input =>
    w.gun.windup && (w.player.wind >= 1 || (hurry && w.player.wind > 0.2 && w.player.gunCd === 0)) ? { ...i, fire: false } : i;
  return (w) => {
    if (out.heavy) out = { ...out, heavy: false };
    if (w.t < next) return release(w, out);
    next = w.t + react;
    const p = w.player;
    const look = 0.42;
    const accel = thrustNow(w);
    const hand = handling(w);
    const boss = w.boss;
    const pull = bossPull(w);
    const dangerAt = (x: number, y: number) => {
      let s = 0;
      for (const e of w.enemies) {
        if (e.boss) {
          // 深吸時整個爆炸範圍都危險
          const reach = e.boss.mode === 'inhale' ? BOSS.inhaleR : e.r + 45;
          s += 2.2 * Math.exp(-Math.max(0, Math.hypot(e.x - x, e.y - y) - reach) / 60);
          continue;
        }
        const lead = e.state === 'dash' ? look : look * 0.8;
        s += (e.kind === 'splitter' ? 1.5 : 1) * Math.exp(-Math.hypot(e.x + e.vx * lead - x, e.y + e.vy * lead - y) / 75);
      }
      for (const b of w.enemyShots) s += Math.exp(-Math.hypot(b.x + b.vx * look - x, b.y + b.vy * look - y) / 45);
      for (const m of w.warnings) s += 0.5 * Math.exp(-Math.hypot(m.x - x, m.y - y) / 80);
      for (const z of w.zones) s += 1.6 * Math.exp(-Math.max(0, Math.hypot(z.x - x, z.y - y) - z.r) / 25);
      const edge = Math.min(x, y, w.w - x, w.h - y);
      return s + 0.35 * Math.exp(-Math.max(0, edge) / 60);
    };
    let best = -Infinity;
    for (let i = -1; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const push = i < 0 ? 0 : accel;
      const toward = boss ? Math.atan2(boss.y - p.y, boss.x - p.x) : 0;
      // 阻力讓滑行距離變短
      const drag = i < 0 ? hand.coast : hand.drag;
      const slide = (1 - Math.exp(-drag * look)) / drag;
      const x = p.x + p.vx * slide + 0.5 * (Math.cos(toward) * pull - Math.cos(a) * push) * look * look;
      const y = p.y + p.vy * slide + 0.5 * (Math.sin(toward) * pull - Math.sin(a) * push) * look * look;
      let lure = 0;
      // 碎片：往反方向開槍過去撿，越快消失的越急
      if (w.growth) for (const s of w.shards) lure = Math.max(lure, Math.exp(-Math.hypot(s.x - x, s.y - y) / 110) * (s.life < 2 ? 1.2 : 1));
      let score = 0.55 * lure - 3 * dangerAt(x, y) - dangerAt(p.x + (x - p.x) / 2, p.y + (y - p.y) / 2);
      let aim = a;
      if (i >= 0) {
        for (const e of w.enemies) {
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          const ea = Math.atan2(e.y + e.vy * (d / w.gun.speed) - p.y, e.x + e.vx * (d / w.gun.speed) - p.x);
          const off = Math.abs(Math.atan2(Math.sin(ea - a), Math.cos(ea - a)));
          if (off < 0.14 && (w.ship !== 'flare' || d < w.gun.speed * w.gun.shotLife + e.r)) {
            score += 0.45 + 60 / (d + 100);
            aim = ea;
          }
        }
      }
      if (score > best) {
        best = score;
        out = { aim: aim + rng.range(-wobble, wobble), fire: i >= 0, heavy: false };
      }
    }
    hurry = taps && w.gun.windup && dangerAt(p.x + p.vx * 0.2, p.y + p.vy * 0.2) > 0.6;
    if (p.heavyCd === 0 && dangerAt(p.x + p.vx * 0.2, p.y + p.vy * 0.2) > 0.95) out.heavy = true;
    return release(w, out);
  };
}

/** 跑完一局：遇到選卡時用 pick 決定（預設照種子亂選） */
export function playGame(world: World, bot: Bot, limit: number, pick: (offer: CardId[], world: World) => number): void {
  while (!world.over && world.t < limit) {
    if (world.offer) choose(world, pick(world.offer, world));
    else step(world, bot(world), STEP);
  }
}

export function randomPick(seed: number): (offer: CardId[]) => number {
  const rng = new Rng(seed);
  return (offer) => Math.floor(rng.next() * offer.length);
}

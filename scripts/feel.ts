// 量開局手感：每艘船從場中央按住開火、點一下、停火、反向開槍，各要多久、滑多遠。
// 用法：node scripts/feel.ts [開局後幾秒的手感，預設 0]
import { STEP } from '../src/sim/config.ts';
import { SHIP_IDS, type ShipId } from '../src/sim/ships.ts';
import type { Input, World } from '../src/sim/types.ts';
import { createWorld, step } from '../src/sim/world.ts';

const at = Number(process.argv[2] ?? 0);
const make = (ship: ShipId, w = 40000): World => {
  const x = createWorld(1, w, w, false, { ship });
  x.t = at;
  // 只看船，不要敵人
  x.phase = 'fight';
  x.waveNew = false;
  x.waveT = x.spawnT = Infinity;
  return x;
};
const speed = (w: World) => Math.hypot(w.player.vx, w.player.vy);
/** 按住開火；重錘是蓄滿就放開、再按 */
const hold = (w: World, aim = 0): Input => ({ aim, fire: w.player.wind < 1, heavy: false });
const idle: Input = { aim: 0, fire: false, heavy: false };
const go = (w: World, input: (w: World) => Input, until: (w: World, t: number) => boolean, max = 12): number => {
  let t = 0;
  while (t < max && !until(w, t)) {
    step(w, input(w), STEP);
    t += STEP;
  }
  return t;
};
const s = (t: number, max = 12) => (t >= max ? `>${max}` : t.toFixed(2)).padStart(5);

console.log(`開局後 ${at} 秒的手感。距離單位：桌面場地約 1280×720，手機直向約 526×1140`);
for (const ship of SHIP_IDS) {
  const a = make(ship);
  let top = 0;
  const v: number[] = [];
  go(a, (w) => hold(w), (w, t) => {
    top = Math.max(top, speed(w));
    for (const m of [0.5, 1, 2]) if (Math.abs(t - m) < STEP / 2) v.push(speed(w));
    return false;
  }, 8);
  const to = (d: number) => {
    const w = make(ship);
    const x = w.player.x;
    return go(w, (q) => hold(q), (q) => Math.abs(q.player.x - x) >= d - 14);
  };
  // 衝到 1.2 秒之後放手，或反向開槍
  const run = () => {
    const w = make(ship);
    go(w, (q) => hold(q), (_, t) => t >= 1.2);
    w.player.wind = 0;
    return w;
  };
  const c = run();
  const x0 = c.player.x;
  const coast = go(c, () => idle, (w) => speed(w) < 40);
  const slide = Math.abs(c.player.x - x0);
  const r = run();
  const x1 = r.player.x;
  const brake = go(r, (w) => hold(w, Math.PI), (w) => w.player.vx > -40);
  const brakeD = Math.abs(r.player.x - x1);
  const tap = make(ship);
  const x2 = tap.player.x;
  let peak = 0;
  go(tap, (w) => ({ ...idle, fire: w.t - at < 0.05 }), (w) => (peak = Math.max(peak, speed(w)), false), 1.5);
  console.log(
    `${ship.padEnd(7)}速度 0.5秒 ${v[0]!.toFixed(0).padStart(3)}、1秒 ${v[1]!.toFixed(0).padStart(3)}、2秒 ${v[2]!.toFixed(0).padStart(3)}、最高 ${top.toFixed(0).padStart(3)}｜撞牆 手機左右 ${s(to(263))} 桌面上下 ${s(to(360))} 桌面左右 ${s(to(640))} 秒｜衝 1.2 秒後放手 ${s(coast)} 秒停、滑 ${slide.toFixed(0)}；反向開槍 ${s(brake)} 秒停、滑 ${brakeD.toFixed(0)}｜點一下 速度 ${peak.toFixed(0)}、1.5 秒移動 ${Math.abs(tap.player.x - x2).toFixed(0)}`,
  );
}

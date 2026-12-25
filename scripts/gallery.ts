// 素材總覽頁：不用開遊戲就能檢查每個零件的造型、打光和手機大小的辨識度。
import { Painter } from '../src/render/bake.ts';
import { Kit, type PartId } from '../src/render/models.ts';
import { SHIP_IDS } from '../src/sim/ships.ts';

const W = 1500;
const H = 1330;
const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d')!;
ctx.fillStyle = '#0a0e18';
ctx.fillRect(0, 0, W, H);
const p = new Painter(ctx);

type Bit = [PartId, number, number, number, boolean?];
const FOES: Record<string, Bit[]> = {
  seeker: [['seekerJaw', 12, -3.5, 0], ['seekerJaw', 12, 3.5, 0, true], ['seekerFin', -2, -6, 0], ['seekerFin', -2, 6, 0, true], ['seekerBody', 0, 0, 0]],
  gunner: [['gunnerLeg', 7, -13, -0.9], ['gunnerLeg', 7, 13, 0.9, true], ['gunnerLeg', -10, -12, -2.3, true], ['gunnerLeg', -10, 12, 2.3], ['gunnerBarrel', 6, 0, 0], ['gunnerShell', 0, 0, 0]],
  splitter: [['splitterCore', 0, 0, 0], ['splitterPlate', 0, 0, 0], ['splitterPlate', 0, 0, 2.094], ['splitterPlate', 0, 0, -2.094]],
  mini: [['mini', 0, 0, 0]],
  claw: [['claw', -15, 0, 0]],
  mine: [['mine', 0, 0, 0]],
  crystal: [['crystal', 0, 0, 0]],
};
function foe(kit: Kit, bits: Bit[], x: number, y: number, rot: number): void {
  for (const [id, bx, by, br, m] of bits) {
    p.put(kit.part(id), x + Math.cos(rot) * bx - Math.sin(rot) * by, y + Math.sin(rot) * bx + Math.cos(rot) * by, rot + br, 1, m);
  }
}
const t0 = performance.now();
const at = (z: number) => p.base(z, 0, 0, z, 0, 0);
const big = new Kit(6);
at(6);
SHIP_IDS.forEach((id, i) => {
  for (const [j, rot] of [[0, -0.6], [1, 0], [2, 2.6]] as const) {
    const x = 27 + i * 62;
    const y = 22 + j * 43;
    p.put(big.gun(id), x, y, rot);
    p.put(big.hull(id, j), x, y, rot);
  }
});
Object.values(FOES).forEach((b, i) => {
  const x = [24, 70, 117, 157, 190, 215, 235][i]!;
  foe(big, b, x, 153, 0);
  foe(big, b, x, 193, 2.2);
});
const t1 = performance.now();
// 手機：390 寬、dpr 2
const k = 1.44;
const small = new Kit(k * 1.25);
at(k);
const rots = [0, 0.8, 1.6, 2.6, 3.6, 4.6, 5.6];
rots.forEach((rot, r) => {
  SHIP_IDS.forEach((id, i) => {
    p.put(small.gun(id), 30 + i * 60 + r * 0, 905 - 40 + 0 * r, 0);
    if (r < 3) {
      p.put(small.gun(id), 30 + i * 60 + r * 260, 865, rot);
      p.put(small.hull(id, r), 30 + i * 60 + r * 260, 865, rot);
    }
  });
});
Object.values(FOES).forEach((b, i) => rots.forEach((rot, r) => r < 3 && foe(small, b, 25 + i * 45 + r * 330, 905, rot)));
p.base(1, 0, 0, 1, 0, 0);
ctx.fillStyle = '#fff';
ctx.fillText(`大圖 ${(t1 - t0).toFixed(0)} ms，手機大小 ${(performance.now() - t1).toFixed(0)} ms`, 1200, 1320);
document.title = 'ready';

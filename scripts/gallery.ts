// 素材總覽頁：不用開遊戲就能檢查每個角色的造型、表情、動作和手機上的大小。
// 網址加 ?v=boss 看頭目各階段，?v=scene 看每一種背景，?v=icons 看強化圖示。
import { CALM, drawFoe, drawShip, type FoeLook } from '../src/render/acting.ts';
import { drawBossArt, GRIN, type BossLook } from '../src/render/boss.ts';
import { ART, drawBoom, type ArtId, type ShipFace, type Wear } from '../src/render/cast.ts';
import { iconSvg } from '../src/render/icons.ts';
import { disc, line, Sheet, stamp, type G } from '../src/render/ink.ts';
import { postcard, SCENES, type SceneId } from '../src/render/scenery.ts';
import { ENEMY, SHIP } from '../src/sim/config.ts';
import { SHIP_IDS } from '../src/sim/ships.ts';
import { CARDS } from '../src/app/cards.ts';
import type { CardId } from '../src/sim/upgrades.ts';

const view = new URLSearchParams(location.search).get('v') ?? 'cast';
const canvas = document.getElementById('c') as HTMLCanvasElement;
const [W, H] = view === 'scene' ? [1500, 900] : [1500, 1330];
canvas.width = W;
canvas.height = H;
const g: G = canvas.getContext('2d')!;
g.lineCap = g.lineJoin = 'round';
g.fillStyle = '#2a2163';
g.fillRect(0, 0, W, H);
const at = (x: number, y: number, rot: number, k: number, f: () => void) => {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(k, k);
  f();
  g.restore();
};
const text = (t: string, x: number, y: number) => {
  g.fillStyle = '#fff';
  g.font = '600 14px "Noto Sans CJK TC", sans-serif';
  g.textAlign = 'center';
  g.fillText(t, x, y);
};
const hit = (x: number, y: number, r: number, k: number) => {
  g.setLineDash([5, 5]);
  line(g, disc(x, y, r * k), '#ffffffa0', 1.5);
  g.setLineDash([]);
};
const big = new Sheet<ArtId>(5, ART);

if (view === 'cast') {
  SHIP_IDS.forEach((id, i) => {
    (['calm', 'fire', 'ouch', 'blink', 'worry'] as ShipFace[]).forEach((face, j) => {
      const wear: Wear = face === 'worry' ? 2 : face === 'ouch' ? 1 : 0;
      const x = 70 + i * 375 + (j % 3) * 118;
      const y = j < 3 ? 75 : 200;
      at(x, y, -0.3, 1.7, () => drawShip(g, big, { id, wear, face, tail: j === 3, back: face === 'fire' ? 5 : 0, muzzle: face === 'fire' ? 1 : 0, thrust: face === 'fire' ? 0.9 : 0, beat: 0 }));
      if (j === 0) hit(x, y, SHIP.r, 1.7);
    });
  });
  const foes: Record<string, Partial<FoeLook>[]> = {
    seeker: [{}, { open: 0.5, t: 0.4 }, { open: 1, t: 0.2 }, { face: 'blink', t: 0.3 }, { face: 'hit', open: 1 }],
    gunner: [{}, { t: 0.4 }, { ready: 0.9, face: 'aim' }, { kick: 1, ready: 0 }, { face: 'blink' }, { face: 'hit' }],
    splitter: [{}, { ready: 0.3, open: 0.5, face: 'aim' }, { ready: 1, open: 1, face: 'aim' }, { face: 'dash' }, { face: 'blink', look: 1 }, { face: 'hit' }],
    mini: [{}, { t: 0.1 }, { t: 0.3 }, { face: 'blink' }, { face: 'hit' }],
  };
  Object.entries(foes).forEach(([kind, looks], row) => looks.forEach((l, i) => {
    const x = 110 + i * 245;
    const y = 330 + row * 175;
    at(x, y, 0.35, 2.6, () => drawFoe(g, big, kind as 'seeker', { ...CALM, ...l }));
    if (i === 0) hit(x, y, ENEMY[kind as 'seeker'].r, 2.6);
  }));
  const props: ArtId[] = ['slug', 'shell', 'heavy', 'seek', 'shard', 'mine/0', 'mine/1', 'spark', 'puff/smoke', 'puff/dark', 'puff/blue', 'puff/steam'];
  props.forEach((id, i) => at(60 + i * 104, 1010, 0, 2, () => stamp(g, big.get(id))));
  ([[0, 'pop'], [1, 'pop'], [2, 'pop'], [1, 'blue'], [1, 'ash'], [1, 'boss'], [2, 'boss']] as const).forEach(([f, tint], i) => at(75 + i * 130, 1120, 0, 1.15, () => drawBoom(g, f, tint)));
  (['bit/ring', 'bit/horn', 'bit/fang', 'bit/eye', 'bit/seeker', 'bit/gunner', 'bit/mini', 'bit/hull'] as ArtId[]).forEach((id, i) =>
    at(990 + i * 66, 1120, 0, 1.3, () => stamp(g, big.get(id))));
  text('手機上的實際大小（2 倍螢幕）', 120, 1215);
  const small = new Sheet<ArtId>(1.6, ART);
  SHIP_IDS.forEach((id, i) => ([0, 1, 2] as Wear[]).forEach((wear) => at(50 + i * 75 + wear * 320, 1265, -1.2, 1.44 * 1.12, () => drawShip(g, small, { id, wear, face: wear === 2 ? 'worry' : 'calm', tail: false, back: 0, muzzle: 0, thrust: 0, beat: 0 }))));
  Object.keys(foes).forEach((kind, i) => at(1010 + i * 90, 1265, 1.2, 1.44, () => drawFoe(g, small, kind as 'seeker', { ...CALM, open: 0.6 })));
} else if (view === 'boss') {
  const looks: [string, Partial<BossLook>][] = [
    ['平常', {}], ['眨眼', { eye: 0 }], ['憋氣（環形彈幕前）', { eye: 0.62, brow: 1.4, grit: true, jaw: 0.72, mouth: 1.05, iris: 0.8, ring: 0.87 }],
    ['深吸', { eye: 0.42, brow: -0.25, maw: 1 }], ['大吼（轟炸）', { eye: 1.25, brow: -0.7, iris: 0.55, jaw: 1.55, mouth: 1.12, tilt: 0 }], ['得意', { jaw: 1.35, mouth: 1.1 }],
    ['發怒', { rage: true, brow: 1.6 }], ['發怒憋氣', { rage: true, eye: 0.62, brow: 1.4, grit: true, jaw: 0.72, ring: 0.87 }], ['發怒深吸', { rage: true, eye: 0.42, maw: 1 }],
    ['發怒大吼', { rage: true, eye: 1.25, brow: -0.7, iris: 0.55, jaw: 1.55, tilt: -0.4 }], ['擊破', { rage: true, dead: true, mouth: 0.62, jaw: 1.3, ring: 1.1 }],
  ];
  looks.forEach(([name, l], i) => {
    const x = 250 + (i % 3) * 500;
    const y = 150 + Math.floor(i / 3) * 325;
    at(x, y, 0, 1.75, () => drawBossArt(g, { ...GRIN, spin: i, time: 0.4, ...l }));
    if (i === 0) hit(x, y, ENEMY.boss.r, 1.75);
    text(name, x, y + 150);
  });
} else if (view === 'scene') {
  (Object.keys(SCENES) as SceneId[]).forEach((id, i) => {
    g.drawImage(postcard(360, id), 10 + (i % 4) * 370, 20 + Math.floor(i / 4) * 430);
    text(id, 190 + (i % 4) * 370, 402 + Math.floor(i / 4) * 430);
  });
} else {
  canvas.remove();
  document.body.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:20px;padding:20px;background:#40348a">${(Object.keys(CARDS) as CardId[]).map((id) => `<div style="width:190px;color:#fff;font:700 18px sans-serif">${iconSvg(id, CARDS[id].icon).replace('<svg', '<svg width="150"')}${iconSvg(id, CARDS[id].icon).replace('<svg', '<svg width="30"')}<br>${CARDS[id].name}</div>`).join('')}</div>`;
}
document.title = 'ready';

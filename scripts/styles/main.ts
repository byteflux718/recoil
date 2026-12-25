import { SHIP_IDS } from '../../src/sim/ships.ts';
import { A } from './a.ts';
import { B } from './b.ts';
import { C } from './c.ts';
import { at, disc, LAYOUT, line, RADIUS, type FoeId, type G } from './kit.ts';

const q = new URLSearchParams(location.search);
const style = { a: A, b: B, c: C }[q.get('s') as 'a']!;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const DPR = 2;
const make = (w: number, h: number): G => {
  canvas.width = w * DPR;
  canvas.height = h * DPR;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const g = canvas.getContext('2d')!;
  g.scale(DPR, DPR);
  g.lineCap = g.lineJoin = 'round';
  return g;
};
document.head.insertAdjacentHTML('beforeend', `<style>${style.css}</style>`);

if (q.get('v') === 'scene') {
  const { w, h } = LAYOUT.view;
  const g = make(w, h);
  // 和遊戲在手機直向的換算相同
  const k = 0.72;
  const X = (x: number) => 8 + x * (w - 16);
  const Y = (y: number) => 8 + y * (h - 16);
  const put = (x: number, y: number, rot: number, f: () => void, s = 1) => at(g, X(x), Y(y), rot, k * s, f);
  const [bx, by] = LAYOUT.boss.at as [number, number];
  const [sx, sy] = LAYOUT.ship.at as [number, number];
  style.back(g, w, h, { x: X(bx), y: Y(by) });
  for (const [id, x, y, a, state] of LAYOUT.foes) {
    if (state !== 'aim') continue;
    if (id === 'gunner') put(x, y, a, () => { g.translate(38, 0); style.aim(g, 300); });
    if (id === 'splitter') put(x, y, a, () => style.lane(g, 285, RADIUS.splitter));
  }
  put(...LAYOUT.boom.at, 0.4, () => style.boom(g, LAYOUT.boom.kind));
  for (const [x, y] of LAYOUT.shards) put(x, y, 0, () => style.shard(g));
  for (const [x, y, a] of LAYOUT.shots) put(x, y, a, () => style.bolt(g));
  put(bx, by, 0, () => style.boss(g, Math.atan2(sy - by, sx - bx), false));
  for (const [id, x, y, a, state] of LAYOUT.foes) put(x, y, a, () => style.foe(g, id, state === 'aim' ? 0.8 : 0));
  put(sx, sy, 0, () => style.ring(g, 0.68));
  put(sx, sy, LAYOUT.ship.aim, () => style.ship(g, 'comet', { hurt: false, fire: true }));
  style.frame(g, w, h);
  for (const [x, y] of LAYOUT.bullets) put(x, y, 0, () => style.bullet(g));

  document.body.insertAdjacentHTML('beforeend', `<div class="hud">
    <div class="score">21,600</div><div class="pips"><i class="pip on"></i><i class="pip on"></i><i class="pip on"></i><i class="pip"></i></div>
    <div class="tiles"></div>
    <div class="combo"><b class="mult">×4</b><span>14 連擊</span><div class="bar"><i style="width:77%"></i></div></div>
    <div class="boss">奇點<div class="bar"><i style="width:78%"></i></div></div>
    <div class="btn m"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/></svg></div>
    <div class="btn p"><svg viewBox="0 0 24 24"><path d="M8.500 6v12M15.500 6v12"/></svg></div>
    <div class="pop" style="left:${X(LAYOUT.boom.at[0]) - 38}px;top:${Y(LAYOUT.boom.at[1]) - 68}px">200</div>
    <div class="heavy">重擊</div></div>`);
  for (const id of ['scatter', 'tail', 'mine'] as const) {
    const t = document.createElement('canvas');
    t.width = t.height = 60;
    t.className = 'tile';
    const c = t.getContext('2d')!;
    c.lineCap = c.lineJoin = 'round';
    c.setTransform(2, 0, 0, 2, 30, 30);
    style.icon(c, id);
    document.querySelector('.tiles')!.append(t);
  }
} else {
  // 近看：四艘船（正常、開火、受損）、敵人（平時、出招前）、頭目、子彈和擊破，最下面是手機實際大小
  const W = 1180;
  const H = 1500;
  const g = make(W, H);
  g.save();
  style.back(g, W, H, { x: 860, y: 1010 });
  g.restore();
  const label = (t: string, x: number, y: number, size = 17) => {
    g.font = `700 ${size}px "Noto Sans CJK TC", sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 5;
    g.strokeStyle = '#0b0a20';
    g.strokeText(t, x, y);
    g.fillStyle = '#ffffff';
    g.fillText(t, x, y);
  };
  const names = { comet: '彗星', puck: '冰壺', flare: '火舌', hammer: '重錘' };
  SHIP_IDS.forEach((id, i) => {
    const x = 135 + i * 268;
    at(g, x - 10, 130, -0.35, 3.1, () => style.ship(g, id, { hurt: false, fire: true }));
    at(g, x - 10, 335, -0.35, 2.4, () => style.ship(g, id, { hurt: true, fire: false }));
    label(names[id], x, 245);
    label('受損', x, 420, 14);
  });
  const foes: [FoeId, string][] = [['seeker', '追獵者'], ['gunner', '砲手'], ['splitter', '裂核'], ['mini', '碎核']];
  foes.forEach(([id, name], i) => {
    const x = 130 + i * 230;
    at(g, x, 550, 0.35, 3, () => style.foe(g, id, 0));
    label(name, x, 670);
    if (id === 'gunner' || id === 'splitter') { at(g, x, 790, 0.35, 2.4, () => style.foe(g, id, 1)); label('出招前', x, 895, 14); }
  });
  at(g, 130, 800, 0.2, 1.4, () => style.boom(g, 'seeker'));
  label('擊破', 130, 930, 14);
  at(g, 1060, 500, -0.6, 3, () => style.bolt(g));
  label('我方子彈', 1060, 580, 14);
  at(g, 1060, 650, 0, 3, () => style.bullet(g));
  label('敵彈', 1060, 725, 14);
  at(g, 1060, 790, 0, 3, () => style.shard(g));
  label('碎片', 1060, 860, 14);
  at(g, 860, 1080, 0, 2.5, () => style.boss(g, 1.9, false));
  label('奇點', 860, 1300);
  at(g, 290, 1090, 0, 1.75, () => style.boss(g, 1.2, true));
  label('奇點（低血量）', 290, 1240);
  label('手機實際大小', 100, 1345, 14);
  const small = 0.72;
  SHIP_IDS.forEach((id, i) => {
    at(g, 60 + i * 62, 1400, -1.2, small, () => style.ship(g, id, { hurt: false, fire: false }));
    at(g, 60 + i * 62, 1455, -1.2, small, () => style.ship(g, id, { hurt: true, fire: false }));
  });
  foes.forEach(([id], i) => at(g, 330 + i * 62, 1420, 1, small, () => style.foe(g, id, 0)));
  at(g, 590, 1420, -1.2, small, () => style.bolt(g));
  at(g, 635, 1420, 0, small, () => style.bullet(g));
  at(g, 675, 1420, 0, small, () => style.shard(g));
  // 虛線是碰撞範圍
  g.setLineDash([4, 5]);
  SHIP_IDS.forEach((_, i) => at(g, 125 + i * 268, 130, 0, 3.1, () => line(g, disc(0, 0, RADIUS.ship), '#ffffff90', 0.5)));
  foes.forEach(([id], i) => at(g, 130 + i * 230, 550, 0, 3, () => line(g, disc(0, 0, RADIUS[id]), '#ffffff90', 0.5)));
  at(g, 1060, 650, 0, 3, () => line(g, disc(0, 0, RADIUS.bullet), '#ffffff90', 0.5));
  g.setLineDash([]);
  label('虛線：碰撞範圍', 1090, 1345, 14);
}
document.title = 'ready';

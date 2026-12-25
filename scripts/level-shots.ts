// 每一關在桌面和手機直向各截圖，再拼成一張總覽。輸出到 artifacts/levels/。
// 用法：node scripts/level-shots.ts [關卡編號，可用逗號] [船] [時間點，可用逗號，預設依關卡]
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { LEVELS } from '../src/sim/campaign.ts';

const [which = 'all', ship = 'comet', when] = process.argv.slice(2);
const OUT = 'artifacts/levels';
mkdirSync(OUT, { recursive: true });
/** 每一關最能看出點子的時刻 */
const AT = [2.5, 6, 5, 2.2, 13, 7, 1.6, 12, 9, 14];
const VIEW = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};
const server = await createServer({ server: { host: '127.0.0.1', port: 5198 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const levels = LEVELS.filter((l) => which === 'all' || which.split(',').includes(String(l.no)));
const jobs = levels.flatMap((l) => (['desktop', 'phone'] as const).flatMap((v) => (when ? when.split(',') : [String(AT[l.no - 1])]).map((at) => ({ l, v, at }))));
const files: { name: string; v: string; path: string }[] = [];
await Promise.all([0, 1].map(async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const page = await browser.newPage(VIEW[j.v]);
    page.once('pageerror', (e) => console.log(j!.l.no, '錯誤', e.message));
    await page.goto(`http://127.0.0.1:5198/scripts/level.html?level=${j.l.no}&ship=${ship}&bot=普通&at=${j.at}&freeze`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 12000 }).catch(() => console.log(j!.l.no, '逾時'));
    const path = `${OUT}/${String(j.l.no).padStart(2, '0')}-${j.v}-${ship}${when ? `-${j.at}` : ''}.png`;
    await page.screenshot({ path });
    files.push({ name: `${j.l.no} ${j.l.name}`, v: j.v, path });
    await page.close();
  }
}));
files.sort((a, b) => a.path.localeCompare(b.path));
const img = (f: string) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
for (const [v, w, cols] of [['desktop', 760, 2], ['phone', 300, 5]] as const) {
  const page = await browser.newPage({ viewport: { width: (w + 10) * cols, height: 100 } });
  await page.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(${cols},${w}px);gap:10px;font:700 16px 'Noto Sans CJK TC',sans-serif">${files.filter((f) => f.v === v).map((f) => `<div>${f.name}<img src="${img(f.path)}" style="display:block;width:${w}px"></div>`).join('')}`);
  await page.screenshot({ path: `${OUT}/all-${v}-${ship}.png`, fullPage: true });
}
await browser.close();
await server.close();
process.exit(0);

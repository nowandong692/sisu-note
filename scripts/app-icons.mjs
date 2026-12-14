// 웹·안드로이드 아이콘을 assets/icon-mark.svg 하나에서 만든다.
// 실행: node scripts/app-icons.mjs  (Playwright 크로미엄이 있어야 한다: npx playwright install chromium)
// 안드로이드 시작 화면(splash)은 이 뒤에 README의 @capacitor/assets 명령으로 만들되,
// 그 명령이 런처 아이콘을 다시 덮어쓰므로 이 스크립트를 한 번 더 돌린다.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const BG = '#F3ECDD'; // 바탕: 한지색
const root = new URL('..', import.meta.url).pathname;
const mark = readFileSync(`${root}assets/icon-mark.svg`, 'utf8')
  .replace(/<\?xml[^>]*>/, '').replace(/<!--[\s\S]*?-->/g, '')
  .replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();

// pad: 무늬 둘레에 더할 여백(512 기준). rx: 모서리 둥글기. bg: false면 투명.
const svg = ({ pad = 0, rx = 0, bg = true, circle = false }) => {
  const v = 512 + pad * 2;
  const back = !bg ? '' : circle
    ? `<circle cx="${v / 2}" cy="${v / 2}" r="${v / 2}" fill="${BG}"/>`
    : `<rect width="${v}" height="${v}" rx="${rx * v / 512}" fill="${BG}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v} ${v}">${back}<g transform="translate(${pad} ${pad})">${mark}</g></svg>`;
};

// 일반 아이콘: 무늬를 바탕의 84%쯤으로. 모서리는 기기가 깎으므로 PNG는 네모로 둔다.
const plain = { pad: 48 };
// 안드로이드 적응형 앞면: 108dp 중 가운데 72dp만 보이므로 무늬(512)를 가운데 2/3에 둔다.
const adaptiveFg = { pad: 128, bg: false };
const adaptiveBg = { pad: 128, bg: true, onlyBg: true };
// 크롬 maskable: 안전 영역이 지름 80% 원.
const maskable = { pad: 128 };

const outputs = [
  ['public/favicon.svg', { ...plain, rx: 112 }, 'svg'],
  ['public/icon-192.png', plain, 192],
  ['public/icon-512.png', plain, 512],
  ['public/icon-maskable-512.png', maskable, 512],
  ['public/apple-touch-icon.png', plain, 180],
  ['assets/icon-only.png', plain, 1024],
  // 시작 화면 원본 (@capacitor/assets가 읽는다)
  ['assets/splash.png', { pad: 836 }, 2732],
  ['assets/splash-dark.png', { pad: 836 }, 2732],
];
const dens = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const res = 'android/app/src/main/res';
for (const [d, s] of Object.entries(dens)) {
  outputs.push([`${res}/mipmap-${d}/ic_launcher_foreground.png`, adaptiveFg, 108 * s]);
  outputs.push([`${res}/mipmap-${d}/ic_launcher_background.png`, { pad: 128, bgOnly: true }, 108 * s]);
  outputs.push([`${res}/mipmap-${d}/ic_launcher.png`, { ...plain, rx: 80 }, 48 * s]);
  outputs.push([`${res}/mipmap-${d}/ic_launcher_round.png`, { ...plain, circle: true }, 48 * s]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [path, opt, size] of outputs) {
  const body = opt.bgOnly ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="${BG}"/></svg>` : svg(opt);
  if (size === 'svg') { writeFileSync(`${root}${path}`, body + '\n'); continue; }
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${body.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  mkdirSync(`${root}${path}`.replace(/\/[^/]+$/, ''), { recursive: true });
  await page.screenshot({ path: `${root}${path}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();

// 앞면을 108dp 그대로 쓰도록 inset 없이 적는다 (@capacitor/assets는 16.7%를 한 번 더 줄여 무늬가 작아졌다).
const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
writeFileSync(`${root}${res}/mipmap-anydpi-v26/ic_launcher.xml`, xml);
writeFileSync(`${root}${res}/mipmap-anydpi-v26/ic_launcher_round.xml`, xml);
writeFileSync(`${root}${res}/values/ic_launcher_background.xml`, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`);
console.log(`${outputs.length}개 만듦`);

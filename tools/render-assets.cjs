// Rebuilds web/og.png (1200x630) and web/apple-touch-icon.png (180x180) from tools/*.html.
// Needs playwright-core and a local Chrome:  node tools/render-assets.cjs
// Set CHROME_PATH if Chrome is not at the default Windows location.
const path = require('path');
const { chromium } = require('playwright-core');

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = path.resolve(__dirname, '..');

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  const jobs = [
    { src: 'tools/og.html', out: 'web/og.png', width: 1200, height: 630 },
    { src: 'tools/icon.html', out: 'web/apple-touch-icon.png', width: 180, height: 180 },
  ];
  for (const j of jobs) {
    const page = await browser.newPage({ viewport: { width: j.width, height: j.height }, deviceScaleFactor: 1 });
    await page.goto('file:///' + path.join(root, j.src).replace(/\\/g, '/'), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(root, j.out) });
    console.log('wrote', j.out);
    await page.close();
  }
  await browser.close();
})();

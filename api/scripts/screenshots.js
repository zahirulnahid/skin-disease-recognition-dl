// Captures the README screenshots of the web app using an installed Chrome or Edge (headless).
//
//   npm start                                   # in one terminal
//   npm run screenshots -- path/to/photo.jpg    # in another (default image: ../samples/psoriasis.jpg)
//
// Output: ../docs/screenshots/*.png. Set BROWSER_PATH if Chrome/Edge is not found automatically.
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const APP_URL = process.env.APP_URL || 'http://localhost:3000/';
const IMAGE = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'samples', 'psoriasis.jpg'));
const OUT = path.resolve(__dirname, '..', '..', 'docs', 'screenshots');

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
].filter(Boolean);

async function analyse(page) {
  const input = await page.$('#file');
  await input.uploadFile(IMAGE);
  await page.waitForSelector('#preview:not([hidden])');
  await page.click('#go');
  await page.waitForSelector('#result:not([hidden])', { timeout: 30000 });
}

(async () => {
  const executablePath = CANDIDATES.find((p) => fs.existsSync(p));
  if (!executablePath) throw new Error('Chrome/Edge not found - set BROWSER_PATH');
  if (!fs.existsSync(IMAGE)) throw new Error(`Image not found: ${IMAGE}`);
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await puppeteer.launch({ executablePath, headless: true });
  const page = await browser.newPage();

  // Desktop, light theme
  await page.setViewport({ width: 960, height: 760, deviceScaleFactor: 1.5 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await page.goto(APP_URL, { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(OUT, '01-home.png'), fullPage: true });

  const input = await page.$('#file');
  await input.uploadFile(IMAGE);
  await page.waitForSelector('#preview:not([hidden])');
  await page.screenshot({ path: path.join(OUT, '02-image-selected.png'), fullPage: true });

  await page.click('#go');
  await page.waitForSelector('#result:not([hidden])', { timeout: 30000 });
  await page.screenshot({ path: path.join(OUT, '03-result.png'), fullPage: true });

  // Phone, dark theme
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.goto(APP_URL, { waitUntil: 'networkidle0' });
  await analyse(page);
  await page.screenshot({ path: path.join(OUT, '04-mobile-dark.png'), fullPage: true });

  await browser.close();
  console.log(`Saved screenshots to ${OUT}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

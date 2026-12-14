// Captures the README screenshots of the web app using an installed Chrome or Edge (headless).
//
//   npm start                                   # in one terminal
//   npm run screenshots -- path/to/photo.jpg    # in another (default image: ../samples/psoriasis.jpg)
//
// Output: ../docs/screenshots/*.png. Set BROWSER_PATH if Chrome/Edge is not found automatically.
// With the database connected, it also captures the blog, contact and (if SHOT_EMAIL / SHOT_PASSWORD
// of an admin account are set) the staff dashboard.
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

  // Chrome otherwise tries https first, which fails on a plain-http server such as http://<EC2-IP>/
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeV2ForTypicallySecureUsers'],
  });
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

  // About page (static, no database needed)
  await page.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1.5, isMobile: false, hasTouch: false });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await page.goto(new URL('/about', APP_URL).href, { waitUntil: 'networkidle0' });
  await page.$$eval('img[loading=lazy]', (imgs) => imgs.forEach((i) => i.removeAttribute('loading')));
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.screenshot({ path: path.join(OUT, '11-about.png'), fullPage: true });

  // Website pages that need the database
  const health = await (await fetch(new URL('/health', APP_URL))).json();
  if (health.database && health.database.connected) {
    await page.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1.5, isMobile: false, hasTouch: false });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    const open = async (p) => page.goto(new URL(p, APP_URL).href, { waitUntil: 'networkidle0' });
    await open('/blog');
    await page.screenshot({ path: path.join(OUT, '05-blog.png'), fullPage: true });
    const first = await page.$eval('.post-list h2 a', (a) => a.getAttribute('href')).catch(() => null);
    if (first) {
      await open(first);
      await page.screenshot({ path: path.join(OUT, '06-blog-post.png'), fullPage: true });
    }
    await open('/contact');
    await page.screenshot({ path: path.join(OUT, '07-contact.png'), fullPage: true });

    if (process.env.SHOT_EMAIL && process.env.SHOT_PASSWORD) {
      await open('/admin/');
      await page.type('#loginForm input[name=email]', process.env.SHOT_EMAIL);
      await page.type('#loginForm input[name=password]', process.env.SHOT_PASSWORD);
      await page.click('#loginForm button');
      await page.waitForSelector('#dash:not([hidden])');
      await page.waitForSelector('#postsTable tr');
      await page.screenshot({ path: path.join(OUT, '08-admin-dashboard.png'), fullPage: true });
      for (const [tab, file] of [['messages', '09-admin-messages.png'], ['roles', '10-admin-roles.png']]) {
        const btn = await page.$(`#tabs button[data-tab=${tab}]`);
        if (!btn) continue;
        await btn.click();
        await page.waitForSelector(`#tab-${tab} tr`);
        await page.screenshot({ path: path.join(OUT, file), fullPage: true });
      }
    }
  } else {
    console.log('Database not connected: skipped blog/contact/admin screenshots');
  }

  await browser.close();
  console.log(`Saved screenshots to ${OUT}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

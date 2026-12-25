/* 本地自测：背景音乐开关、自动播放回退、偏好记忆；以及页面无脚本报错 */
const { chromium } = require('C:/Users/user/.workbuddy/skills/whiteboard-teacher-video/node_modules/playwright-core');
const EXE = 'C:/Users/user/AppData/Local/ms-playwright/chromium-1259/chrome-win64/chrome.exe';
const URL = process.env.TEST_URL || 'http://127.0.0.1:8765/';

const snap = (page) => page.evaluate(() => {
  const a = document.getElementById('bgmAudio');
  const b = document.getElementById('bgmToggle');
  return {
    paused: a.paused, t: +a.currentTime.toFixed(2), vol: +a.volume.toFixed(3),
    dur: isNaN(a.duration) ? null : +a.duration.toFixed(2), loop: a.loop,
    pressed: b.getAttribute('aria-pressed'), cls: b.className, title: b.title,
    src: a.currentSrc.split('/').slice(-2).join('/')
  };
});

(async () => {
  // 场景 A：允许自动播放（相当于用户之前点过页面 / 浏览器放行）
  let browser = await chromium.launch({ executablePath: EXE, args: ['--autoplay-policy=no-user-gesture-required'] });
  let page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(2600);
  console.log('A1 自动起播:', JSON.stringify(await snap(page)));
  await page.click('#bgmToggle');
  await page.waitForTimeout(800);
  console.log('A2 点击暂停:', JSON.stringify(await snap(page)));
  await page.click('#bgmToggle');
  await page.waitForTimeout(2000);
  console.log('A3 再点播放:', JSON.stringify(await snap(page)));
  // 刷新后沿用「开」
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2200);
  console.log('A4 刷新沿用开:', JSON.stringify(await snap(page)));
  await browser.close();

  // 场景 B：默认自动播放策略（拦截）
  browser = await chromium.launch({ executablePath: EXE });
  page = await browser.newPage();
  const errs2 = [];
  page.on('pageerror', (e) => errs2.push('pageerror: ' + e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(1300);
  console.log('B1 被拦截时:', JSON.stringify(await snap(page)));
  await page.mouse.click(30, 500);           // 首次点页面空白处
  await page.waitForTimeout(2200);
  console.log('B2 首次手势后:', JSON.stringify(await snap(page)));
  await page.click('#bgmToggle');            // 暂停，写入 off
  await page.waitForTimeout(700);
  console.log('B3 暂停并记住 off:', JSON.stringify(await snap(page)));
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1500);
  console.log('B4 刷新后保持关:', JSON.stringify(await snap(page)));
  await page.click('#bgmToggle');            // 点图标重新开
  await page.waitForTimeout(2000);
  console.log('B5 点图标重开:', JSON.stringify(await snap(page)));
  // 窄屏布局下图标不换行溢出
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(300);
  const box = await page.locator('#bgmToggle').boundingBox();
  console.log('B6 窄屏图标位置:', JSON.stringify(box));
  console.log('errors-A:', JSON.stringify(errs));
  console.log('errors-B:', JSON.stringify(errs2));
  await browser.close();
})().catch((e) => { console.error('TEST FAIL', e); process.exit(1); });

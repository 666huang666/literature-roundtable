/* 线上验证：云服务模型是否接通、页面状态、背景音乐、首轮生成是否完整 */
const { chromium } = require('C:/Users/user/.workbuddy/skills/whiteboard-teacher-video/node_modules/playwright-core');
const EXE = 'C:/Users/user/AppData/Local/ms-playwright/chromium-1259/chrome-win64/chrome.exe';
const URL = process.env.TEST_URL || 'https://literature-roundtable.app.workbuddy.host/?sharecode=APMVMZIWVN';
const MODE = process.env.MODE || 'smoke';

(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 240)); });
  page.on('requestfailed', (r) => errs.push('reqfail: ' + r.url().slice(0, 120) + ' ' + (r.failure() && r.failure().errorText)));
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(3500);

  const base = await page.evaluate(() => ({
    sdk: typeof window.WorkBuddyCloud,
    cloudAvailable: !!(window.LR && LR.cloud && LR.cloud.available()),
    route: LR.ai.route,
    isCloud: LR.ai.isCloud(),
    hasKey: LR.ai.hasKey(),
    keySource: LR.ai.keySource(),
    model: LR.ai.modelName(),
    badge: document.getElementById('modeBadge').textContent,
    music: { pressed: document.getElementById('bgmToggle').getAttribute('aria-pressed'), paused: document.getElementById('bgmAudio').paused, vol: document.getElementById('bgmAudio').volume, t: document.getElementById('bgmAudio').currentTime }
  }));
  console.log('BASE', JSON.stringify(base));

  const t = await page.evaluate(async () => {
    const t0 = Date.now();
    try { const r = await LR.ai.test(); return { ok: true, ms: Date.now() - t0, r }; }
    catch (e) { return { ok: false, ms: Date.now() - t0, msg: e && e.message, code: e && e.code }; }
  });
  console.log('TEST', JSON.stringify(t));

  if (MODE === 'smoke') { console.log('ERRS', JSON.stringify(errs)); await browser.close(); return; }

  // 完整首轮：示例论文1 → 一键组局 → 开圆桌
  await page.click('#sampleBtns button:nth-child(1)');
  await page.waitForTimeout(700);
  await page.click('#sec-input .step-foot .btn.primary');
  await page.waitForTimeout(700);
  await page.click('#btnAutoSeat');
  await page.waitForFunction(() => !LR.ai.isBusy(), null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const seatTxt = await page.evaluate(() => document.getElementById('seatReason').innerText.slice(0, 120));
  console.log('SEATS', seatTxt);
  const t0 = Date.now();
  await page.click('#btnOpen');
  await page.waitForTimeout(1500);
  // 等生成结束（busyPill hidden 且 cards 有内容 或 出现错误 toast）
  await page.waitForFunction(() => {
    const st = LR.state.get();
    return (!LR.ai.isBusy() && (st.cards.length === 4 || st.crossQuestions.length > 0)) || (st.cards.length === 0 && !LR.ai.isBusy() && document.getElementById('toast') && !document.getElementById('toast').hidden && /失败|错误|没|超时|上限|返回/.test(document.getElementById('toast').textContent));
  }, null, { timeout: 420000 });
  await page.waitForTimeout(2000);
  const res = await page.evaluate(() => {
    const st = LR.state.get();
    return {
      busy: LR.ai.isBusy(),
      parts: st.parts ? Object.keys(st.parts).length : 0,
      cards: st.cards.map(c => ({ role: c.roleId, lens: c.lens, lead: c.lead, blocks: (c.blocks || []).map(b => b.label + ':' + b.text.length), chars: (c.lead || '').length + (c.blocks || []).reduce((a, b) => a + b.text.length, 0), spec: c.speculative, quotes: (c.quotes || []).length })),
      cross: st.crossQuestions.length,
      toast: document.getElementById('toast') && !document.getElementById('toast').hidden ? document.getElementById('toast').textContent : '',
      status: document.getElementById('aiStatus').textContent
    };
  });
  console.log('ROUND', JSON.stringify({ secs: Math.round((Date.now() - t0) / 1000), ...res }));
  await page.screenshot({ path: 'C:/Users/user/WorkBuddy/2026-12-22-13-34-21/literature-roundtable/tools/live_round.png', fullPage: false });
  console.log('ERRS', JSON.stringify(errs));
  await browser.close();
})().catch((e) => { console.error('LIVE FAIL', e); process.exit(1); });

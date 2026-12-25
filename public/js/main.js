/* 入口：接事件、同步输入、把按钮接到流水线上。 */
(function (LR) {
  'use strict';

  var S = LR.state, R = LR.render, PL = LR.pipeline, U = LR.util;
  var pendingAsk = null;
  var FONT_KEY = 'lr-font-scale-v1';
  /* 默认示例组合：补兑补兑（猫头鹰）与八竿子都能打着（寄居蟹） */
  var DEFAULT_SEATS = ['P01', 'P06', 'P10', 'P13'];

  function $(id) { return document.getElementById(id); }

  function esc(s) { return U.esc(s); }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  function clearError(panelId) {
    var panel = $(panelId);
    if (!panel) return;
    var boxes = panel.querySelectorAll('.err-box');
    for (var i = 0; i < boxes.length; i++) boxes[i].remove();
  }

  function showError(panelId, message, retry) {
    var panel = $(panelId);
    if (!panel) { toast(message); return; }
    R.reveal(panelId);
    clearError(panelId);
    var box = document.createElement('div');
    box.className = 'err-box';
    var span = document.createElement('span');
    span.textContent = message;
    box.appendChild(span);
    var btn = document.createElement('button');
    btn.className = 'btn small';
    btn.textContent = '重试';
    btn.addEventListener('click', function () { retry(); });
    box.appendChild(btn);
    var head = panel.querySelector('.panel-head');
    if (head && head.nextSibling) panel.insertBefore(box, head.nextSibling);
    else panel.appendChild(box);
  }

  async function guard(panelId, fn) {
    if (LR.ai.isBusy()) { toast('等一下，上一件事还没做完'); return false; }
    try {
      clearError(panelId);
      await fn();
      return true;
    } catch (e) {
      showError(panelId, (e && e.message) || String(e), function () { guard(panelId, fn); });
      return false;
    }
  }

  /* 跑一步流水线，做完就跳到该看的那一步 */
  function run(panelId, stepAfter, fn) {
    guard(panelId, fn).then(function (ok) {
      if (ok && stepAfter) R.goStep(stepAfter);
    });
  }

  /* ---------- 输入同步 ---------- */

  function currentText() { return $('paperText').value; }

  function syncPaper() {
    var text = currentText();
    var title = $('paperTitle').value.trim();
    var st = S.get();
    var sameText = st.paper && st.paper.text === text;
    var sameTitle = st.paper && (st.paper.title || '') === title;
    if (text.trim() && !(sameText && sameTitle)) {
      var id = (st.paper && st.paper.id && LR.sampleById(st.paper.id) && LR.sampleById(st.paper.id).text === text)
        ? st.paper.id : 'custom';
      PL.setPaper({ id: id, title: title, text: text });
      R.setSyncInput(true);
    }
    return text;
  }

  function loadSample(id) {
    var p = LR.sampleById(id);
    if (!p) return;
    R.setSyncInput(true);
    PL.setPaper({ id: p.id, title: p.title, text: p.text });
    toast('已载入「' + p.label + '」');
  }

  /* ---------- 席位 ---------- */

  function toggleRole(roleId) {
    var st = S.get();
    var seats = st.seats.slice();
    var i = seats.indexOf(roleId);
    if (i >= 0) {
      seats.splice(i, 1);
    } else if (seats.length < 4) {
      seats.push(roleId);
    } else {
      toast('四个位置坐满了，先换掉一只。');
      return;
    }
    PL.applySeats(seats, '');
  }

  /* ---------- 原文定位 ---------- */

  function locate(sid) {
    R.reveal('sec-run');
    openTranslation(sid, { keepOpen: true });
    /* 译文状态一变会整块重画原文解剖，等重画完再滚过去加高亮 */
    setTimeout(function () {
      var el = document.getElementById('sent-' + sid);
      if (!el) { toast('原文里没有这一句'); return; }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('flash');
      setTimeout(function () { el.classList.remove('flash'); }, 1800);
    }, 90);
  }

  /* 点句子：没译过就调模型译成中文并展开；译过就只切换展开/收起，不再花调用 */
  function openTranslation(sid, opts) {
    var st = S.get();
    var cur = (st.translations || {})[sid];
    var keepOpen = !!(opts && opts.keepOpen);
    function write(entry) {
      var nx = {};
      for (var k in (S.get().translations || {})) nx[k] = S.get().translations[k];
      nx[sid] = entry;
      S.set({ translations: nx });
    }
    if (cur && cur.text && !cur.error) {
      if (keepOpen && cur.open) return;
      write({ text: cur.text, open: keepOpen ? true : !cur.open, loading: false, source: cur.source || 'live' });
      return;
    }
    if (cur && cur.loading && !(opts && opts.retry)) return;
    write({ text: (cur && cur.text) || '', open: true, loading: true, source: 'live' });
    PL.translate(sid).catch(function (e) {
      toast('这句没译成：' + ((e && e.message) || e));
    });
  }

  function closeTranslation(sid) {
    var cur = (S.get().translations || {})[sid];
    if (!cur) return;
    var nx = {};
    for (var k in (S.get().translations || {})) nx[k] = S.get().translations[k];
    nx[sid] = { text: cur.text || '', open: false, loading: false, source: cur.source || 'live' };
    S.set({ translations: nx });
  }

  /* ---------- 提问弹层 ---------- */

  function openAsk(kind, roleId) {
    var role = LR.prompts.roleById(roleId);
    if (!role) return;
    pendingAsk = { kind: kind, roleId: roleId };
    $('askTitle').textContent = kind === 'ask'
      ? '向 ' + role.name + '（' + role.animal + '）举手'
      : '不同意 ' + role.name + '（' + role.animal + '）';
    $('askNote').textContent = kind === 'ask'
      ? 'TA 会翻原文和桌上的话再答，引用的句子都能在原文里找到。'
      : '写一句理由。TA 先回你，另一只再补一句。';
    var box = $('askText');
    box.value = '';
    box.placeholder = kind === 'ask' ? '例如：这个结论的前提是什么？' : '例如：样本只有一座城市，外推是不是太早？';
    $('askModal').hidden = false;
    box.focus();
  }

  function closeAsk() {
    $('askModal').hidden = true;
    pendingAsk = null;
  }

  function submitAsk() {
    if (!pendingAsk) return;
    var text = $('askText').value.trim();
    var p = pendingAsk;
    if (!text) { toast('写一句再发'); return; }
    closeAsk();
    run('sec-cards', 0, function () {
      return p.kind === 'ask' ? PL.ask(p.roleId, text) : PL.disagree(p.roleId, text);
    });
  }

  /* ---------- 设置 ---------- */

  function openSettings() {
    var s = LR.ai.settings;
    $('setKey').value = s.apiKey || '';
    $('setModel').value = s.model || LR.ai.defaultModel;
    $('setBase').value = s.baseUrl || LR.ai.defaultBase;
    $('testResult').textContent = '';
    var note = $('routeNote');
    var card = $('settingsModal').querySelector('.modal-card');
    if (card) card.classList.toggle('cloud-mode', LR.ai.isCloud());
    if (LR.ai.isCloud()) {
      note.textContent = '已接入站点托管云服务，模型由站点统一托管，打开页面直接开桌就能生成，不用填 Key，也不用选模型。下面的 Key 设置只在本地运行或其它环境生效。';
      $('settingsModal').hidden = false;
      return;
    }
    var src = LR.ai.keySource();
    if (LR.ai.keyRejected()) {
      note.textContent = '这台浏览器里存的 Key 被千问拒绝了，现在用的是站点自带的 Key。换一个百炼的 Key 再保存，或者清空这一栏。';
    } else if (src === 'own') {
      note.textContent = '现在用的是你自己填的 Key。清空这一栏就换回站点自带的 Key。';
    } else if (src === 'site') {
      note.textContent = '站点自带千问 Key，直接开桌就能生成，不用填。下面这栏只有想换成自己的 Key 时才填。';
    } else {
      note.textContent = '这台机器的服务端没有配 Key。本地跑的时候在这里填一个，或者用环境变量 DEEPSEEK_API_KEY 启动。';
    }
    $('settingsModal').hidden = false;
  }

  function saveSettings() {
    if (LR.ai.isCloud()) {
      $('settingsModal').hidden = true;
      toast('云服务模型由站点托管，不用保存 Key');
      return;
    }
    LR.ai.saveSettings({
      apiKey: $('setKey').value.trim(),
      model: $('setModel').value,
      baseUrl: $('setBase').value.trim() || LR.ai.defaultBase
    });
    $('settingsModal').hidden = true;
    R.mode();
    R.light(S.get());
    var src = LR.ai.keySource();
    toast(src === 'own' ? '已保存，改用你自己的 Key' : (src === 'site' ? '已保存，用站点自带的 Key' : '已保存，还缺千问 Key'));
  }

  function testKey() {
    var el = $('testResult');
    el.textContent = '正在测试…';
    if (LR.ai.isCloud()) {
      LR.ai.test().then(function (r) {
        el.textContent = '连通，' + r.ms + ' 毫秒，模型 ' + LR.ai.modelName();
      }).catch(function (e) {
        el.textContent = '没通：' + (e && e.message ? e.message : e);
      });
      return;
    }
    LR.ai.saveSettings({
      apiKey: $('setKey').value.trim(),
      model: $('setModel').value,
      baseUrl: $('setBase').value.trim() || LR.ai.defaultBase
    });
    if (!LR.ai.hasKey()) { el.textContent = '先填 Key'; return; }
    LR.ai.test().then(function (r) {
      el.textContent = '连通，' + r.ms + ' 毫秒，模型 ' + ((r.echo && r.echo.model) || LR.ai.settings.model);
    }).catch(function (e) {
      el.textContent = '没通：' + (e && e.message ? e.message : e);
    });
  }

  /* ---------- 字号 ---------- */

  function applyFont(px) {
    var v = Math.max(13, Math.min(22, px));
    document.documentElement.style.setProperty('--fs', v + 'px');
    try { localStorage.setItem(FONT_KEY, String(v)); } catch (e) { /* 写不进去就算了 */ }
    return v;
  }

  function currentFont() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs'));
    return isNaN(v) ? 16 : v;
  }

  /* ---------- 导出 ---------- */

  function copyMarkdown() {
    var md = R.markdown(S.get());
    if (!md) { toast('先收桌'); return; }
    U.copyText(md).then(function () { toast('已复制 Markdown'); }, function (e) {
      toast('复制失败：' + (e && e.message ? e.message : e));
    });
  }

  function exportText() {
    var md = R.markdown(S.get());
    if (!md) { toast('先收桌'); return; }
    var name = '阅读收获卡-' + new Date().toISOString().slice(0, 10) + '.md';
    U.download(name, md, 'text/markdown');
    toast('已导出 ' + name);
  }

  /* ---------- 事件 ---------- */

  function onClick(e) {
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    var act = t ? t.getAttribute('data-act') : '';
    var role = t ? t.getAttribute('data-role') : '';

    /* 点在图鉴外面就把它收起来 */
    if (R.isDetailOpen() && act !== 'role-detail' && !(e.target.closest && e.target.closest('#rolePop'))) {
      R.closeDetail();
    }
    if (!t) return;

    if (act === 'sample') { loadSample(t.getAttribute('data-paper')); return; }
    if (act === 'toggle-role') { toggleRole(role); return; }
    if (act === 'role-detail') { R.openDetail(role, t); return; }
    if (act === 'close-detail') { R.closeDetail(); return; }
    if (act === 'step') { R.goStep(parseInt(t.getAttribute('data-step'), 10) || 1); return; }
    if (act === 'view-all') { R.toggleViewAll(); return; }
    if (act === 'toggle-picker') {
      var box = $('rolePicker');
      box.dataset.open = box.dataset.open === '1' ? '' : '1';
      R.all(S.get());
      return;
    }
    if (act === 'cite') { locate(t.getAttribute('data-sid')); return; }
    if (act === 'translate') {
      var sid = t.getAttribute('data-sid');
      if (t.getAttribute('data-close')) { closeTranslation(sid); return; }
      var inPane = e.target.closest && e.target.closest('.tr-pane');
      if (inPane && !t.getAttribute('data-retry')) return; /* 点译文是在选文字，不收起 */
      openTranslation(sid, { retry: !!t.getAttribute('data-retry') });
      return;
    }

    if (act === 'auto-seat') {
      run('sec-seats', 0, function () { syncPaper(); return PL.autoSeat(); });
      return;
    }
    if (act === 'open-roundtable') {
      if (LR.ai.isBusy()) { toast('等一下，上一件事还没做完'); return; }
      syncPaper();
      if (!S.get().paper || !S.get().paper.text.trim()) { toast('先粘贴论文，或者点右上角的示例论文'); return; }
      if (S.get().seats.length !== 4) { toast('席位要坐满 4 只小动物才能开圆桌'); return; }
      /* 「开圆桌」和第二步的「下一步」共用一个动作：先跳到原文解剖，让拆解过程看得见。
         已经开过一桌（再开一桌）时，整轮跑完自动跳到第 4 步看新的四张发言卡；第一次开桌仍停在原文解剖 */
      var again = (S.get().cards || []).length > 0;
      R.goStep(3);
      guard('sec-run', function () { return PL.openRoundtable(); }).then(function (ok) {
        if (ok && again) R.goStep(4);
      });
      return;
    }
    if (act === 'cross-round') { run('sec-cards', 5, function () { return PL.runCross(); }); return; }
    if (act === 'next-round') { run('sec-cards', 5, function () { return PL.nextRound(); }); return; }
    if (act === 'ask') { openAsk('ask', role); return; }
    if (act === 'disagree') { openAsk('disagree', role); return; }
    if (act === 'support') { run('sec-cards', 0, function () { return PL.support(role); }); return; }
    if (act === 'single-read') { run('sec-compare', 7, function () { syncPaper(); return PL.singleRead(); }); return; }
    if (act === 'rerun') {
      /* 换一组人格再开一桌：先回到原文解剖看新拆解，跑完自动跳到第 4 步看四张发言卡；出错则退回对照页看提示 */
      if (LR.ai.isBusy()) { toast('等一下，上一件事还没做完'); return; }
      syncPaper();
      R.goStep(3);
      guard('sec-compare', function () { return PL.rerun(); }).then(function (ok) {
        R.goStep(ok ? 4 : 7);
      });
      return;
    }
    if (act === 'harvest') { run('sec-harvest', 8, function () { return PL.harvest(); }); return; }
    if (act === 'copy-md') { copyMarkdown(); return; }
    if (act === 'export-txt') { exportText(); return; }

    if (act === 'reset') {
      if (!window.confirm('清空当前论文、发言卡和讨论记录？')) return;
      S.reset();
      R.setSyncInput(true);
      $('paperText').value = '';
      $('paperTitle').value = '';
      S.set({
        seats: DEFAULT_SEATS.slice(),
        seatReason: '默认示例组合：补兑补兑（猫头鹰）与八竿子都能打着（寄居蟹）都在桌上，可以直接开圆桌，也可以点「一键组局」按论文类型换人。'
      });
      R.goStep(1);
      toast('已清空');
      return;
    }

    if (act === 'open-settings') { openSettings(); return; }
    if (act === 'close-settings') { $('settingsModal').hidden = true; return; }
    if (act === 'save-settings') { saveSettings(); return; }
    if (act === 'test-key') { testKey(); return; }
    if (act === 'close-ask') { closeAsk(); return; }
    if (act === 'submit-ask') { submitAsk(); return; }

    if (act === 'font-down') { applyFont(currentFont() - 1); return; }
    if (act === 'font-up') { applyFont(currentFont() + 1); return; }
    if (act === 'bgm-toggle') { if (LR.music) LR.music.toggle(); return; }
  }

  function init() {
    if (LR.music) LR.music.init();
    var saved = null;
    try { saved = parseFloat(localStorage.getItem(FONT_KEY)); } catch (e) { saved = null; }
    applyFont(isNaN(saved) ? 16 : saved);

    R.stanceBar();
    R.samples();

    S.load();
    var st = S.get();
    if (!st.seats || st.seats.length !== 4) {
      S.set({
        seats: DEFAULT_SEATS.slice(),
        seatReason: '默认示例组合：补兑补兑（猫头鹰）与八竿子都能打着（寄居蟹）都在桌上，可以直接开圆桌，也可以点「一键组局」按论文类型换人。'
      });
    }
    S.on(function (d) { R.all(d); });

    LR.ai.onStatus(function (busy) {
      var pill = $('busyPill');
      var status = $('aiStatus');
      if (busy > 0) {
        pill.hidden = false;
        pill.innerHTML = '<i></i>' + esc(LR.ai.current || 'AI 正在处理');
        status.textContent = LR.ai.current || 'AI 正在处理';
        status.className = 'ai-status busy';
      } else {
        pill.hidden = true;
        status.className = 'ai-status';
        var src = LR.ai.keySource();
        status.textContent = src === 'cloud'
          ? '就绪 · AI 实时生成 · ' + LR.ai.modelName()
          : (src === 'own'
            ? '就绪 · 千问 ' + LR.ai.settings.model + '（你自己的 Key）'
            : (src === 'site'
              ? '就绪 · 千问 ' + LR.ai.settings.model + '（站点自带 Key）'
              : '服务端没配千问 Key，本地运行请设置环境变量 DEEPSEEK_API_KEY'));
      }
      R.mode();
      R.progress(S.get());
    });

    document.addEventListener('click', onClick);
    $('paperText').addEventListener('input', function () {
      R.setSyncInput(false);
      R.light(S.get());
    });
    $('paperTitle').addEventListener('input', function () {
      R.setSyncInput(false);
      R.light(S.get());
    });
    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('sent')) {
        e.preventDefault();
        openTranslation(e.target.getAttribute('data-sid'));
        return;
      }
      if (e.key !== 'Escape') return;
      closeAsk();
      $('settingsModal').hidden = true;
      R.closeDetail();
    });
    window.addEventListener('resize', function () { R.placeDetail(); });
    window.addEventListener('scroll', function () { R.placeDetail(); }, { passive: true });

    R.pickStartStep(S.get());
    R.all(S.get());
    /* 探测完代理只更新角标和状态条；这里不再整页重绘，免得把用户刚点下去的那一下吃掉 */
    if (LR.cloud && LR.cloud.onModel) LR.cloud.onModel(function () { R.mode(); });
    LR.ai.checkRoute().then(function () { R.mode(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.LR = window.LR || {});

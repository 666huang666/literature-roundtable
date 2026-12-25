/* 渲染：把会话状态画到页面上。所有按钮带 data-act，由 main.js 统一接事件。 */
(function (LR) {
  'use strict';

  var U = LR.util, P = LR.prompts;
  var esc = U.esc;
  var syncInput = true;   /* 用户在输入框里改过内容后，暂停用状态回填输入框 */

  var STEPS = [
    { n: 1, id: 'sec-input', label: '论文输入' },
    { n: 2, id: 'sec-seats', label: '选人上桌' },
    { n: 3, id: 'sec-run', label: '原文解剖' },
    { n: 4, id: 'sec-cards', label: '四张发言卡' },
    { n: 5, id: 'sec-cross', label: '互问记录' },
    { n: 6, id: 'sec-timeline', label: '讨论时间线' },
    { n: 7, id: 'sec-compare', label: '单读对照' },
    { n: 8, id: 'sec-harvest', label: '收获卡' }
  ];
  var step = 1;
  var viewAll = false;
  var detailRoleId = '';
  var detailAnchor = null;

  function $(id) { return document.getElementById(id); }

  function group(role) {
    return P.groupById(role.g) || { name: role.group_name, color: '#EEF3FA', pale: '#F6F9FF', deep: '#5f7fc4', kw: '' };
  }

  function sourceTag() {
    return '<span class="tag live">AI 实时生成</span>';
  }

  /* 对照区和收获卡表格里放不下长段落，截一小段并保留原句号 */
  function shortText(v, n) {
    var t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n).replace(/[，。；、,.;\s]+$/, '') + '…' : t;
  }

  function cardBlocks(c) {
    return c && Array.isArray(c.blocks) ? c.blocks : [];
  }

  function specTag(on) {
    return on ? '<span class="tag spec">推测</span>' : '';
  }

  function citeChip(id) {
    return '<span class="cite" data-act="cite" data-sid="' + esc(id) + '">' + esc(id) + '</span>';
  }

  /* 引用句也按功能类型上色，和原文解剖里的色块对得上 */
  function quoteType(id) {
    var st = LR.state && LR.state.get ? LR.state.get() : null;
    var parts = st && st.parts;
    if (parts) {
      for (var i = 0; i < P.PART_KEYS.length; i++) {
        var k = P.PART_KEYS[i];
        if ((parts[k] || []).indexOf(id) >= 0) return k;
      }
    }
    return 'other';
  }

  function quoteLines(quotes) {
    if (!quotes || !quotes.length) return '';
    return quotes.map(function (q) {
      var text = q.snippet || q.text || '';
      if (text.length > 150) text = text.slice(0, 150) + '…';
      return '<div class="quote-line t-' + quoteType(q.id) + '">' + citeChip(q.id) + esc(text) + '</div>';
    }).join('');
  }

  /* 五维雷达：把 vec 的五个分值画成多边形 */
  function radarSvg(role, deep, w, h, withLabels) {
    var dims = LR.PERSONA_DATA.dims, n = dims.length;
    var cx = w / 2, cy = h / 2;
    var R = withLabels ? Math.min(w, h) / 2 - 44 : Math.min(w, h) / 2 - 4;

    function pt(i, frac) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n;
      return [cx + Math.cos(a) * R * frac, cy + Math.sin(a) * R * frac];
    }
    function str(i, frac) { var p = pt(i, frac); return p[0].toFixed(1) + ',' + p[1].toFixed(1); }

    var grid = '';
    for (var r = 1; r <= 5; r++) {
      var ring = [];
      for (var i = 0; i < n; i++) ring.push(str(i, r / 5));
      grid += '<polygon class="rd-grid" points="' + ring.join(' ') + '"/>';
    }
    var axes = '';
    for (var j = 0; j < n; j++) {
      var e = pt(j, 1);
      axes += '<line class="rd-axis" x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '"/>';
    }
    var shape = [], dots = '';
    for (var k = 0; k < n; k++) {
      shape.push(str(k, role.vec[k] / 5));
      var d = pt(k, role.vec[k] / 5);
      dots += '<circle cx="' + d[0].toFixed(1) + '" cy="' + d[1].toFixed(1) + '" r="' + (withLabels ? 3 : 1.6) + '" fill="' + deep + '"/>';
    }
    var labels = '';
    if (withLabels) {
      for (var q = 0; q < n; q++) {
        var a2 = -Math.PI / 2 + q * 2 * Math.PI / n;
        var lx = cx + Math.cos(a2) * (R + 16), ly = cy + Math.sin(a2) * (R + 16) + 4;
        var anchor = Math.abs(Math.cos(a2)) < 0.25 ? 'middle' : (Math.cos(a2) > 0 ? 'start' : 'end');
        labels += '<text class="rd-label" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '">' +
          esc(dims[q].name) + '</text>';
      }
    }
    return '<svg class="radar" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="五维倾向">' +
      grid + axes +
      '<polygon points="' + shape.join(' ') + '" fill="' + deep + '" fill-opacity=".22" stroke="' + deep + '" stroke-width="' + (withLabels ? 2 : 1.5) + '"/>' +
      dots + labels + '</svg>';
  }

  /* ---------- 步骤索引 ---------- */

  function doneMap(st) {
    return {
      1: !!(st.paper && st.sentences.length),
      2: st.seats.length === 4,
      3: !!st.parts,
      4: st.cards.length > 0,
      5: st.crossQuestions.length > 0,
      6: st.timeline.length > 0,
      7: !!(st.single || st.previousRounds.length),
      8: !!st.harvestCard
    };
  }

  function stepOf(panelId) {
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i].id === panelId) return STEPS[i].n;
    return 0;
  }

  function ensureFeet() {
    STEPS.forEach(function (s) {
      var sec = $(s.id);
      if (!sec || sec.querySelector('.step-foot')) return;
      var html = '<div class="step-foot">';
      if (s.n > 1) html += '<button class="btn" data-act="step" data-step="' + (s.n - 1) + '">上一步</button>';
      html += '<span class="grow"></span>';
      if (s.n < STEPS.length) {
        if (s.n === 2) {
          /* 第二步的「下一步」直接开桌：跳到原文解剖并等整轮生成跑完，和「开圆桌」同一个动作 */
          html += '<button class="btn primary" data-act="open-roundtable" id="btnNextOpen">下一步：' + esc(STEPS[s.n].label) + '（自动开桌）</button>';
        } else {
          html += '<button class="btn primary" data-act="step" data-step="' + (s.n + 1) + '">下一步：' + esc(STEPS[s.n].label) + '</button>';
        }
      }
      html += '</div>';
      sec.insertAdjacentHTML('beforeend', html);
    });
  }

  function applyView() {
    STEPS.forEach(function (s) {
      var el = $(s.id);
      if (el) el.hidden = !viewAll && s.n !== step;
    });
  }

  function renderSteps(st) {
    var nav = $('stepNav');
    if (!nav) return;
    var done = doneMap(st);
    var doneCount = STEPS.filter(function (s) { return done[s.n]; }).length;
    nav.innerHTML = '<div class="rail-wrap"><ol class="rail">' + STEPS.map(function (s) {
      var active = !viewAll && s.n === step;
      return '<li><button class="rail-item' + (active ? ' active' : '') + (done[s.n] ? ' done' : '') + '"' +
        ' data-act="step" data-step="' + s.n + '"' + (active ? ' aria-current="step"' : '') + '>' +
        '<span class="rail-num">' + (done[s.n] ? '✓' : s.n) + '</span>' +
        '<span class="rail-label">' + esc(s.label) + '</span></button></li>';
    }).join('') + '</ol>' +
      '<div class="rail-side"><span class="rail-progress">已走完 ' + doneCount + ' / ' + STEPS.length + '</span>' +
      '<button class="btn small" data-act="view-all">' + (viewAll ? '回到分步' : '全览') + '</button></div></div>' +
      '<div class="rail-bar"><i style="width:' + Math.round(doneCount / STEPS.length * 100) + '%"></i></div>';
    ensureFeet();
    applyView();
  }

  function goStep(n, opts) {
    step = Math.max(1, Math.min(STEPS.length, n));
    renderSteps(LR.state.get());
    if (opts && opts.scroll === false) return;
    var el = $(STEPS[step - 1].id);
    var nav = $('stepNav');
    if (!el) return;
    var top = el.getBoundingClientRect().top + window.pageYOffset - (nav ? nav.offsetHeight + 14 : 70);
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  function reveal(panelId) {
    var n = stepOf(panelId);
    if (!n || viewAll || n === step) return;
    step = n;
    renderSteps(LR.state.get());
  }

  function pickStartStep(st) {
    if (st.cards.length) step = 4;
    else if (st.parts) step = 3;
    else if (st.seats.length === 4 && st.paper) step = 2;
    else step = 1;
  }

  /* ---------- 刊头与立场条 ---------- */

  function renderMode() {
    var el = $('modeBadge');
    if (!el) return;
    var ready = LR.ai.hasKey();
    el.className = 'badge ' + (ready ? 'live' : 'demo');
    el.textContent = ready ? 'AI 实时生成 · ' + LR.ai.modelName() : '还缺千问 Key';
  }

  function renderStanceBar() {
    var el = $('stanceBar');
    if (!el) return;
    el.innerHTML = LR.PERSONA_DATA.groups.map(function (g) {
      return '<div class="stance-item" style="background:' + g.pale + '">' +
        '<span class="stance-dot" style="background:' + g.deep + '"></span>' +
        '<span class="stance-name">' + esc(g.name) + '</span>' +
        '<span class="stance-kw">' + esc(P.STANCE[g.g]) + '　' + esc(g.kw) + '</span>' +
        '</div>';
    }).join('');
  }

  function renderSamples() {
    var el = $('sampleBtns');
    if (!el) return;
    el.innerHTML = LR.SAMPLE_PAPERS.map(function (p) {
      return '<button class="btn small" data-act="sample" data-paper="' + esc(p.id) + '">' + esc(p.label) + '</button>';
    }).join('');
  }

  /* ---------- 输入 ---------- */

  function renderInput(st) {
    var text = $('paperText'), title = $('paperTitle');
    if (!text) return;
    if (syncInput && document.activeElement !== text && text.value !== (st.paper ? st.paper.text : '')) {
      text.value = st.paper ? st.paper.text : '';
    }
    if (syncInput && title && document.activeElement !== title) {
      title.value = st.paper && st.paper.title ? st.paper.title : '';
    }
    var n = U.countChars(text.value);
    $('charCount').textContent = n + ' 字';
    var hint = $('inputHint');
    var cls = 'hint';
    var msg = '';
    if (n > 0 && n < 80) { cls = 'hint warn'; msg = '还不到 80 字，再贴一点。'; }
    else if (n >= 80) { cls = 'hint ok'; msg = '够长了，可以开桌。'; }
    if (st.truncated) msg += ' 原文太长，只留了前 ' + st.sentences.length + ' 句。';
    var sample = st.paper && st.paper.id !== 'custom' ? LR.sampleById(st.paper.id) : null;
    if (sample) {
      msg += (msg ? '　' : '') + '这篇是示例：' + sample.authors + '｜' + sample.journal + ' ' + sample.year +
        '｜DOI ' + sample.doi + (sample.license ? '｜' + sample.license : '');
    }
    hint.className = cls;
    hint.textContent = msg;
  }

  /* ---------- 席位：四只围着一张桌子 ---------- */

  function tableSvg(st) {
    var spots = [[56, 68], [204, 68], [72, 120], [188, 120]];
    var seats = '';
    for (var i = 0; i < 4; i++) {
      var role = st.seats[i] ? P.roleById(st.seats[i]) : null;
      if (role) {
        seats += '<circle cx="' + spots[i][0] + '" cy="' + spots[i][1] + '" r="18" fill="#fff" fill-opacity=".92"/>' +
          '<g transform="translate(' + (spots[i][0] - 17) + ' ' + (spots[i][1] - 17) + ') scale(.53125)">' +
          LR.avatars.inner(role.id) + '</g>';
      } else {
        seats += '<circle cx="' + spots[i][0] + '" cy="' + spots[i][1] + '" r="15" fill="#f4f6fa" stroke="#cfd8e6" ' +
          'stroke-width="2" stroke-dasharray="4 4"/>';
      }
    }
    return '<svg class="table-svg" viewBox="0 0 260 190" role="img" aria-label="圆桌">' +
      '<defs>' +
      '<linearGradient id="tblSide" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9a45f"/><stop offset="1" stop-color="#8f6c2f"/></linearGradient>' +
      '<radialGradient id="tblTop" cx="50%" cy="38%" r="65%"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#ead7ae"/></radialGradient>' +
      '</defs>' +
      '<ellipse cx="130" cy="148" rx="98" ry="13" fill="rgba(28,42,69,.13)"/>' +
      '<path d="M36 92 v14 a94 34 0 0 0 188 0 v-14 z" fill="url(#tblSide)"/>' +
      '<ellipse cx="130" cy="92" rx="94" ry="34" fill="url(#tblTop)" stroke="#d9bf8a" stroke-width="1.5"/>' +
      '<g transform="rotate(-6 130 88)">' +
      '<rect x="104" y="70" width="52" height="38" rx="3" fill="#ffffff" stroke="#d7e0ee"/>' +
      '<path d="M111 79h38M111 86h38M111 93h26" stroke="#c3cfe2" stroke-width="2" stroke-linecap="round"/>' +
      '</g>' + seats + '</svg>';
  }

  function slotHtml(st, i) {
    var id = st.seats[i];
    var role = id ? P.roleById(id) : null;
    if (!role) {
      return '<div class="slot empty"><div class="slot-empty">席位 ' + (i + 1) + ' 空着</div>' +
        '<div class="slot-hint">从下面挑一只</div></div>';
    }
    var g = group(role);
    return '<div class="slot filled" style="--clan:' + g.deep + ';--clan-pale:' + g.pale + '">' +
      '<div class="slot-top"><div class="slot-who">' + LR.avatars.svg(role.id, 'ava-slot') +
      '<div><div class="slot-animal">' + esc(role.animal) + ' · ' + esc(role.group_name) + '</div>' +
      '<div class="slot-name">' + esc(role.name) + '</div></div></div>' +
      '<button class="btn small" data-act="toggle-role" data-role="' + esc(role.id) + '">换掉</button></div>' +
      '<div class="slot-tag">' + esc(role.tag) + '</div>' +
      '<div class="slot-foot"><span class="slot-stance">' + esc(P.STANCE[role.g]) + '</span>' +
      '<button class="btn small" data-act="role-detail" data-role="' + esc(role.id) + '">图鉴</button></div>' +
      '</div>';
  }

  /* 这一页只放中文：示例论文用中文标签，自备论文的标题带英文时换成句数 */
  function paperCap(st) {
    if (!st.paper) return '桌上还没有论文';
    var sample = LR.sampleById(st.paper.id);
    if (sample && sample.text === st.paper.text) return esc(sample.label);
    var title = (st.paper.title || '').trim();
    if (!title) return '这篇论文还没起标题';
    return /[A-Za-z]/.test(title) ? '自备论文 · 共 ' + st.sentences.length + ' 句' : esc(title);
  }

  function renderSeats(st) {
    var el = $('seatSlots');
    if (!el) return;
    var cells = '';
    for (var i = 0; i < 4; i++) cells += '<div class="seat-cell ' + 'abcd'.charAt(i) + '">' + slotHtml(st, i) + '</div>';
    var cap = paperCap(st);
    el.innerHTML = '<div class="seat-stage">' + cells +
      '<div class="table-cell">' + tableSvg(st) + '<div class="table-cap">' + cap + '</div></div>' +
      '</div>';

    var have = {};
    st.seats.forEach(function (sid) { var r = P.roleById(sid); if (r) have[r.g] = true; });
    var missing = LR.PERSONA_DATA.groups.filter(function (g) { return !have[g.g]; });
    if (missing.length) {
      el.innerHTML += '<div class="clan-missing">桌上缺' +
        missing.map(function (g) { return '「' + esc(g.name) + '」（' + esc(P.STANCE[g.g]) + '）'; }).join('、') +
        '这一族。点「一键组局」按论文类型补齐。</div>';
    }

    var reason = $('seatReason');
    reason.innerHTML = st.seatReason ? '<div class="seat-reason">' + esc(st.seatReason) + '</div>' : '';
  }

  /* ---------- 24 人格选择器 ---------- */

  function renderPicker(st) {
    var el = $('rolePicker');
    if (!el) return;
    var open = el.dataset.open === '1';
    var html = '<div class="picker"><button class="picker-toggle" data-act="toggle-picker">' +
      (open ? '收起' : '从 24 只里挑人') + '</button>';
    if (open) {
      LR.PERSONA_DATA.groups.forEach(function (g) {
        html += '<div class="clan-block"><div class="clan-head"><h3 style="color:' + g.deep + '">' + esc(g.name) +
          '</h3><span>' + esc(P.STANCE[g.g]) + '　' + esc(g.kw) + '</span></div><div class="role-grid">';
        LR.PERSONA_DATA.roles.filter(function (r) { return r.g === g.g; }).forEach(function (r) {
          var seated = st.seats.indexOf(r.id) >= 0;
          html += '<div class="role-card' + (seated ? ' seated' : '') + '" data-act="toggle-role" data-role="' + esc(r.id) + '"' +
            ' style="--clan:' + g.deep + ';--clan-pale:' + g.pale + '">' +
            '<div class="rc-top"><span class="rc-who">' + LR.avatars.svg(r.id, 'ava-pick') +
            '<span>' + esc(r.animal) + '</span></span><span>' + esc(r.id) + '</span></div>' +
            '<div class="rc-main"><div><div class="rc-name">' + esc(r.name) + '</div>' +
            '<div class="rc-tag">' + esc(r.tag) + '</div></div>' + radarSvg(r, g.deep, 46, 46, false) + '</div>' +
            '<div class="rc-foot"><span class="rc-state">' + (seated ? '在桌上' : '') + '</span>' +
            '<button class="btn small" data-act="role-detail" data-role="' + esc(r.id) + '">图鉴</button></div>' +
            '</div>';
        });
        html += '</div></div>';
      });
    }
    html += '</div>';
    el.innerHTML = html;
  }

  /* ---------- 人格图鉴：贴着点击的位置弹出来 ---------- */

  function detailHtml(role, st) {
    var g = group(role);
    var seated = st.seats.indexOf(role.id) >= 0;
    var dims = LR.PERSONA_DATA.dims;
    return '<div class="pop-inner" style="--clan:' + g.deep + ';--clan-pale:' + g.pale + '">' +
      '<div class="pop-head"><div class="pop-who">' + LR.avatars.svg(role.id, 'ava-pop') + '<div>' +
      '<div class="pop-title">' + esc(role.name) + '<span class="pop-animal">' + esc(role.animal) + '</span></div>' +
      '<div class="pop-sub">' + esc(role.group_name) + ' · ' + esc(P.STANCE[role.g]) + ' · ' + esc(role.id) + '</div></div></div>' +
      '<button class="pop-close" data-act="close-detail" aria-label="关掉图鉴">×</button></div>' +
      '<div class="pop-body">' +
      '<p class="pop-tag">' + esc(role.tag) + '</p>' +
      '<div class="pop-grid">' + radarSvg(role, g.deep, 280, 220, true) +
      '<ul class="pop-dims">' + dims.map(function (d, i) {
        var v = role.vec[i];
        var end = v <= 2 ? d.lo : (v >= 4 ? d.hi : '居中');
        return '<li><span class="pd-name">' + esc(d.name) + '</span><span class="pd-end">' + esc(end) + '</span><span>' + v + '/5</span></li>';
      }).join('') + '</ul></div>' +
      '<p class="pop-story">' + esc(role.story) + '</p>' +
      '<div class="pop-eval">' + role.eval.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + '</div>' +
      '<div class="pop-foot"><button class="btn small" data-act="toggle-role" data-role="' + esc(role.id) + '">' +
      (seated ? '换掉 TA' : '让 TA 上桌') + '</button></div>' +
      '</div></div>';
  }

  function placePop() {
    var pop = $('rolePop');
    var a = detailAnchor;
    if (!pop || pop.hidden || !a || !document.body.contains(a)) return;
    var r = a.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;
    var gap = 14, pad = 10;
    var w = pop.offsetWidth;
    var maxH = Math.min(560, vh - 32);
    var pos, left, top;

    if (r.right + gap + w <= vw - pad) { pos = 'right'; left = r.right + gap; }
    else if (r.left - gap - w >= pad) { pos = 'left'; left = r.left - gap - w; }
    else {
      /* 两侧放不下：放到按钮下面或上面，并且把高度压到空出来的位置里，不盖住按钮 */
      var below = vh - r.bottom - gap - pad, above = r.top - gap - pad;
      if (below >= above) { pos = 'bottom'; maxH = Math.max(200, below); }
      else { pos = 'top'; maxH = Math.max(200, above); }
      left = r.left;
    }
    pop.style.setProperty('--pop-max', Math.round(maxH) + 'px');
    var h = pop.offsetHeight;

    if (pos === 'right' || pos === 'left') top = r.top - 18;
    else top = pos === 'bottom' ? r.bottom + gap : r.top - gap - h;
    left = Math.max(pad, Math.min(left, vw - w - pad));
    top = Math.max(pad, Math.min(top, vh - h - pad));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    pop.dataset.pos = pos;
    var ax = 24, ay = 24;
    if (pos === 'right' || pos === 'left') ay = Math.max(14, Math.min(r.top + r.height / 2 - top - 7, h - 28));
    else ax = Math.max(14, Math.min(r.left + r.width / 2 - left - 7, w - 28));
    pop.style.setProperty('--ax', Math.round(ax) + 'px');
    pop.style.setProperty('--ay', Math.round(ay) + 'px');
  }

  function openDetail(roleId, anchor) {
    var role = P.roleById(roleId);
    var pop = $('rolePop');
    if (!role || !pop) return;
    detailRoleId = roleId;
    detailAnchor = anchor || document.querySelector('[data-act="role-detail"][data-role="' + roleId + '"]');
    pop.innerHTML = detailHtml(role, LR.state.get());
    pop.hidden = false;
    placePop();
  }

  function closeDetail() {
    detailRoleId = '';
    detailAnchor = null;
    var pop = $('rolePop');
    if (pop) pop.hidden = true;
  }

  function refreshDetail() {
    var pop = $('rolePop');
    if (!pop || pop.hidden || !detailRoleId) return;
    var role = P.roleById(detailRoleId);
    if (!role) { closeDetail(); return; }
    if (!detailAnchor || !document.body.contains(detailAnchor)) {
      detailAnchor = document.querySelector('[data-act="role-detail"][data-role="' + detailRoleId + '"]');
    }
    if (!detailAnchor) { closeDetail(); return; }
    pop.innerHTML = detailHtml(role, LR.state.get());
    placePop();
  }

  /* ---------- 原文解剖 ---------- */

  /* 这一轮做到哪一步：拆解 → 发言卡 → 互问。AI 每次状态变化都会重画这一条 */
  function renderProgress(st) {
    var el = $('runProgress');
    if (!el) return;
    if (!st.paper || !st.sentences.length) { el.innerHTML = ''; return; }
    var busy = LR.ai.isBusy();
    var rows = [
      { label: '结构拆解', done: !!st.parts },
      { label: '四张发言卡', done: st.cards.length > 0 },
      { label: '互问', done: st.crossQuestions.length > 0 }
    ];
    var firstOpen = rows.length;
    for (var i = 0; i < rows.length; i++) { if (!rows[i].done) { firstOpen = i; break; } }
    var html = '<div class="rp">' + rows.map(function (r, i) {
      var cls = r.done ? 'done' : (busy && i === firstOpen ? 'on' : '');
      return '<span class="rp-item ' + cls + '">' + (r.done ? '✓' : (i + 1)) + '　' + esc(r.label) + '</span>';
    }).join('') + '</div>';
    if (busy && LR.ai.current) html += '<div class="rp-now">' + esc(LR.ai.current) + '</div>';
    el.innerHTML = html;

    /* 还没拆出五块时，那句提示跟着 AI 的状态走，免得拆解途中看着像什么都没发生 */
    var pending = document.querySelector('#anatomy .parts .placeholder');
    if (pending) {
      pending.textContent = busy
        ? 'AI 正在拆这篇论文：问题、方法、证据、结论、局限五块，拆完就填在这里。'
        : '这篇论文还没拆。回到「选人上桌」点「开圆桌」，AI 会把五块填在这里。';
    }
  }

  /* 句子按功能类型上色：问题 / 方法 / 证据 / 结论 / 局限，没归进五块的用灰色 */
  function sentTypeMap(st) {
    var map = {};
    P.PART_KEYS.forEach(function (k) {
      ((st.parts && st.parts[k]) || []).forEach(function (id) {
        if (id && !map[id]) map[id] = k;
      });
    });
    return map;
  }

  function sentLegend(st, typeOf) {
    var count = { other: 0 };
    P.PART_KEYS.forEach(function (k) { count[k] = 0; });
    st.sentences.forEach(function (x) { count[typeOf[x.id] || 'other']++; });
    var items = P.PART_KEYS.map(function (k) {
      return '<span class="lg-item"><i class="lg-dot t-' + k + '"></i>' + esc(P.PART_LABEL[k]) +
        '<b>' + count[k] + '</b></span>';
    });
    if (count.other) items.push('<span class="lg-item"><i class="lg-dot t-other"></i>未归类<b>' + count.other + '</b></span>');
    items.push('<span class="tr-tip">点任意一句，旁边出中文翻译</span>');
    return '<div class="sent-legend">' + items.join('') + '</div>';
  }

  function sentHtml(st, s, typeOf, trs) {
    var k = (!st.parts) ? 'other' : (typeOf[s.id] || 'other');
    var tr = trs[s.id];
    var open = !!(tr && tr.open);
    var pane = '';
    if (open) {
      var body;
      if (tr.loading) body = '<div class="tr-loading">正在译成中文…</div>';
      else if (tr.error) {
        body = '<div class="tr-error">' + esc(tr.error) + '</div>' +
          '<button class="btn small" data-act="translate" data-sid="' + esc(s.id) + '" data-retry="1">重试</button>';
      } else body = '<div class="tr-text">' + esc(tr.text) + '</div>';
      pane = '<div class="tr-pane">' +
        '<div class="tr-head"><span class="tr-tag">中文翻译</span><span class="tr-src">AI 实时</span>' +
        '<button class="tr-close" data-act="translate" data-sid="' + esc(s.id) + '" data-close="1" aria-label="收起译文">收起</button></div>' +
        body + '</div>';
    }
    return '<div class="sent t-' + k + (open ? ' open' : '') + '" id="sent-' + esc(s.id) + '" data-act="translate" data-sid="' + esc(s.id) + '"' +
      ' role="button" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '" title="点一下看中文翻译">' +
      '<div class="sent-main"><span class="sid">' + esc(s.id) + '</span>' +
      '<span class="sent-text">' + esc(s.text) + '</span>' + (open ? '' : '<span class="tr-hint">中译</span>') + '</div>' + pane + '</div>';
  }

  function renderAnatomy(st) {
    var el = $('anatomy');
    if (!el) return;
    if (!st.paper || !st.sentences.length) {
      el.innerHTML = '<p class="placeholder">开桌以后，这里把这篇论文拆成五块，每句话都带编号。</p>';
      return;
    }
    var keepTop = 0;
    var prev = el.querySelector('.sents');
    if (prev) keepTop = prev.scrollTop;

    var typeOf = sentTypeMap(st);
    var trs = st.translations || {};
    var anyOpen = st.sentences.some(function (x) { return trs[x.id] && trs[x.id].open; });
    var sents = '<div class="sents' + (anyOpen ? ' has-open' : '') + '">' + st.sentences.map(function (s) {
      return sentHtml(st, s, typeOf, trs);
    }).join('') + '</div>';

    /* 还没拆过就直说，别把五块都写成「原文未明确写出」，那看着像 AI 什么都没生成 */
    if (!st.parts) {
      el.innerHTML = '<div class="anat"><div class="parts">' +
        '<p class="placeholder">这篇论文还没拆。回到「选人上桌」点「开圆桌」，AI 会把问题、方法、证据、结论、局限五块填在这里。</p>' +
        '</div>' + sents + '</div>';
      restoreSents(el, keepTop);
      return;
    }

    var parts = st.parts || {};
    var gists = st.gists || {};
    var left = '<div class="parts">' + P.PART_KEYS.map(function (k) {
      var ids = parts[k] || [];
      var body = ids.length
        ? ids.map(citeChip).join('')
        : '<span class="none">原文未明确写出</span>';
      return '<div class="part t-' + k + '"><h4>' + esc(P.PART_LABEL[k]) + '</h4>' +
        (gists[k] ? '<div class="gist">' + esc(gists[k]) + '</div>' : '') +
        '<div>' + body + '</div></div>';
    }).join('') + '</div>';

    var head = '<div class="anat-head">' +
      (st.paperType ? '<b>识别类型：</b>' + esc(st.paperType) + (st.typeReason ? '（' + esc(st.typeReason) + '）' : '') + '　' : '') +
      sourceTag() +
      '</div>';
    el.innerHTML = head + '<div class="anat">' + left +
      '<div class="sents-wrap">' + sentLegend(st, typeOf) + sents + '</div></div>';
    restoreSents(el, keepTop);
  }

  function restoreSents(el, top) {
    var ns = el.querySelector('.sents');
    if (ns && top) ns.scrollTop = top;
  }

  /* ---------- 发言卡 ---------- */

  function replyBlock(r) {
    var head = '';
    if (r.kind === 'ask' && r.question) head = '<div class="note-line">你问：' + esc(r.question) + '</div>';
    if (r.kind === 'disagree') head = '<div class="note-line">你不同意' + (r.question ? '，理由：' + esc(r.question) : '') + '</div>';
    if (r.kind === 'supplement') head = '<div class="note-line">替这场争论补一句</div>';
    if (r.kind === 'support') head = '<div class="note-line">你点了同意</div>';
    return '<div class="reply">' + head +
      '<div class="kv"><span class="v">' + esc(r.answer) + '</span>' + specTag(r.speculative) + sourceTag(r.source) + '</div>' +
      quoteLines(r.quotes) +
      (r.notes || []).map(function (n) { return '<div class="note-line">' + esc(n) + '</div>'; }).join('') +
      '</div>';
  }

  function renderCards(st) {
    var el = $('cards');
    if (!el) return;
    if (!st.cards.length) {
      el.innerHTML = '<p class="placeholder">四张卡还没写出来。</p>';
      return;
    }
    var html = '<div class="cards">' + st.cards.map(function (c) {
      var role = P.roleById(c.roleId);
      if (!role) return '';
      var g = group(role);
      var replies = (st.replies || []).filter(function (r) { return r.roleId === c.roleId; });
      var blocks = cardBlocks(c).map(function (b) {
        return '<div class="blk"><h5>' + esc(b.label) + '</h5><p>' + esc(b.text) + '</p></div>';
      }).join('');
      return '<article class="card" style="--clan:' + g.deep + ';--clan-pale:' + g.pale + '">' +
        '<div class="card-head">' +
        '<div class="ch-top"><span class="ch-who">' + LR.avatars.svg(role.id, 'ava-card') +
        '<span class="ch-name">' + esc(role.name) + '（' + esc(role.animal) + '）</span></span>' + sourceTag(c.source) + '</div>' +
        '<div class="ch-sub">' + esc(role.group_name) + ' · ' + esc(P.STANCE[role.g]) + ' · ' + esc(role.tag) + '</div>' +
        (c.focus ? '<div class="ch-focus">这轮切口：' + esc(c.focus) + '</div>' : '') +
        '</div>' +
        '<div class="card-body">' +
        '<div class="lens-row"><span class="lens-badge">读法 · ' + esc(c.lens || '') + '</span>' +
        (c.lensAsk ? '<span class="lens-ask">' + esc(c.lensAsk) + '</span>' : '') + specTag(c.speculative) + '</div>' +
        quoteLines(c.quotes) +
        '<p class="card-lead">' + esc(c.lead) + '</p>' +
        blocks +
        (c.notes || []).map(function (n) { return '<div class="note-line">' + esc(n) + '</div>'; }).join('') +
        replies.map(replyBlock).join('') +
        '</div>' +
        '<div class="card-foot">' +
        '<button class="btn small" data-act="ask" data-role="' + esc(role.id) + '">向 TA 举手</button>' +
        '<button class="btn small" data-act="disagree" data-role="' + esc(role.id) + '">我不同意</button>' +
        '<button class="btn small" data-act="support" data-role="' + esc(role.id) + '">同意</button>' +
        '</div></article>';
    }).join('') + '</div>';
    el.innerHTML = html;
  }

  /* ---------- 互问 ---------- */

  function renderCross(st) {
    var el = $('cross');
    if (!el) return;
    if (!st.crossQuestions.length) {
      el.innerHTML = '<p class="placeholder">四张卡齐了，它们会自己互相问一轮。</p>';
      return;
    }
    var rounds = {};
    st.crossQuestions.forEach(function (q) {
      (rounds[q.round] = rounds[q.round] || []).push(q);
    });
    var html = '';
    Object.keys(rounds).forEach(function (r) {
      html += '<div class="qa-round-title">第 ' + esc(r) + ' 轮互问</div>';
      rounds[r].forEach(function (q) {
        html += '<div class="qa">' +
          '<div class="q"><span class="who">' + esc(labelOf(q.from)) + '</span> 问 <span class="who">' + esc(labelOf(q.to)) + '</span>：' +
          esc(q.question) + '</div>' +
          '<div class="a"><span class="who">' + esc(labelOf(q.to)) + '</span> 答：' + esc(q.answer) +
          specTag(q.speculative) + sourceTag(q.source) + quoteLines(q.quotes) + '</div>' +
          '</div>';
      });
    });
    el.innerHTML = html;
  }

  function labelOf(id) {
    var r = P.roleById(id);
    return r ? r.name + '（' + r.animal + '）' : id;
  }

  /* ---------- 时间线 ---------- */

  function renderTimeline(st) {
    var fx = $('effectBox');
    var lines = LR.pipeline.effects(st);
    fx.innerHTML = lines.length
      ? '<div class="effect"><h4>你插话以后，讨论怎么变了</h4><ul>' +
        lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></div>'
      : '<div class="effect"><h4>你插话以后，讨论怎么变了</h4><p>你还没插过话。举手、点不同意或者同意，这里会记下它怎么改了下一轮。</p></div>';

    var el = $('timeline');
    if (!st.timeline.length) {
      el.innerHTML = '<p class="placeholder">开桌以后，这里按先后记下每一步。</p>';
      return;
    }
    el.innerHTML = '<ul class="tl">' + st.timeline.slice(-60).map(function (e) {
      return '<li class="' + (e.user ? 'user' : '') + '"><span class="tl-who">' + esc(e.who) + '</span>' +
        '<span class="tl-title">' + esc(e.title) + '</span>' +
        '<span class="tl-time">' + U.clock(e.t) + '</span>' +
        (e.text ? '<div class="tl-text">' + esc(e.text) + '</div>' : '') + '</li>';
    }).join('') + '</ul>';
  }

  /* ---------- 对照：换组人格与单读 ---------- */

  function emphasis(cards, parts) {
    if (!parts) return '';
    var count = {};
    P.PART_KEYS.forEach(function (k) { count[k] = 0; });
    cards.forEach(function (c) {
      (c.quotes || []).forEach(function (q) {
        P.PART_KEYS.forEach(function (k) {
          if ((parts[k] || []).indexOf(q.id) >= 0) count[k]++;
        });
      });
    });
    var best = '', bestN = 0;
    P.PART_KEYS.forEach(function (k) { if (count[k] > bestN) { bestN = count[k]; best = k; } });
    return bestN ? P.PART_LABEL[best] : '';
  }

  function roundBox(title, cards, parts, source) {
    if (!cards || !cards.length) return '';
    return '<div class="cmp-box"><h4>' + esc(title) + ' ' + sourceTag(source) + '</h4>' +
      cards.map(function (c) {
        var role = P.roleById(c.roleId);
        var g = role ? group(role) : { deep: '#999' };
        return '<div class="cmp-item" style="border-left-color:' + g.deep + '"><b>' + esc(labelOf(c.roleId)) + '</b>' +
          (c.lens ? '〔' + esc(c.lens) + '〕' : '') + '：' + esc(shortText(c.lead, 92)) + '</div>';
      }).join('') +
      (emphasis(cards, parts) ? '<div class="diff-note">这一组把引用集中在「' + esc(emphasis(cards, parts)) + '」这一部分。</div>' : '') +
      '</div>';
  }

  function renderCompare(st) {
    var el = $('compare');
    if (!el) return;
    var html = '';
    var prev = st.previousRounds.length ? st.previousRounds[st.previousRounds.length - 1] : null;
    if (prev) {
      html += '<div class="cmp-grid">' +
        roundBox('上一组：' + prev.seats.map(labelOf).join('、'), prev.cards, st.parts, prev.source) +
        roundBox('当前组：' + st.seats.map(labelOf).join('、'), st.cards, st.parts, 'live') +
        '</div>';
    } else if (st.cards.length) {
      html += '<div class="cmp-grid">' + roundBox('当前组：' + st.seats.map(labelOf).join('、'), st.cards, st.parts, st.cards[0].source) + '</div>';
    }

    if (st.single) {
      html += '<div class="cmp-box" style="margin-top:14px"><h4>单读模式：平均口径摘要 ' + sourceTag(st.single.source) + '</h4>' +
        '<p>' + esc(st.single.summary) + '</p>' +
        (st.single.keyPoints.length ? '<ul>' + st.single.keyPoints.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul>' : '') +
        (st.single.takeaway ? '<p><b>一句话结论：</b>' + esc(st.single.takeaway) + '</p>' : '') +
        (st.single.notes || []).map(function (n) { return '<div class="note-line">' + esc(n) + '</div>'; }).join('') +
        '<div class="diff-note">同一篇论文：四族圆桌给出四种立场和行动，单读只给一份抹平了立场的总结。</div>' +
        '</div>';
    }

    if (!html) {
      html = '<p class="placeholder">开过桌再来。这里能看到单读和换人的结果，两次并排放着。</p>';
    }
    el.innerHTML = html;
  }

  /* ---------- 收获卡 ---------- */

  function renderHarvest(st) {
    var el = $('harvest');
    if (!el) return;
    var h = st.harvestCard;
    if (!h) {
      el.innerHTML = '<p class="placeholder">收桌以后，这里出一张《阅读收获卡》。</p>';
      return;
    }
    var cardsHtml = st.cards.map(function (c) {
      var role = P.roleById(c.roleId);
      var g = role ? group(role) : { deep: '#999' };
      var chips = cardBlocks(c).map(function (b) {
        return '<span class="h-chip"><b>' + esc(b.label) + '</b>' + esc(b.brief || '') + '</span>';
      }).join('');
      return '<div class="h-card" style="--clan:' + g.deep + '">' +
        '<div class="h-card-head"><b>' + esc(labelOf(c.roleId)) + '</b>' +
        '<span class="h-lens">' + esc(c.lens || '') + '</span>' +
        (c.speculative ? ' <span class="tag spec">含推测</span>' : '') + '</div>' +
        '<p class="h-lead">' + esc(c.lead) + '</p>' +
        '<div class="h-chips">' + chips + '</div>' +
        '</div>';
    }).join('');
    var html = '<div class="harvest"><h3>《阅读收获卡》</h3>' +
      '<div class="h-meta">' + esc(st.paper ? st.paper.title || '未命名论文' : '') + '　｜　' +
      esc(st.seats.map(labelOf).join('、')) + '　｜　' + esc(st.paperType || '') + '　' + sourceTag(h.source) + '</div>' +
      '<div class="h-cards">' + cardsHtml + '</div>' +
      (h.conclusion ? '<div class="h-block h-conclusion"><h4>读完这桌，这篇论文的结论是</h4><p>' + esc(h.conclusion) + '</p></div>' : '') +
      ((h.improvements && h.improvements.length) || (h.uses && h.uses.length)
        ? '<div class="h-idea-grid">' +
          (h.improvements && h.improvements.length ? '<div class="h-block h-idea"><h4>这篇可以往哪改</h4><ul>' + h.improvements.map(function (x) {
            return '<li><b>' + esc(x.title) + '</b>' + (x.by ? '（' + esc(labelOf(x.by)) + '）' : '') + '：' + esc(x.how) + '</li>';
          }).join('') + '</ul></div>' : '') +
          (h.uses && h.uses.length ? '<div class="h-block h-idea"><h4>这篇能拿来做什么</h4><ul>' + h.uses.map(function (x) {
            return '<li><b>' + esc(x.title) + '</b>' + (x.by ? '（' + esc(labelOf(x.by)) + '）' : '') + '：' + esc(x.how) + '</li>';
          }).join('') + '</ul></div>' : '') +
          '</div>' : '') +
      '<div class="h-block"><h4>延伸选题</h4><ol>' + h.topics.map(function (t) {
        return '<li><b>' + esc(t.title) + '</b>（' + esc(labelOf(t.by)) + '）：' + esc(t.why) + '</li>';
      }).join('') + '</ol></div>' +
      '<div class="h-block"><h4>开放问题</h4><ul>' + h.openQuestions.map(function (q) {
        return '<li>' + esc(q.question) + '　<span class="note-line">' + esc(q.note) + '</span></li>';
      }).join('') + '</ul></div>' +
      (h.disputes.length ? '<div class="h-block"><h4>争议</h4><ul>' + h.disputes.map(function (d) {
        return '<li>' + esc(labelOf(d.target)) + '：' + esc(d.text) + '</li>';
      }).join('') + '</ul></div>' : '');
    html += '</div>';
    el.innerHTML = html;
  }

  /* ---------- 导出 ---------- */

  function harvestMarkdown(st) {
    var h = st.harvestCard;
    if (!h) return '';
    var lines = [];
    lines.push('# 《阅读收获卡》｜' + (st.paper ? st.paper.title || '未命名论文' : ''));
    lines.push('');
    lines.push('> 圆桌：' + st.seats.map(labelOf).join('、') + '　｜　' + (st.paperType || ''));
    lines.push('');
    lines.push('## 四位的读法与核心判断');
    st.cards.forEach(function (c) {
      lines.push('');
      lines.push('### ' + labelOf(c.roleId) + '｜读法：' + (c.lens || '') + (c.speculative ? '（含推测）' : ''));
      lines.push('**核心判断**：' + c.lead);
      cardBlocks(c).forEach(function (b) {
        lines.push('- **' + b.label + '**：' + b.text);
      });
    });
    lines.push('');
    if (h.conclusion) {
      lines.push('## 读完这桌，这篇论文的结论是');
      lines.push('');
      lines.push(h.conclusion);
      lines.push('');
    }
    if (h.improvements && h.improvements.length) {
      lines.push('## 这篇可以往哪改');
      lines.push('');
      h.improvements.forEach(function (x, i) {
        lines.push((i + 1) + '. **' + x.title + '**' + (x.by ? '（' + labelOf(x.by) + '）' : '') + '：' + x.how);
      });
      lines.push('');
    }
    if (h.uses && h.uses.length) {
      lines.push('## 这篇能拿来做什么');
      lines.push('');
      h.uses.forEach(function (x, i) {
        lines.push((i + 1) + '. **' + x.title + '**' + (x.by ? '（' + labelOf(x.by) + '）' : '') + '：' + x.how);
      });
      lines.push('');
    }
    lines.push('## 延伸选题');
    lines.push('');
    h.topics.forEach(function (t, i) {
      lines.push((i + 1) + '. ' + t.title + '（' + labelOf(t.by) + '）：' + t.why);
    });
    lines.push('');
    lines.push('## 开放问题');
    lines.push('');
    h.openQuestions.forEach(function (q, i) {
      lines.push((i + 1) + '. ' + q.question + '（' + q.note + '）');
    });
    if (h.disputes.length) {
      lines.push('');
      lines.push('## 争议');
      lines.push('');
      h.disputes.forEach(function (d) { lines.push('- ' + labelOf(d.target) + '：' + d.text); });
    }
    lines.push('');
    lines.push('## 原文引用');
    lines.push('');
    var seen = {};
    st.cards.forEach(function (c) {
      (c.quotes || []).forEach(function (q) {
        if (seen[q.id]) return;
        seen[q.id] = true;
        var s = null;
        st.sentences.forEach(function (x) { if (x.id === q.id) s = x; });
        lines.push('- ' + q.id + '：' + (s ? s.text : q.text));
      });
    });
    lines.push('');
    lines.push('每条观点绑定原文；原文没说的标「推测」；不编造文献与数据。');
    return lines.join('\n');
  }

  /* ---------- 按钮状态 ---------- */

  function renderButtons(st) {
    var n = U.countChars($('paperText') ? $('paperText').value : '');
    setDisabled('btnOpen', n < 80 || st.seats.length !== 4);
    setDisabled('btnAutoSeat', n < 80);
    setDisabled('btnCross', !(st.cards.length && !st.round));
    setDisabled('btnNextRound', !(st.cards.length && st.round));
    setDisabled('btnSingle', !st.paper);
    setDisabled('btnRerun', !st.paper);
    setDisabled('btnHarvest', !st.cards.length);
    setDisabled('btnCopy', !st.harvestCard);
    setDisabled('btnExport', !st.harvestCard);
  }

  function setDisabled(id, off) {
    var el = $(id);
    if (el) el.disabled = !!off;
  }

  function renderAll(st) {
    renderMode();
    renderInput(st);
    renderSteps(st);
    renderSeats(st);
    renderPicker(st);
    renderProgress(st);
    renderAnatomy(st);
    renderCards(st);
    renderCross(st);
    renderTimeline(st);
    renderCompare(st);
    renderHarvest(st);
    renderButtons(st);
    refreshDetail();
  }

  function renderLight(st) {
    renderInput(st);
    renderButtons(st);
  }

  LR.render = {
    all: renderAll,
    light: renderLight,
    progress: renderProgress,
    stanceBar: renderStanceBar,
    samples: renderSamples,
    mode: renderMode,
    markdown: harvestMarkdown,
    setSyncInput: function (v) { syncInput = !!v; },
    goStep: goStep,
    reveal: reveal,
    stepOf: stepOf,
    pickStartStep: pickStartStep,
    toggleViewAll: function () {
      viewAll = !viewAll;
      renderSteps(LR.state.get());
      if (!viewAll) goStep(step);
    },
    openDetail: openDetail,
    closeDetail: closeDetail,
    placeDetail: placePop,
    isDetailOpen: function () { var pop = $('rolePop'); return !!(pop && !pop.hidden); }
  };
})(window.LR = window.LR || {});

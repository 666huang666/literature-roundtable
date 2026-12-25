/* 三段式流水线：拆解 → 发言卡与互问 → 交互与收桌。
   每一段都调千问生成，输出过引用校验和数字护栏。 */
(function (LR) {
  'use strict';

  var U = LR.util, P = LR.prompts, S = LR.state;

  /* 4.5 节：按论文类型配齐四族 */
  var SEAT_TABLE = {
    '实证/实验类': ['P04', 'P10', 'P14', 'P22'],
    '理论/综述类': ['P01', 'P08', 'P13', 'P24'],
    '方法/工具/算法类': ['P02', 'P07', 'P14', 'P21'],
    '跨学科/交叉研究类': ['P06', 'P10', 'P13', 'P19'],
    '默认/未识别': ['P01', 'P07', 'P14', 'P22']
  };

  function roleLabelOf(id) {
    var r = P.roleById(id);
    return r ? P.roleLabel(r) : id;
  }

  function cardOf(st, roleId) {
    for (var i = 0; i < st.cards.length; i++) if (st.cards[i].roleId === roleId) return st.cards[i];
    return null;
  }

  function clip(s, n) {
    var t = String(s == null ? '' : s).trim();
    return t.length > n ? t.slice(0, n) + '…' : t;
  }

  /* ---------- 状态整理 ---------- */

  function setPaper(paper) {
    var sp = U.splitSentences(paper.text);
    S.set({
      paper: paper,
      sentences: sp.sentences,
      truncated: sp.truncated,
      parts: null,
      gists: null,
      paperType: '',
      typeReason: '',
      analysisSource: '',
      cards: [],
      crossQuestions: [],
      replies: [],
      harvestCard: null,
      single: null,
      userActions: [],
      timeline: [],
      previousRounds: [],
      round: 0,
      translations: {},
      mode: 'roundtable'
    });
    return sp;
  }

  function snapshotRound(st) {
    return {
      id: U.uid('round'),
      t: Date.now(),
      seats: st.seats.slice(),
      paperType: st.paperType,
      cards: st.cards.slice(),
      crossQuestions: st.crossQuestions.slice(),
      harvestCard: st.harvestCard,
      source: st.cards.length ? st.cards[0].source : ''
    };
  }

  function applySeats(seats, reason) {
    var st = S.get();
    var want = seats.slice().sort().join(',');
    var have = st.seats.slice().sort().join(',');
    if (want === have) {
      if (reason && reason !== st.seatReason) S.set({ seatReason: reason });
      return;
    }
    var patch = {
      seats: seats.slice(),
      seatReason: reason || '',
      cards: [],
      crossQuestions: [],
      replies: [],
      harvestCard: null,
      round: 0,
      userActions: []
    };
    if (st.cards.length) patch.previousRounds = st.previousRounds.concat([snapshotRound(st)]).slice(-3);
    S.set(patch);
  }

  function clearRound(archive) {
    var st = S.get();
    var patch = { cards: [], crossQuestions: [], replies: [], harvestCard: null, round: 0, userActions: [], mode: 'roundtable' };
    if (archive && st.cards.length) patch.previousRounds = st.previousRounds.concat([snapshotRound(st)]).slice(-3);
    S.set(patch);
  }

  /* ---------- 校验与降级 ---------- */

  function normalizeParts(raw, map) {
    var parts = {}, gists = {};
    P.PART_KEYS.forEach(function (k) {
      var ids = (raw.parts && Array.isArray(raw.parts[k])) ? raw.parts[k] : [];
      var out = [];
      ids.forEach(function (x) {
        var id = String(x).trim().toUpperCase();
        if (map[id] && out.indexOf(id) < 0) out.push(id);
      });
      parts[k] = out.slice(0, 6);
      var g = raw.gists ? String(raw.gists[k] || '').trim() : '';
      gists[k] = g || (parts[k].length ? '' : '原文未明确写出');
    });
    return { parts: parts, gists: gists };
  }

  function guardTexts(list, original) {
    var bad = [];
    list.forEach(function (t) {
      U.guardNumbers(t, original).forEach(function (x) { if (bad.indexOf(x) < 0) bad.push(x); });
    });
    return bad;
  }

  function normalizeCard(raw, roleId, map, original, source, focus) {
    var role = P.roleById(roleId);
    var tpl = P.cardShape(role);
    var v = U.verifyQuotes(raw.quotes || raw.quote_ids || [], map);
    var lead = String(raw.lead || '').trim() || '（模型没写核心判断）';
    var rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
    var missing = 0;
    /* 块名和顺序以该角色的读法模板为准：模型按名字回填，没写就顺位补，缺了就明说 */
    var blocks = tpl.blocks.map(function (b, i) {
      var hit = null;
      for (var j = 0; j < rawBlocks.length; j++) {
        var rb = rawBlocks[j];
        if (rb && String(rb.label || '').replace(/\s+/g, '') === b.label.replace(/\s+/g, '')) { hit = rb; break; }
      }
      if (!hit) hit = rawBlocks[i] || null;
      var text = hit ? String(hit.text || '').trim() : '';
      if (!text) { missing++; text = '（这一块模型没写）'; }
      var brief = clip(String((hit && hit.brief) || '').trim(), 16) || clip(text, 12);
      return { key: b.key, label: b.label, text: text, brief: brief };
    });
    var notes = [];
    var speculative = !!raw.speculative;
    if (!v.quotes.length) { speculative = true; notes.push('引用没通过校验，已降级为推测'); }
    if (v.dropped.length) notes.push('撤掉 ' + v.dropped.length + ' 条对不上的引用');
    var texts = [lead].concat(blocks.map(function (b) { return b.text; }), blocks.map(function (b) { return b.brief; }));
    var bad = guardTexts(texts, original);
    if (bad.length) { speculative = true; notes.push('数字 ' + bad.join('、') + ' 在原文里找不到，已标推测'); }
    if (missing) notes.push('有 ' + missing + ' 块模型没写全');
    return {
      roleId: roleId, lens: tpl.lens, lensAsk: tpl.ask, lead: lead, blocks: blocks, quotes: v.quotes,
      speculative: speculative, notes: notes, focus: focus || '', source: source
    };
  }

  /* 点句子看中文翻译：英文译中文，中文换白话；结果存进 state.translations，收起/展开不再重调模型 */
  async function translate(sid) {
    var st = S.get();
    var sent = null;
    st.sentences.forEach(function (x) { if (x.id === sid) sent = x; });
    if (!sent) throw new Error('原文里没有这一句');
    function patch(entry) {
      var cur = S.get();
      var next = {};
      for (var k in (cur.translations || {})) next[k] = cur.translations[k];
      next[sid] = entry;
      S.set({ translations: next });
    }
    var old = (st.translations || {})[sid];
    if (old && old.text && old.open && !old.error) return old;
    patch({ text: old ? old.text : '', open: true, loading: true, source: 'live' });
    try {
      var pt = P.translateSentence(S.get(), sent);
      var raw = await LR.ai.ask({ system: pt.system, user: pt.user, task: 'AI 正在翻译 ' + sid, temperature: 0.2 });
      var zh = String(raw.zh || raw.translation || raw.text || '').trim();
      if (!zh) throw new Error('模型没返回译文');
      var entry = { text: zh, open: true, loading: false, source: 'live' };
      patch(entry);
      return entry;
    } catch (e) {
      patch({ text: old ? old.text : '', open: true, loading: false, error: (e && e.message) || String(e), source: 'live' });
      throw e;
    }
  }

  function sanitizeAnswer(raw, map, original, source) {
    var v = U.verifyQuotes(raw.quotes || raw.quote_ids || [], map);
    var answer = String(raw.answer || '').trim() || '（模型没写内容）';
    var speculative = !!raw.speculative;
    var notes = [];
    if (!v.quotes.length) { speculative = true; notes.push('引用没通过校验，已降级为推测'); }
    var bad = guardTexts([answer], original);
    if (bad.length) { speculative = true; notes.push('数字 ' + bad.join('、') + ' 在原文里找不到，已标推测'); }
    return {
      answer: answer, quotes: v.quotes, speculative: speculative, notes: notes,
      stance: raw.stance ? String(raw.stance) : '', source: source
    };
  }

  function normalizeSingle(raw, original) {
    var summary = String(raw.summary || '').trim() || '（模型没写摘要）';
    var keyPoints = Array.isArray(raw.key_points || raw.keyPoints)
      ? (raw.key_points || raw.keyPoints).map(function (t) { return String(t).trim(); }).filter(Boolean).slice(0, 4)
      : [];
    var takeaway = String(raw.takeaway || '').trim();
    var bad = guardTexts([summary, takeaway].concat(keyPoints), original);
    return {
      summary: summary, keyPoints: keyPoints, takeaway: takeaway,
      notes: bad.length ? ['数字 ' + bad.join('、') + ' 在原文里找不到'] : [],
      source: 'live'
    };
  }

  function disputesFromActions(st) {
    return (st.userActions || []).filter(function (a) { return a.type === 'disagree'; }).map(function (a) {
      var card = cardOf(st, a.target);
      return {
        target: a.target,
        text: '你反对了「' + clip(card ? card.lead : '', 26) + '」' + (a.reason ? '，理由：' + clip(a.reason, 30) : '')
      };
    });
  }

  function normIdeas(list, seats) {
    return (Array.isArray(list) ? list : []).slice(0, 3).map(function (x) {
      return {
        title: String(x && x.title || '').trim(),
        how: String(x && x.how || '').trim(),
        by: String(x && x.by || '').trim().toUpperCase()
      };
    }).filter(function (x) { return x.title || x.how; }).map(function (x, i) {
      if (seats.indexOf(x.by) < 0) x.by = seats[i % seats.length] || '';
      return x;
    });
  }

  function normalizeHarvest(raw, st, source) {
    var seats = st.seats;
    var topics = (raw.topics || []).slice(0, 3).map(function (t) {
      return {
        title: String(t.title || '').trim(),
        by: String(t.by || '').trim().toUpperCase(),
        why: String(t.why || '').trim()
      };
    }).filter(function (t) { return t.title; });
    var used = [];
    topics.forEach(function (t, i) {
      if (seats.indexOf(t.by) < 0 || used.indexOf(t.by) >= 0) {
        t.by = seats.filter(function (id) { return used.indexOf(id) < 0; })[0] || seats[i % seats.length];
      }
      used.push(t.by);
    });
    var open = (raw.open_questions || raw.openQuestions || []).slice(0, 2).map(function (q) {
      return { question: String(q.question || '').trim(), note: String(q.note || '').trim() };
    }).filter(function (q) { return q.question; });
    var disputes = (raw.disputes || []).map(function (d) {
      return { target: String(d.target || '').trim().toUpperCase(), text: String(d.text || '').trim() };
    }).filter(function (d) { return d.text && seats.indexOf(d.target) >= 0; });
    disputesFromActions(st).forEach(function (d) {
      var dup = disputes.some(function (x) { return x.target === d.target && x.text === d.text; });
      if (!dup) disputes.push(d);
    });
    return {
      conclusion: String(raw.conclusion || '').trim(),
      improvements: normIdeas(raw.improvements, seats),
      uses: normIdeas(raw.uses, seats),
      topics: topics, openQuestions: open, disputes: disputes, source: source
    };
  }

  /* ---------- 你的操作如何改变讨论 ---------- */

  function orderFromActions(st) {
    var seats = st.seats.slice();
    var priority = [];
    (st.userActions || []).slice().reverse().forEach(function (a) {
      if (seats.indexOf(a.target) >= 0 && priority.indexOf(a.target) < 0) priority.push(a.target);
    });
    return priority.concat(seats.filter(function (id) { return priority.indexOf(id) < 0; }));
  }

  function effects(st) {
    var out = [];
    (st.userActions || []).forEach(function (a) {
      var label = roleLabelOf(a.target);
      if (a.type === 'disagree') out.push('你反对了' + label + '，' + label + '已回应并请另一位补充；收获卡会记下这条争议。');
      else if (a.type === 'ask') out.push('你向' + label + '举手，' + label + '结合原文作了答；下一轮' + label + '先开口。');
      else if (a.type === 'support') out.push('你附议了' + label + '，下一轮' + label + '的判断保留在观点对照表里。');
    });
    var mine = (st.userActions || []).filter(function (a) { return a.type === 'disagree'; }).length;
    if (mine) out.push('收获卡里记下了你提出的 ' + mine + ' 条争议。');
    return out;
  }

  /* ---------- Step A · 类型判断与结构拆解 ---------- */

  async function detectType() {
    var st = S.get();
    if (!st.paper) throw new Error('先粘贴论文，或者点右上角的示例论文');
    var pt = P.typeDetect(st);
    var r = await LR.ai.ask({ system: pt.system, user: pt.user, task: 'AI 正在完成：判断论文类型' });
    var type = P.PAPER_TYPES.indexOf(r.paper_type) >= 0 ? r.paper_type : '默认/未识别';
    return { paperType: type, typeReason: clip(r.type_reason, 60), source: 'live' };
  }

  function seatReasonText(type, typeReason, seats) {
    var names = seats.map(roleLabelOf).join('、');
    return '识别为「' + type + '」（' + typeReason + '）。按类型配齐四族：' + names +
      '，分别站在查证据、看能不能做、谁会在意、怎么落地四个立场。';
  }

  async function autoSeat() {
    var d = await detectType();
    var seats = (SEAT_TABLE[d.paperType] || SEAT_TABLE['默认/未识别']).slice();
    var reason = seatReasonText(d.paperType, d.typeReason, seats);
    applySeats(seats, reason);
    S.set({ paperType: d.paperType, typeReason: d.typeReason });
    S.pushTimeline({ who: '系统', title: '一键组局', text: reason });
    return { seats: seats, paperType: d.paperType, typeReason: d.typeReason, source: d.source };
  }

  /* ---------- Step B · 发言卡与互问 ---------- */

  function ensureReady() {
    var st = S.get();
    if (!st.paper || !st.sentences.length) throw new Error('先粘贴论文，或者点右上角的示例论文');
    if (st.seats.length !== 4) throw new Error('席位要坐满 4 只小动物才能开圆桌');
  }

  /* 圆桌分工：一个人一个切口、一份依据句，后面的发言卡各写各的着眼点 */
  async function planSeats(st, map) {
    var pp = P.seatPlan(st);
    try {
      var raw = await LR.ai.ask({ system: pp.system, user: pp.user, task: 'AI 正在完成：给四位分工', temperature: 0.6 });
      var out = {};
      (Array.isArray(raw.plan) ? raw.plan : []).forEach(function (x) {
        if (!x) return;
        var rid = String(x.role || x.role_id || x.id || '').trim().toUpperCase();
        if (st.seats.indexOf(rid) < 0 || out[rid]) return;
        var focus = clip(String(x.focus || '').trim(), 46);
        if (!focus) return;
        var ids = (Array.isArray(x.quote_ids) ? x.quote_ids : (Array.isArray(x.quotes) ? x.quotes : [])).map(function (q) {
          return String(q && q.id ? q.id : q).trim().toUpperCase();
        }).filter(function (id, i, arr) { return map[id] && arr.indexOf(id) === i; }).slice(0, 3);
        out[rid] = { focus: focus, quoteIds: ids };
      });
      return st.seats.every(function (id) { return out[id]; }) ? out : null;
    } catch (e) {
      return null; /* 分工没成不影响开桌，发言卡照样生成 */
    }
  }

  async function runRound() {
    var st = S.get();
    var map = U.sentenceMap(st.sentences);

    var pa = P.analyze(st);
    var ar = await LR.ai.ask({ system: pa.system, user: pa.user, task: 'AI 正在完成：论文拆解', temperature: 0.3 });
    var np = normalizeParts(ar, map);
    var type = P.PAPER_TYPES.indexOf(ar.paper_type) >= 0 ? ar.paper_type : (st.paperType || '默认/未识别');
    S.set({
      parts: np.parts, gists: np.gists, paperType: type,
      typeReason: clip(ar.type_reason || st.typeReason || '', 60), analysisSource: 'live'
    });
    S.pushTimeline({ who: '系统', title: '结构拆解', text: 'AI 拆出五部分，原文共 ' + st.sentences.length + ' 句编号' });

    st = S.get();
    var plan = await planSeats(st, map);
    if (plan) {
      S.set({ seatPlan: plan });
      S.pushTimeline({
        who: '系统', title: '圆桌分工',
        text: st.seats.map(function (id) { return roleLabelOf(id) + '：' + plan[id].focus; }).join('；')
      });
    }
    var lcards = await Promise.all(st.seats.map(function (id) {
      var role = P.roleById(id);
      var pc = P.card(S.get(), role, plan);
      return LR.ai.ask({
        system: pc.system, user: pc.user, temperature: 0.85,
        task: 'AI 正在完成：生成发言卡（' + role.name + '）'
      }).then(function (raw) {
        return normalizeCard(raw, id, map, st.paper.text, 'live', plan && plan[id] ? plan[id].focus : '');
      });
    }));
    S.set({ cards: lcards });
    lcards.forEach(function (c) {
      S.pushTimeline({ who: roleLabelOf(c.roleId), title: '交出发言卡', text: c.lens + '：' + c.lead });
    });
    await runCross();
  }

  async function openRoundtable() {
    ensureReady();
    clearRound(true);
    await runRound();
  }

  function commitCross(qa, round) {
    var st = S.get();
    S.set({ crossQuestions: st.crossQuestions.concat(qa), round: round });
    qa.forEach(function (q) {
      S.pushTimeline({ who: roleLabelOf(q.to), title: '回应 ' + roleLabelOf(q.from), text: q.answer });
    });
  }

  async function runCross() {
    var st = S.get();
    if (!st.cards.length) throw new Error('先让四只小动物交出发言卡');
    var round = (st.round || 0) + 1;
    var map = U.sentenceMap(st.sentences);

    var order = orderFromActions(st);
    var asks = await Promise.all(order.map(function (id) {
      var role = P.roleById(id);
      var pq = P.askQuestion(S.get(), role, round);
      return LR.ai.ask({
        system: pq.system, user: pq.user, temperature: 0.85,
        task: 'AI 正在完成：互问（第 ' + round + ' 轮）'
      }).then(function (raw) {
        var to = String(raw.to || '').trim().toUpperCase();
        if (st.seats.indexOf(to) < 0 || to === id) {
          to = st.seats[(st.seats.indexOf(id) + 1) % st.seats.length];
        }
        return { from: id, to: to, question: String(raw.question || '').trim() || '（模型没写问题）' };
      });
    }));
    asks.forEach(function (q) {
      S.pushTimeline({ who: roleLabelOf(q.from), title: '问 ' + roleLabelOf(q.to), text: q.question });
    });

    var answers = await Promise.all(asks.map(function (q) {
      var target = P.roleById(q.to), asker = P.roleById(q.from);
      var pa = P.answerQuestion(S.get(), target, asker, q.question);
      return LR.ai.ask({ system: pa.system, user: pa.user, task: 'AI 正在完成：回应追问', temperature: 0.8 })
        .then(function (raw) {
          var s = sanitizeAnswer(raw, map, st.paper.text, 'live');
          return {
            round: round, from: q.from, to: q.to, question: q.question, answer: s.answer,
            quotes: s.quotes, speculative: s.speculative, notes: s.notes, source: 'live'
          };
        });
    }));
    commitCross(answers, round);
  }

  function nextRound() { return runCross(); }

  /* ---------- Step C · 你的干预 ---------- */

  function pushReply(reply) {
    var st = S.get();
    S.set({ replies: (st.replies || []).concat([reply]) });
    S.pushTimeline({ who: roleLabelOf(reply.roleId), title: reply.title, text: reply.answer });
  }

  async function ask(roleId, question) {
    var st = S.get();
    var role = P.roleById(roleId);
    if (!role) throw new Error('席位上没有这个角色');
    var q = String(question || '').trim();
    if (!q) throw new Error('先写下你要问的问题');
    S.pushAction({ type: 'ask', target: roleId, text: q });
    S.pushTimeline({ who: '你', title: '向 ' + P.roleLabel(role) + ' 举手', text: q, user: true });

    var map = U.sentenceMap(st.sentences);
    var pa = P.handRaise(S.get(), role, q);
    var raw = await LR.ai.ask({ system: pa.system, user: pa.user, task: 'AI 正在完成：回应你的提问', temperature: 0.8 });
    var reply = sanitizeAnswer(raw, map, st.paper.text, 'live');
    pushReply({
      id: U.uid('rp'), t: Date.now(), kind: 'ask', roleId: roleId, title: '回答你的提问',
      question: q, answer: reply.answer, quotes: reply.quotes, speculative: reply.speculative,
      notes: reply.notes, source: reply.source
    });
    return reply;
  }

  async function disagree(roleId, reason) {
    var st = S.get();
    var role = P.roleById(roleId);
    var card = cardOf(st, roleId);
    if (!role || !card) throw new Error('席位上没有这个角色');
    var why = String(reason || '').trim();

    S.pushAction({ type: 'disagree', target: roleId, text: clip(card.lead, 40), reason: why });
    S.pushTimeline({
      who: '你', title: '不同意 ' + P.roleLabel(role),
      text: why || '（没写理由）', user: true
    });

    var map = U.sentenceMap(st.sentences);
    var pd = P.disagree(S.get(), role, card, why);
    var raw = await LR.ai.ask({ system: pd.system, user: pd.user, task: 'AI 正在完成：回应你的反对', temperature: 0.8 });
    var main = sanitizeAnswer(raw, map, st.paper.text, 'live');
    pushReply({
      id: U.uid('rp'), t: Date.now(), kind: 'disagree', roleId: roleId, title: '回应你的反对',
      question: why, answer: main.answer, quotes: main.quotes, speculative: main.speculative,
      notes: main.notes, stance: main.stance, source: main.source
    });

    var otherId = orderFromActions(S.get()).filter(function (id) { return id !== roleId; })[0];
    var other = P.roleById(otherId);
    var ps = P.supplement(S.get(), other, role, card, why);
    var raw2 = await LR.ai.ask({ system: ps.system, user: ps.user, task: 'AI 正在完成：其他角色补充', temperature: 0.8 });
    var sup = sanitizeAnswer(raw2, map, st.paper.text, 'live');
    pushReply({
      id: U.uid('rp'), t: Date.now(), kind: 'supplement', roleId: otherId, title: '替这场争论补一句',
      question: '', answer: sup.answer, quotes: sup.quotes, speculative: sup.speculative,
      notes: sup.notes, source: sup.source
    });
    return { main: main, supplement: sup, otherId: otherId };
  }

  async function support(roleId) {
    var st = S.get();
    var role = P.roleById(roleId);
    var card = cardOf(st, roleId);
    if (!role || !card) throw new Error('席位上没有这个角色');

    S.pushAction({ type: 'support', target: roleId, text: clip(card.lead, 40) });
    S.pushTimeline({ who: '你', title: '同意 ' + P.roleLabel(role), text: clip(card.lead, 40), user: true });

    var map = U.sentenceMap(st.sentences);
    var ps = P.support(S.get(), role, card);
    var raw = await LR.ai.ask({ system: ps.system, user: ps.user, task: 'AI 正在完成：回应你的附议', temperature: 0.8 });
    var reply = sanitizeAnswer(raw, map, st.paper.text, 'live');
    pushReply({
      id: U.uid('rp'), t: Date.now(), kind: 'support', roleId: roleId, title: '回应你的同意',
      question: '', answer: reply.answer, quotes: reply.quotes, speculative: reply.speculative,
      notes: reply.notes, source: reply.source
    });
    return reply;
  }

  /* ---------- 对照：单读模式与换组人格 ---------- */

  async function singleRead() {
    var st = S.get();
    if (!st.paper) throw new Error('先粘贴论文，或者点右上角的示例论文');
    var ps = P.singleRead(st);
    var raw = await LR.ai.ask({ system: ps.system, user: ps.user, task: 'AI 正在完成：单读摘要', temperature: 0.5 });
    var single = normalizeSingle(raw, st.paper.text);
    S.set({ single: single, mode: 'single' });
    S.pushTimeline({ who: '系统', title: '单读模式', text: '同一篇论文出一份不带立场的平均口径摘要，留作对照' });
    return single;
  }

  function nextSeats(st) {
    var table = SEAT_TABLE[st.paperType] || SEAT_TABLE['默认/未识别'];
    var roles = LR.PERSONA_DATA.roles;
    var seats = [0, 1, 2, 3].map(function (g) {
      var pref = table[g];
      if (st.seats.indexOf(pref) < 0) return pref;
      for (var i = 0; i < roles.length; i++) {
        if (roles[i].g === g && st.seats.indexOf(roles[i].id) < 0) return roles[i].id;
      }
      return pref;
    });
    return { seats: seats, reason: '换组：同一篇论文换四位重读，重点跟着立场变。' };
  }

  async function rerun() {
    var st = S.get();
    if (!st.paper) throw new Error('先粘贴论文，或者点右上角的示例论文');
    var next = nextSeats(st);
    applySeats(next.seats, next.reason);
    S.pushTimeline({ who: '系统', title: '换一组人格', text: next.seats.map(roleLabelOf).join('、') });
    await runRound();
  }

  /* ---------- 收桌 ---------- */

  async function harvest() {
    var st = S.get();
    if (!st.cards.length) throw new Error('先开圆桌，出了发言卡再收桌');
    var ph = P.harvest(st);
    var raw = await LR.ai.ask({ system: ph.system, user: ph.user, task: 'AI 正在完成：整理收获卡', temperature: 0.65 });
    var card = normalizeHarvest(raw, st, 'live');
    S.set({ harvestCard: card });
    S.pushTimeline({
      who: '系统', title: '收桌',
      text: '整理出《阅读收获卡》：' + card.topics.length + ' 个延伸选题、' +
        card.openQuestions.length + ' 个开放问题、' + card.disputes.length + ' 条争议'
    });
    return card;
  }

  LR.pipeline = {
    SEAT_TABLE: SEAT_TABLE,
    setPaper: setPaper,
    applySeats: applySeats,
    clearRound: clearRound,
    detectType: detectType,
    autoSeat: autoSeat,
    openRoundtable: openRoundtable,
    runCross: runCross,
    nextRound: nextRound,
    ask: ask,
    disagree: disagree,
    support: support,
    singleRead: singleRead,
    translate: translate,
    rerun: rerun,
    harvest: harvest,
    effects: effects,
    orderFromActions: orderFromActions
  };
})(window.LR = window.LR || {});

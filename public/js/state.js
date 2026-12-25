/* 会话状态：论文、编号句、五部分、席位、发言卡、互问、时间线、用户操作、收获卡。
   每次变更都写进 localStorage，刷新页面不丢。 */
(function (LR) {
  'use strict';

  var LS_KEY = 'lr-session-v1';
  var VERSION = 2;
  var listeners = [];
  var data = blank();

  function blank() {
    return {
      v: VERSION,
      paper: null,              /* {id, title, text} */
      sentences: [],            /* [{id, text, para}] */
      truncated: false,
      paperType: '',
      typeReason: '',
      parts: null,              /* {question:[], method:[], evidence:[], conclusion:[], limitation:[]} */
      gists: null,
      seats: [],
      seatReason: '',
      cards: [],                /* [{roleId, lens, lead, blocks:[{key,label,text,brief}], quotes, speculative, notes, focus, source}] */
      translations: {},         /* 点句子看中文翻译：{S1: {text, open, loading, error, source}} */
      crossQuestions: [],       /* [{round, from, to, question, answer, quotes, speculative, source}] */
      replies: [],              /* [{id, t, kind, roleId, title, question, answer, quotes, speculative, notes, source}] */
      timeline: [],             /* [{id, t, who, title, text, user}] */
      userActions: [],          /* [{id, t, type, target, text, reason}] */
      mode: 'roundtable',       /* roundtable | single */
      single: null,             /* {summary, keyPoints, takeaway, source} */
      harvestCard: null,        /* {topics, openQuestions, disputes, source} */
      previousRounds: [],       /* 换组人格后留下的上一轮结果 */
      round: 0,
      analysisSource: ''
    };
  }

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](data); } catch (e) { /* 单个监听器出错不影响其他 */ }
    }
  }

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(data)); } catch (e) { /* 隐私模式下可能写不进去 */ }
  }

  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return false;
      var d = JSON.parse(raw);
      if (!d || d.v !== VERSION) return false;
      var base = blank();
      for (var k in base) if (!(k in d)) d[k] = base[k];
      data = d;
      return true;
    } catch (e) { return false; }
  }

  function reset() {
    data = blank();
    save();
    emit();
  }

  function set(patch) {
    for (var k in patch) data[k] = patch[k];
    save();
    emit();
  }

  function get() { return data; }

  function on(fn) { listeners.push(fn); }

  function pushTimeline(entry) {
    var e = {
      id: LR.util.uid('tl'),
      t: Date.now(),
      who: entry.who || '系统',
      title: entry.title || '',
      text: entry.text || '',
      user: !!entry.user
    };
    data.timeline.push(e);
    save();
    emit();
    return e;
  }

  function pushAction(action) {
    var a = {
      id: LR.util.uid('act'),
      t: Date.now(),
      type: action.type,          /* ask | disagree | support */
      target: action.target,      /* 角色编号 */
      text: action.text || '',
      reason: action.reason || ''
    };
    data.userActions.push(a);
    save();
    emit();
    return a;
  }

  LR.state = {
    LS_KEY: LS_KEY,
    blank: blank,
    get: get,
    set: set,
    save: save,
    load: load,
    reset: reset,
    on: on,
    pushTimeline: pushTimeline,
    pushAction: pushAction
  };
})(window.LR = window.LR || {});

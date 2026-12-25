/* 通用工具：文本处理、句子编号、引用校验、数字护栏、JSON 解析 */
(function (LR) {
  'use strict';

  var MAX_TEXT = 12000;
  var MAX_SENTENCES = 160;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* 比对引文时去掉空白与各类引号，避免排版差异造成的误判 */
  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/\s+/g, '')
      .replace(/["'“”‘’「」『』《》〈〉（）()【】\[\]]/g, '')
      .toLowerCase();
  }

  /* 把原文切成可引用的编号句。切分在本地完成，保证编号与原文逐字对应 */
  var LONG_SENTENCE = 600;
  var ABBR = /(^|[\s(\[])(e\.g|i\.e|vs|et al|al|fig|figs|no|nos|cf|ca|approx|dr|prof|inc|ltd|jr|sr|vol|pp|eq|eqs|ref|refs)$/i;

  /* 只在括号外按逗号、分号断开，避免把 (e.g., ...) 这类片段切碎 */
  function cutPoints(t) {
    var parts = [];
    var cur = '';
    var depth = 0;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      cur += ch;
      if (ch === '(' || ch === '（' || ch === '[') depth++;
      else if (ch === ')' || ch === '）' || ch === ']') depth = Math.max(0, depth - 1);
      else if (depth === 0 && '，,、；;'.indexOf(ch) >= 0) { parts.push(cur); cur = ''; }
    }
    if (cur) parts.push(cur);
    return parts;
  }

  function splitSentences(text) {
    var src = String(text == null ? '' : text).replace(/\r\n/g, '\n');
    var out = [];
    var buf = '';
    var para = 0;

    function push(t) {
      var v = String(t).trim();
      if (!v) return;
      out.push({ id: 'S' + (out.length + 1), text: v, para: para });
    }

    function flush() {
      var t = buf.trim();
      buf = '';
      if (!t) return;
      if (t.length <= LONG_SENTENCE) { push(t); return; }
      var pieces = cutPoints(t);
      var cur = '';
      for (var i = 0; i < pieces.length; i++) {
        if (cur && (cur + pieces[i]).length > LONG_SENTENCE) { push(cur); cur = pieces[i]; }
        else cur += pieces[i];
      }
      if (cur.trim()) push(cur);
    }

    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      var next = src[i + 1] || '';
      var prev = src[i - 1] || '';
      if (ch === '\n') { flush(); para++; continue; }
      buf += ch;
      if ('。！？'.indexOf(ch) >= 0) { flush(); continue; }
      if ('.!?'.indexOf(ch) >= 0) {
        if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue;      /* 小数点 */
        if (ch === '.' && ABBR.test(buf.slice(0, -1).slice(-16))) continue;   /* 常见缩写 */
        if (ch === '.' && /[A-Za-z]/.test(next)) continue;                    /* 域名、缩写内嵌点 */
        if (next === '' || /[\s"'”’)\]】》]/.test(next)) flush();
      }
    }
    flush();

    var truncated = false;
    if (out.length > MAX_SENTENCES) { out = out.slice(0, MAX_SENTENCES); truncated = true; }
    return { sentences: out, truncated: truncated };
  }

  function sentenceMap(sentences) {
    var m = {};
    (sentences || []).forEach(function (s) { m[s.id] = s; });
    return m;
  }

  /* 校验模型给出的引用：编号必须存在，引文必须是该句里逐字出现的片段 */
  function verifyQuotes(quotes, map) {
    var valid = [];
    var dropped = [];
    var seen = {};
    var list = Array.isArray(quotes) ? quotes : [];
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      if (!q) continue;
      var id = typeof q === 'string' ? q : (q.id || q.quote_id || q.sid || '');
      var raw = typeof q === 'string' ? '' : (q.text || q.quote || q.snippet || '');
      id = String(id).trim().toUpperCase();
      var sent = map[id];
      if (!sent) { dropped.push({ id: id || '(空)', why: '编号不存在' }); continue; }
      if (raw) {
        var a = norm(raw), b = norm(sent.text);
        if (!a || b.indexOf(a) < 0) { dropped.push({ id: id, why: '引文与原句对不上' }); continue; }
      }
      if (seen[id]) continue;
      seen[id] = true;
      valid.push({ id: id, text: sent.text, snippet: raw ? String(raw).trim() : '' });
    }
    return { quotes: valid, dropped: dropped };
  }

  /* 数字护栏：模型写出的百分比、温度、样本量等数字必须能在原文里找到 */
  function guardNumbers(text, original) {
    var body = String(text == null ? '' : text)
      .replace(/S\d+/g, ' ')
      .replace(/％/g, '%')
      .replace(/℃/g, '°C');
    var orig = norm(String(original == null ? '' : original).replace(/℃/g, '°C')).replace(/,/g, '');
    var found = {};
    var re1 = /(\d+(?:\.\d+)?)\s*(%|°C|mol|倍|p\s*[<>=]\s*0?\.\d+)/gi;
    var m;
    while ((m = re1.exec(body))) found[m[0].replace(/\s+/g, '')] = 1;
    var re2 = /(?<![\d.])\d{3,}(?![\d])/g;
    while ((m = re2.exec(body))) found[m[0]] = 1;
    var bad = [];
    Object.keys(found).forEach(function (tok) {
      if (orig.indexOf(norm(tok).replace(/,/g, '')) < 0) bad.push(tok);
    });
    return bad;
  }

  function parseJSON(str) {
    if (str == null || String(str).trim() === '') throw new Error('模型没有返回内容');
    var t = String(str).trim();
    t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    try { return JSON.parse(t); } catch (e) { /* 继续尝试截取 */ }
    var s = t.indexOf('{'), e2 = t.lastIndexOf('}');
    if (s >= 0 && e2 > s) return JSON.parse(t.slice(s, e2 + 1));
    throw new Error('模型返回的不是 JSON');
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function clock(ts) {
    var d = new Date(ts || Date.now());
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function countChars(s) { return String(s == null ? '' : s).replace(/\s/g, '').length; }

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 200);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); resolve(); } catch (e) { reject(e); } finally { ta.remove(); }
    });
  }

  LR.AIError = function (message, code) {
    this.name = 'AIError';
    this.message = message;
    this.code = code || '';
  };
  LR.AIError.prototype = Object.create(Error.prototype);

  LR.util = {
    MAX_TEXT: MAX_TEXT,
    esc: esc,
    norm: norm,
    splitSentences: splitSentences,
    sentenceMap: sentenceMap,
    verifyQuotes: verifyQuotes,
    guardNumbers: guardNumbers,
    parseJSON: parseJSON,
    clock: clock,
    uid: uid,
    countChars: countChars,
    download: download,
    copyText: copyText
  };
})(window.LR = window.LR || {});

/* 千问调用层：优先走同源代理（线上 functions/v1/app，本地 server.js 的 api/），
   代理不可用时改直连百炼的 OpenAI 兼容地址 */
(function (LR) {
  'use strict';

  var LS_KEY = 'lr-ai-settings-v1';
  var MODELS = ['qwen3.8-flash', 'qwen3.8-max'];
  var DEFAULT_MODEL = 'qwen3.8-flash';
  var DEFAULT_BASE = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  var settings = { apiKey: '', model: DEFAULT_MODEL, baseUrl: DEFAULT_BASE };
  /* 被千问拒绝过的 Key：记下来，之后不再往外发，避免每次调用都先吃一个 401 */
  var rejectedKey = '';
  var route = { proxy: false, proxyHasKey: false, cloud: false, checked: false, chat: '' };
  var listeners = [];
  var busy = 0;

  /* 代理路径候选：先试线上函数，再试本地 node server.js */
  var ROUTES = [
    { health: 'functions/v1/app/api/health', chat: 'functions/v1/app/api/chat' },
    { health: 'api/health', chat: 'api/chat' }
  ];

  /* 挂在发布站点上（非 localhost、非 file://）且云服务 SDK 加载成功时，优先走站点托管云服务；
     本地开发继续走百炼代理或直连，两条路互不影响 */
  function onCloudHost() {
    if (typeof location === 'undefined' || location.protocol === 'file:') return false;
    var h = location.hostname;
    return !(h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]');
  }

  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    if (saved && typeof saved === 'object') {
      if (typeof saved.apiKey === 'string') settings.apiKey = saved.apiKey;
      if (typeof saved.model === 'string' && MODELS.indexOf(saved.model) >= 0) settings.model = saved.model;
      /* 上游已经换成百炼，旧的 DeepSeek 地址不能再用 */
      if (typeof saved.baseUrl === 'string' && saved.baseUrl && saved.baseUrl !== 'https://api.deepseek.com') settings.baseUrl = saved.baseUrl;
      if (typeof saved.rejectedKey === 'string') rejectedKey = saved.rejectedKey;
    }
  } catch (e) { /* 读取失败就用默认值 */ }

  function persist() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        apiKey: settings.apiKey, model: settings.model, baseUrl: settings.baseUrl, rejectedKey: rejectedKey
      }));
    } catch (e) { /* 隐私模式下可能写不进去 */ }
  }

  function saveSettings(next) {
    if (next) {
      if (typeof next.apiKey === 'string') {
        var key = next.apiKey.trim();
        if (key !== settings.apiKey) rejectedKey = '';
        settings.apiKey = key;
      }
      if (next.model && MODELS.indexOf(next.model) >= 0) settings.model = next.model;
      if (typeof next.baseUrl === 'string' && next.baseUrl.trim()) settings.baseUrl = next.baseUrl.trim();
    }
    persist();
    notify();
  }

  function keyRejected() { return !!rejectedKey && rejectedKey === settings.apiKey; }

  function visitorKey() { return keyRejected() ? '' : settings.apiKey; }

  function notify() {
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](busy); } catch (e) { /* 忽略单个监听器的异常 */ } }
  }

  function onStatus(fn) { listeners.push(fn); }

  function setStatus(text) {
    LR.ai.current = text || '';
    notify();
  }

  function begin(task) {
    busy++;
    setStatus(task || 'AI 正在处理');
  }

  function end() {
    busy = Math.max(0, busy - 1);
    setStatus(busy > 0 ? LR.ai.current : '');
  }

  function isBusy() { return busy > 0; }

  async function checkRoute() {
    route.proxy = false;
    route.proxyHasKey = false;
    route.cloud = false;
    route.chat = '';
    if (onCloudHost() && LR.cloud && LR.cloud.available()) {
      route.cloud = true;
      route.checked = true;
      notify();
      /* 顺手拉一次模型列表，只为了在角标和设置里显示模型名；拉不到也不挡调用 */
      if (LR.cloud.ensureModel) LR.cloud.ensureModel(false).then(function () { notify(); }, function () {});
      return route;
    }
    if (location.protocol === 'file:') { route.checked = true; notify(); return route; }
    for (var i = 0; i < ROUTES.length; i++) {
      try {
        var r = await fetch(ROUTES[i].health, { method: 'GET' });
        if (!r.ok) continue;
        var j = await r.json();
        if (j && j.ok) {
          route.proxy = true;
          route.proxyHasKey = !!j.hasKey;
          route.chat = ROUTES[i].chat;
          break;
        }
      } catch (e) { /* 这个候选不通，试下一个 */ }
    }
    route.checked = true;
    notify();
    return route;
  }

  function hasKey() { return !!(settings.apiKey || route.proxyHasKey || route.cloud); }

  function isCloud() { return !!route.cloud; }

  /* 现在是谁在出模型：cloud = 站点托管云服务，own = 访客自己填的 Key，site = 站点自带的 Key */
  function keySource() {
    if (route.cloud) return 'cloud';
    if (visitorKey()) return 'own';
    return route.proxyHasKey ? 'site' : '';
  }

  function modelName() {
    if (route.cloud) return (LR.cloud && LR.cloud.modelLabel && LR.cloud.modelLabel()) || '云端模型';
    return settings.model;
  }

  async function callOnce(messages, wantJson, droppedKey, temperature) {
    if (route.cloud) {
      var cctl = new AbortController();
      var ctimer = setTimeout(function () { cctl.abort(); }, 240000);
      try {
        return await LR.cloud.chat(messages, wantJson, temperature, cctl.signal);
      } finally {
        clearTimeout(ctimer);
      }
    }
    var model = settings.model;
    /* flash 默认开思考，推理链会让输出量涨到十倍左右；关掉它，套餐额度才花在正文上 */
    var body = { model: model, messages: messages, enable_thinking: false };
    body.temperature = typeof temperature === 'number' ? temperature : 0.7;
    if (wantJson) body.response_format = { type: 'json_object' };
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, 240000);
    var sentKey = '';
    try {
      var res;
      if (route.proxy) {
        sentKey = droppedKey ? '' : visitorKey();
        res = await fetch(route.chat, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-DeepSeek-Key': sentKey },
          body: JSON.stringify(body),
          signal: ctl.signal
        });
        if (res.status === 404 || res.status === 405 || res.status === 501) {
          route.proxy = false;
          notify();
          return callOnce(messages, wantJson, droppedKey, temperature);
        }
      } else {
        if (!settings.apiKey) throw new LR.AIError('没有可用的千问 Key');
        sentKey = settings.apiKey;
        res = await fetch(settings.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + settings.apiKey },
          body: JSON.stringify(body),
          signal: ctl.signal
        });
      }
      var txt = await res.text();
      if (!res.ok) {
        var msg = txt.slice(0, 300);
        try {
          var j = JSON.parse(txt);
          msg = (j.error && (j.error.message || j.error)) || j.message || msg;
        } catch (e) { /* 保留原始片段 */ }
        /* 浏览器里存着旧 Key（换过上游、买的是别的套餐）时，先退回站点自带的 Key 再试一次 */
        if (route.proxy && sentKey && route.proxyHasKey && (res.status === 401 || res.status === 403)) {
          rejectedKey = sentKey;
          persist();
          notify();
          return callOnce(messages, wantJson, true, temperature);
        }
        if (sentKey && (res.status === 401 || res.status === 403)) {
          throw new LR.AIError('保存的 Key 被千问拒绝了（' + res.status + '：' + msg + '）。本地运行时换一个有效的百炼 Key（DEEPSEEK_API_KEY），或清掉浏览器里存的旧 Key。');
        }
        throw new LR.AIError('千问返回 ' + res.status + '：' + msg);
      }
      var data = JSON.parse(txt);
      var m = data.choices && data.choices[0] && data.choices[0].message;
      if (!m || !m.content) throw new LR.AIError('千问没有返回内容');
      return m.content;
    } catch (e) {
      if (e && e.name === 'AbortError') throw new LR.AIError('调用超时，可以点重试再试一次');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /* 撞到每分钟限流时等几秒再发，不把 429 直接甩给用户 */
  async function callWithRetry(messages, wantJson, temperature) {
    for (var i = 0; ; i++) {
      try {
        return await callOnce(messages, wantJson, '', temperature);
      } catch (e) {
        if (i < 2 && e instanceof LR.AIError && (/千问返回 429/.test(e.message) || e.code === 'quota_rate_limited')) {
          var wait = (e.retryAfterMs && e.retryAfterMs > 0) ? Math.min(30000, e.retryAfterMs) : 5000 * (i + 1);
          await new Promise(function (r) { setTimeout(r, wait); });
          continue;
        }
        throw e;
      }
    }
  }

  /* 统一入口：返回解析后的对象（wantJson）或原始文本 */
  async function ask(opt) {
    if (!route.checked) await checkRoute();
    if (!hasKey()) throw new LR.AIError('站点自带的千问 Key 没配好。本地运行请先设置环境变量 DEEPSEEK_API_KEY 再启动。');
    var wantJson = opt.wantJson !== false;
    var messages = [
      { role: 'system', content: (opt.system || '') + '\n' + ((LR.prompts && LR.prompts.STYLE) || '') },
      { role: 'user', content: opt.user || '' }
    ];
    begin(opt.task);
    var lastErr = null;
    try {
      for (var attempt = 0; attempt < 2; attempt++) {
        try {
          var content = await callWithRetry(messages, wantJson, opt.temperature);
          return wantJson ? LR.util.parseJSON(content) : content;
        } catch (e) {
          lastErr = e;
          if (e instanceof LR.AIError && /千问返回 4\d\d/.test(e.message)) break;
          if (e instanceof LR.AIError && /没有可用的/.test(e.message)) break;
          /* 云服务这些错误重发也一样：登录/开关/额度/来源/参数/没模型 */
          if (e instanceof LR.AIError && /^(login_required|capability_disabled|model_not_granted|quota_|auth_|request_|cloud_no_model|cloud_unavailable)/.test(e.code || '')) break;
          messages.push({ role: 'assistant', content: '（上一次输出无法解析）' });
          messages.push({ role: 'user', content: '只输出一个合法的 JSON 对象，不要解释，不要代码块标记。' });
        }
      }
      throw lastErr;
    } finally {
      end();
    }
  }

  async function test() {
    var t0 = Date.now();
    var res = await ask({
      system: '你是一个只回 JSON 的测试助手。',
      user: '输出 {"ok": true, "model": "你的模型名"}',
      wantJson: true,
      task: '正在测试连接'
    });
    return { ok: true, ms: Date.now() - t0, echo: res };
  }

  LR.ai = {
    settings: settings,
    route: route,
    current: '',
    models: MODELS,
    defaultModel: DEFAULT_MODEL,
    defaultBase: DEFAULT_BASE,
    checkRoute: checkRoute,
    saveSettings: saveSettings,
    onStatus: onStatus,
    isBusy: isBusy,
    hasKey: hasKey,
    isCloud: isCloud,
    modelName: modelName,
    keySource: keySource,
    keyRejected: keyRejected,
    ask: ask,
    test: test
  };
})(window.LR = window.LR || {});

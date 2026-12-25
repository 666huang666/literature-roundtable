/* 托管模型云服务调用层：在发布站点上免 Key 调模型（流式，前端收齐后交给上层解析）。
   publicConfig 由云服务环境签发，只含公开标识，可以随前端发布，不含任何密钥。
   没加载到 SDK（比如本地双击打开、断网）时 available() 返回 false，ai.js 会自动退回百炼/本地代理那条路。 */
(function (LR) {
  'use strict';

  var CONFIG = {
    endpoint: 'https://literature-roundtable.app.workbuddy.host',
    oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
    publishableKey: 'wbpk_kWg1Tbkn24vYzZt7e36peQ_xUeSq7MRXawoHZkXQF5GjoCM2tIM541Z'
  };
  /* 云服务可用模型里优先挑擅长中文、听话、支持 JSON 输出的；不在列表里的会自动跳过 */
  var PREFER = ['deepseek-v4.1-flash', 'deepseek-v4-flash', 'glm-5.3-flash', 'hy3', 'hy3-x', 'fast-model', 'balanced-model', 'auto'];

  var client = null;
  var models = null;
  var modelId = '';
  var modelLabel = '';
  var listeners = [];

  function sdk() { return (typeof window !== 'undefined' && window.WorkBuddyCloud) || null; }

  function available() {
    var s = sdk();
    return !!(s && typeof s.createWorkBuddyCloud === 'function');
  }

  function getClient() {
    if (client || !available()) return client;
    client = sdk().createWorkBuddyCloud({
      endpoint: CONFIG.endpoint,
      oauthRelayBaseUrl: CONFIG.oauthRelayBaseUrl,
      publishableKey: CONFIG.publishableKey
    });
    return client;
  }

  function notify() {
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](modelLabel); } catch (e) { /* 忽略单个监听器异常 */ } }
  }

  function err(message, code, retryAfterMs) {
    var e = new LR.AIError(message, code || 'cloud_error');
    if (typeof retryAfterMs === 'number') e.retryAfterMs = retryAfterMs;
    return e;
  }

  function normalizeError(raw) {
    var info = (raw && raw.error) || {};
    var code = String(info.code || (raw && raw.code) || 'cloud_error');
    var retry = raw && raw.retryAfterMs;
    if (raw && raw.name === 'AbortError') return err('调用超时，可以点重试再试一次', 'timeout');
    if (code === 'login_required') return err('云服务现在只允许登录用户调用。请先登录站点账号，或联系站点管理员把模型调用改成「所有访客可用」。', code);
    if (code === 'capability_disabled') return err('云服务的模型调用还没打开，请稍后再试。', code);
    if (code === 'model_not_granted') return err('当前模型没有开通，换一个模型再试。', code);
    if (code === 'quota_rate_limited') return err('云服务返回 429：调用太频繁或额度用完了，稍后再试。', code, retry);
    if (code.indexOf('quota_') === 0) return err('云服务的调用额度暂时不够了，请稍后再试。', code);
    if (code.indexOf('gateway_') === 0 || code.indexOf('model_') === 0) return err('云服务的模型暂时不可用，请稍后重试。', code);
    if (code.indexOf('auth_') === 0) return err('云服务没认出当前网站来源，请从正式发布的链接打开页面。', code);
    if (code.indexOf('request_') === 0) return err('请求参数不对：' + (info.message || code), code);
    return err('云服务调用失败：' + (info.message || code), code);
  }

  function loadModels(force) {
    if (models && !force) return Promise.resolve(models);
    var c = getClient();
    if (!c || !c.llm || !c.llm.models) return Promise.resolve([]);
    return c.llm.models.list().then(function (list) {
      models = Array.isArray(list) ? list : [];
      return models;
    }).catch(function () {
      models = models || [];
      return models;
    });
  }

  function pickModel(list) {
    var ok = (list || []).filter(function (m) { return m && m.id && m.disabled !== true && m.enabled !== false; });
    for (var i = 0; i < PREFER.length; i++) {
      for (var j = 0; j < ok.length; j++) if (ok[j].id === PREFER[i]) return ok[j];
    }
    return ok[0] || null;
  }

  function ensureModel(force) {
    if (modelId && !force) return Promise.resolve(modelId);
    return loadModels(force).then(function (list) {
      var m = pickModel(list);
      if (m) {
        modelId = m.id;
        modelLabel = m.name || m.id;
        notify();
      }
      return modelId;
    });
  }

  /* 收齐一条流式回复；wantJson 时带 response_format，兼容不支持时由上层容错解析 */
  async function chat(messages, wantJson, temperature, signal) {
    var c = getClient();
    if (!c) throw err('云服务 SDK 还没有加载好，请检查网络后刷新。', 'cloud_unavailable');
    var id = await ensureModel(false);
    if (!id) throw err('云服务暂时没有可用模型，请稍后再试。', 'cloud_no_model');
    var req = {
      model: id,
      messages: messages,
      stream: true,
      temperature: typeof temperature === 'number' ? temperature : 0.7
    };
    if (wantJson) req.response_format = { type: 'json_object' };
    if (signal) req.signal = signal;
    var answer = '';
    try {
      for await (var chunk of c.llm.chat.completions.create(req)) {
        var d = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
        if (d && d.content) answer += d.content;
      }
    } catch (e) {
      throw normalizeError(e);
    }
    if (!answer) throw err('云服务没有返回内容', 'cloud_empty');
    return answer;
  }

  LR.cloud = {
    config: CONFIG,
    available: available,
    loadModels: loadModels,
    ensureModel: ensureModel,
    chat: chat,
    modelId: function () { return modelId; },
    modelLabel: function () { return modelLabel; },
    onModel: function (fn) { listeners.push(fn); }
  };
})(window.LR = window.LR || {});

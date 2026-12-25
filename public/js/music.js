/* 默认背景音乐：轻缓纯音乐（public/audio/bgm.mp3，80 秒无缝循环），音量压得很低。
   - 打开页面默认想让它播；浏览器拦截自动播放时，等用户第一次点页面/按键再悄悄起播
   - 右上角图标点击可暂停 / 继续，选择记在 localStorage 里，下次打开沿用
   - 点图标本身暂停后，不会又被「首次手势」逻辑重新拉起 */
(function (LR) {
  'use strict';

  var KEY = 'lr-bgm-v1';
  var VOLUME = 0.15;          /* 轻缓背景音乐：压得很低，不抢正文（0.30 的一半） */
  var FADE_IN = 1600;
  var FADE_OUT = 360;

  var audio = null;
  var btn = null;
  var playing = false;
  var wantOn = true;
  var fadeTimer = null;
  var gestureArmed = false;
  var failed = false;

  function $(id) { return document.getElementById(id); }

  function save() {
    try { localStorage.setItem(KEY, wantOn ? 'on' : 'off'); } catch (e) { /* 隐私模式下写不进去就用默认 */ }
  }

  function loadPref() {
    try {
      var v = localStorage.getItem(KEY);
      if (v === 'off') return false;
      if (v === 'on') return true;
    } catch (e) { /* 读不到就按默认开 */ }
    return true;
  }

  function paint() {
    if (!btn) return;
    var on = playing;
    btn.classList.toggle('playing', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    var label = failed ? '背景音乐加载失败' : (on ? '背景音乐播放中，点击暂停' : '背景音乐已暂停，点击播放');
    btn.setAttribute('aria-label', label);
    btn.title = failed ? '背景音乐加载失败' : (on ? '背景音乐：开（点击暂停）' : '背景音乐：关（点击播放）');
  }

  function stopFade() {
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
  }

  function fadeTo(target, ms, done) {
    stopFade();
    if (!audio) return;
    var from = audio.volume;
    var t0 = Date.now();
    fadeTimer = setInterval(function () {
      if (!audio) { stopFade(); return; }
      var k = Math.min(1, (Date.now() - t0) / ms);
      var e = k * k * (3 - 2 * k);                 /* smoothstep，听起来不突兀 */
      var v = from + (target - from) * e;
      try { audio.volume = Math.max(0, Math.min(1, v)); } catch (err) { /* 忽略 */ }
      if (k >= 1) { stopFade(); if (done) done(); }
    }, 30);
  }

  function disarmGesture() {
    if (!gestureArmed) return;
    gestureArmed = false;
    document.removeEventListener('pointerdown', onFirstGesture, true);
    document.removeEventListener('keydown', onFirstGesture, true);
    document.removeEventListener('touchstart', onFirstGesture, true);
  }

  function onFirstGesture(e) {
    /* 第一下点的就是音乐图标：交给 toggle 自己处理，别在这里抢先起播 */
    var t = e && e.target;
    if (t && t.closest && t.closest('#bgmToggle')) return;
    disarmGesture();
    if (wantOn && !playing && !failed) start();
  }

  function armGesture() {
    if (gestureArmed || failed) return;
    gestureArmed = true;
    document.addEventListener('pointerdown', onFirstGesture, true);
    document.addEventListener('keydown', onFirstGesture, true);
    document.addEventListener('touchstart', onFirstGesture, true);
  }

  function start() {
    if (!audio || failed) return;
    stopFade();
    try { audio.volume = 0; } catch (e) { /* 忽略 */ }
    var p;
    try { p = audio.play(); } catch (e) { p = null; }
    if (!p || typeof p.then !== 'function') {
      /* 老浏览器 play() 不返回 Promise：稍等一下看 paused */
      setTimeout(function () {
        if (audio && !audio.paused) { playing = true; fadeTo(VOLUME, FADE_IN); paint(); }
        else { playing = false; paint(); armGesture(); }
      }, 120);
      return;
    }
    p.then(function () {
      playing = true;
      disarmGesture();
      fadeTo(VOLUME, FADE_IN);
      paint();
    }).catch(function () {
      /* 自动播放被拦（NotAllowedError）或音频出错：先保持暂停样式，等用户第一次手势再起播 */
      playing = false;
      paint();
      armGesture();
    });
  }

  function pause() {
    if (!audio) return;
    playing = false;
    fadeTo(0, FADE_OUT, function () {
      if (audio && !playing) { try { audio.pause(); } catch (e) { /* 忽略 */ } }
    });
    paint();
  }

  /* 用户点右上角图标：按「现在是否真的在播」来切换 */
  function toggle() {
    if (failed) return;
    if (playing) {
      wantOn = false;
      save();
      disarmGesture();
      pause();
    } else {
      wantOn = true;
      save();
      start();
    }
  }

  function init() {
    audio = $('bgmAudio');
    btn = $('bgmToggle');
    if (!audio || !btn) return;
    wantOn = loadPref();
    audio.loop = true;
    audio.preload = 'auto';
    try { audio.volume = 0; } catch (e) { /* 忽略 */ }
    audio.addEventListener('error', function () {
      failed = true;
      playing = false;
      paint();
    });
    paint();
    if (wantOn) start();
  }

  LR.music = {
    init: init,
    toggle: toggle,
    isPlaying: function () { return playing; },
    volume: VOLUME
  };
})(window.LR = window.LR || {});

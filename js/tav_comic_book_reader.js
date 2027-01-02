/* TAV 7-Volume Separated Printed Tankobon & Mobile One-Glance Fullscreen Comic Book Reader (V26)
 * - Strictly separates comics into 7 topic-specific physical comic book volumes (160+ pages, exact 2:3 ratio)
 * - True non-overlapping Flex Mobile Fullscreen Reader (100vw x visualViewport --cbk-vh): razor-slim 40px header +
 *   50px single-row bottom bar guarantees ZERO overlap and 100% 1-page-at-a-glance fit even with Chrome/Safari URL bars
 * - Native mobile touch physics: live 1:1 finger-tracking horizontal swipe, 2-finger pinch-to-zoom (1x-3x),
 *   double-tap 2x zoom + drag pan, 3-zone tap (left/right instant turn, center pure-paper immersive mode), Android Back sync
 * - Viewport-fitted 1-screen mobile inline reader on Home /#comics, /p/webtoon.html, and embedded Articles (no artwork overlap)
 * - Desktop 2-page spread with dual-episode links, untruncated Endpaper TOC, rapid-click cancellation, keyboard navigation
 * - Zero Unicode emojis, zero external dependencies, $0 static CDN manifest
 */
(function (global) {
  'use strict';

  var BOT_RE = /googlebot|yeti|naverbot|daumoa|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|twitterbot|rogerbot|linkedinbot|embedly|adsbot-google|mediapartners-google|lighthouse/i;
  function isCrawler() {
    try { return BOT_RE.test((global.navigator && global.navigator.userAgent) || ''); } catch (e) { return false; }
  }

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  }

  var SCRIPT_CDN_ROOT = '';
  try {
    var curScript = document.currentScript && document.currentScript.getAttribute('src');
    var cdnMatch = curScript && curScript.match(/^(https?:\/\/cdn\.jsdelivr\.net\/gh\/[^\/]+\/[^\/@]+@[^\/]+)\/js\/tav_comic_book_reader\.js/i);
    if (cdnMatch) SCRIPT_CDN_ROOT = cdnMatch[1];
  } catch (e) {}
  var CDN_ROOT = global.__TAV_COMIC_ASSET_BASE__ || SCRIPT_CDN_ROOT || 'https://cdn.jsdelivr.net/gh/ljj1100/techartvision-assets@main';
  var MANIFEST_URL = CDN_ROOT + '/data/comics/volumes_v1.json';
  var SOUND_STORAGE_KEY = 'tav_cbk_sound_v1';
  var HINT_STORAGE_KEY = 'tav_cbk_fshint_v1';
  var POS_STORAGE_KEY = 'tav_cbk_pos_v1';

  function loadSoundPref() {
    try { return global.localStorage && global.localStorage.getItem(SOUND_STORAGE_KEY) === '1'; } catch (e) { return false; }
  }
  function saveSoundPref(on) {
    try { if (global.localStorage) global.localStorage.setItem(SOUND_STORAGE_KEY, on ? '1' : '0'); } catch (e) {}
  }
  function loadSavedPos() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(POS_STORAGE_KEY);
      if (!raw || raw.indexOf('|') === -1) return null;
      var parts = raw.split('|');
      var pg = parseInt(parts[1], 10);
      return parts[0] ? { volId: parts[0], page: isNaN(pg) ? 0 : Math.max(0, pg) } : null;
    } catch (e) { return null; }
  }
  function saveReadPos(volId, page) {
    try { if (global.localStorage && volId) global.localStorage.setItem(POS_STORAGE_KEY, volId + '|' + Math.max(0, page || 0)); } catch (e) {}
  }
  function hasSeenFsHint() {
    try { return global.localStorage && global.localStorage.getItem(HINT_STORAGE_KEY) === '1'; } catch (e) { return false; }
  }
  function markFsHintSeen() {
    try { if (global.localStorage) global.localStorage.setItem(HINT_STORAGE_KEY, '1'); } catch (e) {}
  }

  function syncViewportHeight() {
    try {
      var vv = global.visualViewport;
      var h = (vv && vv.height) ? Math.round(vv.height) : (global.innerHeight || document.documentElement.clientHeight || 0);
      if (h > 240) {
        document.documentElement.style.setProperty('--cbk-vh', h + 'px');
      }
    } catch (e) {}
  }

  function imgUrl(fn) {
    if (!fn) return '';
    if (/^https?:\/\//i.test(fn)) return fn;
    return CDN_ROOT + '/' + String(fn).replace(/^\//, '');
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function isMobileViewport() {
    return (global.innerWidth || document.documentElement.clientWidth || 1024) <= 820;
  }

  function isNarrowFullscreen() {
    return (global.innerWidth || document.documentElement.clientWidth || 1024) < 768;
  }

  /* Synthesized 85ms paper page-turn rustle via WebAudio (no external MP3 needed) */
  var audioCtx = null;
  function playPaperFlipSound() {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var dur = 0.085;
      var len = Math.floor(audioCtx.sampleRate * dur);
      var buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        var t = i / len;
        var env = Math.sin(t * Math.PI) * Math.pow(1 - t, 0.7);
        data[i] = (Math.random() * 2 - 1) * env * 0.16;
      }
      var src = audioCtx.createBufferSource();
      src.buffer = buf;
      var flt = audioCtx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 1650;
      flt.Q.value = 0.85;
      src.connect(flt);
      flt.connect(audioCtx.destination);
      src.start();
    } catch (e) {}
  }

  /* Global active fullscreen reader + keyboard handler singleton */
  var activeFullscreenApi = null;
  var savedScrollY = 0;
  var fsPushedHistory = false;
  var keyboardBound = false;

  function lockBodyScroll() {
    if (document.documentElement.classList.contains('cbk-fs-lock')) return;
    savedScrollY = global.scrollY || global.pageYOffset || 0;
    document.documentElement.classList.add('cbk-fs-lock');
    document.body.classList.add('cbk-fs-lock');
  }

  function unlockBodyScroll() {
    if (!document.documentElement.classList.contains('cbk-fs-lock')) return;
    document.documentElement.classList.remove('cbk-fs-lock');
    document.body.classList.remove('cbk-fs-lock');
    try { global.scrollTo(0, savedScrollY); } catch (e) {}
  }

  function tryRequestNativeFullscreen(el) {
    try {
      var fn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (typeof fn === 'function' && !document.fullscreenElement && !document.webkitFullscreenElement) {
        var res = fn.call(el);
        if (res && typeof res.catch === 'function') res.catch(function () {});
      }
    } catch (e) {}
  }

  function tryExitNativeFullscreen() {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        var fn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
        if (typeof fn === 'function') {
          var res = fn.call(document);
          if (res && typeof res.catch === 'function') res.catch(function () {});
        }
      }
    } catch (e) {}
  }

  function bindGlobalListenersOnce() {
    if (keyboardBound) return;
    keyboardBound = true;
    syncViewportHeight();

    global.addEventListener('resize', syncViewportHeight);
    global.addEventListener('orientationchange', function () { setTimeout(syncViewportHeight, 120); });
    if (global.visualViewport && global.visualViewport.addEventListener) {
      global.visualViewport.addEventListener('resize', syncViewportHeight);
    }

    global.addEventListener('popstate', function () {
      if (activeFullscreenApi && fsPushedHistory) {
        fsPushedHistory = false;
        activeFullscreenApi.closeFullscreen(true);
      }
    });

    function onNativeFsChange() {
      var isNative = !!(document.fullscreenElement || document.webkitFullscreenElement);
      if (!isNative && activeFullscreenApi && activeFullscreenApi._usedNativeFs) {
        activeFullscreenApi._usedNativeFs = false;
        activeFullscreenApi.closeFullscreen(false);
      }
    }
    document.addEventListener('fullscreenchange', onNativeFsChange);
    document.addEventListener('webkitfullscreenchange', onNativeFsChange);

    document.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) {
        if (e.key === 'Escape' && activeFullscreenApi) {
          e.preventDefault();
          activeFullscreenApi.handleEscape();
        }
        return;
      }
      if (document.querySelector('dialog[open], .wt-modal.is-open')) return;

      if (activeFullscreenApi) {
        if (e.key === 'Escape') { e.preventDefault(); activeFullscreenApi.handleEscape(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); activeFullscreenApi.turnNext(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); activeFullscreenApi.turnPrev(); }
        return;
      }

      // Keyboard navigation for visible bookshelf reader (non-fullscreen) — only when in viewport
      var mainReader = global.TAV_MAIN_BOOK_READER;
      if (mainReader && mainReader.shell && mainReader.shell.offsetParent !== null) {
        var r = mainReader.shell.getBoundingClientRect();
        var vh = global.innerHeight || document.documentElement.clientHeight || 800;
        if (r.bottom < 40 || r.top > vh - 40) return;
        var sec = document.getElementById('comicBookshelf');
        var isWebtoon = !!document.getElementById('tavWebtoonShelf');
        if (isWebtoon || (sec && !sec.hidden)) {
          if (e.key === 'ArrowRight') { e.preventDefault(); mainReader.turnNext(); }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); mainReader.turnPrev(); }
        }
      }
    });
  }

  function injectStyles() {
    if (document.getElementById('tavComicBookStyles')) return;
    var css = [
      'html.cbk-fs-lock,body.cbk-fs-lock{overflow:hidden!important;overscroll-behavior:none!important}',
      '.cbk-shell{--cbk-accent:#B62A20;width:100%;max-width:100%;box-sizing:border-box;margin:14px 0 24px;padding:20px 22px 22px;border-radius:24px;background:var(--bento,#161618);border:1px solid var(--line-2,rgba(255,255,255,.16));box-shadow:0 22px 48px -26px rgba(0,0,0,.82);color:var(--ink,#F5F5F7);font-family:var(--font-sans,"Pretendard Variable",Pretendard,sans-serif);min-width:0;overflow:hidden}',
      'html[data-tone="paper"] .cbk-shell{background:#FFFFFF;border-color:rgba(29,29,31,.14);box-shadow:0 18px 42px -24px rgba(29,29,31,.16);color:#1D1D1F}',
      '.cbk-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px 16px;flex-wrap:wrap;margin-bottom:14px}',
      '.cbk-vol-meta{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.cbk-kicker-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.cbk-vol-seal{display:inline-flex;align-items:center;padding:3px 9px;border-radius:6px;background:var(--cbk-accent);color:#FFF9EE;font-size:11.5px;font-weight:800;letter-spacing:.02em}',
      '.cbk-sep-note{font-family:var(--font-mono,monospace);font-size:11px;color:var(--mute,#94959D)}',
      '.cbk-vol-title{font-family:var(--font-display,"SUIT Variable",sans-serif);font-size:clamp(18px,1.9vw,23px);font-weight:800;letter-spacing:-.03em;margin:0!important;padding:0!important;border:0!important;color:inherit;line-height:1.28}',
      '.cbk-vol-sub{font-size:12.8px;color:var(--mute,#94959D);margin:0!important;line-height:1.45}',
      '.cbk-ctrls{display:flex;align-items:center;gap:7px;flex-wrap:wrap}',
      '.cbk-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:33px;padding:0 12px;border-radius:999px;border:1px solid var(--line-2,rgba(255,255,255,.16));background:var(--surf,#1E1E22);color:inherit;font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;transition:border-color .16s,background .16s,transform .14s}',
      'html[data-tone="paper"] .cbk-btn:where(:not(.is-on)){background:#F3EFE6;border-color:rgba(29,29,31,.15);color:#1D1D1F}',
      '.cbk-btn:hover:not(:disabled){border-color:var(--cbk-accent);transform:translateY(-1px)}',
      '.cbk-btn:disabled{opacity:.42;cursor:default}',
      'html[data-tone="paper"] .cbk-btn:disabled{opacity:.55}',
      '.cbk-btn.is-on{background:var(--cbk-accent);border-color:var(--cbk-accent);color:#FFF9EE}',
      '.cbk-btn--fs{border-color:rgba(216,176,122,.48);background:rgba(216,176,122,.14);color:var(--brass-txt,#E6C594)}',
      'html[data-tone="paper"] .cbk-btn--fs:where(:not(.is-on)){border-color:rgba(156,102,38,.42);background:rgba(156,102,38,.12);color:#7D4E16}',
      '.cbk-ic{width:14px;height:14px;stroke:currentColor;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round;flex:none}',

      /* 7-Volume Printed Tankobon Book-Spine Shelf (C-08) & Fallback Snap Strip (C-04) */
      '.cbk-shelf{position:relative;display:flex;width:100%;max-width:100%;min-width:0;box-sizing:border-box;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:4px 2px 10px;margin-bottom:10px;scrollbar-width:none;scroll-snap-type:x proximity;scroll-padding-inline:36px}',
      '.cbk-shelf::-webkit-scrollbar,.cbk-pages-strip::-webkit-scrollbar{display:none}',
      '.cbk-shelf--spines{display:flex;align-items:flex-end;justify-content:center;gap:6px;padding:12px 4px 10px;margin-bottom:12px;overflow:visible;border-bottom:1px solid var(--line,rgba(255,255,255,.09))}',
      '.cbk-spine{position:relative;flex:1 1 0;max-width:74px;min-width:36px;height:clamp(142px,32vw,152px);border:0;border-radius:7px 7px 3px 3px;background:var(--chip-c,#B62A20);color:#FFF9EE;display:grid;grid-template-rows:auto 1fr auto;justify-items:center;align-items:center;padding:9px 2px 8px;gap:5px;cursor:pointer;font:inherit;box-shadow:inset -3px 0 0 rgba(0,0,0,.22),inset 2px 0 0 rgba(255,255,255,.16),0 4px 10px -4px rgba(0,0,0,.45);opacity:.84;transition:transform .18s cubic-bezier(.22,.8,.24,1),opacity .16s,box-shadow .18s}',
      '.cbk-spine:hover{opacity:1;transform:translateY(-4px)}',
      '.cbk-spine[aria-pressed="true"]{opacity:1;transform:translateY(-9px);box-shadow:0 14px 26px -12px rgba(0,0,0,.62),inset -3px 0 0 rgba(0,0,0,.2),inset 0 2px 0 rgba(255,255,255,.35),0 0 0 2px var(--brass,#D8B07A)}',
      '.cbk-spine__no{font-size:9.5px;font-weight:800;letter-spacing:.02em;opacity:.82;font-variant-numeric:tabular-nums}',
      '.cbk-spine__t{writing-mode:vertical-rl;text-orientation:upright;white-space:nowrap;font-family:var(--font-display,"SUIT Variable",sans-serif);font-weight:800;font-size:clamp(11px,2.7vw,12.8px);letter-spacing:0;line-height:1}',
      '.cbk-spine__n{font-size:9.5px;font-weight:700;font-variant-numeric:tabular-nums;opacity:.86}',
      '.cbk-spine-chip{flex:none;scroll-snap-align:center;display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:12px;border:1px solid var(--line,rgba(255,255,255,.1));background:var(--surf,#1E1E22);color:var(--ink-2,#D2D2D7);font:inherit;font-size:12px;font-weight:700;cursor:pointer;transition:transform .16s,border-color .16s,background .16s}',
      'html[data-tone="paper"] .cbk-spine-chip:where(:not(.is-active)){background:#F6F3EC;color:#3A3A3D;border-color:rgba(29,29,31,.12)}',
      '.cbk-spine-chip:hover{transform:translateY(-2px);border-color:var(--chip-c,#B62A20)}',
      '.cbk-spine-chip.is-active{border-color:var(--chip-c,#B62A20);background:linear-gradient(145deg,rgba(216,176,122,.14),transparent 76%),var(--surf,#1E1E22);color:var(--ink,#F5F5F7);box-shadow:inset 3px 0 0 var(--chip-c,#B62A20)}',
      'html[data-tone="paper"] .cbk-spine-chip.is-active{background:#FFFDF7;color:#1D1D1F;border-color:var(--chip-c,#B62A20)}',
      'html[data-tone="paper"] .cbk-spine-chip:hover{border-color:var(--chip-c,#B62A20)}',
      '.cbk-spine-dot{width:8px;height:8px;border-radius:2px;background:var(--chip-c,#B62A20);flex:none}',
      '.cbk-spine-cnt{font-family:var(--font-sans,sans-serif);font-variant-numeric:tabular-nums;font-size:10.5px;opacity:.74}',

      /* Desk Stage & Open Physical Book */
      '.cbk-desk{position:relative;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden;padding:18px 16px 20px;border-radius:20px;background:radial-gradient(circle at 50% 35%,rgba(236,226,204,.10),rgba(8,8,10,.45)),#111114;border:1px solid rgba(255,255,255,.08);perspective:2400px;user-select:none}',
      'html[data-tone="paper"] .cbk-desk{background:radial-gradient(circle at 50% 30%,#FAF6EC,#E4DDD0);border-color:rgba(29,29,31,.12)}',
      '.cbk-book-wrap{position:relative;width:100%;max-width:940px;box-sizing:border-box;margin:0 auto;perspective:2600px;transition:transform .28s cubic-bezier(.22,.8,.24,1),opacity .22s}',
      '.cbk-book-wrap.is-swapping{transform:scale(.968) translateY(5px);opacity:.48}',
      '.cbk-book-wrap.is-single{width:100%;max-width:min(100%,520px)}',

      '.cbk-spread{position:relative;display:grid;grid-template-columns:1fr 1fr;background:#F4EDE0;border-radius:8px;box-shadow:0 26px 50px -18px rgba(0,0,0,.72),0 2px 0 #D8CEBC,0 5px 0 #C4B9A5,6px 0 0 #DDD4C3,-6px 0 0 #DDD4C3;transform-style:preserve-3d;perspective:2600px}',
      '.cbk-book-wrap.is-single .cbk-spread{grid-template-columns:1fr;box-shadow:0 24px 46px -18px rgba(0,0,0,.68),5px 0 0 #DDD4C3,9px 2px 0 #C8BDA8}',

      '.cbk-page{position:relative;aspect-ratio:2/3;background:#F6F0E4;overflow:hidden;cursor:pointer}',
      '.cbk-page.is-static{cursor:default}',
      '.cbk-page--left{border-radius:7px 0 0 7px}',
      '.cbk-page--right{border-radius:0 7px 7px 0}',
      '.cbk-book-wrap.is-single .cbk-page{border-radius:6px}',
      '.cbk-page img{width:100%;height:100%;object-fit:contain;display:block;background:#F6F0E4;pointer-events:none}',
      '.cbk-single-fs-pill{position:absolute;right:10px;top:10px;z-index:14;display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.26);background:rgba(14,14,18,.78);backdrop-filter:blur(8px);color:#FFF9EE;font:inherit;font-size:11.5px;font-weight:800;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,.38)}',
      '.cbk-single-fs-pill:hover{background:var(--cbk-accent);border-color:var(--cbk-accent)}',

      /* Center Binding Spine Crease & Cast Shadow */
      '.cbk-spine-fold{pointer-events:none;position:absolute;top:0;bottom:0;left:50%;width:44px;margin-left:-22px;z-index:12;background:linear-gradient(90deg,rgba(24,18,12,0) 0%,rgba(24,18,12,.14) 40%,rgba(15,11,8,.32) 50%,rgba(255,252,244,.22) 56%,rgba(24,18,12,.10) 68%,rgba(24,18,12,0) 100%)}',
      '.cbk-book-wrap.is-single .cbk-spine-fold{left:0;margin-left:0;width:24px;background:linear-gradient(90deg,rgba(18,14,10,.26) 0%,rgba(255,252,244,.16) 45%,rgba(18,14,10,0) 100%)}',
      '.cbk-under-shadow{pointer-events:none;position:absolute;inset:0;z-index:9;opacity:0;transition:opacity .28s ease}',
      '.cbk-under-shadow.is-fwd{opacity:1;background:linear-gradient(90deg,rgba(15,12,9,0) 46%,rgba(15,12,9,.26) 58%,rgba(15,12,9,0) 92%)}',
      '.cbk-under-shadow.is-bwd{opacity:1;background:linear-gradient(270deg,rgba(15,12,9,0) 46%,rgba(15,12,9,.26) 58%,rgba(15,12,9,0) 92%)}',

      /* Interactive Corner Dog-Ear Curl Hint */
      '.cbk-corner{pointer-events:none;position:absolute;bottom:0;width:16px;height:16px;z-index:11;transition:width .2s ease,height .2s ease,opacity .2s;opacity:.42}',
      '.cbk-corner--r{right:0;background:linear-gradient(315deg,rgba(0,0,0,.22) 0%,rgba(0,0,0,.08) 46%,rgba(255,252,244,.94) 50%,#E5DCCB 100%);border-top-left-radius:6px;box-shadow:-2px -2px 5px rgba(0,0,0,.16)}',
      '.cbk-corner--l{left:0;background:linear-gradient(45deg,rgba(0,0,0,.22) 0%,rgba(0,0,0,.08) 46%,rgba(255,252,244,.94) 50%,#E5DCCB 100%);border-top-right-radius:6px;box-shadow:2px -2px 5px rgba(0,0,0,.16)}',
      '.cbk-page--right:not(.is-static):hover .cbk-corner--r,.cbk-page--left:not(.is-static):hover .cbk-corner--l{width:42px;height:42px;opacity:.96}',

      /* Front Endpaper & Backpaper */
      '.cbk-endpaper{width:100%;height:100%;padding:clamp(16px,2.8vw,30px);background:radial-gradient(circle at 30% 25%,#FAF4E6,#EAE0CC);color:#261F1A;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;border-right:1px solid rgba(40,30,20,.12)}',
      '.cbk-ep-box{border:2px solid #2C231D;padding:14px 14px 16px;background:rgba(255,252,244,.72);height:100%;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;min-height:0}',
      '.cbk-ep-badge{align-self:flex-start;padding:3px 9px;background:var(--cbk-accent);color:#FFF9EE;font-size:11px;font-weight:800;border-radius:3px}',
      '.cbk-ep-title{font-family:var(--font-display,sans-serif);font-size:clamp(16px,1.7vw,21px);font-weight:800;line-height:1.28;margin:0!important;color:#1F1915}',
      '.cbk-ep-desc{font-size:12px;line-height:1.5;color:#54473C;margin:0!important}',
      '.cbk-ep-toc-head{display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:800;color:#6E5F50;padding-top:4px;border-top:1px dashed rgba(60,46,34,.22)}',
      '.cbk-ep-toc{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:5px;overflow-y:auto;padding-right:4px;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:rgba(60,46,34,.35) transparent}',
      '.cbk-ep-row{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:6px;background:rgba(235,225,204,.55);border:1px solid rgba(60,46,34,.15);color:#261F1A;font:inherit;font-size:11.5px;font-weight:700;text-align:left;cursor:pointer;transition:border-color .14s,background .14s}',
      '.cbk-ep-row span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cbk-ep-row span:last-child{flex:none;font-family:var(--font-mono,monospace);font-size:10.5px;opacity:.78}',
      '.cbk-ep-row:hover{border-color:var(--cbk-accent);background:#FFFDF7}',
      '.cbk-ep-foot{margin-top:auto;font-size:11px;color:#6E5F50;border-top:1px dashed rgba(60,46,34,.25);padding-top:7px}',

      /* 3D Double-Sided Flipping Paper Sheet */
      '.cbk-flipper{pointer-events:none;position:absolute;top:0;bottom:0;width:50%;z-index:20;transform-style:preserve-3d;will-change:transform}',
      '.cbk-book-wrap.is-single .cbk-flipper{width:100%}',
      '.cbk-flipper--fwd{left:50%;transform-origin:left center;animation:cbkFlipFwd .62s cubic-bezier(.45,.05,.22,1) forwards}',
      '.cbk-flipper--bwd{left:0;transform-origin:right center;animation:cbkFlipBwd .62s cubic-bezier(.45,.05,.22,1) forwards}',
      '.cbk-book-wrap.is-single .cbk-flipper--fwd{left:0;transform-origin:left center;animation:cbkSingleFwd .52s cubic-bezier(.45,.05,.22,1) forwards}',
      '.cbk-book-wrap.is-single .cbk-flipper--bwd{left:0;transform-origin:left center;animation:cbkSingleBwd .52s cubic-bezier(.45,.05,.22,1) forwards}',

      '.cbk-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:#F6F0E4;overflow:hidden;box-shadow:-8px 14px 34px rgba(0,0,0,.42)}',
      '.cbk-face img{width:100%;height:100%;object-fit:contain;display:block}',
      '.cbk-face--front{border-radius:0 7px 7px 0}',
      '.cbk-face--back{transform:rotateY(180deg);border-radius:7px 0 0 7px}',
      '.cbk-flipper--bwd .cbk-face--front{border-radius:7px 0 0 7px}',
      '.cbk-flipper--bwd .cbk-face--back{border-radius:0 7px 7px 0}',
      '.cbk-sheen{position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,rgba(18,14,10,.22) 0%,rgba(255,252,244,.38) 32%,rgba(255,255,255,0) 76%)}',

      '@keyframes cbkFlipFwd{0%{transform:rotateY(0deg) skewY(0deg)}48%{transform:rotateY(-88deg) skewY(-2.2deg)}100%{transform:rotateY(-180deg) skewY(0deg)}}',
      '@keyframes cbkFlipBwd{0%{transform:rotateY(0deg) skewY(0deg)}48%{transform:rotateY(88deg) skewY(2.2deg)}100%{transform:rotateY(180deg) skewY(0deg)}}',
      '@keyframes cbkSingleFwd{0%{transform:rotateY(0deg) skewY(0deg);opacity:1}58%{transform:rotateY(-108deg) skewY(-2.2deg);opacity:.96}100%{transform:rotateY(-174deg) skewY(0deg);opacity:0}}',
      '@keyframes cbkSingleBwd{0%{transform:rotateY(-165deg) skewY(-1.8deg);opacity:.25}48%{transform:rotateY(-72deg) skewY(-1.4deg);opacity:1}100%{transform:rotateY(0deg) skewY(0deg);opacity:1}}',

      /* Bottom Navigation Bar & Episode Jump */
      '.cbk-bar{display:flex;align-items:center;justify-content:space-between;gap:10px 14px;flex-wrap:wrap;margin-top:14px}',
      '.cbk-status{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;font-size:12.5px;color:var(--ink-2,#D2D2D7);min-width:0}',
      'html[data-tone="paper"] .cbk-status{color:#3A3A3D}',
      '.cbk-pg-pill{font-family:var(--font-mono,monospace);font-size:11.5px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--surf,#1E1E22);border:1px solid var(--line,rgba(255,255,255,.12));white-space:nowrap}',
      'html[data-tone="paper"] .cbk-pg-pill{background:#F3EFE6;border-color:rgba(29,29,31,.12)}',
      '.cbk-status-title{font-weight:600;min-width:0}',
      '.cbk-post-links{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}',
      '.cbk-post-link{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:rgba(216,176,122,.12);border:1px solid rgba(216,176,122,.32);font-size:11.5px;font-weight:700;color:var(--brass-txt,#E6C594)!important;text-decoration:none!important;white-space:nowrap;transition:background .15s,border-color .15s}',
      '.cbk-post-link:hover{background:rgba(216,176,122,.22);border-color:var(--brass,#D8B07A);text-decoration:none!important}',
      'html[data-tone="paper"] .cbk-post-link{background:rgba(156,102,38,.08);border-color:rgba(156,102,38,.3);color:#8A5618!important}',
      '.cbk-pages-strip{position:relative;display:flex;width:100%;max-width:100%;min-width:0;box-sizing:border-box;gap:5px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-top:10px;padding-bottom:2px;scrollbar-width:none;scroll-snap-type:x proximity;scroll-padding-inline:36px}',
      '.cbk-shelf.is-more-r,.cbk-pages-strip.is-more-r{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 40px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 40px),transparent)}',
      '.cbk-pchip{flex:none;scroll-snap-align:center;padding:5px 10px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.1));background:transparent;color:var(--mute,#94959D);font:inherit;font-size:11.5px;font-weight:700;cursor:pointer;font-variant-numeric:tabular-nums}',
      '.cbk-pchip:hover{color:var(--ink,#F5F5F7);border-color:var(--cbk-accent)}',
      '.cbk-pchip.is-here{background:var(--cbk-accent);border-color:var(--cbk-accent);color:#FFF9EE}',
      '.cbk-seo-preserve{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important;padding:0!important;margin:0!important}',

      /* Compact 7-Volume Book Cover Showcase for Homepage */
      '.cbk-showcase{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:12px;min-width:0}',
      '.cbk-cov-card{--vc:#B62A20;display:flex;flex-direction:column;gap:9px;padding:10px;border-radius:18px;background:var(--bento,#161618);border:1px solid var(--line,rgba(255,255,255,.1));text-align:left;cursor:pointer;transition:transform .2s cubic-bezier(.22,.8,.24,1),border-color .18s,box-shadow .2s;min-width:0}',
      'html[data-tone="paper"] .cbk-cov-card{background:#FFFFFF;border-color:rgba(29,29,31,.12)}',
      '.cbk-cov-card:hover{transform:translateY(-4px);border-color:var(--vc);box-shadow:0 18px 34px -18px rgba(0,0,0,.72)}',
      '.cbk-cov-thumb{position:relative;aspect-ratio:2/3;width:100%;border-radius:8px;overflow:hidden;background:#F4EDE0;box-shadow:4px 3px 0 #D8CEBC,6px 6px 14px rgba(0,0,0,.38)}',
      '.cbk-cov-thumb::before{content:"";position:absolute;left:0;top:0;bottom:0;width:8px;z-index:2;background:linear-gradient(90deg,rgba(15,11,8,.34),rgba(255,255,255,.22) 55%,transparent)}',
      '.cbk-cov-thumb img{width:100%;height:100%;object-fit:cover;display:block}',
      '.cbk-cov-meta{display:flex;align-items:center;justify-content:space-between;gap:4px;font-family:var(--font-mono,monospace);font-size:10.5px}',
      '.cbk-cov-badge{padding:1.5px 6px;border-radius:4px;background:var(--vc);color:#FFF9EE;font-weight:800}',
      '.cbk-cov-cnt{color:var(--mute,#94959D);font-weight:600}',
      '.cbk-cov-ttl{font-family:var(--font-display,sans-serif);font-size:13px;font-weight:800;line-height:1.3;letter-spacing:-.02em;color:var(--ink,#F5F5F7);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      'html[data-tone="paper"] .cbk-cov-ttl{color:#1D1D1F}',

      /* True Non-Overlapping Fullscreen One-Glance Comic Reader (100vw x --cbk-vh / 100dvh) */
      '.cbk-fs{--cbk-accent:#B62A20;position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;height:var(--cbk-vh,100dvh);z-index:99999;background:#070709;color:#F5F5F7;display:flex;flex-direction:column;overflow:hidden;user-select:none;-webkit-user-select:none;font-family:var(--font-sans,"Pretendard Variable",Pretendard,sans-serif);overscroll-behavior:none}',
      '.cbk-fs-top{flex:none;position:relative;z-index:30;display:flex;align-items:center;justify-content:space-between;gap:4px;min-height:40px;padding:calc(3px + env(safe-area-inset-top,0px)) calc(6px + env(safe-area-inset-right,0px)) 3px calc(4px + env(safe-area-inset-left,0px));background:#0C0C10;border-bottom:1px solid rgba(255,255,255,.08)}',
      '.cbk-fs.is-hud-hidden .cbk-fs-top,.cbk-fs.is-hud-hidden .cbk-fs-bot{display:none}',
      '.cbk-fs-top-l{display:flex;align-items:center;gap:2px;min-width:0;flex:1 1 auto}',
      '.cbk-fs-top-r{display:flex;align-items:center;gap:2px;flex:none}',
      '.cbk-fs-ibtn{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:34px;height:34px;padding:0 8px;border-radius:10px;border:0;background:transparent;color:rgba(245,245,247,.92);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s,opacity .15s}',
      '.cbk-fs-ibtn:hover:not(:disabled){background:rgba(255,255,255,.1)}',
      '.cbk-fs-ibtn:active:not(:disabled){background:rgba(255,255,255,.16)}',
      '.cbk-fs-ibtn:disabled{opacity:.3;cursor:default}',
      '.cbk-fs-ibtn.is-on{background:var(--cbk-accent);color:#FFF9EE}',
      '.cbk-fs-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(28,28,34,.88);color:#F5F5F7;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,opacity .15s}',
      '.cbk-fs-btn:hover:not(:disabled){border-color:var(--cbk-accent);background:rgba(40,40,48,.96)}',
      '.cbk-fs-btn:disabled{opacity:.32;cursor:default}',
      '.cbk-fs-btn.is-on{background:var(--cbk-accent);border-color:var(--cbk-accent);color:#FFF9EE}',
      '.cbk-fs-volbtn{min-width:0;max-width:100%;overflow:hidden;justify-content:flex-start;padding:0 6px;gap:6px}',
      '.cbk-fs-volbtn .cbk-fs-voltxt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:800;letter-spacing:-.015em}',
      '.cbk-fs-dot{width:7px;height:7px;border-radius:2px;background:var(--cbk-accent);flex:none}',
      '.cbk-fs-chev{width:13px;height:13px;opacity:.65;flex:none;stroke:currentColor;stroke-width:2.2;fill:none;stroke-linecap:round;stroke-linejoin:round}',
      '.cbk-fs-desk-only{display:inline-flex}',

      /* Center Comic Stage — Pure Flex Child (Guaranteed ZERO Top/Bottom Bar Overlap!) */
      '.cbk-fs-stage{position:relative;flex:1 1 auto;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:4px 4px;box-sizing:border-box;touch-action:none}',
      '.cbk-fs.is-hud-hidden .cbk-fs-stage{padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}',
      '.cbk-fs-viewport{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;transform-origin:center center;transition:transform .2s cubic-bezier(.22,.8,.24,1);will-change:transform}',
      '.cbk-fs-viewport.is-dragging{transition:none}',
      '.cbk-fs-book{position:relative;height:100%;max-width:100%;display:flex;align-items:center;justify-content:center;will-change:transform;transition:transform .22s cubic-bezier(.22,.8,.24,1)}',
      '.cbk-fs-book.is-swiping{transition:none}',
      '.cbk-fs-book.is-single{width:100%;height:100%}',
      '.cbk-fs-book.is-spread{aspect-ratio:4/3;max-height:100%;max-width:100%;display:grid;grid-template-columns:1fr 1fr;background:#F4EDE0;border-radius:6px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.78)}',
      '.cbk-fs-slot{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden}',
      '.cbk-fs-book.is-spread .cbk-fs-slot{background:#F6F0E4}',
      '.cbk-fs-slot img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block;border-radius:3px;box-shadow:0 12px 34px rgba(0,0,0,.62);pointer-events:none}',
      '.cbk-fs-book.is-spread .cbk-fs-slot img{width:100%;height:100%;border-radius:0;box-shadow:none}',
      '.cbk-fs-sidehint{position:absolute;top:50%;transform:translateY(-50%);z-index:15;width:38px;height:58px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(14,14,18,.58);backdrop-filter:blur(6px);color:#FFF9EE;display:grid;place-items:center;cursor:pointer;opacity:.78;transition:opacity .2s,background .15s}',
      '.cbk-fs-sidehint:hover{opacity:1;background:rgba(24,24,30,.9)}',
      '.cbk-fs-sidehint--l{left:12px}',
      '.cbk-fs-sidehint--r{right:12px}',
      '.cbk-fs.is-hud-hidden .cbk-fs-sidehint{opacity:0;pointer-events:none}',
      '.cbk-fs-hud-pill{position:absolute;bottom:calc(12px + env(safe-area-inset-bottom,0px));right:calc(12px + env(safe-area-inset-right,0px));z-index:28;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(14,14,18,.68);backdrop-filter:blur(8px);color:#FFF9EE;font:inherit;font-size:11.5px;font-weight:700;cursor:pointer;opacity:0;pointer-events:none;transition:opacity .22s}',
      '.cbk-fs.is-hud-hidden .cbk-fs-hud-pill{opacity:.78;pointer-events:auto}',
      '.cbk-fs-hint-toast{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);z-index:26;padding:6px 14px;border-radius:999px;background:rgba(12,12,16,.84);border:1px solid rgba(255,255,255,.16);color:rgba(245,245,247,.92);font-size:11.5px;font-weight:700;white-space:nowrap;pointer-events:none;transition:opacity .45s ease}',
      '.cbk-fs-hint-toast.is-gone{opacity:0}',
      '@keyframes cbkFsSlideNext{0%{opacity:.55;transform:translateX(22px)}100%{opacity:1;transform:translateX(0)}}',
      '@keyframes cbkFsSlidePrev{0%{opacity:.55;transform:translateX(-22px)}100%{opacity:1;transform:translateX(0)}}',
      '.cbk-fs-book.anim-next{animation:cbkFsSlideNext .22s cubic-bezier(.22,.8,.24,1)}',
      '.cbk-fs-book.anim-prev{animation:cbkFsSlidePrev .22s cubic-bezier(.22,.8,.24,1)}',

      /* Ultra-Slim Non-Overlapping Single-Row Bottom Bar (50px total on mobile!) */
      '.cbk-fs-bot{flex:none;position:relative;z-index:30;display:flex;flex-direction:column;gap:2px;padding:0 calc(10px + env(safe-area-inset-right,0px)) calc(6px + env(safe-area-inset-bottom,0px)) calc(10px + env(safe-area-inset-left,0px));background:#0C0C10;border-top:1px solid rgba(255,255,255,.08)}',
      '.cbk-fs-scrub-wrap{position:relative;height:14px;display:flex;align-items:center;margin:0}',
      '.cbk-fs-range{-webkit-appearance:none;appearance:none;width:100%;height:14px;margin:0;cursor:pointer;background:transparent;outline:none}',
      '.cbk-fs-range::-webkit-slider-runnable-track{height:3px;border-radius:999px;background:linear-gradient(90deg,var(--cbk-accent) 0%,var(--cbk-accent) var(--cbk-prog,0%),rgba(255,255,255,.2) var(--cbk-prog,0%),rgba(255,255,255,.2) 100%)}',
      '.cbk-fs-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:12px;height:12px;border-radius:50%;background:#FFF9EE;border:2px solid var(--cbk-accent);margin-top:-4.5px;box-shadow:0 1px 4px rgba(0,0,0,.5)}',
      '.cbk-fs-range::-moz-range-track{height:3px;border-radius:999px;background:rgba(255,255,255,.2)}',
      '.cbk-fs-range::-moz-range-progress{height:3px;border-radius:999px;background:var(--cbk-accent)}',
      '.cbk-fs-range::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:#FFF9EE;border:2px solid var(--cbk-accent)}',
      '.cbk-fs-bot-row{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:38px}',
      '.cbk-fs-bot-mid{display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;flex:1 1 auto;overflow:hidden}',
      '.cbk-fs-meta-ttl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:700;color:rgba(245,245,247,.84);max-width:340px}',
      '.cbk-fs-pgbtn{height:32px;padding:0 10px;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#FFF9EE;font-family:var(--font-mono,monospace);font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;flex:none}',
      '.cbk-fs-navbtn{display:inline-flex;align-items:center;justify-content:center;gap:3px;height:36px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#F5F5F7;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;flex:none;transition:background .14s,opacity .14s}',
      '.cbk-fs-navbtn:disabled{opacity:.28;cursor:default}',
      '.cbk-fs-navbtn.is-primary{background:var(--cbk-accent);border-color:var(--cbk-accent);color:#FFF9EE;padding:0 14px}',
      '.cbk-fs-bot .cbk-post-link{padding:4px 9px;font-size:11.5px;height:28px;box-sizing:border-box}',

      /* In-Fullscreen Slide-Up Drawer (7 Volumes or Full TOC + Sound Toggle) */
      '.cbk-fs-drawer-bg{position:absolute;inset:0;z-index:40;background:rgba(0,0,0,.62);display:flex;align-items:flex-end;justify-content:center;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px));box-sizing:border-box}',
      '.cbk-fs-drawer{width:100%;max-width:680px;max-height:76%;display:flex;flex-direction:column;border-radius:20px;background:#16161A;border:1px solid rgba(255,255,255,.15);box-shadow:0 24px 64px rgba(0,0,0,.85);overflow:hidden}',
      '.cbk-fs-drawer-h{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.1)}',
      '.cbk-fs-drawer-h strong{font-size:14.5px;font-weight:800;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cbk-fs-drawer-acts{display:flex;align-items:center;gap:6px;flex:none}',
      '.cbk-fs-drawer-body{overflow-y:auto;overflow-x:hidden;padding:10px 12px 14px;display:grid;grid-template-columns:minmax(0,1fr);gap:7px;-webkit-overflow-scrolling:touch;box-sizing:border-box}',
      '.cbk-fs-volitem{display:flex;align-items:center;gap:11px;width:100%;min-width:0;box-sizing:border-box;overflow:hidden;padding:8px 10px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:#F5F5F7;text-align:left;cursor:pointer;font:inherit}',
      '.cbk-fs-volitem.is-active{border-color:var(--vc,#B62A20);background:rgba(255,255,255,.11)}',
      '.cbk-fs-volitem img{width:38px;height:57px;object-fit:cover;border-radius:5px;flex:none;background:#F4EDE0}',
      '.cbk-fs-volitem-txt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
      '.cbk-fs-volitem-txt b{font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cbk-fs-volitem-txt span{font-size:11.5px;color:rgba(245,245,247,.66);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cbk-fs-tocgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(142px,1fr));gap:6px}',
      '.cbk-fs-tocitem{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:9px 10px;border-radius:11px;border:1px solid rgba(255,255,255,.11);background:rgba(255,255,255,.04);color:#F5F5F7;font:inherit;font-size:12px;font-weight:700;text-align:left;cursor:pointer}',
      '.cbk-fs-tocitem span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cbk-fs-tocitem span:last-child{font-family:var(--font-mono,monospace);font-size:10.5px;opacity:.7;flex:none}',
      '.cbk-fs-tocitem.is-here{background:var(--cbk-accent);border-color:var(--cbk-accent);color:#FFF9EE}',

      '@media (min-width:768px){.cbk-fs-stage{padding:10px 56px}.cbk-fs-top{padding:6px 14px}.cbk-fs-bot{padding:2px 16px 8px}}',
      '@media (max-width:1180px){.cbk-showcase{grid-template-columns:repeat(4,minmax(0,1fr))}}',
      /* Mobile 1-Screen-Fit Inline Reader & Compact Fullscreen Chrome */
      '@media (max-width:820px){.cbk-shell{margin:4px 0 14px;padding:10px 10px 12px;border-radius:16px}.cbk-desk{padding:6px;border-radius:12px}.cbk-book-wrap.is-single{max-width:100%;display:flex;justify-content:center}.cbk-book-wrap.is-single .cbk-spread{width:min(100%,calc((var(--cbk-vh,100dvh) - 270px) * 0.6667));max-width:100%}.cbk-single-fs-pill{display:none!important}.cbk-showcase{display:flex;width:100%;max-width:100%;overflow-x:auto;padding-bottom:6px;scroll-snap-type:x mandatory}.cbk-cov-card{flex:0 0 136px;scroll-snap-align:start}}',
      '@media (max-width:767px){.cbk-fs-desk-only,.cbk-fs-sidehint,.cbk-fs-meta-ttl{display:none!important}.cbk-top .cbk-btn[data-act="toggle-mode"]{display:none}}',
      '@media (max-width:640px){.cbk-top{flex-direction:row;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:nowrap}.cbk-vol-meta{flex:1 1 auto;min-width:0;gap:2px}.cbk-kicker-row,.cbk-vol-sub{display:none!important}.cbk-vol-title{font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cbk-top .cbk-ctrls{flex:none;gap:5px}.cbk-top .cbk-btn{height:32px;padding:0 9px;font-size:11.5px}.cbk-top .cbk-btn[data-act="toggle-sound"]{display:none}.cbk-top .cbk-btn .cbk-mob-hide{display:none}.cbk-shelf--spines{gap:4px;padding:9px 2px 8px;margin-bottom:6px}.cbk-spine{min-width:30px;height:122px;padding:7px 1px 6px;gap:3px}.cbk-spine__no,.cbk-spine__n{font-size:9px;line-height:1.1}.cbk-spine__t{font-size:10.5px}.cbk-bar{flex-direction:column;align-items:stretch;gap:6px;margin-top:7px}.cbk-status{justify-content:space-between;gap:6px}.cbk-status-title{display:none}.cbk-bar .cbk-ctrls{width:100%;display:flex;flex-wrap:nowrap;gap:6px}.cbk-bar .cbk-btn{flex:1 1 0;min-width:0;height:36px;padding:0 8px;font-size:11.8px}.cbk-pages-strip{padding-top:6px}}',
      /* Harmonize /p/webtoon.html cards & modal cleanly in BOTH dark and paper light modes (WT-03) */
      'html[data-tone] .wt-intro,html[data-tone] .wt-toolbar,html[data-tone] .wt-card,html[data-tone] .wt-guide,html[data-tone] .wt-arcade-cta,html[data-tone] .wt-modal-inner{background:var(--bento,#161618)!important;border-color:var(--line-2,rgba(255,255,255,.14))!important;color:var(--ink-2,#D2D2D7)!important;font-family:var(--font-sans,"Pretendard Variable",Pretendard,sans-serif)!important}',
      'html[data-tone] .wt-intro strong,html[data-tone] .wt-card-title,html[data-tone] .wt-guide h2,html[data-tone] .wt-guide-card strong,html[data-tone] .wt-modal-title{color:var(--ink,#F5F5F7)!important}',
      'html[data-tone] .wt-guide-card,html[data-tone] .wt-btn,html[data-tone] .wt-chip,html[data-tone] .wt-ep-tag,html[data-tone] .wt-modal-close{background:var(--surf,#1E1E22)!important;border-color:var(--line-2,rgba(255,255,255,.15))!important;color:var(--ink-2,#D2D2D7)!important;border-radius:999px!important;border-width:1px!important;font-family:var(--font-sans,sans-serif)!important}',
      'html[data-tone] .wt-guide-card{border-radius:14px!important}',
      'html[data-tone] .wt-btn.is-on,html[data-tone] .wt-chip.is-on{background:var(--brass-soft,rgba(216,176,122,.16))!important;border-color:var(--brass,#D8B07A)!important;color:var(--brass-txt,#D8B07A)!important}',
      'html[data-tone] .wt-count-badge,html[data-tone] .wt-read-link{background:var(--brass-soft,rgba(216,176,122,.14))!important;border-color:rgba(216,176,122,.35)!important;color:var(--brass-txt,#D8B07A)!important}',
      'html[data-tone] .wt-snippet,html[data-tone] .wt-ep-date{color:var(--mute,#94959D)!important}',
      'html[data-tone] .wt-guide-card a{color:var(--brass-txt,#D8B07A)!important}',
      '.wt-fs-cta{display:flex;width:max-content;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--brass,#D8B07A);background:var(--brass-soft,rgba(216,176,122,.16));color:var(--brass-txt,#D8B07A);font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;margin:0 0 14px}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'tavComicBookStyles';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function getUniqueEpisodes(vol) {
    var seenKeys = {};
    var uniqueEntries = [];
    (vol.pages || []).forEach(function (pg) {
      var k = pg.badge + '|' + pg.title;
      if (!seenKeys[k]) {
        seenKeys[k] = true;
        uniqueEntries.push(pg);
      }
    });
    return uniqueEntries;
  }

  function renderEndpaperHtml(vol) {
    var uniqueEntries = getUniqueEpisodes(vol);
    var tocRows = uniqueEntries.map(function (pg) {
      return '<button type="button" class="cbk-ep-row" data-jump-page="' + pg.p + '">' +
        '<span>' + esc(pg.badge + ' · ' + pg.title) + '</span>' +
        '<span>P.' + pad2(pg.p) + '</span>' +
      '</button>';
    }).join('');
    return '<div class="cbk-endpaper">' +
      '<div class="cbk-ep-box">' +
        '<span class="cbk-ep-badge">' + esc(vol.badge + ' 단행본 속표지') + '</span>' +
        '<h4 class="cbk-ep-title">' + esc(vol.title) + '</h4>' +
        '<p class="cbk-ep-desc">' + esc(vol.subtitle) + '</p>' +
        '<div class="cbk-ep-toc-head"><span>전체 목차 (' + uniqueEntries.length + '편)</span><span>클릭해 바로 이동</span></div>' +
        '<div class="cbk-ep-toc">' + tocRows + '</div>' +
        '<div class="cbk-ep-foot">우측 표지를 누르면 1쪽부터 펼쳐집니다 (전 ' + vol.pageCount + '쪽)</div>' +
      '</div>' +
    '</div>';
  }

  function renderBlankBackpaperHtml(vol, nextVol) {
    var nextBtn = nextVol
      ? '<button type="button" class="cbk-ep-row" data-pick-vol="' + esc(nextVol.id) + '"><span>다음 권: ' + esc(nextVol.badge + ' · ' + nextVol.title) + '</span><span>' + nextVol.pageCount + '쪽</span></button>'
      : '';
    return '<div class="cbk-endpaper">' +
      '<div class="cbk-ep-box">' +
        '<span class="cbk-ep-badge">' + esc(vol.badge + ' 완독') + '</span>' +
        '<h4 class="cbk-ep-title">' + esc(vol.title + ' — 끝') + '</h4>' +
        '<p class="cbk-ep-desc">이 단행본(' + vol.pageCount + '쪽)의 마지막 페이지입니다. 처음 표지로 돌아가거나 다음 주제의 단행본을 꺼내 보실 수 있습니다.</p>' +
        '<button type="button" class="cbk-ep-row" data-jump-page="0"><span>표지부터 다시 펼치기</span><span>P.00</span></button>' +
        nextBtn +
        '<div class="cbk-ep-foot">아빠의 쉬운 게임 그래픽 &amp; 나스 일기 출판부</div>' +
      '</div>' +
    '</div>';
  }

  function centerActiveChip(container, activeSelector) {
    if (!container) return;
    var active = container.querySelector(activeSelector);
    if (!active) return;
    var targetLeft = active.offsetLeft - Math.max(0, (container.clientWidth - active.offsetWidth) / 2);
    container.scrollLeft = Math.max(0, targetLeft);
  }

  function createReaderWidget(mountEl, manifest, initOpts) {
    injectStyles();
    bindGlobalListenersOnce();
    var vols = manifest.volumes || [];
    if (!vols.length) return null;

    var curVol = vols.find(function (v) { return v.id === initOpts.volId; }) || vols[0];
    var initStart = typeof initOpts.startPage === 'number' ? initOpts.startPage : 1;
    var state = {
      vol: curVol,
      mode: isMobileViewport() ? 'single' : (initOpts.defaultMode || 'spread'),
      manualMode: false,
      cursor: initStart,
      selectedPage: initStart,
      soundOn: loadSoundPref(),
      animating: false,
      animTarget: null,
      showShelf: !!initOpts.showShelf,
      fullscreen: false,
      fsHudHidden: false,
      fsDrawer: null,
      fsZoom: 1,
      fsPanX: 0,
      fsPanY: 0,
      fsAnimDir: ''
    };

    var animTimer = null;
    var swapTimer = null;
    var fsEl = null;
    var fsAbort = null;
    var fsPrevFocus = null;
    var inertNodes = [];
    var persistPos = !!initOpts.persistPos;

    function syncStripFade(el) {
      if (el) el.classList.toggle('is-more-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    }

    function getNextVolume() {
      var idx = vols.findIndex(function (v) { return v.id === state.vol.id; });
      if (idx < 0 || vols.length < 2) return null;
      return vols[(idx + 1) % vols.length];
    }

    function effectiveMode(forFullscreen) {
      if (forFullscreen && isNarrowFullscreen()) return 'single';
      return state.mode;
    }

    function normalizeCursor(c, modeOverride) {
      var maxP = state.vol.pageCount;
      var m = modeOverride || state.mode;
      if (c <= 0) return 0;
      if (c > maxP) c = maxP;
      if (m === 'spread') {
        return (c % 2 === 0) ? (c - 1) : c;
      }
      return c;
    }
    state.cursor = normalizeCursor(state.cursor);

    function maxStepCursor(modeOverride) {
      var m = modeOverride || state.mode;
      if (m === 'spread') {
        var total = state.vol.pageCount;
        return (total % 2 === 0) ? (total - 1) : total;
      }
      return state.vol.pageCount;
    }

    function cancelAllTimers() {
      if (animTimer) { clearTimeout(animTimer); animTimer = null; }
      if (swapTimer) { clearTimeout(swapTimer); swapTimer = null; }
      state.animating = false;
      state.animTarget = null;
    }

    function commitPendingTurn() {
      if (animTimer) {
        clearTimeout(animTimer);
        animTimer = null;
        if (state.animTarget != null) {
          state.cursor = state.animTarget;
          state.selectedPage = state.animTarget;
        }
        state.animating = false;
        state.animTarget = null;
      }
      if (swapTimer) {
        clearTimeout(swapTimer);
        swapTimer = null;
      }
    }

    var shell = document.createElement('section');
    shell.className = 'cbk-shell';
    shell.setAttribute('aria-label', '종이 만화책 단행본 리더');
    mountEl.appendChild(shell);

    function getPageObj(pNo) {
      if (pNo <= 0) return { p: 0, img: state.vol.cover, badge: '표지', title: state.vol.title, slug: '', postUrl: '' };
      return state.vol.pages[pNo - 1] || null;
    }

    function renderPageSlotHtml(pNo, side, allowCorner) {
      var corner = allowCorner
        ? (side === 'left' ? '<span class="cbk-corner cbk-corner--l"></span>' : '<span class="cbk-corner cbk-corner--r"></span>')
        : '';
      if (pNo < 0) {
        return renderEndpaperHtml(state.vol) + corner;
      }
      if (pNo === 0) {
        return '<img src="' + esc(imgUrl(state.vol.cover)) + '" alt="' + esc(state.vol.title + ' 단행본 표지') + '"/>' + corner;
      }
      var pg = getPageObj(pNo);
      if (!pg) {
        return renderBlankBackpaperHtml(state.vol, getNextVolume()) + corner;
      }
      return '<img src="' + esc(imgUrl(pg.img)) + '" alt="' + esc(state.vol.title + ' ' + pg.badge + ' ' + pg.title) + '"/>' + corner;
    }

    function preloadNeighbors() {
      [-2, -1, 1, 2, 3].forEach(function (d) {
        var pg = getPageObj(state.cursor + d);
        if (pg && pg.img) {
          var im = new Image();
          im.src = imgUrl(pg.img);
        }
      });
    }

    function buildEpisodeStatus(modeForView) {
      var isSingle = modeForView === 'single';
      var curPg = getPageObj(state.cursor === 0 ? 0 : state.cursor);
      var rightPg = (!isSingle && state.cursor > 0) ? getPageObj(state.cursor + 1) : null;

      var rangeTxt = state.cursor === 0
        ? ('표지 / 전 ' + state.vol.pageCount + '쪽')
        : (isSingle
            ? ('P.' + pad2(state.cursor) + ' / 전 ' + state.vol.pageCount + '쪽')
            : ('P.' + pad2(state.cursor) + (rightPg ? '–' + pad2(rightPg.p) : '') + ' / 전 ' + state.vol.pageCount + '쪽'));

      if (state.cursor === 0) {
        return {
          rangeTxt: rangeTxt,
          shortRangeTxt: '표지 / ' + state.vol.pageCount + '쪽',
          titleText: state.vol.badge + ' · ' + state.vol.title,
          linksHtml: '',
          compactLinksHtml: ''
        };
      }

      var sameEpisode = !rightPg || (curPg && rightPg && curPg.badge === rightPg.badge && curPg.postUrl === rightPg.postUrl);
      var titleText = '';
      var linkCandidates = [];
      if (sameEpisode) {
        var p = curPg || rightPg;
        titleText = p ? (p.badge + ' · ' + p.title) : state.vol.title;
        if (p && p.postUrl) linkCandidates.push({ label: '이 화 본문 설명으로 이동', href: p.postUrl });
      } else {
        // Two distinct episodes visible side by side in spread mode — show both cleanly and never hide right-page link!
        var focusedRight = rightPg && state.selectedPage === rightPg.p;
        titleText = focusedRight
          ? (rightPg.badge + ' · ' + rightPg.title + (curPg ? '  |  좌: ' + curPg.badge : ''))
          : ((curPg ? curPg.badge + ' · ' + curPg.title : '') + (rightPg ? '  |  우: ' + rightPg.badge + ' · ' + rightPg.title : ''));
        if (curPg && curPg.postUrl) linkCandidates.push({ label: curPg.badge + ' 본문', href: curPg.postUrl });
        if (rightPg && rightPg.postUrl) linkCandidates.push({ label: rightPg.badge + ' 본문', href: rightPg.postUrl });
      }

      var curPath = initOpts.currentSlug || '';
      var isCompact = isNarrowFullscreen();
      var extSvg = '<svg viewBox="0 0 20 20" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-left:3px;vertical-align:-1px"><path d="M7 5h8v8M15 5 6 14"/></svg>';
      var linksHtml = linkCandidates
        .filter(function (lk) { return lk.href && (!curPath || curPath !== lk.href); })
        .map(function (lk) {
          return '<a class="cbk-post-link" href="' + esc(lk.href) + '">' + esc(lk.label) + extSvg + '</a>';
        }).join('');
      var compactLinksHtml = linkCandidates
        .filter(function (lk) { return lk.href && (!curPath || curPath !== lk.href); })
        .map(function (lk) {
          var lbl = isCompact && linkCandidates.length === 1 ? '본문' : lk.label;
          return '<a class="cbk-post-link" href="' + esc(lk.href) + '" title="' + esc(lk.label) + '">' + esc(lbl) + extSvg + '</a>';
        }).join('');

      var shortRangeTxt = state.cursor === 0
        ? ('표지 / ' + state.vol.pageCount + '쪽')
        : (isSingle
            ? ('P.' + pad2(state.cursor) + ' / ' + state.vol.pageCount)
            : ('P.' + pad2(state.cursor) + (rightPg ? '–' + pad2(rightPg.p) : '') + ' / ' + state.vol.pageCount));

      return { rangeTxt: rangeTxt, shortRangeTxt: shortRangeTxt, titleText: titleText, linksHtml: linksHtml, compactLinksHtml: compactLinksHtml };
    }

    function render() {
      var v = state.vol;
      shell.style.setProperty('--cbk-accent', v.accent || '#B62A20');
      var isSingle = state.mode === 'single';
      var maxC = maxStepCursor();
      var canPrev = state.cursor > 0;
      var canNext = state.cursor < maxC;

      var shelfHtml = '';
      if (state.showShelf) {
        if (vols.length <= 9) {
          shelfHtml = '<div class="cbk-shelf--spines" role="group" aria-label="주제별 단행본 책등 서가">' +
            vols.map(function (item) {
              var on = item.id === v.id;
              var shortSpine = item.spine || item.title.slice(0, 6);
              return '<button type="button" class="cbk-spine" aria-pressed="' + (on ? 'true' : 'false') + '" style="--chip-c:' + esc(item.accent) + '" data-pick-vol="' + esc(item.id) + '" title="' + esc(item.badge + ' · ' + item.title + ' (' + item.pageCount + '쪽)') + '">' +
                '<span class="cbk-spine__no">' + esc(item.volNo ? ('0' + item.volNo).slice(-2) : item.badge) + '</span>' +
                '<span class="cbk-spine__t">' + esc(shortSpine) + '</span>' +
                '<span class="cbk-spine__n">' + item.pageCount + '쪽</span>' +
              '</button>';
            }).join('') +
          '</div>';
        } else {
          shelfHtml = '<div class="cbk-shelf" role="group" aria-label="주제별 분리 만화책 서가">' +
            vols.map(function (item) {
              var on = item.id === v.id;
              return '<button type="button" aria-pressed="' + (on ? 'true' : 'false') + '" class="cbk-spine-chip' + (on ? ' is-active' : '') + '" style="--chip-c:' + esc(item.accent) + '" data-pick-vol="' + esc(item.id) + '">' +
                '<span class="cbk-spine-dot"></span>' +
                '<span>' + esc(item.badge + ' · ' + item.title) + '</span>' +
                '<span class="cbk-spine-cnt">' + item.pageCount + '쪽</span>' +
              '</button>';
            }).join('') +
          '</div>';
        }
      }

      var stageHtml = '';
      if (isSingle) {
        stageHtml = '<div class="cbk-page cbk-page--right" data-single-stage="1" title="좌측: 이전 · 가운데: 전체화면 · 우측: 다음">' +
          renderPageSlotHtml(state.cursor, 'right', canNext) +
          '<button type="button" class="cbk-single-fs-pill" data-act="fullscreen" aria-label="전체화면으로 보기">' +
            '<svg class="cbk-ic" viewBox="0 0 20 20"><path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5"/></svg>' +
            '<span>전체화면</span>' +
          '</button>' +
        '</div>';
      } else {
        var leftNo = state.cursor === 0 ? -1 : state.cursor;
        var rightNo = state.cursor === 0 ? 0 : (state.cursor + 1);
        stageHtml =
          '<div class="cbk-page cbk-page--left' + (canPrev ? '' : ' is-static') + '"' +
            (canPrev ? ' data-turn="prev" title="왼쪽 페이지를 누르면 이전 장으로 넘깁니다"' : '') + '>' +
            renderPageSlotHtml(leftNo, 'left', canPrev) +
          '</div>' +
          '<div class="cbk-page cbk-page--right' + (canNext ? '' : ' is-static') + '"' +
            (canNext ? ' data-turn="next" title="오른쪽 페이지를 누르면 다음 장으로 넘깁니다"' : '') + '>' +
            renderPageSlotHtml(rightNo, 'right', canNext) +
          '</div>';
      }

      var epStatus = buildEpisodeStatus(state.mode);
      var prevBadge = '';
      var chipsHtml = '<button type="button" class="cbk-pchip' + (state.cursor === 0 ? ' is-here' : '') + '"' + (state.cursor === 0 ? ' aria-current="page"' : '') + ' data-jump-page="0">표지</button>' +
        v.pages.map(function (pg) {
          var here = isSingle
            ? (state.cursor === pg.p)
            : (state.cursor > 0 && (pg.p === state.cursor || pg.p === state.cursor + 1));
          var pStr = 'P.' + pad2(pg.p);
          var lbl = (pg.badge !== prevBadge) ? (pg.badge + ' (' + pStr + ')') : pStr;
          prevBadge = pg.badge;
          return '<button type="button" class="cbk-pchip' + (here ? ' is-here' : '') + '"' + (here ? ' aria-current="page"' : '') + ' data-jump-page="' + pg.p + '">' +
            esc(lbl) +
          '</button>';
        }).join('');

      var nextVol = getNextVolume();
      var rightActionBtn = canNext
        ? '<button type="button" class="cbk-btn is-on" data-turn="next">다음 책장 넘기기</button>'
        : (nextVol
            ? '<button type="button" class="cbk-btn is-on" data-pick-vol="' + esc(nextVol.id) + '">다음 권 (' + esc(nextVol.badge) + ') →</button>'
            : '<button type="button" class="cbk-btn is-on" data-jump-page="0">표지로 돌아가기</button>');
      var restartBtn = !canNext
        ? '<button type="button" class="cbk-btn" data-jump-page="0">표지부터 다시</button>'
        : '';

      shell.innerHTML =
        '<div class="cbk-top">' +
          '<div class="cbk-vol-meta">' +
            '<div class="cbk-kicker-row">' +
              '<span class="cbk-vol-seal">' + esc(v.badge + ' · 독립 단행본') + '</span>' +
              '<span class="cbk-sep-note">주제별 분리 제본 · 전 ' + v.pageCount + '쪽</span>' +
            '</div>' +
            '<h3 class="cbk-vol-title">' + esc(v.title) + '</h3>' +
            '<p class="cbk-vol-sub">' + esc(v.subtitle) + '</p>' +
          '</div>' +
          '<div class="cbk-ctrls">' +
            '<button type="button" class="cbk-btn cbk-btn--fs" data-act="fullscreen">' +
              '<svg class="cbk-ic" viewBox="0 0 20 20"><path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5"/></svg>' +
              '<span>전체화면</span>' +
            '</button>' +
            '<button type="button" class="cbk-btn' + (state.showShelf ? ' is-on' : '') + '" data-act="toggle-shelf" aria-expanded="' + (state.showShelf ? 'true' : 'false') + '">' +
              '<svg class="cbk-ic" viewBox="0 0 20 20"><path d="M3 4h4v12H3zM8.5 4h4v12h-4zM14 5l3-.6v11.6l-3 .6z"/></svg>' +
              '<span><span class="cbk-mob-hide">다른 권 </span>서가 (' + vols.length + '권)</span>' +
            '</button>' +
            '<button type="button" class="cbk-btn" data-act="toggle-mode">' +
              '<span>' + (isSingle ? '양면 펼침 책 보기' : '한 쪽 크게 보기') + '</span>' +
            '</button>' +
            '<button type="button" class="cbk-btn' + (state.soundOn ? ' is-on' : '') + '" data-act="toggle-sound" aria-pressed="' + (state.soundOn ? 'true' : 'false') + '">' +
              '<span>책장 소리 ' + (state.soundOn ? '켬' : '끔') + '</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
        shelfHtml +
        '<div class="cbk-desk">' +
          '<div class="cbk-book-wrap' + (isSingle ? ' is-single' : '') + '">' +
            '<div class="cbk-spread">' +
              stageHtml +
              '<div class="cbk-spine-fold"></div>' +
              '<div class="cbk-under-shadow"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cbk-bar">' +
          '<div class="cbk-status">' +
            '<span class="cbk-pg-pill">' + esc(epStatus.rangeTxt) + '</span>' +
            '<span class="cbk-status-title">' + esc(epStatus.titleText) + '</span>' +
            (epStatus.linksHtml ? '<span class="cbk-post-links">' + epStatus.linksHtml + '</span>' : '') +
          '</div>' +
          '<div class="cbk-ctrls">' +
            '<button type="button" class="cbk-btn" data-turn="prev"' + (canPrev ? '' : ' disabled') + '>이전 책장</button>' +
            restartBtn +
            rightActionBtn +
          '</div>' +
        '</div>' +
        '<div class="cbk-pages-strip" role="group" aria-label="이 단행본 안의 페이지 바로가기">' + chipsHtml + '</div>';

      var pagesStrip = shell.querySelector('.cbk-pages-strip');
      var shelfStrip = shell.querySelector('.cbk-shelf');
      centerActiveChip(pagesStrip, '.cbk-pchip.is-here');
      centerActiveChip(shelfStrip, '.cbk-spine-chip.is-active');
      syncStripFade(pagesStrip);
      syncStripFade(shelfStrip);
      if (persistPos) saveReadPos(v.id, state.cursor);
      preloadNeighbors();

      if (state.fullscreen) renderFullscreen();
    }

    function applyFsZoomTransform(dragging) {
      if (!fsEl) return;
      var vp = fsEl.querySelector('.cbk-fs-viewport');
      if (!vp) return;
      vp.classList.toggle('is-dragging', !!dragging);
      if (state.fsZoom <= 1) {
        state.fsPanX = 0;
        state.fsPanY = 0;
        vp.style.transform = '';
      } else {
        var maxX = (fsEl.clientWidth || 390) * 0.42;
        var maxY = (fsEl.clientHeight || 800) * 0.42;
        state.fsPanX = Math.max(-maxX, Math.min(maxX, state.fsPanX));
        state.fsPanY = Math.max(-maxY, Math.min(maxY, state.fsPanY));
        vp.style.transform = 'translate3d(' + Math.round(state.fsPanX) + 'px,' + Math.round(state.fsPanY) + 'px,0) scale(' + state.fsZoom + ')';
      }
    }

    function renderFullscreen() {
      if (!state.fullscreen) return;
      var refocusAttr = null;
      if (fsEl && document.activeElement && fsEl.contains(document.activeElement)) {
        var ae = document.activeElement;
        if (ae.getAttribute('data-fs-turn')) refocusAttr = '[data-fs-turn="' + ae.getAttribute('data-fs-turn') + '"]';
        else if (ae.getAttribute('data-fs-act')) refocusAttr = '[data-fs-act="' + ae.getAttribute('data-fs-act') + '"]';
      }
      if (!fsEl) {
        fsEl = document.createElement('div');
        fsEl.className = 'cbk-fs';
        fsEl.setAttribute('role', 'dialog');
        fsEl.setAttribute('aria-modal', 'true');
        fsEl.setAttribute('aria-label', '만화책 전체화면 리더');
        bindFullscreenEvents(fsEl);
        document.body.appendChild(fsEl);
      }

      var v = state.vol;
      var fsMode = effectiveMode(true);
      var isSingle = fsMode === 'single';
      state.cursor = normalizeCursor(state.cursor, fsMode);
      var maxC = maxStepCursor(fsMode);
      var canPrev = state.cursor > 0;
      var canNext = state.cursor < maxC;
      var epStatus = buildEpisodeStatus(fsMode);

      fsEl.style.setProperty('--cbk-accent', v.accent || '#B62A20');
      fsEl.classList.toggle('is-hud-hidden', !!state.fsHudHidden && !state.fsDrawer);

      var bookHtml = '';
      var animCls = state.fsAnimDir === 'next' ? ' anim-next' : (state.fsAnimDir === 'prev' ? ' anim-prev' : '');
      state.fsAnimDir = '';

      if (isSingle) {
        bookHtml =
          '<div class="cbk-fs-book is-single' + animCls + '">' +
            '<div class="cbk-fs-slot">' + renderPageSlotHtml(state.cursor, 'right', false) + '</div>' +
          '</div>';
      } else {
        var leftNo = state.cursor === 0 ? -1 : state.cursor;
        var rightNo = state.cursor === 0 ? 0 : (state.cursor + 1);
        bookHtml =
          '<div class="cbk-fs-book is-spread' + animCls + '">' +
            '<div class="cbk-fs-slot">' + renderPageSlotHtml(leftNo, 'left', false) + '</div>' +
            '<div class="cbk-fs-slot">' + renderPageSlotHtml(rightNo, 'right', false) + '</div>' +
          '</div>';
      }

      var drawerHtml = '';
      if (state.fsDrawer === 'vols') {
        drawerHtml =
          '<div class="cbk-fs-drawer-bg" data-fs-act="close-drawer">' +
            '<div class="cbk-fs-drawer" role="region" aria-label="다른 권 선택">' +
              '<div class="cbk-fs-drawer-h"><strong>주제별 단행본 서가 (' + vols.length + '권)</strong><button type="button" class="cbk-fs-btn" data-fs-act="close-drawer">닫기</button></div>' +
              '<div class="cbk-fs-drawer-body">' +
                vols.map(function (item) {
                  var on = item.id === v.id;
                  return '<button type="button" class="cbk-fs-volitem' + (on ? ' is-active' : '') + '" style="--vc:' + esc(item.accent) + '" data-fs-pick-vol="' + esc(item.id) + '">' +
                    '<img src="' + esc(imgUrl(item.cover)) + '" alt=""/>' +
                    '<div class="cbk-fs-volitem-txt">' +
                      '<b>' + esc(item.badge + ' · ' + item.title) + '</b>' +
                      '<span>' + esc(item.subtitle) + ' (' + item.pageCount + '쪽)</span>' +
                    '</div>' +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>';
      } else if (state.fsDrawer === 'toc') {
        var uniqueEps = getUniqueEpisodes(v);
        var tocBtns = '<button type="button" class="cbk-fs-tocitem' + (state.cursor === 0 ? ' is-here' : '') + '" data-fs-jump="0"><span>단행본 표지</span><span>P.00</span></button>' +
          uniqueEps.map(function (pg) {
            var here = isSingle
              ? (state.cursor === pg.p)
              : (state.cursor > 0 && (pg.p === state.cursor || pg.p === state.cursor + 1));
            return '<button type="button" class="cbk-fs-tocitem' + (here ? ' is-here' : '') + '" data-fs-jump="' + pg.p + '">' +
              '<span>' + esc(pg.badge + ' · ' + pg.title) + '</span>' +
              '<span>P.' + pad2(pg.p) + '</span>' +
            '</button>';
          }).join('');
        drawerHtml =
          '<div class="cbk-fs-drawer-bg" data-fs-act="close-drawer">' +
            '<div class="cbk-fs-drawer" role="region" aria-label="목차 이동">' +
              '<div class="cbk-fs-drawer-h">' +
                '<strong>' + esc(v.badge + ' · 전체 목차 (' + v.pageCount + '쪽)') + '</strong>' +
                '<div class="cbk-fs-drawer-acts">' +
                  '<button type="button" class="cbk-fs-btn' + (state.soundOn ? ' is-on' : '') + '" data-fs-act="toggle-sound" aria-pressed="' + (state.soundOn ? 'true' : 'false') + '">소리 ' + (state.soundOn ? '켬' : '끔') + '</button>' +
                  '<button type="button" class="cbk-fs-btn" data-fs-act="close-drawer">닫기</button>' +
                '</div>' +
              '</div>' +
              '<div class="cbk-fs-drawer-body"><div class="cbk-fs-tocgrid">' + tocBtns + '</div></div>' +
            '</div>' +
          '</div>';
      }

      var nextVol = getNextVolume();
      var nextLabel = state.cursor === 0 ? '1쪽 펼치기 ›' : '다음 ›';
      var nextActionBtn = canNext
        ? '<button type="button" class="cbk-fs-navbtn is-primary" data-fs-turn="next">' + nextLabel + '</button>'
        : (nextVol
            ? '<button type="button" class="cbk-fs-navbtn is-primary" data-fs-pick-vol="' + esc(nextVol.id) + '">' + esc(nextVol.badge) + ' ›</button>'
            : '<button type="button" class="cbk-fs-navbtn is-primary" data-fs-jump="0">표지 ↺</button>');

      var showHintNow = isSingle && !hasSeenFsHint() && !state.fsHudHidden && !state.fsDrawer;
      var hintHtml = showHintNow
        ? '<div class="cbk-fs-hint-toast">좌우로 밀어 넘기기 · 가운데 탭 메뉴 숨김</div>'
        : '';

      var progPct = v.pageCount > 0 ? Math.round((state.cursor / v.pageCount) * 100) : 0;

      fsEl.innerHTML =
        '<header class="cbk-fs-top">' +
          '<div class="cbk-fs-top-l">' +
            '<button type="button" class="cbk-fs-ibtn" data-fs-act="close" aria-label="전체화면 닫기" title="닫기">' +
              '<svg class="cbk-ic" viewBox="0 0 20 20"><path d="M12.5 4.5L7 10l5.5 5.5"/></svg>' +
              '<span class="cbk-fs-desk-only">닫기</span>' +
            '</button>' +
            '<button type="button" class="cbk-fs-ibtn cbk-fs-volbtn" data-fs-act="toggle-vols" aria-expanded="' + (state.fsDrawer === 'vols' ? 'true' : 'false') + '">' +
              '<span class="cbk-fs-dot"></span>' +
              '<span class="cbk-fs-voltxt">' + esc(v.badge + ' · ' + v.title) + '</span>' +
              '<svg class="cbk-fs-chev" viewBox="0 0 20 20"><path d="M5.5 7.5L10 12l4.5-4.5"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="cbk-fs-top-r">' +
            '<button type="button" class="cbk-fs-ibtn' + (state.fsDrawer === 'toc' ? ' is-on' : '') + '" data-fs-act="toggle-toc">목차</button>' +
            '<button type="button" class="cbk-fs-ibtn' + (state.fsZoom > 1 ? ' is-on' : '') + '" data-fs-act="toggle-zoom" aria-label="확대 전환">' + (state.fsZoom > 1 ? '1x' : '2x') + '</button>' +
            '<button type="button" class="cbk-fs-ibtn cbk-fs-desk-only" data-fs-act="toggle-mode">' + (isSingle ? '양면' : '한쪽') + '</button>' +
            '<button type="button" class="cbk-fs-ibtn cbk-fs-desk-only' + (state.soundOn ? ' is-on' : '') + '" data-fs-act="toggle-sound" aria-label="책장 소리 ' + (state.soundOn ? '켬' : '끔') + '" aria-pressed="' + (state.soundOn ? 'true' : 'false') + '">' +
              '<svg class="cbk-ic" viewBox="0 0 20 20">' +
                (state.soundOn
                  ? '<path d="M3 8h3l4-3v10l-4-3H3zM13.5 7.5a4 4 0 0 1 0 5M15.8 5.2a7 7 0 0 1 0 9.6"/>'
                  : '<path d="M3 8h3l4-3v10l-4-3H3zM13 8l4 4M17 8l-4 4"/>') +
              '</svg>' +
              '<span>소리 ' + (state.soundOn ? '켬' : '끔') + '</span>' +
            '</button>' +
          '</div>' +
        '</header>' +
        '<div class="cbk-fs-stage">' +
          (canPrev ? '<button type="button" class="cbk-fs-sidehint cbk-fs-sidehint--l" data-fs-turn="prev" aria-label="이전 페이지">‹</button>' : '') +
          '<div class="cbk-fs-viewport">' + bookHtml + '</div>' +
          (canNext ? '<button type="button" class="cbk-fs-sidehint cbk-fs-sidehint--r" data-fs-turn="next" aria-label="다음 페이지">›</button>' : '') +
          hintHtml +
          '<button type="button" class="cbk-fs-hud-pill" data-fs-act="show-hud">' + esc(epStatus.shortRangeTxt) + ' · 메뉴</button>' +
        '</div>' +
        '<footer class="cbk-fs-bot">' +
          '<div class="cbk-fs-scrub-wrap">' +
            '<input type="range" class="cbk-fs-range" style="--cbk-prog:' + progPct + '%" min="0" max="' + v.pageCount + '" value="' + state.cursor + '" aria-label="페이지 이동 슬라이더"/>' +
          '</div>' +
          '<div class="cbk-fs-bot-row">' +
            '<button type="button" class="cbk-fs-navbtn" data-fs-turn="prev"' + (canPrev ? '' : ' disabled') + '>‹ 이전</button>' +
            '<div class="cbk-fs-bot-mid">' +
              '<button type="button" class="cbk-fs-pgbtn" data-fs-act="toggle-toc" title="눌러서 목차 열기">' + esc(epStatus.shortRangeTxt) + '</button>' +
              '<span class="cbk-fs-meta-ttl">' + esc(epStatus.titleText) + '</span>' +
              (epStatus.compactLinksHtml ? '<span class="cbk-post-links">' + epStatus.compactLinksHtml + '</span>' : '') +
            '</div>' +
            nextActionBtn +
          '</div>' +
        '</footer>' +
        drawerHtml;

      if (showHintNow) {
        markFsHintSeen();
        var toastEl = fsEl.querySelector('.cbk-fs-hint-toast');
        if (toastEl) {
          setTimeout(function () { toastEl.classList.add('is-gone'); }, 2200);
        }
      }
      if (state.fsDrawer === 'toc') {
        var curToc = fsEl.querySelector('.cbk-fs-tocitem.is-here');
        if (curToc && curToc.scrollIntoView) {
          try { curToc.scrollIntoView({ block: 'center' }); } catch (e) {}
        }
      }

      applyFsZoomTransform(false);
      if (refocusAttr && fsEl) {
        var rf = fsEl.querySelector(refocusAttr);
        if (rf && !rf.disabled && rf.focus) { try { rf.focus({ preventScroll: true }); } catch (e) {} }
      }
    }

    function bindFullscreenEvents(root) {
      var dragStartX = 0;
      var dragStartY = 0;
      var dragStartTime = 0;
      var basePanX = 0;
      var basePanY = 0;
      var gestureMode = 'none';
      var pinchStartDist = 0;
      var pinchStartZoom = 1;
      var lastTapTime = 0;
      var centerTapTimer = null;
      var suppressClickUntil = 0;

      function touchDist(t1, t2) {
        var dx = t1.clientX - t2.clientX;
        var dy = t1.clientY - t2.clientY;
        return Math.sqrt(dx * dx + dy * dy);
      }

      function syncZoomBtnLabel() {
        var zb = root.querySelector('[data-fs-act="toggle-zoom"]');
        if (zb) {
          zb.textContent = state.fsZoom > 1.05 ? '1x' : '2x';
          zb.classList.toggle('is-on', state.fsZoom > 1.05);
        }
      }

      root.addEventListener('click', function (e) {
        // Links inside fullscreen (e.g. 본문 이동) navigate normally
        if (e.target.closest('a.cbk-post-link')) return;

        // 1) Volume pick & Page jump inside drawers / backpaper MUST be checked before backdrop close-drawer!
        var pickVol = e.target.closest('[data-fs-pick-vol], [data-pick-vol]');
        if (pickVol) {
          var vid = pickVol.getAttribute('data-fs-pick-vol') || pickVol.getAttribute('data-pick-vol');
          var found = vols.find(function (item) { return item.id === vid; });
          if (found) {
            cancelAllTimers();
            state.vol = found;
            state.cursor = 0;
            state.selectedPage = 0;
            state.fsDrawer = null;
            state.fsZoom = 1;
            state.fsPanX = 0;
            state.fsPanY = 0;
            if (state.soundOn) playPaperFlipSound();
            render();
          }
          return;
        }

        var jumpEl = e.target.closest('[data-fs-jump], [data-jump-page]');
        if (jumpEl) {
          var jp = parseInt(jumpEl.getAttribute('data-fs-jump') || jumpEl.getAttribute('data-jump-page') || '0', 10);
          var fsMode = effectiveMode(true);
          var norm = jp <= 0 ? 0 : normalizeCursor(jp, fsMode);
          state.fsDrawer = null;
          state.fsZoom = 1;
          state.fsPanX = 0;
          state.fsPanY = 0;
          state.fsAnimDir = norm > state.cursor ? 'next' : (norm < state.cursor ? 'prev' : '');
          state.cursor = norm;
          state.selectedPage = jp;
          if (state.soundOn) playPaperFlipSound();
          render();
          return;
        }

        var actEl = e.target.closest('[data-fs-act]');
        if (actEl) {
          var act = actEl.getAttribute('data-fs-act');
          if (act === 'close-drawer') {
            if (actEl.classList.contains('cbk-fs-drawer-bg') && e.target !== actEl) return;
            state.fsDrawer = null;
            renderFullscreen();
            return;
          }
          if (act === 'close') { closeFullscreen(false); return; }
          if (act === 'show-hud') { state.fsHudHidden = false; renderFullscreen(); return; }
          if (act === 'toggle-vols') { state.fsDrawer = state.fsDrawer === 'vols' ? null : 'vols'; renderFullscreen(); return; }
          if (act === 'toggle-toc') { state.fsDrawer = state.fsDrawer === 'toc' ? null : 'toc'; renderFullscreen(); return; }
          if (act === 'toggle-zoom') {
            state.fsZoom = state.fsZoom > 1.05 ? 1 : 2.1;
            state.fsPanX = 0;
            state.fsPanY = 0;
            renderFullscreen();
            return;
          }
          if (act === 'toggle-mode') {
            state.manualMode = true;
            state.mode = state.mode === 'spread' ? 'single' : 'spread';
            state.cursor = normalizeCursor(state.cursor);
            render();
            return;
          }
          if (act === 'toggle-sound') {
            state.soundOn = !state.soundOn;
            saveSoundPref(state.soundOn);
            if (state.soundOn) playPaperFlipSound();
            render();
            return;
          }
          return;
        }

        var turnEl = e.target.closest('[data-fs-turn]');
        if (turnEl) {
          var dir = turnEl.getAttribute('data-fs-turn');
          if (dir === 'next') turnNext();
          else if (dir === 'prev') turnPrev();
          return;
        }

        // Stage tap zones: Left 22% = Prev, Right 22% = Next, Center 56% = Pure-Paper Immersive Mode (double-tap = 2x zoom)
        var stage = e.target.closest('.cbk-fs-stage');
        if (stage && !e.target.closest('button') && !e.target.closest('.cbk-ep-toc')) {
          if (Date.now() < suppressClickUntil) return;
          var rect = stage.getBoundingClientRect();
          var relX = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
          var now = Date.now();
          if (relX < 0.22 && state.fsZoom <= 1.05) {
            if (centerTapTimer) { clearTimeout(centerTapTimer); centerTapTimer = null; }
            turnPrev();
          } else if (relX > 0.78 && state.fsZoom <= 1.05) {
            if (centerTapTimer) { clearTimeout(centerTapTimer); centerTapTimer = null; }
            turnNext();
          } else {
            if (now - lastTapTime < 260) {
              lastTapTime = 0;
              if (centerTapTimer) { clearTimeout(centerTapTimer); centerTapTimer = null; }
              state.fsZoom = state.fsZoom > 1.05 ? 1 : 2.1;
              state.fsPanX = 0;
              state.fsPanY = 0;
              renderFullscreen();
            } else {
              lastTapTime = now;
              centerTapTimer = setTimeout(function () {
                centerTapTimer = null;
                state.fsHudHidden = !state.fsHudHidden;
                if (fsEl) fsEl.classList.toggle('is-hud-hidden', state.fsHudHidden);
              }, 220);
            }
          }
        }
      });

      root.addEventListener('input', function (e) {
        if (!e.target.classList.contains('cbk-fs-range')) return;
        var val = parseInt(e.target.value || '0', 10);
        var pct = state.vol.pageCount > 0 ? Math.round((val / state.vol.pageCount) * 100) : 0;
        e.target.style.setProperty('--cbk-prog', pct + '%');
        var pgBtn = root.querySelector('.cbk-fs-pgbtn');
        if (pgBtn) {
          pgBtn.textContent = val === 0 ? ('표지 / ' + state.vol.pageCount + '쪽') : ('P.' + pad2(val) + ' / ' + state.vol.pageCount);
        }
      });

      root.addEventListener('change', function (e) {
        if (!e.target.classList.contains('cbk-fs-range')) return;
        var val = parseInt(e.target.value || '0', 10);
        var fsMode = effectiveMode(true);
        state.cursor = val <= 0 ? 0 : normalizeCursor(val, fsMode);
        state.selectedPage = val;
        state.fsZoom = 1;
        state.fsPanX = 0;
        state.fsPanY = 0;
        if (state.soundOn) playPaperFlipSound();
        render();
      });

      root.addEventListener('touchstart', function (e) {
        if (!e.target.closest('.cbk-fs-stage') || e.target.closest('button') || e.target.closest('.cbk-ep-toc')) return;
        if (e.touches && e.touches.length === 2) {
          gestureMode = 'pinch';
          pinchStartDist = Math.max(10, touchDist(e.touches[0], e.touches[1]));
          pinchStartZoom = state.fsZoom;
          suppressClickUntil = Date.now() + 450;
          return;
        }
        if (e.touches && e.touches.length === 1) {
          dragStartX = e.touches[0].clientX;
          dragStartY = e.touches[0].clientY;
          dragStartTime = Date.now();
          basePanX = state.fsPanX;
          basePanY = state.fsPanY;
          gestureMode = state.fsZoom > 1.05 ? 'pan' : 'tap';
        }
      }, { passive: true });

      root.addEventListener('touchmove', function (e) {
        if (gestureMode === 'pinch' && e.touches && e.touches.length === 2) {
          var dist = touchDist(e.touches[0], e.touches[1]);
          state.fsZoom = Math.max(1, Math.min(3, pinchStartZoom * (dist / pinchStartDist)));
          applyFsZoomTransform(true);
          syncZoomBtnLabel();
          return;
        }
        if (!e.touches || e.touches.length !== 1) return;
        var dx = e.touches[0].clientX - dragStartX;
        var dy = e.touches[0].clientY - dragStartY;
        if (gestureMode === 'pan') {
          if (Math.abs(dx) > 6 || Math.abs(dy) > 6) suppressClickUntil = Date.now() + 360;
          state.fsPanX = basePanX + dx;
          state.fsPanY = basePanY + dy;
          applyFsZoomTransform(true);
          return;
        }
        if (gestureMode === 'tap' && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          gestureMode = 'swipe';
          suppressClickUntil = Date.now() + 380;
        }
        if (gestureMode === 'swipe') {
          var bookEl = root.querySelector('.cbk-fs-book');
          if (bookEl) {
            var fsMode = effectiveMode(true);
            var atStart = state.cursor <= 0 && dx > 0;
            var atEnd = state.cursor >= maxStepCursor(fsMode) && dx < 0;
            var visualDx = (atStart || atEnd) ? (dx * 0.24) : dx;
            bookEl.classList.add('is-swiping');
            bookEl.style.transform = 'translate3d(' + Math.round(visualDx) + 'px,0,0)';
          }
        }
      }, { passive: true });

      root.addEventListener('touchend', function (e) {
        if (gestureMode === 'pinch') {
          if (!e.touches || e.touches.length === 0) {
            gestureMode = 'none';
            if (state.fsZoom < 1.12) {
              state.fsZoom = 1;
              state.fsPanX = 0;
              state.fsPanY = 0;
            }
            applyFsZoomTransform(false);
            syncZoomBtnLabel();
          }
          return;
        }
        if (gestureMode === 'pan') {
          gestureMode = 'none';
          applyFsZoomTransform(false);
          return;
        }
        if (gestureMode === 'swipe') {
          gestureMode = 'none';
          suppressClickUntil = Date.now() + 360;
          var dx = (e.changedTouches && e.changedTouches.length) ? (e.changedTouches[0].clientX - dragStartX) : 0;
          var dt = Math.max(1, Date.now() - dragStartTime);
          var vel = Math.abs(dx) / dt;
          var bookEl = root.querySelector('.cbk-fs-book');
          var fsMode = effectiveMode(true);
          var maxC = maxStepCursor(fsMode);
          if ((dx < -52 || (dx < -24 && vel > 0.35)) && state.cursor < maxC) {
            if (bookEl) { bookEl.classList.remove('is-swiping'); bookEl.style.transform = ''; }
            turnNext();
          } else if ((dx > 52 || (dx > 24 && vel > 0.35)) && state.cursor > 0) {
            if (bookEl) { bookEl.classList.remove('is-swiping'); bookEl.style.transform = ''; }
            turnPrev();
          } else if (bookEl) {
            bookEl.classList.remove('is-swiping');
            bookEl.style.transform = 'translate3d(0,0,0)';
            setTimeout(function () { if (bookEl) bookEl.style.transform = ''; }, 230);
          }
          return;
        }
        gestureMode = 'none';
      }, { passive: true });

      // Desktop mouse drag panning when zoomed in (cleaned up on close via AbortController)
      var mouseDragging = false;
      var sigOpt = fsAbort ? { signal: fsAbort.signal } : undefined;
      root.addEventListener('mousedown', function (e) {
        if (state.fsZoom <= 1.05 || e.button !== 0 || !e.target.closest('.cbk-fs-stage') || e.target.closest('button')) return;
        mouseDragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        basePanX = state.fsPanX;
        basePanY = state.fsPanY;
      });
      global.addEventListener('mousemove', function (e) {
        if (!mouseDragging) return;
        var dx = e.clientX - dragStartX;
        var dy = e.clientY - dragStartY;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) suppressClickUntil = Date.now() + 300;
        state.fsPanX = basePanX + dx;
        state.fsPanY = basePanY + dy;
        applyFsZoomTransform(true);
      }, sigOpt);
      global.addEventListener('mouseup', function () {
        if (!mouseDragging) return;
        mouseDragging = false;
        applyFsZoomTransform(false);
      }, sigOpt);
    }

    function openFullscreen(tryNativeApi) {
      cancelAllTimers();
      syncViewportHeight();
      if (activeFullscreenApi && activeFullscreenApi !== api) {
        activeFullscreenApi.closeFullscreen(true);
      }
      fsPrevFocus = document.activeElement;
      if (typeof AbortController !== 'undefined') fsAbort = new AbortController();
      state.fullscreen = true;
      state.fsHudHidden = false;
      state.fsDrawer = null;
      state.fsZoom = 1;
      state.fsPanX = 0;
      state.fsPanY = 0;
      activeFullscreenApi = api;
      api._usedNativeFs = !!tryNativeApi;
      lockBodyScroll();
      renderFullscreen();
      // Mark background body children inert so Tab stays trapped inside the modal dialog
      inertNodes = [];
      Array.prototype.slice.call(document.body.children).forEach(function (ch) {
        if (ch !== fsEl && !ch.inert) {
          ch.inert = true;
          inertNodes.push(ch);
        }
      });
      if (fsEl) {
        var closeBtn = fsEl.querySelector('[data-fs-act="close"]');
        if (closeBtn && closeBtn.focus) { try { closeBtn.focus({ preventScroll: true }); } catch (e) {} }
      }
      if (tryNativeApi && fsEl) tryRequestNativeFullscreen(fsEl);
      try {
        if (!fsPushedHistory && global.history && global.history.pushState) {
          global.history.pushState({ cbkFs: true }, '');
          fsPushedHistory = true;
        }
      } catch (e) {}
    }

    function closeFullscreen(fromPopstate, skipHistoryBack) {
      if (!state.fullscreen) return;
      state.fullscreen = false;
      state.fsDrawer = null;
      state.fsZoom = 1;
      state.fsPanX = 0;
      state.fsPanY = 0;
      api._usedNativeFs = false;
      if (activeFullscreenApi === api) activeFullscreenApi = null;
      if (fsAbort) { try { fsAbort.abort(); } catch (e) {} fsAbort = null; }
      tryExitNativeFullscreen();
      inertNodes.forEach(function (ch) { ch.inert = false; });
      inertNodes = [];
      if (fsEl && fsEl.parentNode) fsEl.parentNode.removeChild(fsEl);
      fsEl = null;
      unlockBodyScroll();
      if (!state.manualMode) {
        state.mode = isMobileViewport() ? 'single' : (initOpts.defaultMode || 'spread');
        state.cursor = normalizeCursor(state.cursor);
      }
      if (!fromPopstate && !skipHistoryBack && fsPushedHistory) {
        fsPushedHistory = false;
        try {
          if (global.history && global.history.state && global.history.state.cbkFs) {
            global.history.back();
          }
        } catch (e) {}
      } else if (skipHistoryBack) {
        fsPushedHistory = false;
      }
      render();
      if (fsPrevFocus && typeof fsPrevFocus.focus === 'function') {
        try { fsPrevFocus.focus({ preventScroll: true }); } catch (e) {}
      }
      fsPrevFocus = null;
    }

    function handleEscape() {
      if (state.fsDrawer) {
        state.fsDrawer = null;
        renderFullscreen();
      } else if (state.fsZoom > 1) {
        state.fsZoom = 1;
        state.fsPanX = 0;
        state.fsPanY = 0;
        renderFullscreen();
      } else {
        closeFullscreen(false);
      }
    }

    function animateTurn(direction, targetCursor, rawTargetPage) {
      if (state.fullscreen) {
        var fsMode = effectiveMode(true);
        var fsNorm = targetCursor <= 0 ? 0 : normalizeCursor(targetCursor, fsMode);
        if (fsNorm === state.cursor) return;
        state.cursor = fsNorm;
        state.selectedPage = typeof rawTargetPage === 'number' ? rawTargetPage : fsNorm;
        state.fsZoom = 1;
        state.fsPanX = 0;
        state.fsPanY = 0;
        state.fsAnimDir = direction;
        if (state.soundOn) playPaperFlipSound();
        render();
        return;
      }

      // If rapid-clicking during an animation, immediately commit the in-flight page and execute the new turn!
      if (state.animating) {
        commitPendingTurn();
        render();
      }
      if (targetCursor === state.cursor) {
        if (typeof rawTargetPage === 'number' && rawTargetPage !== state.selectedPage) {
          state.selectedPage = rawTargetPage;
          render();
        }
        return;
      }

      var spreadEl = shell.querySelector('.cbk-spread');
      var shadowEl = shell.querySelector('.cbk-under-shadow');
      if (!spreadEl) {
        state.cursor = targetCursor;
        state.selectedPage = typeof rawTargetPage === 'number' ? rawTargetPage : targetCursor;
        render();
        return;
      }

      state.animating = true;
      state.animTarget = targetCursor;
      state.selectedPage = typeof rawTargetPage === 'number' ? rawTargetPage : targetCursor;
      if (state.soundOn) playPaperFlipSound();

      var isSingle = state.mode === 'single';
      var flipper = document.createElement('div');
      flipper.className = 'cbk-flipper ' + (direction === 'next' ? 'cbk-flipper--fwd' : 'cbk-flipper--bwd');

      var frontImgSrc = '';
      var backImgSrc = '';
      if (isSingle) {
        var curObj = getPageObj(state.cursor);
        var nxtObj = getPageObj(targetCursor);
        frontImgSrc = imgUrl(direction === 'next' ? (curObj && curObj.img) : (nxtObj && nxtObj.img));
        backImgSrc = frontImgSrc;
      } else if (direction === 'next') {
        var rCur = state.cursor === 0 ? getPageObj(0) : getPageObj(state.cursor + 1);
        var lNext = getPageObj(targetCursor);
        frontImgSrc = imgUrl(rCur ? rCur.img : state.vol.cover);
        backImgSrc = imgUrl(lNext ? lNext.img : state.vol.cover);
      } else {
        var lCur = getPageObj(state.cursor);
        var rPrev = targetCursor === 0 ? getPageObj(0) : getPageObj(targetCursor + 1);
        frontImgSrc = imgUrl(lCur ? lCur.img : state.vol.cover);
        backImgSrc = imgUrl(rPrev ? rPrev.img : state.vol.cover);
      }

      flipper.innerHTML =
        '<div class="cbk-face cbk-face--front">' +
          (frontImgSrc ? '<img src="' + esc(frontImgSrc) + '" alt=""/>' : '') +
          '<div class="cbk-sheen"></div>' +
        '</div>' +
        '<div class="cbk-face cbk-face--back">' +
          (backImgSrc ? '<img src="' + esc(backImgSrc) + '" alt=""/>' : '') +
          '<div class="cbk-sheen"></div>' +
        '</div>';

      if (!isSingle && direction === 'next') {
        var rightSlot = spreadEl.querySelector('.cbk-page--right');
        if (rightSlot) rightSlot.innerHTML = renderPageSlotHtml(targetCursor + 1, 'right', false);
      } else if (!isSingle && direction === 'prev') {
        var leftSlot = spreadEl.querySelector('.cbk-page--left');
        if (leftSlot) leftSlot.innerHTML = renderPageSlotHtml(targetCursor === 0 ? -1 : targetCursor, 'left', false);
      } else if (isSingle && direction === 'next') {
        var singleSlot = spreadEl.querySelector('.cbk-page');
        if (singleSlot) singleSlot.innerHTML = renderPageSlotHtml(targetCursor, 'right', false);
      }

      if (shadowEl) shadowEl.classList.add(direction === 'next' ? 'is-fwd' : 'is-bwd');
      spreadEl.appendChild(flipper);

      animTimer = setTimeout(function () {
        animTimer = null;
        state.cursor = targetCursor;
        state.animating = false;
        state.animTarget = null;
        render();
      }, isSingle ? 520 : 620);
    }

    function turnNext() {
      var modeNow = state.fullscreen ? effectiveMode(true) : state.mode;
      if (state.animating && !state.fullscreen) {
        commitPendingTurn();
        render();
      }
      var maxC = maxStepCursor(modeNow);
      if (state.cursor >= maxC) return;
      var nxt = modeNow === 'spread' ? (state.cursor === 0 ? 1 : state.cursor + 2) : (state.cursor + 1);
      var norm = normalizeCursor(nxt, modeNow);
      animateTurn('next', norm, norm);
    }

    function turnPrev() {
      var modeNow = state.fullscreen ? effectiveMode(true) : state.mode;
      if (state.animating && !state.fullscreen) {
        commitPendingTurn();
        render();
      }
      if (state.cursor <= 0) return;
      var prv = modeNow === 'spread' ? (state.cursor <= 1 ? 0 : state.cursor - 2) : (state.cursor - 1);
      var norm = prv <= 0 ? 0 : normalizeCursor(prv, modeNow);
      animateTurn('prev', norm, norm);
    }

    function switchVolume(nextVolId, startPage, withSwapAnim) {
      var found = vols.find(function (v) { return v.id === nextVolId; });
      if (!found) return;
      cancelAllTimers();
      var targetPage = typeof startPage === 'number' ? startPage : 0;
      if (withSwapAnim && !state.fullscreen && found.id !== state.vol.id) {
        var wrap = shell.querySelector('.cbk-book-wrap');
        if (wrap) wrap.classList.add('is-swapping');
        if (state.soundOn) playPaperFlipSound();
        swapTimer = setTimeout(function () {
          swapTimer = null;
          state.vol = found;
          state.cursor = normalizeCursor(targetPage);
          state.selectedPage = targetPage;
          render();
        }, 170);
      } else {
        state.vol = found;
        state.cursor = normalizeCursor(targetPage);
        state.selectedPage = targetPage;
        if (state.soundOn && withSwapAnim) playPaperFlipSound();
        render();
      }
    }

    shell.addEventListener('scroll', function (e) {
      var t = e.target;
      if (t && t.classList && /cbk-(shelf|pages-strip)/.test(t.className)) syncStripFade(t);
    }, true);

    shell.addEventListener('click', function (e) {
      if (e.target.closest('a.cbk-post-link')) return;

      var actBtn = e.target.closest('[data-act]');
      if (actBtn) {
        var act = actBtn.getAttribute('data-act');
        if (act === 'fullscreen') {
          openFullscreen(true);
        } else if (act === 'toggle-shelf') {
          commitPendingTurn();
          state.showShelf = !state.showShelf;
          render();
        } else if (act === 'toggle-mode') {
          commitPendingTurn();
          state.manualMode = true;
          state.mode = state.mode === 'spread' ? 'single' : 'spread';
          state.cursor = normalizeCursor(state.cursor);
          render();
        } else if (act === 'toggle-sound') {
          commitPendingTurn();
          state.soundOn = !state.soundOn;
          saveSoundPref(state.soundOn);
          if (state.soundOn) playPaperFlipSound();
          render();
        }
        return;
      }

      var volBtn = e.target.closest('[data-pick-vol]');
      if (volBtn) {
        var nextVolId = volBtn.getAttribute('data-pick-vol');
        if (nextVolId !== state.vol.id) {
          switchVolume(nextVolId, 0, true);
        }
        return;
      }

      var jumpBtn = e.target.closest('[data-jump-page]');
      if (jumpBtn) {
        e.stopPropagation();
        var jp = parseInt(jumpBtn.getAttribute('data-jump-page') || '0', 10);
        var normJp = jp <= 0 ? 0 : normalizeCursor(jp);
        if (normJp !== state.cursor) {
          animateTurn(normJp > state.cursor ? 'next' : 'prev', normJp, jp);
        } else if (jp !== state.selectedPage) {
          state.selectedPage = jp;
          render();
        }
        return;
      }

      // Single-page stage 3-zone tap: Left 27% = Prev, Right 27% = Next, Center 46% = Open Fullscreen!
      var singleStage = e.target.closest('[data-single-stage]');
      if (singleStage && !e.target.closest('button')) {
        var rect = singleStage.getBoundingClientRect();
        var relX = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
        if (relX < 0.27) turnPrev();
        else if (relX > 0.73) turnNext();
        else openFullscreen(true);
        return;
      }

      var turnEl = e.target.closest('[data-turn]');
      if (turnEl && !e.target.closest('button[data-jump-page]') && !e.target.closest('button[data-pick-vol]') && !e.target.closest('.cbk-ep-toc')) {
        var dir = turnEl.getAttribute('data-turn');
        if (dir === 'next') turnNext();
        else if (dir === 'prev') turnPrev();
      }
    });

    // Inline touch swipe page turning (diagonal-guarded + ignores horizontal strips/TOC)
    var touchStartX = null;
    var touchStartY = null;
    shell.addEventListener('touchstart', function (e) {
      if (e.target.closest('.cbk-shelf, .cbk-pages-strip, .cbk-ep-toc, input, button')) {
        touchStartX = null;
        touchStartY = null;
        return;
      }
      if (e.touches && e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });

    shell.addEventListener('touchend', function (e) {
      if (touchStartX == null || !e.changedTouches || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      var dy = e.changedTouches[0].clientY - touchStartY;
      touchStartX = null;
      touchStartY = null;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        if (dx < 0) turnNext();
        else turnPrev();
      }
    }, { passive: true });

    function selectVolume(volId, startPage, autoOpenFsOnMobile) {
      cancelAllTimers();
      var found = volId ? vols.find(function (v) { return v.id === volId; }) : null;
      if (found) state.vol = found;
      if (!state.manualMode) state.mode = isMobileViewport() ? 'single' : (initOpts.defaultMode || 'spread');
      if (typeof startPage === 'number') {
        state.cursor = normalizeCursor(startPage);
        state.selectedPage = startPage;
      } else if (found) {
        state.cursor = 0;
        state.selectedPage = 0;
      } else {
        state.cursor = normalizeCursor(state.cursor);
      }
      render();
      if (autoOpenFsOnMobile && isMobileViewport()) {
        openFullscreen(false);
      }
    }

    global.addEventListener('resize', function () {
      if (state.fullscreen) {
        renderFullscreen();
        return;
      }
      if (state.manualMode || state.animating) return;
      var targetMode = isMobileViewport() ? 'single' : (initOpts.defaultMode || 'spread');
      if (targetMode !== state.mode) {
        state.mode = targetMode;
        state.cursor = normalizeCursor(state.cursor);
        render();
      }
    });

    var api = {
      shell: shell,
      turnNext: turnNext,
      turnPrev: turnPrev,
      selectVolume: selectVolume,
      openFullscreen: openFullscreen,
      closeFullscreen: closeFullscreen,
      handleEscape: handleEscape,
      isFullscreen: function () { return state.fullscreen; }
    };

    render();
    return api;
  }

  function renderCoverShowcase(mountEl, manifest) {
    injectStyles();
    var vols = (manifest && manifest.volumes) || [];
    if (!vols.length) return;
    mountEl.innerHTML = '<div class="cbk-showcase" role="list" aria-label="주제별 독립 단행본 만화책 7권 표지 서가">' +
      vols.map(function (v) {
        return '<button type="button" role="listitem" class="cbk-cov-card" style="--vc:' + esc(v.accent || '#B62A20') + '" data-open-vol="' + esc(v.id) + '">' +
          '<div class="cbk-cov-thumb"><img src="' + esc(imgUrl(v.cover)) + '" alt="' + esc(v.title + ' 표지') + '" loading="lazy"/></div>' +
          '<div class="cbk-cov-meta"><span class="cbk-cov-badge">' + esc(v.badge) + '</span><span class="cbk-cov-cnt">' + v.pageCount + '쪽</span></div>' +
          '<strong class="cbk-cov-ttl">' + esc(v.title) + '</strong>' +
        '</button>';
      }).join('') +
    '</div>';
    mountEl.addEventListener('click', function (e) {
      var card = e.target.closest('[data-open-vol]');
      if (!card) return;
      var vid = card.getAttribute('data-open-vol');
      if (typeof global.__tavOpenComicVolume === 'function') {
        global.__tavOpenComicVolume(vid);
        if (isMobileViewport()) {
          setTimeout(function () {
            if (global.TAV_MAIN_BOOK_READER && !global.TAV_MAIN_BOOK_READER.isFullscreen()) {
              global.TAV_MAIN_BOOK_READER.selectVolume(vid, 0, true);
            }
          }, 50);
        }
      } else if (global.TAV_MAIN_BOOK_READER) {
        global.TAV_MAIN_BOOK_READER.selectVolume(vid, 0, true);
        var bs = document.getElementById('comicBookshelf');
        if (bs) bs.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  function findMatchingVolumeAndPage(manifest, imgSrcs) {
    var vols = manifest.volumes || [];
    for (var i = 0; i < imgSrcs.length; i++) {
      var fn = (imgSrcs[i].split('/').pop() || '').split('?')[0];
      for (var v = 0; v < vols.length; v++) {
        var pages = vols[v].pages || [];
        for (var p = 0; p < pages.length; p++) {
          if (pages[p].img === fn) {
            return { volId: vols[v].id, startPage: pages[p].p };
          }
        }
      }
    }
    return null;
  }

  function syncTotalPageLabels(manifest) {
    var tot = manifest && manifest.totalPages;
    if (!tot) return;
    Array.prototype.slice.call(document.querySelectorAll('[data-cbk-total-pages]')).forEach(function (el) {
      el.textContent = String(tot);
    });
    // Also keep any older static eyebrow copy ("총 159쪽") automatically in sync
    Array.prototype.slice.call(document.querySelectorAll('#comicShowcaseSec .sec-kicker, #comicBookshelf .sec-kicker')).forEach(function (el) {
      if (el.querySelector('[data-cbk-total-pages]')) return;
      if (/\d+쪽/.test(el.textContent || '')) {
        el.textContent = (el.textContent || '').replace(/\d+쪽/, tot + '쪽');
      }
    });
  }

  var hostShellWired = false;
  function enhanceComicHostShell(manifest) {
    if (hostShellWired) return;
    hostShellWired = true;

    // 1) On mobile (<=820px), clicking bottom nav '만화책' or '3D 만화책 리더 펼치기' auto-opens Fullscreen
    document.addEventListener('click', function (e) {
      var goEl = e.target.closest('[data-go]');
      if (goEl) {
        var dest = goEl.getAttribute('data-go');
        if (dest === 'comics' && document.getElementById('comicBookshelf') && isMobileViewport()) {
          setTimeout(function () {
            if (global.TAV_MAIN_BOOK_READER && !global.TAV_MAIN_BOOK_READER.isFullscreen()) {
              global.TAV_MAIN_BOOK_READER.openFullscreen(false);
            }
          }, 55);
        } else if (dest !== 'comics' && document.getElementById('comicBookshelf')) {
          if (global.TAV_MAIN_BOOK_READER && global.TAV_MAIN_BOOK_READER.isFullscreen()) {
            global.TAV_MAIN_BOOK_READER.closeFullscreen(false, true);
          }
        }
      }
      if (e.target.closest('#openComicReaderBtn') && isMobileViewport()) {
        setTimeout(function () {
          if (global.TAV_MAIN_BOOK_READER && !global.TAV_MAIN_BOOK_READER.isFullscreen()) {
            global.TAV_MAIN_BOOK_READER.openFullscreen(false);
          }
        }, 55);
      }
    });

    // 2) If landing directly on /#comics (or /#comics-volX) on mobile, open mobile fullscreen automatically
    var hashMatch = (global.location.hash || '').match(/^#comics(?:-(vol\d_[a-z0-9_]+))?$/i);
    if (hashMatch && document.getElementById('comicBookshelf') && isMobileViewport()) {
      setTimeout(function () {
        if (global.TAV_MAIN_BOOK_READER && !global.TAV_MAIN_BOOK_READER.isFullscreen()) {
          global.TAV_MAIN_BOOK_READER.selectVolume(hashMatch[1] || null, hashMatch[1] ? 0 : undefined, true);
        }
      }, 90);
    }

    // 3) /p/webtoon.html upgrades: highlight '만화책' in rail nav, place fullscreen CTA below intro (WT-02), fix #wt-modal focus warning
    if (document.getElementById('tavWebtoonShelf')) {
      Array.prototype.slice.call(document.querySelectorAll('#railNav .rail-btn')).forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-go') === 'comics');
      });
      var wtIntro = document.querySelector('.wt-intro');
      if (wtIntro && !document.getElementById('wtOpenBookFs')) {
        var wtFsBtn = document.createElement('button');
        wtFsBtn.type = 'button';
        wtFsBtn.id = 'wtOpenBookFs';
        wtFsBtn.className = 'wt-fs-cta';
        wtFsBtn.textContent = '단행본 전체화면 열기';
        wtFsBtn.addEventListener('click', function () {
          if (global.TAV_MAIN_BOOK_READER && global.TAV_MAIN_BOOK_READER.openFullscreen) {
            global.TAV_MAIN_BOOK_READER.openFullscreen(true);
          }
        });
        wtIntro.insertAdjacentElement('afterend', wtFsBtn);
      }
      var wtModal = document.getElementById('wt-modal');
      var wtClose = document.getElementById('wt-modal-close');
      if (wtClose && wtModal) {
        wtClose.addEventListener('click', function () {
          try { wtClose.blur(); } catch (err) {}
        }, true);
      }
    }

    // 4) Restore click-to-zoom lightbox on _diagram / _real_site images inside article pages (with !lb.open guard)
    var lb = document.getElementById('lightbox');
    var lbImg = document.getElementById('lbImg');
    var lbTitle = document.getElementById('lbTitle');
    if (lb && lbImg && document.body.classList.contains('is-item')) {
      Array.prototype.slice.call(document.querySelectorAll('.post-body figure.cy-comic-figure img')).forEach(function (im) {
        var s = im.getAttribute('src') || '';
        if (/_diagram\.|_real_site\.|_capture\.|_ui\./i.test(s) && !im.dataset.cbkZoomBound) {
          im.dataset.cbkZoomBound = '1';
          im.classList.add('is-zoomable');
          im.addEventListener('click', function () {
            lbImg.src = s;
            if (lbTitle) lbTitle.textContent = im.getAttribute('alt') || document.title;
            if (!lb.open && lb.showModal) lb.showModal();
          });
        }
      });
    }
  }

  function initOnPage(manifest) {
    syncTotalPageLabels(manifest);

    // 0) Compact 7-Volume Cover Showcase on Homepage (#comicCoverShowcase)
    var coverMount = document.getElementById('comicCoverShowcase');
    if (coverMount && !coverMount.dataset.cbkCoverMounted) {
      coverMount.dataset.cbkCoverMounted = '1';
      renderCoverShowcase(coverMount, manifest);
    }

    // 1) Dedicated Bookshelf Mount (Comics Tab #comicBookshelfMount or /p/webtoon.html #tavWebtoonShelf)
    var shelfMount = document.getElementById('comicBookshelfMount') || document.getElementById('tavWebtoonShelf');
    if (shelfMount && !shelfMount.dataset.cbkMounted) {
      shelfMount.dataset.cbkMounted = '1';
      var saved = (!global.__tavPendingComicVol && !/^#comics-vol/i.test(global.location.hash || '')) ? loadSavedPos() : null;
      global.TAV_MAIN_BOOK_READER = createReaderWidget(shelfMount, manifest, {
        volId: (saved && saved.volId) || 'vol1_ai_manga',
        startPage: (saved && typeof saved.page === 'number') ? saved.page : 0,
        showShelf: true,
        persistPos: true,
        defaultMode: 'spread'
      });
      // If user landed directly on /#comics on mobile (e.g. from an article bottom nav tap), open mobile fullscreen right away!
      var pendingVol = global.__tavPendingComicVol;
      var pendingAutoFs = !!global.__tavPendingComicAutoFs;
      if (pendingVol || pendingAutoFs) {
        global.__tavPendingComicVol = null;
        global.__tavPendingComicAutoFs = false;
        global.TAV_MAIN_BOOK_READER.selectVolume(pendingVol || null, pendingVol ? 0 : undefined, pendingAutoFs);
      }
    }
    enhanceComicHostShell(manifest);

    // 2) Article Page In-Place Upgrade (.post-body figure.cy-comic-figure)
    var postBody = document.querySelector('.post-body') || document.querySelector('article');
    if (!postBody) return;
    Array.prototype.slice.call(postBody.querySelectorAll('details.legacy-comic')).forEach(function (det) {
      var figInside = det.querySelector('figure.cy-comic-figure, img');
      if (figInside && det.parentNode) {
        det.parentNode.insertBefore(figInside, det);
        det.parentNode.removeChild(det);
      }
    });
    var figs = Array.prototype.slice.call(postBody.querySelectorAll('figure.cy-comic-figure'));
    if (!figs.length) return;

    var comicImgSet = {};
    (manifest.volumes || []).forEach(function (v) {
      (v.pages || []).forEach(function (pg) {
        if (pg && pg.img) comicImgSet[pg.img] = true;
      });
    });

    var comicFigs = figs.filter(function (f) {
      var im = f.querySelector('img');
      var src = im ? (im.getAttribute('src') || '') : '';
      var fn = (src.split('/').pop() || '').split('?')[0];
      if (!fn) return false;
      if (/_diagram\.|_real_site\.|_capture\.|_ui\./i.test(fn)) return false;
      return !!comicImgSet[fn];
    });
    if (!comicFigs.length) return;

    var srcs = comicFigs.map(function (f) {
      var im = f.querySelector('img');
      return im ? (im.getAttribute('src') || '') : '';
    }).filter(Boolean);

    var match = findMatchingVolumeAndPage(manifest, srcs);
    if (!match) return;

    var mountBox = document.createElement('div');
    mountBox.className = 'cbk-article-mount';
    comicFigs[0].parentNode.insertBefore(mountBox, comicFigs[0]);

    // Visually hide ONLY the actual comic-page figures (never _diagram or _real_site figures!), preserving <img> DOM nodes for SEO crawlers!
    comicFigs.forEach(function (f) {
      f.classList.add('cbk-seo-preserve');
      f.setAttribute('aria-hidden', 'true');
    });

    createReaderWidget(mountBox, manifest, {
      volId: match.volId,
      startPage: match.startPage,
      showShelf: false,
      defaultMode: 'spread',
      currentSlug: (global.location && global.location.pathname) || ''
    });
  }

  function boot() {
    if (isCrawler()) return;
    var hasTarget = document.getElementById('comicCoverShowcase') ||
      document.getElementById('comicBookshelfMount') ||
      document.getElementById('tavWebtoonShelf') ||
      document.querySelector('figure.cy-comic-figure');
    if (!hasTarget) return;

    fetch(MANIFEST_URL)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (man) {
        if (man && man.volumes) initOnPage(man);
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  global.TAV_COMIC_BOOK_READER = {
    createReaderWidget: createReaderWidget,
    initOnPage: initOnPage
  };
})(window);

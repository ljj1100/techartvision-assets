/* TAV 7-Volume Separated Printed Tankobon & 3D Page-Flip Comic Book Reader (V18)
 * - Strictly separates comics into 7 topic-specific physical comic book volumes (never mixes unrelated topics)
 * - Realistic 3D CSS double-sided paper page-turning animation (spine hinge, sweeping paper highlight, cast shadow, corner curl)
 * - Supports 2-Page Open Book Spread (Desktop) & 1-Page Large Leaf Flip (Mobile / Zoom toggle)
 * - Automatically upgrades article comic figures in-place (SEO-safe: preserves original <img> in DOM & skips search crawlers)
 * - Also mounts a 7-Volume Printed Comic Bookshelf on homepage (#comicBookshelfDeck) and /p/webtoon.html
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

  var CDN_ROOT = global.__TAV_COMIC_ASSET_BASE__ || 'https://cdn.jsdelivr.net/gh/ljj1100/techartvision-assets@main';
  var MANIFEST_URL = CDN_ROOT + '/data/comics/volumes_v1.json';

  function imgUrl(fn) {
    if (!fn) return '';
    if (/^https?:\/\//i.test(fn)) return fn;
    return CDN_ROOT + '/' + String(fn).replace(/^\//, '');
  }

  /* Optional synthesized 45ms paper page-turn rustle via WebAudio (no external MP3 needed) */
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

  function injectStyles() {
    if (document.getElementById('tavComicBookStyles')) return;
    var css = [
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
      '.cbk-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--line-2,rgba(255,255,255,.16));background:var(--surf,#1E1E22);color:inherit;font:inherit;font-size:12px;font-weight:700;cursor:pointer;transition:border-color .16s,background .16s,transform .14s}',
      'html[data-tone="paper"] .cbk-btn{background:#F3EFE6;border-color:rgba(29,29,31,.15)}',
      '.cbk-btn:hover:not(:disabled){border-color:var(--cbk-accent);transform:translateY(-1px)}',
      '.cbk-btn:disabled{opacity:.38;cursor:default}',
      '.cbk-btn.is-on{background:var(--cbk-accent);border-color:var(--cbk-accent);color:#FFF9EE}',
      '.cbk-ic{width:14px;height:14px;stroke:currentColor;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round;flex:none}',

      /* 7-Volume Separated Bookshelf Strip */
      '.cbk-shelf{display:flex;width:100%;max-width:100%;min-width:0;box-sizing:border-box;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:4px 2px 12px;margin-bottom:10px;scrollbar-width:thin}',
      '.cbk-spine-chip{flex:none;display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:12px;border:1px solid var(--line,rgba(255,255,255,.1));background:var(--surf,#1E1E22);color:var(--ink-2,#D2D2D7);font:inherit;font-size:12px;font-weight:700;cursor:pointer;transition:transform .16s,border-color .16s,background .16s}',
      'html[data-tone="paper"] .cbk-spine-chip{background:#F6F3EC;color:#3A3A3D;border-color:rgba(29,29,31,.12)}',
      '.cbk-spine-chip:hover{transform:translateY(-2px);border-color:var(--chip-c,#B62A20)}',
      '.cbk-spine-chip.is-active{border-color:var(--chip-c,#B62A20);background:linear-gradient(145deg,rgba(216,176,122,.14),transparent 76%),var(--surf,#1E1E22);color:var(--ink,#F5F5F7);box-shadow:inset 3px 0 0 var(--chip-c,#B62A20)}',
      'html[data-tone="paper"] .cbk-spine-chip.is-active{background:#FFFDF7;color:#1D1D1F}',
      '.cbk-spine-dot{width:8px;height:8px;border-radius:2px;background:var(--chip-c,#B62A20);flex:none}',
      '.cbk-spine-cnt{font-family:var(--font-mono,monospace);font-size:10.5px;opacity:.74}',

      /* Desk Stage & Open Physical Book */
      '.cbk-desk{position:relative;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden;padding:18px 16px 20px;border-radius:20px;background:radial-gradient(circle at 50% 35%,rgba(236,226,204,.10),rgba(8,8,10,.45)),#111114;border:1px solid rgba(255,255,255,.08);perspective:2400px;user-select:none}',
      'html[data-tone="paper"] .cbk-desk{background:radial-gradient(circle at 50% 30%,#FAF6EC,#E4DDD0);border-color:rgba(29,29,31,.12)}',
      '.cbk-book-wrap{position:relative;width:100%;max-width:940px;box-sizing:border-box;margin:0 auto;perspective:2600px;transition:transform .38s cubic-bezier(.22,.8,.24,1),opacity .28s}',
      '.cbk-book-wrap.is-swapping{transform:scale(.965) translateY(6px);opacity:.45}',
      '.cbk-book-wrap.is-single{width:100%;max-width:min(100%,520px)}',

      '.cbk-spread{position:relative;display:grid;grid-template-columns:1fr 1fr;background:#F4EDE0;border-radius:8px;box-shadow:0 26px 50px -18px rgba(0,0,0,.72),0 2px 0 #D8CEBC,0 5px 0 #C4B9A5,6px 0 0 #DDD4C3,-6px 0 0 #DDD4C3;transform-style:preserve-3d;perspective:2600px}',
      '.cbk-book-wrap.is-single .cbk-spread{grid-template-columns:1fr;box-shadow:0 24px 46px -18px rgba(0,0,0,.68),5px 0 0 #DDD4C3,9px 2px 0 #C8BDA8}',

      '.cbk-page{position:relative;aspect-ratio:2/3;background:#F6F0E4;overflow:hidden;cursor:pointer}',
      '.cbk-page--left{border-radius:7px 0 0 7px}',
      '.cbk-page--right{border-radius:0 7px 7px 0}',
      '.cbk-book-wrap.is-single .cbk-page{border-radius:6px}',
      '.cbk-page img{width:100%;height:100%;object-fit:contain;display:block;background:#F6F0E4}',

      /* Center Binding Spine Crease & Cast Shadow */
      '.cbk-spine-fold{pointer-events:none;position:absolute;top:0;bottom:0;left:50%;width:44px;margin-left:-22px;z-index:12;background:linear-gradient(90deg,rgba(24,18,12,0) 0%,rgba(24,18,12,.14) 40%,rgba(15,11,8,.32) 50%,rgba(255,252,244,.22) 56%,rgba(24,18,12,.10) 68%,rgba(24,18,12,0) 100%)}',
      '.cbk-book-wrap.is-single .cbk-spine-fold{left:0;margin-left:0;width:24px;background:linear-gradient(90deg,rgba(18,14,10,.26) 0%,rgba(255,252,244,.16) 45%,rgba(18,14,10,0) 100%)}',
      '.cbk-under-shadow{pointer-events:none;position:absolute;inset:0;z-index:9;opacity:0;transition:opacity .32s ease}',
      '.cbk-under-shadow.is-fwd{opacity:1;background:linear-gradient(90deg,rgba(15,12,9,0) 46%,rgba(15,12,9,.26) 58%,rgba(15,12,9,0) 92%)}',
      '.cbk-under-shadow.is-bwd{opacity:1;background:linear-gradient(270deg,rgba(15,12,9,0) 46%,rgba(15,12,9,.26) 58%,rgba(15,12,9,0) 92%)}',

      /* Interactive Corner Dog-Ear Curl Hint (compact when idle so bottom folio numbers stay 100% clear) */
      '.cbk-corner{pointer-events:none;position:absolute;bottom:0;width:16px;height:16px;z-index:11;transition:width .2s ease,height .2s ease,opacity .2s;opacity:.42}',
      '.cbk-corner--r{right:0;background:linear-gradient(315deg,rgba(0,0,0,.22) 0%,rgba(0,0,0,.08) 46%,rgba(255,252,244,.94) 50%,#E5DCCB 100%);border-top-left-radius:6px;box-shadow:-2px -2px 5px rgba(0,0,0,.16)}',
      '.cbk-corner--l{left:0;background:linear-gradient(45deg,rgba(0,0,0,.22) 0%,rgba(0,0,0,.08) 46%,rgba(255,252,244,.94) 50%,#E5DCCB 100%);border-top-right-radius:6px;box-shadow:2px -2px 5px rgba(0,0,0,.16)}',
      '.cbk-page--right:hover .cbk-corner--r,.cbk-page--left:hover .cbk-corner--l{width:42px;height:42px;opacity:.96}',

      /* Front Endpaper (Spread 0 Left Side) */
      '.cbk-endpaper{width:100%;height:100%;padding:clamp(18px,3vw,34px);background:radial-gradient(circle at 30% 25%,#FAF4E6,#EAE0CC);color:#261F1A;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;border-right:1px solid rgba(40,30,20,.12)}',
      '.cbk-ep-box{border:2px solid #2C231D;padding:16px 16px 18px;background:rgba(255,252,244,.66);height:100%;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}',
      '.cbk-ep-badge{align-self:flex-start;padding:3px 9px;background:var(--cbk-accent);color:#FFF9EE;font-size:11px;font-weight:800;border-radius:3px}',
      '.cbk-ep-title{font-family:var(--font-display,sans-serif);font-size:clamp(17px,1.8vw,22px);font-weight:800;line-height:1.3;margin:0!important;color:#1F1915}',
      '.cbk-ep-desc{font-size:12.5px;line-height:1.55;color:#54473C;margin:0!important}',
      '.cbk-ep-toc{margin-top:6px;display:grid;gap:5px;overflow-y:auto;max-height:56%;padding-right:4px}',
      '.cbk-ep-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:6px;background:rgba(235,225,204,.55);border:1px solid rgba(60,46,34,.14);color:#261F1A;font:inherit;font-size:11.5px;font-weight:700;text-align:left;cursor:pointer}',
      '.cbk-ep-row:hover{border-color:var(--cbk-accent);background:#FFFDF7}',
      '.cbk-ep-foot{margin-top:auto;font-size:11px;color:#6E5F50;border-top:1px dashed rgba(60,46,34,.25);padding-top:8px}',

      /* 3D Double-Sided Flipping Paper Sheet */
      '.cbk-flipper{pointer-events:none;position:absolute;top:0;bottom:0;width:50%;z-index:20;transform-style:preserve-3d;will-change:transform}',
      '.cbk-book-wrap.is-single .cbk-flipper{width:100%}',
      '.cbk-flipper--fwd{left:50%;transform-origin:left center;animation:cbkFlipFwd .76s cubic-bezier(.45,.05,.22,1) forwards}',
      '.cbk-flipper--bwd{left:0;transform-origin:right center;animation:cbkFlipBwd .76s cubic-bezier(.45,.05,.22,1) forwards}',
      '.cbk-book-wrap.is-single .cbk-flipper--fwd{left:0;transform-origin:left center;animation:cbkSingleFwd .66s cubic-bezier(.45,.05,.22,1) forwards}',
      '.cbk-book-wrap.is-single .cbk-flipper--bwd{left:0;transform-origin:left center;animation:cbkSingleBwd .66s cubic-bezier(.45,.05,.22,1) forwards}',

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
      '.cbk-status{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12.5px;color:var(--ink-2,#D2D2D7)}',
      'html[data-tone="paper"] .cbk-status{color:#3A3A3D}',
      '.cbk-pg-pill{font-family:var(--font-mono,monospace);font-size:11.5px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--surf,#1E1E22);border:1px solid var(--line,rgba(255,255,255,.12))}',
      'html[data-tone="paper"] .cbk-pg-pill{background:#F3EFE6;border-color:rgba(29,29,31,.12)}',
      '.cbk-post-link{font-size:12px;font-weight:700;color:var(--brass-txt,#D8B07A);text-decoration:underline;text-underline-offset:3px}',
      '.cbk-pages-strip{display:flex;width:100%;max-width:100%;min-width:0;box-sizing:border-box;gap:5px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-top:10px;scrollbar-width:thin}',
      '.cbk-pchip{flex:none;padding:4px 9px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.1));background:transparent;color:var(--mute,#94959D);font:inherit;font-size:11px;font-weight:700;cursor:pointer}',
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
      '@media (max-width:1180px){.cbk-showcase{grid-template-columns:repeat(4,minmax(0,1fr))}}',
      '@media (max-width:820px){.cbk-shell{margin:8px 0 18px;padding:14px 13px 16px;border-radius:18px}.cbk-desk{padding:10px 8px 12px;border-radius:16px}.cbk-showcase{display:flex;width:100%;max-width:100%;overflow-x:auto;padding-bottom:6px;scroll-snap-type:x mandatory}.cbk-cov-card{flex:0 0 148px;scroll-snap-align:start}}',
      '@media (max-width:560px){.cbk-top{gap:10px;margin-bottom:10px}.cbk-vol-title{font-size:17.5px}.cbk-vol-sub{font-size:12px}.cbk-top .cbk-ctrls{width:100%}.cbk-top .cbk-btn[data-act="toggle-mode"]{display:none}.cbk-bar{flex-direction:column;align-items:stretch;gap:10px}.cbk-bar .cbk-ctrls{width:100%;display:grid;grid-template-columns:1fr 1.25fr;gap:8px}.cbk-bar .cbk-btn{height:38px;justify-content:center;font-size:12.5px}}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'tavComicBookStyles';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function renderEndpaperHtml(vol) {
    var seenKeys = {};
    var uniqueEntries = [];
    (vol.pages || []).forEach(function (pg) {
      var k = pg.badge + '|' + pg.title;
      if (!seenKeys[k]) {
        seenKeys[k] = true;
        uniqueEntries.push(pg);
      }
    });
    var tocRows = uniqueEntries.slice(0, 14).map(function (pg) {
      return '<button type="button" class="cbk-ep-row" data-jump-page="' + pg.p + '">' +
        '<span>' + esc(pg.badge + ' · ' + pg.title) + '</span>' +
        '<span>P.' + (pg.p < 10 ? '0' + pg.p : pg.p) + '</span>' +
      '</button>';
    }).join('');
    return '<div class="cbk-endpaper">' +
      '<div class="cbk-ep-box">' +
        '<span class="cbk-ep-badge">' + esc(vol.badge + ' 단행본 속표지') + '</span>' +
        '<h4 class="cbk-ep-title">' + esc(vol.title) + '</h4>' +
        '<p class="cbk-ep-desc">' + esc(vol.subtitle) + '</p>' +
        '<div class="cbk-ep-toc">' + tocRows + '</div>' +
        '<div class="cbk-ep-foot">우측 표지나 모서리를 누르면 책장이 넘어갑니다 (전 ' + vol.pageCount + '쪽 독립 단행본)</div>' +
      '</div>' +
    '</div>';
  }

  function renderBlankBackpaperHtml(vol) {
    return '<div class="cbk-endpaper">' +
      '<div class="cbk-ep-box">' +
        '<span class="cbk-ep-badge">' + esc(vol.badge + ' 완독') + '</span>' +
        '<h4 class="cbk-ep-title">' + esc(vol.title + ' — 끝') + '</h4>' +
        '<p class="cbk-ep-desc">이 단행본(' + vol.pageCount + '쪽)의 마지막 페이지입니다. 상단 서가에서 다른 주제의 만화책을 꺼내 보실 수 있습니다.</p>' +
        '<button type="button" class="cbk-ep-row" data-jump-page="0"><span>표지부터 다시 펼치기</span><span>P.00</span></button>' +
        '<div class="cbk-ep-foot">아빠의 쉬운 게임 그래픽 &amp; 나스 일기 출판부</div>' +
      '</div>' +
    '</div>';
  }

  function createReaderWidget(mountEl, manifest, initOpts) {
    injectStyles();
    var vols = manifest.volumes || [];
    if (!vols.length) return;

    var curVol = vols.find(function (v) { return v.id === initOpts.volId; }) || vols[0];
    var isMobileViewport = function () { return (global.innerWidth || document.documentElement.clientWidth || 1024) < 820; };
    var state = {
      vol: curVol,
      mode: isMobileViewport() ? 'single' : (initOpts.defaultMode || 'spread'),
      manualMode: false,
      // pageCursor: 0 = Cover, 1..pageCount = actual page number
      cursor: typeof initOpts.startPage === 'number' ? initOpts.startPage : 1,
      soundOn: false,
      animating: false,
      showShelf: !!initOpts.showShelf
    };

    function normalizeCursor(c) {
      var maxP = state.vol.pageCount;
      if (c <= 0) return 0;
      if (c > maxP) return maxP;
      if (state.mode === 'spread') {
        // In 2-page spread: 0 = [Endpaper | Cover], 1 = [P.01 | P.02], 3 = [P.03 | P.04] ... (odd left index)
        return (c % 2 === 0) ? (c - 1) : c;
      }
      return c;
    }
    state.cursor = normalizeCursor(state.cursor);

    var shell = document.createElement('section');
    shell.className = 'cbk-shell';
    shell.setAttribute('aria-label', '종이 만화책 단행본 리더');
    mountEl.appendChild(shell);

    function getPageObj(pNo) {
      if (pNo <= 0) return { p: 0, img: state.vol.cover, badge: '표지', title: state.vol.title, slug: '' };
      return state.vol.pages[pNo - 1] || null;
    }

    function renderPageSlotHtml(pNo, side) {
      var corner = side === 'left' ? '<span class="cbk-corner cbk-corner--l"></span>' : '<span class="cbk-corner cbk-corner--r"></span>';
      if (pNo < 0) {
        return renderEndpaperHtml(state.vol) + corner;
      }
      if (pNo === 0) {
        return '<img src="' + esc(imgUrl(state.vol.cover)) + '" alt="' + esc(state.vol.title + ' 단행본 표지') + '"/>' + corner;
      }
      var pg = getPageObj(pNo);
      if (!pg) {
        return renderBlankBackpaperHtml(state.vol) + corner;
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

    function maxStepCursor() {
      if (state.mode === 'spread') {
        var m = state.vol.pageCount;
        return (m % 2 === 0) ? (m - 1) : m;
      }
      return state.vol.pageCount;
    }

    function stepDelta() {
      if (state.mode === 'spread') {
        return state.cursor === 0 ? 1 : 2;
      }
      return 1;
    }

    function render() {
      var v = state.vol;
      shell.style.setProperty('--cbk-accent', v.accent || '#B62A20');
      var isSingle = state.mode === 'single';
      var canPrev = state.cursor > 0;
      var canNext = state.cursor < maxStepCursor();

      var shelfHtml = '';
      if (state.showShelf) {
        shelfHtml = '<div class="cbk-shelf" role="tablist" aria-label="주제별 분리 만화책 서가">' +
          vols.map(function (item) {
            var on = item.id === v.id;
            return '<button type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" class="cbk-spine-chip' + (on ? ' is-active' : '') + '" style="--chip-c:' + esc(item.accent) + '" data-pick-vol="' + esc(item.id) + '">' +
              '<span class="cbk-spine-dot"></span>' +
              '<span>' + esc(item.badge + ' · ' + item.title) + '</span>' +
              '<span class="cbk-spine-cnt">' + item.pageCount + '쪽</span>' +
            '</button>';
          }).join('') +
        '</div>';
      }

      var stageHtml = '';
      if (isSingle) {
        stageHtml = '<div class="cbk-page cbk-page--right" data-turn="next" title="클릭하면 다음 책장으로 넘어갑니다">' +
          renderPageSlotHtml(state.cursor, 'right') +
        '</div>';
      } else {
        var leftNo = state.cursor === 0 ? -1 : state.cursor;
        var rightNo = state.cursor === 0 ? 0 : (state.cursor + 1);
        stageHtml =
          '<div class="cbk-page cbk-page--left" data-turn="prev" title="왼쪽 페이지를 누르면 이전 장으로 넘깁니다">' +
            renderPageSlotHtml(leftNo, 'left') +
          '</div>' +
          '<div class="cbk-page cbk-page--right" data-turn="next" title="오른쪽 페이지를 누르면 다음 장으로 넘깁니다">' +
            renderPageSlotHtml(rightNo, 'right') +
          '</div>';
      }

      var curPg = getPageObj(state.cursor === 0 ? 0 : state.cursor);
      var rightPg = (!isSingle && state.cursor > 0) ? getPageObj(state.cursor + 1) : null;
      var rangeTxt = state.cursor === 0
        ? ('단행본 표지 / 전 ' + v.pageCount + '쪽')
        : (isSingle
            ? ('P.' + (state.cursor < 10 ? '0' + state.cursor : state.cursor) + ' / 전 ' + v.pageCount + '쪽')
            : ('P.' + (state.cursor < 10 ? '0' + state.cursor : state.cursor) + (rightPg ? '–' + (rightPg.p < 10 ? '0' + rightPg.p : rightPg.p) : '') + ' / 전 ' + v.pageCount + '쪽'));

      var activePostLink = '';
      var focusPg = curPg && curPg.p > 0 ? curPg : rightPg;
      var postHref = (focusPg && focusPg.postUrl) ? focusPg.postUrl : '';
      if (postHref && (!initOpts.currentSlug || initOpts.currentSlug !== postHref)) {
        activePostLink = '<a class="cbk-post-link" href="' + esc(postHref) + '">이 화 본문 설명으로 이동</a>';
      }

      var prevBadge = '';
      var chipsHtml = '<button type="button" class="cbk-pchip' + (state.cursor === 0 ? ' is-here' : '') + '" data-jump-page="0">표지</button>' +
        v.pages.map(function (pg) {
          var here = isSingle
            ? (state.cursor === pg.p)
            : (state.cursor > 0 && (pg.p === state.cursor || pg.p === state.cursor + 1));
          var pStr = 'P.' + (pg.p < 10 ? '0' + pg.p : pg.p);
          var lbl = (pg.badge !== prevBadge) ? (pg.badge + ' (' + pStr + ')') : pStr;
          prevBadge = pg.badge;
          return '<button type="button" class="cbk-pchip' + (here ? ' is-here' : '') + '" data-jump-page="' + pg.p + '">' +
            esc(lbl) +
          '</button>';
        }).join('');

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
            '<button type="button" class="cbk-btn' + (state.showShelf ? ' is-on' : '') + '" data-act="toggle-shelf">' +
              '<svg class="cbk-ic" viewBox="0 0 20 20"><path d="M3 4h4v12H3zM8.5 4h4v12h-4zM14 5l3-.6v11.6l-3 .6z"/></svg>' +
              '<span>다른 권 서가 (' + vols.length + '권)</span>' +
            '</button>' +
            '<button type="button" class="cbk-btn" data-act="toggle-mode">' +
              '<span>' + (isSingle ? '양면 펼침 책 보기' : '한 쪽 크게 보기') + '</span>' +
            '</button>' +
            '<button type="button" class="cbk-btn' + (state.soundOn ? ' is-on' : '') + '" data-act="toggle-sound">' +
              '<span>책장 소리 ' + (state.soundOn ? '켬' : '끔') + '</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
        shelfHtml +
        '<div class="cbk-desk">' +
          '<div class="cbk-book-wrap' + (isSingle ? ' is-single' : '') + '" id="cbkBookWrap">' +
            '<div class="cbk-spread">' +
              stageHtml +
              '<div class="cbk-spine-fold"></div>' +
              '<div class="cbk-under-shadow"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cbk-bar">' +
          '<div class="cbk-status">' +
            '<span class="cbk-pg-pill">' + esc(rangeTxt) + '</span>' +
            '<span>' + esc(focusPg ? (focusPg.badge + ' · ' + focusPg.title) : v.title) + '</span>' +
            activePostLink +
          '</div>' +
          '<div class="cbk-ctrls">' +
            '<button type="button" class="cbk-btn" data-turn="prev"' + (canPrev ? '' : ' disabled') + '>이전 책장</button>' +
            '<button type="button" class="cbk-btn is-on" data-turn="next"' + (canNext ? '' : ' disabled') + '>다음 책장 넘기기</button>' +
          '</div>' +
        '</div>' +
        '<div class="cbk-pages-strip" aria-label="이 단행본 안의 페이지 바로가기">' + chipsHtml + '</div>';

      preloadNeighbors();
    }

    function animateTurn(direction, targetCursor) {
      if (state.animating || targetCursor === state.cursor) return;
      var spreadEl = shell.querySelector('.cbk-spread');
      var shadowEl = shell.querySelector('.cbk-under-shadow');
      if (!spreadEl) {
        state.cursor = targetCursor;
        render();
        return;
      }

      state.animating = true;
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

      // Immediately update underlying side that gets uncovered while flipping!
      if (!isSingle && direction === 'next') {
        var rightSlot = spreadEl.querySelector('.cbk-page--right');
        if (rightSlot) rightSlot.innerHTML = renderPageSlotHtml(targetCursor + 1, 'right');
      } else if (!isSingle && direction === 'prev') {
        var leftSlot = spreadEl.querySelector('.cbk-page--left');
        if (leftSlot) leftSlot.innerHTML = renderPageSlotHtml(targetCursor === 0 ? -1 : targetCursor, 'left');
      } else if (isSingle && direction === 'next') {
        var singleSlot = spreadEl.querySelector('.cbk-page');
        if (singleSlot) singleSlot.innerHTML = renderPageSlotHtml(targetCursor, 'right');
      }

      if (shadowEl) shadowEl.classList.add(direction === 'next' ? 'is-fwd' : 'is-bwd');
      spreadEl.appendChild(flipper);

      setTimeout(function () {
        state.cursor = targetCursor;
        state.animating = false;
        render();
      }, isSingle ? 650 : 750);
    }

    function turnNext() {
      var maxC = maxStepCursor();
      if (state.cursor >= maxC) return;
      var nxt = state.mode === 'spread' ? (state.cursor === 0 ? 1 : state.cursor + 2) : (state.cursor + 1);
      animateTurn('next', normalizeCursor(nxt));
    }

    function turnPrev() {
      if (state.cursor <= 0) return;
      var prv = state.mode === 'spread' ? (state.cursor <= 1 ? 0 : state.cursor - 2) : (state.cursor - 1);
      animateTurn('prev', prv <= 0 ? 0 : normalizeCursor(prv));
    }

    shell.addEventListener('click', function (e) {
      var actBtn = e.target.closest('[data-act]');
      if (actBtn) {
        var act = actBtn.getAttribute('data-act');
        if (act === 'toggle-shelf') {
          state.showShelf = !state.showShelf;
          render();
        } else if (act === 'toggle-mode') {
          state.manualMode = true;
          state.mode = state.mode === 'spread' ? 'single' : 'spread';
          state.cursor = normalizeCursor(state.cursor);
          render();
        } else if (act === 'toggle-sound') {
          state.soundOn = !state.soundOn;
          if (state.soundOn) playPaperFlipSound();
          render();
        }
        return;
      }

      var volBtn = e.target.closest('[data-pick-vol]');
      if (volBtn) {
        var nextVolId = volBtn.getAttribute('data-pick-vol');
        var found = vols.find(function (v) { return v.id === nextVolId; });
        if (found && found.id !== state.vol.id) {
          var wrap = shell.querySelector('.cbk-book-wrap');
          if (wrap) wrap.classList.add('is-swapping');
          if (state.soundOn) playPaperFlipSound();
          setTimeout(function () {
            state.vol = found;
            state.cursor = 0; // 새 단행본을 꺼내면 표지부터 시작!
            render();
          }, 210);
        }
        return;
      }

      var jumpBtn = e.target.closest('[data-jump-page]');
      if (jumpBtn) {
        var jp = parseInt(jumpBtn.getAttribute('data-jump-page') || '0', 10);
        var normJp = jp <= 0 ? 0 : normalizeCursor(jp);
        if (normJp !== state.cursor) {
          animateTurn(normJp > state.cursor ? 'next' : 'prev', normJp);
        }
        return;
      }

      var turnEl = e.target.closest('[data-turn]');
      if (turnEl && !e.target.closest('button[data-jump-page]')) {
        var dir = turnEl.getAttribute('data-turn');
        if (dir === 'next') turnNext();
        else if (dir === 'prev') turnPrev();
      }
    });

    // Touch swipe page turning
    var touchX = null;
    shell.addEventListener('touchstart', function (e) {
      if (e.touches && e.touches.length === 1) touchX = e.touches[0].clientX;
    }, { passive: true });
    shell.addEventListener('touchend', function (e) {
      if (touchX == null || !e.changedTouches || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - touchX;
      touchX = null;
      if (Math.abs(dx) > 46) {
        if (dx < 0) turnNext();
        else turnPrev();
      }
    }, { passive: true });

    function selectVolume(volId, startPage) {
      var found = vols.find(function (v) { return v.id === volId; });
      if (found) state.vol = found;
      if (!state.manualMode) state.mode = isMobileViewport() ? 'single' : (initOpts.defaultMode || 'spread');
      if (typeof startPage === 'number') state.cursor = normalizeCursor(startPage);
      else if (found) state.cursor = 0;
      else state.cursor = normalizeCursor(state.cursor);
      render();
    }

    global.addEventListener('resize', function () {
      if (state.manualMode || state.animating) return;
      var targetMode = isMobileViewport() ? 'single' : (initOpts.defaultMode || 'spread');
      if (targetMode !== state.mode) {
        state.mode = targetMode;
        state.cursor = normalizeCursor(state.cursor);
        render();
      }
    });

    render();
    return { shell: shell, turnNext: turnNext, turnPrev: turnPrev, selectVolume: selectVolume };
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
      } else if (global.TAV_MAIN_BOOK_READER) {
        global.TAV_MAIN_BOOK_READER.selectVolume(vid, 0);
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

  function initOnPage(manifest) {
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
      global.TAV_MAIN_BOOK_READER = createReaderWidget(shelfMount, manifest, {
        volId: 'vol1_ai_manga',
        startPage: 0,
        showShelf: true,
        defaultMode: 'spread'
      });
    }

    // 2) Article Page In-Place Upgrade (.post-body figure.cy-comic-figure)
    var postBody = document.querySelector('.post-body') || document.querySelector('article');
    if (!postBody) return;
    // Unwrap any legacy <details class="legacy-comic"> if present so the 3D reader is never hidden!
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

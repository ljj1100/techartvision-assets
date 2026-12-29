/* TAV Non-Competitive Discovery & Zero-Truncation Platform Engine (V17 / ON:PICK v2 Audit)
 * - Zero ranking numbers (no 1st/TOP N/score%)
 * - Logarithmic popularity damping + 72h localStorage impression/click cooldown + KST daily/manual seed
 * - Zero-truncation platform/environment badges (flex-wrap, never .slice()) + owned/interested highlight
 * - SEO-safe CSS Blind Mode (.is-blind-mode + individual .is-revealed, intact <h3><a href> DOM)
 * - Cross-category 3-axis vector (pacing, warmth, density) Crossover Bridge for item pages
 * - Search crawler guard (Googlebot / Naver Yeti / Bingbot / DuckDuckBot) & zero external HTTP calls
 */
(function (global) {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  }

  var BOT_RE = /googlebot|yeti|naverbot|daumoa|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|twitterbot|rogerbot|linkedinbot|embedly|showyoubot|outbrain|pinterest|slackbot|adsbot-google|mediapartners-google|lighthouse/i;
  function isCrawler() {
    try { return BOT_RE.test((global.navigator && global.navigator.userAgent) || ''); } catch (e) { return false; }
  }

  var STORAGE_PLATFORMS = 'tav_my_platforms_v1';
  var STORAGE_COOLDOWN = 'tav_disc_cooldown_v1';
  var STORAGE_BLIND = 'tav_disc_blind_v1';
  var STORAGE_FRESH_ONLY = 'tav_disc_fresh_only_v1';

  /* Core filterable environment / platform catalog for TAV + automatic custom OTT/tool pass-through */
  var BASE_PLATFORMS = [
    { id: 'Unreal Engine', label: 'Unreal Engine', group: 'tech' },
    { id: '셰이더 · 라이팅', label: '셰이더 · 라이팅', group: 'tech' },
    { id: 'Python · 자동화', label: 'Python · 자동화', group: 'tech' },
    { id: 'Gemini · AI Ultra', label: 'Gemini · AI Ultra', group: 'ai' },
    { id: 'Claude · 코딩 비서', label: 'Claude · 코딩 비서', group: 'ai' },
    { id: 'ComfyUI · 로컬 AI', label: 'ComfyUI · 로컬 AI', group: 'ai' },
    { id: 'Synology · Docker', label: 'Synology · Docker', group: 'infra' },
    { id: '공시 · 연봉 법령', label: '공시 · 연봉 법령', group: 'career' },
    { id: '무료 · 입문 원리', label: '무료 · 입문 원리', group: 'starter' }
  ];

  var TRACK_LABELS = {
    salary: '연봉 일기',
    graphics: '게임 그래픽',
    album: '가족 앨범',
    gemini: '제미나이 일기',
    news: '쉬운 AI 소식',
    manga: '만화 AI 교과서',
    ta: 'TA · 협업 설계'
  };

  function extractSlug(url) {
    return String(url || '').split(/[?#]/)[0].split('/').pop().replace(/\.html?$/i, '') || 'post';
  }

  /* Deterministic 32-bit FNV-1a hash -> [0, 1) */
  function hashUnit(str) {
    var h = 2166136261 >>> 0;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h >>> 0) / 4294967296;
  }

  function getKstDateCode() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date()).replace(/-/g, '');
    } catch (e) {
      return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
    }
  }

  function hasCat(post, cat) {
    return Array.isArray(post && post.cats) && post.cats.indexOf(cat) !== -1;
  }

  function resolveTrackKey(post) {
    if (hasCat(post, 'Game-Salary')) return 'salary';
    if (hasCat(post, 'Family-Album')) return 'album';
    if (hasCat(post, 'AI-Manga-Book')) return 'manga';
    if (hasCat(post, 'Gemini-Ultra')) return 'gemini';
    if (hasCat(post, 'AI-Analyst')) return 'news';
    if ((post && post.pillar === 'graphics') || hasCat(post, 'TA-Graphics')) return 'graphics';
    return 'ta';
  }

  function resolveBand(post, trackKey) {
    if (trackKey === 'salary') return 'salary';
    if (trackKey === 'album') return 'album';
    if (trackKey === 'graphics') return 'graphics';
    return 'lab';
  }

  /* Parse optional <div class="blog-discovery-meta" hidden ...> from raw HTML string or live DOM element */
  function parseEmbeddedMetaFromHtml(rawHtml) {
    if (!rawHtml || rawHtml.indexOf('blog-discovery-meta') === -1) return null;
    var m = rawHtml.match(/<div[^>]*class=["'][^"']*blog-discovery-meta[^"']*["'][^>]*>/i);
    if (!m) return null;
    var tag = m[0];
    function attr(name) {
      var r = new RegExp('data-' + name + '=["\']([^"\']*)["\']', 'i');
      var hit = tag.match(r);
      return hit ? hit[1].trim() : '';
    }
    return normalizeExplicitMeta({
      format: attr('format'),
      year: attr('year'),
      platforms: attr('platforms'),
      fameTier: attr('fame-tier'),
      fameIndex: attr('fame-index'),
      vectors: attr('vectors'),
      blindPitch: attr('blind-pitch')
    });
  }

  function parseEmbeddedMetaFromDom(root) {
    var el = (root || document).querySelector('.blog-discovery-meta');
    if (!el) return null;
    return normalizeExplicitMeta({
      format: el.getAttribute('data-format') || '',
      year: el.getAttribute('data-year') || '',
      platforms: el.getAttribute('data-platforms') || '',
      fameTier: el.getAttribute('data-fame-tier') || '',
      fameIndex: el.getAttribute('data-fame-index') || '',
      vectors: el.getAttribute('data-vectors') || '',
      blindPitch: el.getAttribute('data-blind-pitch') || ''
    });
  }

  function normalizeExplicitMeta(raw) {
    if (!raw) return null;
    var plats = raw.platforms
      ? raw.platforms.split(',').map(function (x) { return x.trim(); }).filter(Boolean)
      : null;
    var vec = null;
    if (raw.vectors) {
      var parts = raw.vectors.split(',').map(function (n) { return Number(n); });
      if (parts.length >= 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
        vec = {
          pacing: Math.max(0, Math.min(100, parts[0])),
          warmth: Math.max(0, Math.min(100, parts[1])),
          density: Math.max(0, Math.min(100, parts[2]))
        };
      }
    }
    var fameIdx = raw.fameIndex ? Number(raw.fameIndex) : null;
    if (fameIdx == null || isNaN(fameIdx)) {
      if (raw.fameTier === 'hidden') fameIdx = 22;
      else if (raw.fameTier === 'rising') fameIdx = 54;
      else if (raw.fameTier === 'mainstream') fameIdx = 84;
    }
    return {
      format: raw.format || '',
      year: raw.year ? Number(raw.year) : null,
      platforms: (plats && plats.length) ? plats : null,
      fameTier: raw.fameTier || '',
      fameIndex: (fameIdx != null && !isNaN(fameIdx)) ? Math.max(0, Math.min(100, fameIdx)) : null,
      vectors: vec,
      blindPitch: raw.blindPitch || ''
    };
  }

  /* Zero-Truncation Platform / Environment Auto-Inference (never slices!) */
  function inferPlatforms(post, trackKey) {
    var text = [post.title || '', post.seriesTag || '', post.excerpt || '', (post.cats || []).join(' ')].join(' ').toLowerCase();
    var out = [];
    function add(label) {
      if (label && out.indexOf(label) === -1) out.push(label);
    }

    // 1. Track primary anchors
    if (trackKey === 'salary') {
      add('공시 · 연봉 법령');
      if (/실수령|세금|복지|포괄임금|계산|시급|보너스|주식|rsu/.test(text)) add('무료 · 입문 원리');
      if (/테크니컬|ta|그래픽|아트|코드/.test(text)) add('Unreal Engine');
    } else if (trackKey === 'graphics') {
      add('Unreal Engine');
      add('셰이더 · 라이팅');
      if (/드로우콜|hlod|프레임|최적화|임포스터|pso|예열|vat/.test(text)) add('Python · 자동화');
      if (/초보|쉬운|두부|식당|빵집|손전등|거울|그림자/.test(text)) add('무료 · 입문 원리');
    } else if (trackKey === 'album') {
      add('Synology · Docker');
      if (/webp|heic|폴더|백업|타임라인|자동/.test(text)) add('Python · 자동화');
      if (/공유기|포트포워딩|nginx|tailscale|암호|noindex|링크/.test(text)) add('Blogger · 웹 배포');
    } else if (trackKey === 'gemini') {
      add('Gemini · AI Ultra');
      if (/antigravity|안티그래비티|코딩|터미널|cli|mcp|스킬|비서|원격/.test(text)) add('Claude · 코딩 비서');
      if (/무료|공짜|초보|노트북|드라이브|메일/.test(text)) add('무료 · 입문 원리');
    } else if (trackKey === 'news') {
      if (/comfy|입체|3d|재질|로컬|오픈|양자화|vram|flito|rodin|tatami|forma/.test(text)) add('ComfyUI · 로컬 AI');
      if (/클로드|claude|코딩|copilot|gpt|비서|mcp|스킬|깃허브|보안/.test(text)) add('Claude · 코딩 비서');
      if (/구글|제미나이|gemini|노트북|크롬|안경/.test(text)) add('Gemini · AI Ultra');
      if (/서버|나스|포트|암호/.test(text)) add('Synology · Docker');
      if (out.length === 0) add('Claude · 코딩 비서');
    } else if (trackKey === 'manga') {
      add('무료 · 입문 원리');
      if (/양자화|vram|내 컴퓨터|압축|그래픽카드|gpu/.test(text)) add('ComfyUI · 로컬 AI');
      if (/에이전트|손발|매뉴얼|mcp|스킬|분업|오픈북|검색/.test(text)) add('Claude · 코딩 비서');
      if (/언어 모델|변환기|생각 모델|제미나이/.test(text)) add('Gemini · AI Ultra');
    } else {
      // TA / Pipeline / NAS standalone posts
      if (/시놀로지|나스|nas|공유기|포트포워딩|docker/.test(text) || hasCat(post, 'NAS-Network')) add('Synology · Docker');
      if (/comfyui|comfy|로컬/.test(text)) add('ComfyUI · 로컬 AI');
      if (/언리얼|플러그인|텍스처|그레이박스|룩뎁|이펙트|셰이더/.test(text) || hasCat(post, 'AAA-Pipeline')) add('Unreal Engine');
      if (/툴|검사기|배치파일|\.bat|인코딩|utf-8|cp949|git|깃허브|pat|해시|자동/.test(text) || hasCat(post, 'Tool-Automation') || hasCat(post, 'Troubleshooting')) add('Python · 자동화');
      if (/블로그|애드센스|검색 등록|도메인/.test(text)) add('Blogger · 웹 배포');
      if (/팀|회의|협업|디렉터|ad/.test(text) || hasCat(post, 'TA-Operations') || hasCat(post, 'TA-to-AD')) add('Git · 협업 설계');
      if (/ai|코딩 질문|당번/.test(text)) add('Claude · 코딩 비서');
    }

    // Ensure at least 2 concrete badges on every post
    if (out.length < 2) {
      if (trackKey === 'salary') add('무료 · 입문 원리');
      else if (trackKey === 'gemini') add('Python · 자동화');
      else if (trackKey === 'news') add('무료 · 입문 원리');
      else if (trackKey === 'manga') add('Gemini · AI Ultra');
      else add('무료 · 입문 원리');
    }
    return out;
  }

  /* Halo-free 2-line Blind Pitch generator (masks series numbers & famous proper-noun hooks) */
  function buildBlindPitch(post, spec, explicitPitch) {
    if (explicitPitch) return explicitPitch;
    var raw = String((post && post.excerpt) || '').trim();
    // Clean redundant opening date/series boilerplate so the reader meets the pure problem & insight
    raw = raw
      .replace(/^\[[^\]]+\]\s*/g, '')
      .replace(/^만화로 쉽게 배우는 AI 교과서\s*\d+장(?:\(완결\))?입니다\.\s*/g, '')
      .replace(/^(?:\d{4}년\s*)?\d{1,2}월\s*\d{1,2}(?:~\d{1,2})?일(?:\s*공개된?)?\s*/g, '');
    if (raw.length >= 42) {
      return raw.length > 112 ? raw.slice(0, 110).replace(/\s+\S*$/, '') + '…' : raw;
    }
    var sub = (spec && spec.sub) ? spec.sub : '';
    var take = (spec && spec.takeaway) ? spec.takeaway : '';
    var joined = (sub && take) ? (sub + ' — ' + take) : (take || sub || '제목을 가린 채 핵심 원리와 실전 해결 과정만으로 고르는 노트입니다.');
    return joined;
  }

  /* 3-Axis Vector (pacing, warmth, density in 0..100) for cross-category resonance */
  function inferVectors(post, trackKey, slug) {
    var jitter = function (salt) { return Math.round((hashUnit(slug + ':' + salt) - 0.5) * 16); };
    var base;
    if (trackKey === 'salary') base = { pacing: 58, warmth: 66, density: 84 };
    else if (trackKey === 'graphics') base = { pacing: 54, warmth: 62, density: 82 };
    else if (trackKey === 'album') base = { pacing: 52, warmth: 90, density: 68 };
    else if (trackKey === 'manga') base = { pacing: 74, warmth: 86, density: 60 };
    else if (trackKey === 'news') base = { pacing: 84, warmth: 52, density: 74 };
    else if (trackKey === 'gemini') base = { pacing: 76, warmth: 58, density: 78 };
    else base = { pacing: 60, warmth: 64, density: 80 };

    var text = (post.title || '') + ' ' + (post.excerpt || '');
    var p = base.pacing + (post.readMin <= 4 ? 7 : -4) + jitter('p');
    var w = base.warmth + (/가족|아이|부모님|초보|쉬운|빵집|식당|두부|만화/.test(text) ? 9 : 0) + jitter('w');
    var d = base.density + (/법령|판례|세금|셰이더|드로우콜|캐싱|양자화|보안|포트/.test(text) ? 8 : 0) + jitter('d');
    return {
      pacing: Math.max(15, Math.min(96, p)),
      warmth: Math.max(15, Math.min(96, w)),
      density: Math.max(15, Math.min(96, d))
    };
  }

  /* Structural Popularity Baseline (0..100): early #1 staples accumulate high traffic; mid-archive craft notes are hidden gems */
  function inferFameIndex(post, trackKey, rankFromNewest, totalCount, slug) {
    var ageRatio = totalCount > 1 ? (rankFromNewest / (totalCount - 1)) : 0.5; // 0 = newest, 1 = oldest
    var num = post.num || 0;
    var fame = 36 + ageRatio * 26 + (hashUnit('fame:' + slug) - 0.5) * 18;
    // Episode #1 / Day 1 / iconic starter titles naturally accumulate top search & internal-link clicks
    if (num === 1) fame += 26;
    else if (num === 2) fame += 10;
    else if (num >= 4 && num <= 9) fame -= 14; // Mid-series deep dives are classic hidden gems
    if (/평균 연봉 1억|셰이더가 도대체|드로우콜|포트포워딩/.test(post.title || '')) fame += 16;
    // Very recent posts haven't accumulated long-tail search monopoly yet
    if (ageRatio < 0.18) fame = Math.min(fame, 52);
    return Math.round(Math.max(10, Math.min(94, fame)));
  }

  function enrichPosts(posts, keynoteHelper) {
    if (!Array.isArray(posts)) return [];
    var total = posts.length;
    // Sort index reference by date/idx (Blogger feed order: index 0 is newest)
    posts.forEach(function (p, idx) {
      var slug = extractSlug(p.href);
      var trackKey = resolveTrackKey(p);
      var band = resolveBand(p, trackKey);
      var explicit = parseEmbeddedMetaFromHtml(p.body || '') || p.explicitDiscoveryMeta || null;
      var spec = (keynoteHelper && keynoteHelper.getKeynoteSpec) ? keynoteHelper.getKeynoteSpec(p) : null;

      var platforms = (explicit && explicit.platforms) ? explicit.platforms.slice() : inferPlatforms(p, trackKey);

      // Era classification: fresh (newest ~26%), modern (middle ~44%), classic (oldest ~30%)
      var ageRatio = total > 1 ? (idx / (total - 1)) : 0;
      var era = 'modern';
      if (explicit && explicit.year) {
        era = explicit.year >= 2025 ? 'fresh' : (explicit.year >= 2021 ? 'modern' : 'classic');
      } else {
        if (ageRatio <= 0.26) era = 'fresh';
        else if (ageRatio >= 0.70) era = 'classic';
        else era = 'modern';
      }

      var fameIndex = (explicit && explicit.fameIndex != null)
        ? explicit.fameIndex
        : inferFameIndex(p, trackKey, idx, total, slug);
      var fameTier = (explicit && explicit.fameTier)
        ? explicit.fameTier
        : (fameIndex < 45 ? 'hidden' : (fameIndex < 75 ? 'rising' : 'mainstream'));

      var vectors = (explicit && explicit.vectors) ? explicit.vectors : inferVectors(p, trackKey, slug);
      var blindPitch = buildBlindPitch(p, spec, explicit && explicit.blindPitch);

      p.slug = slug;
      p.trackKey = trackKey;
      p.trackLabel = TRACK_LABELS[trackKey] || '작업실 노트';
      p.discBand = band;
      p.platforms = platforms;
      p.era = era;
      p.eraLabel = era === 'fresh' ? '요즘 신선한 결' : (era === 'classic' ? '스테디 아카이브' : '동시대 실전');
      p.fameIndex = fameIndex;
      p.fameTier = fameTier;
      p.fameLabel = fameTier === 'hidden' ? '숨은 보석' : (fameTier === 'rising' ? '입소문 수작' : '대표 스테디');
      p.vectors = vectors;
      p.blindPitch = blindPitch;
    });
    return posts;
  }

  /* ---------- Persistent Reader Preferences & 72h Impression Cooldown ---------- */
  function loadMyPlatforms() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE_PLATFORMS) || '[]');
      return Array.isArray(raw) ? raw.filter(Boolean) : [];
    } catch (e) { return []; }
  }

  function saveMyPlatforms(arr) {
    try { localStorage.setItem(STORAGE_PLATFORMS, JSON.stringify(arr || [])); } catch (e) {}
  }

  function loadBoolPref(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v == null ? !!fallback : v === '1';
    } catch (e) { return !!fallback; }
  }

  function saveBoolPref(key, val) {
    try { localStorage.setItem(key, val ? '1' : '0'); } catch (e) {}
  }

  var COOLDOWN_WINDOW_MS = 72 * 3600 * 1000;
  var COOLDOWN_TAU_MS = 36 * 3600 * 1000;

  function loadCooldownMap() {
    if (isCrawler()) return {};
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE_COOLDOWN) || '{}');
      if (!raw || typeof raw !== 'object') return {};
      var now = Date.now();
      var clean = {};
      Object.keys(raw).forEach(function (slug) {
        var entry = raw[slug];
        if (entry && entry.ts && (now - entry.ts) < COOLDOWN_WINDOW_MS) {
          clean[slug] = entry;
        }
      });
      return clean;
    } catch (e) { return {}; }
  }

  function saveCooldownMap(map) {
    if (isCrawler()) return;
    try { localStorage.setItem(STORAGE_COOLDOWN, JSON.stringify(map || {})); } catch (e) {}
  }

  function recordImpressions(slugs) {
    if (isCrawler() || !Array.isArray(slugs) || !slugs.length) return;
    var map = loadCooldownMap();
    var now = Date.now();
    slugs.forEach(function (slug) {
      if (!slug) return;
      var cur = map[slug] || { imp: 0, ts: now, clicked: 0 };
      cur.imp = Math.min(12, (cur.imp || 0) + 1);
      cur.ts = now;
      map[slug] = cur;
    });
    saveCooldownMap(map);
  }

  function recordClick(slug) {
    if (isCrawler() || !slug) return;
    var map = loadCooldownMap();
    var now = Date.now();
    var cur = map[slug] || { imp: 1, ts: now, clicked: 0 };
    cur.clicked = now;
    cur.ts = now;
    map[slug] = cur;
    saveCooldownMap(map);
  }

  function computeCooldownPenalty(slug, cooldownMap, nowMs) {
    var entry = cooldownMap && cooldownMap[slug];
    if (!entry || !entry.ts) return 0;
    var dt = Math.max(0, nowMs - entry.ts);
    var decay = Math.exp(-dt / COOLDOWN_TAU_MS);
    var impPen = Math.min(6, entry.imp || 0) * 5.8;
    var clickPen = entry.clicked ? 18 : 0;
    return (impPen + clickPen) * decay;
  }

  /* ---------- Audited Non-Competitive Discovery Score ----------
   * DiscoveryScore(i) = ContextFit(i) - lambda*ln(1 + Popularity(i)) + gamma*Freshness(i) - mu*Cooldown_local(i) + eps_seed(i)
   */
  function countMatchedPlatforms(post, mySet) {
    if (!mySet || !mySet.size || !Array.isArray(post.platforms)) return 0;
    var hits = 0;
    for (var i = 0; i < post.platforms.length; i++) {
      if (mySet.has(post.platforms[i])) hits++;
    }
    return hits;
  }

  function scorePost(post, opts) {
    var mySet = opts.mySet;
    var role = opts.role || 'hidden'; // 'hidden' | 'fresh' | 'comfort'
    var rotSeed = opts.rotSeed || 0;
    var dateCode = opts.dateCode || '20261226';
    var cooldownMap = opts.cooldownMap || {};
    var nowMs = opts.nowMs || Date.now();

    var platHits = countMatchedPlatforms(post, mySet);
    var platBoost = platHits === 0 ? 0 : (platHits === 1 ? 18 : (platHits === 2 ? 26 : 31));

    var contextFit = 56 + platBoost;
    if (role === 'hidden') {
      contextFit += (post.vectors ? post.vectors.density * 0.18 : 10);
      if (post.fameTier === 'hidden') contextFit += 9;
    } else if (role === 'fresh') {
      contextFit += (post.era === 'fresh' ? 20 : 0);
    } else if (role === 'comfort') {
      var easy = post.readMin <= 4 ? 10 : 3;
      var warm = post.vectors ? post.vectors.warmth * 0.16 : 8;
      var starter = (post.platforms && post.platforms.indexOf('무료 · 입문 원리') !== -1) ? 8 : 0;
      contextFit += easy + warm + starter + (platHits > 0 ? 8 : 0);
    }

    var lambda = role === 'hidden' ? 7.6 : (role === 'comfort' ? 5.2 : 5.8);
    var popPenalty = lambda * Math.log(1 + Math.max(0, post.fameIndex || 50));

    var freshBoost = post.era === 'fresh' ? 14 : (post.era === 'modern' ? 6 : 0);
    var cooldownPenalty = computeCooldownPenalty(post.slug, cooldownMap, nowMs);
    var eps = hashUnit(dateCode + ':' + rotSeed + ':' + role + ':' + post.slug) * 11.5;

    return {
      total: contextFit - popPenalty + freshBoost - cooldownPenalty + eps,
      contextFit: contextFit,
      popPenalty: popPenalty,
      freshBoost: freshBoost,
      cooldownPenalty: cooldownPenalty,
      platHits: platHits
    };
  }

  /* Pick '오늘의 세 가지 시선' across 3 distinct tracks with era quota & zero ranking */
  function pickThreePerspectives(posts, state) {
    if (!Array.isArray(posts) || !posts.length) return [];
    var excludeClassic = !!(state && state.excludeClassic);
    var myList = (state && state.myPlatforms) || [];
    var mySet = new Set(myList);
    var rotSeed = (state && state.rotSeed) || 0;
    var dateCode = getKstDateCode();
    var cooldownMap = loadCooldownMap();
    var nowMs = Date.now();

    var pool = excludeClassic
      ? posts.filter(function (p) { return p.era !== 'classic'; })
      : posts.slice();
    if (pool.length < 3) pool = posts.slice();

    var usedSlugs = new Set();
    var usedTracks = new Set();

    function pickBest(candidates, role, relaxTrack) {
      var best = null, bestMeta = null;
      for (var i = 0; i < candidates.length; i++) {
        var p = candidates[i];
        if (usedSlugs.has(p.slug)) continue;
        if (!relaxTrack && usedTracks.has(p.trackKey)) continue;
        var sc = scorePost(p, {
          mySet: mySet, role: role, rotSeed: rotSeed,
          dateCode: dateCode, cooldownMap: cooldownMap, nowMs: nowMs
        });
        if (!bestMeta || sc.total > bestMeta.total) {
          best = p;
          bestMeta = sc;
        }
      }
      if (!best && !relaxTrack) return pickBest(candidates, role, true);
      if (best) {
        usedSlugs.add(best.slug);
        usedTracks.add(best.trackKey);
      }
      return best ? { post: best, scoreMeta: bestMeta } : null;
    }

    // 1. 숨은 보석 발굴 (Hidden / Rising craft gem)
    var hiddenPool = pool.filter(function (p) { return p.fameTier === 'hidden'; });
    if (hiddenPool.length < 4) hiddenPool = pool.filter(function (p) { return p.fameTier !== 'mainstream'; });
    if (!hiddenPool.length) hiddenPool = pool;
    var pick1 = pickBest(hiddenPool, 'hidden', false);

    // 2. 요즘 신선한 결 (Hard Era Quota: 'fresh' posts)
    var freshPool = pool.filter(function (p) { return p.era === 'fresh'; });
    if (!freshPool.length) freshPool = pool;
    var pick2 = pickBest(freshPool, 'fresh', false);

    // 3. 편안한 안심 픽 (Matches reader's owned/selected environments or approachable starter)
    var comfortPool = mySet.size
      ? pool.filter(function (p) { return countMatchedPlatforms(p, mySet) > 0; })
      : pool;
    if (comfortPool.length < 2) comfortPool = pool;
    var pick3 = pickBest(comfortPool, 'comfort', false);

    var out = [];
    if (pick1) {
      out.push({
        roleKey: 'hidden',
        roleLabel: '숨은 보석 발굴',
        resonance: pick1.scoreMeta.platHits > 0 ? '내 관심 환경 · 깊은 원리 공명' : '아카이브 속 밀도 높은 수작',
        post: pick1.post
      });
    }
    if (pick2) {
      out.push({
        roleKey: 'fresh',
        roleLabel: '요즘 신선한 결',
        resonance: '최근 기록된 새로운 시선',
        post: pick2.post
      });
    }
    if (pick3) {
      out.push({
        roleKey: 'comfort',
        roleLabel: '편안한 안심 픽',
        resonance: (mySet.size && pick3.scoreMeta.platHits > 0) ? '내 관심 환경 바로 적용' : '부담 없이 읽는 실전 입문',
        post: pick3.post
      });
    }
    return out;
  }

  /* Collect all filter chips (base catalog + any custom OTT/tool platforms discovered in posts) */
  function getAvailablePlatforms(posts) {
    var known = new Map();
    BASE_PLATFORMS.forEach(function (item) {
      known.set(item.id, { id: item.id, label: item.label, count: 0 });
    });
    (posts || []).forEach(function (p) {
      (p.platforms || []).forEach(function (pl) {
        if (!known.has(pl)) {
          known.set(pl, { id: pl, label: pl, count: 1 });
        } else {
          known.get(pl).count += 1;
        }
      });
    });
    var list = [];
    known.forEach(function (v) {
      if (v.count > 0) list.push(v);
    });
    return list;
  }

  /* ---------- UI Renderers (Zero Emoji, Inline SVG Only, SEO-Safe Blind Veil) ---------- */
  var CHECK_SVG = '<svg class="plat-chk" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.2 3 3 6-6.2"/></svg>';
  var EYE_SVG = '<svg class="ic-xs" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.2 10S5.2 4.8 10 4.8 17.8 10 17.8 10 14.8 15.2 10 15.2 2.2 10 2.2 10z"/><circle cx="10" cy="10" r="2.4"/></svg>';

  function renderPlatformBadges(platforms, mySet) {
    var list = Array.isArray(platforms) ? platforms : [];
    if (!list.length) return '';
    return '<div class="plat-list" aria-label="적용 및 이용 가능 환경">' +
      list.map(function (pl) {
        var owned = !!(mySet && mySet.has(pl));
        return '<span class="plat-chip' + (owned ? ' is-owned' : '') + '">' +
          (owned ? CHECK_SVG : '') +
          '<span>' + esc(pl) + '</span>' +
          (owned ? '<em class="plat-own-tag">관심</em>' : '') +
        '</span>';
      }).join('') +
    '</div>';
  }

  function renderSpecBar(spec) {
    if (!spec) return '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill" style="width:60%"></span></div>';
    if (spec.barStyle === 'kelvin') {
      return '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill kn-bar-kelvin"></span></div>';
    }
    if (spec.barStyle === 'tri') {
      return '<div class="kn-card__bar kn-bar-tri" aria-hidden="true"><i style="width:70%"></i><i style="width:20%"></i><i style="width:10%"></i></div>';
    }
    if (spec.barStyle === 'ratio') {
      return '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill" style="width:' + Math.max(8, Math.min(100, spec.barPct || 60)) + '%"></span></div>';
    }
    return '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill kn-bar-soft" style="width:' + Math.max(24, Math.min(92, spec.barPct || 60)) + '%"></span></div>';
  }

  function cleanCardTitle(rawTitle) {
    var s = String(rawTitle || '').trim();
    // Strip leading or trailing [시리즈 #N] bracket tag since the top badge already shows series + episode number
    s = s.replace(/^\[\s*[^\]]+\]\s*/, '').replace(/\s*\[\s*[^\]]+(?:#\d+|Day\s*\d+)[^\]]*\]\s*$/i, '').trim();
    return s || String(rawTitle || '').trim();
  }

  function cleanCardSummary(rawText, fallbackSub) {
    var s = String(rawText || '').trim();
    // Strip any leaked CSS rules or custom property declarations
    s = s.replace(/\.[a-z0-9_-]+[\s\S]*?\{[\s\S]*?\}/gi, ' ')
         .replace(/:root\s*\{[\s\S]*?\}/gi, ' ')
         .replace(/--[a-z0-9_-]+\s*:[^;]+;?/gi, ' ')
         .replace(/^\[\s*[^\]]+\]\s*/g, '')
         .replace(/^만화로 쉽게 배우는 AI 교과서\s*\d+장(?:\(완결\))?입니다\.\s*/g, '')
         .replace(/\s+/g, ' ')
         .trim();
    if (s.length < 18 && fallbackSub) s = fallbackSub;
    if (s.length > 108) s = s.slice(0, 106).replace(/\s+\S*$/, '') + '…';
    return s;
  }

  /* SEO-Safe Editorial Card: Clean Title-First Hierarchy (zero chopped 28px fragments, zero CSS leak),
   * full zero-truncation platform badges, and CSS-only Blind Mode veil + [정체 열기] button.
   */
  function renderDiscoveryCard(post, opts) {
    opts = opts || {};
    var keynoteHelper = opts.keynoteHelper;
    var spec = (keynoteHelper && keynoteHelper.getKeynoteSpec)
      ? keynoteHelper.getKeynoteSpec(post)
      : { takeaway: post.excerpt || '', band: post.discBand || 'lab' };
    var band = (spec && spec.band) || post.discBand || 'lab';
    var mySet = opts.mySet || null;
    var isRevealed = !!(opts.revealedSet && opts.revealedSet.has(post.slug));
    var roleLabel = opts.roleLabel || '';
    var badgeText = opts.badgeText || post.trackLabel || '';
    var numLabel = opts.numLabel || '';
    var openIdAttr = opts.useInlineReader ? (' data-open="' + esc(post.id) + '"') : '';
    var dateTxt = post.md || (post.date ? post.date.slice(5).replace('-', '.') : '');
    var meta = (post.readMin || 4) + '분 읽기' + (dateTxt ? (' · ' + dateTxt) : '');

    var headBadge = numLabel ? (badgeText + ' · ' + numLabel) : badgeText;
    var cleanTitle = cleanCardTitle(post.title);
    var summaryTxt = cleanCardSummary(post.excerpt || (spec && spec.takeaway) || '', post.trackLabel);

    var topRowHtml = roleLabel
      ? '<div class="kn-card__top">' +
          '<span class="disc-role-pill" data-role="' + esc(opts.roleKey || 'hidden') + '"><i class="kn-card__dot" aria-hidden="true"></i>' + esc(roleLabel + ' · ' + headBadge) + '</span>' +
          '<span class="kn-card__meta">' + esc(meta) + '</span>' +
        '</div>'
      : '<div class="kn-card__top">' +
          '<span class="kn-card__badge"><i class="kn-card__dot" aria-hidden="true"></i>' + esc(headBadge) + '</span>' +
          '<span class="kn-card__meta">' + esc(meta) + '</span>' +
        '</div>';

    return '<article class="kn-card kn-card--disc kn-card--editorial' + (roleLabel ? ' is-tray-card' : '') + (isRevealed ? ' is-revealed' : '') + '" data-band="' + esc(band) + '" data-slug="' + esc(post.slug) + '">' +
      topRowHtml +
      '<div class="kn-card__maskable">' +
        '<div class="kn-card__foot kn-card__foot--main">' +
          '<h3 class="kn-card__title"><a class="kn-card__link" href="' + esc(post.href || '#') + '" title="' + esc(post.title) + '"' + openIdAttr + ' data-disc-slug="' + esc(post.slug) + '">' + esc(cleanTitle) + '</a></h3>' +
          '<p class="kn-card__takeaway">' + esc(summaryTxt) + '</p>' +
        '</div>' +
        '<div class="blind-veil">' +
          '<div class="blind-veil__kicker">계급장 떼고 결로 고르기 · ' + esc(post.readMin || 4) + '분 분량</div>' +
          '<p class="blind-veil__pitch">' + esc(post.blindPitch) + '</p>' +
          '<div class="blind-veil__acts">' +
            '<button type="button" class="blind-reveal-btn" data-reveal-slug="' + esc(post.slug) + '">' + EYE_SVG + '<span>정체 열기</span></button>' +
            '<a class="blind-go-link" href="' + esc(post.href || '#') + '"' + openIdAttr + ' data-disc-slug="' + esc(post.slug) + '">바로 읽기</a>' +
          '</div>' +
        '</div>' +
      '</div>' +
      renderPlatformBadges(post.platforms, mySet) +
    '</article>';
  }

  /* ---------- Cross-Category 3-Axis Vector Crossover Bridge (for Article Bottom) ---------- */
  function vectorSimilarity(a, b) {
    if (!a || !b) return 70;
    var dp = (a.pacing || 60) - (b.pacing || 60);
    var dw = (a.warmth || 60) - (b.warmth || 60);
    var dd = (a.density || 60) - (b.density || 60);
    var dist = Math.sqrt(dp * dp + dw * dw + dd * dd); // max ~173
    return Math.max(0, Math.min(100, Math.round(100 - (dist / 1.45))));
  }

  function describeVectorResonance(curVec, candVec, cand) {
    var dp = Math.abs((curVec.pacing || 60) - (candVec.pacing || 60));
    var dw = Math.abs((curVec.warmth || 60) - (candVec.warmth || 60));
    var dd = Math.abs((curVec.density || 60) - (candVec.density || 60));
    if (dd <= dw && dd <= dp) return '실전 밀도와 문제 해결 결이 닮은 다른 주제 노트';
    if (dw <= dp) return '이야기 온도와 설명 눈높이가 닮은 이웃 노트';
    return '읽는 호흡이 비슷해 부담 없이 이어지는 다른 분야 글';
  }

  function pickCrossoverPosts(currentPost, allPosts, count) {
    count = count || 3;
    if (!currentPost || !Array.isArray(allPosts) || allPosts.length < 2) return [];
    var mySet = new Set(loadMyPlatforms());
    var cooldownMap = loadCooldownMap();
    var nowMs = Date.now();
    var curSlug = currentPost.slug || extractSlug(currentPost.href);
    var curTrack = currentPost.trackKey || resolveTrackKey(currentPost);
    var curVec = currentPost.vectors || inferVectors(currentPost, curTrack, curSlug);

    // Must cross category/track boundary
    var crossPool = allPosts.filter(function (p) {
      return p.slug !== curSlug && p.trackKey !== curTrack;
    });
    if (crossPool.length < count) {
      crossPool = allPosts.filter(function (p) { return p.slug !== curSlug; });
    }

    var scored = crossPool.map(function (cand) {
      var sim = vectorSimilarity(curVec, cand.vectors);
      var popDamp = 6.2 * Math.log(1 + Math.max(0, cand.fameIndex || 50));
      var coolPen = computeCooldownPenalty(cand.slug, cooldownMap, nowMs) * 0.6;
      var platBonus = countMatchedPlatforms(cand, mySet) > 0 ? 10 : 0;
      var hiddenBonus = cand.fameTier === 'hidden' ? 8 : (cand.fameTier === 'rising' ? 4 : 0);
      return {
        post: cand,
        sim: sim,
        hiddenBonus: hiddenBonus,
        score: sim - popDamp - coolPen + platBonus + hiddenBonus
      };
    }).sort(function (a, b) { return b.score - a.score; });

    var chosen = [];
    var usedTracks = new Set();
    for (var i = 0; i < scored.length && chosen.length < count; i++) {
      if (usedTracks.has(scored[i].post.trackKey)) continue;
      usedTracks.add(scored[i].post.trackKey);
      chosen.push(scored[i]);
    }
    for (var j = 0; j < scored.length && chosen.length < count; j++) {
      if (chosen.indexOf(scored[j]) === -1) chosen.push(scored[j]);
    }
    return chosen.map(function (item) {
      return {
        post: item.post,
        bridgeTag: item.post.trackLabel || '이웃 노트',
        reason: describeVectorResonance(curVec, item.post.vectors || {}, item.post)
      };
    });
  }

  function renderCrossoverBridgeHtml(currentPost, allPosts, opts) {
    opts = opts || {};
    var picks = pickCrossoverPosts(currentPost, allPosts, 3);
    if (!picks.length) return '';
    var mySet = new Set(loadMyPlatforms());
    var cardsHtml = picks.map(function (item) {
      var p = item.post;
      var openAttr = opts.useInlineReader ? (' data-open="' + esc(p.id) + '"') : '';
      return '<article class="xo-card" data-band="' + esc(p.discBand || 'lab') + '">' +
        '<div class="xo-card__top">' +
          '<span class="xo-bridge-pill"><i class="kn-card__dot" aria-hidden="true"></i>' + esc(item.bridgeTag) + '</span>' +
          '<span class="kn-card__meta">' + esc((p.readMin || 4) + '분 · ' + (p.fameLabel || '수작')) + '</span>' +
        '</div>' +
        '<h3 class="xo-card__title"><a class="kn-card__link" href="' + esc(p.href || '#') + '" title="' + esc(p.title) + '"' + openAttr + ' data-disc-slug="' + esc(p.slug) + '">' + esc(cleanCardTitle(p.title)) + '</a></h3>' +
        '<p class="xo-card__reason">' + esc(item.reason) + '</p>' +
        renderPlatformBadges(p.platforms, mySet) +
      '</article>';
    }).join('');

    return '<section class="xo-bridge" aria-label="카테고리 크로스오버 추천">' +
      '<div class="xo-bridge__head">' +
        '<div>' +
          '<div class="sec-kicker">CROSSOVER BRIDGE · 다른 주제 속 닮은 결</div>' +
          '<h2 class="xo-bridge__title">같은 분류만 맴돌지 않도록 고른 이웃 분야 숨은 노트</h2>' +
        '</div>' +
        '<span class="xo-bridge__note">3축 결 공명도(호흡·온도·밀도) + 숨은 보석 발굴 보정 적용 · 서열 점수 비표시</span>' +
      '</div>' +
      '<div class="xo-grid">' + cardsHtml + '</div>' +
    '</section>';
  }

  global.TAV_DISCOVERY = {
    esc: esc,
    isCrawler: isCrawler,
    extractSlug: extractSlug,
    BASE_PLATFORMS: BASE_PLATFORMS,
    TRACK_LABELS: TRACK_LABELS,
    parseEmbeddedMetaFromHtml: parseEmbeddedMetaFromHtml,
    parseEmbeddedMetaFromDom: parseEmbeddedMetaFromDom,
    enrichPosts: enrichPosts,
    getAvailablePlatforms: getAvailablePlatforms,
    loadMyPlatforms: loadMyPlatforms,
    saveMyPlatforms: saveMyPlatforms,
    loadBlindMode: function () { return loadBoolPref(STORAGE_BLIND, false); },
    saveBlindMode: function (v) { saveBoolPref(STORAGE_BLIND, v); },
    loadFreshOnly: function () { return loadBoolPref(STORAGE_FRESH_ONLY, false); },
    saveFreshOnly: function (v) { saveBoolPref(STORAGE_FRESH_ONLY, v); },
    loadCooldownMap: loadCooldownMap,
    recordImpressions: recordImpressions,
    recordClick: recordClick,
    scorePost: scorePost,
    pickThreePerspectives: pickThreePerspectives,
    renderPlatformBadges: renderPlatformBadges,
    renderDiscoveryCard: renderDiscoveryCard,
    pickCrossoverPosts: pickCrossoverPosts,
    renderCrossoverBridgeHtml: renderCrossoverBridgeHtml
  };
})(window);

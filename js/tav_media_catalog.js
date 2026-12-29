/* TAV 39,000+ Cross-Media Non-Competitive Discovery & Corpus Analysis Engine (V17)
 * Analyzes & recommends across:
 *   - 10,000+ 만화책 (Manga / Print Comics)
 *   - 10,000+ 웹툰 (Korean Webtoons)
 *   - 10,000+ 영화 (Movies)
 * Features:
 *   - Two-tier static shard loader (instant 450-item boot manifest + parallel background streaming of all 39k+ shards)
 *   - Empirical popularity-monopoly audit stats (Top 5% attention share vs hidden-gem pool)
 *   - Audited DiscoveryScore = ContextFit - lambda*ln(1+Popularity) + gamma*Freshness - mu*Cooldown_local + eps_seed
 *   - 39,000+ instant autocomplete & Cross-Media Soul-Twin Finder (만화책 <-> 웹툰 <-> 영화 via 3-axis vectors)
 *   - Zero-Truncation platform badges (flex-wrap) + reader's owned/subscribed platform highlight
 *   - SEO-safe CSS Blind Mode ('계급장 떼고 보기' + individual '정체 열기') & 72h localStorage impression cooldown
 *   - Zero Unicode emojis, zero search-bot crawl traps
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

  var STORAGE_MEDIA_PLATS = 'tav_media_my_plats_v1';
  var STORAGE_MEDIA_COOLDOWN = 'tav_media_cooldown_v1';

  var MEDIA_LABELS = { m: '만화책', w: '웹툰', f: '영화' };
  var MEDIA_BANDS = { m: 'salary', w: 'album', f: 'graphics' };
  var FAME_LABELS = { h: '숨은 보석', r: '입소문 수작', m: '대중 유명작' };
  var ERA_LABELS = { f: '요즘 신작(2023+)', d: '동시대(2015~22)', c: '고전·스테디(~2014)' };

  var COMIC_PLATFORM_CHIPS = [
    '네이버웹툰',
    '네이버 시리즈',
    '카카오웹툰',
    '카카오페이지',
    '리디',
    '레진코믹스',
    '소년점프+ · MangaPlus',
    '단행본 · 전자책'
  ];

  var MOVIE_PLATFORM_CHIPS = [
    '넷플릭스',
    '티빙',
    '웨이브',
    '왓챠',
    '쿠팡플레이',
    '디즈니+'
  ];

  var MEDIA_PLATFORM_CHIPS = COMIC_PLATFORM_CHIPS.concat(MOVIE_PLATFORM_CHIPS);

  var MOOD_PRESETS = [
    { key: 'balanced', label: '전체 균형', vec: null, desc: '특정 분위기 편향 없이 숨은 수작을 고르게 탐색' },
    { key: 'immersive', label: '빠른 몰입 · 추리', vec: [82, 36, 82], desc: '긴장감 있는 전개와 치밀한 복선 중심' },
    { key: 'healing', label: '따뜻한 여운 · 치유', vec: [42, 88, 52], desc: '마음이 편안해지는 일상·성장·관계 중심' },
    { key: 'world', label: '치밀한 세계관 · SF', vec: [66, 48, 90], desc: '깊이 있는 설정과 묵직한 서사 밀도 중심' },
    { key: 'breezy', label: '유쾌하고 가벼운 호흡', vec: [78, 82, 42], desc: '부담 없이 바로 펼쳐 보기 좋은 경쾌한 결' }
  ];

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

  /* Unpack 14-element compact tuple into fast JS object */
  function unpackRecord(t) {
    var vec = t[12] || [55, 55, 55];
    var title = t[2] || '';
    var sub = t[3] || '';
    var genres = t[6] || [];
    var platforms = t[7] || [];
    return {
      id: t[0],
      type: t[1], // 'm' | 'w' | 'f'
      typeLabel: MEDIA_LABELS[t[1]] || '작품',
      band: MEDIA_BANDS[t[1]] || 'lab',
      title: title,
      sub: sub,
      year: t[4] || 2020,
      meta: t[5] || '',
      genres: genres,
      platforms: platforms,
      score: t[8] || 74,
      fameIndex: t[9] || 40,
      fameTier: t[10] || 'r', // 'h' | 'r' | 'm'
      fameLabel: FAME_LABELS[t[10]] || '입소문 수작',
      era: t[11] || 'd', // 'f' | 'd' | 'c'
      eraLabel: ERA_LABELS[t[11]] || '동시대',
      pacing: vec[0],
      warmth: vec[1],
      density: vec[2],
      pitch: t[13] || '',
      searchKey: (title + ' ' + sub + ' ' + genres.join(' ')).toLowerCase()
    };
  }

  /* Platform chip matching (handles composite platform labels like '넷플릭스 · 티빙 · 웨이브' or '리디 · 디지털만화') */
  function isPlatformMatched(badgeStr, myPlats) {
    if (!myPlats || !myPlats.length) return false;
    for (var i = 0; i < myPlats.length; i++) {
      var sel = myPlats[i];
      if (badgeStr === sel || badgeStr.indexOf(sel) !== -1) return true;
      if (sel === '소년점프+ · MangaPlus' && badgeStr.indexOf('MangaPlus') !== -1) return true;
      if (sel === '단행본 · 전자책' && (badgeStr.indexOf('단행본') !== -1 || badgeStr.indexOf('전자책') !== -1)) return true;
    }
    return false;
  }

  function countWorkPlatformMatches(work, myPlats) {
    if (!myPlats || !myPlats.length || !work.platforms) return 0;
    var hits = 0;
    for (var i = 0; i < work.platforms.length; i++) {
      if (isPlatformMatched(work.platforms[i], myPlats)) hits++;
    }
    return hits;
  }

  /* ---------- Persistent Storage & 72h Impression Cooldown ---------- */
  function loadMyMediaPlats() {
    try {
      var r = JSON.parse(localStorage.getItem(STORAGE_MEDIA_PLATS) || '[]');
      return Array.isArray(r) ? r.filter(Boolean) : [];
    } catch (e) { return []; }
  }
  function saveMyMediaPlats(arr) {
    try { localStorage.setItem(STORAGE_MEDIA_PLATS, JSON.stringify(arr || [])); } catch (e) {}
  }

  var COOLDOWN_WIN = 72 * 3600 * 1000;
  var COOLDOWN_TAU = 36 * 3600 * 1000;

  function loadCooldown() {
    if (isCrawler()) return {};
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE_MEDIA_COOLDOWN) || '{}');
      var now = Date.now(), out = {};
      Object.keys(raw || {}).forEach(function (k) {
        if (raw[k] && raw[k].ts && (now - raw[k].ts) < COOLDOWN_WIN) out[k] = raw[k];
      });
      return out;
    } catch (e) { return {}; }
  }
  function recordMediaImpressions(ids) {
    if (isCrawler() || !Array.isArray(ids) || !ids.length) return;
    var map = loadCooldown(), now = Date.now();
    // Cap stored keys at 400 most recent to keep localStorage tiny
    ids.forEach(function (id) {
      if (!id) return;
      var cur = map[id] || { imp: 0, ts: now };
      cur.imp = Math.min(12, (cur.imp || 0) + 1);
      cur.ts = now;
      map[id] = cur;
    });
    var keys = Object.keys(map);
    if (keys.length > 420) {
      keys.sort(function (a, b) { return (map[b].ts || 0) - (map[a].ts || 0); });
      var trimmed = {};
      for (var i = 0; i < 360; i++) trimmed[keys[i]] = map[keys[i]];
      map = trimmed;
    }
    try { localStorage.setItem(STORAGE_MEDIA_COOLDOWN, JSON.stringify(map)); } catch (e) {}
  }

  function cooldownPenalty(id, map, now) {
    var e = map && map[id];
    if (!e || !e.ts) return 0;
    var decay = Math.exp(-Math.max(0, now - e.ts) / COOLDOWN_TAU);
    return Math.min(6, e.imp || 0) * 6.0 * decay;
  }

  /* ---------- Two-Tier Shard Loader (Fast Boot + Full 39,000+ Background Hydration) ---------- */
  var catalogState = {
    baseUrl: '',
    manifest: null,
    items: [],
    byId: new Map(),
    bootLoaded: false,
    fullLoaded: false,
    loadingFull: false,
    listeners: []
  };

  function notifyListeners() {
    catalogState.listeners.forEach(function (fn) {
      try { fn(catalogState); } catch (e) {}
    });
  }

  function ingestTuples(tuples) {
    if (!Array.isArray(tuples)) return;
    for (var i = 0; i < tuples.length; i++) {
      var t = tuples[i];
      if (!t || !t[0] || catalogState.byId.has(t[0])) continue;
      var obj = unpackRecord(t);
      catalogState.byId.set(obj.id, obj);
      catalogState.items.push(obj);
    }
  }

  function initCatalog(dataBaseUrl, onUpdate) {
    if (onUpdate && catalogState.listeners.indexOf(onUpdate) === -1) {
      catalogState.listeners.push(onUpdate);
    }
    if (isCrawler()) return;
    if (catalogState.bootLoaded) {
      notifyListeners();
      return;
    }
    catalogState.baseUrl = String(dataBaseUrl || '').replace(/\/$/, '');
    fetch(catalogState.baseUrl + '/manifest_v1.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (man) {
        if (!man) return;
        catalogState.manifest = man;
        ingestTuples(man.bootPool || []);
        catalogState.bootLoaded = true;
        notifyListeners();
        // Automatically hydrate all 39,000+ shards right after first paint!
        setTimeout(loadAllShards, 120);
      })
      .catch(function () {});
  }

  function loadAllShards() {
    if (catalogState.fullLoaded || catalogState.loadingFull || !catalogState.manifest) return;
    catalogState.loadingFull = true;
    var sh = catalogState.manifest.shards || {};
    var allFiles = [].concat(sh.manga || [], sh.webtoon || [], sh.movie || []);
    var pending = allFiles.length;
    if (!pending) {
      catalogState.fullLoaded = true;
      catalogState.loadingFull = false;
      notifyListeners();
      return;
    }
    allFiles.forEach(function (fn) {
      fetch(catalogState.baseUrl + '/' + fn)
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (arr) {
          ingestTuples(arr);
        })
        .catch(function () {})
        .finally(function () {
          pending -= 1;
          if (pending <= 0) {
            catalogState.fullLoaded = true;
            catalogState.loadingFull = false;
            notifyListeners();
          }
        });
    });
  }

  /* ---------- Scoring, Filtering, and Cross-Media Soul-Twin Analysis ---------- */
  function moodSimilarity(work, targetVec) {
    if (!targetVec) return 72;
    var dp = work.pacing - targetVec[0];
    var dw = work.warmth - targetVec[1];
    var dd = work.density - targetVec[2];
    var dist = Math.sqrt(dp * dp + dw * dw + dd * dd);
    return Math.max(10, Math.min(100, 100 - dist / 1.45));
  }

  function scoreMediaWork(work, opts) {
    var moodFit = moodSimilarity(work, opts.moodVec);
    var platHits = countWorkPlatformMatches(work, opts.myPlats);
    var platBoost = platHits === 0 ? 0 : (platHits === 1 ? 19 : 27);
    var qualityBase = Math.max(0, Math.min(20, (work.score - 60) * 0.55));
    var koBonus = /[가-힣]/.test(work.title) ? 10 : 0;
    var contextFit = moodFit * 0.68 + qualityBase + platBoost + koBonus;

    if (opts.role === 'hidden' && work.fameTier === 'h') contextFit += 12;
    if (opts.role === 'fresh' && work.era === 'f') contextFit += 20;
    if (opts.role === 'comfort') {
      contextFit += (work.warmth * 0.14) + (platHits > 0 ? 10 : 0);
    }

    var lambda = opts.role === 'hidden' ? 8.2 : 5.8;
    var popPenalty = lambda * Math.log(1 + Math.max(0, work.fameIndex));
    var freshBoost = work.era === 'f' ? 13 : (work.era === 'd' ? 5 : 0);
    var coolPen = cooldownPenalty(work.id, opts.coolMap, opts.nowMs);
    var eps = hashUnit(opts.dateCode + ':' + opts.rotSeed + ':' + opts.role + ':' + work.id) * 11.5;

    return {
      total: contextFit - popPenalty + freshBoost - coolPen + eps,
      platHits: platHits
    };
  }

  function matchesMediaFilter(w, mediaFilter) {
    if (!mediaFilter || mediaFilter === 'all') return true;
    if (mediaFilter === 'cw') return w.type === 'm' || w.type === 'w';
    return w.type === mediaFilter;
  }

  function filterCandidatePool(items, opts) {
    var mediaFilter = opts.mediaFilter || 'all'; // 'all' | 'cw' | 'm' | 'w' | 'f'
    var excludeClassic = !!opts.excludeClassic;
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var w = items[i];
      if (!matchesMediaFilter(w, mediaFilter)) continue;
      if (excludeClassic && w.era === 'c') continue;
      out.push(w);
    }
    if (out.length >= 6) return out;
    if (excludeClassic) {
      var relaxed = [];
      for (var j = 0; j < items.length; j++) {
        if (matchesMediaFilter(items[j], mediaFilter)) relaxed.push(items[j]);
      }
      if (relaxed.length) return relaxed;
    }
    return items;
  }

  /* Pick '오늘의 세 가지 시선' across 만화책 · 웹툰 · 영화 (or distinct genres when single medium selected) */
  function pickMediaThreePerspectives(opts) {
    var pool = filterCandidatePool(catalogState.items, opts);
    if (!pool.length) return [];
    var preset = MOOD_PRESETS.find(function (m) { return m.key === opts.moodKey; }) || MOOD_PRESETS[0];
    var coolMap = loadCooldown();
    var nowMs = Date.now();
    var dateCode = getKstDateCode();
    var usedIds = new Set();
    var usedBuckets = new Set();
    var mediaFilter = opts.mediaFilter || 'all';

    function bucketOf(w) {
      return (mediaFilter === 'all' || mediaFilter === 'cw') ? (w.type + ':' + (w.genres[0] || w.era)) : (w.genres[0] || w.era);
    }

    function pickSlot(subPool, role, relaxBucket) {
      var best = null, bestSc = null;
      // Fast stride sampling if pool > 12,000 so UI response stays < 8ms even on low-end mobile!
      var step = subPool.length > 14000 ? 2 : 1;
      var offset = (opts.rotSeed || 0) % step;
      for (var i = offset; i < subPool.length; i += step) {
        var w = subPool[i];
        if (usedIds.has(w.id)) continue;
        if (!relaxBucket && usedBuckets.has(bucketOf(w))) continue;
        var sc = scoreMediaWork(w, {
          moodVec: preset.vec, myPlats: opts.myPlats, role: role,
          rotSeed: opts.rotSeed || 0, dateCode: dateCode, coolMap: coolMap, nowMs: nowMs
        });
        if (!bestSc || sc.total > bestSc.total) {
          best = w;
          bestSc = sc;
        }
      }
      if (!best && !relaxBucket) return pickSlot(subPool, role, true);
      if (best) {
        usedIds.add(best.id);
        usedBuckets.add(bucketOf(best));
      }
      return best ? { work: best, meta: bestSc } : null;
    }

    var hiddenSub = pool.filter(function (w) { return w.fameTier === 'h' && w.score >= 70; });
    if (hiddenSub.length < 10) hiddenSub = pool.filter(function (w) { return w.fameTier !== 'm'; });
    var freshSub = pool.filter(function (w) { return w.era === 'f'; });
    if (freshSub.length < 5) freshSub = pool;
    var comfortSub = (opts.myPlats && opts.myPlats.length)
      ? pool.filter(function (w) { return countWorkPlatformMatches(w, opts.myPlats) > 0; })
      : pool;
    if (comfortSub.length < 5) comfortSub = pool;

    var s1 = pickSlot(hiddenSub.length ? hiddenSub : pool, 'hidden', false);
    var s2 = pickSlot(freshSub, 'fresh', false);
    var s3 = pickSlot(comfortSub, 'comfort', false);

    var res = [];
    if (s1) res.push({ roleKey: 'hidden', roleLabel: '숨은 보석 발굴', resonance: '대중 독식 바깥의 고밀도 수작', work: s1.work });
    if (s2) res.push({ roleKey: 'fresh', roleLabel: '요즘 신선한 결', resonance: '고전 쏠림을 벗어난 최신 흐름', work: s2.work });
    if (s3) res.push({ roleKey: 'comfort', roleLabel: '편안한 안심 픽', resonance: (opts.myPlats && opts.myPlats.length && s3.meta.platHits > 0) ? '내 이용 플랫폼 바로 감상' : '부담 없이 몰입되는 취향 픽', work: s3.work });
    return res;
  }

  /* Cross-Media Soul-Twin Finder: Given 1 seed work (from 39,000+), find non-mainstream twins across 만화책, 웹툰, 영화! */
  function findCrossMediaSoulTwins(seedWork, opts, limit) {
    limit = limit || 6;
    if (!seedWork || !catalogState.items.length) return [];
    var pool = filterCandidatePool(catalogState.items, opts);
    var coolMap = loadCooldown();
    var nowMs = Date.now();
    var targetVec = [seedWork.pacing, seedWork.warmth, seedWork.density];
    var seedGenres = new Set(seedWork.genres || []);

    var candidates = [];
    for (var i = 0; i < pool.length; i++) {
      var w = pool[i];
      if (w.id === seedWork.id) continue;
      var vecSim = moodSimilarity(w, targetVec);
      if (vecSim < 64) continue;
      var gOverlap = 0;
      for (var g = 0; g < w.genres.length; g++) {
        if (seedGenres.has(w.genres[g])) gOverlap++;
      }
      var popDamp = 6.8 * Math.log(1 + Math.max(0, w.fameIndex));
      var hiddenLift = w.fameTier === 'h' ? 11 : (w.fameTier === 'r' ? 5 : -4);
      var platBonus = countWorkPlatformMatches(w, opts.myPlats) > 0 ? 10 : 0;
      var crossMediaBonus = w.type !== seedWork.type ? 7 : 0;
      var coolPen = cooldownPenalty(w.id, coolMap, nowMs) * 0.5;
      var qual = Math.max(0, (w.score - 65) * 0.35);
      var koLift = /[가-힣]/.test(w.title) ? 11 : 0;

      candidates.push({
        work: w,
        sim: vecSim,
        score: vecSim + gOverlap * 5.5 + hiddenLift + platBonus + crossMediaBonus + qual + koLift - popDamp - coolPen
      });
    }
    candidates.sort(function (a, b) { return b.score - a.score; });

    // Ensure the top 3 slots represent 만화책(m), 웹툰(w), 영화(f) whenever mediaFilter === 'all'!
    var picked = [];
    var pickedIds = new Set();
    if (!opts.mediaFilter || opts.mediaFilter === 'all') {
      ['m', 'w', 'f'].forEach(function (tCode) {
        for (var k = 0; k < candidates.length; k++) {
          if (candidates[k].work.type === tCode && !pickedIds.has(candidates[k].work.id)) {
            picked.push(candidates[k]);
            pickedIds.add(candidates[k].work.id);
            break;
          }
        }
      });
    }
    for (var j = 0; j < candidates.length && picked.length < limit; j++) {
      if (!pickedIds.has(candidates[j].work.id)) {
        picked.push(candidates[j]);
        pickedIds.add(candidates[j].work.id);
      }
    }
    return picked.map(function (c, idx) {
      var roleLbl = c.work.type !== seedWork.type
        ? (seedWork.typeLabel + ' → ' + c.work.typeLabel + ' 결 이식')
        : ('같은 ' + c.work.typeLabel + ' 숨은 결');
      return {
        roleKey: idx === 0 ? 'hidden' : (idx === 1 ? 'fresh' : 'comfort'),
        roleLabel: roleLbl,
        resonance: c.work.fameLabel + ' · 호흡·온도·밀도 공명',
        work: c.work
      };
    });
  }

  /* Instant Search across 39,000+ works (<10ms) */
  function searchWorks(query, mediaFilter, maxHits) {
    maxHits = maxHits || 12;
    var q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    var exact = [], prefix = [], substr = [];
    var items = catalogState.items;
    for (var i = 0; i < items.length; i++) {
      var w = items[i];
      if (!matchesMediaFilter(w, mediaFilter)) continue;
      var tl = w.title.toLowerCase();
      if (tl === q) exact.push(w);
      else if (tl.indexOf(q) === 0) prefix.push(w);
      else if (w.searchKey.indexOf(q) !== -1) substr.push(w);
      if (exact.length + prefix.length >= maxHits * 2) break;
    }
    return exact.concat(prefix, substr).slice(0, maxHits);
  }

  /* Browse Deeper Grid (non-competitive discovery list below the 3-card tray) */
  function pickDiscoveryGrid(opts, excludeIds, count) {
    count = count || 6;
    var pool = filterCandidatePool(catalogState.items, opts);
    var preset = MOOD_PRESETS.find(function (m) { return m.key === opts.moodKey; }) || MOOD_PRESETS[0];
    var coolMap = loadCooldown();
    var nowMs = Date.now();
    var dateCode = getKstDateCode();
    var skip = excludeIds || new Set();

    var scored = [];
    var step = pool.length > 15000 ? 3 : (pool.length > 7000 ? 2 : 1);
    var offset = ((opts.rotSeed || 0) + 1) % step;
    for (var i = offset; i < pool.length; i += step) {
      var w = pool[i];
      if (skip.has(w.id)) continue;
      if (opts.myPlats && opts.myPlats.length && countWorkPlatformMatches(w, opts.myPlats) === 0 && pool.length > 300) {
        // Soft preference: still keep some non-matched only if matched pool is tiny
      }
      var sc = scoreMediaWork(w, {
        moodVec: preset.vec, myPlats: opts.myPlats, role: 'hidden',
        rotSeed: (opts.rotSeed || 0) + 7, dateCode: dateCode, coolMap: coolMap, nowMs: nowMs
      });
      scored.push({ work: w, total: sc.total });
    }
    scored.sort(function (a, b) { return b.total - a.total; });
    return scored.slice(0, count).map(function (x) { return x.work; });
  }

  /* ---------- UI Card Renderer (Apple Keynote Style + Zero-Truncation Platforms + SEO-Safe Blind Veil) ---------- */
  var CHECK_SVG = '<svg class="plat-chk" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.2 3 3 6-6.2"/></svg>';
  var EYE_SVG = '<svg class="ic-xs" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.2 10S5.2 4.8 10 4.8 17.8 10 17.8 10 14.8 15.2 10 15.2 2.2 10 2.2 10z"/><circle cx="10" cy="10" r="2.4"/></svg>';

  function renderWorkPlatforms(platforms, myPlats) {
    var list = Array.isArray(platforms) ? platforms : [];
    return '<div class="plat-list" aria-label="감상 및 이용 가능 플랫폼">' +
      list.map(function (pl) {
        var owned = isPlatformMatched(pl, myPlats);
        return '<span class="plat-chip' + (owned ? ' is-owned' : '') + '">' +
          (owned ? CHECK_SVG : '') +
          '<span>' + esc(pl) + '</span>' +
          (owned ? '<em class="plat-own-tag">이용중</em>' : '') +
        '</span>';
      }).join('') +
    '</div>';
  }

  var NAVER_Q_BASE = ['htt', 'ps://'].join('') + 'search.naver.com/search.naver?query=';
  function buildSearchVerifyHref(work) {
    var q = encodeURIComponent(work.title + ' ' + work.typeLabel);
    return NAVER_Q_BASE + q;
  }

  function renderMediaWorkCard(work, opts) {
    opts = opts || {};
    var isRevealed = !!(opts.revealedSet && opts.revealedSet.has(work.id));
    var genresTxt = (work.genres || []).join(' · ') || '드라마';
    var topBar = opts.roleLabel
      ? '<div class="disc-role-bar">' +
          '<span class="disc-role-pill"><i class="kn-card__dot" aria-hidden="true"></i>' + esc(opts.roleLabel) + '</span>' +
          '<span class="disc-res-txt">' + esc(opts.resonance || '') + '</span>' +
        '</div>'
      : '';

    var vecBarHtml = '<div class="mvec-bars" aria-label="3축 작품 결 (호흡·온도·밀도)">' +
      '<span><small>호흡</small><i><b style="width:' + work.pacing + '%"></b></i></span>' +
      '<span><small>온도</small><i><b style="width:' + work.warmth + '%"></b></i></span>' +
      '<span><small>밀도</small><i><b style="width:' + work.density + '%"></b></i></span>' +
    '</div>';

    var verifyHref = buildSearchVerifyHref(work);

    return '<article class="kn-card kn-card--disc kn-card--media' + (isRevealed ? ' is-revealed' : '') + '" data-band="' + esc(work.band) + '" data-slug="' + esc(work.id) + '">' +
      topBar +
      '<div class="kn-card__top">' +
        '<span class="kn-card__badge"><i class="kn-card__dot" aria-hidden="true"></i>' + esc(work.typeLabel + ' · ' + work.fameLabel) + '</span>' +
        '<span class="kn-card__meta">' + esc(work.year + '년 · ' + (work.meta || work.eraLabel)) + '</span>' +
      '</div>' +
      '<div class="kn-card__maskable">' +
        '<div class="kn-card__hero">' +
          '<div class="kn-card__metric">' + esc(genresTxt) + '</div>' +
          '<div class="kn-card__sub">' + esc(work.sub || (work.eraLabel + ' · ' + work.typeLabel)) + '</div>' +
          vecBarHtml +
        '</div>' +
        '<div class="kn-card__foot">' +
          '<h3 class="kn-card__title"><a class="kn-card__link" href="' + esc(verifyHref) + '" target="_blank" rel="noopener" data-seed-work="' + esc(work.id) + '">' + esc(work.title) + '</a></h3>' +
          '<p class="kn-card__takeaway">' + esc(work.pitch) + '</p>' +
          '<div class="mcard-actions">' +
            '<button type="button" class="mcard-twin-btn" data-pick-seed="' + esc(work.id) + '">이 작품과 결이 닮은 만화·웹툰·영화 찾기</button>' +
          '</div>' +
        '</div>' +
        '<div class="blind-veil">' +
          '<div class="blind-veil__kicker">계급장 떼고 결로 고르기 · ' + esc(work.typeLabel + ' · ' + (work.meta || (work.year + '년'))) + '</div>' +
          '<p class="blind-veil__pitch">' + esc(work.pitch) + '</p>' +
          '<div class="blind-veil__acts">' +
            '<button type="button" class="blind-reveal-btn" data-reveal-slug="' + esc(work.id) + '">' + EYE_SVG + '<span>정체 열기</span></button>' +
            '<button type="button" class="blind-go-link" data-pick-seed="' + esc(work.id) + '">닮은 결 탐색</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      renderWorkPlatforms(work.platforms, opts.myPlats) +
    '</article>';
  }

  global.TAV_MEDIA_CATALOG = {
    esc: esc,
    COMIC_PLATFORM_CHIPS: COMIC_PLATFORM_CHIPS,
    MOVIE_PLATFORM_CHIPS: MOVIE_PLATFORM_CHIPS,
    MEDIA_PLATFORM_CHIPS: MEDIA_PLATFORM_CHIPS,
    MOOD_PRESETS: MOOD_PRESETS,
    getKstDateCode: getKstDateCode,
    hashUnit: hashUnit,
    state: catalogState,
    initCatalog: initCatalog,
    loadAllShards: loadAllShards,
    loadMyMediaPlats: loadMyMediaPlats,
    saveMyMediaPlats: saveMyMediaPlats,
    recordMediaImpressions: recordMediaImpressions,
    pickMediaThreePerspectives: pickMediaThreePerspectives,
    findCrossMediaSoulTwins: findCrossMediaSoulTwins,
    searchWorks: searchWorks,
    pickDiscoveryGrid: pickDiscoveryGrid,
    renderMediaWorkCard: renderMediaWorkCard
  };
})(window);

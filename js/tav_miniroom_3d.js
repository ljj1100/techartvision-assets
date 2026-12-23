import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const roomPanel = document.getElementById('cy-3d-panel');
let triggerResize3D = null;
let mounted = false;

    function initMiniroom3D() {
      const wrap = document.getElementById('cy-stage-wrap');
      const canvas = document.getElementById('cy-miniroom-canvas');
      const bubble = document.getElementById('cy-bubble');
      const zoomBtn = document.getElementById('cy-zoom-toggle');

      // 좁은 화면 · 터치 기기는 그림자 해상도와 픽셀 배율을 낮춰 가볍게 돌립니다.
      const lite = window.matchMedia('(max-width: 640px)').matches || (navigator.maxTouchPoints || 0) > 1;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.VSMShadowMap;      // 넓고 부드러운 반그림자

      // 파스텔 원색은 그대로 두고 햇살 하이라이트만 부드럽게 눌러 주는 톤 커브 (셰이더 청크가 다르면 ACES 로 대체)
      const chunks = THREE.ShaderChunk;
      const toneSrc = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
      if (chunks.tonemapping_pars_fragment.includes(toneSrc)) {
        chunks.tonemapping_pars_fragment = chunks.tonemapping_pars_fragment.replace(toneSrc,
          'vec3 CustomToneMapping( vec3 color ) {\n\t// soft shoulder\n\tcolor *= toneMappingExposure;\n\tvec3 over = max( color - 0.74, 0.0 );\n\treturn min( color, vec3( 0.74 ) ) + 0.26 * ( 1.0 - exp( - over / 0.26 ) );\n}');
      }
      renderer.toneMapping = chunks.tonemapping_pars_fragment.includes('soft shoulder') ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xf3eadf);

      let currentFrustum = 8.2;
      let targetFrustum = 8.2;
      let zoomedIn = false;
      const lookTarget = new THREE.Vector3(0, 1.0, 0);
      const desiredLook = new THREE.Vector3(0, 1.0, 0);

      const camera = new THREE.OrthographicCamera(-currentFrustum, currentFrustum, currentFrustum, -currentFrustum, 0.1, 80);
      camera.position.set(10, 8.2, 10);
      camera.lookAt(lookTarget);

      const roomPivot = new THREE.Group();
      scene.add(roomPivot);

      const interactables = [];
      function registerHit(mesh, tag, message, walkTo) {
        mesh.userData = { tag, message, walkTo };
        interactables.push(mesh);
      }

      // @@KIT_BEGIN@@ (scripts/sync_miniroom.py 가 샌드박스에서 복사해 넣는 구간 — 직접 고치지 마세요)
      // =====================================================================
      // 3인 가족 미니미 빌더 (MinimiKit)
      //  · 원본: theme/minimi-standalone-sandbox.html 의 [FABLE 작업 범위] 블록
      //  · 반환 리그 { group, head, legL, legR, armL, armR, torso } · head 피벗 y = 0.87 · 정면 +Z · 발바닥 y = 0
      //  · armL / legL = 캐릭터 기준 왼쪽(+X), armR / legR = 오른쪽(-X)
      //  · 눈 깜빡임 · 손인사 눈웃음 · 바보털/귀걸이 흔들림은 스스로 돕니다 (끄려면 MinimiKit.setIdle(false))
      // =====================================================================
      const MINIMI_LOOK = 'soft';

      const MinimiKit = (() => {
        const INK = 0x261c18, DEG = Math.PI / 180;
        const look = { mode: MINIMI_LOOK };
        const idle = { on: true };          // 눈 깜빡임 · 바보털 · 귀걸이 흔들림 같은 자체 아이들 모션
        const lookParts = [];

        // ── 수학 헬퍼 ─────────────────────────────────────────────────────────
        const clamp01 = (x) => Math.min(1, Math.max(0, x));
        const lerp = (a, b, t) => a + (b - a) * t;
        const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
        const tri = (x) => Math.abs((((x % 1) + 1) % 1) - 0.5) * 2;
        const signedDeg = (phi) => (phi > Math.PI ? phi - Math.PI * 2 : phi) / DEG;
        function keyLerp(x, keys) {
          if (x <= keys[0][0]) return keys[0][1];
          for (let i = 1; i < keys.length; i++) {
            if (x <= keys[i][0]) {
              const t = (x - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
              return lerp(keys[i - 1][1], keys[i][1], t * t * (3 - 2 * t));
            }
          }
          return keys[keys.length - 1][1];
        }
        function rng(seed) {
          let s = seed >>> 0;
          return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        }
        const css = (n) => '#' + n.toString(16).padStart(6, '0');
        function shade(n, k) {
          const f = (c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
          return 'rgb(' + f((n >> 16) & 255) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
        }

        // ── 재질 (룩 전환 가능) ────────────────────────────────────────────────
        const toonRamp = new THREE.DataTexture(new Uint8Array([148, 148, 148, 255, 208, 208, 208, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
        toonRamp.minFilter = THREE.NearestFilter;
        toonRamp.magFilter = THREE.NearestFilter;
        toonRamp.needsUpdate = true;
        const inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

        function makeMat(spec, mode) {
          if (spec.unlit) {
            const clear = spec.opacity !== undefined;
            return new THREE.MeshBasicMaterial({ color: spec.color, transparent: clear, opacity: clear ? spec.opacity : 1, depthWrite: !clear, toneMapped: false });
          }
          const color = spec.map ? 0xffffff : spec.color;
          if (mode === 'toon') return new THREE.MeshToonMaterial({ color, map: spec.map || null, gradientMap: toonRamp });
          const m = new THREE.MeshStandardMaterial({ color, map: spec.map || null, roughness: spec.rough === undefined ? 0.86 : spec.rough, metalness: spec.metal || 0 });
          if (spec.glow) {
            if (spec.map) { m.emissive.setScalar(spec.glow); m.emissiveMap = spec.map; }
            else m.emissive.set(spec.color).multiplyScalar(spec.glow);
          }
          return m;
        }

        function addHull(rec) {
          if (rec.hull || !(rec.outline > 0)) return;
          rec.hull = new THREE.Mesh(hullGeo(rec.hullFrom ? rec.hullFrom() : rec.mesh.geometry, rec.outline, rec.hullMinY), inkMat);
          rec.mesh.add(rec.hull);
        }

        function part(geo, spec, o) {
          o = o || {};
          const mesh = new THREE.Mesh(geo, makeMat(spec, look.mode));
          mesh.castShadow = o.cast !== false;
          mesh.receiveShadow = o.receive !== false;
          // toonFlat: 툰 룩에서는 그림자를 받지 않는 파츠 (앞머리 그림자가 얼굴에 선처럼 찍히는 것 방지)
          // hullFrom: 외곽선 헐을 만들 때만 쓰는 지오메트리 (끈처럼 외곽선보다 가는 디테일을 빼고 싶을 때)
          // hullMinY: 헐이 이 높이 아래로 내려가지 않게 함 (신발 외곽선이 바닥에 묻혀 끊기는 것 방지)
          const rec = { mesh, spec, mats: {}, outline: o.outline || 0, hull: null, toonFlat: !!o.toonFlat, hullFrom: o.hullFrom || null, hullMinY: o.hullMinY };
          rec.mats[look.mode] = mesh.material;
          lookParts.push(rec);
          if (look.mode === 'toon') { addHull(rec); if (rec.toonFlat) mesh.receiveShadow = false; }
          return mesh;
        }

        function setLook(mode) {
          look.mode = mode;
          lookParts.forEach((rec) => {
            const keepMap = rec.mesh.material.map;
            rec.mesh.material = rec.mats[mode] || (rec.mats[mode] = makeMat(rec.spec, mode));
            if (keepMap && rec.mesh.material.map) {
              rec.mesh.material.map = keepMap;
              if (rec.mesh.material.emissiveMap) rec.mesh.material.emissiveMap = keepMap;
            }
            if (mode === 'toon') addHull(rec);
            if (rec.hull) rec.hull.visible = mode === 'toon';
            if (rec.toonFlat) rec.mesh.receiveShadow = mode !== 'toon';
          });
        }

        // ── 지오메트리 헬퍼 ────────────────────────────────────────────────────
        function canvasTex(w, h, draw, repeat) {
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          draw(c.getContext('2d'), w, h);
          const t = new THREE.CanvasTexture(c);
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 4;
          if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
          return t;
        }

        const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
        function place(geo, p, r, s) {
          r = r || [0, 0, 0];
          const sv = s === undefined ? [1, 1, 1] : (typeof s === 'number' ? [s, s, s] : s);
          _m4.compose(new THREE.Vector3(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), new THREE.Vector3(sv[0], sv[1], sv[2]));
          geo.applyMatrix4(_m4);
          return geo;
        }

        function weldedNormals(geo) {
          const p = geo.attributes.position, n = geo.attributes.normal, map = new Map(), keys = new Array(p.count);
          for (let i = 0; i < p.count; i++) {
            const k = Math.round(p.getX(i) * 2000) + '_' + Math.round(p.getY(i) * 2000) + '_' + Math.round(p.getZ(i) * 2000);
            keys[i] = k;
            let a = map.get(k);
            if (!a) { a = [0, 0, 0]; map.set(k, a); }
            a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
          }
          const out = new Float32Array(p.count * 3);
          for (let i = 0; i < p.count; i++) {
            const a = map.get(keys[i]), l = Math.hypot(a[0], a[1], a[2]) || 1;
            out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
          }
          return out;
        }

        function smooth(geo) {
          geo.computeVertexNormals();
          geo.attributes.normal.array.set(weldedNormals(geo));
          return geo;
        }

        // 균일 두께 인버티드 헐: 정점을 (용접된) 노멀 방향으로 밀어낸 사본
        function hullGeo(geo, t, minY) {
          const p = geo.attributes.position, wn = weldedNormals(geo), arr = new Float32Array(p.count * 3);
          for (let i = 0; i < p.count; i++) {
            arr[i * 3] = p.getX(i) + wn[i * 3] * t;
            arr[i * 3 + 1] = p.getY(i) + wn[i * 3 + 1] * t;
            arr[i * 3 + 2] = p.getZ(i) + wn[i * 3 + 2] * t;
            if (minY !== undefined && arr[i * 3 + 1] < minY) arr[i * 3 + 1] = minY;
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
          if (geo.index) g.setIndex(geo.index);
          return g;
        }

        function mergeGeos(list) {
          let vCount = 0, iCount = 0;
          list.forEach((g) => { vCount += g.attributes.position.count; iCount += g.index ? g.index.count : g.attributes.position.count; });
          const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
          const col = list.some((g) => g.attributes.color) ? new Float32Array(vCount * 3).fill(1) : null;   // 정점 컬러가 있으면 함께 합침
          const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
          let vo = 0, io = 0;
          list.forEach((g) => {
            const n = g.attributes.position.count;
            pos.set(g.attributes.position.array.subarray(0, n * 3), vo * 3);
            if (g.attributes.normal) nor.set(g.attributes.normal.array.subarray(0, n * 3), vo * 3);
            if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, n * 2), vo * 2);
            if (col && g.attributes.color) col.set(g.attributes.color.array.subarray(0, n * 3), vo * 3);
            if (g.index) { for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo; }
            else { for (let i = 0; i < n; i++) idx[io++] = vo + i; }
            vo += n;
          });
          const out = new THREE.BufferGeometry();
          out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
          out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
          out.setIndex(new THREE.BufferAttribute(idx, 1));
          return out;
        }

        function geoFrom(pos, uvs, idx) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          g.setIndex(idx);
          return smooth(g);
        }

        // 프로파일 [[r, y], ...] (아래 → 위) 회전체. steps > 0 이면 스플라인으로 부드럽게.
        function lathe(profile, radial, steps) {
          let pts = profile.map((p) => new THREE.Vector2(p[0], p[1]));
          if (steps > 0) pts = new THREE.SplineCurve(pts).getSpacedPoints(steps);
          pts.forEach((p) => { if (p.x < 0.0006) p.x = 0.0006; });
          return new THREE.LatheGeometry(pts, radial || 20);
        }

        // XY 평면의 타원 호(반축 a, b)를 따라가는 띠. t = 반경 방향 반두께, w = Z 방향 반폭.
        function ringBand(a, b, u0, u1, t, w, nU, nV) {
          nU = nU || 20; nV = nV || 8;
          const pos = [], uvs = [], idx = [];
          // 양 끝을 반구처럼 둥글게 오므립니다 (끝 길이 ≈ 띠 두께)
          const capF = Math.min(0.2, Math.max(0.03, t / (Math.abs(u1 - u0) * (a + b) * 0.5)));
          const cap = (x) => Math.sqrt(Math.max(0, 1 - (1 - x) * (1 - x)));
          for (let i = 0; i <= nU; i++) {
            const f = i / nU, u = lerp(u0, u1, f), cu = Math.cos(u), su = Math.sin(u);
            let nx = cu / a, ny = su / b; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
            const e = Math.max(0.03, cap(clamp01(f / capF)) * cap(clamp01((1 - f) / capF)));
            for (let j = 0; j <= nV; j++) {
              const v = (j / nV) * Math.PI * 2, cv = Math.cos(v) * t * e, sv = Math.sin(v) * w * e;
              pos.push(a * cu + nx * cv, b * su + ny * cv, sv);
              uvs.push(f * 3, j / nV);
            }
          }
          for (let i = 0; i < nU; i++) for (let j = 0; j < nV; j++) {
            const p0 = i * (nV + 1) + j, p1 = p0 + (nV + 1);
            idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1);
          }
          const g = geoFrom(pos, uvs, idx), nor = g.attributes.normal;
          // 오므린 양 끝은 면적이 0 에 가까워 노멀이 튀므로 호의 접선 방향으로 고정 (외곽선 헐이 가시처럼 삐져나오는 것 방지)
          [[0, u0, -1], [nU, u1, 1]].forEach((e) => {
            const tx = -a * Math.sin(e[1]), ty = b * Math.cos(e[1]), tl = Math.hypot(tx, ty) || 1;
            for (let j = 0; j <= nV; j++) nor.setXYZ(e[0] * (nV + 1) + j, (e[2] * tx) / tl, (e[2] * ty) / tl, 0);
          });
          return g;
        }

        // 곡선을 따라가는 끝이 뾰족한 머리카락 덩어리(클럼프) / 끈.
        function strand(pts, o) {
          o = o || {};
          const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
          const N = o.n || 12, M = o.m || 8, w = o.w || 0.03, th = o.t || w * 0.55;
          const prof = o.prof || ((t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.75));
          const pos = [], uvs = [], idx = [], ends = [];
          const T = new THREE.Vector3(), Bv = new THREE.Vector3(), Nv = new THREE.Vector3(), c = new THREE.Vector3(), up = new THREE.Vector3();
          for (let i = 0; i <= N; i++) {
            const t = i / N;
            curve.getPoint(t, c); curve.getTangent(t, T);
            if ((i === 0 || i === N) && prof(t) < 0.05) ends.push([i, i === 0 ? -T.x : T.x, i === 0 ? -T.y : T.y, i === 0 ? -T.z : T.z]);
            if (typeof o.up === 'function') o.up(c, up); else if (o.up) up.set(o.up[0], o.up[1], o.up[2]); else up.copy(c).normalize();
            Bv.crossVectors(T, up);
            if (Bv.lengthSq() < 1e-8) Bv.set(1, 0, 0);
            Bv.normalize(); Nv.crossVectors(Bv, T).normalize();
            const k = Math.max(prof(t), 0.0008);
            for (let j = 0; j <= M; j++) {
              const ang = (j / M) * Math.PI * 2, cw = Math.cos(ang) * w * k, st = Math.sin(ang) * th * k;
              pos.push(c.x + Bv.x * cw + Nv.x * st, c.y + Bv.y * cw + Nv.y * st, c.z + Bv.z * cw + Nv.z * st);
              uvs.push((j / M) * 0.5, 1 - t * 0.96);
            }
          }
          for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
            const p0 = i * (M + 1) + j, p1 = p0 + (M + 1);
            idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1);
          }
          const g = geoFrom(pos, uvs, idx), nor = g.attributes.normal;
          // 한 점으로 모이는 끝은 노멀을 진행 방향으로 고정 (ringBand 와 같은 이유)
          ends.forEach((e) => { for (let j = 0; j <= M; j++) nor.setXYZ(e[0] * (M + 1) + j, e[1], e[2], e[3]); });
          return g;
        }

        // ── 머리 형태 ──────────────────────────────────────────────────────────
        // 단위 방향 (dx,dy,dz) → 치비 두상 표면점. 볼살은 아래쪽 앞·옆으로, 턱은 살짝 모아 줍니다.
        function headPt(dx, dy, dz, H) {
          const low = Math.max(-dy, 0), front = Math.max(dz, 0);
          const ck = 1 + H.cheek * Math.exp(-((low - 0.36) * (low - 0.36)) / 0.05) * (0.45 + 0.55 * front);
          const ch = 1 - H.chin * sstep(0.5, 1, low);
          const fz = 1 - 0.05 * front * front;
          return [dx * H.R * 1.07 * ck * ch, dy * H.R * 0.96, dz * H.R * 0.985 * fz * (0.5 + 0.5 * ck) * ch];
        }
        // 얼굴 각도(yaw: +X 쪽이 +, pitch: 위가 +, 단위 도) → 표면에서 lift 만큼 띄운 점
        function headSurf(H, yaw, pitch, lift) {
          const y = yaw * DEG, p = pitch * DEG;
          const q = headPt(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p), H);
          const nx = q[0] / 1.145, ny = q[1] / 0.922, nz = q[2] / 0.97, l = Math.hypot(nx, ny, nz) || 1, k = (lift || 0) / l;
          return [q[0] + nx * k, q[1] + ny * k, q[2] + nz * k];
        }

        const FACE_PX = 512, FACE_SPAN = 112, PXD = FACE_PX / FACE_SPAN;

        function headGeo(H) {
          const g = new THREE.SphereGeometry(1, 40, 26), p = g.attributes.position, uv = g.attributes.uv, span = FACE_SPAN * DEG;
          for (let i = 0; i < p.count; i++) {
            const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i), q = headPt(dx, dy, dz, H);
            p.setXYZ(i, q[0], q[1], q[2]);
            const yaw = Math.atan2(dx, dz), pitch = Math.asin(Math.max(-1, Math.min(1, dy)));
            // 얼굴 텍스처는 정면 ±56° 패치에만 펼치고, 나머지는 가장자리(피부색) 픽셀로 고정
            uv.setXY(i, clamp01(0.5 + yaw / span), dz >= 0 ? clamp01(0.5 + pitch / span) : 0);
          }
          return smooth(g);
        }

        // ── 표정 텍스처 (512², 정면 ±56° 패치) ─────────────────────────────────
        const FACE = {
          // brow: [안쪽 yaw, 바깥 yaw, pitch, 가운데 솟음, 안쪽 올림, 바깥 올림, 굵기, 색]
          // (위에서 내려다보는 카메라에서는 같은 높이의 선이 바깥쪽으로 갈수록 올라가 보이므로 바깥 끝을 미리 내려 둡니다)
          dad: { eye: [21, -4.5, 5.2, 6.2], iris: '#7a4a2d', brow: [12.5, 30.5, 10.6, 1.2, 1.0, -2.0, 2.9, '#4a2f1f'], blush: [35.5, -16.5, 8.5, 5.2, 0.34], shut: 'smile' },
          mom: { eye: [22, -5, 6.3, 7.9], iris: '#8a5536', brow: [13.5, 31, 7.4, 1.3, 1.0, -2.0, 1.15, '#3b2a25'], blush: [35, -17, 9, 5.6, 0.46], shut: 'blink' },
          kid: { eye: [23.5, -7, 7.3, 9.1], iris: '#7a4a2d', brow: [15, 29.5, 8.6, 1.5, 0.9, -1.6, 1.5, '#3a2a22'], blush: [34.5, -18, 9.6, 6.6, 0.58], shut: 'blink' }
        };

        function faceTexture(role, skinHex, shut) {
          const F = FACE[role];
          return canvasTex(FACE_PX, FACE_PX, (g) => {
            const X = (yaw) => FACE_PX / 2 + yaw * PXD, Y = (pitch) => FACE_PX / 2 - pitch * PXD, P = (d) => d * PXD;
            g.fillStyle = css(skinHex); g.fillRect(0, 0, FACE_PX, FACE_PX);
            g.lineCap = 'round'; g.lineJoin = 'round';

            // 볼 홍조
            [-1, 1].forEach((s) => {
              const b = F.blush;
              g.save(); g.translate(X(s * b[0]), Y(b[1])); g.scale(1, b[3] / b[2]);
              const gr = g.createRadialGradient(0, 0, 0, 0, 0, P(b[2]));
              gr.addColorStop(0, 'rgba(243,134,120,' + b[4] + ')');
              gr.addColorStop(0.6, 'rgba(243,134,120,' + (b[4] * 0.5) + ')');
              gr.addColorStop(1, 'rgba(243,134,120,0)');
              g.fillStyle = gr; g.beginPath(); g.arc(0, 0, P(b[2]), 0, Math.PI * 2); g.fill(); g.restore();
            });

            // 눈썹
            const br = F.brow;
            g.strokeStyle = br[7]; g.lineWidth = P(br[6]);
            [-1, 1].forEach((s) => {
              g.beginPath(); g.moveTo(X(s * br[0]), Y(br[2] + br[4]));
              g.quadraticCurveTo(X(s * (br[0] + br[1]) * 0.5), Y(br[2] + br[3]), X(s * br[1]), Y(br[2] + br[5]));
              g.stroke();
            });

            // 눈
            [-1, 1].forEach((s) => {
              const cx = X(s * F.eye[0]), cy = Y(F.eye[1]), rx = P(F.eye[2]), ry = P(F.eye[3]);
              if (shut) {
                g.strokeStyle = '#231613'; g.lineWidth = P(1.15);
                g.beginPath();
                if (F.shut === 'smile') g.ellipse(cx, cy + ry * 0.35, rx * 1.08, ry * 0.8, 0, Math.PI * 1.13, Math.PI * 1.87);
                else g.ellipse(cx, cy - ry * 0.2, rx * 1.05, ry * 0.62, 0, Math.PI * 0.13, Math.PI * 0.87);
                g.stroke();
                if (role === 'mom') {
                  g.lineWidth = P(0.7);
                  const ox = cx + s * rx * 0.98, oy = cy + ry * 0.12;
                  g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + s * P(2.2), oy + P(1.0)); g.stroke();
                  g.beginPath(); g.moveTo(ox - s * P(1.6), oy + P(1.3)); g.lineTo(ox, oy + P(2.6)); g.stroke();
                }
                return;
              }
              g.save();
              g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.clip();
              const gr = g.createLinearGradient(0, cy - ry, 0, cy + ry);
              gr.addColorStop(0, '#1b110e'); gr.addColorStop(0.5, '#2f1d16'); gr.addColorStop(1, F.iris);
              g.fillStyle = gr; g.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
              g.fillStyle = 'rgba(12,7,6,0.85)';
              g.beginPath(); g.ellipse(cx, cy - ry * 0.06, rx * 0.46, ry * 0.46, 0, 0, Math.PI * 2); g.fill();
              g.fillStyle = 'rgba(214,150,96,0.5)';
              g.beginPath(); g.ellipse(cx, cy + ry * 0.7, rx * 0.6, ry * 0.26, 0, 0, Math.PI * 2); g.fill();
              g.restore();
              g.fillStyle = '#ffffff';
              g.beginPath(); g.ellipse(cx - rx * 0.32, cy - ry * 0.4, rx * 0.36, ry * 0.3, -0.35, 0, Math.PI * 2); g.fill();
              g.beginPath(); g.arc(cx + rx * 0.38, cy + ry * 0.36, rx * 0.16, 0, Math.PI * 2); g.fill();
              g.strokeStyle = '#1e1310'; g.lineWidth = P(role === 'mom' ? 1.25 : 0.95);
              g.beginPath(); g.ellipse(cx, cy, rx * 1.04, ry * 1.03, 0, Math.PI * 1.06, Math.PI * 1.94); g.stroke();
              if (role === 'mom') {
                // 또렷한 속눈썹: 눈꼬리 윙 + 아래 속눈썹
                g.lineWidth = P(0.8);
                const ox = cx + s * rx * 1.02, oy = cy - ry * 0.2;
                g.beginPath(); g.moveTo(ox, oy); g.quadraticCurveTo(ox + s * P(1.6), oy - P(0.6), ox + s * P(2.7), oy - P(2.5)); g.stroke();
                g.beginPath(); g.moveTo(cx + s * rx * 0.84, cy - ry * 0.62); g.lineTo(cx + s * rx * 1.28, cy - ry * 1.0); g.stroke();
                g.lineWidth = P(0.5);
                g.beginPath(); g.moveTo(cx + s * rx * 0.72, cy + ry * 0.76); g.lineTo(cx + s * rx * 0.97, cy + ry * 1.0); g.stroke();
              }
            });

            // 코
            g.strokeStyle = 'rgba(178,104,84,0.7)'; g.lineWidth = P(0.7);
            const ny = role === 'kid' ? -15 : -13.5;
            g.beginPath(); g.arc(X(0), Y(ny + 1.3), P(1.5), Math.PI * 0.22, Math.PI * 0.78); g.stroke();

            // 입
            if (role === 'dad') {
              g.strokeStyle = '#6b3526'; g.lineWidth = P(0.95);
              g.beginPath(); g.moveTo(X(-6.4), Y(-21.2)); g.quadraticCurveTo(X(0), Y(-25.6), X(6.4), Y(-21.2)); g.stroke();
            } else {
              const kid = role === 'kid';
              const mw = kid ? 5.7 : 6.3, top = kid ? -20.5 : -20.2, drop = kid ? 10.5 : 8.2;
              const path = () => {
                g.beginPath(); g.moveTo(X(-mw), Y(top));
                g.quadraticCurveTo(X(0), Y(top - 1.2), X(mw), Y(top));
                g.bezierCurveTo(X(mw - 0.3), Y(top - drop), X(-mw + 0.3), Y(top - drop), X(-mw), Y(top));
                g.closePath();
              };
              path(); g.fillStyle = kid ? '#a8423c' : '#9a3f3a'; g.fill();
              g.save(); path(); g.clip();
              g.fillStyle = '#f48f8c';
              g.beginPath(); g.ellipse(X(0), Y(top - drop * 0.72), P(mw * 0.62), P(drop * 0.26), 0, 0, Math.PI * 2); g.fill();
              g.fillStyle = '#fffaf3';
              g.fillRect(X(-mw), Y(top) - 2, P(mw * 2), P(kid ? 2.0 : 2.5));
              g.restore();
              path(); g.strokeStyle = kid ? '#4a2420' : '#5a2a25'; g.lineWidth = P(0.8); g.stroke();
              if (!kid) {
                // 엄마 시그니처: 한쪽(캐릭터 왼쪽) 볼 보조개
                g.strokeStyle = 'rgba(168,92,80,0.9)'; g.lineWidth = P(0.75);
                g.beginPath(); g.arc(X(12.6), Y(-22.6), P(2.3), -0.55, 0.65); g.stroke();
              }
            }
          });
        }

        // ── 머리카락 ───────────────────────────────────────────────────────────
        function hairTexture(base, seed) {
          return canvasTex(256, 256, (g, W, Hh) => {
            g.fillStyle = css(base); g.fillRect(0, 0, W, Hh);
            const r = rng(seed);
            for (let i = 0; i < 54; i++) {
              const x = r() * W, dark = r() < 0.6;
              g.strokeStyle = shade(base, dark ? -0.32 : 0.16);
              g.globalAlpha = 0.22 + r() * 0.3; g.lineWidth = 1 + r() * 2.4;
              const d1 = (r() - 0.5) * 12, d2 = (r() - 0.5) * 12;
              [-W, 0, W].forEach((o) => {
                g.beginPath(); g.moveTo(x + o, -4);
                g.bezierCurveTo(x + o + d1, 80, x + o + d2, 170, x + o + d2 * 0.5, Hh + 4); g.stroke();
              });
            }
            g.globalAlpha = 1;
            const band = g.createLinearGradient(0, 58, 0, 118);
            band.addColorStop(0, 'rgba(255,240,222,0)'); band.addColorStop(0.5, 'rgba(255,240,222,0.17)'); band.addColorStop(1, 'rgba(255,240,222,0)');
            g.fillStyle = band; g.fillRect(0, 58, W, 60);
            const tip = g.createLinearGradient(0, 150, 0, Hh);
            tip.addColorStop(0, 'rgba(0,0,0,0)'); tip.addColorStop(1, 'rgba(0,0,0,0.2)');
            g.fillStyle = tip; g.fillRect(0, 150, W, Hh - 150);
          }, [1, 1]);
        }

        // 두상을 감싸는 닫힌 머리카락 껍질. cut(phi) = 헤어라인까지의 극각(rad), lift = 두피에서 띄우는 두께.
        // 극각이 hang 을 넘으면 그 아래로는 커튼처럼 늘어집니다 (긴 머리).
        function hairShell(H, o) {
          const nP = o.nP || 56, nS = o.nS || 14, E = o.hang === undefined ? 1.7 : o.hang, th = o.thick || 0.028, uRep = o.uRep || 3;
          const nIn = o.inner || 3, rows = nS + 1 + nIn, pos = [], uvs = [], idx = [];
          function pt(phi, a, off) {
            const aa = Math.min(a, E), sa = Math.sin(aa);
            const q = headPt(sa * Math.sin(phi), Math.cos(aa), sa * Math.cos(phi), H);
            const l = Math.hypot(q[0], q[1], q[2]) || 1, lift = Math.max(o.lift(phi, a) + off, -0.006);
            let x = q[0] + (q[0] / l) * lift, y = q[1] + (q[1] / l) * lift, z = q[2] + (q[2] / l) * lift;
            if (a > E) {
              const drop = (a - E) * H.R, k = o.drape ? o.drape(phi, drop) : 1;
              x *= k; z *= k; y -= drop;
            }
            return [x, y, z];
          }
          for (let i = 0; i <= nP; i++) {
            const phi = (i / nP) * Math.PI * 2, aMax = o.cut(phi), aIn = aMax > E ? E - 0.12 : aMax - 0.09;
            for (let j = 0; j < rows; j++) {
              let a, off = 0, v;
              if (j <= nS) { a = (j / nS) * aMax; v = 1 - 0.95 * (j / nS); }
              else {
                // 끝단에서 접혀 두피까지 되돌아가는 안쪽 면: 바깥 면과 같은 곡선을 두께만큼 안쪽에서 따라갑니다.
                a = aMax - (aMax - aIn) * ((j - nS - 1) / Math.max(nIn - 1, 1));
                off = j === nS + 1 ? -th * 0.6 : (j === rows - 1 ? -1 : -th);
                v = 0.02;
              }
              const p = pt(phi, a, off);
              pos.push(p[0], p[1], p[2]);
              uvs.push((i / nP) * uRep, v);
            }
          }
          for (let i = 0; i < nP; i++) for (let j = 0; j < rows - 1; j++) {
            const p0 = i * rows + j, p1 = p0 + rows;
            idx.push(p0, p0 + 1, p1, p1, p0 + 1, p1 + 1);
          }
          return geoFrom(pos, uvs, idx);
        }

        const HAIR = {
          // 아빠: 6:4 가르마(캐릭터 오른쪽) + 왼쪽으로 넘긴 볼륨 웨이브
          dad(H) {
            const out = [hairShell(H, {
              nP: 48, nS: 12, thick: 0.02,
              cut: (phi) => {
                const az = signedDeg(phi), aa = Math.abs(az);
                return (keyLerp(aa, [[0, 50], [34, 54], [56, 70], [76, 85], [100, 93], [140, 106], [180, 112]]) + 1.8 * Math.sin(az * DEG * 7 + 0.5) * sstep(70, 120, aa)) * DEG;
              },
              lift: (phi, a) => 0.018 + 0.014 * Math.exp(-(a * a) / 0.9) + sstep(0, 0.45, a) * 0.003 * Math.sin(phi * 8 + a * 6)
            })];
            // 가르마(캐릭터 오른쪽, ρ = -30°)에서 반대편으로 나란히 빗어 넘긴 결. z 가 일정한 단면을 따라 흐릅니다.
            const G = (rho, z, lift) => {
              const c = Math.sqrt(1 - z * z), r = rho * DEG, dx = Math.sin(r) * c, dy = Math.cos(r) * c;
              return headSurf(H, Math.atan2(dx, z) / DEG, Math.asin(dy) / DEG, lift);
            };
            const tuft = (t) => (0.5 + 0.5 * sstep(0, 0.2, t)) * (1 - sstep(0.45, 1, t));
            const sweep = (r0, r1, z, L, w, t, k) => {
              const pts = [];
              for (let i = 0; i <= 5; i++) {
                const s = i / 5;
                pts.push(G(lerp(r0, r1, s), z + 0.05 * Math.sin(s * Math.PI * 1.5 + k * 0.9), L * sstep(0, 0.3, s) * (1 - 0.3 * sstep(0.6, 1, s)) + 0.006 * Math.sin(s * Math.PI * 2 + k)));
              }
              out.push(strand(pts, { w, t, prof: tuft, n: 14 }));
            };
            // 6 쪽: 앞머리부터 뒤통수까지
            [[0.76, 46, 0.05, 0.06], [0.58, 60, 0.04, 0.078], [0.34, 70, 0.034, 0.082], [0.08, 76, 0.032, 0.082], [-0.18, 78, 0.03, 0.082], [-0.44, 74, 0.028, 0.082]].forEach((r, k) => sweep(-30, r[1], r[0], r[2], r[3], 0.024, k));
            // 4 쪽: 짧게 내려 붙인 옆머리
            [[0.7, 0.026], [0.42, 0.026], [0.12, 0.024], [-0.2, 0.022]].forEach((r, k) => sweep(-30, -78, r[0], r[1], 0.07, 0.022, k + 2));
            [-1, 1].forEach((s) => out.push(strand([headSurf(H, s * 80, 15, 0.014), headSurf(H, s * 82, 3, 0.018), headSurf(H, s * 80, -9, 0.01)], { w: 0.026, t: 0.013 })));
            return out;
          },
          // 엄마: 어깨 기장 레이어드 S컬 + 시스루 커튼뱅 (귀는 드러내고 뒤로 넘김)
          mom(H) {
            const E = 1.7, LEN = 0.35, Ed = E / DEG, Ld = (LEN / H.R) / DEG;
            const out = [hairShell(H, {
              nP: 64, nS: 18, thick: 0.03, hang: E, inner: 6,
              cut: (phi) => {
                const az = signedDeg(phi), aa = Math.abs(az);
                let c = keyLerp(aa, [[0, 46], [38, 49], [62, 60], [82, 79], [96, 84], [109, Ed + Ld * 0.84], [150, Ed + Ld], [180, Ed + Ld * 0.94]]);
                if (aa > 103) c += Ld * 0.13 * (tri(az / 24 + 0.25) - 0.5);
                return c * DEG;
              },
              lift: (phi, a) => 0.02 + 0.016 * Math.exp(-(a * a) / 1.1) + sstep(0, 0.5, a) * 0.004 * Math.sin(phi * 10 + a * 3) + (a > E ? 0.012 * sstep(E, E + 0.3, a) : 0),
              drape: (phi, drop) => {
                const aa = Math.abs(signedDeg(phi)), u = clamp01(drop / LEN), back = sstep(105, 165, aa);
                return 1 - lerp(0.05, 0.2, back) * Math.sin(Math.PI * Math.min(u * 1.2, 1)) + 0.2 * u * u * u + 0.045 * u * Math.sin(phi * 7 + u * 5);
              }
            })];
            const P = (yaw, pitch, lift) => headSurf(H, yaw, pitch, lift);
            const C = (pts, w, t) => out.push(strand(pts, { w, t }));
            const flat = (c, up) => { up.set(c.x, 0, c.z).normalize(); };
            const ribbon = (t) => (0.55 + 0.45 * sstep(0, 0.18, t)) * Math.pow(1 - sstep(0.6, 1, t), 0.85);
            // 시스루 앞머리: 사이사이 이마가 비치는 가는 가닥
            [[-15, 17], [-8, 14.5], [-1, 16], [6.5, 14], [14, 17.5]].forEach((f) => {
              const yw = f[0];
              C([P(yw * 0.5, 48, 0.014), P(yw * 0.86, 38, 0.03), P(yw, 27, 0.03), P(yw * 1.12, f[1], 0.016)], 0.009, 0.006);
            });
            [-1, 1].forEach((s) => {
              // 커튼뱅: 가르마에서 관자놀이로 흘러내림
              C([P(s * 3, 60, 0.02), P(s * 12, 50, 0.04), P(s * 27, 38, 0.046), P(s * 43, 27, 0.04), P(s * 55, 17, 0.03), P(s * 62, 8, 0.018)], 0.05, 0.022);
              C([P(s * 8, 68, 0.02), P(s * 26, 58, 0.04), P(s * 46, 46, 0.042), P(s * 62, 34, 0.034), P(s * 72, 24, 0.02)], 0.055, 0.022);
              // 귀 뒤에서 어깨 앞으로 떨어지는 S컬 옆머리
              out.push(strand([[s * 0.245, 0.05, -0.02], [s * 0.283, -0.03, -0.062], [s * 0.292, -0.12, -0.04], [s * 0.268, -0.21, 0.025], [s * 0.288, -0.3, 0.07], [s * 0.262, -0.375, 0.088], [s * 0.285, -0.415, 0.098]], { w: 0.058, t: 0.027, up: flat, n: 16, prof: ribbon }));
              out.push(strand([[s * 0.24, 0.04, -0.06], [s * 0.287, -0.05, -0.1], [s * 0.296, -0.15, -0.095], [s * 0.272, -0.25, -0.06], [s * 0.292, -0.33, -0.04], [s * 0.305, -0.37, -0.045]], { w: 0.06, t: 0.028, up: flat, n: 14, prof: ribbon }));
            });
            return out;
          },
          // 꼬마 대장: 동그란 바가지 머리 + 일자 앞머리 (바보털은 따로 흔들리게 분리)
          kid(H) {
            const out = [hairShell(H, {
              nP: 52, nS: 14, thick: 0.04,
              cut: (phi) => {
                const az = signedDeg(phi), aa = Math.abs(az);
                return (keyLerp(aa, [[0, 73], [48, 74], [62, 86], [80, 99], [105, 104], [140, 112], [180, 116]]) + (tri(az / 14 + 0.2) - 0.5) * 3.2 + (tri(az / 33 + 0.6) - 0.5) * 2.2) * DEG;
              },
              lift: (phi, a) => {
                const aa = Math.abs(signedDeg(phi)), s = a / (100 * DEG);
                return 0.026 + (0.012 + 0.022 * sstep(40, 100, aa)) * sstep(0.25, 1, s) + 0.005 * Math.sin(phi * 9 + 1.3) * sstep(0.2, 0.9, s);
              }
            })];
            return out;
          }
        };

        // ── 의상 텍스처 ────────────────────────────────────────────────────────
        function plaid(g, W, Hh, base, shift) {
          shift = shift || 0;
          g.fillStyle = css(base); g.fillRect(0, 0, W, Hh);
          for (let x = -32; x < W + 32; x += 32) {
            g.fillStyle = shade(base, -0.24); g.globalAlpha = 0.8; g.fillRect(x + shift - 1.5, 0, 3, Hh); g.fillRect(x + shift + 5, 0, 1.5, Hh);
            g.fillStyle = shade(base, 0.32); g.globalAlpha = 0.7; g.fillRect(x + shift + 15, 0, 2.5, Hh);
          }
          for (let y = -40; y < Hh + 40; y += 40) {
            g.fillStyle = shade(base, -0.24); g.globalAlpha = 0.8; g.fillRect(0, y + shift - 1.5, W, 3); g.fillRect(0, y + shift + 6, W, 1.5);
            g.fillStyle = shade(base, 0.32); g.globalAlpha = 0.7; g.fillRect(0, y + shift + 19, W, 2.5);
          }
          g.globalAlpha = 1;
        }
        function gingham(g, W, Hh, px, py) {
          g.fillStyle = '#f8fcff'; g.fillRect(0, 0, W, Hh);
          g.fillStyle = 'rgba(112,192,240,0.62)';
          for (let x = px / 2; x < W; x += px * 2) g.fillRect(x, 0, px, Hh);
          for (let y = py / 2; y < Hh; y += py * 2) g.fillRect(0, y, W, py);
        }

        function torsoShape(profile, depth) {
          const pts = new THREE.SplineCurve(profile.map((p) => new THREE.Vector2(p[0], p[1]))).getSpacedPoints(28);
          pts.forEach((p) => { if (p.x < 0.0006) p.x = 0.0006; });
          const geo = new THREE.LatheGeometry(pts, 32);
          geo.scale(1, 1, depth); geo.rotateY(Math.PI);       // 이음매를 등 뒤로, u = 0.5 가 정면(+Z)
          const n = pts.length - 1;
          const find = (y) => {
            for (let i = n; i >= 1; i--) {
              if (pts[i - 1].y <= y && y <= pts[i].y) return i - 1 + (y - pts[i - 1].y) / Math.max(pts[i].y - pts[i - 1].y, 1e-6);
            }
            return y > pts[n].y ? n : 0;
          };
          const rAt = (y) => { const f = find(y), i = Math.min(Math.floor(f), n - 1); return lerp(pts[i].x, pts[i + 1].x, f - i); };
          return {
            geo, depth, vAt: (y) => find(y) / n, rAt,
            // 몸통 표면 위의 점 (deg: 정면 0°, +X 쪽이 +) 과 그 지점의 바깥 방향 yaw
            at: (deg, y, lift) => { const a = deg * DEG, r = rAt(y), nx = Math.sin(a), nz = Math.cos(a) / depth, l = Math.hypot(nx, nz); return [r * Math.sin(a) + (nx / l) * (lift || 0), y, r * depth * Math.cos(a) + (nz / l) * (lift || 0)]; }
          };
        }

        function torsoTexture(role, T, cfg) {
          return canvasTex(512, 512, (g, W, Hh) => {
            const X = (deg) => W * (0.5 + deg / 360), Y = (y) => Hh * (1 - T.vAt(y));
            const line = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
            const poly = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); };
            const dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
            g.lineCap = 'round'; g.lineJoin = 'round';

            if (role === 'dad') {
              const base = cfg.torsoColor;
              g.fillStyle = css(base); g.fillRect(0, 0, W, Hh);
              const yh = Y(0.262);
              g.fillStyle = shade(base, -0.14); g.fillRect(0, yh, W, Hh - yh);
              g.strokeStyle = shade(base, -0.34); g.lineWidth = 1.6; g.globalAlpha = 0.75;
              for (let x = 4; x < W; x += 8) line(x, yh + 3, x, Hh);
              g.globalAlpha = 1; g.lineWidth = 3; line(0, yh, W, yh);
              // 캥거루 포켓
              g.strokeStyle = shade(base, -0.3); g.lineWidth = 3.2;
              [-1, 1].forEach((s) => {
                g.beginPath(); g.moveTo(X(s * 2.6), Y(0.392)); g.lineTo(X(s * 22), Y(0.392));
                g.quadraticCurveTo(X(s * 34), Y(0.375), X(s * 41), Y(0.305)); g.lineTo(X(s * 41), Y(0.266)); g.stroke();
              });
              // 지퍼
              g.fillStyle = shade(base, -0.2); g.fillRect(X(0) - 6, 0, 12, Hh);
              g.strokeStyle = '#aab6c2'; g.lineWidth = 2.4; g.setLineDash([3, 3]); line(X(0), Y(0.515), X(0), Y(0.212)); g.setLineDash([]);
              // 흰 라운드 티 이너
              g.fillStyle = '#f7f9fc'; poly([[-15, 0.66], [15, 0.66], [0.9, 0.512], [-0.9, 0.512]]); g.fill();
              g.strokeStyle = shade(base, -0.32); g.lineWidth = 3;
              line(X(-15), Y(0.66), X(-0.9), Y(0.512)); line(X(15), Y(0.66), X(0.9), Y(0.512));
              g.strokeStyle = '#d3dae2'; g.lineWidth = 2;
              g.beginPath(); g.moveTo(X(-10), Y(0.6)); g.quadraticCurveTo(X(0), Y(0.574), X(10), Y(0.6)); g.stroke();
              g.fillStyle = '#c5ced8'; g.fillRect(X(0) - 4, Y(0.515) - 2, 8, 16);
              // 소매 봉제선
              g.strokeStyle = shade(base, -0.22); g.lineWidth = 2.4;
              [-1, 1].forEach((s) => { g.beginPath(); g.moveTo(X(s * 62), Y(0.59)); g.quadraticCurveTo(X(s * 74), Y(0.53), X(s * 68), Y(0.455)); g.stroke(); });
            }

            if (role === 'mom') {
              plaid(g, W, Hh, cfg.torsoColor);
              const open = [[-17, 0.66], [17, 0.66], [2.2, 0.386], [8.5, 0.19], [-8.5, 0.19], [-2.2, 0.386]];
              g.save(); poly(open); g.clip();
              g.fillStyle = '#f5ede0'; g.fillRect(0, 0, W, Hh);
              g.strokeStyle = '#e2d5c1'; g.lineWidth = 1.6;
              for (let x = X(-18); x < X(18); x += 5.5) line(x, 0, x, Y(0.3));
              g.fillStyle = css(cfg.pantsColor); g.fillRect(X(-13), Y(0.292), X(13) - X(-13), Hh);
              g.fillStyle = shade(cfg.pantsColor, 0.2); g.fillRect(X(-13), Y(0.292), X(13) - X(-13), 4);
              g.fillStyle = '#d9b36a'; dot(X(0), Y(0.274), 3.2);
              g.strokeStyle = '#d9cab3'; g.lineWidth = 3;
              g.beginPath(); g.moveTo(X(-13), Y(0.298)); g.quadraticCurveTo(X(0), Y(0.287), X(13), Y(0.298)); g.stroke();
              g.restore();
              // 노치드 라펠 + 앞섶
              [-1, 1].forEach((s) => {
                const lap = [[s * 17, 0.66], [s * 30, 0.6], [s * 27.5, 0.535], [s * 31.5, 0.515], [s * 2.2, 0.386]];
                g.save(); poly(lap); g.clip(); plaid(g, W, Hh, cfg.torsoColor, 9);
                g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, 0, W, Hh); g.restore();
                g.strokeStyle = '#7d6147'; g.lineWidth = 2.6; poly(lap); g.stroke();
                g.beginPath(); g.moveTo(X(s * 2.2), Y(0.386)); g.quadraticCurveTo(X(s * 3.4), Y(0.3), X(s * 8.5), Y(0.19)); g.stroke();
                // 플랩 포켓
                g.lineWidth = 2.2; g.strokeRect(X(s * 41) - 22, Y(0.305), 44, Y(0.281) - Y(0.305));
              });
              g.fillStyle = '#4a3528'; dot(X(4.8), Y(0.37), 4.4); dot(X(7.4), Y(0.308), 4.4);
              g.fillStyle = 'rgba(255,255,255,0.35)'; dot(X(4.8) - 1.2, Y(0.37) - 1.2, 1.3); dot(X(7.4) - 1.2, Y(0.308) - 1.2, 1.3);
            }

            if (role === 'kid') {
              gingham(g, W, Hh, 32, 54);
              const yh = Y(0.25);
              g.fillStyle = '#eaf5fc'; g.fillRect(0, yh, W, Hh - yh);
              g.strokeStyle = '#b5d6ec'; g.lineWidth = 1.6;
              for (let x = 4; x < W; x += 8) line(x, yh + 3, x, Hh);
              g.strokeStyle = '#9cc4e0'; g.lineWidth = 2.5; line(0, yh, W, yh);
              g.fillStyle = '#ffffff'; g.fillRect(X(0) - 8, 0, 16, yh);
              g.strokeStyle = '#b9cbd9'; g.lineWidth = 2.2; g.setLineDash([3, 3]); line(X(0), 0, X(0), yh); g.setLineDash([]);
              g.strokeStyle = '#a8c9e2'; g.lineWidth = 1.6; line(X(0) - 8, 0, X(0) - 8, yh); line(X(0) + 8, 0, X(0) + 8, yh);
              g.fillStyle = '#c7d2dc'; g.fillRect(X(0) - 4, Y(0.565), 8, 15);
              [-1, 1].forEach((s) => {
                g.strokeStyle = '#8fb9d8'; g.lineWidth = 9; line(X(s * 27), Y(0.348), X(s * 38), Y(0.296));
                g.strokeStyle = '#ffffff'; g.lineWidth = 6; line(X(s * 27), Y(0.348), X(s * 38), Y(0.296));
              });
              // 왼쪽 가슴(캐릭터 기준)의 글자 없는 빨간 원형 패치 — 곡면에서도 원으로 보이도록 가로·세로 배율을 따로 계산
              const py = 0.468, pr = 0.037, a0 = 27 * DEG, r = T.rAt(py);
              const dDeg = (pr / (r * Math.hypot(Math.cos(a0), T.depth * Math.sin(a0)))) / DEG;
              const rx = (X(27 + dDeg) - X(27 - dDeg)) / 2, ry = (Y(py - pr) - Y(py + pr)) / 2;
              g.fillStyle = '#b92c20'; g.beginPath(); g.ellipse(X(27), Y(py), rx + 1.6, ry + 1.6 * (ry / rx), 0, 0, Math.PI * 2); g.fill();
              g.fillStyle = '#e03a2b'; g.beginPath(); g.ellipse(X(27), Y(py), rx, ry, 0, 0, Math.PI * 2); g.fill();
            }
          });
        }

        let blobTex = null;
        function blobTexture() {
          if (!blobTex) {
            blobTex = canvasTex(64, 64, (g) => {
              const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
              gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.72)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
              g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
            });
          }
          return blobTex;
        }

        // ── 체형 ───────────────────────────────────────────────────────────────
        // shoe: [반폭, 반길이, 높이, 밑창 두께] · torso: 밑단 → 목 프로파일 [반지름, y]
        const BODY = {
          dad: {
            headR: 0.252, cheek: 0.04, chin: 0.1, earR: 0.05, hipX: 0.082, hipY: 0.275, legR: [0.068, 0.056], ankle: 0.062,
            shoe: [0.064, 0.106, 0.056, 0.024], shX: 0.186, shY: 0.545, armR: [0.06, 0.054], armL: 0.185, handR: 0.052, depth: 0.8,
            torso: [[0.13, 0.208], [0.172, 0.214], [0.181, 0.238], [0.172, 0.262], [0.183, 0.3], [0.182, 0.39], [0.171, 0.48], [0.15, 0.548], [0.112, 0.59], [0.07, 0.612], [0.052, 0.62]]
          },
          mom: {
            headR: 0.248, cheek: 0.045, chin: 0.13, earR: 0.046, hipX: 0.074, hipY: 0.275, legR: [0.061, 0.05], ankle: 0.098,
            shoe: [0.056, 0.1, 0.044, 0.018], shX: 0.168, shY: 0.54, armR: [0.051, 0.046], armL: 0.185, handR: 0.046, depth: 0.78,
            torso: [[0.13, 0.198], [0.176, 0.204], [0.18, 0.222], [0.166, 0.3], [0.158, 0.37], [0.158, 0.44], [0.15, 0.505], [0.13, 0.556], [0.094, 0.592], [0.062, 0.61], [0.05, 0.618]]
          },
          kid: {
            headR: 0.276, cheek: 0.075, chin: 0.05, earR: 0.052, hipX: 0.084, hipY: 0.25, legR: [0.071, 0.062], ankle: 0.062,
            shoe: [0.068, 0.1, 0.058, 0.024], shX: 0.184, shY: 0.535, armR: [0.059, 0.055], armL: 0.15, handR: 0.052, depth: 0.88,
            torso: [[0.13, 0.196], [0.17, 0.202], [0.18, 0.226], [0.172, 0.25], [0.188, 0.292], [0.19, 0.37], [0.178, 0.455], [0.152, 0.53], [0.114, 0.578], [0.074, 0.602], [0.056, 0.61]]
          }
        };

        /**
         * 필수 반환 인터페이스: { group, head, legL, legR, armL, armR, torso }
         *  - 정면: 로컬 +Z · 발바닥: 로컬 y = 0 (월드 배치 y = 0.03) · head 피벗 y = 0.87
         *  - 루프가 직접 만지는 값(피벗의 rotation.x / rotation.z, head.position.y 등)은 기본값을 그대로 유지합니다.
         */
        function build(cfg) {
          const role = cfg.role, S = cfg.scale || 1, B = BODY[role];
          const H = { R: B.headR, cheek: B.cheek, chin: B.chin };
          const ow = (k) => (0.0125 * (k || 1)) / S;       // 캐릭터 크기와 무관하게 같은 굵기의 외곽선
          const root = new THREE.Group();
          root.scale.setScalar(S);

          const skin = { color: cfg.skinColor, rough: 0.6, glow: 0.1 };
          const pants = { color: cfg.pantsColor, rough: 0.92 };
          const shoeMat = { color: cfg.shoeColor, rough: 0.7 };
          const trimMat = { color: role === 'mom' ? 0x3a281d : 0xf4f1ea, rough: 0.8 };

          // 접지 그림자: 점프해도 바닥에 남고, 높이 뜰수록 작고 옅어집니다.
          const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x2a1c14, transparent: true, opacity: 0.55, depthWrite: false });
          const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.66), blobMat);
          const blobY = 0.042 / S;      // 방 러그 윗면(y ≈ 0.066)보다 살짝 위
          blob.rotation.x = -Math.PI / 2; blob.position.y = blobY; blob.renderOrder = 1;
          root.add(blob);
          let restY = Infinity;
          blob.onBeforeRender = () => {
            restY = Math.min(restY, root.position.y);
            const up = (root.position.y - restY) / S, k = 1 / (1 + up * 7);
            blob.position.y = blobY - up; blob.scale.setScalar(k); blobMat.opacity = 0.55 * k;
            blob.updateMatrixWorld(true);
          };

          // 다리 + 신발 (골반 피벗)
          const floorY = -B.hipY;
          function makeLeg(side) {
            const pivot = new THREE.Group();
            pivot.position.set(side * B.hipX, B.hipY, 0);
            const rt = B.legR[0], rb = B.legR[1], ank = floorY + B.ankle;
            pivot.add(part(lathe([[rb * 0.6, ank - 0.004], [rb, ank + 0.002], [rb + 0.001, ank + 0.03], [lerp(rb, rt, 0.55), ank * 0.5], [rt, -0.02], [rt * 0.97, 0.02], [rt * 0.72, 0.048], [0.0006, 0.06]], 18, 14), pants, { outline: ow() }));
            if (role === 'mom') {
              pivot.add(part(lathe([[rb * 0.6, ank - 0.006], [rb + 0.007, ank - 0.004], [rb + 0.008, ank + 0.014], [rb + 0.006, ank + 0.03], [rb - 0.002, ank + 0.034]], 18, 0), { color: 0x7896b8, rough: 0.92 }, { outline: ow() }));
              const an = new THREE.CylinderGeometry(0.034, 0.036, 0.075, 12); an.translate(0, floorY + 0.075, 0);
              pivot.add(part(an, skin));
            }
            if (role === 'kid') {
              pivot.add(part(lathe([[rb * 0.6, ank - 0.006], [rb + 0.003, ank - 0.004], [rb + 0.004, ank + 0.016], [rb - 0.003, ank + 0.02]], 18, 0), { color: 0x253548, rough: 0.92 }, { outline: ow() }));
            }

            const hw = B.shoe[0], hl = B.shoe[1], hh = B.shoe[2], sh = B.shoe[3], zc = hl * 0.32, loafer = role === 'mom';
            const yTaper = (z) => lerp(1, loafer ? 0.5 : 0.64, sstep(-0.35, 1, z)), xTaper = (z) => lerp(0.92, 1, sstep(-1, 0.2, z));
            const sole = lathe([[0.0006, 0], [0.9, 0], [1, sh * 0.3], [1, sh * 0.8], [0.94, sh], [0.0006, sh]], 24, 0);
            sole.scale(hw + 0.006, 1, hl + 0.006); sole.translate(0, floorY, zc);
            const up = new THREE.SphereGeometry(1, 18, 12), pp = up.attributes.position;
            for (let i = 0; i < pp.count; i++) {
              const z = pp.getZ(i); let y = pp.getY(i);
              if (y < 0) y *= 0.18;
              pp.setXYZ(i, pp.getX(i) * xTaper(z) * hw, y * yTaper(z) * hh, z * hl);
            }
            smooth(up); up.translate(0, floorY + sh + hh * 0.14, zc);
            // 신발 단면에 맞춘 아치 띠 (끈 · 벨크로 · 로퍼 스트랩)
            const band = (zu, w, u0) => {
              const k = Math.sqrt(1 - zu * zu);
              const b = ringBand(hw * k * xTaper(zu) + 0.002, hh * k * yTaper(zu) + 0.002, u0, Math.PI - u0, 0.0045, w, 12, 6);
              b.translate(0, floorY + sh + hh * 0.14, zc + zu * hl);
              return b;
            };
            const upper = [up], trims = [sole], upperBands = [], trimBands = [];
            if (loafer) upperBands.push(band(0.18, 0.017, 0.3));
            else {
              const toe = new THREE.SphereGeometry(1, 16, 10);
              toe.scale(hw * 0.9, hh * 0.44, hl * 0.42); toe.translate(0, floorY + sh + hh * 0.3, zc + hl * 0.66);
              trims.push(toe);
              if (role === 'kid') trimBands.push(band(0.06, 0.021, 0.5));
              else [-0.1, 0.07, 0.24].forEach((zu) => trimBands.push(band(zu, 0.006, 0.95)));
            }
            // 끈·스트랩은 외곽선보다 가늘어서 헐에서는 제외 (툰 룩에서 잔선이 생기지 않도록)
            pivot.add(part(mergeGeos(upper.concat(upperBands)), shoeMat, { outline: ow(), hullFrom: () => mergeGeos(upper), hullMinY: floorY + 0.003 }));
            pivot.add(part(mergeGeos(trims.concat(trimBands)), trimMat, { outline: ow(), hullFrom: () => mergeGeos(trims), hullMinY: floorY + 0.003 }));
            return pivot;
          }
          const legL = makeLeg(1), legR = makeLeg(-1);
          root.add(legL, legR);

          // 몸통
          const T = torsoShape(B.torso, B.depth);
          const torso = part(T.geo, { map: torsoTexture(role, T, cfg), color: cfg.torsoColor, rough: 0.92 }, { outline: ow(1.05) });
          root.add(torso);
          const neck = new THREE.CylinderGeometry(0.05, 0.058, 0.1, 14); neck.translate(0, 0.635, 0);
          root.add(part(neck, skin));

          // 팔 (어깨 피벗 · 기본 A자 벌림은 루프 기본값과 같은 ±0.24)
          let sleeveMat, cuffMat;
          if (role === 'dad') { sleeveMat = { color: cfg.sleeveColor, rough: 0.92 }; cuffMat = { color: 0x2c425c, rough: 0.92 }; }
          if (role === 'mom') { sleeveMat = { map: canvasTex(64, 64, (g, W, Hh) => plaid(g, W, Hh, cfg.torsoColor), [2, 1.7]), color: cfg.sleeveColor, rough: 0.92 }; cuffMat = { color: 0xf5ede0, rough: 0.95 }; }
          if (role === 'kid') { sleeveMat = { map: canvasTex(96, 96, (g, W, Hh) => gingham(g, W, Hh, 16, 16), [1, 0.75]), color: cfg.sleeveColor, rough: 0.92 }; cuffMat = { color: 0xf2f8fc, rough: 0.92 }; }
          function makeArm(side) {
            const pivot = new THREE.Group();
            pivot.position.set(side * B.shX, B.shY, 0);
            pivot.rotation.z = side * 0.24;
            const r0 = B.armR[0], r1 = B.armR[1], L = B.armL;
            const sl = lathe([[r1 * 0.6, -L + 0.004], [r1, -L + 0.008], [lerp(r1, r0, 0.5), -L * 0.5], [r0, -0.04], [r0 * 0.94, 0.004], [r0 * 0.66, 0.032], [0.0006, 0.043]], 16, 12);
            sl.rotateY(Math.PI);
            pivot.add(part(sl, sleeveMat, { outline: ow() }));
            pivot.add(part(lathe([[r1 * 0.55, -L - 0.016], [r1 + 0.003, -L - 0.012], [r1 + 0.005, -L + 0.002], [r1 + 0.003, -L + 0.014], [r1 - 0.004, -L + 0.018]], 16, 0), cuffMat, { outline: ow() }));
            const hy = -L - 0.014 - B.handR * 0.7;
            const hand = new THREE.SphereGeometry(B.handR, 14, 10); hand.scale(0.92, 1.05, 0.8); hand.translate(0, hy, 0);
            const thumb = new THREE.SphereGeometry(B.handR * 0.42, 10, 8); thumb.translate(-side * B.handR * 0.25, hy + B.handR * 0.15, B.handR * 0.66);
            pivot.add(part(mergeGeos([hand, thumb]), skin, { outline: ow() }));
            return pivot;
          }
          const armL = makeArm(1), armR = makeArm(-1);
          root.add(armL, armR);

          // 역할별 의상 디테일
          if (role === 'dad') {
            const ring = ringBand(0.124, 0.104, -Math.PI / 2 + 0.52, Math.PI * 1.5 - 0.52, 0.036, 0.034, 28, 10);
            ring.rotateX(-Math.PI / 2); ring.rotateX(0.2); ring.translate(0, 0.622, -0.012);
            const bag = new THREE.SphereGeometry(1, 18, 12), bp = bag.attributes.position;
            for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); if (y < 0) bp.setX(i, bp.getX(i) * (1 + 0.42 * y)); }   // 아래로 갈수록 좁아지는 후드 자락
            bag.scale(0.14, 0.112, 0.05); smooth(bag); bag.rotateX(0.32); bag.translate(0, 0.532, -0.13);
            root.add(part(mergeGeos([ring, bag]), { color: 0x31496a, rough: 0.92 }, { outline: ow() }));
            const tee = new THREE.TorusGeometry(0.068, 0.014, 8, 20); tee.rotateX(Math.PI / 2); tee.translate(0, 0.612, 0);
            root.add(part(tee, { color: 0xf7f9fc, rough: 0.9 }));
            const strings = [];
            [-1, 1].forEach((s) => {
              strings.push(strand([T.at(s * 28, 0.6, 0.03), T.at(s * 22, 0.55, 0.009), T.at(s * 19, 0.495, 0.009), T.at(s * 18, 0.458, 0.009)], { w: 0.0075, t: 0.0075, n: 8, m: 6, prof: () => 1, up: [0, 0, 1] }));
              const ag = new THREE.CylinderGeometry(0.0095, 0.0095, 0.022, 8);
              const e = T.at(s * 18, 0.448, 0.009); ag.translate(e[0], e[1], e[2]);
              strings.push(ag);
            });
            root.add(part(mergeGeos(strings), { color: 0xece6da, rough: 0.8 }));
          }
          if (role === 'mom') {
            root.add(part(lathe([[0.05, 0.58], [0.074, 0.588], [0.079, 0.62], [0.076, 0.648], [0.066, 0.66], [0.052, 0.656]], 20, 10), { color: 0xf5ede0, rough: 0.95 }, { outline: ow() }));
            const collar = ringBand(0.11, 0.094, -Math.PI / 2 + 1.1, Math.PI * 1.5 - 1.1, 0.011, 0.022, 22, 8);
            collar.rotateX(-Math.PI / 2); collar.rotateX(0.3); collar.translate(0, 0.6, -0.008);
            root.add(part(collar, sleeveMat, { outline: ow() }));
          }
          if (role === 'kid') {
            const col = ringBand(0.098, 0.09, -Math.PI / 2 + 0.2, Math.PI * 1.5 - 0.2, 0.019, 0.032, 24, 8);
            col.rotateX(-Math.PI / 2); col.rotateX(0.1); col.translate(0, 0.612, -0.004);
            root.add(part(col, { color: 0xf2f8fc, rough: 0.9 }, { outline: ow() }));
          }

          // 머리 (목 피벗 · 기본 높이 0.87 고정)
          const headPivot = new THREE.Group();
          headPivot.position.y = 0.87;
          root.add(headPivot);

          const texOpen = faceTexture(role, cfg.skinColor, false), texShut = faceTexture(role, cfg.skinColor, true);
          const hg = [headGeo(H)];
          [-1, 1].forEach((s) => {
            const e = new THREE.SphereGeometry(B.earR, 12, 10); e.scale(0.5, 1, 0.74);
            const euv = e.attributes.uv;
            for (let i = 0; i < euv.count; i++) euv.setXY(i, 0.01, 0.01);
            const c = headSurf(H, s * 88, -6, -0.004); e.translate(c[0], c[1], c[2]);
            hg.push(e);
          });
          const headMesh = part(mergeGeos(hg), { map: texOpen, color: cfg.skinColor, rough: 0.6, glow: 0.1 }, { outline: ow(1.1), toonFlat: true });
          headPivot.add(headMesh);

          const hairMat = { map: hairTexture(cfg.hairColor, role.charCodeAt(0) * 97 + 11), color: cfg.hairColor, rough: 0.74 };
          headPivot.add(part(mergeGeos(HAIR[role](H)), hairMat, { outline: ow() }));

          // 눈 깜빡임 + 손인사할 때 눈웃음 (루프 수정 없이 스스로 동작)
          const blink = { next: performance.now() + 1200 + Math.random() * 3000, until: 0 };
          headMesh.onBeforeRender = () => {
            const now = performance.now();
            if (idle.on && now > blink.next) { blink.until = now + 140; blink.next = now + 2400 + Math.random() * 3600; }
            const waving = armR.rotation.z < -1.3 || armL.rotation.z > 1.3;
            const want = (idle.on && now < blink.until) || waving ? texShut : texOpen, m = headMesh.material;
            if (m.map !== want) { m.map = want; if (m.emissiveMap) m.emissiveMap = want; }
          };

          if (role === 'dad') {
            // 크라운판토 뿔테: 윗변이 평평하고 두꺼운 브로우바 + 둥근 아랫변
            const panto = (grow, topGrow) => {
              const pts = [];
              for (let i = 0; i < 44; i++) {
                const a = (i / 44) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), top = s > 0;
                pts.push(new THREE.Vector2(
                  Math.sign(c) * Math.pow(Math.abs(c), top ? 0.5 : 0.9) * (0.06 + grow),
                  Math.sign(s) * Math.pow(Math.abs(s), top ? 0.62 : 1) * ((top ? 0.04 : 0.05) + grow + (top ? topGrow : 0))
                ));
              }
              return pts;
            };
            const eye = headSurf(H, 21, -4.5, 0), gx = 0.097, gy = eye[1] + 0.002, gz = eye[2] + 0.03;
            const rimShape = new THREE.Shape(panto(0.0125, 0.008));
            rimShape.holes.push(new THREE.Path(panto(0, 0)));
            const frame = [], glass = [], glint = [];
            [-1, 1].forEach((s) => {
              const rim = new THREE.ExtrudeGeometry(rimShape, { depth: 0.009, bevelEnabled: true, bevelThickness: 0.0035, bevelSize: 0.003, bevelSegments: 2 });
              rim.translate(0, 0, -0.0045); smooth(rim);
              frame.push(place(rim, [s * gx, gy, gz], [0.06, s * 0.16, 0]));
              glass.push(place(new THREE.ShapeGeometry(new THREE.Shape(panto(0, 0))), [s * gx, gy, gz], [0.06, s * 0.16, 0]));
              const streak = (x0, w) => new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(x0, -0.016), new THREE.Vector2(x0 + w, -0.016), new THREE.Vector2(x0 + w + 0.021, 0.03), new THREE.Vector2(x0 + 0.021, 0.03)]));
              glint.push(place(streak(-0.037, 0.012), [s * gx, gy, gz + 0.0015], [0.06, s * 0.16, 0]));
              glint.push(place(streak(-0.019, 0.005), [s * gx, gy, gz + 0.0015], [0.06, s * 0.16, 0]));
              frame.push(strand([[s * (gx + 0.066), gy + 0.018, gz - 0.012], headSurf(H, s * 52, 1, 0.018), headSurf(H, s * 70, 1, 0.013), headSurf(H, s * 86, 0.5, 0.012)], { w: 0.0065, t: 0.0065, n: 10, m: 6, prof: () => 1 }));
            });
            frame.push(place(ringBand(0.023, 0.016, 0.05, Math.PI - 0.05, 0.0055, 0.0055, 10, 6), [0, gy + 0.006, gz + 0.002]));
            headPivot.add(part(mergeGeos(frame), { color: 0x231f1e, rough: 0.5 }));
            const lens = part(mergeGeos(glass), { unlit: true, color: 0xdcebf5, opacity: 0.16 }, { cast: false, receive: false });
            lens.renderOrder = 2; headPivot.add(lens);
            const shine = part(mergeGeos(glint), { unlit: true, color: 0xffffff, opacity: 0.7 }, { cast: false, receive: false });
            shine.renderOrder = 3; headPivot.add(shine);
          }

          if (role === 'mom') {
            // 양쪽 귀의 골드 링 귀걸이 (살짝 흔들림)
            const gold = { color: 0xf2c14e, rough: 0.35, metal: 0.3, glow: 0.22 };
            [-1, 1].forEach((s) => {
              const lobe = headSurf(H, s * 88, -6, 0.004), hook = new THREE.Group();
              hook.position.set(lobe[0], lobe[1] - B.earR * 0.82, lobe[2] + 0.006);
              const hoop = new THREE.TorusGeometry(0.028, 0.0055, 8, 22); hoop.translate(0, -0.028, 0); hoop.rotateY(s * 0.9);
              const mesh = part(hoop, gold);
              mesh.onBeforeRender = () => {
                hook.rotation.z = idle.on ? Math.sin(performance.now() * 0.0031 + s) * 0.14 - headPivot.rotation.y * 0.6 : 0;
                hook.updateMatrixWorld(true);
              };
              hook.add(mesh); headPivot.add(hook);
            });
          }

          if (role === 'kid') {
            // 정수리 바보털 2가닥 (통통 흔들림)
            const top = headSurf(H, 0, 88, 0.018), tuft = new THREE.Group();
            tuft.position.set(top[0], top[1], top[2] - 0.012);
            const ah = part(mergeGeos([
              strand([[0, -0.02, 0], [0.01, 0.045, 0], [0.045, 0.095, 0.005], [0.088, 0.106, 0.01]], { w: 0.021, t: 0.015, up: [0, 0, 1], n: 12 }),
              strand([[-0.012, -0.02, -0.01], [-0.025, 0.035, -0.01], [-0.058, 0.07, -0.008], [-0.086, 0.066, -0.004]], { w: 0.017, t: 0.012, up: [0, 0, 1], n: 12 })
            ]), hairMat, { outline: ow(0.9) });
            ah.onBeforeRender = () => {
              const t = performance.now(), k = idle.on ? 1 : 0;
              tuft.rotation.z = k * (Math.sin(t * 0.0063) * 0.13 + Math.sin(t * 0.0137) * 0.05);
              tuft.rotation.x = k * Math.sin(t * 0.0047 + 1) * 0.07;
              tuft.updateMatrixWorld(true);
            };
            tuft.add(ah); headPivot.add(tuft);
          }

          // 클릭 판정: 머리 · 몸통 메쉬 + 머리카락/팔다리까지 덮는 투명 히트 메쉬 (recursive = false 대응)
          const hit = new THREE.Mesh(lathe([[0.0006, 0.02], [0.19, 0.03], [0.22, 0.5], [0.3, 0.72], [0.31, 0.95], [0.2, 1.17], [0.0006, 1.2]], 12, 0), new THREE.MeshBasicMaterial({ visible: false }));
          root.add(hit);
          registerHit(headMesh, cfg.role, cfg.say, cfg.walkTo);
          registerHit(torso, cfg.role, cfg.say, cfg.walkTo);
          registerHit(hit, cfg.role, cfg.say, cfg.walkTo);

          return { group: root, head: headPivot, legL, legR, armL, armR, torso };
        }

        // util: 방 쪽 코드가 같은 지오메트리 헬퍼를 다시 쓰도록 공개
        return { build, setLook, getLook: () => look.mode, setIdle: (v) => { idle.on = !!v; }, util: { mergeGeos, lathe, strand, ringBand, smooth, canvasTex, lerp, sstep, clamp01 } };
      })();

      function buildChibiCharacter(cfg) {
        return MinimiKit.build(cfg);
      }

      const dad = buildChibiCharacter({
        role: 'dad',
        scale: 1.18,
        skinColor: 0xf7d5ba,
        hairColor: 0x5c3a25,
        torsoColor: 0x364f6b,
        sleeveColor: 0x364f6b,
        pantsColor: 0x2b3138,
        shoeColor: 0x4b5560,
        say: '아빠(J): "어제는 공유기 고쳤고 오늘은 명도 대비 공부 중입니다!"',
        walkTo: null
      });
      dad.group.position.set(-0.15, 0.03, -0.85);
      dad.group.rotation.y = 0.25;
      roomPivot.add(dad.group);

      const mom = buildChibiCharacter({
        role: 'mom',
        scale: 1.14,
        skinColor: 0xfde2ce,
        hairColor: 0x281e1b,
        torsoColor: 0xcbb296,
        sleeveColor: 0xcbb296,
        pantsColor: 0x3f5e82,
        shoeColor: 0x593d2b,
        say: '엄마(M): "최적화도 좋지만 방 분위기 따뜻한 건 꼭 남겨둬요!"',
        walkTo: new THREE.Vector3(0.55, 0, -0.55)
      });
      mom.group.position.set(1.12, 0.03, -0.68);
      mom.group.rotation.y = -0.42;
      roomPivot.add(mom.group);

      const kid = buildChibiCharacter({
        role: 'kid',
        scale: 0.82,
        skinColor: 0xfce0ca,
        hairColor: 0x2a1f1b,
        torsoColor: 0x8ad0f5,
        sleeveColor: 0x8ad0f5,
        pantsColor: 0x2f4359,
        shoeColor: 0x4b8ec2,
        say: '꼬마 대장: "아빠 책상 옆 네모 상자 초록 불빛이 반짝반짝해요!"',
        walkTo: new THREE.Vector3(-0.35, 0, -0.2)
      });
      kid.group.position.set(-0.88, 0.03, -0.08);
      kid.group.rotation.y = 0.35;
      roomPivot.add(kid.group);
      // @@KIT_END@@

      // =====================================================================
      // 소프트 3D 미니룸 — 크림색 벽 · 아치 창 햇살 · 둥근 원목 가구
      // =====================================================================
      const U = MinimiKit.util;
      const std = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.88, metalness: 0 }, o || {}));
      const V2 = (x, y) => new THREE.Vector2(x, y);
      const PAL = {
        wall: 0xf2e9dd, base: 0xf4ede3, trim: 0xe8dccb, wood: 0xd9b48a, woodLight: 0xe6cdaa, woodDark: 0xc79f73, woodDeep: 0xa98560,
        cream: 0xf0e8dc, white: 0xf6f1e9, sage: 0xa9bfa0, sageLight: 0xb7cbae, clay: 0xcf8f6d, rose: 0xd9a590,
        sand: 0xe9d5c2, ink: 0x2f3640, stone: 0xb9aea2, mist: 0xb7c2c0
      };

      // 정적 지오메트리는 색을 정점 컬러로 구워 한 메쉬로 합칩니다 (가구 전체가 드로우콜 1개 + 그림자 1개).
      const solid = [];
      function tint(geo, hex) {
        const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
        geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        return geo;
      }
      // frame(가구 원점, 회전) → (지오메트리, 색, 가구 기준 x, y, z, 회전) 을 받아 방 좌표로 옮겨 쌓는 함수
      function frame(gx, gy, gz, gry) {
        return (geo, hex, x, y, z, ry) => {
          tint(geo, hex);
          if (ry) geo.rotateY(ry);
          geo.translate(x, y, z);
          if (gry) geo.rotateY(gry);
          geo.translate(gx, gy, gz);
          solid.push(geo);
          return geo;
        };
      }
      const put = frame(0, 0, 0, 0);
      // 모서리를 둥글린 상자 (여덟 귀퉁이를 구면으로 밀어내는 방식 · 노멀도 매끈하게 이어짐)
      function rbox(w, h, d, r, seg) {
        seg = (seg || 1) * 2 + 1;
        r = Math.min(r, w / 2, h / 2, d / 2);
        const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal;
        const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, half = 0.5 / seg, v = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), sx = Math.sign(x), sy = Math.sign(y), sz = Math.sign(z);
          v.set(x - sx * half, y - sy * half, z - sz * half).normalize();
          p.setXYZ(i, hx * sx + v.x * r, hy * sy + v.y * r, hz * sz + v.z * r);
          n.setXYZ(i, v.x, v.y, v.z);
        }
        return g;
      }
      const cyl = (rt, rb, h, seg) => new THREE.CylinderGeometry(rt, rb, h, seg || 12);
      const ball = (r, ws, hs) => new THREE.SphereGeometry(r, ws || 12, hs || 8);

      // 식물 잎은 방 전체를 인스턴스 메쉬 하나로 그립니다.
      const leaves = [];
      const UP = new THREE.Vector3(0, 1, 0), _lx = new THREE.Vector3(), _ly = new THREE.Vector3(), _lz = new THREE.Vector3(), _ls = new THREE.Vector3();
      function leaf(px, py, pz, dx, dy, dz, size, tone) {
        _lz.set(dx, dy, dz).normalize(); _lx.crossVectors(UP, _lz);
        if (_lx.lengthSq() < 1e-6) _lx.set(1, 0, 0);
        _lx.normalize(); _ly.crossVectors(_lz, _lx);
        leaves.push({ m: new THREE.Matrix4().makeBasis(_lx, _ly, _lz).scale(_ls.set(size, size, size)).setPosition(px, py, pz), tone: tone || 0 });
      }
      const potShape = (s) => U.lathe([[0.0006, 0], [0.13 * s, 0], [0.16 * s, 0.05 * s], [0.185 * s, 0.3 * s], [0.176 * s, 0.33 * s], [0.15 * s, 0.315 * s], [0.0006, 0.305 * s]], 18, 0);
      function palm(x, y, z, s, fronds) {
        put(potShape(s), PAL.white, x, y, z);
        put(cyl(0.148 * s, 0.148 * s, 0.01, 16), 0x6b5240, x, y + 0.305 * s, z);
        for (let f = 0; f < fronds; f++) {
          const az = (f / fronds) * Math.PI * 2 + 0.4, reach = (0.42 + (f % 3) * 0.1) * s, rise = (0.95 + (f % 2) * 0.22) * s, dx = Math.sin(az), dz = Math.cos(az);
          const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.3 * s, 0), new THREE.Vector3(dx * reach * 0.25, 0.3 * s + rise, dz * reach * 0.25), new THREE.Vector3(dx * reach, 0.3 * s + rise * 0.86, dz * reach));
          put(new THREE.TubeGeometry(curve, 10, 0.009 * s, 5), 0x6a8f55, x, y, z);
          for (let k = 0; k < 9; k++) {
            const t = 0.34 + (k / 8) * 0.66, p = curve.getPoint(t), tan = curve.getTangent(t), side = new THREE.Vector3().crossVectors(tan, UP).normalize();
            [-1, 1].forEach((sd) => {
              const d = side.clone().multiplyScalar(sd).addScaledVector(tan, 0.75);
              leaf(x + p.x, y + p.y, z + p.z, d.x, d.y - 0.28, d.z, 0.26 * s * (1 - Math.abs(t - 0.6) * 1.1) * (0.9 + (k % 2) * 0.15), (f + k) % 3);
            });
          }
        }
      }
      // 작은 화분: 가운데에서 잎이 퍼져 나오는 형태
      function bush(x, y, z, n, size, tilt) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + i * 0.7, e = tilt + ((i * 37) % 10) * 0.03;
          leaf(x, y, z, Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e), size * (0.8 + ((i * 53) % 10) * 0.04), i % 3);
        }
      }

      // ── 텍스처 ────────────────────────────────────────────────────────────
      const plankTex = U.canvasTex(512, 512, (g, W, Hh) => {
        g.fillStyle = '#e2c49c'; g.fillRect(0, 0, W, Hh);
        let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let row = 0; row < 16; row++) {
          const y = row * 32; let x = -rnd() * 300;
          while (x < W) {
            const len = 230 + rnd() * 240, tone = rnd();
            g.fillStyle = tone < 0.33 ? '#e6c9a2' : tone < 0.66 ? '#e0c198' : '#dbbb90';
            g.fillRect(x, y, len, 32);
            g.fillStyle = 'rgba(150,105,60,0.22)'; g.fillRect(x + len - 1.2, y, 1.2, 32);
            g.strokeStyle = 'rgba(160,112,66,0.1)'; g.lineWidth = 1;
            for (let k = 0; k < 2; k++) { const gy = y + 6 + rnd() * 20; g.beginPath(); g.moveTo(x + 4, gy); g.bezierCurveTo(x + len * 0.3, gy + 2, x + len * 0.6, gy - 2, x + len - 4, gy + 1); g.stroke(); }
            x += len;
          }
          g.fillStyle = 'rgba(140,98,56,0.24)'; g.fillRect(0, y, W, 1.2);
        }
      }, [3.4, 3.3]);
      const gardenTex = U.canvasTex(256, 256, (g, W, Hh) => {
        const sky = g.createLinearGradient(0, 0, 0, Hh);
        sky.addColorStop(0, '#fffaf0'); sky.addColorStop(1, '#f4f1dc');
        g.fillStyle = sky; g.fillRect(0, 0, W, Hh);
        let seed = 23; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let i = 0; i < 26; i++) {
          const x = rnd() * W, y = 70 + rnd() * 190, r = 26 + rnd() * 46, gr = g.createRadialGradient(x, y, 0, x, y, r);
          const tone = rnd() < 0.5 ? '170,196,140' : '196,212,160';
          gr.addColorStop(0, 'rgba(' + tone + ',0.5)'); gr.addColorStop(1, 'rgba(' + tone + ',0)');
          g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
        }
      });
      // 모니터 화면: 셰이더 에디터 + 프리뷰 구체 (TA 작업 중!)
      const screenTex = U.canvasTex(256, 144, (g, W, Hh) => {
        g.fillStyle = '#1d2430'; g.fillRect(0, 0, W, Hh);
        g.fillStyle = '#2a3342'; g.fillRect(0, 0, W, 14); g.fillRect(0, 14, 44, Hh);
        ['#e27d60', '#f2c14e', '#7fc08a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(9 + i * 10, 7, 3, 0, Math.PI * 2); g.fill(); });
        const cols = ['#8fb9e6', '#f2c14e', '#a9d6a0', '#e59a86', '#c9b6ee'];
        for (let i = 0; i < 9; i++) {
          g.fillStyle = cols[i % cols.length];
          g.fillRect(54 + (i % 3) * 8, 24 + i * 12, 36 + ((i * 37) % 50), 5);
          g.fillStyle = '#566377'; g.fillRect(8, 24 + i * 12, 26, 4);
        }
        g.fillStyle = '#141a23'; g.fillRect(160, 26, 86, 86);
        const sp = g.createRadialGradient(194, 58, 4, 203, 69, 34);
        sp.addColorStop(0, '#fff1d6'); sp.addColorStop(0.45, '#f2a65a'); sp.addColorStop(1, '#5a2f45');
        g.fillStyle = sp; g.beginPath(); g.arc(203, 69, 32, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#7fc08a'; g.fillRect(160, 120, 58, 6);
      });
      const artTex = U.canvasTex(256, 320, (g, W, Hh) => {
        g.fillStyle = '#f3ebe0'; g.fillRect(0, 0, W, Hh);
        g.fillStyle = '#e3cdb2'; g.beginPath(); g.arc(150, 120, 74, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#9aa58a'; g.beginPath(); g.ellipse(112, 214, 62, 78, -0.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#cf9a80'; g.beginPath(); g.ellipse(176, 232, 40, 52, 0.4, 0, Math.PI * 2); g.fill();
      });

      // ── 바닥 · 벽 · 창 ────────────────────────────────────────────────────
      const WALL_H = 3.3;
      put(rbox(7.12, 0.36, 6.96, 0.05), PAL.base, 0, -0.168, -0.02);
      const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(6.76, 0.03, 6.6), std(0xffffff, { map: plankTex, roughness: 0.78 }));
      floorMesh.position.set(0.12, 0.015, 0.1); floorMesh.receiveShadow = true; roomPivot.add(floorMesh);
      put(rbox(1.35, 0.2, 0.7, 0.04), 0xe6dccf, -1.65, -0.1, 3.72);                       // 현관 단
      put(rbox(1.05, 0.03, 0.5, 0.012), 0xbfa98f, -1.65, 0.012, 3.7);                     // 현관 매트
      [[-1.86, 0x7d9bb8], [-1.72, 0x7d9bb8], [-1.5, 0xcf8f6d], [-1.38, 0xcf8f6d]].forEach((sh) => put(rbox(0.1, 0.06, 0.2, 0.028), sh[1], sh[0], 0.055, 3.7));

      const floorHit = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 6.1), new THREE.MeshBasicMaterial({ visible: false }));
      floorHit.rotation.x = -Math.PI / 2; floorHit.position.y = 0.05;
      floorHit.userData = { tag: 'floor' }; roomPivot.add(floorHit); interactables.push(floorHit);

      put(new THREE.BoxGeometry(0.24, WALL_H, 6.9), PAL.wall, -3.38, WALL_H / 2, -0.05);                // 왼쪽 벽
      const WIN = [{ cx: 0.05, w: 2.4, sill: 1.02, spring: 1.95 }];
      const archPts = (W, inset, n) => {
        const r = W.w / 2 - inset, pts = [V2(W.cx - r, W.sill + inset), V2(W.cx + r, W.sill + inset)];
        for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push(V2(W.cx + Math.cos(a) * r, W.spring + Math.sin(a) * r)); }
        return pts;
      };
      const wallShape = new THREE.Shape([V2(-3.5, 0), V2(3.5, 0), V2(3.5, WALL_H), V2(-3.5, WALL_H)]);
      WIN.forEach((W) => wallShape.holes.push(new THREE.Path(archPts(W, 0, 24))));
      put(new THREE.ExtrudeGeometry(wallShape, { depth: 0.24, bevelEnabled: false }), PAL.wall, 0, 0, -3.44);   // 뒤쪽 벽 (아치 창 구멍)
      put(new THREE.BoxGeometry(0.03, 0.1, 6.6), PAL.trim, -3.245, 0.08, 0.1);                         // 걸레받이
      put(new THREE.BoxGeometry(6.76, 0.1, 0.03), PAL.trim, 0.12, 0.08, -3.185);
      const gardenGeos = [];
      WIN.forEach((W) => {
        const fs = new THREE.Shape(archPts(W, 0, 24)); fs.holes.push(new THREE.Path(archPts(W, 0.07, 24)));
        put(new THREE.ExtrudeGeometry(fs, { depth: 0.3, bevelEnabled: false }), PAL.wood, 0, 0, -3.47);         // 원목 창틀
        const rIn = W.w / 2 - 0.07, bars = W.w > 2 ? 2 : 1, bot = W.sill + 0.07;
        for (let k = 1; k <= bars; k++) {
          const dx = -rIn + (2 * rIn * k) / (bars + 1), top = W.spring + Math.sqrt(rIn * rIn - dx * dx);
          put(new THREE.BoxGeometry(0.04, top - bot, 0.05), PAL.wood, W.cx + dx, (top + bot) / 2, -3.32);
        }
        put(new THREE.BoxGeometry(rIn * 2, 0.04, 0.05), PAL.wood, W.cx, W.spring, -3.32);
        if (W.w > 2) put(new THREE.BoxGeometry(rIn * 2, 0.04, 0.05), PAL.wood, W.cx, (W.sill + W.spring) / 2 + 0.02, -3.32);
        put(rbox(W.w + 0.22, 0.05, 0.3, 0.02), PAL.wood, W.cx, W.sill - 0.02, -3.12);                           // 창턱
        // 창밖 풍경: 아치 구멍에 꼭 맞춘 밝은 면 (그림자를 드리우지 않아 햇살은 그대로 통과)
        const gg = new THREE.ShapeGeometry(new THREE.Shape(archPts(W, 0.03, 24))), guv = gg.attributes.uv, gp = gg.attributes.position, top = W.spring + W.w / 2;
        for (let i = 0; i < guv.count; i++) guv.setXY(i, (gp.getX(i) - (W.cx - W.w / 2)) / W.w, (gp.getY(i) - W.sill) / (top - W.sill));
        gg.translate(0, 0, -3.452); gardenGeos.push(gg);
      });
      const gardenMat = new THREE.MeshBasicMaterial({ map: gardenTex, toneMapped: false });
      roomPivot.add(new THREE.Mesh(U.mergeGeos(gardenGeos), gardenMat));

      // 왼쪽 벽 액자 · 뒤쪽 벽 시계
      put(rbox(0.035, 0.98, 0.76, 0.012), PAL.wood, -3.24, 1.78, -1.72);
      const art = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.86), std(0xffffff, { map: artTex, roughness: 0.9 }));
      art.rotation.y = Math.PI / 2; art.position.set(-3.221, 1.78, -1.72); art.receiveShadow = true; roomPivot.add(art);
      const clockRim = cyl(0.21, 0.21, 0.04, 24); clockRim.rotateX(Math.PI / 2); put(clockRim, PAL.wood, 1.95, 2.3, -3.18);
      const clockFace = cyl(0.18, 0.18, 0.042, 24); clockFace.rotateX(Math.PI / 2); put(clockFace, PAL.white, 1.95, 2.3, -3.178);
      const handA = new THREE.BoxGeometry(0.016, 0.12, 0.01); handA.translate(0, 0.05, 0); handA.rotateZ(-0.9); put(handA, PAL.ink, 1.95, 2.3, -3.154);
      const handB = new THREE.BoxGeometry(0.014, 0.085, 0.01); handB.translate(0, 0.035, 0); handB.rotateZ(1.9); put(handB, PAL.ink, 1.95, 2.3, -3.154);

      // ── 책상 · 모니터 · NAS (아빠의 TA 작업석) ─────────────────────────────
      const D = frame(0.18, 0.03, -2.42);
      D(rbox(1.8, 0.07, 0.86, 0.03), PAL.wood, 0, 0.835, 0);
      D(rbox(0.5, 0.78, 0.76, 0.03), PAL.woodDark, 0.6, 0.41, 0);
      [0.62, 0.4, 0.18].forEach((y) => { D(rbox(0.42, 0.19, 0.02, 0.008), PAL.wood, 0.6, y, 0.385); D(ball(0.018, 8, 6), PAL.woodDeep, 0.6, y, 0.402); });
      [-0.3, 0.3].forEach((z) => D(cyl(0.034, 0.028, 0.8, 10), PAL.woodDark, -0.78, 0.4, z));
      D(rbox(0.86, 0.52, 0.045, 0.02), PAL.ink, 0.05, 1.27, -0.2);                        // 모니터
      D(cyl(0.028, 0.028, 0.16, 8), PAL.ink, 0.05, 0.95, -0.22);
      D(cyl(0.14, 0.15, 0.02, 16), PAL.ink, 0.05, 0.88, -0.2);
      D(rbox(0.5, 0.025, 0.17, 0.01), PAL.white, 0, 0.883, 0.14);                         // 키보드 · 마우스
      const mouse = ball(0.035, 10, 8); mouse.scale(0.8, 0.5, 1.2); D(mouse, PAL.white, 0.37, 0.885, 0.15);
      D(U.lathe([[0.0006, 0], [0.04, 0], [0.046, 0.02], [0.046, 0.09], [0.04, 0.092], [0.038, 0.03], [0.0006, 0.028]], 12, 0), PAL.clay, -0.5, 0.87, 0.16);   // 머그
      D(cyl(0.037, 0.037, 0.004, 12), 0x6b4a36, -0.5, 0.945, 0.16);
      D(cyl(0.075, 0.085, 0.02, 14), PAL.woodDeep, -0.66, 0.88, -0.2);                    // 버섯 스탠드
      D(cyl(0.012, 0.012, 0.24, 8), PAL.woodDeep, -0.66, 1.0, -0.2);
      D(new THREE.SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), PAL.clay, -0.66, 1.1, -0.2);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.44), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
      screen.position.set(0.23, 1.3, -2.596); roomPivot.add(screen);
      const CH = frame(0.34, 0.03, -1.8);                                                 // 의자
      CH(cyl(0.24, 0.26, 0.03, 16), 0x7a746d, 0, 0.045, 0);
      CH(cyl(0.028, 0.028, 0.34, 8), 0x7a746d, 0, 0.22, 0);
      CH(rbox(0.52, 0.1, 0.5, 0.045), PAL.mist, 0, 0.44, 0);
      CH(rbox(0.5, 0.46, 0.09, 0.04), PAL.mist, 0, 0.78, 0.25);
      CH(rbox(0.06, 0.2, 0.04, 0.015), 0x7a746d, 0, 0.55, 0.27);
      D(rbox(0.42, 0.48, 0.54, 0.035), 0x343a42, 1.12, 0.24, 0.02);                       // 시놀로지 4베이 NAS
      for (let i = 0; i < 4; i++) D(rbox(0.07, 0.3, 0.012, 0.004), 0x464e58, 0.985 + i * 0.09, 0.2, 0.292);
      const nasLeds = [];
      for (let i = 0; i < 4; i++) {
        const ledMat = new THREE.MeshBasicMaterial({ color: 0x45e680, toneMapped: false });
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.012), ledMat);
        led.position.set(0.18 + 0.985 + i * 0.09, 0.03 + 0.41, -2.42 + 0.296); roomPivot.add(led); nasLeds.push(ledMat);
      }

      // ── 책장 ──────────────────────────────────────────────────────────────
      const BK = frame(-2.45, 0.03, -2.91);
      BK(new THREE.BoxGeometry(1.22, 2.36, 0.03), PAL.woodDark, 0, 1.18, -0.265);
      [-0.59, 0.59].forEach((x) => BK(rbox(0.045, 2.36, 0.56, 0.015), PAL.wood, x, 1.18, 0));
      [0.045, 0.62, 1.17, 1.72, 2.335].forEach((y) => BK(rbox(1.2, 0.045, 0.56, 0.015), PAL.wood, 0, y, 0));
      let bseed = 11; const brnd = () => { bseed = (bseed * 16807) % 2147483647; return bseed / 2147483647; };
      const bookTones = [[0xe27d60, 0xf2c14e, 0x6fb7d6, 0x7fc08a, 0xe8d9c3, 0xd98fa0], [0xe8d9c3, 0xd9b99a, 0xcf8f6d, 0xa9bfa0, 0x8fb1c9, 0xf1e6d2], [0x9aa58a, 0xe8d9c3, 0x6f8fa8, 0xd9b99a, 0xf1e6d2, 0xcf8f6d]];
      [0.6425, 1.1925, 1.7425].forEach((sy, row) => {
        let x = -0.54; const end = 0.2 + row * 0.07;
        while (x < end) {
          const w = 0.05 + brnd() * 0.05, h = 0.3 + brnd() * 0.14, d = 0.34 + brnd() * 0.08;
          BK(new THREE.BoxGeometry(w, h, d), bookTones[row][Math.floor(brnd() * 6)], x + w / 2, sy + h / 2, 0.02);
          x += w + 0.006;
        }
        const lean = new THREE.BoxGeometry(0.06, 0.34, 0.36); lean.rotateZ(-0.32); BK(lean, bookTones[row][row + 1], x + 0.085, sy + 0.165, 0.02);
      });
      [-0.28, 0.28].forEach((x, i) => BK(rbox(0.48, 0.36, 0.42, 0.05), i ? PAL.sand : PAL.sageLight, x, 0.0675 + 0.18, 0.02));   // 아래 칸 수납함
      BK(ball(0.085, 14, 10), 0x8fb1c9, 0.44, 1.1925 + 0.085, 0.04);                                                   // 지구본 느낌 소품
      BK(potShape(0.45), PAL.white, -0.3, 2.3575, 0.02);
      bush(-2.45 - 0.3, 0.03 + 2.3575 + 0.13, -2.91 + 0.02, 7, 0.2, 0.75);
      BK(U.lathe([[0.0006, 0], [0.05, 0], [0.075, 0.07], [0.06, 0.17], [0.03, 0.2], [0.036, 0.24], [0.0006, 0.24]], 12, 10), PAL.clay, 0.26, 2.3575, 0.04);   // 화병

      // ── 옷장 (한쪽 문을 열어 둔 채) ──────────────────────────────────────
      const WD = frame(-2.78, 0.03, 1.85);
      WD(new THREE.BoxGeometry(0.03, 2.3, 1.66), PAL.wood, -0.445, 1.17, 0);
      [-0.83, 0.83].forEach((z) => WD(rbox(0.92, 2.34, 0.045, 0.015), PAL.woodLight, 0, 1.17, z));
      [0.045, 2.315].forEach((y) => WD(rbox(0.92, 0.05, 1.68, 0.018), PAL.woodLight, 0, y, 0));
      WD(new THREE.BoxGeometry(0.88, 2.24, 0.03), PAL.woodLight, 0, 1.17, 0);
      WD(rbox(0.035, 2.2, 0.79, 0.012), PAL.woodLight, 0.455, 1.17, 0.41);
      WD(ball(0.022, 8, 6), PAL.woodDeep, 0.482, 1.2, 0.08);
      const rail = cyl(0.012, 0.012, 0.78, 8); rail.rotateX(Math.PI / 2); WD(rail, PAL.woodDeep, 0.05, 1.99, -0.41);
      [[-0.66, 0xf3f1ea], [-0.47, 0x9fbcd6], [-0.26, 0x364f6b]].forEach((cl) => {              // 셔츠 두 벌 + 남색 후드티
        WD(rbox(0.46, 0.64, 0.1, 0.04), cl[1], 0.05, 1.58, cl[0]);
        WD(rbox(0.2, 0.06, 0.03, 0.012), PAL.woodDeep, 0.05, 1.94, cl[0]);
      });
      WD(rbox(0.84, 0.52, 0.76, 0.03), PAL.wood, 0, 0.33, -0.41);                          // 아래 서랍장
      [0.45, 0.2].forEach((y) => { WD(rbox(0.02, 0.2, 0.68, 0.008), PAL.woodLight, 0.425, y, -0.41); WD(ball(0.018, 8, 6), PAL.woodDeep, 0.442, y, -0.41); });
      WD(rbox(0.5, 0.26, 0.6, 0.04), PAL.sand, 0, 2.47, 0.36);
      WD(rbox(0.42, 0.18, 0.5, 0.04), PAL.sageLight, 0, 2.43, -0.4);

      // ── TV 장 · 벽 선반 ────────────────────────────────────────────────────
      const TV = frame(-2.9, 0.03, -0.15);
      TV(rbox(0.6, 0.36, 1.5, 0.04), PAL.woodLight, 0, 0.3, 0);
      [[-0.22, -0.62], [0.22, -0.62], [-0.22, 0.62], [0.22, 0.62]].forEach((p) => TV(cyl(0.025, 0.018, 0.13, 8), PAL.woodDeep, p[0], 0.065, p[1]));
      [-0.37, 0.37].forEach((z) => { TV(rbox(0.012, 0.26, 0.7, 0.006), PAL.wood, 0.304, 0.3, z); TV(ball(0.016, 8, 6), PAL.woodDeep, 0.316, 0.3, z > 0 ? 0.08 : -0.08); });
      TV(rbox(0.05, 0.66, 1.08, 0.02), 0x2a2f36, -0.14, 0.89, -0.1);
      TV(rbox(0.16, 0.03, 0.4, 0.012), 0x2a2f36, -0.12, 0.5, -0.1);
      TV(potShape(0.42), PAL.clay, 0.06, 0.48, 0.58);
      bush(-2.9 + 0.06, 0.03 + 0.48 + 0.12, -0.15 + 0.58, 8, 0.2, 0.7);
      put(rbox(0.26, 0.045, 1.25, 0.018), PAL.wood, -3.12, 1.98, -0.25);
      put(potShape(0.4), PAL.white, -3.12, 2.003, -0.7);
      bush(-3.12, 2.12, -0.7, 6, 0.15, 0.5);
      for (let i = 0; i < 7; i++) leaf(-3.04 + (i % 2) * 0.03, 2.06 - i * 0.075, -0.7 + Math.sin(i * 1.3) * 0.05, i % 2 ? 0.8 : 0.3, -0.5, i % 2 ? 0.4 : -0.7, 0.1, i % 3);   // 늘어진 덩굴
      put(rbox(0.03, 0.26, 0.2, 0.01), PAL.woodDark, -3.14, 2.135, -0.05, 0.2);
      put(U.lathe([[0.0006, 0], [0.04, 0], [0.06, 0.05], [0.045, 0.13], [0.02, 0.15], [0.026, 0.18], [0.0006, 0.18]], 12, 8), PAL.sageLight, -3.12, 2.003, 0.2);

      // ── 주방: 아일랜드 카운터 · 냉장고 ─────────────────────────────────────
      const KC = frame(2.3, 0.03, 1.3);
      KC(rbox(1.9, 0.82, 0.74, 0.035), PAL.sage, 0, 0.43, 0);
      KC(rbox(2.0, 0.07, 0.84, 0.03), PAL.cream, 0, 0.875, 0);
      [-0.62, 0, 0.62].forEach((x) => { KC(rbox(0.56, 0.6, 0.014, 0.008), PAL.sageLight, x, 0.43, 0.372); const h = cyl(0.01, 0.01, 0.12, 6); h.rotateZ(Math.PI / 2); KC(h, PAL.woodDeep, x, 0.66, 0.388); });
      KC(U.lathe([[0.0006, 0], [0.07, 0], [0.13, 0.05], [0.14, 0.075], [0.125, 0.075], [0.065, 0.02], [0.0006, 0.02]], 16, 0), PAL.white, -0.58, 0.91, 0.02);   // 과일 그릇
      [[-0.62, 0.02, 0xe9a15b], [-0.53, 0.05, 0xd9715f], [-0.56, -0.04, 0xeccb6a]].forEach((f) => KC(ball(0.048, 10, 8), f[2], f[0], 0.975, f[1]));
      KC(rbox(0.36, 0.022, 0.24, 0.008), PAL.wood, 0.02, 0.921, 0.14);                            // 도마
      KC(U.lathe([[0.0006, 0], [0.085, 0], [0.1, 0.05], [0.085, 0.15], [0.05, 0.18], [0.0006, 0.185]], 14, 10), PAL.clay, 0.55, 0.91, -0.06);              // 주전자
      const spout = cyl(0.014, 0.022, 0.1, 8); spout.rotateZ(-0.9); KC(spout, PAL.clay, 0.67, 1.03, -0.06);
      const kHandle = U.ringBand(0.07, 0.07, 0.3, Math.PI - 0.3, 0.008, 0.008, 12, 6); KC(kHandle, PAL.woodDeep, 0.55, 1.08, -0.06);
      KC(ball(0.016, 8, 6), PAL.woodDeep, 0.55, 1.1, -0.06);
      const FR = frame(3.0, 0.03, -2.76);
      FR(rbox(0.82, 1.9, 0.8, 0.08, 2), 0xece7db, 0, 0.95, 0);
      FR(new THREE.BoxGeometry(0.76, 0.012, 0.02), 0xcfc8ba, 0, 1.22, 0.395);
      FR(rbox(0.03, 0.26, 0.035, 0.012), 0xbdb5a6, -0.3, 1.42, 0.412);
      FR(rbox(0.03, 0.42, 0.035, 0.012), 0xbdb5a6, -0.3, 0.94, 0.412);

      // ── 러그 · 소파 · 장난감 ──────────────────────────────────────────────
      const roundRect = (w, d, r) => {
        const s = new THREE.Shape(), x = w / 2, y = d / 2;
        s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
        s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
        s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
        s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
        return s;
      };
      const rugA = new THREE.ShapeGeometry(roundRect(2.6, 2.1, 0.3), 8); rugA.rotateX(-Math.PI / 2); put(rugA, PAL.rose, -0.68, 0.036, 0.18);
      const rugB = new THREE.ShapeGeometry(roundRect(2.32, 1.82, 0.2), 8); rugB.rotateX(-Math.PI / 2); put(rugB, PAL.sand, -0.68, 0.0375, 0.18);
      const SF = frame(0.28, 0.03, 1.18, Math.PI);
      SF(rbox(1.96, 0.3, 0.86, 0.1, 2), PAL.sage, 0, 0.21, 0);
      [-0.47, 0.47].forEach((x) => SF(rbox(0.9, 0.17, 0.62, 0.07, 2), PAL.sageLight, x, 0.42, 0.08));
      SF(rbox(1.96, 0.56, 0.26, 0.12, 2), PAL.sage, 0, 0.5, -0.3);
      [-0.9, 0.9].forEach((x) => SF(rbox(0.22, 0.4, 0.84, 0.1, 2), PAL.sage, x, 0.38, 0));
      [[-0.45, 0.22], [0.5, -0.2]].forEach((pl) => { const g = rbox(0.34, 0.3, 0.13, 0.06, 2); g.rotateX(-0.28); g.rotateZ(pl[1]); SF(g, PAL.clay, pl[0], 0.63, -0.1); });
      [[-0.85, -0.33], [0.85, -0.33], [-0.85, 0.33], [0.85, 0.33]].forEach((p) => SF(cyl(0.03, 0.022, 0.08, 8), PAL.woodDeep, p[0], 0.04, p[1]));
      SF(rbox(0.3, 0.05, 0.72, 0.022), PAL.sand, 0.9, 0.6, 0.02);
      const blk = (hex, x, y, z, ry) => put(rbox(0.13, 0.13, 0.13, 0.026), hex, x, y, z, ry);
      blk(0xf2c14e, -0.56, 0.103, 0.24, 0.2); blk(0xe27d60, -0.4, 0.103, 0.36, -0.4); blk(0x7fb5d6, -0.49, 0.233, 0.3, 0.7);
      put(ball(0.075, 14, 10), PAL.sage, -1.25, 0.112, 0.75);

      // ── 화분 · 스탠드 ─────────────────────────────────────────────────────
      palm(-1.3, 0.03, -2.72, 1.1, 7);
      put(U.lathe([[0.0006, 0], [0.2, 0], [0.26, 0.1], [0.27, 0.3], [0.25, 0.34], [0.23, 0.31], [0.0006, 0.3]], 18, 0), 0xd8bd97, 2.08, 0.03, -2.78);   // 라탄 바구니
      put(rbox(0.34, 0.12, 0.34, 0.05), PAL.sand, 2.08, 0.37, -2.78);
      const FL = frame(-1.05, 0.03, 1.72);
      FL(cyl(0.15, 0.17, 0.03, 18), PAL.wood, 0, 0.015, 0);
      FL(cyl(0.014, 0.014, 1.14, 8), PAL.wood, 0, 0.6, 0);
      const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6ea, roughness: 0.5, emissive: 0xffbd7a, emissiveIntensity: 0 });
      const bulbA = ball(0.16, 20, 14); bulbA.translate(-1.05, 1.33, 1.72);
      const bulbB = ball(0.05, 12, 8); bulbB.translate(0.18 - 0.66, 0.03 + 1.09, -2.42 - 0.2);
      roomPivot.add(new THREE.Mesh(U.mergeGeos([bulbA, bulbB]), lampMat));

      // ── 가짜 AO: 벽·바닥 구석과 가구 밑의 은은한 음영 ───────────────────────
      const softRectTex = U.canvasTex(64, 64, (g) => {
        const img = g.createImageData(64, 64);
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
          const u = (x + 0.5) / 64, v = (y + 0.5) / 64, a = U.sstep(0, 0.34, Math.min(u, 1 - u)) * U.sstep(0, 0.34, Math.min(v, 1 - v)), i = (y * 64 + x) * 4;
          img.data[i] = 70; img.data[i + 1] = 42; img.data[i + 2] = 24; img.data[i + 3] = Math.round(a * 105);
        }
        g.putImageData(img, 0, 0);
      });
      const dabs = [];
      const dab = (x, z, w, d, y) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, y || 0.0335, z); dabs.push(g); };
      const dabBack = (x, y, w, h) => { const g = new THREE.PlaneGeometry(w, h); g.translate(x, y, -3.1945); dabs.push(g); };
      const dabLeft = (z, y, w, h) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(Math.PI / 2); g.translate(-3.2545, y, z); dabs.push(g); };
      dab(0.18, -2.42, 2.3, 1.3); dab(0.34, -1.8, 0.8, 0.8); dab(1.3, -2.4, 0.7, 0.8); dab(-2.45, -2.91, 1.6, 0.95);
      dab(-2.78, 1.85, 1.25, 2.05); dab(-2.9, -0.15, 0.95, 1.85); dab(2.3, 1.3, 2.3, 1.15); dab(3.0, -2.76, 1.15, 1.1);
      dab(0.28, 1.18, 2.35, 1.25); dab(-1.3, -2.72, 0.7, 0.7); dab(-1.05, 1.72, 0.55, 0.55); dab(2.08, -2.78, 0.8, 0.8);
      dab(-0.5, 0.3, 0.5, 0.42, 0.0392); dab(-1.25, 0.75, 0.3, 0.3, 0.0392);
      dabBack(0.18, 0.55, 2.3, 1.3); dabBack(-2.45, 1.25, 1.6, 2.8); dabBack(3.0, 1.0, 1.2, 2.3); dabLeft(1.85, 1.25, 2.1, 2.8); dabLeft(-0.15, 0.6, 1.9, 1.2); dabLeft(-1.72, 1.78, 1.0, 1.25);
      const dabMesh = new THREE.Mesh(U.mergeGeos(dabs), new THREE.MeshBasicMaterial({ map: softRectTex, transparent: true, depthWrite: false }));
      dabMesh.renderOrder = 1; roomPivot.add(dabMesh);
      const aoTex = U.canvasTex(8, 64, (g, W, Hh) => {
        const gr = g.createLinearGradient(0, 0, 0, Hh);
        gr.addColorStop(0, 'rgba(70,42,24,0.3)'); gr.addColorStop(0.5, 'rgba(70,42,24,0.09)'); gr.addColorStop(1, 'rgba(70,42,24,0)');
        g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
      });
      const strips = [];
      const strip = (w, h, rx, ry, rz, x, y, z) => { const g = new THREE.PlaneGeometry(w, h); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); strips.push(g); };
      strip(6.76, 0.8, -Math.PI / 2, 0, 0, 0.12, 0.0325, -2.8);                      // 뒤벽 아래 바닥 (어두운 쪽이 벽)
      strip(6.76, 0.7, 0, 0, Math.PI, 0.12, 0.38, -3.196);                          // 뒤벽 아랫단
      strip(6.6, 0.8, -Math.PI / 2, -Math.PI / 2, 0, -2.86, 0.0325, 0.1);            // 왼벽 아래 바닥
      strip(6.6, 0.7, 0, Math.PI / 2, Math.PI, -3.256, 0.38, 0.1);                  // 왼벽 아랫단
      const stripMesh = new THREE.Mesh(U.mergeGeos(strips), new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false }));
      stripMesh.renderOrder = 1; roomPivot.add(stripMesh);

      // ── 정적 배치 메쉬 · 잎 인스턴스 생성 ──────────────────────────────────
      const roomMesh = new THREE.Mesh(U.mergeGeos(solid), std(0xffffff, { vertexColors: true }));
      roomMesh.castShadow = true; roomMesh.receiveShadow = true; roomPivot.add(roomMesh);
      const leafGeo = new THREE.SphereGeometry(0.5, 8, 6); leafGeo.scale(0.26, 0.04, 1); leafGeo.translate(0, 0, 0.5);
      const leafMesh = new THREE.InstancedMesh(leafGeo, std(0xffffff, { roughness: 0.8 }), leaves.length);
      const leafTones = [new THREE.Color(0x7ba266), new THREE.Color(0x8db377), new THREE.Color(0x6a9459)];
      leaves.forEach((l, i) => { leafMesh.setMatrixAt(i, l.m); leafMesh.setColorAt(i, leafTones[l.tone]); });
      leafMesh.castShadow = true; leafMesh.receiveShadow = true; roomPivot.add(leafMesh);

      // ── 클릭 판정 (보이지 않는 상자) ───────────────────────────────────────
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      function hitBox(w, h, d, x, y, z, tag, message, walkTo) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hitMat);
        m.position.set(x, y, z); roomPivot.add(m);
        registerHit(m, tag, message, walkTo);
      }
      hitBox(0.96, 2.4, 1.72, -2.78, 1.23, 1.85, 'wardrobe', '출근용 셔츠랑 집에서 막 입는 후드티가 걸려 있어요.', new THREE.Vector3(-1.85, 0, 1.75));
      hitBox(1.26, 2.45, 0.62, -2.45, 1.25, -2.91, 'books', '렌더링 서적 옆에 색채학 책이랑 아이 동화책이 같이 꽂혀 있어요.', new THREE.Vector3(-1.9, 0, -1.85));
      hitBox(2.5, 2.2, 0.3, 0.05, 2.06, -3.32, 'window', '상단 버튼으로 햇살오후 · 노을녘 · 새벽야근 · 함박눈 분위기를 바꿔보세요!', new THREE.Vector3(-0.3, 0, -1.7));
      const deskSay = '아빠의 TA 작업석! 낮엔 셰이더 깎고 밤엔 미니홈피 글을 씁니다.';
      hitBox(1.84, 0.9, 0.9, 0.18, 0.48, -2.42, 'desk', deskSay, new THREE.Vector3(-0.4, 0, -1.5));
      hitBox(0.92, 0.72, 0.3, 0.23, 1.26, -2.62, 'desk', deskSay, new THREE.Vector3(-0.4, 0, -1.5));
      hitBox(0.48, 0.54, 0.6, 1.3, 0.3, -2.4, 'nas', '시놀로지 4베이 NAS: 포트포워딩 삽질 졸업하고 평화롭게 가동 중!', new THREE.Vector3(1.15, 0, -1.55));

      // ── 숨은 황금 도토리 이스터에그 (클릭 시 랜덤 대사 & 점프 회전) ─────────
      const acornGroup = new THREE.Group();
      acornGroup.position.set(-1.68, 0.14, 0.92);
      const acornNutMat = new THREE.MeshStandardMaterial({ color: 0xf4b942, roughness: 0.26, metalness: 0.58, emissive: 0xd9820b, emissiveIntensity: 0.18 });
      const acornCapMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.52, metalness: 0.25 });
      const acornNut = new THREE.Mesh(U.lathe([[0.0006, 0], [0.032, 0.015], [0.072, 0.075], [0.078, 0.13], [0.068, 0.165], [0.0006, 0.175]], 16, 8), acornNutMat);
      acornNut.castShadow = true; acornGroup.add(acornNut);
      const acornCap = new THREE.Mesh(U.lathe([[0.062, 0.125], [0.088, 0.145], [0.084, 0.182], [0.045, 0.205], [0.0006, 0.212]], 16, 6), acornCapMat);
      acornCap.castShadow = true; acornGroup.add(acornCap);
      const acornStem = new THREE.Mesh(cyl(0.01, 0.014, 0.045, 8), acornCapMat);
      acornStem.position.set(0, 0.228, 0); acornStem.rotation.z = 0.22; acornGroup.add(acornStem);
      const acornHalo = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.15, 20), new THREE.MeshBasicMaterial({ color: 0xffe082, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
      acornHalo.rotation.x = -Math.PI / 2; acornHalo.position.set(-1.68, 0.038, 0.92); roomPivot.add(acornHalo);
      roomPivot.add(acornGroup);
      const acornSays = [
        '앗! 꼬마 대장이 숨겨둔 황금 도토리 발견! 오늘 행운 지수 +100 ★',
        '황금 도토리 보너스! 우측 [놀이터] 탭에서 3D 그래픽 MBTI도 테스트해 보세요!',
        '싸이월드 시절 도토리 모아서 BGM 사던 추억이 새록새록 나네요.',
        '숨은 도토리 연속 발견! [놀이터 -> 4컷 만화방] 정주행도 추천해요 ★'
      ];
      let acornSayIdx = 0, acornSpinTimer = 0;
      hitBox(0.36, 0.42, 0.36, -1.68, 0.22, 0.92, 'acorn', acornSays[0], new THREE.Vector3(-1.58, 0, 0.48));

      // ── 겨울 시즌 '함박눈' 파티클 & 창턱 눈송이 연출 ────────────────────────
      const snowGroup = new THREE.Group();
      snowGroup.visible = false;
      roomPivot.add(snowGroup);
      const snowFlakeTex = U.canvasTex(32, 32, (g, W, Hh) => {
        const gr = g.createRadialGradient(W / 2, Hh / 2, 1, W / 2, Hh / 2, W / 2);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.5, 'rgba(236,246,255,0.85)');
        gr.addColorStop(1, 'rgba(236,246,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
      });
      const SNOW_CNT = lite ? 90 : 160;
      const snowPos = new Float32Array(SNOW_CNT * 3);
      const snowMeta = new Float32Array(SNOW_CNT * 3); // speed, phase, zone(0=window, 1=ambient)
      for (let i = 0; i < SNOW_CNT; i++) {
        const inWindow = i < SNOW_CNT * 0.62 ? 0 : 1;
        snowMeta[i * 3] = 0.45 + (i % 7) * 0.09;
        snowMeta[i * 3 + 1] = i * 1.37;
        snowMeta[i * 3 + 2] = inWindow;
        if (inWindow === 0) {
          snowPos[i * 3] = -1.12 + ((i * 53) % 100) * 0.0234;
          snowPos[i * 3 + 1] = 1.05 + ((i * 29) % 100) * 0.021;
          snowPos[i * 3 + 2] = -3.42 + (i % 5) * 0.016;
        } else {
          snowPos[i * 3] = -3.1 + ((i * 41) % 100) * 0.064;
          snowPos[i * 3 + 1] = 0.4 + ((i * 31) % 100) * 0.032;
          snowPos[i * 3 + 2] = -3.0 + ((i * 67) % 100) * 0.062;
        }
      }
      const snowGeo = new THREE.BufferGeometry();
      snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
      const snowMat = new THREE.PointsMaterial({
        map: snowFlakeTex,
        size: lite ? 0.14 : 0.12,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        toneMapped: false
      });
      const snowPoints = new THREE.Points(snowGeo, snowMat);
      snowGroup.add(snowPoints);
      const snowPuffMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.92, emissive: 0x9ab8e8, emissiveIntensity: 0.12 });
      [[-0.82, 0.12], [-0.48, 0.15], [-0.08, 0.11], [0.36, 0.14], [0.78, 0.12], [0.98, 0.09]].forEach((sp) => {
        const puff = new THREE.Mesh(ball(sp[1], 10, 8), snowPuffMat);
        puff.scale.set(1.5, 0.52, 0.85);
        puff.position.set(0.05 + sp[0], 1.06, -3.37);
        snowGroup.add(puff);
      });

      const targetRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 24), new THREE.MeshBasicMaterial({ color: 0xffd166, side: THREE.DoubleSide, transparent: true, opacity: 0 }));
      targetRing.rotation.x = -Math.PI / 2; targetRing.position.y = 0.06; roomPivot.add(targetRing);

      // ── 조명: 창으로 드는 해(그림자) + 하늘/바닥 반사 + 카메라 쪽 필 + 스탠드 2개 ──
      const hemiLight = new THREE.HemisphereLight(0xfff6ea, 0xecd0b2, 2.2); scene.add(hemiLight);
      const fillLight = new THREE.DirectionalLight(0xfff3e6, 1.2); fillLight.position.set(5.5, 5, 8); scene.add(fillLight);
      const dirLight = new THREE.DirectionalLight(0xfff0d8, 3.0);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
      dirLight.shadow.camera.left = -6.4; dirLight.shadow.camera.right = 6.4; dirLight.shadow.camera.top = 6.4; dirLight.shadow.camera.bottom = -6.4;
      dirLight.shadow.camera.near = 1; dirLight.shadow.camera.far = 34;
      dirLight.shadow.radius = lite ? 2.5 : 4.5; dirLight.shadow.blurSamples = lite ? 8 : 16;
      dirLight.shadow.bias = -0.0004; dirLight.shadow.normalBias = 0.02;
      dirLight.target.position.set(0, 0.8, 0.2);
      roomPivot.add(dirLight, dirLight.target);
      const deskLampGlow = new THREE.PointLight(0xffb46a, 0, 6, 2); deskLampGlow.position.set(-0.42, 1.22, -2.5); roomPivot.add(deskLampGlow);
      const floorLampGlow = new THREE.PointLight(0xffb46a, 0, 9, 2); floorLampGlow.position.set(-1.05, 1.4, 1.72); roomPivot.add(floorLampGlow);

      zoomBtn.addEventListener('click', () => {
        zoomedIn = !zoomedIn;
        zoomBtn.classList.toggle('is-on', zoomedIn);
        zoomBtn.textContent = zoomedIn ? '전체방보기' : '가족확대';
        targetFrustum = zoomedIn ? 4.35 : 8.2;
        desiredLook.set(zoomedIn ? 0.05 : 0, zoomedIn ? 0.88 : 1.0, zoomedIn ? -0.45 : 0);
        bubble.textContent = zoomedIn ? '세 식구 클로즈업 모드! 캐릭터를 터치해 보세요.' : '전체 작업실 디오라마 뷰';
      });

      // sun: [색, 세기, 진행 방향] · hemi: [하늘색, 바닥 반사색, 세기] · fill: [색, 세기] · desk / lamp: 스탠드 세기
      const MOODS = {
        day: { bg: 0xf3eadf, sky: 0xffffff, sun: [0xfff0d8, 3.0, [-0.3, -0.5, 0.81]], hemi: [0xfff6ea, 0xecd0b2, 2.2], fill: [0xfff3e6, 1.2], desk: 0, lamp: 0, say: '햇살 오후: 창가로 자연광이 들어오는 우리 가족 작업실' },
        sunset: { bg: 0xf2d9c5, sky: 0xffb888, sun: [0xff9a55, 3.2, [-0.42, -0.3, 0.86]], hemi: [0xffd4bb, 0xc99c88, 1.7], fill: [0xffe1ce, 0.9], desk: 1.2, lamp: 1.6, say: '노을녘: 원목 마루 위로 따뜻한 골든아워 그림자가 내려앉는 시간' },
        night: { bg: 0x232a3b, sky: 0x3a4a7a, sun: [0x9db6ff, 1.1, [-0.28, -0.55, 0.79]], hemi: [0x8196c8, 0x3a3340, 0.85], fill: [0x93a8da, 0.45], desk: 7, lamp: 10, say: '새벽 야근: 식구들 잠든 뒤 모니터 불빛 켜놓고 사부작거리는 시간' },
        snow: { bg: 0x2b384d, sky: 0x5c759e, sun: [0xdbe8ff, 1.35, [-0.26, -0.52, 0.81]], hemi: [0xb8ceec, 0x4b4048, 1.18], fill: [0xd4e3f8, 0.62], desk: 6.8, lamp: 9.8, say: '함박눈 내리는 밤: 창밖엔 첫눈이 소복소복 내리고 방 안은 스탠드 불빛으로 포근해요' }
      };
      let currentMood = 'day';
      const sunDir = new THREE.Vector3();
      function applyMood(key) {
        const m = MOODS[key];
        currentMood = key;
        scene.background.setHex(m.bg); wrap.style.background = '#' + m.bg.toString(16).padStart(6, '0');
        gardenMat.color.setHex(m.sky);
        hemiLight.color.setHex(m.hemi[0]); hemiLight.groundColor.setHex(m.hemi[1]); hemiLight.intensity = m.hemi[2];
        fillLight.color.setHex(m.fill[0]); fillLight.intensity = m.fill[1];
        dirLight.color.setHex(m.sun[0]); dirLight.intensity = m.sun[1];
        dirLight.position.copy(dirLight.target.position).addScaledVector(sunDir.set(m.sun[2][0], m.sun[2][1], m.sun[2][2]).normalize(), -14);
        deskLampGlow.intensity = m.desk; floorLampGlow.intensity = m.lamp;
        lampMat.emissiveIntensity = Math.min(1.6, (m.desk + m.lamp) * 0.1);
        snowGroup.visible = (key === 'snow');
      }
      applyMood('day');
      document.querySelectorAll('.cy-mood-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = MOODS[btn.dataset.mood];
          if (!m) return;
          document.querySelectorAll('.cy-mood-btn').forEach((b) => b.classList.remove('is-on'));
          btn.classList.add('is-on');
          applyMood(btn.dataset.mood); bubble.textContent = m.say;
        });
      });

      const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
      const targetPos = new THREE.Vector3(-0.15, 0.03, -0.85);
      let isDragging = false, downX = 0, moved = 0, targetYaw = 0, waveTimer = 0;

      // 아빠가 가구나 식구를 뚫고 걷지 않도록: 발자국(여유 포함) [x0, x1, z0, z1] 을 피해 모서리로 꺾어 갑니다.
      const BLOCKS = [
        [-1.0, 1.56, 0.45, 1.91],      // 소파
        [1.02, 3.6, 0.6, 2.0],         // 아일랜드 카운터
        [-1.45, -0.65, 1.34, 2.1],     // 플로어 스탠드
        [-0.85, 1.85, -3.2, -1.78],    // 책상 · NAS
        [-0.12, 0.8, -2.25, -1.33],    // 의자
        [-1.75, -0.85, -3.2, -2.3],    // 화분
        [-3.3, -1.6, -3.2, -2.35],     // 책장
        [-3.3, -2.33, -1.15, 0.85],    // TV 장
        [-3.3, -2.05, 0.75, 2.95],     // 옷장
        [1.6, 3.6, -3.2, -2.1],        // 바구니 · 냉장고
        [-1.18, -0.58, -0.38, 0.22],   // 꼬마 대장
        [-0.8, -0.2, 0.04, 0.6],       // 장난감 블록
        [0.82, 1.42, -0.98, -0.38]     // 엄마
      ];
      const blockAt = (x, z) => BLOCKS.find((b) => x > b[0] + 0.005 && x < b[1] - 0.005 && z > b[2] + 0.005 && z < b[3] - 0.005);
      function freeSpot(x, z) {                       // 발자국 안을 찍으면 가장 가까운 빈 가장자리로 옮김 (겹친 발자국도 처리)
        if (!blockAt(x, z)) return [x, z];
        let best = [x, z], bd = Infinity;
        BLOCKS.forEach((b) => [[b[0], z], [b[1], z], [x, b[2]], [x, b[3]]].forEach((c) => {
          const d = Math.hypot(c[0] - x, c[1] - z);
          if (d < bd && c[0] >= -2.15 && c[0] <= 1.65 && c[1] >= -1.65 && c[1] <= 2.45 && !blockAt(c[0], c[1])) { bd = d; best = c; }
        }));
        return best;
      }
      function crosses(ax, az, bx, bz) {              // 선분이 어떤 발자국 안쪽을 지나는가 (Liang–Barsky)
        const dx = bx - ax, dz = bz - az;
        return BLOCKS.some((b) => {
          let t0 = 0, t1 = 1;
          const clip = (p, q) => {
            if (p === 0) return q >= 0;
            const r = q / p;
            if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
            return true;
          };
          return clip(-dx, ax - b[0] - 0.01) && clip(dx, b[1] - 0.01 - ax) && clip(-dz, az - b[2] - 0.01) && clip(dz, b[3] - 0.01 - az) && t1 - t0 > 1e-6;
        });
      }
      function route(sx, sz, tx, tz) {                // 발자국 모서리를 거치는 최단 경로 (노드가 적어 매번 새로 계산)
        if (!crosses(sx, sz, tx, tz)) return [[tx, tz]];
        const nodes = [[sx, sz], [tx, tz]];
        BLOCKS.forEach((b) => [[b[0], b[2]], [b[1], b[2]], [b[0], b[3]], [b[1], b[3]]].forEach((c) => {
          if (c[0] > -2.3 && c[0] < 3.2 && c[1] > -2.0 && c[1] < 3.0 && !blockAt(c[0], c[1])) nodes.push(c);
        }));
        const n = nodes.length, cost = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
        cost[0] = 0;
        for (let k = 0; k < n; k++) {
          let u = -1;
          for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || cost[i] < cost[u])) u = i;
          if (u < 0 || cost[u] === Infinity || u === 1) break;
          done[u] = true;
          for (let v = 0; v < n; v++) {
            if (done[v] || crosses(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1])) continue;
            const c = cost[u] + Math.hypot(nodes[v][0] - nodes[u][0], nodes[v][1] - nodes[u][1]);
            if (c < cost[v]) { cost[v] = c; prev[v] = u; }
          }
        }
        if (prev[1] < 0) return [[tx, tz]];           // 길을 못 찾으면 예전처럼 직진
        const out = [];
        for (let i = 1; i > 0; i = prev[i]) out.unshift(nodes[i]);
        return out;
      }
      let path = [];
      function goTo(x, z) {
        const spot = freeSpot(x, z);
        path = route(dad.group.position.x, dad.group.position.z, spot[0], spot[1]);
        const first = path.shift();
        targetPos.set(first[0], 0.03, first[1]);
        targetRing.position.set(spot[0], 0.06, spot[1]); targetRing.material.opacity = 0.9;
      }

      wrap.addEventListener('pointerdown', (e) => { isDragging = true; downX = e.clientX; moved = 0; });
      window.addEventListener('pointercancel', () => { isDragging = false; });
      window.addEventListener('pointermove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - downX; downX = e.clientX; moved += Math.abs(dx);
        targetYaw = Math.max(-0.48, Math.min(0.48, targetYaw + dx * 0.005));
      });
      window.addEventListener('pointerup', (e) => {
        if (!isDragging) return;
        isDragging = false;
        if (moved > 8) return;
        const rect = canvas.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(interactables, false);
        if (!hits.length) return;
        const info = hits[0].object.userData;
        if (info.tag === 'floor') {
          const pt = roomPivot.worldToLocal(hits[0].point.clone());
          goTo(Math.max(-2.15, Math.min(1.65, pt.x)), Math.max(-1.65, Math.min(2.45, pt.z)));
          bubble.textContent = '총총총...';
        } else if (info.tag === 'acorn') {
          waveTimer = 1.9;
          acornSpinTimer = 1.1;
          if (info.walkTo) goTo(info.walkTo.x, info.walkTo.z);
          bubble.textContent = acornSays[acornSayIdx % acornSays.length];
          acornSayIdx++;
        } else {
          waveTimer = 1.6;
          if (info.walkTo) goTo(info.walkTo.x, info.walkTo.z);
          if (info.message) bubble.textContent = info.message;
        }
      });

      function updateCamProjection() {
        const w = Math.max(wrap.clientWidth, 1), h = Math.max(wrap.clientHeight, 1);
        const aspect = w / h;
        const minHorizSpan = zoomedIn ? 5.6 : 10.6;
        const effFrustum = Math.max(currentFrustum, minHorizSpan / aspect);
        camera.left = (-effFrustum * aspect) / 2;
        camera.right = (effFrustum * aspect) / 2;
        camera.top = effFrustum / 2;
        camera.bottom = -effFrustum / 2;
        camera.updateProjectionMatrix();
      }
      function resize() {
        if (!wrap.clientWidth || !wrap.clientHeight) return;
        renderer.setSize(wrap.clientWidth, wrap.clientHeight, false);
        updateCamProjection();
      }
      triggerResize3D = resize;
      window.addEventListener('resize', resize);
      if ('ResizeObserver' in window) new ResizeObserver(resize).observe(wrap);   // 레이아웃이 늦게 잡히거나 폭이 바뀌어도 캔버스 크기를 맞춤
      resize();

      // 화면 밖으로 스크롤되면 렌더를 쉬게 합니다 (대문에서 바로 켜져 있어도 아래 글을 읽는 동안은 멈춤).
      let onScreen = true;
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries) => { onScreen = entries[entries.length - 1].isIntersecting; }).observe(wrap);
      }

      const clock = new THREE.Clock();
      (function animate() {
        if (!canvas.isConnected) { window.removeEventListener('resize', resize); renderer.dispose(); return; }
        requestAnimationFrame(animate);
        if (!roomPanel.classList.contains('is-open') || !onScreen || document.hidden) return;
        const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
        if (Math.abs(targetFrustum - currentFrustum) > 0.005 || lookTarget.distanceTo(desiredLook) > 0.005) {
          currentFrustum += (targetFrustum - currentFrustum) * 0.12;
          lookTarget.lerp(desiredLook, 0.12);
          camera.lookAt(lookTarget);
          updateCamProjection();
        }
        roomPivot.rotation.y += (targetYaw - roomPivot.rotation.y) * 0.1;
        if (path.length && Math.hypot(targetPos.x - dad.group.position.x, targetPos.z - dad.group.position.z) <= 0.06) {
          const next = path.shift(); targetPos.set(next[0], 0.03, next[1]);      // 경유점에 닿으면 다음 경유점으로
        }
        const dx = targetPos.x - dad.group.position.x, dz = targetPos.z - dad.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.04) {
          const step = Math.min(dist, 2.4 * dt);
          dad.group.position.x += (dx / dist) * step; dad.group.position.z += (dz / dist) * step;
          dad.group.rotation.y = Math.atan2(dx, dz);
          const swing = Math.sin(t * 14) * 0.6;
          dad.legL.rotation.x = swing; dad.legR.rotation.x = -swing;
          dad.armL.rotation.x = -swing * 0.85; dad.armR.rotation.x = swing * 0.85;
          dad.head.position.y = 0.87 + Math.abs(Math.sin(t * 14)) * 0.035;
        } else {
          dad.legL.rotation.x *= 0.8; dad.legR.rotation.x *= 0.8; dad.armL.rotation.x *= 0.8;
          if (waveTimer > 0) { waveTimer -= dt; dad.armR.rotation.z = -2.4 + Math.sin(t * 16) * 0.35; }
          else { dad.armR.rotation.z += (-0.24 - dad.armR.rotation.z) * 0.15; dad.armR.rotation.x *= 0.8; }
          dad.head.position.y = 0.87 + Math.sin(t * 2.5) * 0.016;
          targetRing.material.opacity = Math.max(0, targetRing.material.opacity - dt * 1.5);
        }
        mom.head.position.y = 0.87 + Math.sin(t * 2.2 + 1.0) * 0.015;
        mom.head.rotation.y = Math.sin(t * 1.1) * 0.14;
        const bounce = Math.abs(Math.sin(t * 4.2));
        kid.group.position.y = 0.03 + bounce * 0.05;
        kid.head.rotation.z = Math.sin(t * 3.2) * 0.09;
        kid.armL.rotation.z = 0.45 + bounce * 0.45;
        kid.armR.rotation.z = -0.45 - bounce * 0.45;
        nasLeds.forEach((m, i) => { m.color.setHex(Math.sin(t * (5 + i * 1.6) + i) > 0.15 ? 0x45e680 : 0x1d6336); });
        if (acornSpinTimer > 0) {
          acornSpinTimer = Math.max(0, acornSpinTimer - dt);
          acornGroup.rotation.y += dt * 11;
          acornGroup.position.y = 0.14 + Math.sin(acornSpinTimer * Math.PI / 1.1) * 0.28;
        } else {
          acornGroup.rotation.y = t * 1.35;
          acornGroup.position.y = 0.12 + Math.sin(t * 3.1) * 0.025;
        }
        acornHalo.material.opacity = 0.35 + Math.sin(t * 3.1) * 0.2;
        if (currentMood === 'snow') {
          const sp = snowGeo.attributes.position.array;
          for (let i = 0; i < SNOW_CNT; i++) {
            const spd = snowMeta[i * 3], ph = snowMeta[i * 3 + 1], zn = snowMeta[i * 3 + 2];
            sp[i * 3 + 1] -= spd * dt;
            sp[i * 3] += Math.sin(t * 1.4 + ph) * 0.18 * dt;
            if (zn === 0) {
              if (sp[i * 3 + 1] < 1.03) {
                sp[i * 3 + 1] = 3.08;
                sp[i * 3] = -1.12 + ((i * 53 + Math.floor(t * 17)) % 100) * 0.0234;
              }
            } else {
              if (sp[i * 3 + 1] < 0.15) {
                sp[i * 3 + 1] = 3.45;
                sp[i * 3] = -3.1 + ((i * 41 + Math.floor(t * 13)) % 100) * 0.064;
              }
            }
          }
          snowGeo.attributes.position.needsUpdate = true;
        }
        renderer.render(scene, camera);
      })();
    }


window.ensureMiniroomMounted = function() {
  if (!mounted) {
    mounted = true;
    initMiniroom3D();
  } else if (typeof triggerResize3D === 'function') {
    triggerResize3D();
  }
};

window.resizeMiniroom = function() {
  if (typeof triggerResize3D === 'function') {
    triggerResize3D();
  }
};

window.setMiniroomMood = function(moodKey) {
  const btn = document.querySelector('#cy-3d-panel [data-mood="' + moodKey + '"]');
  if (btn) btn.click();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => window.ensureMiniroomMounted());
} else {
  window.ensureMiniroomMounted();
}

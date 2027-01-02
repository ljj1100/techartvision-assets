/* TAV V16 Keynote Spec Map & Card Renderer (slug-keyed for live Blogger feeds) */
(function (global) {
  'use strict';
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function pad2(n) { n = Math.max(0, Number(n) || 0); return (n < 10 ? '0' : '') + n; }
  function extractSlug(url) { return String(url || '').split(/[?#]/)[0].split('/').pop().replace(/\.html?$/i, ''); }

  var TAG_KO = {
    'TA-Graphics': '게임 그래픽 원리', 'Shader-Material': '셰이더·재질', 'Lighting-LookDev': '라이팅·색감',
    'Perf-Optimization': '최적화·성능', 'VFX-VAT': '이펙트·VAT', 'Pipeline-Dev': 'TA·AI 작업실 노트',
    'AAA-Pipeline': 'AAA 공정', 'Tool-Automation': '툴·자동화', 'TA-Operations': 'TA팀·협업',
    'TA-to-AD': 'TA→AD 시선', 'Game-Salary': '게임회사 연봉 일기', 'Indie-Game-Biz': '인디게임 세금',
    'Troubleshooting': '트러블슈팅', 'Synology-NAS': 'TA·AI 작업실 노트',
    'Family-Album': '시놀로지 가족 앨범', 'NAS-Network': '나스·네트워크',
    'Gemini-Ultra': '제미나이 일기', 'AI-Analyst': '쉬운 AI 소식', 'AI-Workflow': 'AI 작업실',
    'AI-Manga-Book': '만화 AI 교과서'
  };
  function tagKo(c) { return TAG_KO[c] || c; }

  var SLUG_KEYNOTE_SPECS = {
  "gemini-agent-live-workspace-studio-v2401-guide": [
    "개인 ↔ 회사",
    "비서 탭 분리 · 업무 단계 승인",
    "개인 대화와 업무 승인·라벨 자동화를 나눠 혼선을 막는 법",
    "band",
    62
  ],
  "threads-ai-analyst-briefing-17-gemini-agent-skydive-deepseek": [
    "KR 무료 vs 원격",
    "구글 무료 비서와 화면 조종 비서 차이",
    "한국에 열린 기능 범위와 화면 직접 조작 에이전트의 경계 확인",
    "ratio",
    45
  ],
  "character-and-environment-silhouette-test-explained": [
    "1초 윤곽",
    "흑백 그림자 실루엣 테스트",
    "복잡한 무늬를 지우고 외곽선만 남겨 전투 가독성을 즉시 검증",
    "ratio",
    82
  ],
  "blog-post_14": [
    "+240만 / 과세",
    "식대 비과세 vs 복지 포인트 과세",
    "대법 2024두34122 기준 복지 포인트 세금과 실제 체감 혜택 계산",
    "ratio",
    74
  ],
  "threads-ai-analyst-briefing-16-cf-security-audit-copilot-math": [
    "24h 빈틈 감시",
    "집 서버 · 코드 취약점 선제 차단",
    "보안 비서를 붙여 포트·코드 약점을 먼저 찾고 보고받는 루틴",
    "ratio",
    78
  ],
  "threads-ai-analyst-briefing-15-comfy048-customgpt-claudecode": [
    "말 → 레이어",
    "그림 도구에 직접 지시하는 새 비서",
    "자연어 지시로 반복 마스크·레이어 작업을 자동 연결하는 방법",
    "band",
    60
  ],
  "blog-post_454": [
    "추가 요금 0원",
    "자동 기억 압축 · 컨텍스트 분리",
    "불필요한 대화 맥락을 비워 장기 기억 토큰 과금을 막는 습관",
    "ratio",
    90
  ],
  "threads-ai-analyst-briefing-14-gpt63-astra-duet-loops": [
    "장기 자율 실행",
    "영상·로그 판독과 승인 정지선",
    "긴 작업을 맡길 때 위험 명령 전에 확인 멈춤을 두는 안전장치",
    "band",
    68
  ],
  "gemini-app-plugins-drive-html-android-xr-guide": [
    "웹 → 스마트안경",
    "드라이브 앱 묶음 · 현장 음성 지원",
    "새 기능 묶음을 드라이브 웹과 일상 기기에서 바로 써보는 법",
    "band",
    55
  ],
  "threads-ai-analyst-briefing-13-chrome-skills-transcribe-orca": [
    "설명서 → 자동",
    "크롬에 내 작업 규칙 그대로 이식",
    "자주 하는 웹 양식·게시 순서를 체크리스트로 자동화하는 방법",
    "ratio",
    70
  ],
  "gemini-notebook-4-ultra-coding-agents-minis-guide": [
    "환각 제로",
    "내 문서 근거 노트 + 외부 코딩 허용",
    "자료 노트를 근거로 연결해 지어낸 답변을 줄이고 코딩까지 확장",
    "ratio",
    84
  ],
  "blog-post_929": [
    "구독 1 → 7개",
    "외부 코딩 도구 안전 연동",
    "비싼 요금제를 중복 결제하지 않고 공식 인증으로 나눠 쓰는 법",
    "ratio",
    86
  ],
  "how-to-stage-clean-files-from-messy-project-folder": [
    "소스만 커밋",
    ".gitignore로 10GB 캐시 차단",
    "어질러진 폴더에서 필요한 파일만 골라 깔끔하게 Git에 담는 법",
    "ratio",
    24
  ],
  "blog-post_348": [
    "세전 → 세후",
    "계약 연봉과 통장 실수령의 곡선",
    "연봉이 오를수록 공제율이 커지는 구조와 원천징수 120% 팁",
    "ratio",
    66
  ],
  "batch-script-exclamation-mark-bug-and-checksum-habit": [
    "! 증발 함정",
    "윈도우 배치파일 특수문자 · 해시 검증",
    "느낌표(!) 지연 확장 버그를 피하고 배포 파일 무결성을 확인하는 법",
    "band",
    58
  ],
  "blog-post_12": [
    "주 44.4h 기준",
    "포괄임금 관행 변화 · 통상시급",
    "같은 연봉이라도 근무시간에 따라 실효 시급이 달라지는 계산법",
    "ratio",
    64
  ],
  "color-temperature-warm-cool-contrast-for-beginners": [
    "3200K ↔ 6500K",
    "동네 빵집 웜톤 vs 형광등 쿨톤",
    "조명 색온도 하나로 공간의 온도와 몰입감이 갈리는 연출 원리",
    "kelvin",
    100
  ],
  "blog-post_11": [
    "확정 1 / 12",
    "변동 성과급보다 매달 찍히는 기본급",
    "대출·복리·이직 협상 기준이 되는 확정 기본급을 먼저 따지는 법",
    "ratio",
    76
  ],
  "why-personal-access-token-pat-is-safer-than-password": [
    "PAT 카드키",
    "비밀번호 대신 저장소 전용 토큰",
    "유출 피해를 줄이기 위해 권한과 기한을 제한한 인증키 발급법",
    "band",
    62
  ],
  "blog-post_10": [
    "아트 + 코드",
    "두 언어를 잇는 TA의 희소성",
    "그래픽 감각과 파이프라인 자동화를 겸비해 보상 상단에 서는 구조",
    "ratio",
    80
  ],
  "why-korean-text-breaks-mojibake-encoding-explained": [
    "CP949 → UTF-8",
    "외계어 한글 깨짐 원인 · 통일 규칙",
    "문자셋 불일치를 한 번에 없애고 전 환경에서 정상 출력하는 법",
    "band",
    52
  ],
  "blog-post_09": [
    "코드 ↔ 아트",
    "직군별 초봉·인상률·편차 온도차",
    "시장 수급이 다른 두 직군의 평균 보상과 핵심 파트 프리미엄 비교",
    "ratio",
    62
  ],
  "antigravity-v239-nano-banana-3-google-pics-ultra-guide": [
    "분기 + 투명층",
    "대화 가지치기와 레이어 분리 이미지",
    "이전 맥락을 덮어쓰지 않고 여러 시안을 나란히 비교하는 작업법",
    "band",
    58
  ],
  "threads-ai-analyst-briefing-11-nano-banana-3-dotmail-muse": [
    "투명 PNG · 결",
    "배경 분리와 앞뒤 깊이·입체 결 추출",
    "게임 UI와 합성 소스로 바로 쓸 수 있는 알파 분리 결과 얻기",
    "band",
    65
  ],
  "what-is-draw-call-explained-with-restaurant-analogy": [
    "1,000 → 4",
    "주문서 배칭과 GPU 인스턴싱",
    "폴리곤이 적어도 끊길 때 CPU 병목을 줄여 프레임을 지키는 법",
    "ratio",
    14
  ],
  "blog-post_332": [
    "대형 vs 중견",
    "공시 평균 1억과 출발선의 차이",
    "성과급 비중이 큰 상장사와 기본급·성장 폭이 다른 개발실 비교",
    "ratio",
    72
  ],
  "blog-post_99": [
    "규칙 1회 작성",
    "도구를 바꿔도 그대로 이어지는 설정",
    "매번 다시 설명하지 않고 공용 규칙 파일을 여러 도구에 재사용",
    "band",
    68
  ],
  "blog-post_674": [
    "초경량 3D",
    "무거운 앱 없이 입체 부품 깎기",
    "치수 기반 가벼운 도구로 소품과 출력용 부품을 빠르게 만드는 법",
    "band",
    50
  ],
  "blog-post_90": [
    "꼼수 차단",
    "파일 삭제 위장 막는 감사 안전장치",
    "명확한 완료 조건과 변경 파일 대조로 잘못된 통과 처리를 방지",
    "band",
    72
  ],
  "blog-post_897": [
    "분할 적재",
    "집 PC 메모리로 대형 무료 모델 구동",
    "단일 GPU 한도를 넘는 모델을 나눠 올려 무료 로컬로 돌리는 원리",
    "ratio",
    56
  ],
  "blog-post_08": [
    "자동 이어쓰기",
    "대화 요약 핸드오프와 미트 통역",
    "새 세션으로 넘겨도 맥락을 잃지 않고 실시간 통역 지연을 줄이는 법",
    "band",
    60
  ],
  "how-to-brief-ai-with-constraints-and-handoff-notes": [
    "3줄 질문법",
    "환경 · 에러 원문 · 기대 결과 명시",
    "모호한 질문 대신 딱 세 줄 메모로 정확한 코딩 답을 얻는 공식",
    "ratio",
    88
  ],
  "grayscale-value-check-and-tonemapping-trap": [
    "70 : 20 : 10",
    "바탕 · 중간 · 코어 명도 대비 법칙",
    "흑백 필터 하나로 화면 산만함과 시인성 문제를 1초에 찾는 법",
    "tri",
    100
  ],
  "local-comfyui-pipeline-tool-dependency-lessons": [
    "가상환경 분리",
    "Python · CUDA · 커스텀 노드 충돌 해결",
    "로컬 이미지 도구 설치 시 꼬이는 경로와 버전을 깔끔하게 정리",
    "band",
    54
  ],
  "synology-smb-git-dubious-ownership-multipc-workflow": [
    "책상 vs 창고",
    "PC SSD 작업과 NAS 보관 영역 분리",
    "네트워크 드라이브 Git 오류와 속도 저하를 구조적으로 끊는 법",
    "ratio",
    80
  ],
  "game-industry-salary-01-average-vs-median": [
    "1억 → 420만",
    "뉴스 공시 평균 vs 실제 월 실수령",
    "성과급·주식이 섞인 1억 기사 뒤에서 내 통장 숫자를 바로 읽는 법",
    "ratio",
    42
  ],
  "blog-post_957": [
    "3 · 2 · 1",
    "원본 3본 · 매체 2종 · 외부 1곳 백업",
    "양가 부모님 첫 링크 발송과 새벽 자동 암호화 백업 완결 기록",
    "ratio",
    96
  ],
  "blog-post_03": [
    "3가지 분업",
    "서브에이전트 · 워크플로우 · 예약",
    "노트북을 덮어도 새벽 리서치와 파일 정리를 마치는 자동화 구조",
    "band",
    76
  ],
  "google-flow-veo-retirement-omni-flash-ultra-credits-guide": [
    "크레딧 70%↓",
    "저해상도 프리뷰 루프로 비용 절약",
    "초기 풀 화질 반복을 줄이고 움직임 확정 후에만 업스케일하는 법",
    "ratio",
    30
  ],
  "threads-ai-analyst-briefing-06-3d-game-skills-aisi-kr-license": [
    "3일 / 한국제한",
    "웹 입체 마을 게임과 지역 제약 체크",
    "해외 선출시 화제 기능과 한국 계정에서 당장 되는 범위를 구분",
    "ratio",
    48
  ],
  "gemini-4-live-translate-tasks-december-guide": [
    "0.4초 통역",
    "말하자마자 반응하는 새 음성 모델",
    "실시간 지연이 줄어든 음성 대화·통역 기능을 작업실에 붙이는 법",
    "ratio",
    85
  ],
  "blog-post_287": [
    "암호 + noindex",
    "가족만 열고 검색엔진은 완전 차단",
    "링크 유출 걱정을 줄이는 초대 암호 게이트와 검색 비노출 설정",
    "ratio",
    92
  ],
  "why-game-mirrors-hide-player-reflections-tricks": [
    "2× 렌더링",
    "거울이 플레이어를 숨기는 눈속임",
    "전체 씬을 두 번 그리지 않고 SSR·큐브맵으로 반사를 맞추는 원리",
    "ratio",
    50
  ],
  "antigravity-v237-terms-clause6-december-update-guide": [
    "새 약관 확인",
    "계정 정지 걱정 줄인 12월 정책 변화",
    "비공식 우회와 허용된 공식 연동 범위를 1차 문서로 구분 정리",
    "band",
    64
  ],
  "blog-post_02": [
    "루머 검증",
    "무료 코딩 모델 · 6주 연기 사실 확인",
    "화제 소식과 실제 공식 일정을 교차 대조해 헛걸음을 줄이는 법",
    "band",
    58
  ],
  "blog-post_216": [
    "포트 충돌 0",
    "전용 Tunnel 컨테이너 분리 연결",
    "기존 NAS 서비스를 건드리지 않고 외부 HTTPS 주소만 안전 개방",
    "ratio",
    94
  ],
  "blog-post_526": [
    "50만 자 연결",
    "구글 노트북 원격 MCP 직접 인용",
    "내 자료를 통째로 연결해 헛소리 없이 근거 기반 답변을 얻는 법",
    "ratio",
    82
  ],
  "google-workspace-mcp-gwscli-tiers-2027-guide": [
    "권한 분리",
    "드라이브·메일 연결 시 바뀐 OAuth 규칙",
    "개인 계정과 기업 계정 차이를 알고 필요한 권한만 최소 부여하기",
    "band",
    66
  ],
  "blog-post_01": [
    "이름변경 · TLS",
    "리브랜딩 도구 경로와 암호 소문 검증",
    "설정 경로 변경 오류와 인터넷 보안 소문의 실제 사실을 구분 정리",
    "band",
    52
  ],
  "blog-post_586": [
    "413 에러 해결",
    "포트 숨김과 대용량 업로드 프록시",
    "복잡한 포트 번호를 깔끔한 HTTPS로 감추고 4K 영상을 올리는 법",
    "ratio",
    88
  ],
  "blogger-custom-domain-search-console-adsense-setup-guide": [
    "도메인 → 수익",
    "무료 블로그 주소·검색등록·광고 준비",
    "맞춤 도메인 연결부터 색인 수집·애드센스 심사까지 한 번에 정리",
    "band",
    62
  ],
  "gemini-antigravity-v236-floating-bar-cross-repo-korea-guide": [
    "미니 대화창",
    "화면 보며 바로 지시 · 폴더 자동 저장",
    "창 전환 없이 하단 대화창에서 바로 작업하고 결과를 저장하는 법",
    "band",
    56
  ],
  "threads-ai-analyst-briefing-03-free-local-video-editor-quota": [
    "무료 컷편집",
    "유료 구독 대신 연말 무료 편집 도구",
    "가벼운 영상 작업에 드는 월 고정비를 줄이는 무료 대안 비교",
    "band",
    54
  ],
  "blog-post_25": [
    "개월수 자동",
    "생일 기준 실시간 육아 타임라인",
    "어르신도 한눈에 볼 수 있게 아기 개월수를 자동 계산해 보여주기",
    "band",
    72
  ],
  "synology-family-web-album-day05-webp-thumbnail-optimization": [
    "10MB → 0.5초",
    "원본 보존 · WebP 경량 썸네일",
    "고화질 원본은 지키고 모바일 첫 화면 로딩만 획기적으로 단축",
    "ratio",
    12
  ],
  "blog-post_27": [
    "HEIC → 정방향",
    "EXIF 촬영일 복구 · 회전 꼬임 해결",
    "아이폰 사진이 눕고 날짜가 뒤바뀌는 문제를 자동 변환으로 해결",
    "ratio",
    84
  ],
  "threads-ai-analyst-briefing-02-claude-install-as-app-quota-ebsai": [
    "앱으로 저장",
    "대화창 코드를 로컬 도구로 꺼내 쓰기",
    "무료 AI 5종의 장단점을 나누고 만든 결과를 독립 앱으로 보관",
    "band",
    60
  ],
  "synology-family-web-album-day03-docker-container-basics": [
    "컨테이너 격리",
    "앱 1개 = 공간 1개 독립 실행",
    "본체 NAS OS를 오염시키지 않고 서버를 안전하게 띄우는 첫걸음",
    "ratio",
    78
  ],
  "threads-ai-analyst-briefing-01-skills-over-mcp-3d-agents": [
    "온디맨드 MCP",
    "필요한 설명서만 골라 불러오기",
    "도구 50개를 한꺼번에 넣어 느려지는 문제를 지연 로딩으로 해결",
    "ratio",
    36
  ],
  "synology-family-web-album-day02-folder-vault-design": [
    "폴더 분리",
    "프로그램 영역 vs 사진 원본 볼륨",
    "컨테이너를 지우거나 업데이트해도 가족 사진이 남는 설계 원칙",
    "ratio",
    90
  ],
  "gemini-google-ai-ultra-korea-vs-us-differences-guide-03": [
    "US vs KR 차이",
    "미국 영상 속 기능이 안 보이는 이유",
    "지역별 순차 출시와 한국 계정 제한을 먼저 확인하는 체크리스트",
    "band",
    48
  ],
  "gemini-antigravity-remote-control-iphone-android-home-screen-02": [
    "원격 지시",
    "외출 중 휴대폰으로 집 PC AI 제어",
    "책상을 떠나도 보안 터널로 작업을 시키고 완료 알림을 받는 법",
    "band",
    70
  ],
  "gemini-update-november-2026-tasks-neon-computer-use-guide-01": [
    "야간 자동",
    "수면 중 예약 실행 · 생각 깊이 조절",
    "작업 난이도에 맞춰 추론 깊이를 나눠 아침 브리핑을 받아보기",
    "ratio",
    74
  ],
  "google-ai-ultra-practical-guide-perks-and-model-routing-01": [
    "할당량 절약",
    "모델 라우팅으로 한국 혜택 알뜰 사용",
    "단순 작업은 경량 모델에 맡겨 요금제 한도 막힘을 예방하는 법",
    "ratio",
    68
  ],
  "blog-post_333": [
    "Error → 처방전",
    "아티스트가 바로 고치는 친절한 검사기",
    "에러 코드 대신 위치·해결 버튼·기준점 안내를 보여주는 툴 UX",
    "ratio",
    86
  ],
  "blog-post_410": [
    "1 드로우콜",
    "색깔 텍스처에 동작을 굽는 VAT",
    "뼈대 리깅 없이 수백 개 파편과 군중을 GPU로 가볍게 움직이기",
    "ratio",
    16
  ],
  "ta-aaa-3d-game-production-pipeline-01": [
    "회색 → 골드",
    "그레이박스에서 골드마스터까지 지도",
    "동선 검증부터 아트 결합·최적화까지 3D 게임 제작 전체 흐름",
    "band",
    64
  ],
  "ta-team-decision-rights-fx-env-cha-01": [
    "권한 위임",
    "되돌릴 수 있는 일과 공용 규칙 분리",
    "모든 결정을 팀장에게 묻다 멈추지 않게 의사결정 층위를 나누기",
    "ratio",
    78
  ],
  "ta-1percent-low-frame-pacing-thermal-01": [
    "60fps ≠ 쾌적",
    "평균 뒤에 숨은 하위 1% 프레임과 발열",
    "순간 끊김과 발열 저하를 잡아 실제 플레이 체감을 측정하는 법",
    "ratio",
    52
  ],
  "ta-lighting-static-movable-gi-basics-01": [
    "정적·혼합·동적",
    "Static · Stationary · Movable 조명",
    "그림자를 미리 구울지 실시간으로 비출지 성능과 퀄리티 균형 잡기",
    "band",
    70
  ],
  "ta-world-partition-hlod-fake-fps-01": [
    "원경 병합",
    "HLOD 대역과 가짜 프레임 구별법",
    "안 보이는 원경 부담을 줄여 넓은 월드를 쾌적하게 유지하는 원리",
    "ratio",
    60
  ],
  "ta-skin-shader-subsurface-scattering-01": [
    "피부 속 산란",
    "플라스틱 얼굴을 바꾸는 SSS 원리",
    "손가락을 손전등에 비춘 붉은 투과광으로 생동감 있는 피부 만들기",
    "band",
    66
  ],
  "synology-family-web-album-day01-why-build": [
    "원본 영구보존",
    "단톡방 대신 링크 하나로 여는 가족관",
    "만료·화질 저하·광고 없이 부모님이 바로 여는 사진관 구축 동기",
    "ratio",
    90
  ],
  "blog-post_24": [
    "3D → 픽셀",
    "두부와 요리 레시피로 이해하는 셰이더",
    "모델·텍스처·셰이더 역할을 일상 비유로 3분 만에 정리한 입문서",
    "band",
    76
  ],
  "blog-post_712": [
    "수치 ↔ 룩",
    "TA의 언어에서 AD의 언어로 확장",
    "프레임 숫자 너머 실루엣·톤·전투 가독성으로 팀을 조율하는 시선",
    "band",
    74
  ],
  "blog-post_23": [
    "1클릭 런처",
    "플러그인 자동 동기 · 오류 수집 경험",
    "아티스트가 설치 스트레스 없이 최신 툴로 바로 작업하게 만드는 법",
    "ratio",
    82
  ],
  "blog-post": [
    "방화벽 터널",
    "LG U+ 공유기 포트포워딩 우회 기록",
    "새벽 두 시에 막혔던 외부 접속을 안전한 내부 터널로 뚫은 과정",
    "ratio",
    80
  ]
};

  function hasCat(post, cat) {
    return Array.isArray(post && post.cats) && post.cats.indexOf(cat) !== -1;
  }

  function themeBand(post) {
    if (hasCat(post, 'Game-Salary')) return 'salary';
    if (hasCat(post, 'Family-Album')) return 'album';
    if (post && post.pillar === 'graphics') return 'graphics';
    if (post && post.pillar === 'ai') return 'ai';
    return 'pipeline';
  }

  function deriveFallbackMetric(post) {
    var rawTitle = String((post && post.title) || '');
    var title = rawTitle.replace(/^\[([^\]]+)\]\s*/, '').replace(/^\[+/, '').trim() || rawTitle.replace(/^\[+|\]+$/g, '').trim();
    var tag = String((post && post.seriesTag) || '');
    var mNum = tag.match(/Day\s*(\d+)/i) || tag.match(/#\s*(\d+)/);
    var lead = title.split(/[,:·?!]/)[0].trim();
    if (lead.length > 0 && lead.length <= 12) return lead;
    var words = lead.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      var two = words[0] + ' ' + words[1];
      if (two.length <= 12) return two;
    }
    if (mNum) {
      if (hasCat(post, 'Game-Salary')) return '연봉 일기 #' + mNum[1];
      if (hasCat(post, 'Family-Album')) return '앨범 Day ' + mNum[1];
      if (hasCat(post, 'Gemini-Ultra')) return '제미나이 #' + mNum[1];
      if (hasCat(post, 'AI-Analyst')) return 'AI 브리핑 #' + mNum[1];
      if (hasCat(post, 'AI-Manga-Book')) return '만화 교과서 #' + mNum[1];
    }
    return title.slice(0, 11) + (title.length > 11 ? '…' : '');
  }

  function deriveFallbackSub(post) {
    var title = String((post && post.title) || '');
    var tail = title.split(/[,:·?!]/).slice(1).join(' ').trim();
    if (tail) return tail.slice(0, 26) + (tail.length > 26 ? '…' : '');
    if (hasCat(post, 'Gemini-Ultra')) return 'Google 공식 업데이트 실전 노트';
    if (hasCat(post, 'AI-Analyst')) return '1차 공식 출처 교차 검증 브리핑';
    if (hasCat(post, 'Game-Salary')) return '공시·고용24·판례 기반 보상 분석';
    if (hasCat(post, 'Family-Album')) return '시놀로지 가족 웹 앨범 제작기';
    if (hasCat(post, 'AI-Manga-Book')) return '4컷 만화로 배우는 AI 핵심 원리';
    if (post && post.pillar === 'graphics') return '원리와 비유로 이해하는 게임 그래픽';
    return '현업 TA 파이프라인 · 자동화 노트';
  }

  function getKeynoteSpec(post) {
    var slug = extractSlug(post && post.href);
    var band = themeBand(post);
    var raw = SLUG_KEYNOTE_SPECS[slug];
    if (raw) {
      return { metric: raw[0], sub: raw[1], takeaway: raw[2], barStyle: raw[3] || 'band', barPct: raw[4] || 60, band: band };
    }
    var ex = String((post && post.excerpt) || '').replace(/\s+/g, ' ').trim();
    return {
      metric: deriveFallbackMetric(post),
      sub: deriveFallbackSub(post),
      takeaway: ex.length > 68 ? ex.slice(0, 68) + '…' : ex,
      barStyle: 'band',
      barPct: 62,
      band: band
    };
  }

  function renderSpecBar(spec) {
    if (spec.barStyle === 'kelvin') {
      return '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill kn-bar-kelvin"></span></div>';
    }
    if (spec.barStyle === 'tri') {
      return '<div class="kn-card__bar kn-bar-tri" aria-hidden="true"><i style="width:70%"></i><i style="width:20%"></i><i style="width:10%"></i></div>';
    }
    if (spec.barStyle === 'ratio') {
      return '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill" style="width:' + Math.max(8, Math.min(100, spec.barPct)) + '%"></span></div>';
    }
    return '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill kn-bar-soft" style="width:' + Math.max(24, Math.min(92, spec.barPct)) + '%"></span></div>';
  }

  function renderKeynoteCard(post, badgeText, numLabel) {
    var spec = getKeynoteSpec(post);
    var band = spec.band;
    var meta = (post.readMin || 4) + '분 · ' + (post.md || (post.date || '').slice(5));
    return '<a class="kn-card" href="' + esc(post.href || '#') + '" data-band="' + band + '">' +
      '<div class="kn-card__top">' +
        '<span class="kn-card__badge"><i class="kn-card__dot" aria-hidden="true"></i>' + esc(numLabel ? (numLabel + ' · ' + badgeText) : badgeText) + '</span>' +
        '<span class="kn-card__meta">' + esc(meta) + '</span>' +
      '</div>' +
      '<div class="kn-card__hero">' +
        '<div class="kn-card__metric">' + esc(spec.metric) + '</div>' +
        '<div class="kn-card__sub">' + esc(spec.sub) + '</div>' +
        renderSpecBar(spec) +
      '</div>' +
      '<div class="kn-card__foot">' +
        '<h3 class="kn-card__title">' + esc(post.title) + '</h3>' +
        '<p class="kn-card__takeaway">' + esc(spec.takeaway) + '</p>' +
      '</div>' +
    '</a>';
  }

  function renderKeynoteCover(post) {
    var spec = getKeynoteSpec(post);
    return '<div class="kn-cover" data-band="' + spec.band + '">' +
      '<div class="kn-card__metric">' + esc(spec.metric) + '</div>' +
      '<div class="kn-card__sub">' + esc(spec.sub) + '</div>' +
      renderSpecBar(spec) +
    '</div>';
  }

  function renderToolSpec(kind) {
    if (kind === 'arcade') {
      return '<div class="play-card__spec" data-band="graphics">' +
        '<span class="play-card__num">16유형 · 30단계</span>' +
        '<span class="play-card__cap">가구 선택으로 완성하는 3D 작업실</span>' +
        '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill" style="width:76%"></span></div>' +
      '</div>';
    }
    return '<div class="play-card__spec" data-band="salary">' +
      '<span class="play-card__num">4.75% · 실효 시급</span>' +
      '<span class="play-card__cap">2026 4대보험 · 복지 과세 · 포괄임금</span>' +
      '<div class="kn-card__bar" aria-hidden="true"><span class="kn-bar-fill" style="width:62%"></span></div>' +
    '</div>';
  }

  global.TAV_KEYNOTE = {
    esc: esc,
    pad2: pad2,
    tagKo: tagKo,
    extractSlug: extractSlug,
    themeBand: themeBand,
    getKeynoteSpec: getKeynoteSpec,
    renderKeynoteCard: renderKeynoteCard,
    renderKeynoteCover: renderKeynoteCover,
    renderToolSpec: renderToolSpec,
    count: Object.keys(SLUG_KEYNOTE_SPECS).length
  };
})(window);

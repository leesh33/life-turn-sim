// 🎨 시작 화면 4화면(홈 · 목표 · 나이·시나리오 · 캐릭터) 회귀 검사 (2026-12-04)
//   node test/step-ui.js
//   · index.html 이 네 화면과 각 화면의 필수 요소를 모두 갖는가
//   · 예전 한 화면 몰아넣기 마크업(3초 가이드·가로 스크롤 칩)이 남아 있지 않은가
//   · app.js 의 화면 전환(START_PANES·showStartStep·뒤로/다음)이 여섯 버튼을 다 잇는가
//   · 목표 5장 + 자유/랜덤, 시나리오 4장, 나이 7장을 그리는가
//   · 각 화면이 스크롤 없이 들어오게 CSS 가 머리·본문·발을 나눴는가
const fs = require('fs');
const path = require('path');
const { load } = require('../tools/lib-load');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const results = [];
let fails = 0;
function check(name, ok, detail) {
  results.push((ok ? 'PASS' : 'FAIL') + ' · ' + name + (detail === undefined ? '' : ' — ' + detail));
  if (!ok) fails++;
}

const HTML = read('index.html');
const APP = read('assets/app.js');
const CSS = read('assets/styles.css');
const { Life } = load(path.join(ROOT, 'assets'));

const startHtml = (() => {
  const s = HTML.indexOf('<section id="screen-start"');
  const e = HTML.indexOf('<section id="screen-play"');
  return s >= 0 && e > s ? HTML.slice(s, e) : '';
})();
const startText = startHtml.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');

/* ═════════ ① 네 화면 ═════════ */
check('시작 화면 섹션이 있다', !!startHtml);
const panes = (startHtml.match(/data-pane="([a-z]+)"/g) || []).map((m) => m.split('"')[1]);
check('화면은 4개 — home·goal·start·who', panes.length === 4 && panes.join(',') === 'home,goal,start,who', panes.join(','));
check('홈만 처음에 active', /<div class="start-pane active" data-pane="home">/.test(startHtml) &&
  !/class="start-pane active" data-pane="(goal|start|who)"/.test(startHtml));

check('1단계 진행 표시 1 / 3', /<span class="step-count"><b>1<\/b> \/ 3<\/span>/.test(startHtml));
check('2단계 진행 표시 2 / 3', /<span class="step-count"><b>2<\/b> \/ 3<\/span>/.test(startHtml));
check('3단계 진행 표시 3 / 3', /<span class="step-count"><b>3<\/b> \/ 3<\/span>/.test(startHtml));
check('세 단계 모두 ← 뒤로', (startHtml.match(/class="step-back"/g) || []).length === 3);
check('세 단계 모두 진행 막대(w1·w2·w3)', /step-track w1/.test(startHtml) && /step-track w2/.test(startHtml) && /step-track w3/.test(startHtml));

/* ═════════ ② 각 화면의 필수 요소 ═════════ */
const NEED = [
  'resumeCard', 'resumeName', 'resumeMeta', 'newStartBtn',
  'titleBtnStart', 'hallBtnStart', 'hallLabelStart', 'fbBtnStart', 'syncRow',
  'goalRow', 'goalExtraRow', 'step1Back', 'step1Next',
  'ageGrid', 'scenarioRow', 'step2Back', 'step2Next',
  'nameInput', 'genderChips', 'modeRow', 'legacyRow', 'whoSummary',
  'step3Back', 'startBtn'
];
const missing = NEED.filter((id) => !new RegExp('id="' + id + '"').test(startHtml));
check('시작 화면 필수 id 24개가 모두 있다', missing.length === 0, missing.join(',') || 'ok');

check('홈 — 메인 문구 두 줄', /한 달에 한 번,/.test(startText) && /class="ht-line">내 선택이 새로운 인생이 된다\./.test(startHtml));
check('홈 — 옛 메인 문구·소개 문구 없음', !/그게 80년이 됩니다/.test(startText) && !/봄에 태어나 겨울에 앉기까지/.test(startText) && !/home-lede/.test(startHtml));
check('홈 — 도감·전당·제보 타일 3개', (startHtml.match(/class="home-tile\b/g) || []).length === 3);
check('홈 — 개인정보처리방침·이용약관', /privacy\.html/.test(startHtml) && /terms\.html/.test(startHtml));
check('홈 — 이어하기는 저장본이 있을 때만(hidden)', /id="resumeCard" hidden/.test(startHtml));
check('홈 — 새로 시작하기 버튼', /id="newStartBtn"[\s\S]{0,400}?새로 시작하기/.test(startHtml));
/* 2026-12-04 시안 3 — 계절 파노라마 홈 */
check('홈 — 4계절 파노라마 배너', ['p-spring', 'p-summer', 'p-autumn', 'p-winter'].every((c) => startHtml.includes('season-panel ' + c)));
check('홈 — 계절 이름·나이 4쌍', ['봄', '여름', '가을', '겨울'].every((s) => new RegExp('<b>' + s + '</b>').test(startHtml)) &&
  ['5세', '20세', '45세', '75세'].every((s) => startHtml.includes('<span>' + s + '</span>')));
check('홈 — 상단 뱃지 인생 한 턴 · 80년', /80년 · 한 달에 한 칸/.test(startHtml) && /class="season-chip"/.test(startHtml));
check('홈 — 카드형 버튼·이어하기 진행률', /class="hev primary home-resume"/.test(startHtml) && /id="resumeProgFill"/.test(startHtml));

check('1단계 — 목표·자유/랜덤 자리', /id="goalRow"/.test(startHtml) && /id="goalExtraRow"/.test(startHtml));
check('1단계 — 다음 →', /id="step1Next"[^>]*>다음 →</.test(startHtml));
check('2단계 — 나이·시나리오', /id="ageGrid"/.test(startHtml) && /id="scenarioRow"/.test(startHtml));
check('2단계 — 다음 →', /id="step2Next"[^>]*>다음 →</.test(startHtml));
check('3단계 — 이름·성별·속도', /id="nameInput"/.test(startHtml) && /id="genderChips"/.test(startHtml) && /id="modeRow"/.test(startHtml));
check('3단계 — 인생 시작하기', /id="startBtn"[^>]*>인생 시작하기</.test(startHtml));
check('3단계 — 앞 선택 확인 카드', /id="whoSummary"/.test(startHtml));

/* ═════════ ③ 예전 한 화면 마크업이 남아 있지 않다 ═════════ */
check('3초 가이드(guide-card) 없음', !/guide-card/.test(startHtml));
check('가로 스크롤 목표 칩(goal-chip) 없음', !/goal-chip/.test(startHtml));
check('가로 스크롤 시나리오 칩(scenario-chip) 없음', !/scenario-chip/.test(startHtml));
check('한 덩이 시작 폼(start-form) 없음', !/class="start-form"/.test(startHtml));
check('옛 시작 버튼 발(start-foot) 없음', !/class="start-foot"/.test(startHtml));

/* ═════════ ④ app.js 화면 전환 ═════════ */
check("화면 목록 START_PANES = ['home','goal','start','who']",
  /var START_PANES = \['home', 'goal', 'start', 'who'\];/.test(APP));
check('showStartStep 정의', /function showStartStep\(n, opts\)/.test(APP));
check('6개 버튼이 화면을 잇는다', /newStartBtn: 1, step1Back: 0, step1Next: 2, step2Back: 1, step2Next: 3, step3Back: 2/.test(APP));
check('시작 화면으로 돌아오면 홈부터', /if \(n === 'start' && n === name\) showStartStep\(0\);/.test(APP));
check('홈 → 1단계는 새로 시작하기', /\$\('newStartBtn'\)|newStartBtn/.test(APP) && /showStartStep\(nav\[id\]/.test(APP));
check('단계를 옮길 때 이름 입력 키보드를 닫는다', /blur: true/.test(APP) && /activeElement\.blur/.test(APP));
check('저장본이 없으면 새로 시작하기가 주 버튼', /classList\.toggle\('primary', !saved\)/.test(APP));

/* ═════════ ⑤ 그리는 내용 ═════════ */
check('엔진 목표는 5개', Life.GOALS.length === 5, Life.GOALS.map((g) => g.id).join(','));
check('목표 카드는 5장 + 자유/랜덤', /Life\.GOALS\.map/.test(APP) && /function goalFreeList\(\)/.test(APP) &&
  /goalExtraRow/.test(APP));
check('목표 카드에 조건(how)이 들어간다', /goc-how/.test(APP) && /esc\(g\.how\)/.test(APP));
check('시작 나이는 7개', Life.START_AGES.length === 7, Life.START_AGES.map((a) => a.age).join(','));
check('출발 시나리오는 4개', Life.SCENARIOS.length === 4, Life.SCENARIOS.map((s) => s.id).join(','));
check('시나리오 카드는 짧은 이름 + 안내', /scenario-card/.test(APP) && /scc-body/.test(APP));
check('진행 속도 2개', Life.MODES.length === 2, Life.MODES.map((m) => m.id).join(','));
check('이어하기 한 줄에 목표·진행률', /function resumeLine\(saved\)/.test(APP) && /Life\.goalProgress\(saved\)/.test(APP));
check('이어하기 한 줄에 나이·선택 수', /Math\.min\(saved\.age, Life\.END_AGE\) \+ '세'/.test(APP) && /개의 선택/.test(APP));
check('3단계 확인 카드 — 목표·시작·출발', /이번 생의 목표/.test(APP) && /'👶', '시작'/.test(APP) && /'🏠', '출발'/.test(APP));

/* ═════════ ⑥ CSS — 네 화면이 한 화면에 ═════════ */
check('.start-pane 은 화면을 꽉 채우는 층', /\.start-pane \{[^}]*position: absolute;[^}]*inset: 0;/.test(CSS));
check('.start-pane.active 만 보인다', /\.start-pane\.active \{ display: flex; \}/.test(CSS));
check('본문은 남는 높이를 쓰고 넘칠 때만 스크롤', /\.step-body \{[^}]*flex: 1;[^}]*min-height: 0;[^}]*overflow-y: auto;/.test(CSS));
check('발 버튼은 본문 밖에 고정', /\.step-foot \{[^}]*flex: 0 0 auto;/.test(CSS));
check('목표 카드·시나리오 카드·확인 카드 스타일', /\.goal-card \{/.test(CSS) && /\.scenario-card \{/.test(CSS) && /\.who-summary \{/.test(CSS));
check('짧은 화면 압축(720·640)', /@media \(max-height: 720px\)/.test(CSS) && /@media \(max-height: 640px\)/.test(CSS));
check('홈 배너는 남는 높이를 먹고 카드·타일은 고정', /\.season-banner \{[^}]*flex: 1 1 auto;/.test(CSS) && /\.home-main \.hev \{ height: 106px; \}/.test(CSS));
check('홈 — 계절 꽃잎·단풍·눈·빛 애니메이션', /\.fx\.petal/.test(CSS) && /\.fx\.leaf/.test(CSS) && /\.fx\.snow/.test(CSS) &&
  /\@keyframes season-fall/.test(CSS) && /\@keyframes season-glow/.test(CSS));
check('홈 — prefers-reduced-motion 이면 정지', /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.season-banner \.fx \{ display: none; \}/.test(CSS) &&
  /\.season-walker \.sw-bob,\s*\.fx-sun,\s*\.fx-warm \{ animation: none !important; \}/.test(CSS));
check('이름·성별 칸 16px (아이폰 확대 방지)', /\.field input \{[^}]*font-size: 16px;/.test(CSS));

/* ═════════ 결과 ═════════ */
const shown = results.join('\n');
console.log(shown);
console.log(fails ? `\n실패: ${fails} 건` : `\n시작 화면 4화면 검사: ${results.length} 항목 · 전체 통과`);
if (fails) process.exitCode = 1;

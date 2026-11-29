// 1.0.1 — 인생 한 턴 보상형 광고 · 앱 평점 다리
//  · iOS 1.0.1+ (window.__LIFETURN_NATIVE__.rewardedAd) 에서만 진짜 광고로 되돌리기·다시뽑기·긴급 회복을 연다
//  · 웹·1.0.0 앱은 지금 그대로(광고 없이 바로 적용 · 프로토타입 스위치는 기본 꺼짐)
//  · 광고를 끝까지 본(EARNED_REWARD) 경우에만 보상을 적용한다
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const results = [];
const check = (name, cond, extra) => results.push(`${cond ? 'PASS' : 'FAIL'} · ${name}${extra ? ' — ' + extra : ''}`);

const ADS = read('assets/ads.js');
const APP = read('assets/app.js');
const SYNC = read('assets/sync.js');
const HTML = read('index.html');

/* ═════════ ① ads.js — 앱 다리 ═════════ */
check('ads.js — 앱 다리는 __LIFETURN_NATIVE__.rewardedAd', /__LIFETURN_NATIVE__/.test(ADS) && /n\.rewardedAd/.test(ADS));
check('ads.js — 앱에 requestId·rewardKey 를 보낸다',
  /type: 'showRewardedAd', requestId: requestId, rewardKey: reason/.test(ADS));
check('ads.js — 결과 자리(window.__LIFETURN_AD_RESULT__)를 연다', /__LIFETURN_AD_RESULT__/.test(ADS));
check('ads.js — EARNED_REWARD 에서만 보상', /status === 'EARNED_REWARD'[\s\S]{0,120}onReward/.test(ADS));
check('ads.js — 닫힘·실패는 안내만', /CLOSED'[\s\S]{0,120}광고를 끝까지 봐야 보상을 받을 수 있어요/.test(ADS));
check('ads.js — 90초 안에 결과가 없으면 실패로 본다', /NATIVE_TIMEOUT = 90000/.test(ADS) && /clearTimeout/.test(ADS));
check('ads.js — 앱 평점은 기기당 한 번(storeReview)', /REVIEW_KEY = 'lifeTurnSim\.reviewAsked'/.test(ADS) && /n\.storeReview/.test(ADS));
check('ads.js — 웹 프로토타입 모달은 그대로 남아 있다', /function open\(reason\)/.test(ADS) && /startCountdown\(\)/.test(ADS));

/* ── 실제 동작: 앱 광고 요청 → CLOSED 는 보상 없음 · EARNED_REWARD 는 보상 ── */
function loadAds(nativeInfo) {
  const posted = [];
  const notices = [];
  const store = {};
  const g = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    ReactNativeWebView: { postMessage: (s) => posted.push(JSON.parse(s)) },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    __LIFETURN_NATIVE__: nativeInfo,
    LifeApp: { adNotice: (m) => notices.push(m) }
  };
  g.window = g;
  vm.createContext(g);
  vm.runInContext(ADS, g, { filename: 'ads.js' });
  return { g, posted, notices, store };
}

const { g, posted, notices, store } = loadAds({ shell: 'ios', rewardedAd: true, storeReview: true });
const got = [];
g.showRewardedAd('undo', (reason) => got.push(reason));
check('앱 광고 요청 한 건', posted.length === 1 && posted[0].type === 'showRewardedAd' && posted[0].rewardKey === 'undo' && !!posted[0].requestId);
g.__LIFETURN_AD_RESULT__(posted[0].requestId, 'CLOSED');
check('보상 없이 닫힘 — 적용 안 함 · 안내', got.length === 0 && notices.some((m) => /끝까지 봐야/.test(m)));

g.showRewardedAd('reroll', (reason) => got.push(reason));
g.__LIFETURN_AD_RESULT__(posted[1].requestId, 'EARNED_REWARD');
check('끝까지 봄 — 한 번만 보상', got.length === 1 && got[0] === 'reroll');
g.__LIFETURN_AD_RESULT__(posted[1].requestId, 'EARNED_REWARD');
check('같은 요청에 두 번 보상하지 않는다', got.length === 1);

check('앱 평점 — 첫 요청은 보내고 저장', g.requestAppReview() === true && store['lifeTurnSim.reviewAsked'] === '1');
check('앱 평점 — 두 번째부터는 보내지 않는다', g.requestAppReview() === false);

const web = loadAds(undefined);
check('웹 — 앱 평점을 보내지 않는다', web.g.requestAppReview() === false && web.posted.length === 0);

/* ═════════ ② sync.js — 앱이 부르는 LifeNative 다리 ═════════ */
check('sync.js — LifeNative.onRewardedAdResult → __LIFETURN_AD_RESULT__',
  /onRewardedAdResult: function \(requestId, status\)/.test(SYNC) && /__LIFETURN_AD_RESULT__/.test(SYNC));

/* ═════════ ③ app.js — 스위치 · 기존 버튼 결선 ═════════ */
check('app.js — 앱(1.0.1)에서는 보상 광고를 켠다', /function adsOn\(\)[\s\S]{0,260}__LIFETURN_NATIVE__[\s\S]{0,80}n\.rewardedAd/.test(APP));
check('app.js — 배너는 프로토타입에서만', /function prototypeAds\(\)/.test(APP) && /if \(!prototypeAds\(\)\) \{\s*zone\.hidden = true;/.test(APP));
check('app.js — 되돌리기·다시뽑기·긴급 회복은 showRewardedAd 로', /if \(!adsOn\(\)\) \{ applyReward\(kind\); return; \}/.test(APP) && /window\.showRewardedAd\(kind, applyReward\)/.test(APP));
check('app.js — 광고 실패·중단 안내는 토스트', /adNotice: function \(msg\) \{ toast\(msg\); \}/.test(APP));
check('app.js — 목표 달성(성인 이후)에 앱 평점 한 번', /maybeAskReview\(\);\s*\n\s*return got;/.test(APP) && /state\.age < 20/.test(APP));
check('index.html — 하단 보상 버튼 3개는 그대로', /id="rewardUndo"/.test(HTML) && /id="rewardReroll"/.test(HTML) && /id="rewardHeal"/.test(HTML));

/* ═════════ ④ app-ads.txt ═════════ */
const appAds = read('app-ads.txt');
check('app-ads.txt — 구글 발행자 ID 한 줄', /^google\.com, pub-1842356287298197, DIRECT, f08c47fec0942fa0$/m.test(appAds));

const fail = results.filter((r) => r.startsWith('FAIL'));
console.log(results.join('\n'));
console.log(`\nads 검사: ${results.length - fail.length} / ${results.length} 통과`);
process.exit(fail.length ? 1 : 0);

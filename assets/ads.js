/* ─────────────────────────────────────────────
   ads.js — 보상형 광고(되돌리기 · 다시뽑기 · 긴급 회복) 훅
   ─────────────────────────────────────────────
   두 갈래로 동작한다.

   ① iOS 앱 1.0.1+ (window.__LIFETURN_NATIVE__.rewardedAd === true)
      → 앱에 AdMob 보상형 광고를 요청한다.
        postMessage { type: 'showRewardedAd', requestId, rewardKey }
        결과는 앱이 window.LifeNative.onRewardedAdResult(requestId, status) 로 돌려준다
        (sync.js 가 window.__LIFETURN_AD_RESULT__ 로 넘겨 준다).
        status: EARNED_REWARD(끝까지 봄) · CLOSED(보상 없이 닫힘) · ERROR(못 띄움)
      → EARNED_REWARD 일 때만 보상을 준다. 실패·중단은 안내만 하고 아무것도 바꾸지 않는다.

      앱 평점도 여기서 요청한다 — window.requestAppReview()
      (window.__LIFETURN_NATIVE__.storeReview === true 일 때, 기기당 한 번).

   ② 웹 브라우저 / 1.0.0 앱 (다리 없음)
      → 지금과 똑같다. config.js 의 SHOW_ADS_PROTOTYPE 가 켜져 있을 때만
        3초 카운트다운 모달로 '광고 시청'을 흉내낸다(기본값 꺼짐 — App Store 심사 2.1).
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  var COUNTDOWN = 3;           // 프로토타입 광고 길이(초)
  var NATIVE_TIMEOUT = 90000;  // 앱 광고가 이 시간 안에 끝나지 않으면 실패로 본다
  var REVIEW_KEY = 'lifeTurnSim.reviewAsked';
  var TITLES = {
    undo: { icon: '⏪', name: '타임머신', desc: '직전 선택을 되돌립니다' },
    reroll: { icon: '🎲', name: '히든 찬스', desc: '지금 사건을 다른 사건으로 바꿉니다' },
    heal: { icon: '💊', name: '긴급 회복', desc: '체력·멘탈을 회복합니다' }
  };

  var stats = { requested: 0, completed: 0, skipped: 0 };

  var els = null;
  var tickTimer = null;
  var pending = null;      // { reason, onReward }  — 프로토타입 모달
  var closeTimer = null;
  var nativePending = {};  // requestId → { reason, onReward, timer }  — 앱 광고
  var nativeSeq = 0;

  function $(id) { return document.getElementById(id); }

  /* ── 앱 다리 ── */
  function nativeInfo() {
    var n = global.__LIFETURN_NATIVE__;
    return (n && n.rewardedAd) ? n : null;
  }
  function nativePost(msg) {
    try {
      if (global.ReactNativeWebView && typeof global.ReactNativeWebView.postMessage === 'function') {
        global.ReactNativeWebView.postMessage(JSON.stringify(msg));
        return true;
      }
    } catch (e) { /* 다리가 없으면 웹 방식으로 */ }
    return false;
  }
  function adNotice(msg) {
    if (global.LifeApp && typeof global.LifeApp.adNotice === 'function') global.LifeApp.adNotice(msg);
  }

  /* 앱 평점 — 기기당 한 번만 요청한다. iOS 가 정한 때에만 창이 뜬다(Apple 정책). */
  function requestAppReview() {
    var n = global.__LIFETURN_NATIVE__;
    if (!n || !n.storeReview) return false;
    try {
      if (global.localStorage.getItem(REVIEW_KEY) === '1') return false;
      global.localStorage.setItem(REVIEW_KEY, '1');
    } catch (e) { /* 저장 못 해도 한 번은 보낸다 */ }
    return nativePost({ type: 'requestReview' });
  }

  /* 앱이 광고 결과를 돌려주는 자리 — sync.js 의 LifeNative.onRewardedAdResult 가 부른다 */
  function onAdResult(requestId, status) {
    var p = nativePending[requestId];
    if (!p) return 'ok';
    delete nativePending[requestId];
    if (p.timer) { clearTimeout(p.timer); p.timer = null; }
    if (status === 'EARNED_REWARD') {
      stats.completed += 1;
      if (typeof p.onReward === 'function') p.onReward(p.reason);
    } else {
      stats.skipped += 1;
      adNotice(status === 'CLOSED'
        ? '광고를 끝까지 봐야 보상을 받을 수 있어요'
        : '광고를 불러오지 못했어요 · 잠시 뒤 다시 시도해 주세요');
    }
    return 'ok';
  }

  function showNativeAd(reason, onReward) {
    var requestId = 'life-ad-' + Date.now().toString(36) + '-' + (++nativeSeq);
    nativePending[requestId] = {
      reason: reason,
      onReward: onReward,
      timer: setTimeout(function () {
        if (!nativePending[requestId]) return;
        delete nativePending[requestId];
        stats.skipped += 1;
        adNotice('광고가 끝나지 않았어요 · 잠시 뒤 다시 시도해 주세요');
      }, NATIVE_TIMEOUT)
    };
    if (!nativePost({ type: 'showRewardedAd', requestId: requestId, rewardKey: reason })) {
      var p = nativePending[requestId];
      delete nativePending[requestId];
      if (p && p.timer) clearTimeout(p.timer);
      stats.skipped += 1;
      adNotice('광고를 불러오지 못했어요 · 잠시 뒤 다시 시도해 주세요');
    }
  }

  /* ── 프로토타입 모달(웹) ── */
  function build() {
    if (els) return els;
    els = {
      wrap: $('adModal'),
      body: $('adModalBody'),
      title: $('adTitle'),
      desc: $('adDesc'),
      icon: $('adIcon'),
      clock: $('adClock'),
      status: $('adStatus'),
      fill: $('adFill'),
      claim: $('adClaim'),
      close: $('adClose')
    };
    els.claim.addEventListener('click', claim);
    els.close.addEventListener('click', cancel);
    return els;
  }

  function open(reason) {
    var e = build();
    var meta = TITLES[reason] || { icon: '📺', name: '보상형 광고', desc: '보상을 받습니다' };
    e.icon.textContent = meta.icon;
    e.title.textContent = meta.name;
    e.desc.textContent = meta.desc;
    e.status.textContent = '보상형 광고 시청 중… (프로토타입 체험)';
    e.clock.textContent = String(COUNTDOWN);
    e.fill.style.width = '0%';
    e.claim.disabled = true;
    e.claim.textContent = '보상 받기';
    e.wrap.hidden = false;
    e.wrap.setAttribute('aria-hidden', 'false');
  }

  function close() {
    var e = build();
    e.wrap.hidden = true;
    e.wrap.setAttribute('aria-hidden', 'true');
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    pending = null;
  }

  function startCountdown() {
    var e = build();
    var left = COUNTDOWN * 10; // 0.1초 단위
    var total = left;
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(function () {
      left -= 1;
      var remainSec = Math.ceil(left / 10);
      e.clock.textContent = String(Math.max(0, remainSec));
      e.fill.style.width = (100 - (left / total) * 100).toFixed(1) + '%';
      if (left <= 0) {
        clearInterval(tickTimer);
        tickTimer = null;
        e.clock.textContent = '✓';
        e.status.textContent = '광고 시청 완료 · 보상을 받을 수 있습니다';
        e.claim.disabled = false;
        e.claim.focus();
      }
    }, 100);
  }

  function claim() {
    var e = build();
    if (e.claim.disabled) return;
    var job = pending;
    stats.completed += 1;
    e.claim.disabled = true;
    e.status.textContent = '보상이 적용되었습니다';
    close();
    if (job && typeof job.onReward === 'function') job.onReward(job.reason);
  }

  function cancel() {
    stats.skipped += 1;
    close();
    if (global.Life && global.Life.__onAdSkipped) global.Life.__onAdSkipped();
  }

  /**
   * 보상형 광고를 재생하고, 시청을 마쳤을 때 onReward(reason)를 부른다.
   * iOS 1.0.1+ 앱에서는 AdMob 광고, 웹에서는(스위치를 켰을 때만) 프로토타입 모달.
   * @param {'undo'|'reroll'|'heal'} reason
   * @param {(reason:string)=>void} onReward
   */
  function showRewardedAd(reason, onReward) {
    stats.requested += 1;
    // ① 앱 — 진짜 보상형 광고
    if (nativeInfo()) { showNativeAd(reason, onReward); return; }
    // ② 웹 — 프로토타입 모달(기본 꺼짐)
    pending = { reason: reason, onReward: onReward };
    open(reason);
    startCountdown();
  }

  global.showRewardedAd = showRewardedAd;
  global.requestAppReview = requestAppReview;
  global.__LIFETURN_AD_RESULT__ = onAdResult;
  global.adStats = stats;
  global.__adPrototype = { open: open, close: close, claim: claim, COUNTDOWN: COUNTDOWN };
})(window);

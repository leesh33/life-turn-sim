/* ── 안드로이드 앱 WebView 판별 — 상단 상태바 여백 (2026-12-03 제보) ──
   안드로이드 앱은 화면을 상태바 밑까지 그리는(엣지투엣지) WebView 안에서 웹을 띄운다.
   이때 env(safe-area-inset-top) 이 0px 로 계산되는 기기가 많아 상단 버튼 줄이
   상태바(SKT 11:29 · 배터리)와 겹쳐 보였다.
   앱 WebView 로 확인될 때만 html 에 `android-webview` 클래스를 붙이고,
   CSS 가 상태바 높이만큼(--safe-t)을 직접 확보한다.
   일반 모바일 브라우저(크롬·사파리·삼성 인터넷)와 iOS 앱에는 붙지 않아 여백이 늘지 않는다.

   신호 두 가지
     ① 앱이 넣어 주는 window.__LIFETURN_NATIVE__.platform === 'android'  — 가장 확실
     ② UA 의 '; wv)' — 앱 WebView 의 표준 표식. 브리지가 늦게 들어와도 첫 화면부터 적용된다.
   앱은 1.0.2 부터 실제 상태바 높이를 --native-safe-top 에 넣어 준다(더 정확). */
(function () {
  var doc = document.documentElement;

  function detect() {
    var n = window.__LIFETURN_NATIVE__;
    if (n && n.platform === 'android') return true;
    var ua = navigator.userAgent || '';
    return /Android/.test(ua) && /;\s*wv\)/.test(ua);
  }

  function apply() {
    if (!doc.classList.contains('android-webview') && detect()) {
      doc.classList.add('android-webview');
    }
    return doc.classList.contains('android-webview');
  }

  apply();
  /* 앱 브리지는 페이지 로드 뒤 injectedJavaScript 로 들어온다 — 늦게라도 한 번 더 확인하고 멈춘다 */
  var tries = 0;
  var timer = setInterval(function () {
    if (apply() || ++tries >= 20) clearInterval(timer);
  }, 150);
})();

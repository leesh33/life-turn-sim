# 인생 한 턴 — iOS 앱 (Expo WebView) 연동 규약

웹(`index.html` + `assets/`)을 iOS 앱으로 감싼다. 앱 프로젝트는 저장소 밖 `/workspace/life-turn-app`
(Expo/EAS, Bundle ID `com.odol.lifeturn`, App Store 앱 ID `6838213600`).

> `docs/ios-capacitor.md` 는 **맥+Xcode 로 Capacitor 를 쓰던 예전 계획**이다. 실제 출시 경로는 이 문서의
> Expo WebView 래퍼이고, Capacitor 파일(`capacitor.config.json`·`tools/pack-www.sh`)은 웹 자산을 모으는 용도로만 남겨 두었다.

## 1. 앱이 페이지에 심는 것

페이지 스크립트보다 먼저( `injectedJavaScriptBeforeContentLoaded` ):

```js
window.__LIFETURN_NATIVE__ = { shell: 'ios', platform: 'ios', appleAuth: true, appVersion: '1.0.0', webBase: 'https://life-turn-sim.vercel.app/' };
document.documentElement.setAttribute('data-lifeturn-shell', 'ios'); // 앱 1.0.2+ 는 Platform.OS 값을 그대로 넣는다
document.documentElement.style.setProperty('--native-safe-top', '0px'); // 안드로이드에서만 >0
```

`assets/sync.js` 는 이 객체가 있으면 **앱 모드**로 동작한다.
- `providerOn('apple')` — 앱이면 `appleAuth` 만 보고 켠다(웹은 `APPLE_SIGNIN_WEB`, 기본 꺼짐).
- `signIn('google')` — 페이지를 옮기지 않고 `{type:'oauth', url}` 을 `postMessage` 로 앱에 넘긴다.
  `redirect_to` 는 `lifeturn://auth-callback`.
- `signIn('apple')` — `{type:'apple-signin'}` 만 보낸다(PKCE 불필요).

## 2. 앱이 페이지에 부르는 것

```js
window.LifeNative.oauthCallback('lifeturn://auth-callback?code=…')  // Google 등 OAuth 복귀
window.LifeNative.appleSignIn('<identityToken>', '<raw nonce>')     // 네이티브 Apple 로그인
```

- `completeOAuthCallback(url)` — 이 페이지의 `lifeTurnSim.auth.pkce.v1` verifier 로
  `POST /auth/v1/token?grant_type=pkce` → 세션 저장 → 즉시 동기화.
- `completeAppleSignIn(idToken, nonce)` — `POST /auth/v1/token?grant_type=id_token`
  (`{provider:'apple', id_token, nonce}`) → 세션 저장 → 동기화.
  Supabase Apple provider 의 Client IDs 에 **앱 번들 ID `com.odol.lifeturn`** 이 있어야 통과한다.

## 3. 안드로이드 상단 상태바 여백 (2026-12-03)

안드로이드 앱은 화면을 상태바 밑까지 그리는(엣지투엣지) WebView 로 웹을 띄우는데, 이때
`env(safe-area-inset-top)` 이 **0px** 로 계산되는 기기가 많아 시작 화면의 `📔 인생 도감 · 🏆 명예의 전당 ·
💬 제안·제보` 줄이 상태바(SKT 11:29 · 배터리)와 겹쳤다(오돌투 제보 · 안드로이드 테스터 실기기).

- `assets/shell-inset.js` — 앱 WebView 로 확인될 때만(① `__LIFETURN_NATIVE__.platform === 'android'`
  ② UA 의 `; wv)`) `html.android-webview` 클래스를 붙인다. **일반 모바일 브라우저와 iOS 앱에는 붙지 않아
  여백이 늘지 않는다.**
- `assets/styles.css` — `html.android-webview { --safe-t: max(env(...), var(--native-safe-top, 30px)) }`.
  앱이 `--native-safe-top` 을 주면 그 값, 아니면 30px(안드로이드 상태바 24~28dp 를 덮는 값).
  `--safe-t` 를 쓰는 모든 화면(시작·플레이 HUD·전당·도감·모달)과 약관 페이지(`assets/legal.css`)가 같이 고쳐진다.
- 앱 쪽(`App.js`, 1.0.2+) — `StatusBar.currentHeight` 를 `--native-safe-top` 으로 심는다. 그래서 1.0.2 부터는
  기기마다 실제 상태바 높이를 쓴다.

| 무엇이 | 언제 반영되나 |
| --- | --- |
| 웹 라이브(시작·플레이·약관) | **푸시 즉시** — 이미 설치된 안드로이드 테스터 앱도 다음 실행부터 낫다 |
| 앱이 실제 상태바 높이를 넘기는 것 | **다음 네이티브 빌드(1.0.2)** — 없어도 웹이 30px 로 잡아 준다 |
| 오프라인 내장 HTML(`src/generated/html.js`) | 다음 빌드에 포함(이번에 재생성해 둠) |

검증: `python3 test/android_safearea.py --serve .` (wv·크롬·iOS UA, native 높이 주입, 약관) ·
`python3 test/android_safearea_play.py` (플레이 HUD 첫 줄이 상태바 아래인지).

## 4. 앱에 넣는 HTML 만들기

```bash
./tools/pack-www.sh
node tools/build-native-html.mjs ../life-turn-app/src/generated/html.js
```

- `index.html` 의 `<link rel="stylesheet">`·`<script src>` 를 모두 인라인하고, 폰트는 woff2 만 data URI 로 넣는다
  (@font-face 7굵기 → normal/bold 2벌로 줄여 6MB → 2.7MB).
- 앱은 이 HTML 을 `loadHTMLString` + `baseUrl=https://life-turn-sim.vercel.app/` 로 띄운다:
  네트워크 없이 실행되면서도 오리진이 https 라 `localStorage` 가 정상 동작한다.
- 그래서 **앱에 들어간 화면은 인터넷 없이도 뜨고**, 클라우드 동기화·로그인만 네트워크를 쓴다.

## 5. 웹을 고친 뒤

1. `node test/` 전체 통과 확인 (앱 관련 검사는 `test/appstore.js` ⑤).
2. `main` 에 push → Vercel 라이브 반영.
3. 앱 화면도 바뀐 것이면 위 3번으로 HTML 재생성 → `life-turn-app` 커밋 → EAS 빌드/제출.

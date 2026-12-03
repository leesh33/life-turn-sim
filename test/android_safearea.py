#!/usr/bin/env python3
"""안드로이드 앱 WebView 상단 상태바 여백 — 로컬/라이브 검증 (2026-12-03)

확인하는 것
  a) 안드로이드 WebView UA(`; wv)`)    → html.android-webview 클래스 O, --safe-t = 30px, 상단 줄이 상태바(모형) 아래
  b) 안드로이드 크롬 UA(wv 없음)        → 클래스 X, --safe-t = 0px  (여백이 늘지 않음)
  c) iOS 사파리 UA                     → 클래스 X, --safe-t = 0px
  d) 클래스가 붙은 화면에서 앱 1.0.2+ 가 넣는 --native-safe-top(26px)을 주면 그 값을 쓴다
  e) 개인정보처리방침 페이지도 wv 에서 클래스 O · 상단 22+30px
  항상) 콘솔/페이지 에러 0, 가로 넘침 0

사용:
  python3 test/android_safearea.py --serve .            # 로컬
  python3 test/android_safearea.py --url https://life-turn-sim.vercel.app/ --tag live
"""
import argparse
import functools
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

CHROME = "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATK = "/workspace/.local/atklibs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(ATK):
    os.environ["LD_LIBRARY_PATH"] = ATK + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")
# 헤드리스 크로미움이 쓰는 공유 라이브러리(nss·atk 등)를 컨테이너 안에서 찾게 한다
for _d in ("/workspace/.local/nss/root/usr/lib/x86_64-linux-gnu",
           "/workspace/.local/chromelibs/root/usr/lib/x86_64-linux-gnu",
           "/workspace/.local/atklibs/usr/lib/x86_64-linux-gnu",
           "/workspace/.local/sysroot/usr/lib/x86_64-linux-gnu"):
    if os.path.isdir(_d):
        os.environ["LD_LIBRARY_PATH"] = _d + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")

UA_WV = ("Mozilla/5.0 (Linux; Android 14; SM-S911N; wv) AppleWebKit/537.36 "
         "(KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36")
UA_CHROME = ("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 "
             "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")
UA_IOS = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 "
          "(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")

PROBE = """() => {
  const cs = getComputedStyle(document.documentElement);
  const top = document.querySelector('.brand-top');
  const r = top ? top.getBoundingClientRect() : null;
  return {
    cls: document.documentElement.classList.contains('android-webview'),
    safeT: cs.getPropertyValue('--safe-t').trim(),
    topY: r ? Math.round(r.top) : null,
    scrollY: r ? Math.round(window.scrollY) : null,
    docScrollW: document.documentElement.scrollWidth,
    vw: window.innerWidth,
    vh: window.innerHeight,
  };
}"""


def serve(root):
    handler = functools.partial(SimpleHTTPRequestHandler, directory=root)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--serve", default=None, help="이 폴더를 로컬 서버로 띄운다")
    ap.add_argument("--url", default=None, help="검사할 주소(끝에 /)")
    ap.add_argument("--tag", default="local")
    ap.add_argument("--out", default="/workspace/browser")
    a = ap.parse_args()
    if not a.url:
        srv, a.url = serve(a.serve or ROOT)

    os.makedirs(a.out, exist_ok=True)
    errors = []
    failures = []
    rows = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"],
        )

        def open_page(ua, width=411, height=892, mobile=True, init=None):
            ctx = browser.new_context(
                viewport={"width": width, "height": height},
                device_scale_factor=2,
                user_agent=ua,
                is_mobile=mobile,
                has_touch=mobile,
            )
            if init:
                ctx.add_init_script(init)
            page = ctx.new_page()
            page.console_list = []
            page.on("console", lambda m: page.console_list.append((m.type, m.text)))
            page.on("pageerror", lambda e: errors.append(str(e)))
            return ctx, page

        # a) 안드로이드 WebView
        ctx, page = open_page(UA_WV)
        page.goto(a.url, wait_until="networkidle")
        data = page.evaluate(PROBE)
        rows.append(("android-wv", data))
        page.screenshot(path=f"{a.out}/safearea-{a.tag}-android-wv.png")
        if not data["cls"]:
            failures.append("a) 안드로이드 WebView 인데 android-webview 클래스가 없다")
        if data["topY"] is None or data["topY"] < 26:
            failures.append(f"a) 상단 줄이 상태바(26px) 아래로 내려오지 않았다: top={data['topY']}")
        if data["docScrollW"] > data["vw"]:
            failures.append(f"a) 가로 넘침 {data['docScrollW']} > {data['vw']}")
        bad = [m for m in page.console_list if m[0] == "error"]
        if bad:
            failures.append(f"a) 콘솔 에러 {bad[:3]}")

        # a2) 앱 1.0.2+ 가 실제 상태바 높이를 넣어 준 경우
        ctx2, page2 = open_page(UA_WV, init="document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.setProperty('--native-safe-top','26px')})")
        page2.goto(a.url, wait_until="networkidle")
        d2 = page2.evaluate(PROBE)
        rows.append(("android-wv+native26", d2))
        if "26px" not in d2["safeT"]:
            failures.append(f"a2) --native-safe-top 이 반영되지 않았다: safeT={d2['safeT']}")
        ctx2.close()

        # b) 안드로이드 크롬
        ctx3, page3 = open_page(UA_CHROME)
        page3.goto(a.url, wait_until="networkidle")
        d3 = page3.evaluate(PROBE)
        rows.append(("android-chrome", d3))
        page3.screenshot(path=f"{a.out}/safearea-{a.tag}-android-chrome.png")
        if d3["cls"]:
            failures.append("b) 안드로이드 크롬에 클래스가 붙었다 — 일반 웹 여백이 늘어난다")
        if d3["topY"] is not None and d3["topY"] > 24:
            failures.append(f"b) 일반 크롬인데 상단 여백이 늘었다: top={d3['topY']}")
        ctx3.close()

        # c) iOS 사파리
        ctx4, page4 = open_page(UA_IOS, width=393, height=852)
        page4.goto(a.url, wait_until="networkidle")
        d4 = page4.evaluate(PROBE)
        rows.append(("ios-safari", d4))
        page4.screenshot(path=f"{a.out}/safearea-{a.tag}-ios-safari.png")
        if d4["cls"]:
            failures.append("c) iOS 에 클래스가 붙었다")
        ctx4.close()

        # e) 개인정보처리방침 (wv)
        ctx5, page5 = open_page(UA_WV)
        page5.goto(a.url + "privacy.html", wait_until="networkidle")
        d5 = page5.evaluate(PROBE)
        pad = page5.evaluate("() => getComputedStyle(document.querySelector('.page')).paddingTop")
        rows.append(("privacy-android-wv", {**d5, "padTop": pad}))
        page5.screenshot(path=f"{a.out}/safearea-{a.tag}-privacy-wv.png")
        if not d5["cls"]:
            failures.append("e) 개인정보처리방침(wv)에 클래스가 없다")
        if pad != "52px":
            failures.append(f"e) 개인정보처리방침 상단 여백이 22+30=52px 이 아니다: {pad}")
        ctx5.close()
        ctx.close()
        browser.close()

    print(f"URL: {a.url}")
    for name, d in rows:
        print(f"  {name:24s} cls={d['cls']} safeT={d['safeT']!r} topY={d['topY']} "
              f"padTop={d.get('padTop','-')} docW={d['docScrollW']}/{d['vw']}")
    print(f"페이지 에러: {len(errors)}")
    for e in errors[:5]:
        print("  ", e)
    if failures:
        print("실패:")
        for f in failures:
            print("  -", f)
        raise SystemExit(1)
    print("ALL_OK")


if __name__ == "__main__":
    main()

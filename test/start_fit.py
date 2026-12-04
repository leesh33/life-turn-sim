"""시작 화면 네 화면(홈 · 목표 · 나이·시나리오 · 캐릭터) 한 화면 맞춤 실측 (2026-12-04 개편)

사용: python3 test/start_fit.py [--url URL] [--out DIR] [--prefix P] [--sizes 390x664,390x844]
                                [--insets T,B] [--native] [--resume] [--legacy] [--serve DIR]

  --insets 47,34  안전영역(노치·홈 인디케이터)을 흉내 낸다. **iOS 앱(Expo WebView)은
                  화면을 꽉 채우므로 뷰포트는 844·852 인데 실제로 쓸 수 있는 높이는
                  안전영역만큼 줄어든다** — 이 값을 넣지 않으면 앱 화면을 재현하지 못한다.
  --native        앱이 심는 window.__LIFETURN_NATIVE__ 를 넣어 Apple 로그인 칩까지 그린다.
  --resume        저장된 인생(이어하기 카드)이 있는 홈을 잰다.
  --legacy        가문 이어받기 줄까지 띄운 3단계(최악 상태)를 잰다.
  --serve DIR     같은 프로세스에서 정적 서버를 띄운다(예: --serve .).

측정값(화면마다)
  - panel     : 그 화면의 스크롤 영역(.step-body / 홈은 .start-scroll) scrollHeight / clientHeight
  - overflow  : panelScroll - panelClient — 0 이면 스크롤 없이 한 화면
  - hOver     : 그 영역의 가로 넘침 — 0 이면 옆으로 밀리지 않는다
  - docHOver  : 문서 가로 넘침
  - clipped   : 발 버튼·타일·로그인 칩 중 화면 밖으로 잘린 것
"""
import argparse
import functools
import json
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

CHROME = os.environ.get("CHROME_PATH") or \
    "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"


def serve(directory, port):
    handler = functools.partial(SimpleHTTPRequestHandler, directory=directory)
    handler.log_message = lambda *a, **k: None
    httpd = ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


MEASURE = """() => {
  const pane = document.querySelector('.start-pane.active');
  if (!pane) return { pane: null, overflow: 0, hOver: 0, docHOver: 0, clipped: [] };
  const sc = pane.querySelector('.step-body') || pane.querySelector('.start-scroll');
  const vh = window.innerHeight, vw = window.innerWidth;
  const items = Array.from(pane.querySelectorAll('.step-foot .btn, .home-new, .home-tile, .sync-pill'));
  const clipped = items.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > vh + 0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.left < -0.5;
  }).map((el) => el.id || (el.textContent || '').trim().slice(0, 8));
  return {
    pane: pane.getAttribute('data-pane'),
    panelScroll: sc.scrollHeight,
    panelClient: sc.clientHeight,
    overflow: sc.scrollHeight - sc.clientHeight,
    hOver: sc.scrollWidth - sc.clientWidth,
    docHOver: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    clipped: clipped
  };
}"""

STEPS = [("#newStartBtn", "goal"), ("#step1Next", "start"), ("#step2Next", "who")]


def measure_panes(page, legacy):
    rows = []
    rows.append(page.evaluate(MEASURE))
    for sel, _ in STEPS:
        page.click(sel)
        page.wait_for_timeout(260)
        rows.append(page.evaluate(MEASURE))
    if legacy:
        page.evaluate("""() => {
            const r = document.querySelector('#legacyRow');
            if (r) r.hidden = false;
            document.querySelector('#screen-start').classList.add('has-legacy');
        }""")
        page.wait_for_timeout(150)
        rows.append(page.evaluate(MEASURE))
    return rows


def run(url, outdir, prefix, sizes, serve_dir=None, port=8821, resume=False,
        insets=(0, 0), native=False, legacy=False):
    os.makedirs(outdir, exist_ok=True)
    httpd = None
    if serve_dir:
        httpd = serve(serve_dir, port)
        url = "http://127.0.0.1:%d/" % port
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        for size in sizes:
            w, h = (int(x) for x in size.lower().split("x"))
            page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=2,
                                    is_mobile=True, has_touch=True)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            if native:
                page.add_init_script(
                    "window.__LIFETURN_NATIVE__ = {shell:'ios', platform:'ios', appleAuth:true,"
                    " appVersion:'1.0.0', webBase:'https://life-turn-sim.vercel.app/'};")
            if insets[0] or insets[1]:
                page.add_init_script(
                    "document.addEventListener('DOMContentLoaded',()=>{"
                    "const s=document.createElement('style');"
                    "s.textContent=':root{--safe-t:%dpx;--safe-b:%dpx}';"
                    "document.head.appendChild(s);});" % (insets[0], insets[1]))
            page.goto(url, wait_until="networkidle")
            page.evaluate("localStorage.clear()")
            if resume:
                page.evaluate("""() => {
                    const s = window.Life.newGame({name: '상훈', gender: '남', startAge: 25});
                    s.history.push({age: 25, month: 1, title: '첫 출근'});
                    window.Life.save(s);
                }""")
            page.reload(wait_until="networkidle")
            page.wait_for_timeout(500)
            rows = measure_panes(page, legacy)
            tag = "%dx%d" % (w, h) + ("-safe%d+%d" % insets if any(insets) else "") + \
                ("-app" if native else "") + ("-resume" if resume else "") + ("-legacy" if legacy else "")
            for row in rows:
                row["size"] = "%dx%d" % (w, h)
                row["insets"] = list(insets)
                row["resume"] = bool(resume)
                row["legacy"] = bool(legacy)
                row["errors"] = errors
                results.append(row)
                shot = os.path.join(outdir, "%s%s-%s.png" % (prefix, tag, row["pane"]))
                row["shot"] = shot
                print(json.dumps(row, ensure_ascii=False))
            print("[SUMMARY] %s — %s · 잘린 요소 %s · 오류 %d" % (
                tag,
                " · ".join("%s overflow %d (h %d)" % (r["pane"], r["overflow"], r["hOver"]) for r in rows),
                [r["clipped"] for r in rows if r["clipped"]] or "없음",
                len(errors)))
            page.screenshot(path=os.path.join(outdir, "%s%s-pane-%s.png" % (prefix, tag, rows[-1]["pane"])))
            page.close()
        browser.close()
    if httpd:
        httpd.shutdown()
    bad = [r for r in results if r["overflow"] > 0 or r["hOver"] > 0 or r["docHOver"] > 0 or r["clipped"]]
    print("\n한 화면에 안 들어오는 화면: %d" % len(bad))
    return results, bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8821/")
    ap.add_argument("--out", default="/workspace/browser/life-sim/start-fit")
    ap.add_argument("--prefix", default="")
    ap.add_argument("--sizes", default="390x664,390x844")
    ap.add_argument("--serve", default=None, help="이 디렉터리를 프로세스 내부 서버로 서빙")
    ap.add_argument("--port", type=int, default=8821)
    ap.add_argument("--resume", action="store_true", help="저장된 인생(이어하기 카드)이 있는 상태로 측정")
    ap.add_argument("--legacy", action="store_true", help="가문 이어받기 줄까지 뜬 상태로 측정")
    ap.add_argument("--insets", default="0,0", help="안전영역 흉내 (예: 47,34 · 59,34)")
    ap.add_argument("--native", action="store_true", help="앱(WebView) 환경 — Apple 로그인 칩까지")
    a = ap.parse_args()
    _, bad = run(a.url, a.out, a.prefix, a.sizes.split(","), a.serve, a.port, a.resume,
                 tuple(int(x) for x in a.insets.split(",")), a.native, a.legacy)
    if bad:
        sys.exit(1)

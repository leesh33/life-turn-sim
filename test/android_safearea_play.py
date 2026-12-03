#!/usr/bin/env python3
"""안드로이드 앱 WebView — 플레이 화면 상단 상태바 겹침 확인 (2026-12-03)

저장본을 심어 플레이 화면을 열고, 앱 WebView(wv UA)에서 상태바(26px)와
HUD 첫 줄(효과음·이름·나이)이 겹치지 않는지 본다. 일반 크롬에서는 클래스가 붙지 않는지도 같이 본다.
"""
import functools, json, os, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

for _d in ("/workspace/.local/nss/root/usr/lib/x86_64-linux-gnu",
           "/workspace/.local/chromelibs/root/usr/lib/x86_64-linux-gnu",
           "/workspace/.local/atklibs/usr/lib/x86_64-linux-gnu",
           "/workspace/.local/sysroot/usr/lib/x86_64-linux-gnu"):
    if os.path.isdir(_d):
        os.environ["LD_LIBRARY_PATH"] = _d + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")

CHROME = "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"
ROOT = "/workspace/life-sim-web"
UA_WV = ("Mozilla/5.0 (Linux; Android 14; SM-S911N; wv) AppleWebKit/537.36 "
         "(KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36")
UA_CHROME = ("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 "
             "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")

state = json.load(open("/workspace/downloads/life-grad7-save.json"))
init = "localStorage.setItem('lifeTurnSim.save.v1', %s);" % json.dumps(json.dumps(state, ensure_ascii=False))

handler = functools.partial(SimpleHTTPRequestHandler, directory=ROOT)
srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_address[1]}/"

PROBE = """() => {
  const hud = document.querySelector('#screen-play .statusbar');
  const name = document.querySelector('.sb-name');
  const r = hud ? hud.getBoundingClientRect() : null;
  const n = name ? name.getBoundingClientRect() : null;
  return {
    cls: document.documentElement.classList.contains('android-webview'),
    safeT: getComputedStyle(document.documentElement).getPropertyValue('--safe-t').trim(),
    hudTop: r ? Math.round(r.top) : null,
    nameTop: n ? Math.round(n.top) : null,
    play: getComputedStyle(document.querySelector('#screen-play')).display,
    docScrollW: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  };
}"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for tag, ua in (("wv", UA_WV), ("chrome", UA_CHROME)):
        ctx = b.new_context(viewport={"width": 411, "height": 892}, device_scale_factor=2,
                            user_agent=ua, is_mobile=True, has_touch=True)
        ctx.add_init_script(init)
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(url, wait_until="networkidle")
        pg.wait_for_timeout(400)
        pg.evaluate("""() => {
          const c = document.getElementById('resumeCard');
          c.hidden = false;
          c.click();
        }""")
        pg.wait_for_timeout(500)
        d = pg.evaluate(PROBE)
        print(tag, d)
        if d["play"] == "flex":
            pg.screenshot(path=f"/workspace/browser/safearea-play-{tag}.png")
        if tag == "wv":
            ok = d["play"] == "flex" and d["hudTop"] is not None and d["hudTop"] >= 0 and d["nameTop"] >= 26
            print("  상태바(26px) 아래로 HUD 첫 줄:", "OK" if ok else "FAIL")
            if not ok:
                raise SystemExit(1)
        else:
            if d["cls"]:
                raise SystemExit("일반 크롬에 클래스가 붙음")
        print("  errors:", errs[:3])
        ctx.close()
    b.close()
print("DONE")

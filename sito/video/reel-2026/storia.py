"""python storia.py -> ../social/storia-2026.png (1080x1920), dai numeri di dati-reel.json. Stesso stile delle storie delle novità."""
import base64, json, os
from playwright.sync_api import sync_playwright
QUI = os.path.dirname(os.path.abspath(__file__))
MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"]
D = json.load(open(os.path.join(QUI, "dati-reel.json"), encoding="utf-8"))
n = lambda v: f"{v:,}".replace(",", ".")
logo = base64.b64encode(open(os.path.join(QUI, "..", "..", "logo-app.svg"), "rb").read()).decode()
top = max(range(12), key=lambda i: D["mesi"][i])
righe = [("Città dove si è ballato", n(D["citta"]), ""), ("La più ballerina", D["classificaCitta"][0][0], f'{n(D["classificaCitta"][0][1])} eventi'),
         ("Il mese più ballato", MESI[top], f'{n(D["mesi"][top])} eventi'), ("Lo stile più ballato", D["stili"][0][0], f'{D["stili"][0][1]}%')]
html = """<html lang=it><meta charset=utf-8><style>*{box-sizing:border-box}
body{margin:0;width:1080px;height:1920px;background:radial-gradient(900px 700px at 15% 8%,#3a3008,#0E0E12 75%);color:#fff;font-family:'Segoe UI',system-ui,sans-serif;position:relative;overflow:hidden}
.in{position:absolute;inset:250px 72px 330px;display:flex;flex-direction:column;justify-content:space-between}
.top{display:flex;align-items:center;gap:24px;font-size:44px;font-weight:900}.top img{width:92px;height:92px;padding:6px;background:#FFFBF0;border-radius:24px}.g{color:#FFD400}
.pill{margin-left:auto;background:#FFD400;color:#0E0E12;font-size:28px;letter-spacing:.06em;padding:12px 26px;border-radius:99px}
h1{font-size:68px;line-height:1.1;font-weight:900;letter-spacing:-.02em;margin:0}p{font-size:40px;color:#c9c9d2;margin:8px 0 0}
.n{font-size:290px;line-height:.95;font-weight:900;color:#FFD400;letter-spacing:-.04em}
.r{display:grid;grid-template-columns:1fr 1fr;gap:22px}.r div{background:#1a1a20;border:2px solid #33333b;border-radius:32px;padding:26px 30px;font-size:29px;color:#c9c9d2}
.r b{display:block;color:#fff;font-size:58px;line-height:1.25;font-weight:900;white-space:nowrap}
.f{display:flex;justify-content:space-between;align-items:baseline;font-size:34px;color:#c9c9d2}.f b{font-size:46px;color:#FFD400;font-weight:900}</style>
<div class=in><div class=top><img src="data:image/svg+xml;base64,LOGO"><span>si<span class=g>Balla</span></span><span class=pill>2026 IN NUMERI</span></div>
<div><div class=n>TOT</div><h1>occasioni per ballare swing</h1><p>In Italia, da agosto a dicembre 2026</p></div>
<div class=r>RIGHE</div><div class=f><span>Tutti i numeri su</span><b>siballa.pages.dev/2026</b></div></div>"""
html = (html.replace("LOGO", logo).replace("TOT", n(D["serate"] + D["workshop"]))
        .replace("RIGHE", "".join(f"<div>{t}<b>{v}</b>{s or '&nbsp;'}</div>" for t, v, s in righe)))
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1080, "height": 1920})
    pg.set_content(html); pg.wait_for_timeout(200)
    pg.screenshot(path=os.path.join(QUI, "..", "social", "storia-2026.png"))
    b.close()

"""python dati.py  -> dati-reel.json. Numeri dell'anno + coordinate delle città (dallo Sheet, sola lettura) + sagoma dell'Italia (Natural Earth, pubblico dominio)."""
import json, os, re, sys
from collections import defaultdict
QUI = os.path.dirname(os.path.abspath(__file__))
SITO = os.path.join(QUI, "..", "..")
os.environ.setdefault("GOOGLE_SERVICE_ACCOUNT_FILE", os.path.join(SITO, "..", "SiBallaImportingData", "Resources", "siballa-a91afa101ace.json"))
sys.path.insert(0, SITO)
import numeri_anno as na, esporta_sheet as es
schede = na.leggi_schede()
d = na.calcola(schede, 2026)
punti, quanti, visti = defaultdict(list), defaultdict(int), set()
for nome, (rf_, rg_) in schede.items():
    if nome not in na.SCHEDE or len(rf_) < 3: continue
    intest = [str(h).strip().lower() for h in rf_[1]]
    cv = intest.index(es.VERIFIED_HEADER) if es.VERIFIED_HEADER in intest else None
    for n in range(2, len(rf_)):
        rf, rg = rf_[n], rg_[n] if n < len(rg_) else []
        ini = es.come_data(rg[0] if rg else None)
        if not ini or ini.year != 2026: continue
        if cv is not None and es.cella(rf, cv).lower() in na.STATI_FUORI: continue
        nm, luogo = es.cella(rf, 4), es.cella(rf, es.COL_LUOGO)
        if not nm: continue
        k = (ini, na.chiave_nome(nm))
        if k in visti: continue
        visti.add(k)
        if not re.match(r"\s*ital", luogo, re.I): continue
        c = es.norm(na.citta_di(luogo))
        if not c: continue
        quanti[c] += 1
        m = es.COORDINATE.search(luogo)
        if m: punti[c].append((float(m[1].replace(",", ".")), float(m[2].replace(",", "."))))
def med(v): v = sorted(v); return v[len(v) // 2]
cit = []
for c, n in sorted(quanti.items(), key=lambda x: -x[1]):
    if punti[c]: cit.append([c, round(med([p[0] for p in punti[c]]), 4), round(med([p[1] for p in punti[c]]), 4), n])
    else: print("senza coordinate:", c, n)
ALIAS = {"genoa": "genova", "rome": "roma", "florence": "firenze", "turin": "torino", "reggio nell 039 emilia": "reggio emilia", "forli cesena": "forli"}
uniti = {}
for c, la, lo, n in cit:
    if c == "sardegna": continue
    k = ALIAS.get(c, c)
    v = uniti.setdefault(k, [k, la, lo, 0])
    if c == k: v[1:3] = [la, lo]
    v[3] += n
# i numeri scritti (citta, classifica, ...) sono quelli di numeri_anno.py, gli stessi della pagina /2026; qui solo i punti sulla mappa
d["cittaPunti"] = sorted(uniti.values(), key=lambda v: -v[3])
d["italia"] = json.load(open(os.path.join(QUI, "italia.json"), encoding="utf-8"))
json.dump(d, open(os.path.join(QUI, "dati-reel.json"), "w", encoding="utf-8"), ensure_ascii=False)
print({k: v for k, v in d.items() if k not in ("italia", "cittaPunti")})
print(len(d["cittaPunti"]), "punti; fuori dall Italia:", [x for x in d["cittaPunti"] if not (35 < x[1] < 47.2 and 6.5 < x[2] < 18.7)])

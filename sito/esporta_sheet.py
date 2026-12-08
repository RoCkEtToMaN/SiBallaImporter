"""Esporta le colonne scelte dello Google Sheet degli eventi in un JSON per il sito pubblico.

Uso: python sito/esporta_sheet.py <file di uscita>
Credenziali: variabile d'ambiente GOOGLE_SERVICE_ACCOUNT_JSON (contenuto del JSON del service account,
lo stesso secret usato dall'importatore).

Per ogni foglio dello Sheet:
- riga 2 = intestazioni, dati dalla riga 3 (come legge l'importatore);
- solo eventi futuri o in corso (data fine, o data inizio se manca, >= oggi in Italia);
- esclude le righe "da verificare", "no" e "workshop" (copiate dall'importatore nella scheda Workshop) nella colonna
  "Luogo verificato" (come per il DB); le righe "mercatino"
  vanno in mercatini.json, per la categoria Mercatino della Bacheca;
- pubblica solo le colonne scelte (COLONNE_PER_FOGLIO / COLONNE_DEFAULT, meno COLONNE_ESCLUSE): le altre
  servono al massimo per il filtro e non finiscono nel JSON;
- aggiunge le coordinate (per "Vicino a me") e il link dell'immagine su Appwrite Storage se la colonna
  "Immagine" dice "sì" o "logo" (stesso id calcolato dall'importatore, vedi EventImages.cs).

Le schede "Scuole", "Artisti" e "Community" non sono eventi: diventano scuole.json, artisti.json e
community.json accanto al file di uscita (per le pagine /scuole, /artisti, /community). Finché la scheda
non c'è si usa la bozza sito/elenchi/<nome>.csv. Gli artisti si pubblicano solo con Consenso = sì.
"""

import csv
import hashlib
import html
import json
import os
import re
import sys
import unicodedata
from pathlib import Path
from uuid import UUID
from datetime import date, datetime, timedelta
from urllib.parse import quote, urlparse, parse_qs
from zoneinfo import ZoneInfo

from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account

SPREADSHEET_ID = "1USp-VdikKPfroZWQ3-f5B7tOb5PcoOb4iJTfx2WOQOo"
API = f"https://sheets.googleapis.com/v4/spreadsheets/{SPREADSHEET_ID}"
# colonne pubblicate: per foglio (nome in minuscolo), altrimenti COLONNE_DEFAULT.
# Devono comprendere A-F: il sito trova inizio, fine, nome e luogo in A, B, E, F.
COLONNE_DEFAULT = "A-N"
COLONNE_PER_FOGLIO = {"workshop": "A-H,R"}
COL_LUOGO = 5  # F: "Paese, Città, Indirizzo(lat;lng)"
# colonne da non pubblicare anche se comprese sopra (per nome dell'intestazione, minuscolo)
ID_EVENTO_HEADER = "id evento"
COLONNE_ESCLUSE = {"lindy", "blues", "boogie", "balboa", ID_EVENTO_HEADER}
VERIFIED_HEADER = "luogo verificato"
VERIFIED_PENDING = "da verificare"
VERIFIED_NO = "no"  # evento scartato a mano: resta nello Sheet ma non si pubblica
VERIFIED_ANNULLATO = ("annullato", "annullata")  # come "no", ma la memoria dell'importatore non impara niente
# mercatino (vintage, handmade...): non va nel calendario ma in Bacheca, categoria Mercatino (mercatini.json)
VERIFIED_MERCATINO = "mercatino"
# workshop/corso finito in Serate: l'importatore lo copia nella scheda Workshop, la riga in Serate resta solo come traccia
VERIFIED_WORKSHOP = "workshop"
COORDINATE = re.compile(r"\(\s*(-?\d+(?:[.,]\d+)?)\s*;\s*(-?\d+(?:[.,]\d+)?)\s*\)")
EPOCA_SHEETS = date(1899, 12, 30)
IMAGE_HEADER = "immagine"
IMMAGINE_SI = {"sì", "si", "x", "yes", "true", "1"}
# link pubblico di un file del bucket "immagini" (AppWriteService.ImageViewUrl)
APPWRITE_VIEW = "https://cloud.appwrite.io/v1/storage/buckets/immagini/files/{}/view?project=6aa5651e00042e1452be"


# ---- stesse normalizzazioni dell'importatore (KnownVenueStore.Norm / NormalizeTitle, EventImages) ----

def norm(s: str) -> str:
    d = unicodedata.normalize("NFKD", html.unescape(s).strip().lower())
    out = "".join(c if ("a" <= c <= "z" or "0" <= c <= "9") else " "
                  for c in d if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", out).strip()


def normalizza_scuola(testo: str) -> str:
    """Stessa normalizzazione di DizionarioScuole nell'importatore."""
    lettere = unicodedata.normalize("NFD", html.unescape(testo))
    senza_accenti = "".join(c for c in lettere if unicodedata.category(c) != "Mn").lower()
    parole = "".join(c if unicodedata.category(c)[0] in "LN" else " " for c in senza_accenti)
    return " ".join(parole.split())


def scuole_per_organizzatore() -> dict:
    percorso = Path(__file__).resolve().parents[1] / "data" / "DizionarioEventiInfo.json"
    with percorso.open(encoding="utf-8-sig") as f:
        dizionario = json.load(f)
    indice = {}
    for voce in dizionario.values():
        scuola = voce.get("scuola")
        if not scuola or not scuola.get("id") or not scuola.get("nome"):
            continue
        for nome in [scuola["nome"], *(scuola.get("alias") or [])]:
            chiave = normalizza_scuola(nome)
            if chiave:
                indice.setdefault(chiave, {}).setdefault(scuola["id"], scuola)
    return indice


def scuola_evento(indice: dict, organizzatore: str, luogo: str) -> dict | None:
    candidati = list(indice.get(normalizza_scuola(organizzatore), {}).values())
    if len(candidati) > 1:
        parti = luogo.split(",", 2)
        citta = normalizza_scuola(parti[1].split("(", 1)[0]) if len(parti) > 1 else ""
        if citta:
            candidati = [s for s in candidati if normalizza_scuola(s.get("citta") or "") == citta]
    return candidati[0] if len(candidati) == 1 else None


def normalizza_titolo(titolo: str) -> str:
    if not titolo or not titolo.strip():
        return ""
    t = norm(titolo)
    t = re.sub(r"\b(19|20)\d{2}\b", " ", t)
    t = re.sub(r"\b\d+\s*(a|o)?\s*(edizione|edition|ed)\b", " ", t)
    t = re.sub(r"\b(edizione|edition|nd|rd|th)\b", " ", t)
    t = re.sub(r"\b\d+\b", " ", t)
    return re.sub(r"\s+", " ", t).strip()


# ---- pulizia dei nomi "sporchi" (solo quello che si vede sul sito: lo Sheet non cambia) ----
# Lettere "in grassetto" Unicode (𝗩𝗲𝗻𝗲𝗿𝗱𝗶 -> Venerdi), barre strane (┃ ⎜) -> "|", stelline decorative (☆ ★ ✰ ✧ ✮) -> "·",
# "-Italy" / ", Italy" in fondo, spazi multipli e a capo.
BARRE = re.compile(r"\s*[─-╿⎜-⎟｜∣ǀ]\s*")
STELLINE = re.compile(r"\s*[★☆✩-✰✴✶✷✸✹❂✪-✯✧✦⭐⯌]+\s*")
# solo con trattino o virgola: "Savoy Swing Italy" resta com'è
FINE_ITALY = re.compile(r"\s*[-–,]\s*Ital(?:y|ia)\s*$", re.I)


def pulisci_nome(s: str) -> str:
    if not s:
        return s
    t = unicodedata.normalize("NFKC", s)
    t = re.sub(r"\s*[\r\n]+\s*", " · ", t)
    t = BARRE.sub(" | ", t)
    t = STELLINE.sub(" · ", t)
    t = FINE_ITALY.sub("", t)
    t = re.sub(r"[ \t ]{2,}", " ", t)
    # separatori rimasti all'inizio o alla fine (es. "☆ Nome ☆" -> "Nome"), e doppi
    t = re.sub(r"(\s*[·|]\s*){2,}", " · ", t)
    t = re.sub(r"^[\s·|:–-]+|[\s·|:–-]+$", "", t)
    return t or s.strip()


def sha32(testo: str) -> str:
    return hashlib.sha256(testo.encode("utf-8")).hexdigest()[:32]


def url_immagine(valore: str, inizio: date | None, titolo: str, organizzatore: str, luogo: str) -> str | None:
    v = valore.strip().lower()
    if v in IMMAGINE_SI and inizio:
        return APPWRITE_VIEW.format("ev" + sha32(f"{inizio.isoformat()}|{normalizza_titolo(titolo)}"))
    if v == "logo":
        parti = luogo.split(",")
        citta = parti[1].split("(")[0].strip() if len(parti) > 1 else ""
        slug = (norm(organizzatore) + "|" + norm(citta)).replace(" ", "-").replace("|", "_")
        return APPWRITE_VIEW.format("lg" + sha32(slug))
    return None


def aggiungi_mercatino(mercatini: dict, foglio: str, intestazione: list, rf: list,
                       inizio: date | None, fine: date, oggi: date, col_immagine: int | None) -> None:
    """Riga "mercatino" -> mercatini.json per la Bacheca. Le date della stessa serie (titolo + città) diventano
    un solo annuncio con tutti i giorni; una serata vale il giorno d'inizio (la fine è il giorno dopo),
    una riga di Workshop tutti i giorni da inizio a fine."""
    col = {str(h).strip().lower(): i for i, h in enumerate(intestazione)}
    titolo = pulisci_nome(html.unescape(cella(rf, 4)))
    if not titolo:
        return
    primo = inizio or fine
    ultimo = fine if foglio.strip().lower() == "workshop" else primo
    giorni = [primo + timedelta(days=k) for k in range(min((ultimo - primo).days, 31) + 1)]
    giorni = [g for g in giorni if g >= oggi]
    if not giorni:
        return
    luogo = html.unescape(cella(rf, COL_LUOGO))
    m = COORDINATE.search(luogo)
    testo_luogo = (luogo[: m.start()] if m else luogo).strip().rstrip(",").strip()
    parti = [x.strip() for x in testo_luogo.split(",") if x.strip()]
    citta = parti[1] if len(parti) > 1 else (parti[0] if parti else "")
    chiave = normalizza_titolo(titolo) + "|" + norm(citta)
    v = mercatini.get(chiave)
    if v is None:
        # id stabile (titolo + città) per il link /bacheca?mercatino=ID di "↗ Condividi"
        v = mercatini[chiave] = {"id": hashlib.sha1(chiave.encode("utf-8")).hexdigest()[:10],
                                 "titolo": titolo, "citta": citta, "organizzatore": pulisci_nome(html.unescape(cella(rf, 6))), "giorni": set()}
        if m:
            lat, lng = (float(x.replace(",", ".")) for x in m.groups())
            if lat or lng:
                v["mappa"] = f"https://www.google.com/maps/search/?api=1&query={lat},{lng}"
        elif testo_luogo:
            v["mappa"] = "https://www.google.com/maps/search/?api=1&query=" + quote(testo_luogo)
        reg = regione_di(testo_luogo)
        if reg:
            v["regione"] = reg
    v["giorni"].update(g.isoformat() for g in giorni)
    link = cella(rf, col["riferimento"]) if "riferimento" in col else ""
    if link.startswith("http") and not v.get("link"):
        v["link"] = link
    if col_immagine is not None and not v.get("img"):
        img = url_immagine(cella(rf, col_immagine), inizio, cella(rf, 4), cella(rf, 6), cella(rf, COL_LUOGO))
        if img:
            v["img"] = img


def scrivi_mercatini(cartella: str, mercatini: dict) -> None:
    righe = []
    for v in mercatini.values():
        v["giorni"] = sorted(v["giorni"])
        righe.append(v)
    righe.sort(key=lambda v: (v["giorni"][0], v["titolo"]))
    with open(os.path.join(cartella, "mercatini.json"), "w", encoding="utf-8") as f:
        json.dump({"aggiornato": datetime.now(ZoneInfo("Europe/Rome")).isoformat(timespec="minutes"),
                   "mercatini": righe}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"- mercatini per la Bacheca: {len(righe)} (da {sum(len(v['giorni']) for v in righe)} giorni)")


def lettera(i: int) -> str:
    return chr(ord("A") + i)


def indici(spec: str) -> list[int]:
    """"A-H,R" -> [0..7, 17] (solo colonne A-Z)."""
    out = []
    for parte in spec.replace(" ", "").upper().split(","):
        da, _, a = parte.partition("-")
        out.extend(range(ord(da) - ord("A"), ord(a or da) - ord("A") + 1))
    return out


def range_foglio(nome: str) -> str:
    return "'" + nome.replace("'", "''") + "'"


def come_data(valore) -> date | None:
    """Valore non formattato di una cella data: numero seriale di Sheets, oppure testo."""
    if valore is None or valore == "":
        return None
    if isinstance(valore, (int, float)):
        return EPOCA_SHEETS + timedelta(days=int(valore))
    testo = str(valore).strip()
    for formato in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d/%m/%y", "%d.%m.%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(testo[:10], formato).date()
        except ValueError:
            pass
    return None


def id_evento(valore: str) -> str | None:
    """L'identità dell'occorrenza viene dalla cella ID evento, indipendente da data e luogo."""
    try:
        parsed = UUID(valore)
    except ValueError:
        return None
    return str(parsed) if parsed.int and str(parsed) == valore.lower() else None


def cella(riga: list, i: int) -> str:
    return str(riga[i]).strip() if i < len(riga) and riga[i] is not None else ""


# ---- elenchi per le pagine Scuole, Artisti, Community ----
# Schede dello Sheet con questi nomi non sono eventi: diventano <nome>.json accanto a eventi.json.
# Se la scheda non c'è ancora si usa la bozza sito/elenchi/<nome>.csv del repository (se c'è).
# "contenuti" = rubriche (mossa della settimana, giornate speciali, ...): colonne Data, Rubrica, Titolo, Testo,
# Immagine, Video, Autore; una riga compare sul sito dal giorno in "Data" in poi (così si programmano in anticipo).
ELENCHI = ("scuole", "artisti", "community", "contenuti", "musica")

# Novità del sito (nomi degli eventi puliti, file di Scuole/Artisti/Community/Contenuti): accese sulle versioni
# di prova (ramo diverso da master, o lanciato dal PC) e SPENTE sul sito pubblico finché non si mette True.
# Sul sito pubblico, intanto, le schede Scuole/Artisti/Community/Contenuti vengono comunque saltate (non sono eventi).
NOVITA_PUBBLICHE = False
NOVITA_ATTIVE = NOVITA_PUBBLICHE or os.environ.get("GITHUB_REF_NAME", "") != "master"
CARTELLA_BOZZE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "elenchi")
CONSENSO_SI = {"sì", "si", "x", "yes", "true", "1", "ok"}

# regione di ogni evento (filtro "regione" e mappa della home): comune o provincia -> regione, dall'elenco ISTAT
# (sito/elenchi/comuni_regioni.json, nomi normalizzati con norm()). Eventi fuori dall'Italia: "Estero".
_REGIONI = None


def regione_di(luogo: str) -> str:
    global _REGIONI
    if _REGIONI is None:
        try:
            with open(os.path.join(CARTELLA_BOZZE, "comuni_regioni.json"), encoding="utf-8") as f:
                _REGIONI = json.load(f)
        except OSError:
            _REGIONI = {}
    parti = [p.strip() for p in luogo.split(",") if p.strip()]
    if not parti:
        return ""
    if not re.match(r"ital", parti[0], re.I):
        return "Estero"
    # prima la città (2° pezzo), poi gli altri pezzi dell'indirizzo (a volte la città è più avanti)
    for pezzo in parti[1:2] + parti[2:]:
        r = _REGIONI.get(norm(re.sub(r"\(.*?\)", "", pezzo)))
        if r:
            return r
    # frazione o località non in elenco: sigla della provincia tra parentesi, es. "Silvi Marina (TE)"
    m = re.search(r"\(([A-Za-z]{2})\)", luogo)
    return _REGIONI.get("sigla " + m.group(1).lower(), "") if m else ""


def chiave_colonna(h: str) -> str:
    """'Città' -> 'citta', 'Eventi nello Sheet' -> 'eventi_nello_sheet'."""
    return norm(h).replace(" ", "_")


def link_musica(valore: str) -> bool:
    """Accetta solo collegamenti HTTPS a YouTube, mai HTML o altri protocolli."""
    try:
        u = urlparse(valore)
        host = (u.hostname or "").lower()
        if u.scheme != "https" or u.username or u.password or u.port not in (None, 443):
            return False
        if host == "youtu.be":
            return bool(re.fullmatch(r"/[A-Za-z0-9_-]{11}", u.path))
        if host not in ("youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"):
            return False
        q = parse_qs(u.query)
        if u.path == "/results":
            return bool(q.get("search_query", [""])[0].strip())
        if re.fullmatch(r"/(?:embed|shorts)/[A-Za-z0-9_-]{11}", u.path):
            return True
        if u.path not in ("/watch", "/playlist", "/embed/videoseries"):
            return False
        return bool(re.fullmatch(r"[A-Za-z0-9_-]{11}", q.get("v", [""])[0]) or
                    re.fullmatch(r"[A-Za-z0-9_-]{10,100}", q.get("list", [""])[0]))
    except ValueError:
        return False


def link_spotify(valore: str) -> bool:
    """Accetta solo link HTTPS di open.spotify.com a playlist, album, artista, brano, show o episodio."""
    try:
        u = urlparse(valore.strip())
        return (u.scheme == "https" and (u.hostname or "").lower() == "open.spotify.com" and not u.username and not u.password
                and u.port in (None, 443)
                and bool(re.fullmatch(r"(?:/intl-[a-z]{2}(?:-[a-z]{2})?)?/(?:playlist|album|artist|track|show|episode)/[A-Za-z0-9]{10,40}/?", u.path)))
    except ValueError:
        return False


def riga_musica(d: dict) -> dict | None:
    # L'attivazione e' esplicita: righe vuote, nuove o disattivate non si pubblicano.
    if norm(d.get("attivo", "")) not in CONSENSO_SI:
        return None
    tipo = norm(d.get("tipo", ""))
    selezione = d.get("selezione", "").strip()
    if tipo not in ("selezione", "brano") or not selezione:
        return None
    if tipo == "selezione" and not d.get("titolo_selezione"):
        return None
    if tipo == "brano" and (not d.get("titolo_brano") or not link_musica(d.get("link_youtube", ""))):
        print("- musica: brano senza titolo o con link YouTube non valido, saltato")
        return None
    campi = ("titolo_selezione", "sottotitolo", "descrizione", "bpm") if tipo == "selezione" else ("titolo_brano", "artista", "link_youtube")
    if tipo == "selezione" and d.get("link_spotify") and not link_spotify(d["link_spotify"]):
        print("- musica: link Spotify non valido nella selezione '%s', ignorato" % selezione)
        d = {k: v for k, v in d.items() if k != "link_spotify"}
    if tipo == "selezione":
        campi = campi + ("link_spotify",)
    voce = {k: d[k] for k in campi if d.get(k)}
    voce.update(tipo=tipo, selezione=selezione)
    try:
        voce["ordine"] = float(d.get("ordine", "").replace(",", "."))
        if not (-1e9 < voce["ordine"] < 1e9):
            voce["ordine"] = 999999
    except ValueError:
        voce["ordine"] = 999999
    return voce


def righe_elenco(nome: str, intestazione: list, righe: list) -> list[dict]:
    chiavi = [chiave_colonna(str(h)) for h in intestazione]
    out = []
    oggi = datetime.now(ZoneInfo("Europe/Rome")).date()
    for r in righe:
        d = {k: html.unescape(cella(r, i)) for i, k in enumerate(chiavi) if k and cella(r, i)}
        if nome == "musica":
            voce = riga_musica(d)
            if voce:
                out.append(voce)
            continue
        if nome == "contenuti":
            if not d.get("titolo"):
                continue
            giorno = come_data(d.get("data", ""))
            if giorno and giorno > oggi:
                continue   # programmato: compare dal suo giorno
            d["data"] = giorno.isoformat() if giorno else ""
            d["id"] = (d["data"] + "-" + norm(d["titolo"]).replace(" ", "-")).strip("-")[:80]
            out.append(d)
            continue
        if not d.get("nome"):
            continue
        # artisti: si pubblicano solo con il consenso (colonna "Consenso" = sì); senza la colonna, nessuno
        if nome == "artisti" and d.get("consenso", "").strip().lower() not in CONSENSO_SI:
            continue
        d.pop("consenso", None)
        out.append(d)
    if nome == "contenuti":
        out.sort(key=lambda c: c.get("data", ""), reverse=True)   # i più recenti prima
    return out


def scrivi_elenco(cartella: str, nome: str, righe: list[dict], fonte: str) -> None:
    with open(os.path.join(cartella, nome + ".json"), "w", encoding="utf-8") as f:
        json.dump({"aggiornato": datetime.now(ZoneInfo("Europe/Rome")).isoformat(timespec="minutes"),
                   "fonte": fonte, "righe": righe}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"- elenco '{nome}': {len(righe)} righe (da {fonte})")


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("Uso: python esporta_sheet.py <file di uscita>")
    chiave = os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON")
    if not chiave:
        sys.exit("Variabile GOOGLE_SERVICE_ACCOUNT_JSON mancante")

    credenziali = service_account.Credentials.from_service_account_info(
        json.loads(chiave), scopes=["https://www.googleapis.com/auth/spreadsheets.readonly"]
    )
    http = AuthorizedSession(credenziali)

    def get(url: str, **params) -> dict:
        r = http.get(url, params=params, timeout=60)
        r.raise_for_status()
        return r.json()

    fogli = [s["properties"]["title"] for s in get(API, fields="sheets.properties.title")["sheets"]]
    ranges = [range_foglio(f) for f in fogli]
    # valori come appaiono nello Sheet (per la pagina) e valori grezzi (per confrontare le date)
    formattati = get(f"{API}/values:batchGet", ranges=ranges, valueRenderOption="FORMATTED_VALUE")["valueRanges"]
    grezzi = get(
        f"{API}/values:batchGet", ranges=ranges,
        valueRenderOption="UNFORMATTED_VALUE", dateTimeRenderOption="SERIAL_NUMBER",
    )["valueRanges"]

    oggi = datetime.now(ZoneInfo("Europe/Rome")).date()
    indice_scuole = scuole_per_organizzatore()
    scuole_pubblicate = {}
    uscita = {"aggiornato": datetime.now(ZoneInfo("Europe/Rome")).isoformat(timespec="minutes"),
              "fogli": [], "scuole": scuole_pubblicate}

    cartella = os.path.dirname(os.path.abspath(sys.argv[1]))
    os.makedirs(cartella, exist_ok=True)
    elenchi_fatti = set()
    mercatini = {}

    for nome, vf, vg in zip(fogli, formattati, grezzi):
        righe_f = vf.get("values", [])
        righe_g = vg.get("values", [])
        # "Backup Serate 2026-11-14 15.30": copie fatte dal reset dello Sheet (ImportData.ResetSheetAsync), non si pubblicano
        if nome.strip().lower().startswith("backup "):
            print(f"- scheda '{nome}': saltata (copia di backup)")
            continue
        # Scuole / Artisti / Community / Contenuti: non sono eventi (riga 2 = intestazioni, dati dalla riga 3)
        if nome.strip().lower() in ELENCHI:
            elenco = nome.strip().lower()
            if len(righe_f) >= 2 or elenco == "musica":
                if NOVITA_ATTIVE or elenco == "community":
                    scrivi_elenco(cartella, elenco, righe_elenco(elenco, righe_f[1] if len(righe_f) >= 2 else [], righe_f[2:]), "sheet")
                else:
                    print(f"- scheda '{nome}': saltata (non è una scheda di eventi; pagine non ancora pubbliche)")
                elenchi_fatti.add(elenco)
            continue
        if len(righe_f) < 3:
            print(f"- '{nome}': vuoto, saltato")
            continue

        intestazione = righe_f[1]
        scelte = indici(COLONNE_PER_FOGLIO.get(nome.strip().lower(), COLONNE_DEFAULT))
        num_colonne = max(scelte) + 1
        colonne = [cella(intestazione, i) or lettera(i) for i in range(num_colonne)]
        col_verificato = next(
            (i for i, h in enumerate(intestazione) if str(h).strip().lower() == VERIFIED_HEADER), None
        )
        col_immagine = next(
            (i for i, h in enumerate(intestazione) if str(h).strip().lower() == IMAGE_HEADER), None
        )
        col_id_evento = next(
            (i for i, h in enumerate(intestazione) if str(h).strip().lower() == ID_EVENTO_HEADER), None
        )

        eventi = []
        scartate_passate = scartate_verifica = 0
        for n in range(2, len(righe_f)):
            rf = righe_f[n]
            rg = righe_g[n] if n < len(righe_g) else []
            if not any(cella(rf, i) for i in scelte):
                continue
            inizio = come_data(rg[0] if len(rg) > 0 else None)
            fine = come_data(rg[1] if len(rg) > 1 else None) or inizio
            if fine is None or fine < oggi:
                scartate_passate += 1
                continue
            stato = cella(rf, col_verificato).lower() if col_verificato is not None else ""
            if stato == VERIFIED_MERCATINO:
                aggiungi_mercatino(mercatini, nome, intestazione, rf, inizio, fine, oggi, col_immagine)
                continue
            if stato in (VERIFIED_PENDING, VERIFIED_NO, VERIFIED_WORKSHOP, *VERIFIED_ANNULLATO):
                scartate_verifica += 1
                continue

            immagine = url_immagine(cella(rf, col_immagine), inizio, cella(rf, 4), cella(rf, 6), cella(rf, COL_LUOGO)) \
                if col_immagine is not None else None
            # html.unescape: alcuni nomi arrivano dai siti con entità tipo "&#8217;"
            celle = [html.unescape(cella(rf, i)) for i in range(num_colonne)]
            # nome dell'evento (E) e organizzatore (G) puliti per la pagina; l'immagine usa già il nome originale qui sopra
            for k in ((4, 6) if NOVITA_ATTIVE else ()):
                if k < len(celle):
                    celle[k] = pulisci_nome(celle[k])
            # date tutte nello stesso formato (nello Sheet ci sono sia 11/11/2026 sia 2026-11-11)
            if inizio:
                celle[0] = inizio.strftime("%d/%m/%Y")
            fine_scritta = come_data(rg[1] if len(rg) > 1 else None)
            if fine_scritta:
                celle[1] = fine_scritta.strftime("%d/%m/%Y")
            evento = {"inizio": inizio.isoformat() if inizio else fine.isoformat(), "celle": celle}
            if col_id_evento is not None and (identificativo := id_evento(cella(rf, col_id_evento))):
                evento["idEvento"] = identificativo
            if scuola := scuola_evento(indice_scuole, html.unescape(cella(rf, 6)), cella(rf, COL_LUOGO)):
                id_scuola = scuola["id"]
                evento["idScuola"] = id_scuola
                scuole_pubblicate[id_scuola] = {"nome": scuola["nome"], "citta": scuola.get("citta") or ""}
            if immagine:
                evento["img"] = immagine
            # colonna F: tolgo le coordinate dal testo e le uso per il link alla mappa
            luogo = celle[COL_LUOGO]
            m = COORDINATE.search(luogo)
            if m:
                lat, lng = (float(x.replace(",", ".")) for x in m.groups())
                celle[COL_LUOGO] = luogo[: m.start()].strip().rstrip(",").strip()
                if lat or lng:
                    evento["mappa"] = f"https://www.google.com/maps/search/?api=1&query={lat},{lng}"
                    evento["lat"], evento["lng"] = round(lat, 5), round(lng, 5)
            elif luogo:
                evento["mappa"] = "https://www.google.com/maps/search/?api=1&query=" + quote(luogo)
            reg = regione_di(celle[COL_LUOGO])
            if reg:
                evento["regione"] = reg
            eventi.append(evento)

        # tengo solo le colonne scelte e non escluse (dopo l'uso degli indici fissi qui sopra; A-F restano
        # sempre le prime, quindi il sito trova inizio/fine/nome/luogo agli stessi indici)
        tenute = [i for i in scelte if colonne[i].strip().lower() not in COLONNE_ESCLUSE]
        colonne = [colonne[i] for i in tenute]
        for e in eventi:
            e["celle"] = [e["celle"][i] for i in tenute]

        eventi.sort(key=lambda e: e["inizio"])
        uscita["fogli"].append({"nome": nome, "colonne": colonne, "eventi": eventi})
        print(f"- '{nome}': {len(eventi)} eventi pubblicati, {scartate_passate} passati, {scartate_verifica} da verificare")

    # elenchi senza scheda nello Sheet: bozza CSV del repository, altrimenti vuoti (solo con le novità accese)
    for elenco in (ELENCHI if NOVITA_ATTIVE else ("community",)):
        if elenco in elenchi_fatti:
            continue
        bozza = os.path.join(CARTELLA_BOZZE, elenco + ".csv")
        if os.path.exists(bozza):
            with open(bozza, encoding="utf-8-sig", newline="") as f:
                tutte = list(csv.reader(f))
            scrivi_elenco(cartella, elenco, righe_elenco(elenco, tutte[0], tutte[1:]) if tutte else [], "bozza")
        else:
            scrivi_elenco(cartella, elenco, [], "nessuna")

    scrivi_mercatini(cartella, mercatini)

    with open(sys.argv[1], "w", encoding="utf-8") as f:
        json.dump(uscita, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()

"""Copioni dei video how-to (pulsante "▶ Come funziona", sito/howto.js), uno per pagina.

Come rifarli (dal PC, Python con: pip install playwright imageio-ffmpeg tzdata google-auth requests;
poi: python -m playwright install chromium):
  1. copia del sito con i dati: copiare sito/*.html|css|js|svg|png in una cartella e lì dentro
     python sito/esporta_sheet.py <cartella>/eventi.json  (con GOOGLE_SERVICE_ACCOUNT_JSON e GITHUB_REF_NAME=anteprima,
     così escono anche scuole/musica/contenuti.json delle pagine non ancora pubbliche)
  2. python -m http.server 8765 --bind 127.0.0.1 --directory <cartella>
  3. cd sito/video && python copioni.py . [pagina ...]   (senza pagine: tutte; con HOWTO_CHANNEL=chrome usa il Chrome del PC)
  (2026: prima anche python sito/numeri_anno.py <cartella>/numeri-2026.json 2026, altrimenti escono i numeri di esempio)
Annunci e clandestini sono inventati (ESEMPI in howto.py), le altre letture /api vanno al sito pubblico, gli invii non partono.
Rifatto un video, alzare il "?v=" in sito/howto.js (e in guida.html): altrimenti chi l'ha già visto rivede quello vecchio.
"""
import sys
from howto import registra, LOCALE


def visita_di_3_giorni_fa(pg):
    """Per "🆕 nuovi": il browser è già stato qui 3 giorni fa, e da allora è arrivato qualche evento. Primi passi già chiusi."""
    pg.evaluate("""() => {
        const s = JSON.parse(localStorage.getItem('siballa-nuovi'));
        s.visti = s.visti.filter((k, i) => i % 40 !== 5);
        s.ultima -= 3 * 86400000;
        localStorage.setItem('siballa-nuovi', JSON.stringify(s));
        localStorage.setItem('siballa-preferenze-primi-passi-chiuso', '1');
    }""")


def home(r):
    r.cap("Dove si balla stasera?", "Tutte le serate e i workshop swing in una pagina", 2.4)
    r.cap("Cerca una città o un locale", "La lista si filtra mentre scrivi", 1)
    r.dito("#q", dopo=0.2)
    r.digita("#q", "Milano")
    r.via()
    r.togli_cap()
    r.scorri_a("#lista", 10, 2.2)
    r.scorri(0, 1)
    r.svuota("#q")
    r.cap("Oppure usa i filtri", "Regione, scuola, città e stile", 1)
    r.dito("#regione", clic=False, dopo=0.2)
    r.pg.locator("#regione").select_option("Lombardia")
    balboa = r.pg.locator('#stili button[data-stile="Balboa"]')
    if balboa.count():
        r.dito(balboa)
    r.via()
    r.togli_cap()
    r.scorri_a("#lista", 10, 2.2)
    r.scorri(0, 1)
    r.pg.locator("#regione").select_option("")
    if balboa.count():
        balboa.click()
    r.cap("📍 Vicino a me", "Solo gli eventi intorno a te, anche sulla 🗺️ mappa", 0.8)
    r.dito("#vicino", dopo=0.5)
    r.dito("#btnMappa", dopo=0.3)
    r.via()
    r.togli_cap()
    r.scorri_a("#mappaBox", 60, 2.6)
    r.scorri(0, 0.8)
    r.pg.locator("#btnMappa").click()
    r.pg.locator("#vicino").click()
    r.attendi(0.4)
    if r.pg.locator("#btnNuovi").is_visible():
        r.cap("🆕 Cosa c'è di nuovo?", "Solo gli eventi aggiunti dalla tua ultima visita", 1.8)
        r.dito("#btnNuovi", dopo=0.6)
        r.via()
        r.togli_cap()
        r.scorri_a("#lista", 10, 2.2)
        r.dito("#ancheVecchi", dopo=0.4)
        r.via()
    r.scorri_a("#lista article", 150, 1)
    scheda = r.pg.locator("#lista article").first
    r.cap("Ti piace?", "Mettilo in calendario o mandalo a chi balla con te", 1.2, su=True)
    for pulsante in (".calendario", ".condividi"):
        r.dito(scheda.locator(pulsante), clic=False, dopo=0.2)
    r.cap("È annullato o c'è un errore?", "Tocca ⚑ Qualcosa non va?", 0.8, su=True)
    r.dito(scheda.locator(".segnala"), dopo=0.4)
    r.togli_cap()
    r.dito("#tMotivi input[value=annullato]", dopo=0.1)
    r.dito("#tInvia", dopo=0.4)
    r.cap("Lo controlliamo e lo correggiamo", "Non serve registrarsi", 2)
    r.togli_cap()
    r.pg.locator("#tChiudi").click()
    r.via()
    r.scorri(0, 1)
    for scheda, sotto in (("Workshop", "Festival, stage e corsi"), ("Clandestini", "Si balla in piazza, al parco, sul lungomare")):
        tab = r.pg.get_by_role("tab", name=scheda)
        if tab.count():
            r.cap(scheda, sotto, 0.4)
            r.dito(tab, dopo=1)
    if r.pg.locator("#apriModulo").is_visible():
        r.cap("Ne organizzi uno? Aggiungilo qui", "", 0.4, su=True)
        r.dito("#apriModulo", clic=False, dopo=0.8)
    r.finale()


def per_te(r):
    r.cap("Consigli su misura", "Bastano due tocchi, senza registrarsi", 2.4)
    r.togli_cap()
    r.scorri_a("#primiPassi", 190, 1.2)
    r.cap("Scegli la tua città e gli stili che balli", "", 1, su=True)
    r.dito("#primiPassiCitta", clic=False, dopo=0.2)
    r.pg.locator("#primiPassiCitta").select_option("Milano")
    r.attendi(0.8)
    for stile in ("Lindy Hop", "Balboa"):
        r.dito(f'#primiPassiStili button[data-stile="{stile}"]', dopo=0.2)
    r.dito("#primiPassiSalva", dopo=0.8)
    r.via()
    r.scorri(0, 1)
    r.cap("🏠 La mia zona", "Il calendario mostra gli eventi lì intorno. Toccala per vederli tutti", 1.6)
    r.dito("#zona", clic=False, dopo=1.6)
    r.via()
    r.togli_cap()
    r.scorri_a("#anteprimaPerTe", 40, 1.2)
    r.cap("Ecco i primi consigli", "", 2)
    r.togli_cap()
    # la prima scheda "Questo weekend" (o della sezione dopo stasera), portata in alto sotto la didascalia
    scheda = r.pg.locator("#lista .sezione").nth(1).locator("article").first
    scheda.evaluate("e => window.scrollTo({top: e.getBoundingClientRect().top + scrollY - 130, behavior: 'smooth'})")
    r.attendi(1.2)
    r.cap("☆ Segui quello che ti piace", "La scuola, la serie, la città o lo stile", 1.6, su=True)
    r.dito(scheda.locator(".seguiEvento"), dopo=0.6)
    r.dito(scheda.locator(".pannello-segui button").first, dopo=0.8)
    r.via()
    r.cap("Salva gli eventi da non perdere", "", 1, su=True)
    r.dito(scheda.locator(".salvaEvento"), dopo=0.8)
    r.via()
    r.togli_cap()
    r.scorri(0, 1)
    r.cap("Li ritrovi in Per te", "", 1)
    r.dito("#navPerTe", clic=False, dopo=0.2)
    r.pg.locator("#navPerTe").click()
    r.pg.wait_for_selector("#listaConsigliati article")
    r.overlay()
    r.attendi(0.8)
    r.cap("Sopra ogni consiglio c'è il perché", "", 2.4)
    r.togli_cap()
    r.scorri_a("#titoloSalvati", 60, 2)
    r.cap("Più in basso, i tuoi eventi salvati", "", 2)
    r.togli_cap()
    r.scorri(0, 1.2)
    r.cap("Cambi idea? Apri le preferenze", "", 0.8)
    r.dito("#vistaPerTe [data-apri-preferenze]", dopo=0.8)
    r.togli_cap()
    r.dito("#formZona select", clic=False, dopo=0.4)
    r.cap("Il sito impara da solo", "Se cerchi spesso una cosa, ti chiede se vuoi seguirla", 2.6, su=True)
    r.togli_cap()
    r.dito("#collegaPreferenze", clic=False, dopo=0.2)
    r.cap("Hai due telefoni?", "Con lo stesso codice le ritrovi su tutti e due", 2.6, su=True)
    r.togli_cap()
    r.dito("#chiudiPreferenze", dopo=0.2)
    r.finale()


def storia(r):
    r.cap("La storia del ballo", "Da Harlem negli anni '20 alle serate di oggi", 3)
    r.scorri_a(".capitolo", 20, 1.6)
    r.cap("Un capitolo per ogni epoca", "Il Savoy Ballroom, Frankie Manning, la rinascita…", 3)
    for i in range(1, 5):
        r.pg.evaluate("i => { const c = document.querySelectorAll('.capitolo')[i]; if (c) window.scrollTo({top: c.getBoundingClientRect().top + scrollY - 20, behavior: 'smooth'}); }", i)
        r.attendi(1.6)
        if i == 2:
            r.cap("Scorri per leggere tutta la storia", "", 2.4)
    r.scorri_a(".glossario", 20, 1.6)
    r.cap("In fondo, il glossario degli stili", "Lindy Hop, Balboa, Shag, Blues… spiegati in due righe", 3.4)
    r.scorri_di(500, 1.6)
    r.finale()


def rubriche(r):
    r.cap("Rubriche", "La mossa della settimana, le giornate speciali e altre storie", 3)
    r.scorri_a(".rubrica", 20, 1.2)
    r.cap("Le più recenti sono in alto", "", 2.4)
    if r.c_e(".rubrica .condividi"):
        r.cap("Condividila con chi balla con te")
        r.dito(".rubrica .condividi", clic=False, dopo=0.8)
        r.via()
    if r.c_e("#sondaggio"):
        r.scorri_a("#sondaggio", 20, 1.4)
        r.cap("Quali rubriche vorresti?", "Scegline quante vuoi: apriamo prima le più votate", 3)
        caselle = r.pg.locator("#opz input[type=checkbox]")
        for i in (0, 3):
            if caselle.count() > i:
                r.dito(caselle.nth(i).locator("xpath=.."), dopo=0.4)
        r.via()
        r.cap("Hai un'altra idea? Scrivila qui", "", 2)
        r.dito("#proposta", dopo=0.2)
        r.digita("#proposta", "Consigli per il primo festival")
        r.attendi(0.8)
        r.dito("#inviaS", clic=False)
        r.cap("Poi tocca Vota", "Puoi cambiare il voto quando vuoi", 2.8)
    r.finale()


def scuole(r):
    r.cap("Scuole di swing", "Dove imparare a ballare, in tutta Italia", 3)
    r.cap("Scegli la tua regione")
    r.dito(r.pg.locator("#contenuto button[data-scelta]", has_text="Emilia-Romagna"), dopo=1.2)
    r.via()
    r.scorri_di(300, 1.4)
    r.cap("Per ogni scuola: città, stili e contatti", "", 2.8)
    if r.c_e(".griglia a[href^='/?q=']"):
        r.cap("E i suoi prossimi eventi", "Toccali per vederli nell'elenco delle serate", 2.8)
        r.dito(".griglia a[href^='/?q=']", clic=False, dopo=0.8)
        r.via()
    r.scorri(0, 1)
    r.cap("Oppure cercala per nome o città")
    r.dito(r.pg.locator("#contenuto button[data-scelta]", has_text="Tutte"), dopo=0.5)
    r.dito("#filtro", dopo=0.2)
    r.digita("#filtro", "Milano")
    r.attendi(1.4)
    r.via()
    r.cap("La lista si filtra mentre scrivi", "", 2.4)
    r.finale()


def musica(r):
    r.cap("Musica per ballare", "Brani scelti per allenarsi e scoprire le band", 3)
    r.scorri_a(".tempi", 20, 1.4)
    r.cap("Le selezioni vanno per velocità", "Lente per iniziare, veloci per Balboa e Shag", 3.2)
    r.scorri_a("#filtri-musica", 20, 1.2)
    r.cap("Scegli il momento giusto")
    r.dito(r.pg.locator("#filtri-musica button", has_text="In pista"), dopo=1.2)
    r.via()
    r.scorri_a(".ascolta-tutta:visible", 160, 1.2)
    r.cap("▶ Ascolta la selezione", "O tocca un brano per sentire solo quello", 2.6)
    r.dito(".ascolta-tutta:visible", clic=False, dopo=0.6)
    r.dito(".brano:visible", clic=False, dopo=0.6)
    r.via()
    r.scorri_a("#filtri-musica", 20, 1)
    r.dito(r.pg.locator("#filtri-musica button", has_text="Tutta la musica"), dopo=0.6)
    r.via()
    r.cap("🔀 Oppure tutto in ordine casuale", "Come una radio swing", 2.4)
    r.dito("#tutto-casuale", clic=False, dopo=0.6)
    r.via()
    r.scorri_a("#proponi", 20, 1.4)
    r.cap("Conosci un brano perfetto?", "Proponilo: lo ascoltiamo e se va entra in una selezione", 3)
    r.dito("#pTitolo", dopo=0.2)
    r.digita("#pTitolo", "Jumpin' at the Woodside")
    r.dito("#pArtista", dopo=0.2)
    r.digita("#pArtista", "Count Basie")
    r.attendi(0.6)
    r.dito("#pInvia", clic=False)
    r.cap("Poi tocca Invia", "", 2.2)
    r.finale()


def anno2026(r):
    r.cap("Il tuo anno di swing", "Il 2026 di siBalla in numeri", 3)
    n = r.pg.locator(".slide").count()
    for i in range(1, n):
        r.togli_cap()
        r.pg.evaluate("i => window.scrollTo({top: document.querySelectorAll('.slide')[i].offsetTop, behavior: 'smooth'})", i)
        r.attendi(1.2)
        if i == 1:
            r.cap("Scorri per passare alla schermata dopo", "", 2.4)
        else:
            r.attendi(2.4)
    if r.c_e("#condividi"):
        r.cap("Alla fine, condividilo nelle storie", "", 2.6)
        r.dito("#condividi", clic=False, dopo=0.8)
        r.via()
    r.togli_cap()
    r.pg.evaluate("window.scrollTo({top: 0, behavior: 'smooth'})")
    r.attendi(1.2)
    r.cap("siballa.pages.dev", "Buone danze! 💃🕺", 3)


def app(r):
    r.cap("siBalla sul telefono", "Tutte le serate e i workshop in tasca", 3)
    r.scorri_a(".vantaggi", 20, 1.4)
    r.cap("Notifiche, Vicino a me, Preferiti", "Ti avvisa quando c'è una serata vicino a te", 3.2)
    r.cap("L'app arriva presto sugli store", "", 2.4)
    r.scorri_a(".passi", 20, 1.6)
    r.cap("Intanto: aggiungi il sito alla schermata Home", "Funziona come un'app, senza scaricare niente", 3.4)
    r.scorri_di(260, 1.2)
    r.cap("iPhone: Safari → Condividi → Aggiungi a Home", "Android: Chrome → ⋮ → Aggiungi a schermata Home", 4)
    r.finale()


def bacheca(r):
    r.cap("Bacheca", "Passaggi, partner di ballo, alloggio e mercatino", 3)
    r.cap("Filtra per tipo di annuncio")
    r.dito(r.pg.locator("#categorie button", has_text="Passaggi"), dopo=0.8)
    r.dito(r.pg.locator("#categorie button", has_text="Mercatino"), dopo=0.8)
    r.via()
    r.cap("Nel Mercatino trovi anche appuntamenti vintage")
    r.scorri_a(".annuncio", 140, 1.2)
    r.cap("Mandalo a chi potrebbe andarci", "", 0.8)
    r.dito(".annuncio .condividi", clic=False, dopo=1)
    r.via()
    r.scorri(0, 1)
    r.dito(r.pg.locator("#categorie button", has_text="Tutti"), dopo=0.3)
    r.via()
    r.cap("…o cerca per città, evento o stile")
    r.dito("#filtro", dopo=0.2)
    r.digita("#filtro", "Genova")
    r.attendi(1)
    r.svuota("#filtro")
    r.via()
    r.cap("Tocca Scrivi un annuncio", "Puoi cercare oppure offrire un passaggio, un partner o un alloggio.")
    r.dito("#apri", dopo=0.8)
    r.cap("Scegli cosa cerchi o offri", "", 2)
    r.dito(r.pg.locator("#sCategoria button", has_text="Passaggio"), dopo=0.3)
    r.dito(r.pg.locator("#sTipo button", has_text="Offro"), dopo=0.3)
    r.cap("Da dove parti e dove vai", "", 1.6)
    r.dito("#fCitta", dopo=0.2)
    r.digita("#fCitta", "Genova")
    r.dito("#fArrivo", dopo=0.2)
    r.digita("#fArrivo", "Pescara")
    r.togli_cap()
    r.dito("#fTesto", dopo=0.2)
    r.digita("#fTesto", "3 posti in auto, partenza venerdì")
    r.via()
    r.cap("L'annuncio viene controllato prima di comparire", "Chi è interessato ti risponde sotto l'annuncio", 3.2)
    r.dito("#annulla", dopo=0.8)
    r.via()
    r.finale()


def community(r):
    r.cap("Community WhatsApp", "Le chat swing della tua città", 3)
    r.scorri_a("#filtro", 120, 1.2)
    r.cap("Cerca la tua città o uno stile")
    r.dito("#filtro", dopo=0.2)
    r.digita("#filtro", "Genova")
    r.attendi(1.2)
    r.via()
    azione = r.pg.locator(".cm-entra").first
    if azione.is_visible():
        r.cap("Apri WhatsApp dalla scheda", "Puoi seguire un canale, entrare in un gruppo o chiedere di entrare.", 3, su=True)
        r.dito(azione, clic=False, dopo=0.6)
        r.via()
    r.svuota("#filtro")
    r.attendi(0.6)
    if r.c_e("#segnalaCommunity"):
        r.cap("La tua città non c'è? Fondala tu", "Oppure segnalaci un gruppo che esiste già", 3)
        r.dito("#segnalaCommunity", dopo=0.8)
        r.dito("#cCitta", dopo=0.2)
        r.digita("#cCitta", "Pescara")
        r.dito("#cTitolo", dopo=0.2)
        r.digita("#cTitolo", "Swing Pescara")
        r.via()
        r.cap("Lo valutiamo prima di aggiungerlo", "I link d'invito non vengono pubblicati liberi", 3)
        r.dito("#chiudiCommunity", dopo=0.6)
        r.via()
    r.finale()


def novita(r):
    r.cap("Novità", "Cosa c'è di nuovo su siBalla", 3)
    r.scorri_di(300, 1.4)
    r.cap("Ogni versione con le sue novità", "La più recente è in alto", 3)
    r.scorri_di(600, 1.6)
    r.togli_cap()
    r.scorri_di(600, 1.6)
    r.pg.evaluate("window.scrollTo({top: document.documentElement.scrollHeight, behavior: 'smooth'})")
    r.attendi(1.6)
    r.cap("Da qui torni agli eventi in un tocco", "", 2, su=True)
    if r.c_e("a.torna"):
        r.dito("a.torna", clic=False, dopo=1)
    r.finale()


PAGINE = {
    "home": (home, "", "#lista > *"),
    "per-te": (per_te, "", "#lista > *"),
    "storia": (storia, "storia.html", None),
    "rubriche": (rubriche, "rubriche.html", ".rubrica"),
    "scuole": (scuole, "scuole.html", "#filtro"),
    "musica": (musica, "musica.html", ".ascolta-tutta"),
    "2026": (anno2026, "2026.html", ".slide"),
    "app": (app, "app.html", None),
    "bacheca": (bacheca, "bacheca.html", "#categorie button"),
    "community": (community, "community.html", "#filtro"),
    "novita": (novita, "novita.html", "#novita > *"),
}

PRIMA = {"home": visita_di_3_giorni_fa}   # cosa preparare nel browser prima di registrare

if __name__ == "__main__":
    out = sys.argv[1]
    for nome in sys.argv[2:] or PAGINE:
        f, url, sel = PAGINE[nome]
        try:
            registra(nome, f"{LOCALE}/{url}", f, out, sel, geo=(nome == "home"), prepara=PRIMA.get(nome))
        except Exception as e:
            print(f"{nome}: ERRORE {e}", flush=True)

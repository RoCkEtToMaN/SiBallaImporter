# SiBalla – note per Claude

Progetto "Dove siBalla stasera?": un importer C# raccoglie gli eventi swing nello Google Sheet, il sito
(https://siballa.pages.dev) e l'app SiBalla li mostrano. Si lavora in italiano.

Cronologia, decisioni recenti e lavori aperti (passaggio tra postazioni, da aggiornare a fine sessione):
@HANDOFF.md

## Struttura
- `SiBallaImportingData/`: importer .NET (cerca eventi online → Sheet → email → DB Appwrite). Opzioni da riga di
  comando in `Utils/AppSettings.cs`, ricette commentate in cima a `appsettings.json`.
- `sito/`: sito statico su Cloudflare Pages (+ `sito/functions/` per Bacheca, Clandestini, statistiche).
  `sito/esporta_sheet.py` trasforma lo Sheet nel JSON del sito.
- `.github/workflows/`: `importatore.yml` (giro completo orario, usa il codice di `master`), `sito.yml` (pubblica il sito).
- Liste di lavoro: `ToDo.txt` (importer), `sito/nicetohave.txt` (sito), `HOWTO.md` (istruzioni per l'utente).

## Git
- Il push in HTTPS da Windows richiede `git -c http.sslBackend=schannel push` (con openssl fallisce).
- Rami: `master` = sito pubblico + giro completo orario; `anteprima` = versione di prova su https://anteprima.siballa.pages.dev
  (login Cloudflare Access). Le novità si fanno su `anteprima`; su `master` solo quando l'utente lo chiede.
  Dopo il merge riallineare `anteprima` a `master`.

## Sito
- Pagine non ancora pubbliche: `<script src="riservata.js">` nel `<head>` (sul pubblico rimandano alla home).
  Per pubblicarle: togliere quella riga e mettere `pubblica: true` alla voce in `sito/menu.js`.
  In `esporta_sheet.py`, `NOVITA_PUBBLICHE` accende sul pubblico le parti nuove dell'export.
- A ogni rilascio su `master` con qualcosa di visibile: nuova voce IN CIMA a `NOVITA` in `sito/novita.js`.
  Versione numerica MAGGIORE.MINORE.CORREZIONE.BUILD (funzioni nuove → 1.2.0.0, ritocchi → 1.1.2.0).
  `sito.yml` legge la prima `versione:` di `novita.js` e la mostra nel piede (`sito/piede.js`).
- `sito.yml` copia solo `sito/*.html|css|js`, `robots.txt`, `logo-app.svg` e `og*.png`: altri file vanno aggiunti lì.
- `sito/robots.txt` (08/12/2026): aperto ai motori di ricerca, chiuso alle raccolte per addestrare AI. Non elencarci le pagine nascoste.
  `sito/404.html`: senza, ogni indirizzo sbagliato rispondeva con la home.
- "Nuovi dalla tua ultima visita" (`sito/nuovi.js`, solo localStorage; un nuovo smette di esserlo quando lo guardi o ci clicchi) e "⚑ Qualcosa non va?" (`api/segnala.js`, `lib/segnalazioni.js`,
  `/segnalazioni-admin`, tabella D1 `segnalazioni_eventi`; `segnalazioni` è quella dei messaggi di Bacheca): su `anteprima` dall'08/12/2026.
- Proposte (`sito/proposte.html`, `api/proposte.js`, `lib/proposte.js`, `/proposte-admin`, tabelle D1 `proposte`, `voti_proposte`, `proposte_opzioni`,
  `proposte_opzioni_voti`, su `anteprima` dal 23/12/2026), in attesa finché non le approva chi amministra. Due tipi: "idea" (si vota con ▲, un voto
  per browser) e "clandestino" (città + ultimo giorno di voto + date con luogo che chiunque aggiunge e vota, anche più d'una). Dal giorno dopo
  l'ultimo giorno di voto la data più votata (a parità la più vicina) diventa DA SOLA un clandestino pubblicato (`decidiClandestini`, chiamata da
  `/api/proposte`, `/api/clandestini` e `/proposte-admin`; email "🎷 Clandestino deciso"). Decisione dell'utente del 23/12/2026: automatico, subito visibile.
- Video how-to: pulsante "▶ Come funziona" da `sito/howto.js` (elenco `VIDEO`), file in `sito/video/howto-<pagina>.mp4|jpg`,
  rifatti con `sito/video/copioni.py` (istruzioni in cima). Se una pagina cambia molto, rifare il suo video.
  Reel per Instagram (1080×1920): `sito/video/social.py` → `sito/video/social/` (non vanno sul sito).
- Icona dell'app: Flaticon, licenza gratuita, autore Magnific → citazione in `ICONA` in `sito/piede.js`.

## Database Appwrite
- Resta (deciso il 14/11/2026: non sostituirlo con un JSON su Cloudflare). L'app non è ancora sugli store.
- Ogni collezione (`serate`, `workshop`) ha un solo documento, ID `corrente`, sovrascritto con `UpsertDocument`.
- Se nessuna riga dello Sheet è confermata, il DB non viene toccato (niente app vuota).

## Google Sheet
- ID `1USp-VdikKPfroZWQ3-f5B7tOb5PcoOb4iJTfx2WOQOo`, schede `Serate` e `Workshop`: riga 2 = intestazioni, dati dalla 3.
- Colonna "Luogo verificato": vuoto/`ok` = confermato, `nuovo` = aggiunto e swing per Gemini, `gemini` = indirizzo
  trovato da Gemini, `da verificare` = non va su sito/DB (riga arancione), `no` = scartato,
  `annullato` = come `no` ma non insegna niente (nel codice `no` + `Event.Annullato`),
  `workshop` = workshop/corso copiato nella scheda Workshop, `mercatino` = mercatino vintage: fuori da DB/calendario/email, il sito lo mette in Bacheca (`mercatini.json`). Lo scrive
  Gemini sulle righe nuove; a ogni giro con `--excel` diventano `mercatino` anche le "da verificare" con nota "Gemini: Mercatino...".
- Le intestazioni di C, D e degli stili (Serate I–L, Workshop I–P) sono `ARRAYFORMULA`: un valore scritto sotto
  le blocca (`#REF!`). Non incollare righe intere da una scheda all'altra (vedi `HOWTO.md`); i giri con `--excel`
  svuotano da soli i valori fissi (max 20 per colonna).
- Lo Sheet deve fare da storico: le righe passate restano (nessun codice le cancella). Contiene eventi solo
  dall'8/11/2026 perché quel giorno è stato fatto un reset: i mesi prima sono nel `backup-sheet-*.json` del PC di casa
  o nella cronologia versioni dello Sheet.
- `--reset-excel` (solo dal PC) prima copia Serate e Workshop nello Sheet come "Backup Serate AAAA-MM-GG hh.mm"
  (+ JSON locale), poi svuota solo quelle due schede. Il sito salta le schede "Backup ...".
- Lettura da qui: service account `googlesheet@siballa.iam.gserviceaccount.com`, chiave in
  `SiBallaImportingData/Resources/siballa-a91afa101ace.json`. Python: `py` + venv nella scratchpad con
  `google-auth requests`, riusando le funzioni di `sito/esporta_sheet.py`. La Drive API non è abilitata: altri
  file si leggono solo se condivisi con il service account e passati per link.
- Non scrivere nello Sheet senza una richiesta esplicita dell'utente.

## Importer dal PC
- Su questo PC mancano le chiavi di Gemini e Appwrite (ci sono sul PC di casa e su GitHub).
- Gemini piano gratuito: quota GIORNALIERA per modello (23/11/2026: 500 richieste al giorno per gemini-flash-lite). Quando finisce,
  `GeminiHttp` non riprova più e segna il modello come esaurito per il resto del giro (`QuotaFinita`); l'agente si ferma (⏸️).
  `AGENTE_MODELLO` (Variable) darebbe all'agente un'altra quota, ma il 23/11/2026 non c'era un modello adatto: gemini-flash-latest
  troppo lento/sovraccarico (503, timeout 90 s), gemini-2.5-flash-lite ritirato (404). Quindi niente AGENTE_MODELLO e INDIRIZZI_AGENTE_MAX=5.
- Tavily (ricerca web dell'agente, secret `TAVILY_API_KEY`, piano gratuito 1000 crediti/mese senza carta): max 30 ricerche al giorno e
  900 al mese (`Import:TavilyMaxGiorno/Mese`), contate in `out/tavily-uso.json` che il giro orario conserva con la cache (`DATA_FILES`).
- `Utils/SitiEsclusi.cs`: siti che nel robots.txt vietano i lettori automatici (swingdance.app): l'importer non li apre.
- `--no-push`: il dizionario dei luoghi torna nel repo senza commit né push. Senza, il push automatico del dizionario
  parte solo da `master` e solo se non ci sono altri commit non pubblicati.
- Memoria delle serie (`Service/MemoriaSerie.cs`): le decisioni dell'utente in "Luogo verificato" sulle altre date
  della stessa serie decidono le date nuove al posto di Gemini; impara solo dai valori scritti da lui (non dai `no`
  con nota "Gemini:"/"Memoria:"). Ogni giro con `--excel` la applica anche alle righe future; anteprima `--memoria-serie`.
  Chiave della serie: `MemoriaSerie.TitoloSerie` = NormalizeTitle senza mesi né ordinali (NormalizeTitle non va cambiato:
  serve agli id delle immagini e al dizionario). Gemini risponde con un solo `tipo`: serata / serata_e_workshop (anche festival e weekend con serate: su entrambi i fogli) / workshop (solo didattica) / mercatino / altro.
  Per la serie (non per l'organizzatore) una conferma nella scheda Workshop vale come voto `workshop`.
  Per organizzatore: >= 2 date decise da lui tutte uguali (`no`/`mercatino`/`workshop`) e nessuna conferma -> vale per i suoi eventi nuovi.
  Parole imparate (24/11/2026, `MemoriaSerie.ImparaParole`): parola/coppia del titolo in >= 5 suoi `no` di >= 6 organizzatori e in nessun
  evento tenuto (conferma o tacito passato) -> `no`; non se il titolo nomina uno stile del calendario (`AgenteVerifica.StileDelCalendario`)
  o serie/organizzatore hanno conferme. Con 3 organizzatori uscivano "paris"/"open"/"cours": non abbassare. Elenco in `data/regole-imparate.md`
  (committato dall'importatore e dal giro notturno), righe 🧠 nell'email notturna. L'utente vuole che impari da solo e glielo mostri.
  Per gli eventi che non decide, passa a Gemini la "storia organizzatore" (conteggi + titoli d'esempio) come indizio.
- Stato `workshop` (solo Serate): workshop/corso finito in Serate. Ogni giro con `--excel` lo copia in Workshop (`nuovo`, nota
  "Spostato da Serate (riga N)", che la memoria ignora); la riga in Serate resta come traccia, fuori da DB/sito/email.
- Stato `serata+workshop` (solo Serate, lo scrive solo l'utente): pratica/ripasso/lezione + serata. Vale come conferma
  (DB/sito/email) e la riga viene copiata in Workshop (nota "Copiata da Serate"). Gemini (tipo `serata_e_workshop`) e la
  memoria non lo scrivono: mettono `nuovo` in Serate + copia (`Event.AncheWorkshop`).
- Agente di verifica (`Service/AgenteVerifica.cs`, ricetta 13): Gemini con function calling (leggi_pagina, cerca_nello_sheet,
  proponi), con un tetto di passi e di pagine per riga. Propone lo stato di "Luogo verificato" e non scrive mai nello Sheet.
  `--agente-verifica` = righe future in attesa, `--agente-prova` = confronto con le righe già decise, `--agente-indirizzi-prova` =
  ritrova i luoghi già noti (km). Cerca anche l'indirizzo (verifica_indirizzo con Photon; cerca_web = ricerca Google di Gemini, solo con
  `Gemini:UseGoogleSearch`, oppure Tavily con `TAVILY_API_KEY`). DuckDuckGo e simili bloccano i bot: non usarli. `--agente-dizionario[-scrivi]`:
  luoghi mancanti -> voce dell'evento nel dizionario (non verificata, Source "agente") + Sheet "gemini"; con "ok" diventa verificata.
  Workflow "Agente verifica" (modo dizionario + scrivi: da lanciare su master, perché fa il commit del dizionario).
  Nel giro orario: variabile del repo `INDIRIZZI_AGENTE=true` -> l'agente sostituisce la ricerca semplice di `--indirizzi`
  (max `INDIRIZZI_AGENTE_MAX`, default 5, eventi per giro; `AGENTE_MODELLO` = altro modello Gemini con la sua quota gratuita);
  i luoghi già trovati dall'agente (`FindAgente`) si riusano senza Gemini, e prima dell'agente il locale scritto nel titolo ("@ X",
  "(X)", "presso X") si cerca sulla mappa senza Gemini (`LocaliNelTitolo`, controlli in `LocaleGiusto`).
  Poi `Service/RicercaLuogo.cs` (dal 23/11/2026, al posto dell'agente a più passi): pagina del link + Tavily -> UNA chiamata Gemini con
  locale, via e citazione testuale -> il codice controlla che la citazione sia nei testi e contenga la via, poi Photon. Mai la sede
  dell'organizzatore senza una fonte su quell'evento (caso GheswingerS: sede a 5 km dalla festa).
  Delle prime 2 pagine dei risultati Tavily (non social) legge tutto il testo, piè di pagina compreso, e la pagina "Contatti/Dove siamo"
  dello stesso sito, tenendo i pezzi intorno alle parole da indirizzo (`LeggiPerIndirizzoAsync`): il riassunto di Tavily spesso non ha la via.
- Controllo qualità (`Application/ControlloQualita.cs`, `--agente-qualita`, workflow "Agente verifica" modo qualita, ogni notte alle 3:30
  da solo): doppioni nella stessa scheda (anche lettere "decorate"), date sospette, serie contraddittorie, dati mancanti.
  Festival e weekend CON serate stanno su entrambi i fogli (decisione del curatore): non sono doppioni, e per l'agente sono serata+workshop.
  Per primo (`Application/CorreggiCitta.cs`, 02/12/2026) corregge nella colonna F le città che sono province/regioni/contee
  ("Metropolitan France", "Ile-de-France", "Monza e Brianza") con la città dalle coordinate (`OfflineGeocoder.CittaDaCorreggere`:
  GeoNames sopra 15.000 abitanti, niente quartieri PPLX; resta ogni località dell'elenco dei CAP e in Italia ogni città italiana),
  nota "Agente: città corretta da …" in F; in Italia solo entro 5 km, il resto sono righe "🏙️ da vedere" nell'email. Righe future e passate.
  Solo controlli nel codice, niente Gemini. Di notte CANCELLA i doppioni sicuri (stessa scheda, giorno, città e titolo uguale, o
  titolo simile con stesso link/organizzatore; tiene la riga decisa dal curatore o con più dati); il resto sono proposte per email.
  Note "Agente: …" = del programma, la memoria delle serie le ignora. Lo Sheet non ha una colonna per l'orario.
- Stili da confermare (`Service/ConfermaStili.cs`, `--agente-stili[-scrivi]`, ogni notte max 40 celle, prima del controllo qualità che
  cancella righe): celle H lilla -> pagina del link -> 1 chiamata Gemini con citazione -> conferma (via il lilla) o corregge H, nota
  "Agente: …". Senza prove nella pagina la cella resta lilla. Le celle confermate/corrette il dizionario degli stili le impara.
- Righe "da verificare" (`ImportCommands.AgenteDecideAsync`, `--agente-decide[-scrivi]`, ogni notte max 20, prima del controllo qualità):
  sicurezza alta -> pubblica ("nuovo"/serata+workshop/workshop/mercatino) o scarta ("no", col freno); il resto resta al curatore con
  "Agente: proposta …" in fondo alla nota, mostrata nella sezione "Eventi da verificare" dell'email (🤖 secondo l'agente).
  Le righe che il curatore decide prima della notte non vengono toccate.
  Valuta anche le righe "workshop" di Serate decise da Gemini (nota "Gemini…", future): festival/weekend con serate -> serata+workshop
  (regola del 23/11/2026); mai "no" su queste, sono già pubblicate in Workshop.
  Freno sul "no": se il titolo (o lo stile in H, solo se non lilla/dedotto) nomina uno stile del calendario -> resta da verificare.
  Quando l'importatore toglie l'arancione alle righe controllate cancella solo le note "Gemini…", non quelle del curatore.
  Anche nel giro orario, prima dell'email: max 3 righe per giro (`AgenteDecideOrario`, Variable `AGENTE_DA_VERIFICARE`, accesa di default;
  `AGENTE_DA_VERIFICARE_MAX`). Ordine: future dalla data più vicina (sono quelle dell'email, prossimi 7 giorni); di notte, dopo
  20 future, anche 20 passate dalla più recente (`AgenteDecidePassateMax`). Quota Gemini a regime: ~300-370 richieste/giorno su 500.
- Le impostazioni con spazi, a capo o virgolette in più (es. Variable "true ") vengono ripulite in `AppSettings.Load`: il 23/11/2026
  l'importatore #103 si era fermato su `Import:IndirizziConAgente`.
- `EventIdentity.Same`: stesso giorno + stesso titolo + stesso link = stesso evento anche con città diversa (fino al 23/11/2026 il
  Gothenburg Rhythm Camp veniva riaggiunto a ogni giro perché la città nello Sheet era la regione).
- Registro delle decisioni: `data/registro-decisioni.json` (`Utils/RegistroDecisioni.cs`): stato deciso da Gemini/memoria/agente per
  ogni riga; ogni notte il confronto con lo Sheet trova correzioni e decisioni del curatore (sezione ✍️ dell'email notturna). Lo
  committano l'importatore e il giro notturno. Base per proporre nuove regole (punto 3, da fare).
  Dal 23/12/2026 anche le conferme (Tipo `conferma`: "ok"/"sì"/vuoto su "nuovo"/"gemini") e la pagella di chi decide (righe 📊,
  `RegistroDecisioni.Pagella`): % di sbagliate solo sulle righe guardate dal curatore. Il curatore guarda sempre i "no" del programma:
  non corretti dopo 3 giorni = confermati (`GiorniPerVedereUnNo`). Test: `dotnet run --project tests/RegistroDecisioni`.
- Stile "Rhythm 'n' Blues" (24/11/2026, chiesto dal curatore): in `StiliEvento.Nomi` (+ R&B, RnB, Rhythm & Blues, …, regex
  `StiliEvento.RhythmNBlues`); "Blues" da solo non scatta più dentro "Rhythm 'n' Blues". Sul sito: sinonimi in `sito/index.html` e glossario in `sito/storia.html`. Nel DB è `StileEvento.RhythmNBlues` = 11: l'app (SiBallaApp, cartella fuori da git) ha gli stessi numeri espliciti (Charleston=8 … RhythmNBlues=11) e i nomi in `DiscoverViewModel.StyleName`.
  Il Rock 'n' Roll NON è uno stile: la parola "rock" (e jive, fifties) non fa più dedurre Boogie Woogie; serate solo rock'n'roll = no
  (regola in data/regole-curatore.md).
- Indizi imparati (punto 3, 02/12/2026, `Service/ProposteRegole.cs`, anteprima `--proposte-regole`): ogni notte il giro "Agente verifica"
  scrive `data/regole-proposte.md` ("Cosa sto imparando"): parole del titolo decise dal curatore sempre allo stesso modo sotto la soglia
  delle regole fisse (no: >= 3 eventi di >= 3 organizzatori; mercatino/serata+workshop: >= 2 organizzatori; workshop: >= 5), correzioni
  raggruppate e lavoro del curatore per settimana. Gli indizi entrano DA SOLI nelle istruzioni di Gemini e dell'agente (dopo le regole del
  curatore, `RegoleCuratore.PerPrompt`): il curatore non deve copiare niente (decisione del 02/12/2026). Email notturna: ogni notte 🆕 imparato /
  ❌ dimenticato, il lunedì il riepilogo 📋. Zittire: parola in `data/proposte-ignorate.txt` o un evento con quella parola confermato.
  Saltati: stagioni/feste, parole già imparate o scritte, i "no" già spiegati da una regola (senza questo uscivano "cours"/"lesson" dalle
  serate West Coast), le conferme della scheda Workshop. Test: `dotnet run --project tests/ProposteRegole`.
- Casi simili (08/12/2026, `Service/CasiSimili.cs`): le decisioni del curatore più vicine per parole del titolo e organizzatore (coseno con idf,
  soglia 0,30) vanno come esempi nelle istruzioni di Gemini e dell'agente: impara dal primo caso, senza richieste in più. Non decidono da
  soli: sulle decisioni passate 91% giusti contro 78% di "pubblica sempre", ma 14 scarti sbagliati su 63. Non insegnano i "no" con uno stile
  del calendario o con lo stesso titolo pubblicato altrove (doppioni tolti).
  Ricontrollo notturno (`AgenteRicontrollaAsync`, max 5 righe `nuovo`/`gemini`, prima le sospette): se l'agente non è d'accordo scrive
  "Agente: proposta …" nella nota; lo stato NON cambia. Il curatore risponde nella cella: `sì` (non `ok`, che blocca anche l'indirizzo) / no / mercatino / workshop.
  Chi ha scritto il valore lo dice `MemoriaSerie.ScrittoDalProgramma` (confronta il valore con quello nella nota), non l'inizio della nota.
  Test: `dotnet run --project tests/CasiSimili`. Attenzione: `tests/ProposteRegole` riscrive `data/regole-imparate.md` (ripristinarlo).
- Regole del curatore: `data/regole-curatore.md` (righe "- " sotto i titoli "## "), lette da `Utils/RegoleCuratore.cs` e aggiunte alle
  istruzioni della classificazione (SwingEventClassifier) e dell'agente; valgono più delle regole generali. Il curatore le modifica da GitHub.
- Comandi una tantum: `--pulisci-lezioni[-scrivi]`, `--riclassifica-sheet[-scrivi]`, `--riclassifica-storico[-scrivi]`
  (senza `-scrivi` = anteprima). Il terzo si lancia anche da GitHub: workflow "Riclassifica storico".

## Storico nello Sheet
- Il 14/11/2026 sono state rimesse 1.114 righe passate (1/8 – 7/11/2026) recuperate dalle 118 versioni dello Sheet
  (Drive API, ora abilitata): stato "storico" = mai controllate, "da verificare" = altri balli o non controllate allora.
- Righe passate: non vanno su DB, sito né email; "storico" non insegna niente al dizionario (luoghi e stili).
- Prima dell'agosto 2026 lo Sheet aveva poche righe a mano, e diverse con l'anno sbagliato (eventi 2027 segnati 2026).

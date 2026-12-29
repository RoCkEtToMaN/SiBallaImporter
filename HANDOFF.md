# HANDOFF – cronologia e passaggio di consegne

Per riprendere il lavoro da un'altra postazione: dopo il `git pull` dire a Claude
"leggi HANDOFF.md e CLAUDE.md e continuiamo". Le regole stabili del progetto sono in `CLAUDE.md`;
qui ci sono la cronologia, le decisioni e i lavori aperti. Aggiornato il **23/12/2026**.

## Dove eravamo rimasti (01/12/2026)
- Ramo `anteprima`, molti commit in più di `master` (notifiche Firebase, Per te, preferenze e sincronizzazione,
  guida, Impara dai filtri, La mia zona, Segui, Primi passi, Azzera che riparte da zero, pulsante "⚙️ Preferenze" grigio nella barra).
  Provato dall'utente. **Non portare ancora nulla sul pubblico**: il merge su `master` solo quando lo chiede
  (allora: voce `1.4.0.0` in `sito/novita.js`, host in `sito/functions/api/preferenze.js`, pagine pubbliche, riallineare `anteprima`).
- Notifiche push Android: arrivate e collaudate su un telefono vero (01/12/2026); da rifare un giro di prova più avanti.

## SideBalla (29/12/2026, solo su `anteprima`)
- Pagina riservata `/sideballa`: puntate con storia, video, brani (player YouTube), esercizio e prossime serate dello stesso stile da `eventi.json`.
- I testi sono in `sito/sideballa-dati.js` (una puntata = un blocco), la pagina in `sito/sideballa.html` e `sito/sideballa.js`.
- Senza `?id=` la pagina mostra l'elenco. Puntate: "La battaglia del Savoy", "Frankie Manning, due vite in pista". Da rivedere: testi e video, e l'esercizio "Prova" (`bozza: true` mostra l'avviso).
- Il centro della puntata è il **podcast**; video, foto, musica, testi e persone sono schede facoltative (decisione dell'utente del 29/12/2026).
- Ricerca, testi e voce li fanno le persone del progetto, non Claude. L'audio e i testi attuali sono segnaposto (`esempio: true` mostra l'avviso).
- Per mettere la puntata vera: mp3 mono 64–96 kbps in `sito/puntate/` (max 25 MB), nome del file in `podcast.file`, chi parla in `podcast.voci`, togliere `esempio`.
- Niente brani protetti dentro il podcast; foto solo con licenza e credito; dei testi delle canzoni solo il link.
- `sito/functions/puntate/[file].js` manda l'audio a pezzi (Range), altrimenti non si può saltare avanti.
- Idee successive: "Che brano era?", brano della settimana da votare, "Batti il tempo" (BPM).

## Preferenze e consigli "Per te" (01/12/2026, solo su `anteprima`)
- Il sito impara dai filtri (stile, scuola, città, regione, scheda Serate/Workshop) e dai clic sugli eventi (Info, Mappa,
  Calendario, Condividi, Salva → scuola e giorno della settimana): una "visita" per sessione, abitudine dopo 2 visite in 90 giorni.
- Avviso "Cerchi spesso …: vuoi riceverne i consigli?" (Segui / No, grazie = dimentica / × = non ora) sotto gli stili.
- Scheda **"Primi passi"** (`#primiPassi`, `primiPassi()` in `sito/preferenze.js`) finché non si segue niente: città facoltativa + raggio
  e stili (per numero di eventi) → Salva segue zona e stili e accende la zona; "Non ora" la nasconde su quel browser
  (`siballa-preferenze-primi-passi-chiuso`). Ha la precedenza su "Cerchi spesso". Uguale nell'app (Scopri). Da provare nel browser.
- "☆ Segui" su ogni scheda (serie, scuola, città, stili) e accanto al filtro scuola. Serie = titolo senza date/mesi/numeri + città
  (`titoloSerie` in `sito/preferenze-dati.js`) in almeno 2 giorni diversi.
- "La mia zona" (città + 0/25/50/100 km) nella modale: centro = media delle coordinate degli eventi di quella città (nessuna
  posizione personale salvata). Nei consigli fuori zona passa solo ciò che l'utente segue; nel calendario il pulsante 🏠 si accende da solo.
- Modale: per ogni gruppo seguiti + "Cerchi spesso" (Segui / Dimentica). Giorno e tipo di evento aiutano i consigli ma non bastano da soli.
- Test: `node --test sito/tests/preferenze.test.mjs`.
- App (SiBallaApp, 01/12/2026): stesso profilo e stesse regole in C# (`Service/RegolePreferenze.cs`, `Service/ProfiloPreferenze.cs`):
  se cambiano le regole in `sito/preferenze-dati.js` vanno cambiate anche lì. L'app sincronizza con `https://siballa.pages.dev/api/preferenze`:
  **al merge su `master` togliere il controllo `hostname !== "anteprima.siballa.pages.dev"` in `sito/functions/api/preferenze.js`**
  (e valutare di rinominare la tabella `preferenze_anteprima`), altrimenti la sincronizzazione dall'app resta spenta.

## Cronologia

### Notifiche push Android
- `POST /api/notifiche` gestisce il consenso con `{azione, token, dispositivo}`. `azione` vale `attiva` o `disattiva`. `token` è il codice segreto di Bacheca dal quale viene calcolata l'impronta dell'autore. `dispositivo` è il token FCM, richiesto per `attiva`. La risposta è `{ok:true}` oppure `{errore}` con HTTP 400, 409, 429 o 503.
- `POST /api/clandestini` e `POST /api/community` accettano il campo facoltativo `tokenNotifiche` e conservano solo l'impronta. La moderazione avvisa l'autore in caso di approvazione o rifiuto. Le risposte in Bacheca avvisano l'autore dell'annuncio, con un limite di un avviso ogni 30 minuti per annuncio, condiviso con l'email.
- Il backend usa il binding D1 `VISITE` e il segreto Pages `FCM_SERVICE_ACCOUNT` con il JSON del service account Firebase. L'app Android usa `google-services.json` dello stesso progetto. Configurate e collaudate su un dispositivo reale il 01/12/2026. Le istruzioni sono anche nel relativo `HANDOFF.md` dell'app.
- Verifica locale con `node --experimental-sqlite --test sito/tests/notifiche.test.mjs`.
### 21/11/2026
- Novità 1.2.1.0: mercatini vintage in Bacheca (stato `mercatino` in "Luogo verificato" → `mercatini.json`).

### 22/11/2026
- Memoria per organizzatore e stato `workshop` in "Luogo verificato".
- Gemini risponde con un solo tipo (serata / workshop / mercatino / altro); conferme nella scheda Workshop = voto `workshop` per la serie.
- `--test-gemini-sheet`: confronta Gemini con le righe già decise dal curatore.
- Stato `serata+workshop` (pratica/ripasso/lezione + serata: in Serate e copiato in Workshop).
- Agente di verifica (`Service/AgenteVerifica.cs`) con function calling + workflow "Agente verifica".
- L'agente cerca anche gli indirizzi (Photon, Tavily) e riempie il dizionario dei luoghi; nel giro orario con `INDIRIZZI_AGENTE=true`.
- Locale scritto nel titolo cercato sulla mappa senza Gemini (`LocaliNelTitolo`).

### 23/11/2026
- Quota giornaliera di Gemini finita o modello ritirato (404) → stop immediato (`QuotaFinita`).
- Tavily limitato a 30 ricerche/giorno e 900/mese (contatore `out/tavily-uso.json`).
- Ricerca del luogo in tre passi fissi (`Service/RicercaLuogo.cs`): testi → una chiamata Gemini con citazione → controlli + Photon.
  Mai la sede dell'organizzatore senza una fonte sull'evento. Lette per intero le 2 pagine migliori (piè di pagina, "Contatti").
- Controllo qualità notturno (`Application/ControlloQualita.cs`): cancella i doppioni sicuri, segnala gli ambigui.
- `EventIdentity.Same`: stesso giorno + titolo + link = stesso evento anche con città diversa (caso Gothenburg Rhythm Camp).
- Festival/weekend con serate = `serata_e_workshop`, su entrambi i fogli (decisione del curatore).
- Stili da confermare (celle H lilla) di notte con le prove della pagina (`Service/ConfermaStili.cs`).
- Impostazioni ripulite da spazi/a capo/virgolette (`AppSettings.Load`).

### 24/11/2026
- Righe "da verificare" decise dall'agente: giro orario max 3 (`AGENTE_DA_VERIFICARE`), notte max 20 future + 20 passate;
  il resto resta al curatore con il parere "🤖 secondo l'agente" nell'email.
- Freno sul "no" (stili del calendario nel titolo, senza stili dedotti/lilla); note del curatore non più cancellate con l'arancione.
- Regole del curatore in `data/regole-curatore.md` (lette da classificazione e agente).
- Registro delle decisioni `data/registro-decisioni.json` + sezione ✍️ nell'email notturna.
- Nuovo stile Rhythm 'n' Blues (DB `StileEvento.RhythmNBlues = 11`, anche nell'app); Rock 'n' Roll non è uno stile.
- Regola: vendite di scarpe/abbigliamento da ballo = mercatino.
- Memoria: regole imparate dalle parole dei titoli (`MemoriaSerie.ImparaParole`, `data/regole-imparate.md`, righe 🧠 nell'email).
- Bot Telegram AgenteRust: progetto messo in pausa (l'importer continua a scrivere `eventi-bot.json`).

### 25/11/2026
- Bacheca: condivisione dei mercatini (su `anteprima`, vedi sopra).

### 02/12/2026
- Punto 3: indizi imparati dalle decisioni del curatore, usati da soli da Gemini e dall'agente; novità ogni notte, riepilogo il lunedì.
- e-swing rifatto: eventi dallo ZIP `get-events-zip.php` (il vecchio `get-events-full.php` dà 404).
- e-swing: città vera al posto di provincia/regione (`OfflineGeocoder.CittaDalleCoordinate`, dalle coordinate + nome scritto
  dall'organizzatore); in Italia una città vera resta (Torino, Ancona), si cambiano solo province/regioni. Solo righe nuove.
- Controllo qualità notturno: corregge anche le righe già nello Sheet con provincia/regione al posto della città
  (`Application/CorreggiCitta.cs`, righe 🏙️ nell'email). Anteprima del 02/12: ~1100 righe da correggere (Ile-de-France -> Paris,
  Metropolitan France -> Bordeaux/Antibes/…, Forlì-Cesena -> Forlì), ~90 da vedere. Casi imperfetti noti: qualche arrondissement
  di Parigi, "Titchfield" -> Gosport (paesino non nell'elenco dei CAP).
- Email: gli eventi online senza nessun luogo (città "undefined", coordinate 0,0, quasi sempre esteri) non vanno più nell'email
  (solo nel log); restano quelli con una città non trovata. Email anche per righe "da verificare" diventate no/mercatino/workshop.

### 08/12/2026
- Copie dello stesso evento nello Sheet (caso InStabile, titolo in grassetto Unicode, 11/12): il giro le riaggiungeva.
  Causa: `NelloSheet` guardava solo lo Sheet di partenza, quindi le copie dello stesso giro passavano tutte; e
  `EventIdentity.Normalize` non portava il grassetto ad ASCII.
- Correzione (commit `2b7a0a3`, su `master`, push fatto dall'utente): `EventIdentity.Normalize` con NFKD;
  `EventIdentity.Unique` su `nuoviEventi` e in `PrepareToAppendToGoogleSheet`. Test in `tests/EventIdentity` (19/19).
- Pulizia manuale delle copie nello Sheet e giro completo rilanciato dall'utente: esito da verificare nel prossimo giro.
- Imparare dagli esempi (`Service/CasiSimili.cs`) e ricontrollo notturno degli eventi già pubblicati: la proposta sta nella nota dello Sheet,
  l'evento resta pubblicato, il curatore risponde nella cella. Documento di tutti gli agenti: `AGENTI.md`.
- Su `master`: `robots.txt`, pagina 404, stato `annullato` in "Luogo verificato", swingdance.app mai letto dall'importer (`SitiEsclusi`).
- Su `anteprima` (prima riallineato a `master`): "🆕 nuovi" dalla tua ultima visita e "⚑ Qualcosa non va?" su ogni evento. Provati in Chrome
  in locale; l'email ⚑ è da provare su anteprima. Test: `node --experimental-sqlite --test sito/tests/*.test.mjs`.
- Pagine per città: non si fanno, basta il filtro (decisione del curatore).
- Su `anteprima`: rifatti i video how-to di eventi, Bacheca e "2026 in numeri" (prima mostrava numeri di esempio), nuovo video `per-te`, guida riscritta
  (`sito/guida.html`). Corretti "Primi passi" (stile scelto giallo su giallo) e `2026.html` (numeri piccoli nei riquadri, pulsante "Vedi gli eventi").
- Su `master` (primo aggiornamento, ok dell'utente): `2026.html` corretta e video `howto-2026`; città contate una volta sola in `sito/numeri_anno.py`
  (erano 86 con Rome/Roma, Turin/Torino… ora 79); la schermata "E su siBalla" compare solo da 500 visitatori in su.
- Su `anteprima`: tetto ai codici nuovi della sincronizzazione (`sito/functions/api/preferenze.js`): 5 al giorno per connessione, 100 al giorno in tutto.
  Chi ha già un codice sincronizza senza limiti. Test: `sito/tests/preferenze-limite.test.mjs`.
- Su `master`: Novità 1.2.3.0 (filtro per scuola, pubblico dal 30/11 ma mai annunciato; ↗ Condividi sui mercatini; correzioni).
  Il primo deploy è fallito su Cloudflare ed è stato rilanciato a mano. Grafiche per WhatsApp in `sito/video/social/` (non committate).

### 09/12/2026
- `anteprima` pubblicata (prima era ferma ad `aae9a42`). Prove dell'utente sul sito di prova: email "[PROVA] ⚑" di "Qualcosa non va?" arrivata,
  "Primi passi" ok, codice di sincronizzazione creato dal PC ("Preferenze sincronizzate").
- Su `anteprima`: città nei menu (Primi passi, La mia zona, Segui, filtro del calendario) divise in Italia (dalla più ricca di eventi) ed Estero
  (alfabetico); prima erano 440 in ordine alfabetico. `ordinaCitta` in `sito/preferenze.js`, test in `sito/tests/preferenze.test.mjs`.
  Nell'app (Scopri → Primi passi) va fatto a parte.
- La sincronizzazione dall'app non si può provare prima della 1.4.0.0: l'app usa il sito pubblico (oggi `/api/preferenze` risponde 405)
  e il sito di prova è dietro il login di Cloudflare Access.

### 11/12/2026
- Su `anteprima`, "🆕 nuovi" più evidente (l'utente pensava che il pulsante non facesse niente: il filtro c'era, ma la lista cambiava
  più in basso): acceso diventa "🆕 Solo i N nuovi ✕" e porta in vista la lista, che inizia con una barra gialla "N eventi aggiunti
  dalla tua ultima visita · Mostra tutti"; le schede nuove hanno il bordo giallo e il bollo "NUOVO" sull'immagine (senza immagine sopra
  il titolo), anche in "Per te". Classe della scheda `ev-nuovo` (`.nuovo` è già del menu, `sito/menu.css`). Da provare dall'utente.
- Poi, su richiesta dell'utente, un nuovo smette di esserlo quando lo guardi (`letto()` in `sito/nuovi.js`, elenco `letti` in localStorage,
  azzerato a ogni visita nuova): clic sulla scheda = via subito bollo e bordo; scheda per 1 secondo sullo schermo (metà visibile) = il
  contatore scende subito, il bollo resta fino al prossimo ridisegno. Con "Solo i nuovi" acceso la lista resta quella del clic (`fotoNuovi`)
  finché non si preme "Mostra tutti". Provato in Chrome headless (PC e telefono).

### 23/12/2026
- Su `anteprima`: pagina riservata **`/proposte`** (idee dei visitatori, votate con ▲) e gestione su `/proposte-admin?chiave=STATS_KEY`.
  Stesso database D1 `VISITE` (tabelle `proposte` e `voti_proposte`), nessuna impostazione nuova su Cloudflare. Una proposta nuova resta in attesa
  (la vede solo chi l'ha scritta) e arriva un'email; da lì Approva / In programma / Fatta / Togli e una risposta pubblica. Un voto per browser
  (codice segreto di Bacheca), si può togliere; chi propone vota la sua idea. Mentre si scrive, la pagina mostra le proposte simili ("Forse c'è già").
  Limiti: 3 proposte e 100 voti al giorno per rete, 30 proposte in attesa in tutto, Turnstile se acceso, doppioni esatti rifiutati.
  Provata in Chrome headless in locale (PC e telefono). Test: `node --experimental-sqlite --test sito/tests/proposte.test.mjs`.
  Da provare su `anteprima` dall'utente. Per pubblicarla: togliere `riservata.js` da `sito/proposte.html` e `pubblica: true` in `sito/menu.js`.
- Poi, su richiesta dell'utente, proposte di tipo **clandestino** ("🎷 Organizza un clandestino"): nome, città, ultimo giorno di voto (tra 2 giorni
  e 2 mesi) e da 1 a 5 date con luogo (ora facoltativa). Dopo l'approvazione chiunque aggiunge date (max 15, dopo l'ultimo giorno di voto, entro 3 mesi)
  e ne vota quante vuole; chi aggiunge una data la vota. Dal giorno dopo l'ultimo giorno di voto la data più votata (a parità la più vicina) diventa
  da sola un clandestino già approvato (`stato = 'ok'` nella tabella `clandestini`, coordinate da Photon, link alla proposta) e arriva un'email;
  senza date ancora valide la proposta passa a "no". In `/proposte-admin`: "🎷 Decidi ora" e il cambio dell'ultimo giorno di voto.
  Le "opzioni" di solo testo del commit `e067532` sono state tolte (non erano quello che l'utente voleva, e le opzioni scritte nel modulo andavano perse):
  sul database di prova possono restare le loro tabelle `opzioni_proposte` e `voti_opzioni`, non più usate. `coordinate()` spostata in `lib/clandestini.js`.
  9 test in `sito/tests/proposte.test.mjs`, 48 controlli in Chrome headless (PC e telefono). Da provare su `anteprima` dall'utente.
- I test `.cjs` del sito (musica e community-admin) hanno 7 errori già presenti nell'ultimo commit: da guardare a parte.
- Importatore: **pagella di chi decide** (righe 📊 dell'email notturna). Il registro ora salva anche le tue conferme ("ok"/"sì"/vuoto su
  "nuovo"/"gemini"), così la % di errori è calcolata solo sulle righe che hai guardato. I "no" che lasci per 3 giorni contano come
  confermati: hai detto che li guardi sempre. Sulla copia del registro del 09/12 (prima delle conferme): agente 1 sbagliata su 77
  guardate (un "no" a un evento buono), memoria 0 su 101, Gemini nessuna guardata. Alla prima notte dopo il merge su `master` arrivano
  le conferme già nello Sheet e anche Gemini ha i suoi numeri. Test: `dotnet run --project tests/RegistroDecisioni`.

### 27/12/2026
- **1.4.0.0 con uscita programmata** (deciso dall'utente): merge su `master` fatto il 27/12 (dal 30 l'utente è all'estero senza PC), funzioni visibili da sole
  dal 31/12 a mezzanotte (ora italiana). `sito/uscita.js` (`DAL`) spegne sul pubblico Per te, Segui, Salva, Preferenze, La mia zona, filtro città,
  🆕 nuovi e ⚑; stessa data in `menu.js` e `guida.html` (guida pubblica) e in `novita.js` (`tests/uscita.test.mjs` controlla che coincidano).
  Per spostare l'uscita: cambiare la data nei quattro file. Provata in Chrome headless fingendo il 30 e il 31 sul sito pubblico.
- `/api/preferenze` risponde anche sul pubblico, tabella `preferenze` (prima `preferenze_anteprima`): i codici di prova vecchi vanno ricreati.
- Storie Instagram in `sito/video/social/storia-1.4.0.0-1..6.png` pubblicarle dal 31/12.
- "2026 in numeri" su Instagram (reel mai pubblicato finora): il 30/12 rifare reel e storia con i numeri di quel giorno, vedi `sito/video/reel-2026/LEGGIMI.md`.
  Escono in `sito/video/social/` (`reel-2026.mp4`, copertina, `storia-2026.png`); il 31 si pubblicano prima delle storie delle novità.
  Lo fa da solo GitHub (`.github/workflows/reel-2026.yml`): dal 30/12 alle 15, dopo un giro del sito, rifà tutto e lo manda per email all'utente;
  a invio riuscito mette il tag `reel-2026-inviato` e non ripete. Dopo il 2/1/2027 il workflow si può cancellare.

## Decisioni importanti (da rispettare)
- **Meglio un evento sbagliato pubblicato che uno vero nascosto**: nel dubbio l'agente pubblica o lascia al curatore, mai "no" da solo se c'è dubbio.
- **Il curatore controlla solo ogni tanto**: nessun flusso deve aspettare il suo "ok"; l'agente non scrive mai "ok" al posto suo.
- **Obiettivo**: l'agente deve gestire da solo la validità dello Sheet; le regole le impara dai sì/no del curatore e gliele mostra
  (email notturna, `data/regole-imparate.md`), senza chiedere approvazione.
- Il DB Appwrite resta (deciso 14/11/2026).
- Versione del sito MAGGIORE.MINORE.CORREZIONE.BUILD, nuova voce in cima a `NOVITA` a ogni rilascio visibile.
- Novità su `anteprima`, su `master` solo quando lo chiede l'utente.
- Gemini gratuito: niente `AGENTE_MODELLO`, `INDIRIZZI_AGENTE_MAX=5`, ~300-370 richieste/giorno su 500.

## Da fare / idee aperte
1. Ricontrollare le email notturne "Agente verifica (qualita)": doppioni cancellati, stili confermati, righe decise, regole 🧠 imparate.
2. **Punto 3** fatto il 02/12/2026 e portato su `master` (indizi imparati, vedi CLAUDE.md). Guardare le prime email (🆕/❌ ogni notte,
   📋 il lunedì) e, se servono, ritoccare le soglie. Controllo automatico delle righe `nuovo`/`gemini`:
   fatto l'08/12/2026 e portato su `master` (casi simili + ricontrollo notturno, vedi CLAUDE.md e AGENTI.md). Non ancora provato con Gemini: guardare le prime email
   (righe "🤖 già pubblicata") e la quota (⏸️).
3. **Scopritore di eventi** (da rivedere insieme): agente che trova fonti nuove.
4. Notifiche push: nuovo giro di prova.
5. **Eventi consigliati ("Per te", preferenze, Segui, La mia zona, Primi passi), "🆕 nuovi" e "⚑ Qualcosa non va?" su `master`**: oggi sono solo su `anteprima`.
   Passi: merge di `anteprima` in `master`; voce `1.4.0.0` in cima a `NOVITA` (`sito/novita.js`); togliere il controllo
   `hostname !== "anteprima.siballa.pages.dev"` in `sito/functions/api/preferenze.js` (altrimenti l'app resta senza sincronizzazione)
   e valutare il nome della tabella `preferenze_anteprima`; scegliere le pagine pubbliche (`pubblica: true` in `sito/menu.js`, via `riservata.js`);
   riallineare `anteprima` a `master`. Prima verificare che il sito su `anteprima` sia completo (il commit `aae9a42` dice che era stato cancellato per errore da un merge).
   Il push su `master` solo su richiesta esplicita dell'utente.
   12/12/2026: l'utente l'ha chiesto, poi ha preferito aspettare domenica 13/12 (merge annullato, niente pubblicato).
   **15/12/2026: rimandato a mercoledì 16/12 sera** (ricontrollato il 15: merge di prova senza conflitti, 29 test del sito su 29). Piano proposto:
   tabella rinominata `preferenze` (perde solo il codice di prova del 09/12); `/guida` pubblica con `pubblica: true`, nascondendo sul
   pubblico i link a scuole/musica/artisti/storia (ancora riservate); le altre pagine riservate restano com'erano. Il merge è pulito
   (su `master` dopo l'ultimo allineamento solo commit automatici). Nota: il `master` locale di questo PC ha 2 commit di documenti
   (`de48c5e`, `265c617`) mai pushati su `origin/master`, ma sono già dentro `anteprima`: col merge arrivano lo stesso.
   Dopo il rilascio, da provare: sincronizzazione tra app e sito con un codice NUOVO creato sul pubblico (quello creato su `anteprima`
   vale solo se Preview e Production usano lo stesso database D1), "🆕 nuovi" e il tetto ai codici nuovi.
6. **Giro notturno in ritardo**: GitHub fa partire lo schedule di "Agente verifica" (`30 2 * * *`, le 3:30) con 8-17 ore di ritardo
   (dal 24/11 quasi sempre tra le 11 e le 15): l'email "notturna" arriva nel pomeriggio. Proposta: lanciarlo dallo Sheet come il giro
   orario (`sito/apps-script/AggiornaSito.gs`), con un input al posto di `github.event_name == 'schedule'`.
7. Il resto (bot Telegram, orari, righe `nuovo`/`gemini`, vecchi punti) è in `ToDo.txt` e `sito/nicetohave.txt`.
8. **Proposte** (`/proposte`): fuori dal prossimo rilascio (1.4.0.0), deciso dall'utente il 27/12/2026. Da provare a parte su `anteprima`, poi pubblicare.
   Sul pubblico è già nascosta così com'è: `riservata.js` in `sito/proposte.html` e nessun `pubblica: true` in `sito/menu.js`. Al merge non toccarle
   e non annunciarla in `NOVITA`. Il codice però arriva su `master`: `/api/proposte` risponde anche sul pubblico (le proposte restano in attesa di approvazione)
   e `/api/clandestini` chiama `decidiClandestini`. Se Preview e Production usano lo stesso database D1, un clandestino votato su `anteprima`
   verrebbe pubblicato davvero: controllarlo prima del rilascio.

## Note per l'altra postazione
- Su questo PC (lavoro) mancano le chiavi di Gemini e Appwrite: ci sono sul PC di casa e nei secret di GitHub.
- Push da Windows: `git -c http.sslBackend=schannel push`. Se è rifiutato (il giro orario ha già fatto un commit):
  `git -c http.sslBackend=schannel pull --rebase` e poi di nuovo il push.
- La memoria locale di Claude non viaggia col repo: le decisioni sopra la sostituiscono.

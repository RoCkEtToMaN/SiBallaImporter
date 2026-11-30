# HANDOFF – cronologia e passaggio di consegne

Per riprendere il lavoro da un'altra postazione: dopo il `git pull` dire a Claude
"leggi HANDOFF.md e CLAUDE.md e continuiamo". Le regole stabili del progetto sono in `CLAUDE.md`;
qui ci sono la cronologia, le decisioni e i lavori aperti. Aggiornato il **25/11/2026**.

## Dove eravamo rimasti (25/11/2026)
- Ramo `anteprima`, un commit in più di `master`:
  `4503f1b` Bacheca: "↗ Condividi" anche sui mercatini (link `/bacheca?mercatino=ID` con anteprima WhatsApp e foto).
  Da provare su https://anteprima.siballa.pages.dev, poi merge su `master` quando l'utente lo chiede
  (con eventuale voce nuova in `sito/novita.js`: oggi l'ultima è `1.3.0.0`, un ritocco sarebbe `1.3.1.0`).
  Dopo il merge riallineare `anteprima` a `master`.
- Tutto il resto è già su `master`.

## Cronologia

### Dizionario delle scuole
- Prima della pubblicazione su Appwrite, l'importatore aggiunge `IdScuola` al JSON degli eventi quando organizzatore o alias confermato identificano una scuola. Per gli omonimi usa la città solo se risolve l'ambiguità. I casi incerti restano senza ID. L'aggiornamento ordinario del documento `corrente` include il campo senza reset del database.
- In `data/DizionarioEventiInfo.json` il blocco facoltativo `scuola` contiene le scuole dell'elenco del sito. Conserva l'`id` quando correggi un nome o aggiungi un indirizzo. Compila `scuola.indirizzo` con l'indirizzo della scuola e `scuola.alias` solo con varianti confermate. Gli indirizzi delle sedi evento restano nelle voci `default` e `events`.
- L'importatore confronta gli organizzatori letti dallo Sheet e stampa `[scuole] Possibile variante` per nomi simili. Il controllo legge soltanto i dati e lascia a chi cura il dizionario la conferma degli abbinamenti.

- L'export del calendario web legge lo stesso dizionario e pubblica `idScuola` e i nomi delle scuole presenti in `eventi.json`. Il filtro Scuola si combina con gli altri filtri e aggiorna anche i risultati sulla mappa.

### Eventi seguiti
- `POST /api/eventi-seguiti` riceve `azione` e `token` nel corpo e restituisce `{ok, eventi, selezioni}`. Per aggiungere `segui_evento` usa `eventId, titolo, citta, data`. Per `segui_selezione` usa `citta, stili`, con gli stessi indici dello stile nell'app. Per rimuovere usa `smetti_evento` con `eventId` o `smetti_selezione` con `selezioneId`. `leggi` restituisce lo stato corrente.
- Le preferenze in D1 usano l'impronta privata dell'installazione già registrata per le push. L'ID stabile dell'evento deriva dal GUID della colonna facoltativa `ID evento` dello Sheet. Lo stesso GUID va conservato quando si corregge una riga. L'indice della riga, il link o la data possono cambiare.
- Questo primo passaggio salva e rimuove le preferenze. Restano da collegare il confronto delle pubblicazioni e l'invio degli avvisi per cambi di programma o nuovi eventi. Una riga assente non basta a dichiarare un annullamento.

### Notifiche push Android
- `POST /api/notifiche` gestisce il consenso con `{azione, token, dispositivo}`. `azione` vale `attiva` o `disattiva`. `token` è il codice segreto di Bacheca dal quale viene calcolata l'impronta dell'autore. `dispositivo` è il token FCM, richiesto per `attiva`. La risposta è `{ok:true}` oppure `{errore}` con HTTP 400, 409, 429 o 503.
- `POST /api/clandestini` e `POST /api/community` accettano il campo facoltativo `tokenNotifiche` e conservano solo l'impronta. La moderazione avvisa l'autore in caso di approvazione o rifiuto. Ogni nuovo messaggio in Bacheca avvisa l'autore dell'annuncio e chi ha già scritto nella discussione, se ha attivato le push. Il mittente è escluso e ciascuna installazione riceve un solo avviso. Le email restano limitate a una ogni 30 minuti per annuncio.
- Il backend usa il binding D1 `VISITE` e il segreto Pages `FCM_SERVICE_ACCOUNT` con il JSON del service account Firebase. L'app Android usa `google-services.json` dello stesso progetto. La configurazione e il collaudo con un dispositivo reale restano da fare. Le istruzioni sono anche nel relativo `HANDOFF.md` dell'app.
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
1. Provare e pubblicare la condivisione dei mercatini (merge `anteprima` → `master`).
2. Controllare le email notturne "Agente verifica (qualita)": doppioni cancellati, stili confermati, righe decise, regole 🧠 imparate.
3. **Punto 3**: proposta settimanale di regole nuove dalle correzioni del curatore (dal registro decisioni) +
   conteggio delle righe toccate dal curatore per settimana; poi controllo delle righe `nuovo`/`gemini`.
4. **Orari**: lo Sheet non ha orari (solo date). Decidere se salvarli (nella cella della data o in una colonna) e farli cercare all'agente.
5. Scopritore di eventi (agente che trova fonti nuove).
6. Bot Telegram AgenteRust: in pausa; se si riprende chiedere dove sta il codice (fuori dal repo).
7. Vecchi punti di `ToDo.txt` "Da verificare" (qualità indirizzi `gemini`, colori righe, righe sul DB) e `sito/nicetohave.txt`.

## Note per l'altra postazione
- Su questo PC (lavoro) mancano le chiavi di Gemini e Appwrite: ci sono sul PC di casa e nei secret di GitHub.
- Push da Windows: `git -c http.sslBackend=schannel push`.
- La memoria locale di Claude non viaggia col repo: le decisioni sopra la sostituiscono.

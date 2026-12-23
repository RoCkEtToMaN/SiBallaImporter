# Gli agenti di SiBalla: cosa fanno

Per: il curatore dello Sheet e chi sviluppa l'importer. Panoramica di tutti gli agenti automatici, con dove stanno nel codice,
quando girano e cosa possono fare. Le regole di dettaglio restano in `CLAUDE.md` e `HANDOFF.md`; questo file è la mappa.

## Cosa può fare il curatore

Niente è obbligatorio: se non rispondi gli agenti vanno avanti da soli. Per correggerli o insegnare basta scrivere in "Luogo verificato":

| Scrivi | Cosa succede all'evento |
|---|---|
| `sì` | va bene così: resta su sito e app |
| `ok` | come `sì`, e blocca anche l'indirizzo (è quello giusto) |
| `no` | sparisce da sito e app, e l'agente impara che eventi così non vanno bene |
| `annullato` | sparisce da sito e app senza insegnare niente: l'evento era vero |
| `mercatino` | va in Bacheca |
| `workshop` | da Serate passa alla scheda Workshop |
| `serata+workshop` | resta tra le serate e va anche nella scheda Workshop |

Passando il mouse sulla cella si legge la nota: se comincia con "Agente: proposta …" l'agente ti sta chiedendo un parere. Ogni risposta è un esempio
per gli eventi simili (punto 10). Per una regola generale: una riga "- " in `data/regole-curatore.md`.

## Principi comuni

- **Meglio un evento sbagliato pubblicato che uno vero nascosto.** Nel dubbio gli agenti pubblicano o lasciano la decisione al curatore.
- **Mai "no" da soli se c'è dubbio.** Il "no" ha un freno: se il titolo (o lo stile in H) nomina uno stile del calendario, la riga resta da verificare.
- **Nessun flusso aspetta il curatore.** Il curatore controlla ogni tanto; l'agente non scrive mai "ok" al posto suo.
- **Note degli agenti:** iniziano con "Agente: …" (o "Gemini…" per le decisioni di Gemini). Le note del curatore non vengono mai cancellate.
- **Limiti di quota:** Gemini gratuito (500 richieste al giorno per modello, circa 300-370 usate a regime); Tavily 30 ricerche al giorno e 900 al mese.
  Quando Gemini finisce la quota, l'agente si ferma e lo segnala (⏸️).

## 1. Classificazione degli eventi (Gemini)

- **Dove:** `Service/SwingEventClassifier.cs`
- **Cosa fa:** per ogni evento trovato decide il `tipo`: `serata`, `serata_e_workshop`, `workshop`, `mercatino`, `altro`.
- **Quando:** ogni giro dell'importer, sugli eventi nuovi.
- **Regole che usa:** le regole del curatore in `data/regole-curatore.md`, gli indizi imparati da `data/regole-proposte.md`, la storia
  dell'organizzatore e i casi simili già decisi dal curatore (punto 10). Le serie già decise le risolve prima la memoria (punto 2).
  Festival e weekend con serate vanno su entrambi i fogli (`serata_e_workshop`).

## 2. Memoria delle serie (`Service/MemoriaSerie.cs`)

- **Cosa fa:** le date nuove di una serie seguono le decisioni del curatore sulle altre date, senza Gemini: bastano 2 `no`, 2 conferme
  (una riga passata senza obiezioni vale mezza conferma) o 1 `mercatino`/`workshop`, se non si contraddicono.
  Impara anche dagli organizzatori: se almeno 2 date decise a mano dello stesso organizzatore sono tutte uguali (`no`, `mercatino`, `workshop`)
  e non c'è nessuna conferma, vale per i suoi eventi nuovi.
- **Parole imparate:** una parola o coppia del titolo presente in almeno 5 `no` del curatore, di almeno 6 organizzatori diversi, e in nessun evento tenuto,
  diventa regola `no`. Non scatta se il titolo nomina uno stile del calendario o se la serie o l'organizzatore hanno conferme.
  Le parole imparate finiscono in `data/regole-imparate.md` e nelle righe 🧠 dell'email notturna.
- **Impara solo dal curatore:** se il valore nella cella è diverso da quello che il programma dice nella nota, l'ha scritto il curatore
  (`ScrittoDalProgramma`, dall'08/12/2026). Prima una correzione sotto una nota del programma poteva essere ignorata.
- **Anteprima:** `--memoria-serie`.

## 3. Ricerca del luogo (`Service/RicercaLuogo.cs`, `LocaliNelTitolo` in `Application/ImportCommands.cs`)

Per gli eventi senza indirizzo, in tre passi fissi:
1. legge la pagina del link e fa una ricerca con Tavily, leggendo per intero le prime due pagine (non social) e la pagina "Contatti/Dove siamo";
2. una sola chiamata a Gemini che deve indicare il locale, la via e la citazione testuale;
3. il codice controlla che la citazione sia davvero nei testi e contenga la via, poi cerca le coordinate con Photon.

Regola ferma: **mai la sede dell'organizzatore senza una fonte su quell'evento** (caso GheswingerS: sede a 5 km dalla festa).

Prima di tutto, se il titolo contiene un locale ("@ X", "(X)", "presso X"), lo cerca sulla mappa senza Gemini (`LocaliNelTitolo`).
I luoghi già trovati dall'agente si riusano senza nuove richieste.

## 4. Agente di verifica (`Service/AgenteVerifica.cs`, ricetta 13)

- **Cosa fa:** Gemini con function calling (legge pagine, cerca nello Sheet, propone). Ha un tetto di passi e di pagine per riga.
  **Propone** lo stato di "Luogo verificato". Con questi comandi non scrive nello Sheet (tranne `--agente-dizionario-scrivi`);
  le sue proposte le usano i punti 5 e 10.
- **Comandi:**
  - `--agente-verifica`: righe future in attesa;
  - `--agente-prova`: confronto con le righe già decise dal curatore;
  - `--agente-indirizzi-prova`: ritrova i luoghi già noti (con i km);
  - `--agente-dizionario` e `--agente-dizionario-scrivi`: crea le voci mancanti nel dizionario dei luoghi (non verificate, fonte "agente") e mette "gemini" nello Sheet. Con "ok" la voce diventa verificata.
- **Workflow:** "Agente verifica" su GitHub (modo dizionario + scrivi va lanciato su `master`, perché fa il commit del dizionario).
- **Nel giro orario:** se la variabile `INDIRIZZI_AGENTE=true`, sostituisce la ricerca semplice degli indirizzi (max `INDIRIZZI_AGENTE_MAX`, default 5 per giro).

## 5. Righe "da verificare" (`Application/ImportCommands.cs`, `AgenteDecideAsync`)

- **Cosa fa:** decide le righe in arancione quando la sicurezza è alta: le pubblica ("nuovo", serata+workshop, workshop, mercatino) o le scarta ("no", col freno).
  Il resto resta al curatore con "Agente: proposta …", visibile nella sezione "Eventi da verificare" dell'email (🤖).
- **Quante:** di notte max 20 future e 20 passate; nel giro orario max 3 future (`AGENTE_DA_VERIFICARE`, `AGENTE_DA_VERIFICARE_MAX`).
- **Eventi decisi dal curatore prima della notte:** non vengono toccati.
- **Anche:** rivaluta le righe "workshop" decise da Gemini: festival e weekend con serate diventano serata+workshop.

## 6. Conferma degli stili (`Service/ConfermaStili.cs`)

- **Cosa fa:** per le celle H lilla (stile dedotto), legge la pagina del link e chiede a Gemini una citazione. Se la trova, conferma lo stile (via il lilla);
  se la pagina dice un altro stile, lo corregge con nota "Agente: …". Senza prove, la cella resta lilla.
- **Quante:** ogni notte max 40 celle. Gira prima del controllo qualità.
- Le celle confermate o corrette alimentano il dizionario degli stili.

## 7. Controllo qualità (`Application/ControlloQualita.cs`, `--agente-qualita`)

- **Quando:** ogni notte alle 3:30 (workflow "Agente verifica", modo qualità). Solo controlli nel codice, niente Gemini.
- **Cosa controlla:** doppioni nella stessa scheda (anche con lettere "decorate"), date sospette, serie contraddittorie, dati mancanti.
- **Cosa fa:**
  - **cancella** i doppioni sicuri: stessa scheda, stesso giorno, stessa città e titolo uguale, oppure titolo simile con stesso link o organizzatore.
    Tiene la riga decisa dal curatore o quella con più dati;
  - segnala gli altri casi come proposte nell'email.
- **Eccezione:** festival e weekend con serate stanno su entrambi i fogli: non sono doppioni.

## 8. Correzione delle città (`Application/CorreggiCitta.cs`)

- **Cosa fa:** nella colonna F corregge le città che sono in realtà province, regioni o contee ("Metropolitan France", "Ile-de-France", "Monza e Brianza")
  con la città ricavata dalle coordinate (`Service/OfflineGeocoder.cs`, GeoNames sopra 15.000 abitanti).
- **Regole:** in Italia accetta solo correzioni entro 5 km; il resto diventa "🏙️ da vedere" nell'email. Lascia una nota "Agente: città corretta da …".
- **Quando:** ogni notte, su righe future e passate.
- **Casi noti imperfetti:** alcuni arrondissement di Parigi, "Titchfield" → Gosport.

## 9. Proposte di regole (`Service/ProposteRegole.cs`)

- **Cosa fa:** osserva come il curatore decide le parole dei titoli. Se una parola viene decisa sempre allo stesso modo sotto la soglia delle regole fisse
  (no: almeno 3 eventi di 3 organizzatori; mercatino/serata+workshop: 2 organizzatori; workshop: 5), la scrive in `data/regole-proposte.md` ("Cosa sto imparando").
- **Usa gli indizi da solo:** entrano nelle istruzioni di Gemini e dell'agente, senza che il curatore copi niente (decisione del 02/12/2026).
- **Email:** ogni notte 🆕 imparato / ❌ dimenticato; il lunedì il riepilogo 📋.
- **Zittire una proposta:** scrivere la parola in `data/proposte-ignorate.txt`, oppure confermare un evento con quella parola.
- **Test:** `dotnet run --project tests/ProposteRegole`.

## 10. Casi simili e ricontrollo degli eventi pubblicati (`Service/CasiSimili.cs`, `AgenteRicontrollaAsync` in `Application/ImportCommands.cs`)

Dall'08/12/2026.

- **Casi simili:** quando Gemini o l'agente decidono un evento ricevono fino a 3 decisioni del curatore su eventi con parole del titolo o
  organizzatore in comune. Basta un solo esempio, e non costa richieste in più a Gemini.
- **Solo un suggerimento:** sulle decisioni passate i casi simili indovinano pubblica/scarta nel 91% dei 267 eventi (su 770) che ne hanno uno,
  contro il 78% di "pubblica sempre"; ma quando direbbero "scarta" sbagliano 14 volte su 63. Per questo non decidono da soli.
- **Cosa non insegna:** un `no` su un titolo con uno stile del calendario, o con lo stesso titolo pubblicato altrove (di solito un doppione tolto).
- **Ricontrollo notturno:** l'agente riguarda max 5 eventi futuri già pubblicati (`nuovo`/`gemini`), prima quelli simili a eventi decisi in un
  altro modo, poi i più vicini. Se non è d'accordo scrive "Agente: proposta …" nella nota di "Luogo verificato" e nell'email (🤖).
  **Lo stato non cambia: l'evento resta su sito e app.** Ogni evento si ricontrolla una volta sola.
- **Come rispondere:** nella stessa cella `sì`, `no`, `mercatino` o `workshop`.
- **Test:** `dotnet run --project tests/CasiSimili`.

## 11. Registro delle decisioni (`Utils/RegistroDecisioni.cs`)

- **Cosa fa:** tiene in `data/registro-decisioni.json` lo stato deciso da Gemini, dalla memoria o dagli agenti per ogni riga.
- **Ogni notte** confronta con lo Sheet e trova le correzioni e le decisioni del curatore: sono nella sezione ✍️ dell'email notturna.
  Dal 23/12/2026 registra anche le **conferme**: "ok", "sì" o cella svuotata dove il programma aveva messo "nuovo"/"gemini".
  Una conferma può diventare più tardi una correzione.
- **Pagella** (righe 📊 dell'email notturna, ultimi 30 giorni): per Gemini, memoria e agente il numero di decisioni, quante ne ha guardate
  il curatore (confermate o corrette), quante erano sbagliate (%) e quanti "no" nascondevano un evento buono.
  Il curatore guarda sempre i "no": quelli non corretti dopo 3 giorni contano come confermati. Le righe pubblicate e mai toccate non contano.
- Ricorda anche quali eventi pubblicati sono già stati ricontrollati (punto 10).
- Serve come base per proporre nuove regole.
- **Test:** `dotnet run --project tests/RegistroDecisioni`.

## 12. Regole del curatore (`Utils/RegoleCuratore.cs`)

Non è un agente, ma guida tutti gli altri. Le righe "- " sotto i titoli "## " di `data/regole-curatore.md` vengono lette e aggiunte alle istruzioni
di classificazione e agente. Valgono più delle regole generali. Il curatore le modifica da GitHub.

## Dove si vede tutto

- **Email ⚑ (per ora solo da anteprima):** un visitatore ha premuto "Qualcosa non va?" su un evento. L'evento resta sul sito; l'email dice cosa
  scrivere nello Sheet, e la correzione insegna come le altre. Tutte insieme: `/segnalazioni-admin?chiave=…` (stessa chiave delle statistiche).
- **Email notturna:** le sezioni dei controlli (doppioni, stili, città, decisioni, regole imparate, ✍️ decisioni del curatore).
- **Email del giro orario:** eventi nuovi/confermati e righe "da verificare" diventate no/mercatino/workshop.

Cosa guardare nell'email notturna:

| Riga | Vuol dire | Cosa fare |
|---|---|---|
| 🤖 già pubblicata, proposta … | l'agente non è d'accordo su un evento che è sul sito | rispondere nella cella: `sì`, `no`, `mercatino` o `workshop` |
| 🤖 da decidere tu: proposta … | evento in attesa, non è sul sito | come sopra |
| 🤖 pubblicata / scartata come … | l'agente ha deciso da solo | solo se ha sbagliato: correggere la cella |
| ✍️ | una tua decisione che ha imparato | niente |
| 🧠 🆕 ❌ ho dimenticato 📋 | regole e indizi imparati o tolti | niente, o `data/proposte-ignorate.txt` per zittire una parola |
| 🏙️ | città corretta o da vedere | correggere la colonna F se è sbagliata |
| ⏸️ | quota di Gemini finita, il resto alla notte dopo | se succede ogni notte, ridurre i ricontrolli (`MaxRicontrolli`) |

- **Log dei giri:** il commit "Dizionario luoghi: aggiornato dal run #N" è un giro dell'importer.

## Trigger

- **Giro orario:** lo lancia lo script dello Sheet (`giroOrario` in `sito/apps-script/AggiornaSito.gs`), ogni ora.
- **Ogni notte alle 3:30** (workflow "Agente verifica"), in quest'ordine: stili (6), righe "da verificare" (5), ricontrollo dei pubblicati (10),
  registro (11), regole imparate e proposte (2 e 9), poi città e controllo qualità (8 e 7).
- **A mano da GitHub:** lo stesso workflow con un modo: prova, verifica, indirizzi, dizionario, qualita, stili, decide.
- **Una tantum:** `--pulisci-lezioni`, `--riclassifica-sheet`, `--riclassifica-storico` (anteprima senza `-scrivi`).

using SiBalla.Service;
using SiBallaImportingData.Model;
using SiBallaImportingData.Utils;
using System.Globalization;
using System.Text;

namespace SiBallaImportingData.Service
{
    /// <summary>
    /// Punto 3 (02/12/2026): ogni notte, dalle decisioni del curatore nello Sheet e dal registro delle decisioni, scrive
    /// data/regole-proposte.md ("Cosa sto imparando").
    ///  - indizi imparati: parole del titolo che il curatore ha deciso sempre allo stesso modo (no / mercatino / workshop /
    ///    serata+workshop), sotto la soglia con cui la memoria le applica da sola come regole fisse. Diventano da soli indizi nelle
    ///    istruzioni di Gemini e dell'agente (dopo le regole del curatore, IndiziPerPrompt): il curatore non deve fare niente.
    ///    Per zittirne uno: la parola in data/proposte-ignorate.txt, oppure un evento con quella parola confermato
    ///  - dove il programma sbaglia: le correzioni del curatore delle ultime 4 settimane raggruppate (chi, cosa → cosa), con esempi
    ///  - il lavoro del curatore settimana per settimana: righe decise dal programma, correzioni e righe "da verificare" decise da lui
    /// Email notturna: ogni notte le novità (🆕 imparato / ❌ dimenticato), il lunedì il riepilogo completo (📋).
    /// Solo conteggi nel codice, niente Gemini
    /// </summary>
    public static class ProposteRegole
    {
        public const string RepoRelativePath = "data/regole-proposte.md";
        public const string IgnorateRepoPath = "data/proposte-ignorate.txt";

        private const int MinEventi = 3;              // decisioni del curatore con quella parola
        private const int MinOrganizzatori = 3;       // per "no": con meno usciva il nome di un solo locale/organizzatore
        private const int MinEventiWorkshop = 5;      // i workshop confermati sono tanti (nomi di insegnanti): soglia più alta
        private const int MaxProposte = 15;
        private const int MaxEsempi = 3;
        private const int Settimane = 6;
        private const int SettimaneErrori = 4;

        public sealed record Proposta(string Parola, string Stato, int Eventi, int Organizzatori, List<string> Esempi, int RigheFuture);
        public sealed record Settimana(DateTime Lunedi, int DeciseDalProgramma, int Correzioni, int DeciseDaTe);
        public sealed record Errore(string Chi, string Da, string A, int Volte, List<string> Esempi);

        // stagioni e feste: dicono quando, non che cosa ("Garda Winter Swing" e "Winter Sun Dance Holiday" erano "no" per altri motivi)
        internal static readonly HashSet<string> ParoleDiCalendario = new(StringComparer.OrdinalIgnoreCase)
        {
            "winter", "summer", "spring", "autumn", "fall", "inverno", "estate", "estiva", "primavera", "autunno", "hiver", "ete",
            "printemps", "automne", "christmas", "xmas", "natale", "noel", "new", "year", "years", "capodanno", "halloween",
            "easter", "pasqua", "carnevale", "edition", "weekend", "weekender", "holiday", "holidays", "vacanza", "vacanze",
        };

        private sealed class Conto
        {
            public readonly Dictionary<string, int> PerStato = new();
            public readonly Dictionary<string, HashSet<string>> Organizzatori = new();
            public readonly Dictionary<string, List<string>> Esempi = new();
        }

        /// <summary>Calcola tutto, scrive data/regole-proposte.md e stampa le novità (ogni notte) e il riepilogo (il lunedì)</summary>
        public static void Esegui(List<Event> sheetEvents, MemoriaSerie memoria, DateTime? oggi = null)
        {
            var giorno = (oggi ?? DateTime.Today).Date;
            var proposte = Candidate(sheetEvents, memoria.ParoleImparate, ParoleGiaScritte(), giorno);
            var settimane = LavoroPerSettimana(RegistroDecisioni.Tutte(), giorno);
            var errori = DovSbaglia(RegistroDecisioni.Tutte(), giorno);

            var prima = IndiziNelFile();
            Salva(proposte, settimane, errori);

            Console.WriteLine();
            Console.WriteLine($"===== Indizi imparati dalle tue decisioni: {proposte.Count} (elenco in {RepoRelativePath}) =====");
            foreach (var p in proposte.Where(p => !prima.Contains(Chiave(p.Parola, p.Stato))))
                Console.WriteLine("🆕 ho imparato: " + TestoIndizio(p));
            var adesso = proposte.Select(p => Chiave(p.Parola, p.Stato)).ToHashSet();
            foreach (var k in prima.Where(k => !adesso.Contains(k)))
                Console.WriteLine($"❌ ho dimenticato: {k} (confermato un evento con quella parola, regola tua o fissa, o parola ignorata)");
            if (giorno.DayOfWeek != DayOfWeek.Monday) return;

            foreach (var s in settimane)
                Console.WriteLine($"📋 settimana dal {s.Lunedi:dd/MM}: il programma ha deciso {s.DeciseDalProgramma} righe, " +
                                  $"tu ne hai corrette {s.Correzioni} e decise {s.DeciseDaTe} da verificare");
            foreach (var e in errori)
                Console.WriteLine($"📋 il programma sbaglia: {e.Volte}× {e.Chi} '{e.Da}' → tu '{e.A}'; es. {string.Join(", ", e.Esempi.Select(t => $"\"{t}\""))}");
            foreach (var p in proposte)
                Console.WriteLine("📋 indizio: " + TestoIndizio(p));
            if (proposte.Count == 0 && errori.Count == 0)
                Console.WriteLine("📋 niente di nuovo da imparare questa settimana");
        }

        /// <summary>
        /// Gli indizi di data/regole-proposte.md per le istruzioni di Gemini e dell'agente ("" se non ce ne sono). Li legge il giro
        /// orario dal file committato dal giro notturno
        /// </summary>
        public static string IndiziPerPrompt()
        {
            var righe = RigheIndizi();
            if (righe.Count == 0) return "";
            Console.WriteLine($"[regole] {righe.Count} indizi imparati letti da {RepoRelativePath}");
            return "\n\nINDIZI IMPARATI DALLE DECISIONI DEL CURATORE (meno sicuri delle sue regole: parole dei titoli che ha sempre deciso " +
                   "allo stesso modo, ma in pochi casi. Usali quando il resto è ambiguo; non bastano da soli per scartare un evento che " +
                   "nomina Lindy Hop, Balboa, Blues, Shag, Charleston, Boogie Woogie, Solo Jazz o Rhythm 'n' Blues):\n" +
                   string.Join("\n", righe.Select(r => "- " + System.Text.RegularExpressions.Regex.Replace(r, @"; toccherebbe [^;]*", "")));
        }

        private const string TitoloIndizi = "## Indizi imparati";
        private static string Chiave(string parola, string stato) => $"«{parola}» → {stato}";

        // righe "- …" della sezione degli indizi nel file
        private static List<string> RigheIndizi()
        {
            if (DictionaryRepoSync.RepoPath(RepoRelativePath) is not { } p || !File.Exists(p)) return [];
            return File.ReadAllLines(p).Select(r => r.Trim())
                .SkipWhile(r => r != TitoloIndizi).Skip(1).TakeWhile(r => !r.StartsWith("## "))
                .Where(r => r.StartsWith("- ")).Select(r => r[2..].Trim()).ToList();
        }

        private static HashSet<string> IndiziNelFile() => RigheIndizi()
            .Select(r => System.Text.RegularExpressions.Regex.Match(r, @"^«([^»]+)» nel titolo → ""?([^"":]+)""?:"))
            .Where(m => m.Success).Select(m => Chiave(m.Groups[1].Value, m.Groups[2].Value)).ToHashSet();

        /// <summary>Parole del titolo decise dal curatore sempre allo stesso modo, che non sono ancora regole</summary>
        public static List<Proposta> Candidate(IEnumerable<Event> sheetEvents, IReadOnlyCollection<string> giaImparate,
                                                 Func<string, bool> giaScritta, DateTime oggi)
        {
            var eventi = sheetEvents.Where(e => !string.IsNullOrWhiteSpace(e.PartyName)).ToList();
            var decise = new List<(Event Evento, string Stato)>();
            foreach (var e in eventi)
            {
                var stato = MemoriaSerie.DecisioneDelCuratore(e);
                if (stato is null) continue;
                // freno come per la memoria: un "no" su un titolo con uno stile del calendario non insegna parole
                if (stato == ImportData.VerifiedNo && AgenteVerifica.StileDelCalendario.IsMatch(e.PartyName!)) continue;
                // la scheda Workshop è fatta di workshop: le sue conferme non dicono quali parole distinguono un workshop da una serata
                if (stato == ImportData.VerifiedWorkshop && e.SheetName == TipoEvento.Workshop.ToString()) continue;
                decise.Add((e, stato));
            }
            var conti = Conta(decise);
            // un "no" già spiegato da una regola (parola imparata o scritta da te, mai tenuta) non insegna parole nuove:
            // senza questo uscivano "cours" e "lesson" dalle serate West Coast
            bool Spiegato(Event e) => MemoriaSerie.ParoleDelTitolo(e.PartyName).Any(w => !w.Contains(' ')
                && (giaImparate.Contains(w) || giaScritta(w))
                && conti.TryGetValue(w, out var c) && c.PerStato.Keys.All(k => k == ImportData.VerifiedNo));
            conti = Conta(decise.Where(d => d.Stato != ImportData.VerifiedNo || !Spiegato(d.Evento)));

            var trovate = new List<Proposta>();
            foreach (var (w, c) in conti)
            {
                if (c.PerStato.Count != 1) continue;                     // decisioni diverse sulla stessa parola: niente regola
                var (stato, n) = c.PerStato.First();
                if (stato == "tenuto") continue;                         // "è swing" è già il comportamento normale
                var orgs = c.Organizzatori[stato].Count;
                bool basta = stato switch
                {
                    ImportData.VerifiedNo => n >= MinEventi && orgs >= MinOrganizzatori,
                    ImportData.VerifiedWorkshop => n >= MinEventiWorkshop && orgs >= MinOrganizzatori,
                    _ => n >= MinEventi && orgs >= 2,
                };
                if (w.Split(' ').Any(ParoleDiCalendario.Contains)) continue;
                if (!basta || giaImparate.Contains(w) || giaScritta(w)) continue;
                // a cosa servirebbe: righe future ancora in attesa o pubblicate dal programma con quella parola
                int future = eventi.Count(e => e.DateStart.Date >= oggi && MemoriaSerie.DecisioneDelCuratore(e) is null
                                               && e.LuogoVerificato != ImportData.VerifiedStorico
                                               && MemoriaSerie.ParoleDelTitolo(e.PartyName).Contains(w));
                trovate.Add(new Proposta(w, stato, n, orgs, c.Esempi[stato], future));
            }
            // una coppia di parole è inutile se una delle due è già proposta (o imparata) con lo stesso stato
            trovate.RemoveAll(p => p.Parola.Contains(' ') && p.Parola.Split(' ').Any(x =>
                giaImparate.Contains(x) || giaScritta(x) || trovate.Any(q => q.Parola == x && q.Stato == p.Stato)));
            return trovate.OrderByDescending(p => p.RigheFuture > 0).ThenByDescending(p => p.Eventi).ThenBy(p => p.Parola)
                .Take(MaxProposte).ToList();
        }

        private static Dictionary<string, Conto> Conta(IEnumerable<(Event Evento, string Stato)> decise)
        {
            var conti = new Dictionary<string, Conto>();
            foreach (var (e, stato) in decise)
            {
                var org = KnownVenueStore.MakeKey(e.Organizer ?? "", "");
                var titolo = e.PartyName!.Trim();
                titolo = TestoSicuro.Tronca(titolo, 60);
                foreach (var w in MemoriaSerie.ParoleDelTitolo(e.PartyName))
                {
                    if (!conti.TryGetValue(w, out var c)) conti[w] = c = new Conto();
                    c.PerStato[stato] = c.PerStato.GetValueOrDefault(stato) + 1;
                    if (!c.Organizzatori.TryGetValue(stato, out var orgs)) c.Organizzatori[stato] = orgs = new();
                    if (org.Length > 0) orgs.Add(org);
                    if (!c.Esempi.TryGetValue(stato, out var es)) c.Esempi[stato] = es = new();
                    if (es.Count < MaxEsempi && !es.Contains(titolo)) es.Add(titolo);
                }
            }
            return conti;
        }

        /// <summary>Settimane (da lunedì) con le righe decise dal programma, le correzioni e le decisioni del curatore</summary>
        public static List<Settimana> LavoroPerSettimana(IEnumerable<RegistroDecisioni.Voce> voci, DateTime oggi)
        {
            var lunedi = Lunedi(oggi);
            var lista = voci.ToList();
            return Enumerable.Range(0, Settimane).Reverse().Select(i =>
            {
                var da = lunedi.AddDays(-7 * i);
                var a = da.AddDays(7);
                bool Dentro(string? giorno) => Data(giorno) is { } d && d >= da && d < a;
                return new Settimana(da,
                    lista.Count(v => Dentro(v.Quando)),
                    lista.Count(v => v.Tipo == "correzione" && Dentro(v.CuratoreIl)),
                    lista.Count(v => v.Tipo == "decisione" && Dentro(v.CuratoreIl)));
            })
                // settimane prima che il registro esistesse (24/11/2026): solo zeri
                .SkipWhile(s => s.DeciseDalProgramma + s.Correzioni + s.DeciseDaTe == 0).ToList();
        }

        /// <summary>Le correzioni del curatore delle ultime settimane, raggruppate per chi ha deciso e cosa</summary>
        internal static List<Errore> DovSbaglia(IEnumerable<RegistroDecisioni.Voce> voci, DateTime oggi)
        {
            var da = Lunedi(oggi).AddDays(-7 * (SettimaneErrori - 1));
            return voci.Where(v => v.Tipo == "correzione" && Data(v.CuratoreIl) is { } d && d >= da)
                .GroupBy(v => (v.Chi, v.Valore, v.Curatore))
                .OrderByDescending(g => g.Count())
                .Select(g => new Errore(g.Key.Chi, g.Key.Valore, g.Key.Curatore ?? "", g.Count(),
                    g.Select(v => TestoSicuro.Tronca(v.Titolo, 60)).Distinct().Take(MaxEsempi).ToList()))
                .ToList();
        }

        internal static string TestoIndizio(Proposta p) =>
            $"«{p.Parola}» nel titolo → \"{p.Stato}\": {p.Eventi} eventi decisi così dal curatore ({p.Organizzatori} organizzatori), mai diversamente" +
            (p.RigheFuture switch { 0 => "", 1 => "; toccherebbe 1 riga futura", var n => $"; toccherebbe {n} righe future" }) +
            $"; es. {string.Join(", ", p.Esempi.Select(t => $"\"{t.Replace("\"", "'")}\""))}";

        private static DateTime Lunedi(DateTime giorno) => giorno.Date.AddDays(-(((int)giorno.DayOfWeek + 6) % 7));

        private static DateTime? Data(string? testo) =>
            DateTime.TryParseExact(testo, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;

        // una parola già nelle regole del curatore o tra quelle da non proporre: non serve proporla
        private static Func<string, bool> ParoleGiaScritte()
        {
            var testo = new StringBuilder();
            foreach (var rel in new[] { RegoleCuratore.RepoRelativePath, IgnorateRepoPath })
                if (DictionaryRepoSync.RepoPath(rel) is { } p && File.Exists(p))
                    // le righe "#" di proposte-ignorate.txt sono spiegazioni, non parole
                    foreach (var riga in File.ReadAllLines(p).Where(r => rel != IgnorateRepoPath || !r.TrimStart().StartsWith('#')))
                        testo.Append(' ').Append(riga);
            var normalizzato = " " + string.Join(" ", System.Text.RegularExpressions.Regex.Matches(
                KnownVenueStore.NormalizeTitle(testo.ToString()), "[a-z]+").Select(m => m.Value)) + " ";
            return w => normalizzato.Contains(" " + w + " ");
        }

        private static void Salva(List<Proposta> proposte, List<Settimana> settimane, List<Errore> errori)
        {
            if (DictionaryRepoSync.RepoPath(RepoRelativePath) is not { } path) return;
            var sb = new StringBuilder();
            sb.Append("# Cosa sto imparando dalle tue decisioni\n\n");
            sb.Append("Lo scrive da solo il giro notturno (\"Agente verifica\") dalle tue decisioni in \"Luogo verificato\": non modificarlo qui.\n");
            sb.Append("Gli indizi li uso da solo: Gemini e l'agente li leggono quando decidono gli eventi nuovi, dopo le tue regole.\n");
            sb.Append("Le novità arrivano ogni notte nell'email (🆕 imparato, ❌ dimenticato), il riepilogo il lunedì (📋).\n");
            sb.Append("Se un indizio è sbagliato: conferma un evento con quella parola, oppure scrivi la parola in proposte-ignorate.txt.\n");
            sb.Append("Le regole più sicure le applico già come regole fisse (regole-imparate.md, memoria delle serie e degli organizzatori).\n\n");

            sb.Append(TitoloIndizi).Append("\n\n");
            if (proposte.Count == 0) sb.Append("Nessuno per ora.\n");
            foreach (var p in proposte) sb.Append("- ").Append(TestoIndizio(p)).Append('\n');

            sb.Append($"\n## Dove il programma sbaglia (ultime {SettimaneErrori} settimane)\n\n");
            if (errori.Count == 0) sb.Append("Nessuna tua correzione.\n");
            foreach (var e in errori)
                sb.Append($"* {e.Volte}× {e.Chi} aveva messo \"{e.Da}\", tu \"{e.A}\"; es. {string.Join(", ", e.Esempi.Select(t => $"\"{t}\""))}\n");

            sb.Append("\n## Il tuo lavoro per settimana\n\n");
            sb.Append("| Settimana dal | Righe decise dal programma | Tue correzioni | \"Da verificare\" decise da te |\n|---|---|---|---|\n");
            foreach (var s in settimane)
                sb.Append($"| {s.Lunedi:dd/MM/yyyy} | {s.DeciseDalProgramma} | {s.Correzioni} | {s.DeciseDaTe} |\n");
            sb.Append("\nIl registro tiene gli eventi fino a 60 giorni dopo la data: le settimane più vecchie possono contare meno righe.\n");

            try
            {
                var testo = sb.ToString();
                if (File.Exists(path) && File.ReadAllText(path) == testo) return;
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                File.WriteAllText(path, TestoSicuro.Pulisci(testo), TestoSicuro.Utf8);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[proposte] ⚠️ {RepoRelativePath} non salvato: {ex.Message}");
            }
        }
    }
}

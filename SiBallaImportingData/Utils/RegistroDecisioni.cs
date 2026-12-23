using SiBalla.Service;
using SiBallaImportingData.Model;
using SiBallaImportingData.Service;
using System.Text.Json;

namespace SiBallaImportingData.Utils
{
    /// <summary>
    /// Registro delle decisioni del programma sullo stato delle righe ("Luogo verificato") e delle correzioni del curatore:
    /// data/registro-decisioni.json nel repo (lo committano i workflow). Ogni decisione di Gemini, della memoria delle serie o
    /// dell'agente viene registrata; ogni notte il confronto con lo Sheet trova dove il curatore ha cambiato idea (correzione)
    /// o ha deciso una riga lasciata a lui (decisione). Servono a ricavare nuove regole (data/regole-curatore.md) e a misurare
    /// quanto lavoro resta al curatore
    /// </summary>
    public static class RegistroDecisioni
    {
        public const string RepoRelativePath = "data/registro-decisioni.json";
        private const int GiorniDopoLaData = 60;   // voci di eventi passati da più di 60 giorni: tolte
        public const string Correzione = "correzione", Decisione = "decisione", Conferma = "conferma";
        // il curatore guarda sempre i "no" del programma (email notturna, 23/12/2026): non corretti dopo 3 giorni = confermati
        public const int GiorniPerVedereUnNo = 3;

        public sealed class Voce
        {
            public string Data { get; set; } = "";
            public string? Scheda { get; set; }
            public string Titolo { get; set; } = "";
            public string? Organizzatore { get; set; }
            public string? Citta { get; set; }
            public string? Link { get; set; }
            public string Valore { get; set; } = "";     // stato scritto dal programma
            public string Chi { get; set; } = "";        // gemini, memoria, agente
            public string? Motivo { get; set; }
            public string Quando { get; set; } = "";     // data della decisione
            public string? Curatore { get; set; }        // stato messo dal curatore, se diverso
            public string? CuratoreIl { get; set; }
            public string? Tipo { get; set; }            // correzione (aveva deciso il programma) / decisione (la riga era lasciata a lui) / conferma
            public string? Controllata { get; set; }     // quando l'agente ha ricontrollato la riga già pubblicata
        }

        private static Dictionary<string, Voce>? _voci;
        private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
        {
            WriteIndented = true,
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
        };

        private static string? Percorso => DictionaryRepoSync.RepoPath(RepoRelativePath);

        // stesso evento = stessa data, stesso titolo normalizzato, stesso organizzatore e città (le copie Serate/Workshop coincidono)
        private static string Chiave(Event e) =>
            $"{e.DateStart:yyyy-MM-dd}|{KnownVenueStore.NormalizeTitle(e.PartyName)}|{KnownVenueStore.MakeKey(e.Organizer ?? "", e.City ?? "")}";

        private static Dictionary<string, Voce> Voci()
        {
            if (_voci is not null) return _voci;
            try
            {
                _voci = Percorso is { } p && File.Exists(p)
                    ? JsonSerializer.Deserialize<Dictionary<string, Voce>>(File.ReadAllText(p), Json) ?? new()
                    : new();
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[registro] ⚠️ {RepoRelativePath} non letto ({ex.Message}): riparto da vuoto");
                _voci = new();
            }
            return _voci;
        }

        /// <summary>Registra una decisione del programma sullo stato di una riga (la più recente vince)</summary>
        public static void Registra(Event e, string valore, string chi, string? motivo)
        {
            if (string.IsNullOrWhiteSpace(e.PartyName) || string.IsNullOrWhiteSpace(valore)) return;
            Voci()[Chiave(e)] = new Voce
            {
                Data = e.DateStart.ToString("yyyy-MM-dd"), Scheda = e.SheetName, Titolo = e.PartyName.Trim(),
                Organizzatore = e.Organizer?.Trim(), Citta = e.City?.Trim(), Link = e.EventDetail?.WebSite,
                Valore = valore, Chi = chi, Motivo = motivo is null ? null : motivo.Length > 300 ? motivo[..300] : motivo,
                Quando = DateTime.Today.ToString("yyyy-MM-dd"),
            };
        }

        /// <summary>L'agente ha già ricontrollato questa riga pubblicata?</summary>
        public static bool GiaControllata(Event e) => Voci().TryGetValue(Chiave(e), out var v) && v.Controllata is not null;

        /// <summary>Segna la riga pubblicata come ricontrollata, così la notte dopo tocca ad altre. Quando vuoto: non è una decisione nuova</summary>
        public static void SegnaControllata(Event e)
        {
            if (!Voci().TryGetValue(Chiave(e), out var v))
                Voci()[Chiave(e)] = v = new Voce
                {
                    Data = e.DateStart.ToString("yyyy-MM-dd"), Scheda = e.SheetName, Titolo = e.PartyName?.Trim() ?? "",
                    Organizzatore = e.Organizer?.Trim(), Citta = e.City?.Trim(), Link = e.EventDetail?.WebSite,
                    Valore = e.LuogoVerificato ?? "", Chi = "programma",
                };
            v.Controllata = DateTime.Today.ToString("yyyy-MM-dd");
        }

        public static void Salva()
        {
            if (_voci is null || Percorso is not { } p) return;
            var limite = DateTime.Today.AddDays(-GiorniDopoLaData).ToString("yyyy-MM-dd");
            foreach (var k in _voci.Where(kv => string.CompareOrdinal(kv.Value.Data, limite) < 0).Select(kv => kv.Key).ToList())
                _voci.Remove(k);
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(p)!);
                File.WriteAllText(p, JsonSerializer.Serialize(_voci.OrderBy(kv => kv.Key).ToDictionary(kv => kv.Key, kv => kv.Value), Json));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[registro] ⚠️ {RepoRelativePath} non salvato: {ex.Message}");
            }
        }

        // cosa vuol dire uno stato per il sito
        private static string Esito(string? stato) => (stato ?? "").Trim().ToLowerInvariant() switch
        {
            ImportData.VerifiedPending => "da verificare",
            ImportData.VerifiedNo => "no",
            ImportData.VerifiedMercatino => "mercatino",
            ImportData.VerifiedWorkshop => "workshop",
            ImportData.VerifiedSerataWorkshop => "serata+workshop",
            ImportData.VerifiedStorico => "storico",
            _ => "pubblicata",   // nuovo, gemini, ok, auto, vuoto, sì...
        };

        /// <summary>
        /// Confronta il registro con lo Sheet (dopo ImportData.LeggiNoteVerificaAsync): le righe in cui il curatore ha messo uno stato
        /// diverso da quello del programma diventano correzioni (o decisioni, se il programma l'aveva lasciata "da verificare"),
        /// quelle pubblicate dal programma su cui ha scritto "ok"/"sì" o svuotato la cella diventano conferme.
        /// Restituisce quelle nuove di questo controllo
        /// </summary>
        public static List<Voce> RilevaCorrezioni(IEnumerable<Event> sheetEvents)
        {
            var nuove = new List<Voce>();
            var voci = Voci();
            foreach (var e in sheetEvents)
            {
                if (string.IsNullOrWhiteSpace(e.PartyName) || !voci.TryGetValue(Chiave(e), out var v)) continue;
                if (CosaHaFattoIlCuratore(e, v) is not { } tipo) continue;
                v.Curatore = string.IsNullOrWhiteSpace(e.LuogoVerificato) ? "(vuoto = confermata)" : e.LuogoVerificato;
                v.CuratoreIl = DateTime.Today.ToString("yyyy-MM-dd");
                v.Tipo = tipo;
                nuove.Add(v);
            }
            return nuove;
        }

        /// <summary>
        /// Cosa ha fatto il curatore sulla riga che il programma aveva deciso così (voce del registro): correzione, decisione, conferma,
        /// null = niente di nuovo. Una conferma può diventare in seguito una correzione, una correzione resta la prima
        /// </summary>
        public static string? CosaHaFattoIlCuratore(Event e, Voce v)
        {
            if (v.Curatore is not null && v.Tipo != Conferma) return null;
            // annullato: non è una correzione del giudizio del programma
            if (e.Annullato) return null;
            // copie automatiche in Workshop: la decisione è quella della riga di Serate
            if (ImportData.NotaCopiaDaSerate(e.NotaVerifica)) return null;
            var attuale = Esito(e.LuogoVerificato);
            if (attuale == Esito(v.Valore))
                return v.Tipo is null && attuale == "pubblicata" && ConfermataDaTe(e.LuogoVerificato, v.Valore) ? Conferma : null;
            if (attuale is "storico") return null;
            // stato scritto dal programma (nota Gemini/Memoria/Agente, senza arancione appena tolto): non è del curatore
            if (MemoriaSerie.ScrittoDalProgramma(e) && e.LuogoVerificato is not (ImportData.VerifiedOk or "")) return null;
            // "da verificare" rimasto, oppure "nuovo"/"gemini" del programma dopo una sua stessa decisione: niente del curatore
            if (attuale == "da verificare" || e.LuogoVerificato is ImportData.VerifiedNew or ImportData.VerifiedGemini) return null;
            return Esito(v.Valore) == "da verificare" ? Decisione : Correzione;
        }

        // "ok", "sì" o cella svuotata dove il programma aveva scritto "nuovo"/"gemini": il programma non scrive mai questi valori
        private static bool ConfermataDaTe(string? attuale, string valoreDelProgramma)
        {
            var a = (attuale ?? "").Trim().ToLowerInvariant();
            return a is (ImportData.VerifiedOk or "" or "sì" or "si") && a != valoreDelProgramma.Trim().ToLowerInvariant();
        }

        public sealed record Voto(string Chi, int Decise, int Guardate, int Sbagliate, int NoSbagliati, int Lasciate)
        {
            public int? Percentuale => Guardate == 0 ? null : (int)Math.Round(100.0 * Sbagliate / Guardate);
        }

        /// <summary>
        /// Pagella di chi decide (gemini, memoria, agente) sulle decisioni prese negli ultimi giorni. Guardate = confermate o corrette dal
        /// curatore, più i "no" non corretti dopo GiorniPerVedereUnNo giorni; sbagliate = corrette; NoSbagliati = eventi nascosti per errore;
        /// Lasciate = righe lasciate "da verificare" al curatore. Le pubblicate non toccate non contano: non si sa se le ha viste
        /// </summary>
        public static List<Voto> Pagella(IEnumerable<Voce> voci, DateTime oggi, int giorni = 30)
        {
            var da = oggi.AddDays(-giorni).ToString("yyyy-MM-dd");
            var noVisti = oggi.AddDays(-GiorniPerVedereUnNo).ToString("yyyy-MM-dd");
            bool Sbagliata(Voce v) => v.Tipo == Correzione;
            bool Guardata(Voce v) => v.Tipo is Correzione or Conferma
                                     || (v.Curatore is null && Esito(v.Valore) == "no" && string.CompareOrdinal(v.Quando, noVisti) <= 0);
            return voci.Where(v => v.Chi is not ("" or "programma") && v.Quando != "" && string.CompareOrdinal(v.Quando, da) >= 0)
                .GroupBy(v => v.Chi)
                .Select(g =>
                {
                    var decise = g.Where(v => Esito(v.Valore) != "da verificare").ToList();
                    return new Voto(g.Key, decise.Count, decise.Count(Guardata), decise.Count(Sbagliata),
                                    decise.Count(v => Sbagliata(v) && Esito(v.Valore) == "no"), g.Count() - decise.Count);
                })
                .OrderByDescending(p => p.Decise).ToList();
        }

        /// <summary>Tutte le voci del registro (decisioni del programma, con l'eventuale correzione del curatore)</summary>
        public static IReadOnlyCollection<Voce> Tutte() => Voci().Values;

        /// <summary>Correzioni e decisioni del curatore degli ultimi giorni (per il riepilogo e per proporre regole)</summary>
        public static List<Voce> UltimeDelCuratore(int giorni)
        {
            var da = DateTime.Today.AddDays(-giorni).ToString("yyyy-MM-dd");
            return Voci().Values.Where(v => v.CuratoreIl is not null && string.CompareOrdinal(v.CuratoreIl, da) >= 0).ToList();
        }
    }
}

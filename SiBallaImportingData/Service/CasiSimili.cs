using SiBallaImportingData.Model;
using SiBallaImportingData.Utils;

namespace SiBallaImportingData.Service
{
    /// <summary>
    /// Casi simili (08/12/2026): le decisioni del curatore più vicine a un evento, per parole del titolo e organizzatore. Si impara
    /// dal primo esempio, senza aspettare le soglie delle parole imparate (5 eventi di 6 organizzatori):
    ///  - Gemini e l'agente ricevono gli esempi insieme all'evento da decidere (nessuna richiesta in più)
    ///  - di notte l'agente ricontrolla per prime le righe pubblicate che somigliano a eventi decisi in un altro modo (Sospetto)
    /// Le parole rare pesano più di quelle comuni (idf), una serie conta una volta sola. Solo conti nel codice, niente Gemini
    /// </summary>
    public sealed class CasiSimili
    {
        public sealed record Caso(string Titolo, string? Organizzatore, string Decisione, DateTime Data, string Serie, double Forza, HashSet<string> Parole);

        public const double SogliaEsempio = 0.30;
        public const double SogliaSospetto = 0.45;
        // decisione tua = 1; riga pubblicata e passata senza obiezioni = 0,5 (come per la memoria delle serie)
        private const double ForzaTacita = 0.5;

        private readonly List<Caso> _casi;
        private readonly Dictionary<string, List<Caso>> _perParola = new();
        private readonly Dictionary<Caso, double> _norma = new();

        public int Quanti => _casi.Count;
        public IReadOnlyList<Caso> Tutti => _casi;

        public CasiSimili(IEnumerable<Event> sheetEvents)
        {
            var eventi = sheetEvents.Where(e => !string.IsNullOrWhiteSpace(e.PartyName)).ToList();
            // titoli pubblicati almeno una volta: un "no" sullo stesso titolo è un doppione tolto, non un giudizio sull'evento
            var pubblicati = eventi.Where(e => !ImportData.Scartato(e) && e.LuogoVerificato is not (ImportData.VerifiedPending or ImportData.VerifiedStorico))
                .Select(e => MemoriaSerie.TitoloSerie(e.PartyName)).ToHashSet();
            _casi = eventi
                .Select(e => (Evento: e, Decisione: Insegna(e, pubblicati)))
                .Where(x => x.Decisione is not null)
                .Select(x => new Caso(TestoSicuro.Tronca(x.Evento.PartyName!.Trim(), 70), x.Evento.Organizer?.Trim(), x.Decisione!, x.Evento.DateStart.Date,
                                      Serie(x.Evento), MemoriaSerie.ConfermaTacita(x.Evento) ? ForzaTacita : 1, Parole(x.Evento)))
                .Where(c => c.Parole.Count > 0)
                // una serie conta una volta: vale la decisione più forte, poi la più recente
                .GroupBy(c => c.Serie).Select(g => g.OrderByDescending(c => c.Forza).ThenByDescending(c => c.Data).First())
                .ToList();
            foreach (var c in _casi)
                foreach (var p in c.Parole)
                    (_perParola.TryGetValue(p, out var l) ? l : _perParola[p] = new()).Add(c);
            foreach (var c in _casi) _norma[c] = Norma(c.Parole);
        }

        // cosa insegna la riga, null se niente
        private static string? Insegna(Event e, HashSet<string> pubblicati)
        {
            var d = MemoriaSerie.DecisioneDelCuratore(e);
            // la scheda Workshop conferma che l'evento va bene, non che non sia anche una serata (festival e weekend stanno su tutti e due i fogli)
            if (d == ImportData.VerifiedWorkshop && e.SheetName == TipoEvento.Workshop.ToString()) return "tenuto";
            // stesso freno della memoria: il "no" su un titolo con uno stile del calendario è quasi sempre un doppione o un annullamento
            if (d == ImportData.VerifiedNo && (AgenteVerifica.StileDelCalendario.IsMatch(e.PartyName!) || pubblicati.Contains(MemoriaSerie.TitoloSerie(e.PartyName))))
                return null;
            return d;
        }

        public static string Serie(Event e) => MemoriaSerie.TitoloSerie(e.PartyName) + "|" + KnownVenueStore.MakeKey(e.Organizer ?? "", "");

        // parole del titolo come per la memoria, più l'organizzatore come se fosse una parola
        private static HashSet<string> Parole(Event e)
        {
            var parole = MemoriaSerie.ParoleDelTitolo(e.PartyName)
                .Where(p => !p.Split(' ').Any(ProposteRegole.ParoleDiCalendario.Contains)).ToHashSet();   // "new year", "winter": dicono quando
            if (parole.Count > 0 && !string.IsNullOrWhiteSpace(e.Organizer)) parole.Add("@" + KnownVenueStore.MakeKey(e.Organizer, ""));
            return parole;
        }

        private double Idf(string parola) => Math.Log((_casi.Count + 1.0) / ((_perParola.TryGetValue(parola, out var l) ? l.Count : 0) + 1.0)) + 0.1;
        private double Norma(IEnumerable<string> parole) => Math.Sqrt(parole.Sum(p => Idf(p) * Idf(p)));

        /// <summary>I casi più simili (coseno con idf, da 0 a 1), esclusa la serie dell'evento stesso: quella la guarda già la memoria</summary>
        public List<(Caso Caso, double Vicinanza)> Trova(Event e, int max = 3, double soglia = SogliaEsempio)
        {
            var parole = Parole(e);
            var norma = Norma(parole);
            if (norma == 0) return [];
            var serie = Serie(e);
            var punti = new Dictionary<Caso, double>();
            foreach (var p in parole)
                if (_perParola.TryGetValue(p, out var casi))
                    foreach (var c in casi)
                        if (c.Serie != serie) punti[c] = punti.GetValueOrDefault(c) + Idf(p) * Idf(p);
            return punti.Select(x => (Caso: x.Key, Vicinanza: x.Value / (norma * _norma[x.Key])))
                .Where(x => x.Vicinanza >= soglia)
                .OrderByDescending(x => x.Vicinanza * x.Caso.Forza).ThenByDescending(x => x.Caso.Data)
                .Take(max).ToList();
        }

        /// <summary>
        /// Quanto una riga pubblicata somiglia a eventi che il curatore ha scartato o messo altrove: 0 = niente di strano.
        /// Serve solo a scegliere cosa ricontrollare prima, non decide niente
        /// </summary>
        public double Sospetto(Event e)
        {
            var simili = Trova(e, 5);
            double contro = simili.Where(x => Diversa(x.Caso.Decisione, e)).Sum(x => x.Vicinanza * x.Caso.Forza);
            double favore = simili.Where(x => !Diversa(x.Caso.Decisione, e)).Sum(x => x.Vicinanza * x.Caso.Forza);
            return contro > favore && simili.Any(x => Diversa(x.Caso.Decisione, e) && x.Vicinanza >= SogliaSospetto) ? contro - favore : 0;
        }

        // decisione incompatibile con una riga pubblicata in quella scheda
        private static bool Diversa(string decisione, Event e) => decisione switch
        {
            ImportData.VerifiedNo or ImportData.VerifiedMercatino => true,
            ImportData.VerifiedWorkshop => e.SheetName != TipoEvento.Workshop.ToString(),
            _ => false,
        };

        /// <summary>Esempi in una riga per le istruzioni di Gemini, null se non c'è niente di abbastanza simile</summary>
        public string? PerPrompt(Event e, int max = 3)
        {
            var simili = Trova(e, max);
            return simili.Count == 0 ? null : string.Join("; ", simili.Select(x =>
                $"\"{x.Caso.Titolo.Replace('\n', ' ').Replace("\"", "'")}\" → {(x.Caso.Decisione == "tenuto" ? "pubblicata" : x.Caso.Decisione)}" +
                (x.Caso.Forza < 1 ? " (senza obiezioni)" : "")));
        }
    }
}

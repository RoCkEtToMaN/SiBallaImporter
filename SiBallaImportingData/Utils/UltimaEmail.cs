using SiBallaImportingData.Model;
using System.Text.Json;

namespace SiBallaImportingData.Utils
{
    /// <summary>
    /// Ricorda gli eventi dell'ultima email mandata (ultima-email.json nella cartella dati), per mandarla
    /// quando c'è un evento nuovo o una conferma. Gli eventi che spariscono perché sono passati non contano:
    /// con la finestra dei prossimi Giorni che scorre, la lista cambierebbe tutti i giorni
    /// </summary>
    public static class UltimaEmail
    {
        private static string Percorso => DataPaths.Get("ultima-email.json");

        private const string StatiRegistrati = "stati-verifica:v1";
        private static string ChiaveInVerifica(Event e) => $"in-verifica:{Chiave(e)}";

        internal static string Chiave(Event e) => $"{e.PartyName?.Trim().ToLowerInvariant()}|{e.DateStart:yyyy-MM-dd}";

        /// <summary>Gli eventi che l'ultima email non aveva (tutti, se non c'è ancora un'ultima email)</summary>
        public static List<Event> Nuovi(List<Event> eventi)
        {
            var precedenti = Leggi();
            return eventi.Where(e => !precedenti.Contains(Chiave(e))).ToList();
        }

        public static List<Event> Confermati(IEnumerable<Event> bollettino)
        {
            var precedenti = Leggi();
            return bollettino.Where(e => precedenti.Contains(ChiaveInVerifica(e))).ToList();
        }

        /// <summary>
        /// Righe che nell'ultima email erano "da verificare" e ora sono scartate (no / mercatino / workshop).
        /// Dopo l'invio non vengono ricordate, quindi fanno scattare l'email una volta sola
        /// </summary>
        public static List<Event> Scartati(IEnumerable<Event> righeScartate)
        {
            var precedenti = Leggi();
            return righeScartate.Where(e => precedenti.Contains(ChiaveInVerifica(e))).ToList();
        }

        public static void InizializzaStati(IEnumerable<Event> inVerifica)
        {
            var precedenti = Leggi();
            if (precedenti.Count == 0 || !precedenti.Add(StatiRegistrati))
                return;

            precedenti.UnionWith(inVerifica.Where(e => precedenti.Contains(Chiave(e))).Select(ChiaveInVerifica));
            Salva(precedenti);
        }

        public static void Ricorda(List<Event> eventi, IEnumerable<Event>? inVerifica = null)
        {
            var chiavi = eventi.Select(Chiave).ToHashSet();
            chiavi.Add(StatiRegistrati);
            chiavi.UnionWith((inVerifica ?? []).Select(ChiaveInVerifica));
            Salva(chiavi);
        }

        private static void Salva(HashSet<string> chiavi)
        {
            try
            {
                File.WriteAllText(Percorso, JsonSerializer.Serialize(chiavi));
            }
            catch (Exception ex)
            {
                // al peggio domani la rimanda: non deve fermare l'import
                Console.WriteLine($"⚠️ Eventi dell'ultima email non salvati: {ex.Message}");
            }
        }

        private static HashSet<string> Leggi()
        {
            try
            {
                return File.Exists(Percorso)
                    ? JsonSerializer.Deserialize<HashSet<string>>(File.ReadAllText(Percorso)) ?? []
                    : [];
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ {Percorso} illeggibile, la considero vuota: {ex.Message}");
                return [];
            }
        }
    }
}

using SiBallaImportingData.Model;
using SiBallaImportingData.Service;
using SiBallaImportingData.Utils;
using System.Text.RegularExpressions;

namespace SiBallaImportingData.Application;

/// <summary>
/// Città dello Sheet che in realtà sono province o regioni ("Metropolitan France", "Monza e Brianza", "District de Lausanne"):
/// di notte (controllo qualità) la colonna F viene corretta con la città vera ricavata dalle coordinate della cella, con la nota
/// "Agente: città corretta da …". Solo un calcolo sulle coordinate (GeoNames, città sopra i 15.000 abitanti), niente Gemini.
/// In Italia una città vera resta com'è (Torino anche per un evento a Roletto) e si corregge solo se la città trovata è entro
/// 5 km: per un paese più piccolo la città più vicina potrebbe essere un'altra, quindi la riga viene solo segnalata.
/// Righe future e passate (lo Sheet fa da storico).
/// </summary>
internal static class CorreggiCitta
{
    private const double MaxKmItalia = 5;

    public static async Task EseguiAsync(List<Event> sheetEvents, bool scrivi)
    {
        Console.WriteLine();
        Console.WriteLine($"===== Città dello Sheet che sono province o regioni ({(scrivi ? "corregge" : "anteprima, non scrive niente")}) =====");

        var correzioni = new List<(Event Evento, string Vecchia, string Nuova, string NuovoValore)>();
        var daVedere = new List<(Event Evento, string Vecchia, string Motivo)>();
        // molte righe ripetono città e coordinate (serie): calcolo una volta sola
        var memo = new Dictionary<string, (string? Proposta, double Km)?>();

        foreach (var e in sheetEvents)
        {
            if (e.SheetName is null || e.SheetRow is null || string.IsNullOrWhiteSpace(e.SheetLocationRaw)) continue;
            var loc = ImportData.ParseLocationCell(e.SheetLocationRaw);
            if (string.IsNullOrWhiteSpace(loc.City) || loc.Lat is not double lat || loc.Lng is not double lng || (lat == 0 && lng == 0)) continue;

            var chiave = $"{loc.City}|{loc.Country}|{lat:F4}|{lng:F4}";
            if (!memo.TryGetValue(chiave, out var esito))
                memo[chiave] = esito = OfflineGeocoder.CittaDaCorreggere(loc.City, loc.Country, lat, lng);
            if (esito is not var (proposta, km)) continue;

            if (proposta is null)
            {
                daVedere.Add((e, loc.City, "nessuna città entro 15 km dalle coordinate"));
                continue;
            }
            if (string.Equals(proposta, loc.City, StringComparison.OrdinalIgnoreCase)) continue;
            if (OfflineGeocoder.Italia(loc.Country) && km > MaxKmItalia)
            {
                daVedere.Add((e, loc.City, $"forse '{proposta}' ({km:F0} km), ma potrebbe essere un paese più piccolo"));
                continue;
            }

            // sostituisco solo la città, il resto della cella (paese, via, coordinate) resta com'è
            var re = new Regex(@"^(?<prima>\s*[^,]*,\s*)" + Regex.Escape(loc.City) + @"(?=\s*(,|\(|$))");
            if (!re.IsMatch(e.SheetLocationRaw))
            {
                daVedere.Add((e, loc.City, "cella F in un formato inatteso"));
                continue;
            }
            var nuovoValore = re.Replace(e.SheetLocationRaw, m => m.Groups["prima"].Value + proposta, 1);
            correzioni.Add((e, loc.City, proposta, nuovoValore));
        }

        // una riga per correzione (stessa città vecchia e nuova): la prima notte possono essere centinaia di righe dello Sheet
        foreach (var g in correzioni.GroupBy(x => (x.Vecchia, x.Nuova)).OrderByDescending(g => g.Count()))
            Console.WriteLine($"🏙️ '{g.Key.Vecchia}' -> '{g.Key.Nuova}': {g.Count()} righe ({Righe(g.Select(x => x.Evento))})");
        foreach (var g in daVedere.GroupBy(x => (x.Vecchia, x.Motivo)).OrderByDescending(g => g.Count()))
            Console.WriteLine($"🏙️ da vedere: '{g.Key.Vecchia}' – {g.Key.Motivo}: {g.Count()} righe ({Righe(g.Select(x => x.Evento))})");
        Console.WriteLine($"===== Risultato città: {correzioni.Count} righe {(scrivi ? "corrette" : "da correggere")}, {daVedere.Count} da vedere =====");

        if (!scrivi || correzioni.Count == 0) return;
        try
        {
            var oggi = DateTime.Today.ToString("dd/MM/yyyy");
            await ImportData.ScriviCittaAgenteAsync(correzioni
                .Select(x => (x.Evento, x.NuovoValore, $"Agente: città corretta da '{x.Vecchia}' (dalle coordinate) il {oggi}"))
                .ToList());
            // in memoria come nello Sheet: il controllo dei doppioni che segue confronta anche la città
            foreach (var x in correzioni)
            {
                x.Evento.City = x.Nuova;
                x.Evento.SheetLocationRaw = x.NuovoValore;
                if (x.Evento.EventDetail is not null) x.Evento.EventDetail.City = x.Nuova;
            }
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[sheet] ⚠️ città non corrette: {ex.Message}");
        }
    }

    private static string Righe(IEnumerable<Event> eventi)
    {
        var elenco = eventi.OrderBy(e => e.SheetName).ThenBy(e => e.SheetRow).Select(e => $"{e.SheetName} {e.SheetRow}").ToList();
        return string.Join(", ", elenco.Take(8)) + (elenco.Count > 8 ? $" e altre {elenco.Count - 8}" : "");
    }
}

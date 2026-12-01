using System.Globalization;
using System.Text;
using System.Net;
using System.Text.RegularExpressions;
using SiBallaImportingData.Model;

namespace SiBallaImportingData.Utils;

public sealed record ScuolaInfo(string Id, string Nome, string Citta, string Regione, string Indirizzo, string[] Alias);

internal static class DizionarioScuole
{
    public static void Associa(IEnumerable<Event> eventi, IEnumerable<ScuolaInfo> scuole)
    {
        var perNome = scuole.Where(s => !string.IsNullOrWhiteSpace(s.Id))
            .SelectMany(s => (s.Alias ?? []).Append(s.Nome).Select(nome => (Nome: Normalizza(nome), Scuola: s)))
            .Where(x => x.Nome.Length > 0)
            .ToLookup(x => x.Nome, x => x.Scuola, StringComparer.Ordinal);

        foreach (var evento in eventi)
        {
            var candidati = perNome[Normalizza(evento.Organizer ?? "")].DistinctBy(s => s.Id).ToList();
            if (candidati.Count > 1 && !string.IsNullOrWhiteSpace(evento.City))
            {
                var citta = Normalizza(evento.City);
                candidati = candidati.Where(s => Normalizza(s.Citta) == citta).ToList();
            }

            evento.IdScuola = candidati.Count == 1 ? candidati[0].Id : null;
        }
    }

    public static void SegnalaVarianti(IEnumerable<Event> eventi, IEnumerable<ScuolaInfo> scuole)
    {
        var catalogo = scuole.ToArray();
        var confermati = catalogo.SelectMany(s => (s.Alias ?? []).Append(s.Nome))
            .Select(Normalizza).ToHashSet(StringComparer.Ordinal);
        var candidati = catalogo.Select(s => (Scuola: s, NomeBase: NomeBase(Normalizza(s.Nome)))).ToArray();

        foreach (var nome in eventi.Select(e => e.Organizer?.Trim()).OfType<string>()
                     .Where(n => n.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Order())
        {
            var normalizzato = Normalizza(nome);
            if (confermati.Contains(normalizzato)) continue;
            var nomeBase = NomeBase(normalizzato);
            if (nomeBase.Length < 5) continue;

            var simili = candidati.Where(c => c.NomeBase == nomeBase || Simile(c.NomeBase, nomeBase))
                .Select(c => $"{c.Scuola.Nome} ({c.Scuola.Citta})").Distinct().ToArray();
            if (simili.Length > 0)
                Console.WriteLine($"[scuole] Possibile variante: «{nome}» → {string.Join(", ", simili)}");
        }
    }

    private static string Normalizza(string nome)
    {
        var senzaAccenti = string.Concat(WebUtility.HtmlDecode(nome).Normalize(NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark));
        return Regex.Replace(senzaAccenti.ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Trim();
    }

    private static string NomeBase(string nome) =>
        Regex.Replace(nome, @"(?:\s+(?:asd|aps|ssd|a s d|a p s|s s d))+$", "").Trim();

    private static bool Simile(string a, string b)
    {
        if (Math.Min(a.Length, b.Length) < 8 || Math.Abs(a.Length - b.Length) > 1) return false;
        if (a.Length > b.Length) (a, b) = (b, a);

        var errori = 0;
        for (int i = 0, j = 0; i < a.Length; j++)
        {
            if (a[i] == b[j]) { i++; continue; }
            if (++errori > 1) return false;
            if (a.Length == b.Length) i++;
        }
        return true;
    }
}

namespace SiBallaImportingData.Utils
{
    /// <summary>
    /// Siti che nel loro robots.txt chiedono di non essere letti da programmi e AI: l'agente, la ricerca dei luoghi e quella delle
    /// immagini non li aprono, nemmeno quando il link sta nello Sheet. Il link resta sul sito per chi lo apre a mano
    /// </summary>
    public static class SitiEsclusi
    {
        private static readonly string[] _domini = { "swingdance.app" };   // visto l'08/12/2026

        public static IReadOnlyList<string> Domini => _domini;

        public static bool Vietato(string? url) =>
            !string.IsNullOrWhiteSpace(url)
            && Uri.TryCreate(url.Contains("://") ? url.Trim() : "https://" + url.Trim(), UriKind.Absolute, out var uri)
            && _domini.Any(d => uri.Host.Equals(d, StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith("." + d, StringComparison.OrdinalIgnoreCase));
    }
}

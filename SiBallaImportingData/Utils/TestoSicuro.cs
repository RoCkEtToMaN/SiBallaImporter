using System.Text;

namespace SiBallaImportingData.Utils;

/// <summary>
/// Testi sicuri per i file del programma (proposte, regole imparate, registro).
/// Alcuni titoli hanno lettere matematiche in grassetto ("𝗕𝗘𝗬𝗢𝗨") che in C# sono coppie di caratteri (surrogati):
/// un taglio secco a 60 caratteri può separarle, e il file non si scrive più ("Unable to translate Unicode character \uD835").
/// </summary>
public static class TestoSicuro
{
    /// <summary>UTF-8 senza BOM, esplicito: il file non dipende dalla codepage di Windows</summary>
    public static readonly Encoding Utf8 = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: false);

    /// <summary>Taglia a al massimo <paramref name="max"/> caratteri senza spezzare una coppia surrogata</summary>
    public static string Tronca(string? s, int max)
    {
        if (string.IsNullOrEmpty(s) || s.Length <= max) return s ?? "";
        var fine = max;
        if (char.IsHighSurrogate(s[fine - 1])) fine--;
        return s[..fine];
    }

    /// <summary>Ripulisce i caratteri non validi (surrogati isolati) prima di scrivere</summary>
    public static string Pulisci(string s)
    {
        var sb = new StringBuilder(s.Length);
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            if (char.IsHighSurrogate(c) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1])) { sb.Append(c).Append(s[i + 1]); i++; }
            else if (char.IsSurrogate(c)) sb.Append('�');
            else sb.Append(c);
        }
        return sb.ToString();
    }
}

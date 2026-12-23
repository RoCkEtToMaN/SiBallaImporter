using SiBallaImportingData.Model;
using SiBallaImportingData.Utils;
using static SiBallaImportingData.Utils.RegistroDecisioni;

// conferme e correzioni del curatore rispetto al registro, e pagella di chi decide
Event Riga(string stato, string? nota = null) => new()
{
    PartyName = "Swing al porto", Organizer = "Org", City = "Genova", SheetName = "Serate",
    DateStart = DateTime.Today.AddDays(5), LuogoVerificato = stato, NotaVerifica = nota,
};
Voce Decisa(string valore, string? tipo = null, string? curatore = null) =>
    new() { Valore = valore, Chi = "gemini", Quando = DateTime.Today.ToString("yyyy-MM-dd"), Tipo = tipo, Curatore = curatore };
void Check(bool ok, string nome)
{
    if (!ok) throw new Exception(nome);
    Console.WriteLine($"OK: {nome}");
}
const string NotaMemoria = "Memoria: swing come le altre date (2 confermate da te, 0 passate senza obiezioni)";

// conferme: "ok", "sì" o cella vuota dove il programma aveva pubblicato
Check(CosaHaFattoIlCuratore(Riga("ok", NotaMemoria), Decisa("nuovo")) == Conferma, "nuovo -> ok = conferma");
Check(CosaHaFattoIlCuratore(Riga("sì", NotaMemoria), Decisa("nuovo")) == Conferma, "nuovo -> sì = conferma");
Check(CosaHaFattoIlCuratore(Riga("", NotaMemoria), Decisa("gemini")) == Conferma, "gemini -> vuoto = conferma");
Check(CosaHaFattoIlCuratore(Riga("nuovo", NotaMemoria), Decisa("nuovo")) is null, "nuovo rimasto = niente");
Check(CosaHaFattoIlCuratore(Riga("auto", NotaMemoria), Decisa("nuovo")) is null, "auto lo scrive il programma");
Check(CosaHaFattoIlCuratore(Riga("gemini", NotaMemoria), Decisa("nuovo")) is null, "gemini lo scrive il programma");
Check(CosaHaFattoIlCuratore(Riga("ok", NotaMemoria), Decisa("nuovo", Conferma, "ok")) is null, "conferma non ripetuta");
var annullata = Riga("ok", NotaMemoria);
annullata.Annullato = true;
Check(CosaHaFattoIlCuratore(annullata, Decisa("nuovo")) is null, "annullato = niente");
Check(CosaHaFattoIlCuratore(Riga("ok", ImportData.NotaCopiataDaSerate), Decisa("nuovo")) is null, "copia da Serate = niente");

// correzioni e decisioni, come prima
Check(CosaHaFattoIlCuratore(Riga("no", NotaMemoria), Decisa("nuovo")) == Correzione, "nuovo -> no = correzione");
Check(CosaHaFattoIlCuratore(Riga("no", NotaMemoria), Decisa("nuovo", Conferma, "ok")) == Correzione, "conferma poi no = correzione");
Check(CosaHaFattoIlCuratore(Riga("ok", "Gemini: Concerto rock"), Decisa("no")) == Correzione, "no -> ok = correzione");
Check(CosaHaFattoIlCuratore(Riga("nuovo", NotaMemoria), Decisa("no", Correzione, "ok")) is null, "la prima correzione resta");
Check(CosaHaFattoIlCuratore(Riga("ok"), Decisa("da verificare")) == Decisione, "da verificare -> ok = decisione");
Check(CosaHaFattoIlCuratore(Riga("no", "Gemini: Concerto rock"), Decisa("no")) is null, "no rimasto = niente");

// pagella
string Giorni(int n) => DateTime.Today.AddDays(-n).ToString("yyyy-MM-dd");
var voci = new List<Voce>
{
    new() { Chi = "gemini", Valore = "nuovo", Quando = Giorni(5), Tipo = Conferma, Curatore = "ok" },
    new() { Chi = "gemini", Valore = "nuovo", Quando = Giorni(5), Tipo = Correzione, Curatore = "no" },
    new() { Chi = "gemini", Valore = "no", Quando = Giorni(10) },                                   // no visto e lasciato = confermato
    new() { Chi = "gemini", Valore = "no", Quando = Giorni(1) },                                    // troppo recente
    new() { Chi = "gemini", Valore = "no", Quando = Giorni(8), Tipo = Correzione, Curatore = "ok" }, // evento nascosto per errore
    new() { Chi = "gemini", Valore = "nuovo", Quando = Giorni(2) },                                 // pubblicata, non si sa se vista
    new() { Chi = "gemini", Valore = "da verificare", Quando = Giorni(3), Tipo = Decisione, Curatore = "ok" },
    new() { Chi = "gemini", Valore = "nuovo", Quando = Giorni(40), Tipo = Correzione, Curatore = "no" }, // fuori dai 30 giorni
    new() { Chi = "programma", Valore = "nuovo", Quando = "", Controllata = Giorni(1) },
    new() { Chi = "agente", Valore = "nuovo", Quando = Giorni(4) },
};
var pagella = Pagella(voci, DateTime.Today);
var g = pagella.Single(p => p.Chi == "gemini");
Check(g.Decise == 6 && g.Lasciate == 1, "gemini: 6 decisioni e 1 lasciata");
Check(g.Guardate == 4 && g.Sbagliate == 2 && g.NoSbagliati == 1 && g.Percentuale == 50, "gemini: 2 sbagliate su 4 guardate, 1 no sbagliato");
Check(pagella.Single(p => p.Chi == "agente").Percentuale is null, "agente: nessuna guardata");
Check(pagella.All(p => p.Chi != "programma"), "ricontrolli senza decisione esclusi");
Console.WriteLine("Tutti i test passati");

using SiBallaImportingData.Model;
using SiBallaImportingData.Service;
using SiBallaImportingData.Utils;

// regole proposte (punto 3): parole decise dal curatore sempre allo stesso modo, sotto la soglia della memoria
var oggi = new DateTime(2026, 12, 2);
Event Riga(string titolo, string org, string stato, int giorniDaOggi = -10, string scheda = "Serate") => new()
{
    PartyName = titolo, Organizer = org, City = "Genova", SheetName = scheda,
    DateStart = oggi.AddDays(giorniDaOggi), LuogoVerificato = stato,
};
void Check(bool ok, string nome)
{
    if (!ok) throw new Exception(nome);
    Console.WriteLine($"OK: {nome}");
}
var nessuna = (Func<string, bool>)(_ => false);

var righe = new List<Event>
{
    Riga("Serata Zumbalonga", "Org A", "no"), Riga("Zumbalonga night", "Org B", "no"), Riga("Gran Zumbalonga", "Org C", "no"),
    Riga("Zumbalonga futura", "Org D", "da verificare", giorniDaOggi: 5),
    // due soli organizzatori: non basta per un "no"
    Riga("Polkettina uno", "Org A", "no"), Riga("Polkettina due", "Org A", "no"), Riga("Polkettina tre", "Org B", "no"),
    // parola tenuta una volta: niente regola
    Riga("Tarantella party", "Org A", "no"), Riga("Tarantella sera", "Org B", "no"), Riga("Tarantella festa", "Org C", "no"),
    Riga("Lindy e Tarantella", "Org E", ""),
    // stagione: dice quando, non cosa
    Riga("Winter uno", "Org A", "no"), Riga("Winter due", "Org B", "no"), Riga("Winter tre", "Org C", "no"),
    // mercatino: bastano 2 organizzatori
    Riga("Robivecchi in piazza", "Org F", "mercatino"), Riga("Robivecchi d'autunno", "Org G", "mercatino"), Riga("Grande Robivecchi", "Org F", "mercatino"),
    // conferme della scheda Workshop: non insegnano parole "workshop"
    Riga("Stage Pippo uno", "Org A", "", scheda: "Workshop"), Riga("Stage Pippo due", "Org B", "", scheda: "Workshop"),
    Riga("Stage Pippo tre", "Org C", "", scheda: "Workshop"), Riga("Stage Pippo quattro", "Org D", "", scheda: "Workshop"),
    Riga("Stage Pippo cinque", "Org E", "", scheda: "Workshop"),
};
var proposte = ProposteRegole.Candidate(righe, Array.Empty<string>(), nessuna, oggi);
var parole = proposte.Select(p => p.Parola).ToList();
Check(proposte.Any(p => p.Parola == "zumbalonga" && p.Stato == "no" && p.Eventi == 3 && p.RigheFuture == 1), "zumbalonga -> no, 1 riga futura");
Check(!parole.Contains("polkettina"), "due organizzatori non bastano per un no");
Check(!parole.Contains("tarantella"), "una parola tenuta non diventa regola");
Check(!parole.Contains("winter"), "le stagioni non sono regole");
Check(proposte.Any(p => p.Parola == "robivecchi" && p.Stato == "mercatino"), "robivecchi -> mercatino");
Check(!parole.Contains("pippo") && !parole.Contains("stage"), "le conferme in Workshop non insegnano parole");
Check(!ProposteRegole.Candidate(righe, new[] { "zumbalonga" }, nessuna, oggi).Any(p => p.Parola == "zumbalonga"), "parola già imparata: non riproposta");
Check(!ProposteRegole.Candidate(righe, Array.Empty<string>(), w => w == "robivecchi", oggi).Any(p => p.Parola == "robivecchi"), "parola già nelle tue regole: non riproposta");

// "no" già spiegati da una parola imparata non insegnano parole nuove (caso "cours" nelle serate West Coast)
var wcs = new List<Event> { Riga("Westie cours uno", "Org A", "no"), Riga("Westie cours due", "Org B", "no"), Riga("Westie cours tre", "Org C", "no") };
Check(!ProposteRegole.Candidate(wcs, new[] { "westie" }, nessuna, oggi).Any(p => p.Parola == "cours"), "no già spiegati non propongono parole");

// lavoro per settimana: le settimane prima del registro non compaiono
var voci = new[]
{
    new RegistroDecisioni.Voce { Quando = "2026-11-24", Valore = "no", Chi = "gemini" },
    new RegistroDecisioni.Voce { Quando = "2026-11-25", Valore = "nuovo", Chi = "gemini", Curatore = "no", CuratoreIl = "2026-12-01", Tipo = "correzione" },
    new RegistroDecisioni.Voce { Quando = "2026-12-01", Valore = "da verificare", Chi = "gemini", Curatore = "ok", CuratoreIl = "2026-12-02", Tipo = "decisione" },
};
var settimane = ProposteRegole.LavoroPerSettimana(voci, oggi);
Check(settimane.Count == 2 && settimane[0].Lunedi == new DateTime(2026, 11, 23), "due settimane, dal lunedì 23/11");
Check(settimane[0].DeciseDalProgramma == 2 && settimane[1].DeciseDalProgramma == 1, "righe decise dal programma per settimana");
Check(settimane[1].Correzioni == 1 && settimane[1].DeciseDaTe == 1, "correzione e decisione del curatore nella settimana giusta");

// 05/12/2026: titoli in grassetto Unicode e truncatura che non spezza le coppie surrogate
var grassetto = new string('a', 59) + "𝗪𝗘";
Check(TestoSicuro.Tronca(grassetto, 60).Length == 59 && !char.IsHighSurrogate(TestoSicuro.Tronca(grassetto, 60)[^1]), "troncatura senza surrogati isolati");
Check(TestoSicuro.Pulisci("ab\uD835x").Contains('�'), "surrogato isolato sostituito prima di scrivere");

// la conferma di una riga che l'agente aveva scartato (cella svuotata) vale come tua: "west" non diventa "no"
Event Scarto(string titolo, string org, string nota = "", string luogo = "") => new()
{
    PartyName = titolo, Organizer = org, City = "Genova", SheetName = "Serate",
    DateStart = oggi.AddDays(20), LuogoVerificato = luogo, NotaVerifica = nota,
};
var memoriaWest = new List<Event>();
foreach (var org in new[] { "A", "B", "C", "D", "E", "F" })
    memoriaWest.Add(Scarto($"West Coast Swing party {org}", org, "", "no"));
memoriaWest.Add(Scarto("𝗪𝗘𝗦𝗧 𝗖𝗢𝗔𝗦𝗧 𝗦𝗪𝗜𝗡𝗚 ⏐ 𝗣𝗔𝗥𝗧𝗬", "F", "Agente: scartata (no, sicurezza alta) il 04/12/2026: solo WCS.", ""));
memoriaWest.Add(Scarto("West Coast Swing social", "G", "Agente: scartata (no, sicurezza alta) il 04/12/2026: solo WCS.", ""));
var imparateWest = MemoriaSerie.Da(memoriaWest).ParoleImparate;
Check(!imparateWest.Contains("west"), "conferme su righe scartate dall'agente: 'west' non diventa no");

// 06/12/2026: un CAP non presente nell'elenco non fa più saltare tutta la fonte e-swing (era KeyNotFoundException 'VN:11110')
var (cittaCap, _, paeseCap) = SiBallaDataImporting.Utils.LocationHelper.NormalizeLocation("11110", "", "Vietnam");
Check(cittaCap is null && paeseCap == "Vietnam", "CAP sconosciuto: niente eccezione, la città la trova la geocodifica");

// 06/12/2026: CAP non in GeoNames -> zippopotam.us con cache su disco (cartella di prova)
DataPaths.Initialize(Path.Combine(Path.GetTempPath(), "siballa-cap-test"));
var cittaIt = await IstatDownloader.CittaCapAsync("IT", "16044");
Console.WriteLine($"[test] IT 16044 -> {cittaIt ?? "null"}");
var cittaVn = await IstatDownloader.CittaCapAsync("VN", "11110");
Console.WriteLine($"[test] VN 11110 -> {cittaVn ?? "null"}");
Check(File.Exists(Path.Combine(Path.GetTempPath(), "siballa-cap-test", "zip_cache.json")), "cache CAP scritta su disco");
Check(IstatDownloader.CittaCapNota("VN", "11110") is null, "CAP non trovato: resta vuoto, nessuna eccezione");

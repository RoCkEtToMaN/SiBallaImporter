using SiBallaImportingData.Model;
using SiBallaImportingData.Service;
using SiBallaImportingData.Utils;

// cosa impara il programma dalle risposte del curatore, e i casi simili passati a Gemini
Event Riga(string titolo, string org, string stato, string? nota = null, string scheda = "Serate", int giorni = 10) => new()
{
    PartyName = titolo, Organizer = org, City = "Genova", SheetName = scheda,
    DateStart = DateTime.Today.AddDays(giorni), LuogoVerificato = stato, NotaVerifica = nota,
};
void Check(bool ok, string nome)
{
    if (!ok) throw new Exception(nome);
    Console.WriteLine($"OK: {nome}");
}
string? Decisione(string stato, string? nota) => MemoriaSerie.DecisioneDelCuratore(Riga("Festa", "Org", stato, nota));
const string Proposta = "Agente: proposta 'no' (sicurezza alta) il 08/12/2026: non è swing.";

// risposte del curatore a una proposta
Check(Decisione("no", Proposta) == "no", "proposta + no = decisione tua");
Check(Decisione("sì", Proposta) == "tenuto" && Decisione("ok", Proposta) == "tenuto", "proposta + sì/ok = confermata da te");
Check(Decisione("nuovo", Proposta) is null, "proposta senza risposta = niente");
Check(Decisione("no", "Gemini: serata e anche workshop. Boh\n" + Proposta) == "no", "nota di Gemini + proposta + no = tua");
// correzioni a decisioni del programma
Check(Decisione("no", "Agente: pubblicata (ok, sicurezza alta) il 01/12/2026: x") == "no", "pubblicata dall'agente, tu no");
Check(Decisione("no", "Memoria: swing come le altre date (2 confermate da te, 0 passate senza obiezioni)") == "no", "swing per la memoria, tu no");
Check(Decisione("mercatino", "Agente: scartata (no, sicurezza alta) il 01/12/2026: x") == "mercatino", "scartata dall'agente, tu mercatino");
// decisioni del programma: non devono insegnare
Check(Decisione("no", "Agente: scartata (no, sicurezza alta) il 01/12/2026: x") is null, "no dell'agente non insegna");
Check(Decisione("no", "Gemini: Concerto rock") is null, "no di Gemini non insegna");
Check(Decisione("no", "Memoria: regola imparata: «x» nel titolo, 6 eventi così scartati da te") is null, "no della memoria non insegna");
Check(Decisione("serata+workshop", "Agente: pubblicata (serata+workshop, sicurezza alta) il 01/12/2026: x") is null, "serata+workshop dell'agente non insegna");
Check(Decisione("workshop", "Gemini: workshop/corso, va nella scheda Workshop. x\nAgente: proposta 'workshop' (sicurezza alta) il 01/12/2026: x") is null,
      "workshop di Gemini con la proposta dell'agente sotto non insegna");

// annullato: fuori da tutto come "no", ma non insegna
Check(ImportData.StatoLetto(" Annullata ") == "no" && ImportData.StatoLetto("Ok") == "ok" && ImportData.StatoLetto(null) is null, "annullato si legge come no");
var annullata = Riga("Festa", "Org", "no");
annullata.Annullato = true;
Check(ImportData.Scartato(annullata) && MemoriaSerie.DecisioneDelCuratore(annullata) is null, "annullato: fuori, ma non insegna");

// siti che non vogliono essere letti dai programmi
Check(SitiEsclusi.Vietato("https://www.swingdance.app/events/x") && SitiEsclusi.Vietato("swingdance.app/x"), "swingdance.app escluso");
Check(!SitiEsclusi.Vietato("https://altroswingdance.app/") && !SitiEsclusi.Vietato(null) && !SitiEsclusi.Vietato("boh"), "gli altri siti no");

// casi simili
var sheet = new List<Event>
{
    Riga("Zumbalonga Marathon Torino", "Org A", "no"), Riga("Aperitivo Swing Porto Antico", "Org B", "ok"), Riga("Tarantella Nights", "Org C", "no"),
    Riga("Tarantella Nights", "Org D", "ok"), Riga("Balboa Marathon", "Org E", "no"), Riga("Robivecchi in piazza", "Org F", "mercatino"),
    Riga("Stage Pippo", "Org G", "ok", scheda: "Workshop"),
};
var casi = new CasiSimili(sheet);
var nuova = Riga("Zumbalonga Marathon", "Org Z", "nuovo");
Check(casi.PerPrompt(nuova)?.Contains("→ no") == true, "basta un solo esempio");
Check(casi.Sospetto(nuova) > 0, "pubblicata ma simile a un no: sospetta");
Check(casi.PerPrompt(Riga("Gran Galà Sconosciuto", "Org Z", "nuovo")) is null, "niente di simile: nessun esempio");
Check(!casi.Tutti.Any(c => c.Titolo.StartsWith("Tarantella") && c.Decisione == "no"), "stesso titolo pubblicato altrove: il no è un doppione");
Check(!casi.Tutti.Any(c => c.Titolo.StartsWith("Balboa")), "no con uno stile del calendario: non insegna");
Check(casi.Tutti.Any(c => c.Titolo == "Stage Pippo" && c.Decisione == "tenuto"), "conferma in Workshop = va bene");
Check(casi.Sospetto(Riga("Stage Pippo serale", "Org G", "nuovo")) == 0, "simile a un evento confermato: non sospetta");
Check(casi.Trova(sheet[0]).All(x => x.Caso.Titolo != sheet[0].PartyName), "la serie stessa non è un esempio di se stessa");
Console.WriteLine("Tutto a posto.");

using System.Text.Json.Serialization;

namespace SiBallaImportingData.Model
{
    public class Event
    {
        public int Id { get; set; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? IdEvento { get; set; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? IdScuola { get; set; }

        public static string? NormalizzaIdEvento(string? valore) =>
            Guid.TryParseExact(valore?.Trim(), "D", out var id) && id != Guid.Empty ? id.ToString("D") : null;

        // Copia per il bollettino: integrare gli orari non deve modificare lo Sheet in memoria.
        public Event Copy() => (Event)MemberwiseClone();

        // posizione nello sheet: valorizzata solo per gli eventi letti dallo sheet, non va su AppWrite
        [JsonIgnore] public string? SheetName { get; set; }
        [JsonIgnore] public int? SheetRow { get; set; }             // numero di riga (1 = prima riga)
        [JsonIgnore] public string? SheetLocationRaw { get; set; }  // contenuto originale della colonna F

        // problema sul luogo trovato durante l'import (es. "coordinate del centro città"): da sistemare prima della mappa
        [JsonIgnore] public string? ProblemaLuogo { get; set; }
        // senza città non si sa nemmeno se è dentro il raggio: va nella sezione "Luogo da verificare" dell'email
        [JsonIgnore] public bool LuogoSconosciuto { get; set; }
        // indirizzo copiato da un'altra riga dello stesso evento (dizionario dei luoghi): da riscrivere nella colonna F
        [JsonIgnore] public bool IndirizzoDalDizionario { get; set; }
        // colonna "Luogo verificato" dello sheet: vuoto = indirizzo scritto da te, "auto" = copiato dal programma, "ok" = controllato,
        // "nuovo" = aggiunta dal programma e swing per Gemini, "da verificare" = aggiunta dal programma e da controllare
        [JsonIgnore] public string? LuogoVerificato { get; set; }
        // "annullato" scritto da te: LuogoVerificato vale "no" (fuori da tutto), ma la memoria non impara niente da questa riga
        [JsonIgnore] public bool Annullato { get; set; }
        [JsonIgnore] public int? SheetVerifiedColumn { get; set; }   // indice della colonna (0 = A), null se manca l'intestazione
        // per gli eventi trovati online da aggiungere allo sheet: valore di "Luogo verificato" deciso da Gemini
        // ("nuovo" o "da verificare"; null = non classificato, la riga va "da verificare") e il motivo da mettere nella nota
        [JsonIgnore] public string? StatoNuovaRiga { get; set; }
        [JsonIgnore] public string? MotivoVerifica { get; set; }
        // serata che è anche un workshop (pratica, ripasso, lezione + serata): resta in Serate e una copia va nella scheda Workshop
        [JsonIgnore] public bool AncheWorkshop { get; set; }
        // per le righe dello sheet: nota della cella "Luogo verificato" e riga ancora arancione ("da verificare" colorata dal
        // programma). Servono alla memoria delle serie per distinguere le tue decisioni da quelle di Gemini (ImportData.LeggiNoteVerificaAsync)
        [JsonIgnore] public string? NotaVerifica { get; set; }
        [JsonIgnore] public bool RigaArancione { get; set; }
        // colonna "Immagine" dello sheet: "sì" = file su Storage, "no" = cercata sul sito senza trovarla, vuoto = da cercare
        [JsonIgnore] public string? SheetImageRaw { get; set; }
        [JsonIgnore] public int? SheetImageColumn { get; set; }
        // colonna H (Stile) come scritta nello sheet: ParseStili tiene solo alcuni stili, il dizionario li impara tutti
        [JsonIgnore] public string? SheetStiliRaw { get; set; }
        // cella H colorata dal programma (stile dedotto, non ancora confermato da te): il dizionario non la impara
        [JsonIgnore] public bool StileDedotto { get; set; }
        // per gli eventi trovati online: da dove viene lo stile scritto in H se la fonte non lo indicava (null = dalla fonte)
        [JsonIgnore] public string? StileDedottoDa { get; set; }
        public EventDetail EventDetail { get; set; } 
        public string? PartyName { get; set; }
        public string? WorkshopName { get; set; }
        private DateTime dateStart;
        public DateTime DateStart 
        { 
            get { return dateStart; }
            set
            {
                dateStart = value;
                
                Month = MonthList[dateStart.Month - 1];
            }
        }      
        public DateTime? DateFinish { get; set; }     
        public TimeSpan Duration { get; set; }
        public string? City { get; set; }  
        public string? Country { get;set; }
        public Type? Type { get; set; }
        public string? Organizer { get; set; }
        public string? NameAndData { get; set; }
        public string? Month { get; set; }
        public string? MonthYear { get; set; }
        public bool TeachersConfirmed { get; set; }
        public bool ExchangeConfirmed { get; set; } 
        public bool Gratis { get; set; }

        public List<string> MonthList = new List<string> 
        { 
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December"
        };        
    }

    public enum Type
    {
        Event,
        Workshop,
        Serate
    }
}

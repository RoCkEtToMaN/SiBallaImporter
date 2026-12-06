using NGeoNames;
using NGeoNames.Entities;
using SiBallaImportingData.Utils;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO.Compression;
using System.Linq;
using System.Text.Json;

namespace SiBallaImportingData.Service
{
    public static class OfflineGeocoder
    {
        private static readonly HttpClient HttpClient = new HttpClient();
        private const string DownloadUrl = "http://download.geonames.org/export/dump/cities15000.zip";
        private static string ZipFileName => DataPaths.Get("cities15000.zip");
        private const string TxtEntryName = "cities15000.txt"; // nome del file dentro lo zip
        private static string TxtFileName => DataPaths.Get(TxtEntryName);


        static OfflineGeocoder()
        {
            // User-Agent richiesto dalle policy di OpenStreetMap per evitare HTTP 403
            HttpClient.DefaultRequestHeaders.UserAgent.ParseAdd("SiBallaDataImporting/1.0 (info@siballa.it)");
            HttpClient.Timeout = TimeSpan.FromSeconds(10);
        }
        public static async Task EnsureGeoNamesFileExistsAsync()
        {
            // si riscarica se è più vecchio di 30 giorni; se il download fallisce resta quello vecchio
            bool vecchio = File.Exists(TxtFileName) && (DateTime.Now - File.GetLastWriteTime(TxtFileName)).TotalDays > 30;
            if (File.Exists(TxtFileName) && !vecchio) return;

            Console.WriteLine(vecchio
                ? "[GEO] File cities15000.txt più vecchio di 30 giorni: aggiorno (~2.5 MB)..."
                : "[GEO] File cities15000.txt non trovato. Download in corso (~2.5 MB)...");

            try
            {
                using (var client = new HttpClient())
                {
                    byte[] zipBytes = await client.GetByteArrayAsync(DownloadUrl);
                    await File.WriteAllBytesAsync(ZipFileName, zipBytes);
                }

                Console.WriteLine("[GEO] Estrazione del file in corso...");
                using (ZipArchive archive = ZipFile.OpenRead(ZipFileName))
                {
                    var entry = archive.GetEntry(TxtEntryName);
                    entry?.ExtractToFile(TxtFileName, overwrite: true);
                }

                if (File.Exists(ZipFileName))
                {
                    File.Delete(ZipFileName); // Rimuove il file .zip temporaneo
                }
            }
            catch (Exception ex) when (File.Exists(TxtFileName))
            {
                Console.WriteLine($"[GEO] aggiornamento cities15000 non riuscito, resta il file precedente: {ex.Message}");
            }

            Console.WriteLine("[GEO] Database cities15000.txt pronto.");
        }
        // Lista in memoria di tutte le città del mondo
        private static List<ExtendedGeoName> _worldCities = new List<ExtendedGeoName>();

        /// <summary>
        /// Da chiamare una sola volta all'avvio dell'applicazione (es. nel Main)
        /// </summary>
        /// <param name="geoNamesFilePath">Il percorso del file cities15000.txt</param>
        public static void Initialize(string geoNamesFilePath)
        {
            Console.WriteLine("[GEO] Caricamento del database geografico globale in memoria...");

            try
            {
                // Legge il file di GeoNames e lo salva in RAM (richiede circa 1-2 secondi)
                _worldCities = GeoFileReader.ReadExtendedGeoNames(geoNamesFilePath).ToList();
                Console.WriteLine($"[GEO] Caricate {_worldCities.Count} città. Geocoding offline pronto.");
                CustomLocationsManager.Load();   // città trovate su Nominatim nelle esecuzioni precedenti
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[GEO ERRORE] Impossibile caricare il file GeoNames: {ex.Message}");
            }
        }

            /// <summary>
            /// Restituisce Latitudine e Longitudine filtrando per città e (opzionalmente) per nazione.
            /// </summary>
            public static (double Latitude, double Longitude) GetCoordinates(string cityName, string countryInput = null)
            {
                if (string.IsNullOrWhiteSpace(cityName) || !_worldCities.Any())
                    return (0, 0);

                // Usa CountryCodeHelper.ToIso2Code già definito nel tuo progetto[cite: 1]
                string targetIso = !string.IsNullOrWhiteSpace(countryInput)
                    ? CountryCodeHelper.ToIso2Code(countryInput)
                    : null;

                // 1. Filtra per nome città o nomi alternativi
                var cityMatches = _worldCities.Where(x =>
                    x.Name.Equals(cityName, StringComparison.OrdinalIgnoreCase) ||
                    (x.AlternateNames != null && x.AlternateNames.Contains(cityName, StringComparer.OrdinalIgnoreCase))
                );

                // 2. Se la nazione è specificata, filtra per CountryCode
                if (!string.IsNullOrEmpty(targetIso))
                {
                    var countryMatches = cityMatches
                        .Where(x => x.CountryCode.Equals(targetIso, StringComparison.OrdinalIgnoreCase))
                        .ToList();

                    if (countryMatches.Any())
                    {
                        var bestInCountry = countryMatches.OrderByDescending(x => x.Population).First();
                        return (bestInCountry.Latitude, bestInCountry.Longitude);
                    }
                    else
                    {
                       var saved = CustomLocationsManager.TryGet(cityName, targetIso);
                       if (saved is not null) return saved.Value;

                       return Task.Run(() => FetchFromWebAndSaveAsync(cityName, targetIso)).Result;
                    }
                }

                // 3. Fallback: prende il miglior risultato globale per popolazione
                var globalMatches = cityMatches.ToList();
                if (globalMatches.Any())
                {
                    var bestGlobal = globalMatches.OrderByDescending(x => x.Population).First();
                    return (bestGlobal.Latitude, bestGlobal.Longitude);
                }

                return (0, 0);
            }

        /// <summary>
        /// Città da scrivere per un evento con coordinate (e-swing manda spesso provincia o regione al posto della città,
        /// es. "Metropolitan France", "Trentino Alto Adige", "District de Lausanne"):
        /// 1. la città indicata è una città vera vicina alle coordinate (in Italia: una città italiana qualsiasi) -> resta com'è;
        /// 2. il nome scritto dall'organizzatore (es. "Nizza", "Losanna", "Bolzano") è una città vicina -> quello
        ///    (in Italia così com'è scritto, all'estero col nome GeoNames: "Nice", "Lausanne", come nello Sheet);
        /// 3. in Italia il nome dell'organizzatore anche se è un paese piccolo (GeoNames ha solo le città sopra 15.000 abitanti);
        /// 4. la città GeoNames più popolosa entro 10 km, o la più vicina entro 15 km; altrimenti resta quella indicata.
        /// </summary>
        public static string? CittaDalleCoordinate(string? citta, string? nomeOrganizzatore, string? paese, double lat, double lon)
        {
            if (!_worldCities.Any() || (lat == 0 && lon == 0)) return citta;
            var vicine = Vicine(lat, lon);
            bool italia = Italia(paese);
            if (CittaVera(citta, italia, vicine))
                return citta;

            // "Wien, Österreich" -> "Wien"
            var scritta = nomeOrganizzatore?.Split(',')[0].Trim();
            if (!string.IsNullOrEmpty(scritta))
            {
                var trovata = vicine.FirstOrDefault(x => StessoNome(x.Citta, scritta)).Citta;
                if (trovata != null)
                    return italia ? scritta : trovata.Name;
                if (italia)
                    return scritta;
            }

            return CittaGrandeVicina(vicine)?.Nome ?? citta;
        }

        /// <summary>
        /// Per le righe già nello Sheet (senza il nome scritto dall'organizzatore): null se la città va bene (città vera vicina alle
        /// coordinate, in Italia una città italiana qualsiasi), altrimenti la città proposta dalle coordinate e la sua distanza
        /// (Proposta null = nessuna città entro 15 km)
        /// </summary>
        public static (string? Proposta, double Km)? CittaDaCorreggere(string? citta, string? paese, double lat, double lon)
        {
            if (!_worldCities.Any() || (lat == 0 && lon == 0)) return null;
            var vicine = Vicine(lat, lon);
            if (CittaVera(citta, Italia(paese), vicine)) return null;
            var grande = CittaGrandeVicina(vicine);
            return (grande?.Nome, grande?.Km ?? 0);
        }

        // città entro 25 km, dalla più vicina (filtro sulla distanza prima di confrontare i nomi: sono 34.000)
        private static List<(ExtendedGeoName Citta, double Km)> Vicine(double lat, double lon) => _worldCities
            .Select(c => (Citta: c, Km: DistanzaKm(lat, lon, c.Latitude, c.Longitude)))
            .Where(x => x.Km <= 25)
            .OrderBy(x => x.Km)
            .ToList();

        private static bool StessoNome(ExtendedGeoName c, string nome) =>
            c.Name.Equals(nome, StringComparison.OrdinalIgnoreCase) ||
            c.NameASCII?.Equals(nome, StringComparison.OrdinalIgnoreCase) == true ||
            (c.AlternateNames != null && c.AlternateNames.Contains(nome, StringComparer.OrdinalIgnoreCase));

        public static bool Italia(string? paese) =>
            string.Equals(paese?.Trim(), "Italia", StringComparison.OrdinalIgnoreCase)
            || string.Equals(CountryCodeHelper.ToIso2Code(paese ?? ""), "IT", StringComparison.OrdinalIgnoreCase);

        // nomi (con le varianti) delle città italiane di GeoNames: calcolati una volta sola
        private static HashSet<string>? _nomiItaliani;
        private static HashSet<string> NomiItaliani => _nomiItaliani ??= _worldCities
            .Where(c => c.CountryCode == "IT")
            .SelectMany(c => new[] { c.Name, c.NameASCII }.Concat(c.AlternateNames ?? Enumerable.Empty<string>()))
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        // nomi delle località dell'elenco mondiale dei CAP (GeoNames, anche i paesi piccoli: Titchfield, Cefalù, Ginzling)
        private static HashSet<string>? _localitaCap;
        private static HashSet<string> LocalitaCap => _localitaCap ??=
            IstatDownloader.ZipToCityMap.Values.ToHashSet(StringComparer.OrdinalIgnoreCase);

        // parole da ente amministrativo: con queste il nome non è una città anche se esiste una località omonima
        private static readonly System.Text.RegularExpressions.Regex Amministrativo = new(
            @"\b(county|region|regional|bezirk|district|province|provincia|prefecture|okres|obvod|landkreis|kreis|canton|kanton|" +
            @"wahlkreis|administrative|municipio|d[ée]partement|metropolitan|community of|comunidad|voivodeship|oblast)\b",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        /// <summary>
        /// La città scritta va bene (si cambia solo un nome che non è una località: provincia, regione, contea…):
        /// città vicina alle coordinate, in Italia una città italiana qualsiasi ("Torino" anche per un evento a Roletto: le serie
        /// nello Sheet stanno sotto quella città), oppure una località dell'elenco dei CAP (paesi sotto i 15.000 abitanti)
        /// </summary>
        private static bool CittaVera(string? citta, bool italia, List<(ExtendedGeoName Citta, double Km)> vicine)
        {
            var indicata = System.Net.WebUtility.HtmlDecode(citta ?? "").Trim();
            if (string.IsNullOrEmpty(indicata) || indicata.Equals("undefined", StringComparison.OrdinalIgnoreCase)) return false;
            if (vicine.Any(x => StessoNome(x.Citta, indicata))) return true;
            if (Amministrativo.IsMatch(indicata)) return false;
            if (italia && NomiItaliani.Contains(indicata)) return true;
            return LocalitaCap.Contains(indicata);
        }

        // la più popolosa entro 10 km (la città, non il quartiere: "Paris" e non "Paris 05 Panthéon", "Brussels" e non
        // "Saint-Gilles"), altrimenti la più vicina entro 15 km
        private static (string Nome, double Km)? CittaGrandeVicina(List<(ExtendedGeoName Citta, double Km)> vicine)
        {
            // niente quartieri (GeoNames PPLX = parte di una città: "Quarto Oggiaro", "West Town", "Favoriten")
            var citta = vicine.Where(x => x.Citta.FeatureCode != "PPLX").ToList();
            var scelta = citta.Where(x => x.Km <= 10).OrderByDescending(x => x.Citta.Population).FirstOrDefault();
            if (scelta.Citta is null) scelta = citta.FirstOrDefault(x => x.Km <= 15);
            return scelta.Citta is null ? null : (scelta.Citta.Name, scelta.Km);
        }

        private static double DistanzaKm(double lat1, double lon1, double lat2, double lon2)
        {
            const double R = 6371;
            double dLat = (lat2 - lat1) * Math.PI / 180, dLon = (lon2 - lon1) * Math.PI / 180;
            double a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                       Math.Cos(lat1 * Math.PI / 180) * Math.Cos(lat2 * Math.PI / 180) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
            return R * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
        }

        private static async Task<(double Latitude, double Longitude)> FetchFromWebAndSaveAsync(string cityName, string countryIso)
        {
            try
            {
                // 1. Rispetta la frequenza massima di 1 richiesta al secondo per Nominatim
                await Task.Delay(1000);

                // Costruisce la query di ricerca (es. "São Pedro do Sul, PT")
                string query = string.IsNullOrWhiteSpace(countryIso)
                    ? cityName
                    : $"{cityName}, {countryIso}";

                string url = $"https://nominatim.openstreetmap.org/search?q={Uri.EscapeDataString(query)}&format=json&limit=1";

                // 2. Chiamata API HTTP
                var response = await HttpClient.GetAsync(url);
                if (!response.IsSuccessStatusCode) return (0, 0);

                string json = await response.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                // 3. Parsing del risultato JSON
                if (root.ValueKind == JsonValueKind.Array && root.GetArrayLength() > 0)
                {
                    var firstMatch = root[0];

                    if (double.TryParse(firstMatch.GetProperty("lat").GetString(), CultureInfo.InvariantCulture, out double lat) &&
                        double.TryParse(firstMatch.GetProperty("lon").GetString(), CultureInfo.InvariantCulture, out double lon))
                    {
                        // 4. SALVATAGGIO IMMEDIATO NEL FILE custom_locations.json
                        CustomLocationsManager.AddAndSave(cityName, countryIso, lat, lon);

                        Console.WriteLine($"[GEO WEB SUCCESS] Trovata e salvata: {cityName} ({countryIso}) -> Lat: {lat}, Lon: {lon}");
                        return (lat, lon);
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[GEO WEB ERRORE] Impossibile recuperare '{cityName}': {ex.Message}");
            }

            return (0, 0);
        }
    }
}


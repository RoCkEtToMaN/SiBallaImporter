// Puntate di SideBalla (/sideballa), dalla più recente. Per aggiungerne una basta copiare il blocco e cambiare i testi.
// Il centro della puntata è il podcast; tutto il resto sono schede facoltative: se una voce manca, la scheda non compare.
// podcast: { file: "nome.mp3" } in sito/puntate/ (max 25 MB), voci: "chi parla", esempio: true = avviso "audio di esempio".
// foto: file in sito/puntate/, sempre con credito e link alla licenza.
// testi: link al testo di una canzone. Non copiare qui le parole: sono protette dal diritto d'autore.
// id: finisce nel link (/sideballa?id=...). video/brani: "youtube" è il codice di 11 caratteri del video.
// colore: sfondo della copertina. breve: nome corto per i link. persone.puntata: id di un'altra puntata su quella persona.
// stile: come nel calendario eventi (Lindy Hop, Balboa, Blues...), serve per "Vai a ballare".
window.SIDEBALLA = [
  {
    id: "frankie-manning",
    numero: 2,
    colore: "#56CCF2",
    titolo: "Frankie Manning, due vite in pista",
    breve: "Frankie Manning",
    sommario: "Fa volare il Lindy Hop, poi per trent'anni lavora alle poste. E a più di settant'anni ricomincia.",
    luogo: "Harlem, poi il mondo",
    podcast: { file: "frankie-manning.mp3", esempio: true },
    storia: [
      "Frankie Manning nasce in Florida il 26 maggio 1914 e cresce a Harlem. Impara nelle sale per ragazzi e poi arriva al Savoy Ballroom: per lui, raccontava, era come andare all'università.",
      "Nel 1935, in una gara al Savoy, si fa rotolare sulla schiena la compagna Frieda Washington, che atterra a tempo sull'altro lato. È l'aerial più famoso della storia. Poi arrivano le coreografie per i Whitey's Lindy Hoppers, le tournée e il cinema.",
      "Finita l'epoca delle grandi orchestre, Manning lavora per trent'anni alle poste. Nel 1986 due giovani ballerini, Erin Stevens e Steven Mitchell, lo cercano per imparare da lui. Ricomincia a insegnare, gira il mondo e nel 1989 vince un Tony Award per le coreografie di Black and Blue.",
      "Muore nel 2009, a 94 anni. Il 26 maggio, il suo compleanno, oggi è la giornata mondiale del Lindy Hop."
    ],
    curiosita: "Fu davvero il primo aerial? Spesso si racconta così, ma alcune fonti dicono che i ballerini della generazione precedente, quella di Shorty George Snowden, provavano già acrobazie nei primi anni '30.",
    video: {
      titolo: "Shim Sham a Houston, 2006",
      youtube: "SqOHJBzxypU",
      nota: "Manning ha più di novant'anni e guida lo Shim Sham al festival Lindyfest."
    },
    brani: [
      { titolo: "Down South Camp Meetin'", artista: "Fletcher Henderson", anno: 1934, youtube: "UEDG8kTQRNA",
        nota: "Il brano che Manning chiese per la gara del 1935. Quella sera lo suonava Chick Webb; questa è la versione di Henderson, che lo compose." },
      { titolo: "Jumpin' at the Woodside", artista: "Count Basie", anno: 1938, youtube: "qL0Cy4Dyaac",
        nota: "Prende il nome da un albergo di Harlem. Segui la sezione ritmica: è il motore di tutto." },
      { titolo: "'Tain't What You Do", artista: "Jimmie Lunceford", anno: 1939, youtube: "66JiT_cW6Qc",
        nota: "Per molti ballerini è il brano dello Shim Sham." }
    ],
    testi: [
      { titolo: "'Tain't What You Do", nota: "\"Non conta quello che fai, ma come lo fai\": il titolo sembra un consiglio per chi balla.",
        url: "https://genius.com/search?q=Tain%27t+What+You+Do+Jimmie+Lunceford" }
    ],
    foto: [
      { file: "frankie-manning-2005.jpg", testo: "Frankie Manning a Herräng, in Svezia, nell'estate del 2005.", credito: "UsJTK. Pubblico dominio",
        url: "https://commons.wikimedia.org/wiki/File:FrankieManning-2005-07-16.jpg" },
      { file: "savoy-1936.jpg", testo: "In pista al Savoy Ballroom, 1936.", credito: "Autore sconosciuto, da Life. Pubblico dominio",
        url: "https://commons.wikimedia.org/wiki/File:Dancing_at_the_Savoy_Ballroom_1936.jpg" },
      { file: "norma-miller-2009.jpg", testo: "Norma Miller a Seattle, nel 2009.", credito: "Joe Mabel, CC BY-SA 3.0",
        url: "https://commons.wikimedia.org/wiki/File:Norma_Miller_05.jpg" }
    ],
    prova: {
      titolo: "Entra nello Shim Sham",
      passi: [
        "Guarda il video una volta senza ballare: conta quante volte il gruppo si ferma.",
        "Rimettilo e segui solo i piedi, senza preoccuparti delle braccia.",
        "Alla prossima serata mettiti in fondo alla fila e segui chi hai davanti."
      ],
      bozza: true
    },
    persone: [
      { nome: "Frieda Washington", chi: "La compagna dell'aerial del 1935",
        testo: "Provò con Manning il passo e lo portò in gara davanti al pubblico del Savoy. In alcune fonti il nome è scritto Freda." },
      { nome: "Norma Miller", chi: "La regina dello swing",
        testo: "Ballerina dei Whitey's Lindy Hoppers insieme a Manning. Decenni dopo si ritrovarono a insegnare e a raccontare quegli anni." },
      { nome: "Chick Webb", chi: "L'orchestra di casa al Savoy",
        testo: "Due anni dopo la gara di Manning sfidò Benny Goodman nella stessa sala.", puntata: "battaglia-del-savoy" }
    ],
    stile: "Lindy Hop",
    fonti: [
      { t: "Frankie Manning (National Endowment for the Arts)", url: "https://www.arts.gov/honors/heritage/frankie-manning" },
      { t: "Frankie Manning (Wikipedia)", url: "https://en.wikipedia.org/wiki/Frankie_Manning" },
      { t: "History of Lindy Hop (Wikipedia)", url: "https://en.wikipedia.org/wiki/History_of_Lindy_Hop" }
    ]
  },
  {
    id: "battaglia-del-savoy",
    numero: 1,
    colore: "#FFD400",
    breve: "La battaglia del Savoy",
    titolo: "La battaglia del Savoy",
    sommario: "Harlem, 11 maggio 1937. Due orchestre, una pista: chi fa ballare di più?",
    luogo: "Savoy Ballroom, New York",
    data: "11 maggio 1937",
    storia: [
      "Il Savoy Ballroom occupa un isolato intero di Lenox Avenue, a Harlem. Ha due palchi: quando un'orchestra finisce, l'altra attacca. E, cosa rara per l'epoca, in pista bianchi e neri ballano insieme.",
      "L'orchestra di casa è quella di Chick Webb, batterista. La sera dell'11 maggio 1937 arriva a sfidarlo Benny Goodman, il clarinettista che i giornali chiamano \"re dello swing\".",
      "A decidere è la sala, che è lì per ballare. Il mese dopo la rivista Metronome titola: \"Chick Webb sconfigge Benny Goodman!\""
    ],
    curiosita: "Quanta gente c'era? Le fonti non concordano: si va da 4.000 persone, più o meno quante ne teneva la sala, a oltre 20.000. Anche questo fa parte della leggenda.",
    video: {
      titolo: "Hellzapoppin' (1941)",
      youtube: "ahoJReiCaPk",
      nota: "Quattro anni dopo, al cinema. Sono i Whitey's Lindy Hoppers, il gruppo nato proprio al Savoy: tra loro Frankie Manning e Norma Miller."
    },
    brani: [
      { titolo: "Harlem Congo", artista: "Chick Webb", anno: 1937, youtube: "AEkKebXTPeU",
        nota: "Lo stesso anno della sfida. Segui la batteria: è Webb che guida tutti." },
      { titolo: "Stompin' at the Savoy", artista: "Benny Goodman", anno: 1936, youtube: "jRqNa29H6XY",
        nota: "Porta il nome della sala. Webb lo aveva inciso due anni prima, nel 1934." },
      { titolo: "King Porter Stomp", artista: "Benny Goodman", anno: 1935, youtube: "6_oij2nRArA",
        nota: "Ance e ottoni si rispondono di continuo, come in una conversazione." }
    ],
    foto: [
      { file: "savoy-1936.jpg", testo: "In pista al Savoy Ballroom, 1936.", credito: "Autore sconosciuto, da Life. Pubblico dominio",
        url: "https://commons.wikimedia.org/wiki/File:Dancing_at_the_Savoy_Ballroom_1936.jpg" }
    ],
    prova: {
      titolo: "Balla le due orchestre",
      passi: [
        "Metti Harlem Congo e cammina sul posto a tempo, senza passi.",
        "Quando entra una sezione nuova, cambia qualcosa: direzione, altezza, braccia.",
        "Rifallo con Stompin' at the Savoy. Che cosa cambia nel tuo corpo?"
      ],
      bozza: true
    },
    persone: [
      { nome: "Chick Webb", chi: "Batterista, di casa al Savoy",
        testo: "Nato a Baltimora, a Harlem dirige la sua orchestra già nel 1926. Con lui canta una giovanissima Ella Fitzgerald." },
      { nome: "Benny Goodman", chi: "Clarinettista, lo sfidante",
        testo: "La sua orchestra porta lo swing al grande pubblico americano a metà degli anni '30." },
      { nome: "Whitey's Lindy Hoppers", chi: "I ballerini del Savoy",
        testo: "Li riunisce Herbert \"Whitey\" White, che al Savoy lavorava. Ballano in teatro e al cinema; il gruppo si scioglie nel 1942, con la guerra.", puntata: "frankie-manning" }
    ],
    stile: "Lindy Hop",
    fonti: [
      { t: "Savoy Ballroom (Wikipedia)", url: "https://en.wikipedia.org/wiki/Savoy_Ballroom" },
      { t: "Chick Webb (Kennedy Center)", url: "https://www.kennedy-center.org/education/resources-for-educators/classroom-resources/media-and-interactives/artists/webb-chick/" },
      { t: "Chick Webb (Rx Music)", url: "https://rxmusic.com/editorial/unsung-musicians-chick-webb/" },
      { t: "Battle of the Bands (Barry Popik)", url: "https://barrypopik.com/blog/battle_of_the_bands_savoy_ballroom" },
      { t: "Whitey's Lindy Hoppers (Wikipedia)", url: "https://en.wikipedia.org/wiki/Whitey%27s_Lindy_Hoppers" }
    ]
  }
];

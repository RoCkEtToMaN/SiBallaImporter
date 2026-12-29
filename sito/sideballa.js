// Pagina /sideballa: mostra una puntata (?id=...) o, senza id, l'elenco delle puntate, preso da sideballa-dati.js.
// YouTube si carica solo dopo un clic, e suona un solo video alla volta.
(function () {
  var MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  var GIORNI = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
  var main = document.getElementById("puntata");
  var puntate = window.SIDEBALLA || [];
  var id = new URLSearchParams(location.search).get("id");
  function trova(x) { return puntate.filter(function (q) { return q.id === x; })[0]; }
  var p = trova(id);
  if (!puntate.length) { main.innerHTML = '<p class="vuoto">La prima puntata è in arrivo.</p>'; return; }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function web(u) { return /^https?:\/\//i.test(u || "") ? u : ""; }
  function indirizzo(x) { return "/sideballa?id=" + encodeURIComponent(x.id); }
  function copertina(x, titolo) {
    return '<p class="dove">Puntata ' + esc(x.numero) + "<br>" + esc(x.luogo) + "</p><" + titolo + ">" + esc(x.titolo) + "</" + titolo +
      '><p class="sommario">' + esc(x.sommario) + "</p>";
  }
  function colore(x) { return ' style="background:' + esc(x.colore || "#FFD400") + '"'; }
  function par(t) { return "<p>" + esc(t) + "</p>"; }

  // ---- elenco: la più recente in grande, poi le altre ----
  if (!p) {
    main.className = "elenco-p";
    main.innerHTML = '<p class="intro">Ogni puntata è una storia: un podcast da ascoltare e, se vuoi, video, foto e brani da scoprire.</p>' +
      '<div class="copertine">' + puntate.map(function (x) {
        return '<a class="copertina-p" href="' + indirizzo(x) + '"' + colore(x) + ">" + copertina(x, "h2") + '<span class="apri-p">Apri la puntata</span></a>';
      }).join("") + "</div>";
    return;
  }

  document.title = p.titolo + " · SideBalla";
  var altre = puntate.filter(function (x) { return x !== p; });
  var pod = p.podcast && /^[\w-]+\.(mp3|m4a)$/.test(p.podcast.file || "") ? p.podcast : null;

  // ---- schede: una per ogni materiale presente nei dati ----
  var schede = [];
  function scheda(tipo, html) { schede.push({ tipo: tipo, html: html }); }
  function apriVideo(codice, titolo, etichetta) {
    return '<button type="button" class="apri-yt" data-yt="' + esc(codice) + '" data-titolo="' + esc(titolo) + '"><span aria-hidden="true">▶</span>' + etichetta + "</button>";
  }
  if (p.video) scheda("Video", "<h3>" + esc(p.video.titolo) + "</h3><p>" + esc(p.video.nota) + "</p>" + apriVideo(p.video.youtube, p.video.titolo, "Guarda"));
  (p.foto || []).forEach(function (f) {
    scheda("Foto", '<img src="/puntate/' + esc(f.file) + '" alt="' + esc(f.testo) + '" loading="lazy"><p>' + esc(f.testo) +
      '</p><p class="credito">Foto: <a href="' + esc(web(f.url)) + '" target="_blank" rel="noopener">' + esc(f.credito) + "</a></p>");
  });
  (p.brani || []).forEach(function (b) {
    scheda("Musica", "<h3>" + esc(b.titolo) + "</h3><p><b>" + esc(b.artista) + ", " + esc(b.anno) + "</b><br>" + esc(b.nota) + "</p>" +
      apriVideo(b.youtube, b.titolo + ", " + b.artista, "Ascolta"));
  });
  (p.testi || []).forEach(function (t) {
    scheda("Testi", "<h3>" + esc(t.titolo) + "</h3><p>" + esc(t.nota) + '</p><a class="puls" href="' + esc(web(t.url)) + '" target="_blank" rel="noopener">Cerca il testo su Genius</a>');
  });
  (p.persone || []).forEach(function (x) {
    var q = trova(x.puntata);
    scheda("Persone", "<h3>" + esc(x.nome) + "</h3><p><b>" + esc(x.chi) + "</b><br>" + esc(x.testo) + "</p>" +
      (q ? '<a class="puls" href="' + indirizzo(q) + '">Vai alla puntata: ' + esc(q.breve) + "</a>" : ""));
  });
  if (p.storia) scheda("Da leggere", "<h3>La storia in breve</h3><details><summary>Leggi</summary>" + p.storia.map(par).join("") +
    (p.curiosita ? par(p.curiosita) : "") + "</details>");
  if (p.prova) scheda("Prova", "<h3>" + esc(p.prova.titolo) + "</h3><ol>" + p.prova.passi.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol>" +
    (p.prova.bozza ? '<p class="credito">Bozza: da far rivedere a un insegnante.</p>' : ""));
  var tipi = schede.map(function (s) { return s.tipo; }).filter(function (t, i, v) { return v.indexOf(t) === i; });

  main.innerHTML =
    '<p class="torna-p"><a href="/sideballa">← Tutte le puntate</a></p><header class="copertina-p apertura"' + colore(p) + "><div>" + copertina(p, "h2") + "</div>" +
      (pod ? '<div class="podcast"><button type="button" class="suona" aria-label="Ascolta la puntata"><span aria-hidden="true">▶</span></button>' +
        '<div class="barra"><input type="range" min="0" max="1000" value="0" step="1" aria-label="Punto di ascolto" disabled>' +
        '<div class="tempi"><span class="ora">0:00</span><span class="durata"></span></div></div>' +
        '<div class="comandi"><button type="button" data-salta="-15">Indietro 15 s</button><button type="button" data-salta="15">Avanti 15 s</button>' +
        '<button type="button" class="velocita" aria-label="Velocità 1×">1×</button></div>' +
        '<p class="stato-pod" role="status">' + (pod.esempio ? "Audio di esempio con voce sintetica: la puntata vera sarà registrata." : pod.voci ? "Con " + esc(pod.voci) : "") + "</p></div>"
        : '<p class="podcast"><b>Il podcast di questa puntata è in arrivo.</b></p>') + "</header>" +
    '<section class="tappa" id="schede"><h3>Per approfondire</h3><div class="chips" role="group" aria-label="Filtra le schede"><button type="button" data-tipo="" aria-pressed="true">Tutto</button>' +
      tipi.map(function (t) { return '<button type="button" data-tipo="' + esc(t) + '" aria-pressed="false">' + esc(t) + "</button>"; }).join("") + "</div>" +
      '<div class="schede-p">' + schede.map(function (s) {
        return '<article class="card" data-tipo="' + esc(s.tipo) + '"><p class="tipo-p">' + esc(s.tipo) + "</p>" + s.html + "</article>";
      }).join("") + "</div></section>" +
    '<section class="tappa" id="balla"><h3>Vai a ballare</h3><p class="nota-p" id="serateNota" role="status">Cerco le prossime serate…</p>' +
      '<ul class="serate-p" id="serate"></ul><div class="riga-puls"><button type="button" class="puls" id="vicino" hidden>Trova le più vicine a me</button>' +
      '<a class="puls" href="/">Tutti gli eventi</a></div></section>' +
    '<div class="riga-puls"><button type="button" class="puls" id="condividi">Condividi la puntata</button><span class="nota-p" id="esito" role="status"></span></div>' +
    (altre.length ? '<section class="tappa"><h3>Altre puntate</h3><div class="altre-p">' + altre.slice(0, 3).map(function (x) {
      return '<a href="' + indirizzo(x) + '"' + colore(x) + "><b>" + esc(x.titolo) + "</b><span>Puntata " + esc(x.numero) + "</span></a>";
    }).join("") + "</div></section>" : "") +
    '<p class="fonti-p">Fonti: ' + p.fonti.map(function (f) {
      return '<a href="' + esc(web(f.url)) + '" target="_blank" rel="noopener">' + esc(f.t) + "</a>";
    }).join(", ") + ". Video e musica sono riprodotti da YouTube.</p>";

  main.querySelectorAll(".chips button").forEach(function (b) {
    b.addEventListener("click", function () {
      main.querySelectorAll(".chips button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      main.querySelectorAll(".schede-p .card").forEach(function (c) {
        c.hidden = !!b.dataset.tipo && c.dataset.tipo !== b.dataset.tipo;
        if (c.hidden) chiudiYT(c);
      });
    });
  });

  // ---- YouTube dentro la scheda: uno alla volta, e mai insieme al podcast ----
  var audio = null;
  function chiudiYT(dove) {
    (dove || main).querySelectorAll(".schermo").forEach(function (s) {
      var b = s.parentNode.querySelector(".apri-yt");
      s.remove(); b.hidden = false;
    });
  }
  main.querySelectorAll(".apri-yt").forEach(function (b) {
    b.addEventListener("click", function () {
      if (audio) audio.pause();
      chiudiYT();
      var s = document.createElement("div"), f = document.createElement("iframe");
      s.className = "schermo";
      f.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(b.dataset.yt) + "?autoplay=1&playsinline=1&rel=0";
      f.title = b.dataset.titolo;
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.referrerPolicy = "strict-origin-when-cross-origin";
      f.allowFullscreen = true;
      s.appendChild(f); b.hidden = true; b.parentNode.appendChild(s);
    });
  });

  // ---- podcast: player nella copertina, più una barra in basso quando la copertina esce dallo schermo ----
  if (pod) (function () {
    audio = new Audio();
    audio.preload = "metadata";
    audio.src = "/puntate/" + pod.file;
    var testa = main.querySelector(".apertura"), suona = testa.querySelector(".suona"), cursore = testa.querySelector("input");
    var ora = testa.querySelector(".ora"), durata = testa.querySelector(".durata"), stato = testa.querySelector(".stato-pod");
    var velocita = testa.querySelector(".velocita"), chiave = "siballa-podcast-" + p.id, iniziato = false, visibile = true, salvato = 0;
    var mini = document.createElement("div");
    mini.className = "mini-pod"; mini.hidden = true;
    mini.innerHTML = '<button type="button" class="suona" aria-label="Pausa"><span aria-hidden="true">❚❚</span></button><a href="#puntata"><b>' + esc(p.breve || p.titolo) + '</b><span class="ora"></span></a>';
    document.body.appendChild(mini);
    var suonaMini = mini.querySelector(".suona"), oraMini = mini.querySelector(".ora");
    function mmss(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
    function pronto() { return isFinite(audio.duration) && audio.duration > 0; }
    function disegna() {
      ora.textContent = mmss(audio.currentTime);
      oraMini.textContent = mmss(audio.currentTime) + (pronto() ? " di " + mmss(audio.duration) : "");
      if (pronto()) cursore.value = Math.round(audio.currentTime / audio.duration * 1000);
      cursore.setAttribute("aria-valuetext", mmss(audio.currentTime));
    }
    function pulsanti() {
      [suona, suonaMini].forEach(function (b) {
        b.setAttribute("aria-label", audio.paused ? "Ascolta la puntata" : "Pausa");
        b.firstChild.textContent = audio.paused ? "▶" : "❚❚";
      });
    }
    function barraMini() { mini.hidden = !iniziato || visibile; document.body.classList.toggle("con-mini", !mini.hidden); }
    function errore() { stato.textContent = "Non riesco a caricare l'audio. Riprova tra poco."; }
    function alterna() { if (audio.paused) audio.play().catch(function (e) { if (e.name !== "AbortError") errore(); }); else audio.pause(); }
    function vai(t) { if (pronto()) { audio.currentTime = Math.min(audio.duration, Math.max(0, t)); disegna(); } }
    function salva(t) { try { if (t) localStorage.setItem(chiave, String(Math.floor(t))); else localStorage.removeItem(chiave); } catch (e) {} }
    suona.addEventListener("click", alterna); suonaMini.addEventListener("click", alterna);
    cursore.addEventListener("input", function () { vai(cursore.value / 1000 * audio.duration); });
    testa.querySelectorAll("[data-salta]").forEach(function (b) { b.addEventListener("click", function () { vai(audio.currentTime + Number(b.dataset.salta)); }); });
    velocita.addEventListener("click", function () {
      var v = { 1: 1.25, 1.25: 1.5, 1.5: 1 }[audio.playbackRate] || 1;
      audio.playbackRate = v;
      velocita.textContent = String(v).replace(".", ",") + "×";
      velocita.setAttribute("aria-label", "Velocità " + velocita.textContent);
    });
    audio.addEventListener("loadedmetadata", function () {
      cursore.disabled = false; durata.textContent = mmss(audio.duration);
      // riprende da dove si era rimasti (solo su questo browser)
      var t = 0; try { t = Number(localStorage.getItem(chiave)) || 0; } catch (e) {}
      if (t > 5 && t < audio.duration - 10) vai(t);
    });
    audio.addEventListener("play", function () { iniziato = true; chiudiYT(); pulsanti(); barraMini(); });
    audio.addEventListener("pause", function () { pulsanti(); if (!audio.ended) salva(audio.currentTime); });
    audio.addEventListener("ended", function () { salva(0); pulsanti(); });
    audio.addEventListener("error", errore);
    audio.addEventListener("timeupdate", function () {
      disegna();
      if (Math.abs(audio.currentTime - salvato) > 5) { salvato = audio.currentTime; salva(salvato); }
    });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (v) { visibile = v[v.length - 1].isIntersecting; barraMini(); }, { rootMargin: "-120px 0px 0px 0px" }).observe(testa);
    // comandi sulla schermata di blocco del telefono
    if ("mediaSession" in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: p.titolo, artist: "SideBalla", album: "siBalla" });
      [["play", function () { audio.play().catch(errore); }], ["pause", function () { audio.pause(); }],
        ["seekbackward", function () { vai(audio.currentTime - 15); }], ["seekforward", function () { vai(audio.currentTime + 15); }]].forEach(function (x) {
        try { navigator.mediaSession.setActionHandler(x[0], x[1]); } catch (e) {}
      });
    }
  })();

  // ---- prossime serate dello stesso stile, da eventi.json ----
  var nota = document.getElementById("serateNota"), lista = document.getElementById("serate"), vicino = document.getElementById("vicino");
  var serate = [];
  function giorno(s) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || "");
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
  }
  function distanza(a, b, c, d) {
    var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
  }
  function mostra(righe) {
    lista.innerHTML = righe.slice(0, 5).map(function (e) {
      var nome = web(e.link) ? '<a href="' + esc(e.link) + '" target="_blank" rel="noopener">' + esc(e.nome) + "</a>" : "<b>" + esc(e.nome) + "</b>";
      return '<li><div class="giorno">' + GIORNI[e.data.getDay()] + "<br>" + e.data.getDate() + " " + MESI[e.data.getMonth()] + "</div><div>" + nome +
        '<div class="nota-p">' + esc(e.dove) + (e.km == null ? "" : " (" + (e.km < 1 ? "meno di 1" : Math.round(e.km)) + " km)") + "</div></div></li>";
    }).join("");
  }
  fetch("/eventi.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    var oggi = new Date(); oggi.setHours(0, 0, 0, 0);
    var cerca = p.stile.toLowerCase().split(" ")[0];   // nello Sheet lo stile può essere "Lindy" o "Lindy Hop"
    (d.fogli || []).filter(function (f) { return /serat/i.test(f.nome); }).forEach(function (f) {
      var col = {};
      f.colonne.forEach(function (c, i) { col[c.trim().toLowerCase()] = i; });
      f.eventi.forEach(function (ev) {
        var c = ev.celle, quando = giorno(c[col.inizio]);
        if (!quando || quando < oggi || (c[col.stile] || "").toLowerCase().indexOf(cerca) < 0) return;
        var luogo = (c[col.luogo] || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
        serate.push({ data: quando, nome: c[col["nome evento"]] || "Serata", dove: luogo.slice(1).join(", ") || luogo[0] || "",
          italia: /^ital/i.test(luogo[0] || ""), link: c[col.riferimento], lat: ev.lat, lng: ev.lng });
      });
    });
    serate.sort(function (a, b) { return a.data - b.data; });
    var italiane = serate.filter(function (e) { return e.italia; });
    nota.textContent = italiane.length ? "Le prossime serate " + p.stile + " in Italia." : "Per ora nessuna serata " + p.stile + " in calendario.";
    mostra(italiane);
    vicino.hidden = !navigator.geolocation || !serate.some(function (e) { return e.lat != null; });
  }).catch(function () { nota.textContent = "Non riesco a leggere il calendario. Trovi le serate nella pagina degli eventi."; });

  vicino.addEventListener("click", function () {
    nota.textContent = "Cerco la tua posizione…";
    navigator.geolocation.getCurrentPosition(function (pos) {
      var fine = new Date(); fine.setDate(fine.getDate() + 30);
      var qui = serate.filter(function (e) { return e.lat != null && e.data <= fine; }).map(function (e) {
        return Object.assign({}, e, { km: distanza(pos.coords.latitude, pos.coords.longitude, e.lat, e.lng) });
      }).sort(function (a, b) { return a.km - b.km || a.data - b.data; });
      if (!qui.length) { nota.textContent = "Nessuna serata " + p.stile + " nei prossimi 30 giorni."; return; }
      nota.textContent = "Le serate " + p.stile + " più vicine a te nei prossimi 30 giorni.";
      mostra(qui);
    }, function () { nota.textContent = "Posizione non disponibile: ecco le prossime serate in Italia."; }, { timeout: 10000, maximumAge: 600000 });
  });

  document.getElementById("condividi").addEventListener("click", function () {
    var url = location.origin + indirizzo(p), esito = document.getElementById("esito");
    if (navigator.share) { navigator.share({ title: p.titolo, text: p.sommario, url: url }).catch(function () {}); return; }
    if (!navigator.clipboard) { esito.textContent = url; return; }
    navigator.clipboard.writeText(url).then(function () { esito.textContent = "Link copiato."; }, function () { esito.textContent = url; });
  });
})();

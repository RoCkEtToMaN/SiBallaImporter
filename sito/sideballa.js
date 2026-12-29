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
    main.innerHTML = '<p class="intro">Ogni puntata è una storia: la leggi, guardi un video, ascolti qualche brano e trovi dove andare a ballare.</p>' +
      '<div class="copertine">' + puntate.map(function (x) {
        return '<a class="copertina-p" href="' + indirizzo(x) + '"' + colore(x) + ">" + copertina(x, "h2") + '<span class="apri-p">Apri la puntata</span></a>';
      }).join("") + "</div>";
    return;
  }

  document.title = p.titolo + " · SideBalla";
  var altre = puntate.filter(function (x) { return x !== p; });
  main.innerHTML =
    '<p class="torna-p"><a href="/sideballa">← Tutte le puntate</a></p><header class="copertina-p"' + colore(p) + ">" + copertina(p, "h2") + "</header>" +
    '<nav class="tappe" aria-label="Parti della puntata"><a href="#storia">Storia</a><a href="#guarda">Guarda</a>' +
      '<a href="#ascolta">Ascolta</a><a href="#prova">Prova</a><a href="#balla">Vai a ballare</a></nav>' +
    '<section class="tappa storia-p" id="storia"><h3>La storia</h3>' + p.storia.map(par).join("") +
      (p.curiosita ? '<p class="nota-p">' + esc(p.curiosita) + "</p>" : "") + "</section>" +
    '<section class="tappa" id="guarda"><h3>Guarda</h3><div class="schermo" id="schermo"></div>' +
      "<p><b>" + esc(p.video.titolo) + '</b><br><span class="nota-p">' + esc(p.video.nota) + "</span></p></section>" +
    '<section class="tappa" id="ascolta"><h3>Ascolta</h3><ul class="brani-p">' + p.brani.map(function (b, i) {
      return '<li><button type="button" class="brano-p" data-brano="' + i + '" aria-expanded="false"><span class="i" aria-hidden="true">▶</span>' +
        "<span><b>" + esc(b.titolo) + "</b><small>" + esc(b.artista) + ", " + esc(b.anno) + "</small></span></button>" +
        '<p class="nota-p">' + esc(b.nota) + "</p></li>";
    }).join("") + "</ul></section>" +
    '<section class="tappa prova-p" id="prova"><h3>Prova: ' + esc(p.prova.titolo) + "</h3><ol>" +
      p.prova.passi.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol>" +
      (p.prova.bozza ? '<p class="avviso">Bozza: da far rivedere a un insegnante.</p>' : "") + "</section>" +
    '<section class="tappa persone" id="persone"><h3>Chi c\'è in questa storia</h3>' + p.persone.map(function (x) {
      return "<details><summary>" + esc(x.nome) + " <small>" + esc(x.chi) + "</small></summary>" + par(x.testo) +
        (trova(x.puntata) ? '<p><a href="' + indirizzo(trova(x.puntata)) + '">Vai alla puntata: ' + esc(trova(x.puntata).breve) + "</a></p>" : "") + "</details>";
    }).join("") + "</section>" +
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

  // ---- video e brani ----
  var schermo = document.getElementById("schermo");
  function frame(codice, titolo) {
    var f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(codice) + "?autoplay=1&playsinline=1&rel=0";
    f.title = titolo;
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.allowFullscreen = true;
    return f;
  }
  function chiudiBrani() {
    main.querySelectorAll(".brano-p[aria-expanded=true]").forEach(function (b) {
      b.setAttribute("aria-expanded", "false");
      b.querySelector(".i").textContent = "▶";
      b.parentNode.querySelector(".schermo").remove();
    });
  }
  function videoFermo() {
    schermo.innerHTML = '<button type="button" class="avvia"><span aria-hidden="true">▶</span>Guarda la scena</button>';
    schermo.firstChild.addEventListener("click", function () {
      chiudiBrani();
      schermo.replaceChildren(frame(p.video.youtube, p.video.titolo));
    });
  }
  videoFermo();
  main.querySelectorAll(".brano-p").forEach(function (b) {
    b.addEventListener("click", function () {
      var aperto = b.getAttribute("aria-expanded") === "true";
      chiudiBrani();
      if (aperto) return;
      if (schermo.querySelector("iframe")) videoFermo();
      var brano = p.brani[+b.dataset.brano];
      var s = document.createElement("div");
      s.className = "schermo";
      s.appendChild(frame(brano.youtube, brano.titolo + ", " + brano.artista));
      b.parentNode.appendChild(s);
      b.setAttribute("aria-expanded", "true");
      b.querySelector(".i").textContent = "■";
    });
  });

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

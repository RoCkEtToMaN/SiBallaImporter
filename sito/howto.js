// Apre i video da "Come funziona" e dai pulsanti della guida con data-howto.
// I video si rifanno con sito/video/copioni.py.
(function () {
  var VIDEO = ["home", "per-te", "storia", "rubriche", "scuole", "musica", "2026", "app", "bacheca", "community", "novita"];
  var pagina = location.pathname.replace(/\/$/, "").replace(/^.*\//, "").replace(/\.html$/, "") || "home";
  if (pagina === "index") pagina = "home";
  if (pagina === "home" && new URLSearchParams(location.search).get("vista") === "per-te") pagina = "per-te";
  var pulsanti = Array.from(document.querySelectorAll("button[data-howto]")).filter(function (btn) {
    return VIDEO.indexOf(btn.dataset.howto) >= 0;
  });
  if (VIDEO.indexOf(pagina) >= 0) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "hwBtn";
    btn.dataset.howto = pagina;
    btn.innerHTML = "&#9654; Come funziona";
    document.body.appendChild(btn);
    pulsanti.push(btn);
  }
  if (!pulsanti.length) return;

  var st = document.createElement("style");
  st.textContent =
    "#hwBtn{position:fixed;right:16px;bottom:16px;z-index:50;border:0;border-radius:999px;padding:11px 16px;" +
    "background:#ffd21f;color:#111;font:700 15px system-ui,-apple-system,Segoe UI,sans-serif;" +
    "box-shadow:0 6px 20px rgba(0,0,0,.4);cursor:pointer}" +
    "#hwDlg{border:0;padding:0;background:transparent;max-width:min(92vw,420px);overflow:visible}" +
    "#hwDlg::backdrop{background:rgba(0,0,0,.78)}" +
    "#hwDlg video{display:block;width:100%;max-height:85vh;border-radius:18px;background:#000}" +
    "#hwDlg .chiudi-hw{position:absolute;top:8px;right:8px;border:0;border-radius:50%;width:36px;height:36px;" +
    "background:rgba(0,0,0,.6);color:#fff;font-size:20px;line-height:36px;cursor:pointer}";
  document.head.appendChild(st);

  var dlg = document.createElement("dialog");
  dlg.id = "hwDlg";
  dlg.innerHTML = '<button type="button" class="chiudi-hw" aria-label="Chiudi">&times;</button>' +
    '<video controls playsinline muted preload="none"></video>';
  document.body.appendChild(dlg);

  // statistiche (tabella "Come funziona" in /statistiche): aperture del video e visioni fino in fondo.
  // window.siballaConta esiste solo dove conta.js conta (non su anteprima né con ?noconta).
  var videoAttivo;
  function conta(cosa) { if (window.siballaConta) window.siballaConta({ t: "howto", pagina: videoAttivo, cosa: cosa }); }
  var finito = false;

  var v = dlg.querySelector("video");
  pulsanti.forEach(function (btn) {
    btn.setAttribute("aria-haspopup", "dialog");
    btn.addEventListener("click", function () {
      var nome = btn.dataset.howto;
      if (nome !== videoAttivo) {
        videoAttivo = nome;
        var cartella = location.protocol === "file:" ? "video/" : "/video/";
        v.src = cartella + "howto-" + nome + ".mp4?v=4";
        v.poster = cartella + "howto-" + nome + ".jpg?v=4";
      } else {
        v.currentTime = 0;
      }
      finito = false;
      dlg.setAttribute("aria-label", btn.getAttribute("aria-label") || "Video: come funziona questa pagina");
      dlg.showModal();
      v.play().catch(function () {});
      conta("aperto");
    });
  });
  v.addEventListener("ended", function () { if (!finito) { finito = true; conta("finito"); } });
  dlg.querySelector(".chiudi-hw").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", function () { if (!dlg.open) v.pause(); });
})();

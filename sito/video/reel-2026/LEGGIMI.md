# Reel e storia "siBalla 2026 in numeri"
Dal PC (Python con playwright, imageio-ffmpeg, google-auth, requests, tzdata; Chrome installato), con `PYTHONIOENCODING=utf-8`:
1. `python dati.py`: legge lo Sheet (sola lettura) e scrive `dati-reel.json`; i numeri sono gli stessi della pagina `/2026`
2. `python reel.py prova 5 9.8 15.8 19.8`: fotogrammi di controllo `f-*.jpg`
3. `python reel.py video`: `../social/reel-2026.mp4` e la copertina
4. `python storia.py`: `../social/storia-2026.png`
5. `node invia.mjs --invia`: manda reel e storie per email (senza `--invia` è una prova e non parte niente)

`italia.json` = contorno dell'Italia, da Natural Earth (pubblico dominio).

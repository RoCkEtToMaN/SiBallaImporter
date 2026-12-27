"""python reel.py prova 1 2.3 4 ...  -> fotogrammi singoli;   python reel.py video -> reel-2026.mp4 + copertina"""
import base64, json, os, subprocess, sys, time
import imageio_ffmpeg
from playwright.sync_api import sync_playwright
QUI = os.path.dirname(os.path.abspath(__file__))
dati = json.load(open(os.path.join(QUI, "dati-reel.json"), encoding="utf-8"))
logo = "data:image/svg+xml;base64," + base64.b64encode(open(os.path.join(QUI, "..", "..", "logo-app.svg"), "rb").read()).decode()
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1080, "height": 1920})
    pg.on("pageerror", lambda e: print("ERRORE", e)); pg.on("console", lambda m: print("console:", m.text))
    pg.goto("file:///" + os.path.join(QUI, "reel.html").replace("\\", "/"))
    info = pg.evaluate("([d, l]) => prepara(d, l)", [dati, logo]); print(info)
    img = lambda t: base64.b64decode(pg.evaluate("t => { render(t); return c.toDataURL('image/jpeg', .96) }", t).split(",")[1])
    if sys.argv[1] == "prova":
        for t in map(float, sys.argv[2:]):
            open(os.path.join(QUI, f"f-{t:05.2f}.jpg"), "wb").write(img(t))
    else:
        FPS, n = 30, round(info[2] * 30); t0 = time.time()
        uscita = os.path.join(QUI, "..", "social", "reel-2026.mp4")
        ff = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", str(FPS), "-i", "-",
            "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-map", "0:v", "-map", "1:a", "-shortest",
            "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-profile:v", "high", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
            "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", uscita], stdin=subprocess.PIPE)
        for i in range(n): ff.stdin.write(img(i / FPS))
        ff.stdin.close(); ff.wait()
        open(os.path.join(QUI, "..", "social", "reel-2026-copertina.jpg"), "wb").write(img(2.4))
        print(f"{n} fotogrammi in {time.time() - t0:.0f} s, {os.path.getsize(uscita) / 1e6:.1f} MB")
    b.close()

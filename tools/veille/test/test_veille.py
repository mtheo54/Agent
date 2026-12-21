#!/usr/bin/env python3
"""Test de la veille sur un faux TikTok local (fil, fenêtre de connexion, recherche, lecteur), avec des vidéos dont on
connaît la vérité : « rapide » (11 coupes en 6 s, son), « lent » (aucune coupe, ça bouge, son), « muet » (2 coupes,
pas de son). Il vérifie les coupes, le son capté alors que Chrome est muet, les chiffres lus et le résumé.
Usage : python tools/veille/test/test_veille.py [chemin_de_chrome]   (ffmpeg requis)"""
import functools
import http.server
import json
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import omnis_veille as OV  # noqa: E402

VIDS = [  # (fichier, j'aime, hashtags)
    ('rapide', '1.2M', ['#flstudio', '#beatmaking']), ('lent', '3 400', ['#flstudio']), ('muet', '12,5K', ['#lol']),
    ('rapide', '980K', ['#flstudio', '#astuce']), ('lent', '2 100', ['#lol']), ('rapide', '1,5 M', ['#flstudio']),
]


def clips(d: Path) -> None:
    ff = lambda *a: subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *a], check=True)
    cols = ['red', 'green', 'blue', 'yellow', 'cyan', 'magenta', 'white', 'orange', 'purple', 'gray', 'pink', 'brown']
    (d / 'l.txt').write_text(''.join(f"file s{i}.mp4\n" for i in range(12)))
    for i, c in enumerate(cols):
        ff('-f', 'lavfi', '-i', f'color=c={c}:size=360x640:rate=30:duration=0.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(d / f's{i}.mp4'))
    ff('-f', 'concat', '-safe', '0', '-i', str(d / 'l.txt'), '-c', 'copy', str(d / 'rv.mp4'))
    ff('-i', str(d / 'rv.mp4'), '-f', 'lavfi', '-i', 'sine=frequency=300:duration=6', '-shortest', '-c:v', 'copy', '-c:a', 'aac', str(d / 'rapide.mp4'))
    ff('-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=500:duration=6', '-shortest',
       '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', str(d / 'lent.mp4'))
    (d / 'l2.txt').write_text(''.join(f"file m{i}.mp4\n" for i in range(3)))
    for i, c in enumerate(['black', 'white', 'red']):
        ff('-f', 'lavfi', '-i', f'color=c={c}:size=360x640:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(d / f'm{i}.mp4'))
    ff('-f', 'concat', '-safe', '0', '-i', str(d / 'l2.txt'), '-c', 'copy', str(d / 'muet.mp4'))


def item(i: int, f: str, likes: str, tags: list[str]) -> str:
    t = ' '.join(f'<a href="/tag/{x[1:]}">{x}</a>' for x in tags)
    return f'''<div class="it" data-e2e="recommend-list-item-container"><video src="/{f}.mp4" autoplay muted playsinline loop></video>
<div class="side"><strong data-e2e="like-count">{likes}</strong><strong data-e2e="comment-count">{i * 7}</strong><strong data-e2e="share-count">{i}</strong></div>
<div class="info"><a data-e2e="browse-username">@createur{i}</a><div data-e2e="video-desc">Vidéo {i} : astuce {f} {t}</div>
<a href="/@createur{i}/video/{1000 + i}">lien</a><div data-e2e="browse-music">son original</div></div></div>'''


CSS = '''<style>body{margin:0;background:#000;color:#fff;font:14px sans-serif}.feed{height:100vh;overflow-y:scroll;scroll-snap-type:y mandatory}
.it{height:100vh;scroll-snap-align:start;position:relative}.it video{width:100%;height:100%;object-fit:cover}.side{position:absolute;right:6px;bottom:120px;display:flex;flex-direction:column;gap:10px}
.info{position:absolute;left:8px;bottom:20px;right:60px}#login{position:fixed;inset:0;background:#000c;display:flex;align-items:center;justify-content:center}</style>'''
KEYS = '''<script>let k=0;const its=()=>document.querySelectorAll('.it');addEventListener('keydown',e=>{if(e.key==='ArrowDown'){k=Math.min(its().length-1,k+1);its()[k].scrollIntoView();}});
setTimeout(()=>{const m=document.createElement('div');m.id='login';m.innerHTML='<div>Connecte-toi <button data-e2e="modal-close-inner-button">x</button></div>';document.body.append(m);m.querySelector('button').onclick=()=>m.remove();},800);</script>'''


class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/foryou':
            return self.page(CSS + '<div class="feed">' + ''.join(item(i, *v) for i, v in enumerate(VIDS[:3])) + '</div>' + KEYS)
        if p == '/search/video':
            return self.page(''.join(f'<a href="/@createur{i}/video/{1000 + i}">résultat {i}</a><br>' for i in range(3, 6)))
        if '/video/' in p:
            i = int(p.rsplit('/', 1)[1]) - 1000
            nxt = f"<script>addEventListener('keydown',e=>{{if(e.key==='ArrowDown')location.href='/@createur{i + 1}/video/{1001 + i}'}})</script>" if i + 1 < len(VIDS) else ''
            coms = ''.join(f'<p data-e2e="comment-level-1">commentaire {k} de la vidéo {i}{" : partie 2 ?" if k == 0 else ""}</p>' for k in range(3))
            return self.page(CSS + item(i, *VIDS[i]) + coms + nxt)
        return super().do_GET()

    def page(self, body: str):
        b = ('<!doctype html><meta charset="utf-8">' + body).encode()
        self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

    def log_message(self, *a):
        pass


def main() -> None:
    d = Path(tempfile.mkdtemp(prefix='veille-'))
    clips(d)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(d)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    pont = d / 'pont'
    a = SimpleNamespace(heures=0.2, pont=str(pont), requetes='fl studio', sans_fil=False, par_tour=3, regard_max=6.0, max_videos=6, whisper='',
                        chrome=sys.argv[1] if len(sys.argv) > 1 else '', headless=True, base=f'http://127.0.0.1:{srv.server_port}', pauses=0,
                        commentaires=40, seuil_commentaires=20000, langue='fr')
    OV.Veille(a).run()
    srv.shutdown()
    vs = [json.loads(l) for l in (pont / 'veille' / 'videos.jsonl').read_text(encoding='utf-8').splitlines()]
    res = json.loads((pont / 'veille' / 'resume.json').read_text(encoding='utf-8'))
    ok = True

    def check(c, m):
        nonlocal ok
        print(('ok   ' if c else 'ÉCHEC ') + m)
        ok &= bool(c)
    check(len(vs) == 6, f'6 vidéos regardées ({len(vs)})')
    for v in vs:
        f = v['legende'].split('astuce ')[1].split()[0]
        m, e = v['montage'], v['ecoute']
        if f == 'rapide':
            vues = int(m['secondes_vues'] / 0.5)  # coupes toutes les 0,5 s pendant ce qu'il a regardé
            check(vues - 1 <= m['coupes'] <= vues + 1 and m['premiere_coupe'] is not None and m['premiere_coupe'] < 0.75, f"rapide : {m['coupes']} coupes ({vues} attendues sur {m['secondes_vues']} s regardées), 1re à {m['premiere_coupe']} s (0,5 attendue)")
        elif f == 'lent':
            check(m['coupes'] == 0, f"lent : {m['coupes']} coupe (0 attendue), mouvement {m['mouvement']}")
        else:
            check(1 <= m['coupes'] <= 2, f"muet : {m['coupes']} coupes (2 attendues, la 2e à 4 s)")
        check(e['son_capte'] == (f != 'muet'), f"{f} : son capté {e['son_capte']} alors que Chrome est muet ({e['son']}, volume {e['volume']})")
        if f == 'muet':
            check(e['son'] == 'pas de son dans la vidéo', f"muet : « {e['son']} »")
    check({v['likes_n'] for v in vs} >= {1.2e6, 3400, 12500, 980e3, 2100, 1.5e6}, 'j\'aime lus et convertis (1.2M, 3 400, 12,5K, 980K, 2 100, 1,5 M)')
    check(any(v['source'].startswith('recherche') for v in vs) and any(v['source'] == 'fil' for v in vs), 'fil et recherche')
    check(res['top'] and res['top']['coupes_par_10s'] > res['reste']['coupes_par_10s'], f"résumé : les meilleures coupent plus ({res['top'] and res['top']['coupes_par_10s']} contre {res['reste'] and res['reste']['coupes_par_10s']} par 10 s)")
    check(any('coupent' in l for l in res['lecons']), 'leçon de montage : ' + ' | '.join(res['lecons']))
    lus = {v['likes_n']: v.get('commentaires_lus') for v in vs}
    check(all(lus[k] and lus[k][0].endswith('partie 2 ?') for k in (1.2e6, 980e3, 1.5e6)) and not any(lus[k] for k in (3400, 12500, 2100)),
          "commentaires lus seulement pour les vidéos qui marchent (plus de 20 000 j'aime)")
    r = [v for v in vs if 'rapide' in v['legende']][0]['montage']
    check(len(r['coupes_t']) == r['coupes'] and all(b > a for a, b in zip(r['coupes_t'], r['coupes_t'][1:])), f"instant de chaque coupe : {r['coupes_t'][:5]}…")
    check('mouvement_par_s' in r and 'texte_ecran' in r, 'mouvement seconde par seconde et texte à l\'écran relevés')
    # pièces seules : tempo, texte à l'écran
    import numpy as np
    pcm = np.zeros(16000 * 8, dtype=np.float32)
    for k in range(int(8 * 2)):  # un clic toutes les 0,5 s : 120 battements par minute
        pcm[k * 8000: k * 8000 + 400] = 0.8
    bpm = OV.tempo(pcm)
    check(bpm is not None and abs(bpm - 120) <= 3, f'tempo d\'un clic toutes les 0,5 s : {bpm} (120 attendu)')
    check(OV.tempo(np.full(16000 * 8, 0.3, dtype=np.float32)) is None, 'son continu : pas de tempo inventé')
    g = np.full((160, 90), 40.0, dtype=np.float32)
    check(not OV.texte_dans(g), 'image unie : pas de texte')
    g[120:132, 10:80] = np.tile([40.0, 250.0, 40.0, 250.0], (12, 18))[:, :70]
    check(OV.texte_dans(g), 'bande de lettres contrastées : texte vu')
    g2 = np.full((160, 90), 40.0, dtype=np.float32)
    g2[120:132, 30:58] = np.tile([40.0, 250.0], (12, 14))
    check(OV.texte_dans(g2), 'texte court (28 colonnes) : vu aussi')
    check(OV.merite_commentaires({'likes_n': 4000, 'partages_n': 900}, 20000) and not OV.merite_commentaires({'likes_n': 4000, 'partages_n': 10}, 20000),
          'commentaires lus aussi pour une vidéo peu vue mais très partagée')
    print('veille : tout est bon' if ok else 'veille : ÉCHEC')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()

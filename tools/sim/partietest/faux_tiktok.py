#!/usr/bin/env python3
"""Banc d'essai de la partie test d'OMNIS : un faux TikTok local, avec de vraies vidéos fabriquées (voix de synthèse
espeak-ng, musique, coupes, texte à l'écran) dont on connaît la vérité. La vraie veille (tools/veille) les regarde,
puis OMNIS les étudie avec son vrai code (tools/sim/partietest.cpp).

Usage : python faux_tiktok.py dossier [port]   (ffmpeg et espeak-ng requis) ; sert le site jusqu'à Ctrl+C.
        Écrit dossier/verite.json : ce qu'OMNIS devrait conclure pour chaque vidéo.
"""
import functools
import http.server
import json
import subprocess
import sys
from pathlib import Path

# kind : la vérité attendue. coupe : secondes entre deux coupes (0 : un seul plan qui bouge). bpm : musique (0 : aucune).
VIDEOS = [
    dict(id='sidechain', kind='parfaite', likes='1.8M', vues='9.5M', com='12K', part='140K', duree=16, coupe=0.5, bpm=120, texte='SIDECHAIN EN 3 CLICS',
         legende='Le sidechain dans FL Studio en 3 clics #flstudio #beatmaking',
         voix="Tu fais encore ton sidechain à la main ? Regarde. Trois clics dans FL Studio et c'est réglé. Enregistre-la pour ta prochaine prod.",
         coms=['partie 2 sur le mix stp', 'la suite ?? 😂', "j'ai testé ça marche", 'mdr le bruit du kick', 'partie 2 ?', 'enregistrée merci']),
    dict(id='wave', kind='parfaite', likes='1.2M', vues='7.1M', com='8K', part='90K', duree=18, coupe=1.0, bpm=100, texte='9 SUR 10 RATENT ÇA',
         legende='Le wave management expliqué en 15 secondes #lol #leagueoflegends',
         voix="Neuf joueurs sur dix ratent leur wave management. Pousse avant le dragon, jamais après. Et dis-moi en commentaire ton rang ?",
         coms=['je suis gold ça marche ?', 'enfin quelqu un qui explique', 'testé en ranked ça marche', 'et en jungle ?', 'partie 2 sur le freeze']),
    dict(id='obs', kind='pepite', likes='4K', vues='30K', com='300', part='900', duree=15, coupe=1.5, bpm=0, texte='LE RÉGLAGE CACHÉ',
         legende='Le réglage OBS que personne ne connaît #obs #stream',
         voix="Personne ne te dit ça sur OBS. Coche cette case et ton stream ne lag plus. Teste et dis-moi ?",
         coms=['sérieux ça marche ?', 'et sur mac ?', 'je savais pas merci', 'ça marche aussi pour twitch ?']),
    dict(id='crepes', kind='inspiration', likes='2.5M', vues='14M', com='20K', part='300K', duree=16, coupe=0.8, bpm=110, texte='ARRÊTE ÇA',
         legende='Arrête de rater tes crêpes #cuisine #recette',
         voix="Arrête de rater tes crêpes. Trois gestes. Et regarde le résultat.",
         coms=['trop bien', 'testé ce matin', 'merci']),
    dict(id='haine', kind='inutile', likes='900K', vues='5M', com='30K', part='10K', duree=20, coupe=1.0, bpm=0, texte='MON AVIS',
         legende='fl studio : les femmes produisent mal #flstudio', voix="Mon avis sur le mixage, sans filtre.", coms=['honte', 'raciste et sexiste']),
    dict(id='polemique', kind='risquee', likes='1.1M', vues='6M', com='25K', part='8K', duree=18, coupe=1.0, bpm=0, texte='IL COPIE TOUT ?',
         legende='Ce producteur FL Studio copie tout ? #flstudio', voix="Ce producteur copie tout ? Regarde bien la mélodie.",
         coms=["c'est faux", "n'importe quoi", 'fake', 'honte à toi']),
] + [dict(id=f'patch{i}', kind='tendance', likes=f'{n}K', vues=f'{n * 6}K', com='200', part='150', duree=25, coupe=3.0, bpm=0, texte='PATCH 25.24',
          legende=f'Le nouveau patch LoL ce qui change {i} #patch2524 #lol', voix="Le nouveau patch change tout. Voilà ce qu'il faut savoir.", coms=[])
     for i, n in enumerate([8, 12, 6, 9])] + [
    dict(id=f'banal{i}', kind='inutile', likes=f'{n}', vues='', com='3', part='0', duree=32, coupe=0, bpm=0, texte='',
         legende=f'{sujet} #fyp', voix=f"Salut tout le monde, aujourd'hui on va parler un peu de {sujet}. Alors voilà, c'est assez simple en fait.", coms=[])
    for i, (n, sujet) in enumerate([(300, 'premiere pro'), (900, 'capcut'), (150, 'fl studio'), (2100, 'obs'), (450, 'blender'), (700, 'la jungle'),
                                    (1200, 'davinci resolve'), (90, 'mon setup'), (3000, 'photoshop'), (600, 'after effects')])]
COULEURS = ['0x1d3557', '0xe63946', '0x2a9d8f', '0xf4a261', '0x6a4c93', '0xffbe0b', '0x3a86ff', '0x8338ec', '0xfb5607', '0x06d6a0']


def ff(*a):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *a], check=True)


def fabriquer(v, d: Path) -> None:
    out = d / f"{v['id']}.mp4"
    if out.exists():
        return
    voix = d / f"{v['id']}.wav"
    subprocess.run(['espeak-ng', '-v', 'fr', '-s', '165', '-w', str(voix), v['voix']], check=True)
    D = v['duree']
    # image : des plans de couleur coupés tous les `coupe` s, ou un seul plan qui bouge
    if v['coupe']:
        n = int(D / v['coupe']) + 1
        src = ''.join(f"color=c={COULEURS[k % len(COULEURS)]}:s=360x640:r=30:d={v['coupe']}[c{k}];" for k in range(n))
        img = src + ''.join(f'[c{k}]' for k in range(n)) + f'concat=n={n}:v=1:a=0,trim=duration={D}'
    else:
        img = f'testsrc2=s=360x640:r=30:d={D}'
    if v['texte']:
        img += f",drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='{v['texte']}':fontcolor=white:fontsize=30:box=1:boxcolor=black@0.6:x=(w-tw)/2:y=h*0.72"
    img += '[v]'
    # son : la voix, et une musique à `bpm` (un coup sourd à chaque temps)
    if v['bpm']:
        p = 60 / v['bpm']
        son = f"aevalsrc='0.5*sin(2*PI*70*t)*exp(-25*mod(t,{p:.4f}))':s=16000:d={D}[m];[1:a]aresample=16000,apad=whole_dur={D}[s];[s][m]amix=inputs=2:duration=first[a]"
    else:
        son = f'[1:a]aresample=16000,apad=whole_dur={D}[a]'
    ff('-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-i', str(voix), '-filter_complex', img + ';' + son, '-map', '[v]', '-map', '[a]',
       '-t', str(D), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', str(out))


def item(i: int, v) -> str:
    tags = ' '.join(f'<a href="/tag/{t[1:]}">{t}</a>' for t in v['legende'].split() if t.startswith('#'))
    desc = ' '.join(t for t in v['legende'].split() if not t.startswith('#'))
    return f'''<div class="it"><video src="/{v['id']}.mp4" autoplay muted playsinline loop></video>
<div class="side"><strong data-e2e="like-count">{v['likes']}</strong><strong data-e2e="comment-count">{v['com']}</strong><strong data-e2e="share-count">{v['part']}</strong>
{f'<strong data-e2e="video-views">{v["vues"]}</strong>' if v['vues'] else ''}</div>
<div class="info"><a data-e2e="browse-username">@{v['id']}_createur</a><div data-e2e="video-desc">{desc} {tags}</div>
<a href="/@{v['id']}/video/{2000 + i}">lien</a><div data-e2e="browse-music">son original</div></div></div>'''


CSS = '''<style>body{margin:0;background:#000;color:#fff;font:14px sans-serif}.it{height:100vh;position:relative}.it video{width:100%;height:100%;object-fit:cover}
.side{position:absolute;right:6px;bottom:120px;display:flex;flex-direction:column;gap:10px}.info{position:absolute;left:8px;bottom:20px;right:60px}</style>'''


class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/search/video':
            return self.page('<a href="/@x/video/2000">résultat</a>')
        if '/video/' in p:
            i = int(p.rsplit('/', 1)[1]) - 2000
            if not 0 <= i < len(VIDEOS):
                return self.page('')
            nxt = f"<script>addEventListener('keydown',e=>{{if(e.key==='ArrowDown')location.href='/@x/video/{2001 + i}'}})</script>" if i + 1 < len(VIDEOS) else ''
            coms = ''.join(f'<p data-e2e="comment-level-1">{c}</p>' for c in VIDEOS[i]['coms'])
            return self.page(CSS + item(i, VIDEOS[i]) + coms + nxt)
        return super().do_GET()

    def page(self, body):
        b = ('<!doctype html><meta charset="utf-8">' + body).encode()
        self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

    def log_message(self, *a):
        pass


def main():
    d = Path(sys.argv[1]); d.mkdir(parents=True, exist_ok=True)
    for v in VIDEOS:
        fabriquer(v, d)
    (d / 'verite.json').write_text(json.dumps({f"/video/{2000 + i}": v['kind'] for i, v in enumerate(VIDEOS)}, ensure_ascii=False, indent=1))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[2]) if len(sys.argv) > 2 else 8765), functools.partial(H, directory=str(d)))
    print(f'faux TikTok prêt : http://127.0.0.1:{srv.server_port} ({len(VIDEOS)} vidéos)', flush=True)
    srv.serve_forever()


if __name__ == '__main__':
    main()

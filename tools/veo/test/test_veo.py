#!/usr/bin/env python3
"""Test du programme Veo sur un FAUX Gemini local (le vrai n'est pas joignable ici, et on ne pilote pas un vrai compte
dans un test). Vérifie : une demande valide part, le mode Vidéo est choisi, le prompt tapé est bien celui accepté,
le clip est téléchargé dans le pont, le résultat est écrit ; une demande mal formée ou en mode API est ignorée ;
un profil pas connecté ne fait rien et le dit ; une limite atteinte arrête la journée.

Usage : python tools/veo/test/test_veo.py [chemin_de_chrome]   (ffmpeg requis pour fabriquer un faux clip)"""
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ICI = Path(__file__).resolve().parent
PROG = ICI.parent / 'omnis_veo.py'
CHROME = sys.argv[1] if len(sys.argv) > 1 else (shutil.which('google-chrome') or '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome')
ok = True
recu = []  # prompts reçus par le faux Gemini


def check(c, m):
    global ok
    print(('ok  ' if c else 'ÉCHEC ') + m)
    ok = ok and c


tmp = Path(tempfile.mkdtemp(prefix='veo-'))
clip = tmp / 'clip.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=24', '-t', '2', '-pix_fmt', 'yuv420p', str(clip)], check=True)

PAGE = """<!doctype html><meta charset=utf-8><title>Gemini</title>
<body><div id=top>%s</div>
<button id=outils aria-label="Outils">Outils</button>
<div id=menu hidden role=menu><div role=menuitemcheckbox aria-checked=false id=vid>Vidéo</div></div>
<rich-textarea><div contenteditable=true role=textbox aria-label="Saisir une requête"></div></rich-textarea>
<button aria-label="Envoyer le message" id=send>➤</button>
<div id=chat></div>
<script>
let mode = '';
outils.onclick = () => { menu.hidden = false; };
vid.onclick = () => { mode = 'video'; vid.setAttribute('aria-checked', 'true'); menu.hidden = true; };
send.onclick = async () => {
  const t = document.querySelector('[contenteditable]').innerText;
  await fetch('/recu', { method: 'POST', body: JSON.stringify({ t, mode }) });
  const p = document.createElement('p'); p.textContent = 'Je crée ta vidéo…'; chat.append(p);
  setTimeout(() => {
    if (/QUOTA/.test(t)) { const q = document.createElement('p'); q.textContent = "Tu as atteint ta limite de vidéos pour aujourd'hui. Revenez demain."; chat.append(q); return; }
    const v = document.createElement('video'); v.src = '/clip.mp4'; v.controls = true; chat.append(v);
  }, 1500);
};
</script>"""


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.startswith('/clip.mp4'):
            b = clip.read_bytes()
            self.send_response(200); self.send_header('content-type', 'video/mp4'); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        connecte = 'nonconnecte' not in self.path
        b = (PAGE % ('' if connecte else '<a href="#">Se connecter</a>')).encode()
        self.send_response(200); self.send_header('content-type', 'text/html; charset=utf-8'); self.end_headers(); self.wfile.write(b)

    def do_POST(self):
        n = int(self.headers.get('content-length') or 0)
        recu.append(json.loads(self.rfile.read(n)))
        self.send_response(204); self.end_headers()


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/app'

pont = tmp / 'pont'
dem = pont / 'veo' / 'demandes'
dem.mkdir(parents=True)


def demande(id_, nom, prompt, mode='chrome', fichier=None):
    (dem / (fichier or f'{id_}__{nom}.json')).write_text(json.dumps({'schema': 'omnis-veo/1', 'id': id_, 'nom': nom, 'prompt': prompt, 'ratio': '9:16', 'mode': mode, 'le': int(time.time())}), encoding='utf-8')


def lancer(url=URL, *extra):
    args = [sys.executable, str(PROG), '--pont', str(pont), '--chrome', CHROME, '--headless', '--url', url, '--pauses', '0', '--une-fois', '--scrute', '0.2',
            '--profil', str(tmp / 'profil'), '--chrome-arg=--no-sandbox', '--attente-min', '1', *extra]
    return subprocess.run(args, capture_output=True, text=True, timeout=240)


P1 = 'A small chrome AI with cyan eyes turns toward the camera, slow push-in, dark studio, vertical 9:16, no text.\n[00:00-00:04] it blinks.\n[00:04-00:08] it smiles.'
demande('v123', 'l3', P1)
demande('v123', 'l1', 'Ce prompt part par l\'API, pas par Chrome du tout', mode='api')
demande('v123', 'l2', 'mal nommé mais assez long', fichier='autre.json')
demande('../x', 'l0', 'identifiant dangereux, assez long')
r = lancer()
faite = pont / 'veo' / 'faites' / 'v123__l3.json'
res = json.loads(faite.read_text(encoding='utf-8')) if faite.exists() else {}
check(len(recu) == 1, f'un seul prompt envoyé à Gemini (reçus : {len(recu)})')
check(bool(recu) and recu[0]['mode'] == 'video', 'le mode Vidéo est choisi avant l\'envoi')
check(bool(recu) and recu[0]['t'].strip() == '8-second video. ' + P1.replace('\n', ' ') and '\n' not in recu[0]['t'], 'le prompt tapé est celui accepté par OMNIS, sur une seule ligne (Entrée enverrait trop tôt), précédé de la durée voulue')
check(res.get('prompt') == P1 and res.get('par') == 'chrome' and not res.get('erreur'), 'résultat écrit dans veo/faites')
check('Je crée ta vidéo' in res.get('reponse', '') and P1 not in res.get('reponse', ''), f"la réponse de Gemini est gardée pour la conversation ({res.get('reponse', '')!r})")
f = Path(res.get('fichier', '/nulle/part'))
check(f.exists() and f.read_bytes() == clip.read_bytes() and f.parent == pont / 'veo' / 'clips' / 'v123', 'clip téléchargé dans veo/clips/<id>/ (identique)')
check(not (pont / 'veo' / 'faites' / 'v123__l1.json').exists(), 'une demande en mode API est laissée à Omnis Diffusion')
viv = json.loads((pont / 'veo' / 'vivant.json').read_text(encoding='utf-8'))
check(viv.get('connecte') is True and viv.get('restants') == 2, f'vivant.json : connecté, 2 clips restants ({viv})')

# deuxième passage : rien de nouveau, rien n'est renvoyé
lancer()
check(len(recu) == 1, 'une demande déjà faite n\'est pas renvoyée')

# pas connecté : rien n'est envoyé, il le dit, la demande reste en attente
demande('v124', 'l0', 'A chrome AI waves at the camera, vertical 9:16, no text')
lancer(URL + '?nonconnecte')
viv = json.loads((pont / 'veo' / 'vivant.json').read_text(encoding='utf-8'))
check(len(recu) == 1 and viv.get('connecte') is False, 'profil pas connecté : rien envoyé, vivant.json le dit')
check(not (pont / 'veo' / 'faites' / 'v124__l0.json').exists(), 'la demande reste en attente (pas d\'échec écrit)')

# limite atteinte : la journée s'arrête, la demande reste en attente
(dem / 'v124__l0.json').unlink()
demande('v125', 'l0', 'QUOTA test: a chrome AI, vertical 9:16, no text')
lancer()
c = json.loads((pont / 'veo' / 'compteur.json').read_text(encoding='utf-8'))
viv = json.loads((pont / 'veo' / 'vivant.json').read_text(encoding='utf-8'))
check(c.get('limite') is True and viv.get('restants') == 0, 'limite de Gemini : plus rien aujourd\'hui')
check(not (pont / 'veo' / 'faites' / 'v125__l0.json').exists(), 'la demande bloquée par la limite reste en attente')
demande('v126', 'l0', 'A second clip after the limit, vertical 9:16')
n = len(recu)
lancer()
check(len(recu) == n, 'après la limite, aucune autre demande ne part')

srv.shutdown()
if not ok:
    print(r.stdout, r.stderr)
shutil.rmtree(tmp, ignore_errors=True)
print('veo : tout est bon' if ok else 'veo : ÉCHEC')
sys.exit(0 if ok else 1)

#!/usr/bin/env python3
"""Les clips Veo d'OMNIS, faits avec TON abonnement Gemini, dans Chrome.

Ce qu'il fait :
  - il surveille <pont>/veo/demandes : Omnis Diffusion n'y écrit QUE des prompts écrits par Claude et acceptés par
    OMNIS dans l'atelier (personne d'autre n'écrit là) ;
  - pour chaque demande, il ouvre gemini.google.com dans un Chrome à part, choisit « Vidéo » (Veo), tape le prompt,
    l'envoie, attend le clip et le télécharge dans <pont>/veo/clips/<id>/<nom>.mp4 ;
  - il écrit le résultat dans <pont>/veo/faites/<id>__<nom>.json ; Omnis Diffusion le monte sous la voix d'OMNIS ;
  - toutes les 30 s il écrit <pont>/veo/vivant.json : Omnis Diffusion ne demande de clip que s'il le voit tourner.

Ton compte Google : le Chrome qu'il pilote a son PROPRE profil (veo/profil, à côté de ce fichier), connecté une fois à
ton compte Google avec « --connexion ». Il ne touche ni à ton Chrome de tous les jours, ni à tes onglets. Il ne fait
rien d'autre dans Gemini que : ouvrir une conversation, choisir Vidéo, taper le prompt, envoyer, télécharger.
Google peut ne pas aimer l'usage automatisé de l'appli Gemini : il va lentement (frappe humaine, pauses), au plus
--par-jour clips par jour (3 par défaut, la limite de l'abonnement Pro est du même ordre), et s'arrête pour la
journée dès que Gemini dit que la limite est atteinte. À toi de décider si tu le lances.

Usage :
  pip install playwright
  python omnis_veo.py --connexion         (une fois : connecte ce Chrome à ton compte Google, puis ferme-le)
  python omnis_veo.py                     (tourne jusqu'à Ctrl+C, ou jusqu'au fichier <pont>/veo/STOP)
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import json
import os
import random
import re
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

ICI = Path(__file__).resolve().parent
NOM_ID = re.compile(r'^[\w.-]{1,80}$')
# Gemini change souvent ses pages : chaque élément a plusieurs façons d'être trouvé (anglais et français).
SEL_TEXTE = ['rich-textarea div[contenteditable="true"]', 'div.ql-editor[contenteditable="true"]', '[role="textbox"][contenteditable="true"]', 'div[contenteditable="true"]', 'textarea']
RE_VIDEO = re.compile(r'^\s*(vid[ée]o|create videos?|cr[ée]er des vid[ée]os?|veo)\b', re.I)
RE_OUTILS = re.compile(r'^\s*(tools|outils)\b', re.I)
RE_ENVOI = re.compile(r'(send|envoyer)', re.I)
RE_LIMITE = re.compile(r"(limite|limit|quota|réessayer plus tard|try again later|plus de vidéos aujourd'hui|come back tomorrow|revenez demain)", re.I)
RE_CONNEXION = re.compile(r'^\s*(sign in|se connecter|connexion)\s*$', re.I)


def ecrire(p: Path, data) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + '.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    os.replace(tmp, p)


def lire(p: Path):
    try:
        j = json.loads(p.read_text(encoding='utf-8'))
        return j if isinstance(j, dict) else None
    except (OSError, ValueError):
        return None


def reponse_gemini(avant: str, apres: str, envoye: str) -> str:
    """Ce que Gemini a écrit en réponse : les lignes nouvelles de la page, sans le prompt lui-même (au mieux, pour la conversation)."""
    vues = {l.strip() for l in avant.splitlines()}
    p = ' '.join(envoye.split())
    out = []
    for l in apres.splitlines():
        l = ' '.join(l.split())
        if len(l) < 2 or l in vues or l in p or l in out:
            continue
        out.append(l)
    return ' '.join(out)[:600]


def pont_defaut() -> Path:
    base = Path(os.environ.get('USERPROFILE') or os.environ.get('HOME') or '.')
    return base / 'Videos' / 'Omnis Diffusion' / 'OMNIS'


def chrome_defaut() -> str:
    for c in [os.path.expandvars(r'%ProgramFiles%\Google\Chrome\Application\chrome.exe'),
              os.path.expandvars(r'%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe'),
              os.path.expandvars(r'%LocalAppData%\Google\Chrome\Application\chrome.exe'),
              '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']:
        if c and '%' not in c and os.path.isfile(c):
            return c
    return shutil.which('google-chrome') or shutil.which('chrome') or shutil.which('chromium') or ''


def port_libre() -> int:
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Erreur(Exception):
    def __init__(self, code: str, msg: str):
        super().__init__(msg)
        self.code = code


class Veo:
    def __init__(self, a):
        self.a = a
        self.dir = Path(a.pont) / 'veo'
        for d in ('demandes', 'faites', 'clips'):
            (self.dir / d).mkdir(parents=True, exist_ok=True)
        self.profil = Path(a.profil) if a.profil else ICI / 'profil'
        self.rng = random.Random()
        self.connecte = None
        self.chrome = None
        self.pw = None
        self.browser = None
        self.reponse = ''

    # ---- état partagé avec Omnis Diffusion ----
    def compteur(self) -> dict:
        c = lire(self.dir / 'compteur.json') or {}
        jour = dt.date.today().isoformat()
        return c if c.get('jour') == jour else {'jour': jour, 'n': 0, 'limite': False}

    def restants(self) -> int:
        c = self.compteur()
        return 0 if c.get('limite') else max(0, self.a.par_jour - int(c.get('n', 0)))

    def vivant(self) -> None:
        ecrire(self.dir / 'vivant.json', {'le': int(time.time()), 'connecte': self.connecte, 'restants': self.restants(), 'par_jour': self.a.par_jour})

    def stop(self) -> bool:
        return (self.dir / 'STOP').exists()

    def a_faire(self) -> list[dict]:
        out = []
        for f in sorted((self.dir / 'demandes').glob('*.json'), key=lambda x: x.stat().st_mtime):
            d = lire(f)
            if not d or d.get('schema') != 'omnis-veo/1' or d.get('mode') != 'chrome':
                continue
            if not (NOM_ID.match(str(d.get('id', ''))) and NOM_ID.match(str(d.get('nom', '')))) or f.name != f"{d['id']}__{d['nom']}.json":
                continue
            prompt = str(d.get('prompt', '')).strip()
            if len(prompt) < 10:
                continue
            r = lire(self.dir / 'faites' / f.name)
            if r and r.get('prompt') == prompt:
                continue
            out.append({**d, 'prompt': prompt[:4000], 'fichier': f.name})
        return out

    def fait(self, d: dict, **res) -> None:
        ecrire(self.dir / 'faites' / d['fichier'], {'id': d['id'], 'nom': d['nom'], 'prompt': d['prompt'], 'par': 'chrome', 'le': int(time.time()), **res})

    # ---- Chrome ----
    def lancer_chrome(self, url: str, cdp: bool):
        exe = self.a.chrome or chrome_defaut()
        if not exe:
            print('Chrome introuvable : installe Google Chrome, ou donne son chemin avec --chrome.', file=sys.stderr)
            sys.exit(3)
        self.profil.mkdir(parents=True, exist_ok=True)
        args = [exe, f'--user-data-dir={self.profil}', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=900,1000']
        port = None
        if cdp:
            port = port_libre()
            args += [f'--remote-debugging-port={port}', '--remote-allow-origins=http://127.0.0.1']
        if self.a.headless:
            args += ['--headless=new']
        args += self.a.chrome_arg + [url]
        p = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return p, port

    def connecter(self) -> None:
        """Ouvre Chrome (son profil à lui) pour pilotage : un vrai Chrome, piloté par son port de débogage local."""
        from playwright.sync_api import sync_playwright
        self.chrome, port = self.lancer_chrome('about:blank', cdp=True)
        self.pw = sync_playwright().start()
        t0 = time.time()
        while True:
            try:
                self.browser = self.pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
                break
            except Exception:
                if time.time() - t0 > 30 or self.chrome.poll() is not None:
                    raise
                time.sleep(.5)

    def fermer(self) -> None:
        try:
            if self.browser:
                self.browser.close()
        except Exception:
            pass
        try:
            if self.pw:
                self.pw.stop()
        except Exception:
            pass
        if self.chrome and self.chrome.poll() is None:
            self.chrome.terminate()
            try:
                self.chrome.wait(10)
            except subprocess.TimeoutExpired:
                self.chrome.kill()
        self.browser = self.pw = self.chrome = None

    def pause(self, a: float, b: float, page=None) -> None:
        ms = int(self.rng.uniform(a, b) * 1000 * self.a.pauses)
        if page is not None:
            page.wait_for_timeout(ms)
        else:
            time.sleep(ms / 1000)

    # ---- une demande ----
    def premier(self, page, essais):
        for f in essais:
            try:
                loc = f()
                if loc.count() and loc.first.is_visible():
                    return loc.first
            except Exception:
                pass
        return None

    def generer(self, d: dict) -> Path:
        ctx = self.browser.contexts[0] if self.browser.contexts else self.browser.new_context()
        page = ctx.new_page()
        try:
            page.goto(self.a.url, wait_until='domcontentloaded', timeout=60000)
            self.pause(2, 4, page)
            if 'accounts.google.com' in page.url or self.premier(page, [lambda: page.get_by_role('link', name=RE_CONNEXION), lambda: page.get_by_role('button', name=RE_CONNEXION)]):
                self.connecte = False
                raise Erreur('connexion', 'Chrome du programme Veo pas connecté à Gemini : lance « omnis_veo.py --connexion »')
            self.connecte = True
            # le mode Vidéo (Veo) : un bouton direct, sinon dans le menu Outils
            btn = self.premier(page, [lambda: page.get_by_role('button', name=RE_VIDEO), lambda: page.locator('button').filter(has_text=RE_VIDEO)])
            if not btn:
                outils = self.premier(page, [lambda: page.get_by_role('button', name=RE_OUTILS), lambda: page.locator('button').filter(has_text=RE_OUTILS)])
                if outils:
                    outils.click()
                    self.pause(.6, 1.4, page)
                    btn = self.premier(page, [lambda: page.get_by_role('menuitemcheckbox', name=RE_VIDEO), lambda: page.get_by_role('menuitem', name=RE_VIDEO),
                                              lambda: page.get_by_role('button', name=RE_VIDEO), lambda: page.get_by_role('option', name=RE_VIDEO)])
            if not btn:
                raise Erreur('interface', 'bouton « Vidéo » introuvable dans Gemini (la page a changé, ou Veo n\'est pas dans ton abonnement)')
            btn.click()
            self.pause(.8, 1.6, page)
            champ = self.premier(page, [lambda s=s: page.locator(s) for s in SEL_TEXTE])
            if not champ:
                raise Erreur('interface', 'zone de saisie introuvable dans Gemini')
            champ.click()
            # une seule ligne : un retour à la ligne tapé dans Gemini enverrait le message avant la fin du prompt
            texte = re.sub(r'\s*\n\s*', ' ', d['prompt']).strip()
            if not re.search(r'9\s*:\s*16|vertical', texte, re.I):
                texte += ' Vertical 9:16 format.'
            # durée voulue (celle de la phrase) : l'abonnement Pro va jusqu'à 10 s
            sec = max(3, min(10, int(d.get('duree') or 8)))
            if not re.search(r'\b%d[- ]second' % sec, texte, re.I):
                texte = f'{sec}-second video. ' + texte
            page.keyboard.type(texte, delay=self.rng.randint(15, 45) if self.a.pauses else 0)
            self.pause(.8, 2, page)
            avant = page.locator('video').count()
            texte_avant = page.locator('body').inner_text(timeout=5000)
            self.reponse = ''
            envoi = self.premier(page, [lambda: page.get_by_role('button', name=RE_ENVOI)])
            if envoi:
                envoi.click()
            else:
                page.keyboard.press('Enter')
            # le clip (quelques minutes) ; une limite atteinte s'affiche à la place
            t0 = time.time()
            while True:
                if page.locator('video').count() > avant:
                    v = page.locator('video').nth(page.locator('video').count() - 1)
                    src = v.get_attribute('src') or (v.locator('source').first.get_attribute('src') if v.locator('source').count() else None)
                    if src:
                        break
                tout = page.locator('body').inner_text(timeout=5000)
                self.reponse = reponse_gemini(texte_avant, tout, texte)
                corps = tout[-3000:]
                if RE_LIMITE.search(corps):
                    raise Erreur('quota', 'Gemini : limite de vidéos atteinte pour aujourd\'hui')
                if time.time() - t0 > self.a.attente_min * 60:
                    raise Erreur('temps', f'pas de clip au bout de {self.a.attente_min} min')
                page.wait_for_timeout(3000)
            try:
                self.reponse = reponse_gemini(texte_avant, page.locator('body').inner_text(timeout=5000), texte)
            except Exception:
                pass
            self.pause(1, 3, page)
            data = self.telecharger(page, ctx, src)
            if len(data) < 1000:
                raise Erreur('telechargement', 'clip vide')
            dest = self.dir / 'clips' / d['id'] / (d['nom'] + '.mp4')
            dest.parent.mkdir(parents=True, exist_ok=True)
            tmp = dest.with_suffix('.mp4.tmp')
            tmp.write_bytes(data)
            os.replace(tmp, dest)
            return dest
        finally:
            try:
                page.close()
            except Exception:
                pass

    def telecharger(self, page, ctx, src: str) -> bytes:
        # dans la page (marche pour blob: et pour l'adresse du site) ; sinon avec les cookies du profil
        try:
            b64 = page.evaluate("""async src => { const r = await fetch(src, { credentials: 'include' }); if (!r.ok) throw new Error(r.status);
              const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }""", src)
            return base64.b64decode(b64)
        except Exception:
            pass
        if src.startswith('http'):
            r = ctx.request.get(src, timeout=120000)
            if r.ok:
                return r.body()
        bouton = self.premier(page, [lambda: page.get_by_role('button', name=re.compile(r'(download|télécharger)', re.I))])
        if bouton:
            with page.expect_download(timeout=120000) as dl:
                bouton.click()
            return Path(dl.value.path()).read_bytes()
        raise Erreur('telechargement', 'clip impossible à télécharger')

    # ---- la boucle ----
    def run(self) -> None:
        print(f'Clips Veo d\'OMNIS : pont {self.dir}, {self.a.par_jour} clips par jour au plus. Ctrl+C pour arrêter.')
        dernier_vivant = 0.0
        try:
            while not self.stop():
                if time.time() - dernier_vivant > 30:
                    self.vivant()
                    dernier_vivant = time.time()
                todo = self.a_faire()
                if not todo or self.restants() <= 0:
                    if self.a.une_fois:
                        break
                    time.sleep(self.a.scrute)
                    continue
                d = todo[0]
                try:
                    if not self.browser:
                        self.connecter()
                    print(f'Clip pour {d["id"]} ({d["nom"]}) : {d["prompt"][:90]}…')
                    f = self.generer(d)
                    c = self.compteur()
                    c['n'] = int(c.get('n', 0)) + 1
                    ecrire(self.dir / 'compteur.json', c)
                    self.fait(d, fichier=str(f), modele='Gemini Omni (appli Gemini)', usd=0, reponse=self.reponse)
                    print(f'  reçu : {f}')
                except Erreur as e:
                    print(f'  {e}', file=sys.stderr)
                    if e.code == 'quota':
                        c = self.compteur()
                        c['limite'] = True
                        ecrire(self.dir / 'compteur.json', c)
                    elif e.code == 'connexion':
                        self.vivant()
                        self.fermer()
                        if self.a.une_fois:
                            break
                        time.sleep(max(self.a.scrute, 300))  # rien à faire tant qu'il n'est pas connecté
                        continue
                    else:
                        # interface ou téléchargement : cette demande échoue, Omnis Diffusion monte sans clip
                        self.fait(d, erreur=str(e), code=e.code, reponse=self.reponse)
                except Exception as e:  # Chrome fermé à la main, réseau…
                    print(f'  Chrome : {e.__class__.__name__} {e}', file=sys.stderr)
                    self.fermer()
                self.vivant()
                dernier_vivant = time.time()
                self.pause(20, 60)  # entre deux clips, comme quelqu'un qui en lance un puis revient plus tard
        except KeyboardInterrupt:
            pass
        finally:
            self.fermer()

    def connexion(self) -> None:
        print('Un Chrome à part s\'ouvre sur Gemini : connecte-toi à ton compte Google (celui de l\'abonnement), vérifie que '
              '« Vidéo » apparaît, puis ferme cette fenêtre Chrome.')
        p, _ = self.lancer_chrome(self.a.url, cdp=False)
        p.wait()
        print('Fini. Lance maintenant « python omnis_veo.py » (ou veo.bat).')


def main() -> None:
    ap = argparse.ArgumentParser(description='Les clips Veo d\'OMNIS, par ton abonnement Gemini dans Chrome')
    ap.add_argument('--pont', default=str(pont_defaut()), help='dossier du pont OMNIS (Vidéos\\Omnis Diffusion\\OMNIS)')
    ap.add_argument('--connexion', action='store_true', help='ouvrir son Chrome pour te connecter à Google, une fois')
    ap.add_argument('--par-jour', type=int, default=3, help='clips par jour au plus')
    ap.add_argument('--attente-min', type=float, default=12.0, help='minutes d\'attente au plus pour un clip')
    ap.add_argument('--scrute', type=float, default=20.0, help='secondes entre deux regards dans le pont')
    ap.add_argument('--chrome', default='', help='chemin de Chrome, si besoin')
    ap.add_argument('--chrome-arg', action='append', default=[], help=argparse.SUPPRESS)
    ap.add_argument('--profil', default='', help=argparse.SUPPRESS)
    ap.add_argument('--headless', action='store_true', help=argparse.SUPPRESS)
    ap.add_argument('--url', default='https://gemini.google.com/app', help=argparse.SUPPRESS)
    ap.add_argument('--pauses', type=float, default=1.0, help=argparse.SUPPRESS)
    ap.add_argument('--une-fois', action='store_true', help=argparse.SUPPRESS)
    a = ap.parse_args()
    a.par_jour = max(1, min(20, a.par_jour))
    v = Veo(a)
    v.connexion() if a.connexion else v.run()


if __name__ == '__main__':
    main()

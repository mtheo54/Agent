#!/usr/bin/env python3
"""Les images (et les clips) d'OMNIS, générés sur TON PC, avec ta carte graphique, sans rien envoyer chez Google.

Ce qu'il fait :
  - il surveille <pont>/generation/demandes : Omnis Diffusion n'y écrit QUE des prompts écrits par OMNIS (ou par Claude
    dans l'ancien atelier) et validés par toi (feu « visuels ») ;
  - pour chaque demande, il la donne à ComfyUI (qui tourne sur ton PC, http://127.0.0.1:8188), attend l'image ou le
    clip et le range dans <pont>/generation/rendus/<id>/<nom>.png (ou .mp4) ;
  - il écrit le résultat dans <pont>/generation/faites/<id>__<nom>.json ; Omnis Diffusion le monte sous la voix d'OMNIS ;
  - toutes les 30 s il écrit <pont>/generation/etat.json : Omnis Diffusion (et OMNIS, pour décider s'il prévoit des
    images) ne demandent rien s'ils ne le voient pas tourner.

Pourquoi ComfyUI : c'est lui qui sait faire tourner les modèles d'images sur une carte AMD (RX 9060 XT : ROCm sous
Windows, ou DirectML), et il se pilote par une petite API locale. Ce programme ne fait que lui parler.
  - Images : un « workflow » ComfyUI au format API. Par défaut, SDXL (le modèle réglé avec --modele) en 768x1344 (9:16).
    Pour un autre modèle (Flux, SD 3.5…), exporte ton workflow depuis ComfyUI (« Export (API) ») et mets dans les
    textes les repères %PROMPT%, %NEGATIF%, %SEED%, %LARGEUR%, %HAUTEUR% ; passe-le avec --workflow-image.
  - Clips : seulement si tu donnes un workflow vidéo (--workflow-video : Wan, LTX-Video…) avec en plus %DUREE% (s) et
    %IMAGES% (nombre d'images). Sans lui, une demande de clip devient une image : le montage la fait vivre (zoom lent).
Les prompts d'OMNIS sont écrits pour Gemini (phrases longues) : les phrases « No text, no logos… » et la ligne
« Audio: … » passent dans le prompt négatif (un modèle local lit « no text » comme « text »), et les timecodes
« [00:00-00:03] » deviennent des phrases.

Rien ne sort de ton PC : il ne parle qu'à ComfyUI sur 127.0.0.1 (ou à l'adresse que tu lui donnes).

Usage :
  1. Installe et lance ComfyUI (avec le support de ta carte), mets un modèle SDXL dans ComfyUI/models/checkpoints.
  2. python omnis_generation.py --modele sd_xl_base_1.0.safetensors
     (tourne jusqu'à Ctrl+C, ou jusqu'au fichier <pont>/generation/STOP)
  python omnis_generation.py --essai "a small round chrome robot ..."   (une image tout de suite, pour vérifier)
"""
from __future__ import annotations

import argparse
import copy
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

SCHEMA = 'omnis-generation/1'
NOM_ID = re.compile(r'^[\w.-]{1,80}$')
NEGATIF_BASE = ('text, letters, words, caption, watermark, logo, signature, username, blurry, out of focus, deformed, '
                'extra fingers, mutated hands, bad anatomy, duplicate, cropped, jpeg artifacts, low quality')

# SDXL de base, 9:16 (768x1344 : une des tailles d'entraînement de SDXL), 28 pas.
WORKFLOW_IMAGE_DEFAUT = {
    '4': {'class_type': 'CheckpointLoaderSimple', 'inputs': {'ckpt_name': '%MODELE%'}},
    '5': {'class_type': 'EmptyLatentImage', 'inputs': {'width': '%LARGEUR%', 'height': '%HAUTEUR%', 'batch_size': 1}},
    '6': {'class_type': 'CLIPTextEncode', 'inputs': {'text': '%PROMPT%', 'clip': ['4', 1]}},
    '7': {'class_type': 'CLIPTextEncode', 'inputs': {'text': '%NEGATIF%', 'clip': ['4', 1]}},
    '3': {'class_type': 'KSampler', 'inputs': {'seed': '%SEED%', 'steps': 28, 'cfg': 6.0, 'sampler_name': 'dpmpp_2m', 'scheduler': 'karras',
                                               'denoise': 1.0, 'model': ['4', 0], 'positive': ['6', 0], 'negative': ['7', 0], 'latent_image': ['5', 0]}},
    '8': {'class_type': 'VAEDecode', 'inputs': {'samples': ['3', 0], 'vae': ['4', 2]}},
    '9': {'class_type': 'SaveImage', 'inputs': {'filename_prefix': 'omnis', 'images': ['8', 0]}},
}


def ecrire(p: Path, data) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + '.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    os.replace(tmp, p)


def lire(p: Path):
    try:
        return json.loads(p.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None


def pont_defaut() -> Path:
    base = Path(os.environ.get('USERPROFILE') or os.environ.get('HOME') or '.')
    return base / 'Videos' / 'Omnis Diffusion' / 'OMNIS'


# ---------------------------------------------------------------------------------------------------------------
# Prompt Gemini -> prompt pour un modèle local
# ---------------------------------------------------------------------------------------------------------------
RE_NEGATION = re.compile(r'(?:^|(?<=[.!?\n]))\s*(No [^.\n]*\.)', re.I)
RE_AUDIO = re.compile(r'^\s*Audio\s*:.*$', re.I | re.M)
RE_TIMECODE = re.compile(r'\[\s*\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\s*\]\s*')


def adapter_prompt(prompt: str) -> tuple[str, str]:
    """(positif, négatif) : les exclusions « No … » et la ligne Audio sortent du positif ; les timecodes deviennent des phrases."""
    p = RE_AUDIO.sub('', str(prompt or ''))
    exclus = []
    for m in RE_NEGATION.finditer(p):
        exclus.extend(x.strip(' .').lower() for x in re.split(r',|\bor\b|\band\b', re.sub(r'^\s*no\s+', '', m.group(1), flags=re.I)) if x.strip(' .'))
    p = RE_NEGATION.sub(' ', p)
    p = RE_TIMECODE.sub('', p)
    p = re.sub(r'\s+', ' ', p).strip()
    exclus = [re.sub(r'^no\s+', '', x) for x in exclus]
    neg = ', '.join(dict.fromkeys([*(x for x in exclus if x), *NEGATIF_BASE.split(', ')]))
    return p, neg


def reperes_auto(workflow):
    """Un workflow exporté tel quel (« Export (API) », ex. le modèle officiel Z-Image Turbo ou Wan 2.2) n'a pas de repères :
       on les pose là où un humain les mettrait. Le prompt va dans le nœud texte branché sur « positive » du sampler,
       le négatif dans celui branché sur « negative » (sauf si c'est le même, ou un « zero out » du positif), la graine
       dans seed / noise_seed, la taille et le nombre d'images dans le nœud latent. Rend (workflow, ce qui a été posé)."""
    if not isinstance(workflow, dict) or '%PROMPT%' in json.dumps(workflow):
        return workflow, []
    wf = copy.deepcopy(workflow)
    noeuds = {k: v for k, v in wf.items() if isinstance(v, dict) and isinstance(v.get('inputs'), dict)}
    pose, pris = [], set()

    def texte_de(lien, profondeur=0):
        # remonte la chaîne de conditionnement (FluxGuidance, ConditioningZeroOut…) jusqu'au nœud qui a un champ texte
        if not (isinstance(lien, list) and lien and str(lien[0]) in noeuds) or profondeur > 4:
            return None
        n = noeuds[str(lien[0])]
        if 'zeroout' in str(n.get('class_type', '')).lower().replace('_', ''):
            return 'zero'
        if isinstance(n['inputs'].get('text'), str):
            return str(lien[0])
        for cle in ('conditioning', 'positive', 'conditioning_to'):
            if cle in n['inputs']:
                return texte_de(n['inputs'][cle], profondeur + 1)
        return None

    for n in noeuds.values():
        e = n['inputs']
        if 'positive' in e:
            t = texte_de(e['positive'])
            if t and t != 'zero' and t not in pris:
                noeuds[t]['inputs']['text'] = '%PROMPT%'; pris.add(t); pose.append('prompt')
        if 'negative' in e:
            t = texte_de(e['negative'])
            if t and t != 'zero' and t not in pris:
                noeuds[t]['inputs']['text'] = '%NEGATIF%'; pris.add(t); pose.append('négatif')
        for cle in ('seed', 'noise_seed'):
            if isinstance(e.get(cle), int):
                e[cle] = '%SEED%'; pose.append('graine')
        if 'latent' in str(n.get('class_type', '')).lower() and isinstance(e.get('width'), int) and isinstance(e.get('height'), int):
            e['width'], e['height'] = '%LARGEUR%', '%HAUTEUR%'; pose.append('taille')
            if isinstance(e.get('length'), int):
                e['length'] = '%IMAGES%'; pose.append('images')
    return wf, sorted(set(pose))


def remplir(workflow, valeurs: dict):
    """Remplace les repères %X% : une valeur seule prend le type de la valeur (nombre), sinon le texte est complété."""
    def go(o):
        if isinstance(o, dict):
            return {k: go(v) for k, v in o.items()}
        if isinstance(o, list):
            return [go(v) for v in o]
        if isinstance(o, str):
            if o in valeurs:
                return valeurs[o]
            for k, v in valeurs.items():
                if k in o:
                    o = o.replace(k, str(v))
            return o
        return o
    return go(copy.deepcopy(workflow))


# ---------------------------------------------------------------------------------------------------------------
# ComfyUI
# ---------------------------------------------------------------------------------------------------------------
class ErreurGeneration(Exception):
    def __init__(self, msg: str, code: str = 'moteur'):
        super().__init__(msg)
        self.code = code


class Comfy:
    def __init__(self, url: str, attente_s: float = 900.0, scrute: float = 1.5):
        self.url = url.rstrip('/')
        self.attente_s = attente_s
        self.scrute = scrute
        self.client = uuid.uuid4().hex

    def _get(self, chemin: str, binaire: bool = False, timeout: float = 30.0):
        with urllib.request.urlopen(self.url + chemin, timeout=timeout) as r:
            d = r.read()
            return d if binaire else json.loads(d.decode('utf-8'))

    def _post(self, chemin: str, data: dict):
        req = urllib.request.Request(self.url + chemin, data=json.dumps(data).encode('utf-8'), headers={'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode('utf-8'))
        except urllib.error.HTTPError as e:
            corps = e.read().decode('utf-8', 'replace')[:600]
            raise ErreurGeneration(f'ComfyUI refuse le workflow ({e.code}) : {corps}', 'workflow') from e

    def pret(self) -> dict | None:
        try:
            s = self._get('/system_stats', timeout=5)
            dev = (s.get('devices') or [{}])[0]
            return {'gpu': dev.get('name', ''), 'vram_go': round((dev.get('vram_total') or 0) / 2**30, 1)}
        except (OSError, ValueError):
            return None

    def generer(self, workflow: dict) -> list[tuple[str, bytes]]:
        """Lance le workflow, attend la fin, renvoie [(nom de fichier, octets)] des sorties (images, puis vidéos)."""
        try:
            r = self._post('/prompt', {'prompt': workflow, 'client_id': self.client})
        except OSError as e:
            raise ErreurGeneration(f'ComfyUI injoignable ({e})', 'injoignable') from e
        if r.get('node_errors'):
            raise ErreurGeneration(f'workflow refusé : {json.dumps(r["node_errors"])[:400]}', 'workflow')
        pid = r.get('prompt_id')
        if not pid:
            raise ErreurGeneration('ComfyUI n\'a pas accepté la demande', 'moteur')
        t0 = time.time()
        while True:
            if time.time() - t0 > self.attente_s:
                raise ErreurGeneration(f'rien au bout de {int(self.attente_s // 60)} min', 'temps')
            try:
                h = self._get('/history/' + urllib.parse.quote(pid))
            except OSError as e:
                raise ErreurGeneration(f'ComfyUI injoignable pendant le rendu ({e})', 'injoignable') from e
            if pid in h:
                break
            time.sleep(self.scrute)
        ent = h[pid]
        st = ent.get('status') or {}
        if st.get('status_str') == 'error':
            msgs = [m for m in st.get('messages', []) if m and m[0] == 'execution_error']
            detail = msgs[0][1].get('exception_message', '') if msgs else ''
            raise ErreurGeneration(f'ComfyUI a échoué : {detail[:300]}', 'moteur')
        fichiers = []
        for sortie in (ent.get('outputs') or {}).values():
            for cle in ('images', 'gifs', 'videos'):
                for f in sortie.get(cle) or []:
                    if not isinstance(f, dict) or f.get('type') == 'temp':  # aperçus de ComfyUI
                        continue
                    q = urllib.parse.urlencode({'filename': f.get('filename', ''), 'subfolder': f.get('subfolder', ''), 'type': f.get('type', 'output')})
                    fichiers.append((f.get('filename', ''), self._get('/view?' + q, binaire=True, timeout=120)))
        if not fichiers:
            raise ErreurGeneration('ComfyUI n\'a rendu aucun fichier (pas de nœud SaveImage / VideoCombine ?)', 'workflow')
        return fichiers


# ---------------------------------------------------------------------------------------------------------------
# Le générateur
# ---------------------------------------------------------------------------------------------------------------
class Generateur:
    def __init__(self, a: argparse.Namespace, moteur=None):
        self.a = a
        self.dir = Path(a.pont) / 'generation'
        for d in ('demandes', 'faites', 'rendus'):
            (self.dir / d).mkdir(parents=True, exist_ok=True)
        self.moteur = moteur or Comfy(a.comfy, attente_s=a.attente_min * 60)
        self.wf_image = lire(Path(a.workflow_image)) if a.workflow_image else WORKFLOW_IMAGE_DEFAUT
        self.wf_video = lire(Path(a.workflow_video)) if a.workflow_video else None
        if a.workflow_image and not isinstance(self.wf_image, dict):
            sys.exit(f'Workflow image illisible : {a.workflow_image} (exporte-le avec « Export (API) » dans ComfyUI)')
        if a.workflow_video and not isinstance(self.wf_video, dict):
            sys.exit(f'Workflow vidéo illisible : {a.workflow_video}')
        for nom in ('wf_image', 'wf_video'):
            wf, pose = reperes_auto(getattr(self, nom))
            if pose:
                print(f"Workflow {'vidéo' if nom == 'wf_video' else 'image'} sans repères : posés automatiquement ({', '.join(pose)})", flush=True)
            if wf is not None and '%PROMPT%' not in json.dumps(wf):
                sys.exit(f"Workflow {'vidéo' if nom == 'wf_video' else 'image'} : je ne trouve pas où mettre le prompt. Ajoute %PROMPT% dans le champ texte (voir README).")
            setattr(self, nom, wf)
        self.machine = None
        self.essais: dict[str, int] = {}  # demandes en attente parce que ComfyUI était injoignable

    def etat(self) -> None:
        self.machine = self.moteur.pret()
        ecrire(self.dir / 'etat.json', {'schema': SCHEMA, 'le': int(time.time()), 'pret': bool(self.machine), 'moteur': 'comfyui',
                                        'video': bool(self.wf_video), 'modele': self.a.modele, **(self.machine or {})})

    def stop(self) -> bool:
        return (self.dir / 'STOP').exists()

    def a_faire(self) -> list[Path]:
        out = []
        for f in sorted((self.dir / 'demandes').glob('*.json'), key=lambda p: p.stat().st_mtime):
            d = lire(f)
            if not isinstance(d, dict) or d.get('schema') != SCHEMA:
                continue
            if not NOM_ID.match(str(d.get('id', ''))) or not NOM_ID.match(str(d.get('nom', ''))) or f.stem != f"{d['id']}__{d['nom']}":
                continue
            fait = lire(self.dir / 'faites' / f.name)
            if isinstance(fait, dict) and fait.get('prompt') == d.get('prompt'):
                continue
            out.append(f)
        return out

    def traiter(self, f: Path) -> dict:
        d = lire(f) or {}
        prompt = str(d.get('prompt', '')).strip()[:6000]
        clip = d.get('type') == 'video' and self.wf_video is not None
        base = {'schema': SCHEMA, 'id': d['id'], 'nom': d['nom'], 'prompt': d.get('prompt'), 'le': int(time.time())}
        if len(prompt) < 10:
            return {**base, 'erreur': 'prompt vide', 'code': 'prompt'}
        positif, negatif = adapter_prompt(prompt)
        seed = int(d.get('seed')) if str(d.get('seed', '')).isdigit() else random.randint(1, 2**31 - 1)
        try:
            duree = max(3, min(15, int(float(d.get('duree') or 4))))
            if clip:
                duree = min(duree, int(self.a.clip_max))  # un modèle local tient quelques secondes (Wan 2.2 5B : environ 5 s)
        except (TypeError, ValueError):
            duree = 4  # une durée illisible ne doit pas arrêter le programme
        valeurs = {'%PROMPT%': positif, '%NEGATIF%': negatif, '%SEED%': seed, '%LARGEUR%': int(self.a.largeur), '%HAUTEUR%': int(self.a.hauteur),
                   '%MODELE%': self.a.modele, '%DUREE%': duree, '%IMAGES%': duree * int(self.a.ips) + 1}
        wf = remplir(self.wf_video if clip else self.wf_image, valeurs)
        t0 = time.time()
        try:
            sorties = self.moteur.generer(wf)
        except ErreurGeneration as e:
            return {**base, 'erreur': str(e), 'code': e.code}
        video = [s for s in sorties if s[0].lower().endswith(('.mp4', '.webm', '.mov'))]
        nom, octets = (video or sorties)[0]
        ext = Path(nom).suffix.lower() or ('.mp4' if clip else '.png')
        dest = self.dir / 'rendus' / d['id'] / (d['nom'] + ext)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(octets)
        r = {**base, 'fichier': str(dest), 'type': 'video' if video else 'image', 'modele': self.a.modele if not clip else 'workflow vidéo',
             'secondes': round(time.time() - t0, 1), 'seed': seed}
        if d.get('type') == 'video' and not video:
            r['note'] = 'image au lieu du clip (pas de workflow vidéo)'
        return r

    def passe(self) -> int:
        n = 0
        for f in self.a_faire():
            if self.stop():
                break
            if not self.machine:
                self.etat()
                if not self.machine:
                    return n  # ComfyUI éteint : les demandes attendent
            d = lire(f) or {}
            print(f"[{time.strftime('%H:%M:%S')}] {d.get('type', 'image')} {d.get('id')} / {d.get('nom')}…", flush=True)
            r = self.traiter(f)
            if r.get('code') == 'injoignable':
                # ComfyUI coupé ou relancé : la demande attend (3 essais), au lieu de finir en échec définitif
                self.essais[f.name] = self.essais.get(f.name, 0) + 1
                if self.essais[f.name] < 3:
                    print(f"   ComfyUI injoignable, je réessaierai ({self.essais[f.name]}/3)", flush=True)
                    self.machine = None
                    return n
                r['code'] = 'moteur'
            self.essais.pop(f.name, None)
            ecrire(self.dir / 'faites' / f.name, r)
            print('   ' + (f"prête : {r['fichier']} ({r['secondes']} s)" if 'fichier' in r else f"échec : {r['erreur']}"), flush=True)
            if r.get('code') == 'moteur':
                self.machine = None  # on revérifie ComfyUI avant la suivante
            n += 1
        return n

    def boucle(self) -> None:
        dernier = 0.0
        print(f'Générateur d\'OMNIS : pont {self.dir}, ComfyUI {self.a.comfy}. Ctrl+C pour arrêter.', flush=True)
        while not self.stop():
            if time.time() - dernier > 30:
                self.etat()
                dernier = time.time()
                if not self.machine:
                    print(f'ComfyUI ne répond pas sur {self.a.comfy} : lance-le, j\'attends.', flush=True)
            self.passe()
            time.sleep(self.a.scrute)


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description='Les images et clips d\'OMNIS, générés sur ton PC avec ComfyUI')
    ap.add_argument('--pont', default=str(pont_defaut()), help='dossier du pont OMNIS (Vidéos\\Omnis Diffusion\\OMNIS)')
    ap.add_argument('--comfy', default='http://127.0.0.1:8188', help='adresse de ComfyUI')
    ap.add_argument('--modele', default='sd_xl_base_1.0.safetensors', help='checkpoint du workflow par défaut (dossier models/checkpoints de ComfyUI)')
    ap.add_argument('--workflow-image', default='', help='workflow ComfyUI (format API) pour les images')
    ap.add_argument('--workflow-video', default='', help='workflow ComfyUI (format API) pour les clips')
    ap.add_argument('--largeur', type=int, default=768)
    ap.add_argument('--hauteur', type=int, default=1344)
    ap.add_argument('--ips', type=int, default=16, help='images par seconde du workflow vidéo')
    ap.add_argument('--attente-min', type=float, default=15.0, help='minutes au plus par génération')
    ap.add_argument('--scrute', type=float, default=3.0, help='secondes entre deux regards dans le pont')
    ap.add_argument('--une-fois', action='store_true', help='traiter ce qui attend, puis s\'arrêter')
    ap.add_argument('--clip-max', type=int, default=5, help='durée max d\'un clip local en secondes (Wan 2.2 5B : 5)')
    ap.add_argument('--essai', default='', help='générer une image de ce prompt tout de suite (vérification)')
    a = ap.parse_args(argv)
    g = Generateur(a)
    if a.essai:
        g.etat()
        if not g.machine:
            sys.exit(f'ComfyUI ne répond pas sur {a.comfy}.')
        ecrire(g.dir / 'demandes' / 'essai__image.json', {'schema': SCHEMA, 'id': 'essai', 'nom': 'image', 'type': 'image', 'prompt': a.essai})
        r = g.traiter(g.dir / 'demandes' / 'essai__image.json')
        print(r.get('fichier') or r.get('erreur'))
        return
    if a.une_fois:
        g.etat()
        g.passe()
        g.etat()
        return
    try:
        g.boucle()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Test du générateur local d'OMNIS contre un faux ComfyUI (même API HTTP : /prompt, /history, /view, /system_stats).
   python -I tools/generation/test/test_generation.py"""
import json
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import omnis_generation as G  # noqa: E402

PNG = b'\x89PNG\r\n\x1a\n' + b'0' * 64
MP4 = b'\x00\x00\x00\x18ftypmp42' + b'1' * 64
recu = []
mode = {'echec': False}


class FauxComfy(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, o, code=200):
        b = json.dumps(o).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/system_stats':
            return self._json({'devices': [{'name': 'AMD Radeon RX 9060 XT', 'vram_total': 16 * 2**30}]})
        if u.path.startswith('/history/'):
            pid = u.path.split('/')[-1]
            wf = next((w for p, w in recu if p == pid), None)
            if wf is None:
                return self._json({})
            if mode['echec']:
                return self._json({pid: {'status': {'status_str': 'error', 'messages': [['execution_error', {'exception_message': 'HIP out of memory'}]]}, 'outputs': {}}})
            video = any(isinstance(n, dict) and n.get('class_type') == 'VHS_VideoCombine' for n in wf.values())
            out = {'9': {'images': [{'filename': 'apercu.png', 'subfolder': '', 'type': 'temp'}, {'filename': 'omnis_00001_.png', 'subfolder': '', 'type': 'output'}]}}
            if video:
                out = {'12': {'gifs': [{'filename': 'omnis_clip_00001.mp4', 'subfolder': 'video', 'type': 'output'}]}}
            return self._json({pid: {'status': {'status_str': 'success'}, 'outputs': out}})
        if u.path == '/view':
            q = parse_qs(u.query)
            b = MP4 if q['filename'][0].endswith('.mp4') else PNG
            self.send_response(200)
            self.send_header('Content-Length', str(len(b)))
            self.end_headers()
            self.wfile.write(b)
            return
        self._json({}, 404)

    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0))
        d = json.loads(self.rfile.read(n))
        pid = f'p{len(recu) + 1}'
        recu.append((pid, d['prompt']))
        self._json({'prompt_id': pid, 'number': len(recu), 'node_errors': {}})


def main():
    ko = 0

    def check(c, m):
        nonlocal ko
        if not c:
            ko += 1
            print('ÉCHEC :', m)

    # 1) adaptation du prompt : exclusions et audio vers le négatif, timecodes en phrases
    p = ('Medium shot, eye level, 35mm lens, slow push-in, vertical 9:16, single continuous shot, no cuts. A small chrome robot.\n'
         '[00:00-00:03] The robot wakes up.\n[00:03-00:06] It points at the monitor.\n'
         'Audio: no dialogue, no voice, no music. Ambient sound only: a fan hum.\nNo text, no letters, no logos, no watermark, no real person.')
    pos, neg = G.adapter_prompt(p)
    check('[00:' not in pos and 'Audio' not in pos and 'No text' not in pos, f'positif mal nettoyé : {pos}')
    check('The robot wakes up.' in pos and 'no cuts' in pos, f'contenu perdu : {pos}')
    check(neg.startswith('text, letters, logos, watermark, real person'), f'négatif : {neg}')

    # 2) repères du workflow : nombre gardé en nombre, texte complété
    wf = G.remplir({'a': {'inputs': {'seed': '%SEED%', 'text': 'style: %PROMPT%'}}}, {'%SEED%': 42, '%PROMPT%': 'robot'})
    check(wf['a']['inputs']['seed'] == 42 and wf['a']['inputs']['text'] == 'style: robot', f'remplir : {wf}')

    srv = ThreadingHTTPServer(('127.0.0.1', 0), FauxComfy)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_address[1]}'
    with tempfile.TemporaryDirectory() as t:
        pont = Path(t) / 'pont'
        dem = pont / 'generation' / 'demandes'
        dem.mkdir(parents=True)
        bon = {'schema': G.SCHEMA, 'id': 'omnis_1', 'nom': 'l0-v1', 'type': 'image', 'prompt': 'A small round robot, vertical 9:16. No text, no logos.'}
        (dem / 'omnis_1__l0-v1.json').write_text(json.dumps(bon))
        clip = {'schema': G.SCHEMA, 'id': 'omnis_1', 'nom': 'l3-v1', 'type': 'video', 'duree': 6, 'prompt': p}
        (dem / 'omnis_1__l3-v1.json').write_text(json.dumps(clip))
        (dem / 'pirate__x.json').write_text(json.dumps({**bon, 'id': '../../etc', 'nom': 'x'}))  # nom refusé
        (dem / 'autre__y.json').write_text(json.dumps({**bon, 'schema': 'autre'}))  # pas du pont

        # 3) sans workflow vidéo : la demande de clip devient une image
        G.main(['--pont', str(pont), '--comfy', url, '--une-fois'])
        fa = pont / 'generation' / 'faites'
        r0, r3 = G.lire(fa / 'omnis_1__l0-v1.json'), G.lire(fa / 'omnis_1__l3-v1.json')
        check(r0 and Path(r0['fichier']).read_bytes() == PNG and r0['type'] == 'image', f'image : {r0}')
        check(r3 and r3['type'] == 'image' and 'image au lieu du clip' in r3.get('note', ''), f'clip sans workflow : {r3}')
        check(len(recu) == 2, f'{len(recu)} demandes envoyées à ComfyUI (2 attendues, les fausses ignorées)')
        check(not (fa / 'pirate__x.json').exists() and not (fa / 'autre__y.json').exists(), 'demande invalide traitée')
        e = G.lire(pont / 'generation' / 'etat.json')
        check(e and e['pret'] and e['gpu'].startswith('AMD') and e['video'] is False, f'état : {e}')
        wf = recu[0][1]
        check(wf['6']['inputs']['text'].startswith('A small round robot') and 'No text' not in wf['6']['inputs']['text'], 'prompt positif envoyé')
        check(wf['5']['inputs']['height'] == 1344 and isinstance(wf['3']['inputs']['seed'], int), 'repères du workflow par défaut')

        # 4) déjà faites (même prompt) : rien n'est refait ; prompt changé : refait
        G.main(['--pont', str(pont), '--comfy', url, '--une-fois'])
        check(len(recu) == 2, 'une demande déjà faite a été refaite')
        (dem / 'omnis_1__l0-v1.json').write_text(json.dumps({**bon, 'prompt': bon['prompt'] + ' Closer.'}))
        G.main(['--pont', str(pont), '--comfy', url, '--une-fois'])
        check(len(recu) == 3, 'prompt changé non refait')

        # 5) avec un workflow vidéo : un vrai clip, durée et nombre d'images remplis
        wv = Path(t) / 'wan.json'
        wv.write_text(json.dumps({'1': {'class_type': 'WanTextToVideo', 'inputs': {'text': '%PROMPT%', 'frames': '%IMAGES%', 'seconds': '%DUREE%'}},
                                  '12': {'class_type': 'VHS_VideoCombine', 'inputs': {'filename_prefix': 'omnis_clip'}}}))
        (dem / 'omnis_2__l1-v1.json').write_text(json.dumps({**clip, 'id': 'omnis_2', 'nom': 'l1-v1'}))
        G.main(['--pont', str(pont), '--comfy', url, '--workflow-video', str(wv), '--une-fois'])
        r = G.lire(fa / 'omnis_2__l1-v1.json')
        check(r and r['type'] == 'video' and Path(r['fichier']).suffix == '.mp4' and Path(r['fichier']).read_bytes() == MP4, f'clip : {r}')
        check(recu[-1][1]['1']['inputs']['frames'] == 6 * 16 + 1 and recu[-1][1]['1']['inputs']['seconds'] == 6, 'durée du clip')

        # 6) ComfyUI échoue (mémoire) : erreur écrite, Omnis Diffusion monte sans ce visuel
        mode['echec'] = True
        (dem / 'omnis_3__l0-v1.json').write_text(json.dumps({**bon, 'id': 'omnis_3'}))
        G.main(['--pont', str(pont), '--comfy', url, '--une-fois'])
        r = G.lire(fa / 'omnis_3__l0-v1.json')
        check(r and 'out of memory' in r.get('erreur', '') and r['code'] == 'moteur', f'échec : {r}')
        mode['echec'] = False

        # 7) ComfyUI éteint : les demandes attendent (rien d'écrit), l'état dit « pas prêt »
        srv.shutdown()
        srv.server_close()
        (dem / 'omnis_4__l0-v1.json').write_text(json.dumps({**bon, 'id': 'omnis_4'}))
        G.main(['--pont', str(pont), '--comfy', url, '--une-fois'])
        check(not (fa / 'omnis_4__l0-v1.json').exists(), 'demande perdue alors que ComfyUI est éteint')
        check(G.lire(pont / 'generation' / 'etat.json')['pret'] is False, 'état prêt alors que ComfyUI est éteint')

    if ko:
        print(f'génération : {ko} échec(s)')
        sys.exit(1)
    print('génération : tout est bon')


if __name__ == '__main__':
    main()

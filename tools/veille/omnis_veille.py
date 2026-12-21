#!/usr/bin/env python3
"""La veille TikTok d'OMNIS : il ouvre Chrome et regarde TikTok pendant des heures pour apprendre.

Ce qu'il fait :
  - il regarde le fil « Pour toi » et des recherches sur les sujets de sa chaîne (gaming, beatmaking, montage) ;
  - il ENTEND les vidéos alors que toi, tu n'entends rien : Chrome est lancé sans son (--mute-audio), et le son de la
    vidéo est lu dans la page (Web Audio) avant la sortie, puis transcrit si faster-whisper est installé ;
  - il REGARDE le montage : une image de la vidéo toutes les 0,25 s, d'où les coupes (combien, quand la première),
    le mouvement et la luminosité ;
  - il relève les chiffres affichés (j'aime, commentaires, partages, vues quand TikTok les montre), la légende, les
    hashtags et la musique.

Pour les vidéos qui marchent (assez de j'aime), il lit aussi les premiers commentaires affichés sur la page de la vidéo
(lecture seule, sans compte) : OMNIS y cherche pourquoi les gens réagissent (questions, « partie 2 », rires…).
Il relève aussi, image par image : l'instant de chaque coupe, le texte posé à l'écran (estimé), et pour le son
l'énergie toutes les 0,5 s, le tempo de la musique et si c'est plutôt de la musique ou de la parole.

Ce qu'il en garde : des chiffres et du texte, jamais la vidéo ni le son (le son est jeté après la transcription).
Tout va dans <pont>/veille : videos.jsonl (une ligne par vidéo) et resume.json (ce qui distingue les vidéos qui
marchent : rythme de montage, durée, sujets, accroches). OMNIS et Omnis Diffusion lisent resume.json.

Règles : aucun compte (profil Chrome à part, jamais connecté), aucun clic sur j'aime, s'abonner ou commenter, un
rythme humain. TikTok interdit l'accès automatisé dans ses conditions d'utilisation : c'est pour ça qu'il n'utilise
jamais ton compte. Le risque est pour ce profil, pas pour ton compte.

Usage :
  pip install playwright pillow numpy            (puis : playwright install chromium, ou Chrome déjà installé)
  pip install faster-whisper                     (facultatif : pour qu'il comprenne ce qui est dit)
  python omnis_veille.py --heures 3
  python omnis_veille.py --heures 1 --requetes "fl studio,league of legends" --sans-fil
Pour l'arrêter : Ctrl+C, ou crée le fichier <pont>/veille/STOP.
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import io
import hashlib
import json
import os
import random
import re
import statistics
import sys
import time
from pathlib import Path

INIT_JS = r"""
(() => {
  if (window.__omnis) return;
  // Le son de la vidéo en cours passe par Web Audio : capté ici (16 kHz, mono), puis vers une sortie à volume 0.
  // Chrome est de toute façon lancé muet : toi, tu n'entends rien.
  const RATE = 16000, S = { ctx: null, cur: null, chunks: [], e: 0, n: 0, mode: 'aucun', seen: new WeakSet() };
  function hook(v) {
    if (S.seen.has(v)) return true;
    try {
      if (!S.ctx) S.ctx = new AudioContext();
      const ctx = S.ctx, src = ctx.createMediaElementSource(v), proc = ctx.createScriptProcessor(4096, 1, 1), zero = ctx.createGain();
      zero.gain.value = 0;
      src.connect(proc); proc.connect(zero); zero.connect(ctx.destination);
      proc.onaudioprocess = ev => {
        if (S.cur !== v || v.paused) return;
        const x = ev.inputBuffer.getChannelData(0), r = ctx.sampleRate / RATE, out = new Int16Array(Math.floor(x.length / r));
        for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, x[Math.floor(i * r)])) * 32767;
        for (const y of x) S.e += y * y;
        S.n += x.length; S.chunks.push(out);
      };
      S.seen.add(v); S.mode = 'webaudio'; return true;
    } catch (err) { S.mode = 'impossible : ' + err.message; return false; }
  }
  window.__omnis = {
    select(v) {
      const ok = hook(v);
      if (S.ctx && S.ctx.state !== 'running') S.ctx.resume();
      // le son de la vidéo n'est rendu audible (pour la capture) que s'il passe par Web Audio
      if (ok) { v.muted = false; v.volume = 1; }
      for (const o of document.querySelectorAll('video')) if (o !== v && !S.seen.has(o)) o.muted = true;
      S.cur = v; S.chunks = []; S.e = 0; S.n = 0;
      return S.mode;
    },
    take() {
      let n = 0; for (const c of S.chunks) n += c.length;
      const all = new Int16Array(n); let o = 0; for (const c of S.chunks) { all.set(c, o); o += c.length; }
      const u8 = new Uint8Array(all.buffer); let bin = '';
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      const r = { pcm: btoa(bin), rms: S.n ? Math.sqrt(S.e / S.n) : 0, mode: S.mode, rate: RATE,
                  pisteAudio: S.cur ? (S.cur.webkitAudioDecodedByteCount ?? -1) : -1 };
      S.chunks = []; S.e = 0; S.n = 0; return r;
    }
  };
})();
"""

# La vidéo la plus visible, son bloc (légende, chiffres, hashtags) : TikTok marque ses éléments avec data-e2e.
CURRENT_JS = r"""
() => {
  let best = null, ba = 0;
  for (const v of document.querySelectorAll('video')) {
    const r = v.getBoundingClientRect();
    const a = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    if (a > ba) { ba = a; best = v; }
  }
  if (!best || ba < 2000) return null;
  document.querySelectorAll('[data-omnis-cur]').forEach(e => e.removeAttribute('data-omnis-cur'));
  best.setAttribute('data-omnis-cur', '1');
  let c = best;
  for (let i = 0; i < 14 && c.parentElement; i++) { c = c.parentElement; if (c.querySelector('[data-e2e*="like-count"]') && c.querySelector('[data-e2e*="desc"]')) break; }
  const q = s => { const e = c.querySelector(s) || document.querySelector(s); return e ? e.textContent.trim() : ''; };
  const link = c.querySelector('a[href*="/video/"]');
  const audio = window.__omnis ? window.__omnis.select(best) : 'aucun';
  return {
    src: best.currentSrc || best.src || '', duree: isFinite(best.duration) ? best.duration : null, temps: best.currentTime,
    legende: q('[data-e2e="browse-video-desc"],[data-e2e="video-desc"],[data-e2e*="desc"]'),
    auteur: q('[data-e2e="browse-username"],[data-e2e="video-author-uniqueid"],[data-e2e*="author"]'),
    musique: q('[data-e2e="browse-music"],[data-e2e="video-music"],[data-e2e*="music"]'),
    likes: q('[data-e2e*="like-count"]'), commentaires: q('[data-e2e*="comment-count"]'), partages: q('[data-e2e*="share-count"]'),
    vues: q('[data-e2e*="video-views"],[data-e2e*="play-count"]'),
    hashtags: [...c.querySelectorAll('a[href*="/tag/"]')].map(a => a.textContent.trim()).filter(Boolean),
    url: link ? link.href : location.href, audio
  };
}
"""

CLOSE_JS = r"""
() => {
  // fenêtres de connexion : on les ferme (jamais de connexion)
  let n = 0;
  for (const sel of ['[data-e2e="modal-close-inner-button"]', '[data-e2e="modal-close-button"]', 'button[aria-label="Close"]', 'button[aria-label="Fermer"]']) {
    for (const b of document.querySelectorAll(sel)) { b.click(); n++; }
  }
  for (const b of document.querySelectorAll('button, div[role="button"]')) {
    const t = (b.textContent || '').trim().toLowerCase();
    if (/^(continuer en tant qu.invit|continue as guest|pas maintenant|not now|refuser|decline|tout refuser|reject all)/.test(t)) { b.click(); n++; }
  }
  return n;
}
"""


def nombre(s: str) -> float | None:
    """« 12,3 K », « 1.2M », « 4 512 » -> nombre."""
    if not s:
        return None
    t = s.strip().lower().replace(' ', '').replace('\xa0', '').replace(' ', '')
    m = re.match(r'^([\d.,]+)\s*([kmb]|mio|md)?', t)
    if not m:
        return None
    x, u = m.group(1), m.group(2) or ''
    if ',' in x and '.' not in x:
        x = x.replace(',', '.') if len(x.split(',')[-1]) != 3 or u else x.replace(',', '')
    x = x.replace(',', '')
    try:
        v = float(x)
    except ValueError:
        return None
    return v * {'k': 1e3, 'm': 1e6, 'mio': 1e6, 'b': 1e9, 'md': 1e9}.get(u, 1)


# ---------------------------------------------------------------------------------------------------------------
# Montage : images de la vidéo -> coupes, rythme, mouvement
# ---------------------------------------------------------------------------------------------------------------
def petite_image(png: bytes):
    import numpy as np
    from PIL import Image
    # en couleur : un passage du rouge au vert a presque la même luminosité, il ne se verrait pas en gris
    im = Image.open(io.BytesIO(png)).convert('RGB').resize((36, 64))
    return np.asarray(im, dtype=np.float32)


def texte_a_l_ecran(png: bytes) -> bool:
    """Du texte posé sur l'image (sous-titres, titre) ? Estimation : une bande horizontale pleine de contrastes vifs et
    serrés (les lettres), en gris à 90x160. Ce n'est pas une lecture du texte, seulement sa présence."""
    import numpy as np
    from PIL import Image
    g = np.asarray(Image.open(io.BytesIO(png)).convert('L').resize((90, 160)), dtype=np.float32)
    return texte_dans(g)


def texte_dans(g) -> bool:
    """Fenêtres de 12 lignes sur 30 colonnes : un texte court (« MON AVIS ») ne remplit pas toute la largeur ; une
    image qui bouge (motifs, mire) reste sous 0,15, un texte au-dessus de 0,24 (mesuré sur des vidéos de test)."""
    import numpy as np
    dx = np.abs(np.diff(g, axis=1)) > 60
    h, w = dx.shape
    best = 0.0
    for i in range(0, h - 12, 6):
        for j in range(0, max(1, w - 30), 6):
            best = max(best, float(dx[i:i + 12, j:j + 30].mean()))
    return best > 0.22


def analyse_montage(images: list[tuple]) -> dict:
    """images : (temps, image 36x64 en couleur[, texte à l'écran]). Une coupe = l'image change d'un coup (écart moyen
    > 30 sur 255, et bien plus que le mouvement d'avant)."""
    import numpy as np
    if len(images) < 3:
        return {}
    textes = [im[2] for im in images if len(im) > 2]
    images = [(im[0], im[1]) for im in images]
    d = [float(np.mean(np.abs(images[i][1] - images[i - 1][1]))) for i in range(1, len(images))]
    coupes, base = [], []
    for i, x in enumerate(d):
        ref = statistics.median(base[-6:]) if base else 0
        if x > 30 and x > 3 * ref + 8:
            coupes.append((images[i][0] + images[i + 1][0]) / 2)
        else:
            base.append(x)
    t0, t1 = images[0][0], images[-1][0]
    span = max(0.5, t1 - t0)
    # une coupe est placée entre les deux images qui l'encadrent
    bornes = [t0] + coupes + [t1]
    plans = [b - a for a, b in zip(bornes, bornes[1:]) if b - a > 0.05]
    return {
        'secondes_vues': round(span, 1),
        'coupes': len(coupes),
        'coupes_par_10s': round(10 * len(coupes) / span, 2),
        'premiere_coupe': round(coupes[0], 2) if coupes else None,  # depuis le début de la vidéo
        'plan_moyen': round(statistics.mean(plans), 2) if plans else round(span, 1),
        'mouvement': round(statistics.median(base) if base else 0, 1),
        'luminosite': round(float(np.mean([im.mean() for _, im in images])), 1),
        # image par image : l'instant de chaque coupe, et le mouvement seconde par seconde
        'coupes_t': [round(c, 2) for c in coupes[:80]],
        'mouvement_par_s': [round(float(np.mean([x for (t, _), x in zip(images[1:], d) if s0 <= t < s0 + 1] or [0])), 1)
                            for s0 in range(int(t0), int(t1) + 1)][:90],
        **({'texte_ecran': round(sum(textes) / len(textes), 2)} if textes else {}),
    }


# ---------------------------------------------------------------------------------------------------------------
# Son : énergie, parole, transcription (faster-whisper, facultatif)
# ---------------------------------------------------------------------------------------------------------------
class Oreille:
    def __init__(self, modele: str | None, langue: str = 'fr'):
        self.model = None
        # la langue de la niche : sur une voix couverte par la musique, Whisper devine mal (essai : japonais et tchèque
        # pour du français) ; « auto » le laisse deviner
        self.langue = None if langue in ('', 'auto') else langue
        if modele:
            try:
                from faster_whisper import WhisperModel  # type: ignore
                self.model = WhisperModel(modele, device='cpu', compute_type='int8')
            except Exception as e:  # pas installé : il écoute quand même le rythme, sans comprendre les mots
                print(f'(transcription coupée : {e})', file=sys.stderr)

    def ecoute(self, a: dict) -> dict:
        import numpy as np
        pcm = np.frombuffer(base64.b64decode(a.get('pcm') or ''), dtype=np.int16).astype(np.float32) / 32768
        out = {'son': a.get('mode'), 'volume': round(float(a.get('rms') or 0), 4)}
        if pcm.size < 16000:
            out['son_capte'] = False
            return out
        out['son_capte'] = bool(np.max(np.abs(pcm)) > 1e-4)
        if not out['son_capte']:
            # pas d'octet audio décodé : la vidéo n'a pas de son ; sinon le site empêche de l'entendre (protection CORS)
            out['son'] = 'pas de son dans la vidéo' if a.get('pisteAudio') == 0 else 'protégé par le site (silence reçu)'
            return out
        # parole : part des fenêtres de 0,5 s dont l'énergie varie beaucoup (la musique est plus régulière)
        w = pcm[: pcm.size // 8000 * 8000].reshape(-1, 8000)
        e = np.sqrt((w ** 2).mean(axis=1) + 1e-9)
        out['dynamique'] = round(float(np.std(e) / (np.mean(e) + 1e-9)), 2)
        out['enveloppe'] = [round(float(x), 4) for x in e[:120]]  # énergie toutes les 0,5 s
        bpm = tempo(pcm)
        if bpm:
            out['tempo'] = bpm
        # musique : un son régulier et rythmé (la parole varie beaucoup d'une demi-seconde à l'autre)
        out['musique'] = bool(out['dynamique'] < 0.45 and bpm is not None)
        if self.model is not None:
            try:
                segs, info = self.model.transcribe(pcm, language=self.langue, vad_filter=True, beam_size=1)
                txt = ' '.join(s.text.strip() for s in segs).strip()
                out['langue'] = info.language
                out['transcription'] = txt[:600]
                out['accroche_dite'] = re.split(r'(?<=[.!?…])\s', txt, maxsplit=1)[0][:160] if txt else ''
            except Exception as e:
                out['transcription_erreur'] = str(e)[:120]
        return out


def tempo(pcm, rate: int = 16000) -> float | None:
    """Tempo (battements par minute, 70 à 180) par l'autocorrélation des attaques du son. None si rien de régulier."""
    import numpy as np
    hop = rate // 100  # trames de 10 ms
    n = pcm.size // hop
    if n < 300:  # moins de 3 s
        return None
    e = np.sqrt((pcm[: n * hop].reshape(n, hop) ** 2).mean(axis=1) + 1e-12)
    o = np.maximum(0, np.diff(np.log(e)))  # attaques : l'énergie qui monte d'un coup
    o = o - o.mean()
    if not np.any(o):
        return None
    ac = np.correlate(o, o, mode='full')[o.size - 1:]
    lo, hi = int(60 * 100 / 180), int(60 * 100 / 70)
    if hi >= ac.size:
        return None
    k = lo + int(np.argmax(ac[lo:hi + 1]))
    if ac[k] < 0.3 * ac[0]:
        return None
    return round(6000 / k, 1)


# ---------------------------------------------------------------------------------------------------------------
# Commentaires : seulement ceux que la page de la vidéo affiche à un visiteur sans compte (lecture seule)
# ---------------------------------------------------------------------------------------------------------------
def merite_commentaires(v: dict, seuil: float) -> bool:
    """Les vidéos qui marchent, et celles encore peu vues mais très partagées ou très commentées (les pépites
    possibles : OMNIS veut savoir pourquoi les gens réagissent)."""
    likes, vues = v.get('likes_n') or 0, v.get('vues_n') or 0
    if max(likes, vues / 20) >= seuil:
        return True
    return likes >= 1000 and ((v.get('partages_n') or 0) / likes >= 0.1 or (v.get('commentaires_n') or 0) / likes >= 0.05)


COMMENTS_JS = r"""
() => [...document.querySelectorAll('[data-e2e="comment-level-1"], [data-e2e="comment-text"]')]
  .map(e => (e.textContent || '').trim()).filter(t => t.length > 1).slice(0, 25)
"""


def lire_commentaires(ctx, url: str, attente_ms: int = 3500) -> list[str]:
    """Ouvre la page de la vidéo dans un onglet à part, lit les commentaires affichés, referme. Aucun clic sauf la
    fermeture des fenêtres de connexion ; aucun commentaire n'est écrit."""
    page = ctx.new_page()
    try:
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_timeout(attente_ms)
        page.evaluate(CLOSE_JS)
        page.evaluate("() => document.querySelectorAll('video').forEach(v => { v.muted = true; v.pause(); })")
        out, vus = [], set()
        for t in page.evaluate(COMMENTS_JS) or []:
            t = re.sub(r'\s+', ' ', str(t))[:200]
            if t not in vus:
                vus.add(t)
                out.append(t)
        return out[:20]
    except Exception as e:
        print(f'(commentaires illisibles : {e.__class__.__name__})', file=sys.stderr)
        return []
    finally:
        page.close()


# ---------------------------------------------------------------------------------------------------------------
# Résumé : ce qui distingue les vidéos qui marchent
# ---------------------------------------------------------------------------------------------------------------
def perf(v: dict) -> float | None:
    return v.get('vues_n') or v.get('likes_n')


def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 2) if xs else None


def resume(videos: list[dict]) -> dict:
    vs = [v for v in videos if perf(v)]
    vs.sort(key=perf, reverse=True)
    n = len(vs)
    top, bas = vs[: max(1, n // 5)], vs[n // 2:]
    m = lambda g, k: med([(x.get('montage') or {}).get(k) for x in g])
    def bloc(g):
        return {'videos': len(g), 'coupes_par_10s': m(g, 'coupes_par_10s'), 'premiere_coupe': m(g, 'premiere_coupe'), 'plan_moyen': m(g, 'plan_moyen'),
                'duree': med([x.get('duree') for x in g]), 'parole': med([1.0 if (x.get('ecoute') or {}).get('transcription') else 0.0 for x in g]) if any('transcription' in (x.get('ecoute') or {}) for x in g) else None}
    tags: dict[str, list[float]] = {}
    for v in vs:
        for t in set(v.get('hashtags') or []):
            tags.setdefault(t.lower(), []).append(perf(v))
    tag_rows = sorted(([t, len(p), statistics.median(p)] for t, p in tags.items() if len(p) >= 3), key=lambda r: -r[2])
    recent = [v for v in videos if v.get('vu_le', '') >= (dt.datetime.now() - dt.timedelta(hours=48)).isoformat(timespec='seconds')]
    freq: dict[str, int] = {}
    for v in recent:
        if str(v.get('source', '')).startswith('recherche'):
            for t in set(v.get('hashtags') or []):
                freq[t.lower()] = freq.get(t.lower(), 0) + 1
    out = {
        'maj': dt.datetime.now().isoformat(timespec='seconds'), 'videos': len(videos), 'mesurees': n,
        'top': bloc(top) if n >= 5 else None, 'reste': bloc(bas) if n >= 5 else None,
        'hashtags': [{'tag': t, 'videos': k, 'perf_mediane': round(p)} for t, k, p in tag_rows[:25]],
        'sujets_chauds': [t for t, k in sorted(freq.items(), key=lambda x: -x[1]) if k >= 3][:12],
        'accroches': [{'texte': (x.get('ecoute') or {}).get('accroche_dite') or x.get('legende', '')[:120], 'perf': perf(x), 'source': x.get('source')}
                      for x in top[:15] if (x.get('ecoute') or {}).get('accroche_dite') or x.get('legende')],
        # Pour le juge d'OMNIS : chaque vidéo mesurée, avec son rang parmi les vidéos vues (1 = la meilleure). Le rang,
        # pas les vues : un gros compte et un petit ne se comparent pas en vues brutes.
        'exemples': [{'cle': hashlib.sha1(str(x.get('url', '')).encode()).hexdigest()[:16],
                      'accroche': ((x.get('ecoute') or {}).get('accroche_dite') or '')[:160],
                      'duree': x.get('duree'), 'plan_moyen': (x.get('montage') or {}).get('plan_moyen'),
                      'rang': round(1 - i / max(1, n - 1), 3) if n > 1 else None}
                     for i, x in enumerate(vs) if (i < 40 or i >= n - 40) and x.get('url')] if n >= 5 else [],
        'son': {'capte': sum(1 for v in videos if (v.get('ecoute') or {}).get('son_capte')), 'transcrit': sum(1 for v in videos if (v.get('ecoute') or {}).get('transcription'))},
    }
    lecons = []
    T, R = out['top'], out['reste']
    if T and R:
        if T['coupes_par_10s'] is not None and R['coupes_par_10s'] is not None and abs(T['coupes_par_10s'] - R['coupes_par_10s']) >= 0.5:
            lecons.append(f"Les vidéos qui marchent le mieux coupent {T['coupes_par_10s']} fois par 10 s (les autres {R['coupes_par_10s']}).")
        if T['premiere_coupe'] is not None and R['premiere_coupe'] is not None and abs(T['premiere_coupe'] - R['premiere_coupe']) >= 0.4:
            lecons.append(f"Première coupe à {T['premiere_coupe']} s chez les meilleures (les autres {R['premiere_coupe']} s).")
        if T['duree'] and R['duree'] and abs(T['duree'] - R['duree']) >= 4:
            lecons.append(f"Durée médiane des meilleures : {round(T['duree'])} s (les autres {round(R['duree'])} s).")
    if out['hashtags']:
        lecons.append('Hashtags des vidéos qui marchent : ' + ', '.join(h['tag'] for h in out['hashtags'][:6]) + '.')
    out['lecons'] = lecons
    return out


def ecrire(p: Path, data) -> None:
    tmp = p.with_suffix(p.suffix + '.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    os.replace(tmp, p)


def pont_defaut() -> Path:
    base = Path(os.environ.get('USERPROFILE') or os.environ.get('HOME') or '.')
    return base / 'Videos' / 'Omnis Diffusion' / 'OMNIS'


# ---------------------------------------------------------------------------------------------------------------
# La séance
# ---------------------------------------------------------------------------------------------------------------
class Veille:
    def __init__(self, a):
        self.a = a
        self.dir = Path(a.pont) / 'veille'
        self.dir.mkdir(parents=True, exist_ok=True)
        self.jsonl = self.dir / 'videos.jsonl'
        self.vus = set()
        self.videos = []
        if self.jsonl.exists():
            for line in self.jsonl.read_text(encoding='utf-8').splitlines():
                try:
                    v = json.loads(line)
                    self.videos.append(v)
                    self.vus.add(v.get('url'))
                except ValueError:
                    pass
        self.oreille = Oreille(a.whisper, getattr(a, 'langue', 'fr'))
        self.rng = random.Random()
        self.fin = time.time() + a.heures * 3600
        self.n = 0
        self.nc = 0  # vidéos dont on a lu les commentaires

    def stop(self) -> bool:
        return time.time() > self.fin or (self.dir / 'STOP').exists() or (self.a.max_videos and self.n >= self.a.max_videos)

    def requetes(self) -> list[str]:
        qs = [q.strip() for q in (self.a.requetes or '').split(',') if q.strip()]
        f = self.dir / 'requetes.txt'  # écrit par OMNIS : les sujets de sa banque et ses sujets chauds
        if f.exists():
            qs += [l.strip() for l in f.read_text(encoding='utf-8').splitlines() if l.strip() and not l.startswith('#')]
        return qs or ['fl studio astuce', 'league of legends astuce', 'montage vidéo astuce', 'beatmaking', 'valorant clip']

    def regarde(self, page, source: str) -> bool:
        """La vidéo à l'écran : chiffres, montage, son. False s'il n'y a pas de vidéo."""
        page.evaluate(CLOSE_JS)
        info = page.evaluate(CURRENT_JS)
        if not info:
            return False
        if info['url'] in self.vus and not info['url'].endswith(('/foryou', '/')):
            return True  # déjà vue : on passe
        loc = page.locator('video[data-omnis-cur]')
        try:
            page.evaluate("() => { const v = document.querySelector('video[data-omnis-cur]'); if (v) { v.currentTime = 0; v.play().catch(() => {}); } }")
        except Exception:
            pass
        page.evaluate("() => window.__omnis && window.__omnis.take()")  # vide ce qui a été capté avant le début
        duree = info.get('duree') or 20
        regard = min(self.a.regard_max, max(4.0, duree)) * self.rng.uniform(0.85, 1.0)
        # chaque image est datée par l'horloge de la vidéo (pas par la montre) : les coupes tombent au bon moment
        images, t0, last = [], time.time(), -1.0
        while time.time() - t0 < regard:
            try:
                q = "() => { const v = document.querySelector('video[data-omnis-cur]'); return v ? v.currentTime : -1; }"
                avant = page.evaluate(q)
                png = loc.screenshot(timeout=3000, animations='allow')
                apres = page.evaluate(q)
                # la capture prend du temps : l'image montre un instant entre les deux lectures de l'horloge
                vt = (avant + apres) / 2 if 0 <= avant <= apres else apres
                if vt >= 0 and vt > last:  # une vidéo qui reboucle : on s'arrête au premier tour
                    images.append((vt, petite_image(png), texte_a_l_ecran(png)))
                    last = vt
                elif vt >= 0 and vt < last - 1:
                    break
            except Exception:
                pass
            time.sleep(0.05)
        son = page.evaluate("() => window.__omnis ? window.__omnis.take() : {}") or {}
        info2 = page.evaluate(CURRENT_JS) or info  # les chiffres se chargent parfois après la vidéo
        v = {
            'url': info['url'], 'source': source, 'vu_le': dt.datetime.now().isoformat(timespec='seconds'),
            'auteur': info2.get('auteur') or info.get('auteur'), 'legende': (info2.get('legende') or info.get('legende') or '')[:400],
            'hashtags': info2.get('hashtags') or info.get('hashtags') or [], 'musique': info2.get('musique') or '',
            'duree': round(info2.get('duree') or duree, 1),
            'likes': info2.get('likes'), 'commentaires': info2.get('commentaires'), 'partages': info2.get('partages'), 'vues': info2.get('vues'),
        }
        for k in ('likes', 'commentaires', 'partages', 'vues'):
            v[k + '_n'] = nombre(v[k] or '')
        v['montage'] = analyse_montage(images)
        v['ecoute'] = self.oreille.ecoute(son)
        # une vidéo qui marche : OMNIS voudra savoir pourquoi les gens réagissent
        if self.a.commentaires and self.nc < self.a.commentaires and '/video/' in v['url'] and merite_commentaires(v, self.a.seuil_commentaires):
            v['commentaires_lus'] = lire_commentaires(page.context, v['url'])
            self.nc += 1
        self.vus.add(v['url'])
        self.videos.append(v)
        with self.jsonl.open('a', encoding='utf-8') as f:
            f.write(json.dumps(v, ensure_ascii=False) + '\n')
        self.n += 1
        m = v['montage']
        print(f"[{self.n}] {source} · {v['auteur'] or '?'} · {v['likes'] or '?'} j'aime · {m.get('coupes', '?')} coupes en {m.get('secondes_vues', '?')} s · son : {v['ecoute'].get('son')}", flush=True)
        if self.n % 10 == 0:
            ecrire(self.dir / 'resume.json', resume(self.videos))
        return True

    def suivante(self, page) -> None:
        page.keyboard.press('ArrowDown')
        page.wait_for_timeout(int(self.rng.uniform(700, 1600)))

    def fil(self, page, k: int) -> None:
        page.goto(self.a.base + '/foryou', wait_until='domcontentloaded')
        page.wait_for_timeout(3000)
        rates = 0
        for _ in range(k):
            if self.stop():
                return
            if not self.regarde(page, 'fil'):
                rates += 1
                if rates >= 4:
                    return
            self.suivante(page)

    def recherche(self, page, q: str, k: int) -> None:
        page.goto(f"{self.a.base}/search/video?q={q.replace(' ', '%20')}", wait_until='domcontentloaded')
        page.wait_for_timeout(3000)
        page.evaluate(CLOSE_JS)
        liens = page.locator('a[href*="/video/"]')
        if liens.count() == 0:
            return
        liens.first.click()
        page.wait_for_timeout(2500)
        rates = 0
        for _ in range(k):
            if self.stop():
                return
            if not self.regarde(page, 'recherche:' + q):
                rates += 1
                if rates >= 3:
                    return
            self.suivante(page)

    def run(self) -> None:
        from playwright.sync_api import sync_playwright
        args = ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-blink-features=AutomationControlled']
        with sync_playwright() as p:
            opts = dict(user_data_dir=str(self.dir / 'profil'), headless=self.a.headless, args=args,
                        viewport={'width': 430, 'height': 860}, locale='fr-FR')
            ctx = None
            for extra in ([{'executable_path': self.a.chrome}] if self.a.chrome else [{'channel': 'chrome'}, {}]):
                try:
                    ctx = p.chromium.launch_persistent_context(**opts, **extra)
                    break
                except Exception as e:
                    print(f'(navigateur {extra or "intégré"} : {e.__class__.__name__})', file=sys.stderr)
            if ctx is None:
                print('Aucun navigateur : installe Chrome, ou lance « playwright install chromium ».', file=sys.stderr)
                sys.exit(3)  # veille.bat installe alors le Chromium de Playwright
            ctx.add_init_script(INIT_JS)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            qs = self.requetes()
            tour = 0
            try:
                while not self.stop():
                    if not self.a.sans_fil and tour % 2 == 0:
                        self.fil(page, self.a.par_tour)
                    else:
                        self.recherche(page, qs[(tour // 2 if not self.a.sans_fil else tour) % len(qs)], self.a.par_tour)
                    tour += 1
                    if self.n and self.n % 40 < self.a.par_tour and not self.stop():
                        page.wait_for_timeout(int(self.rng.uniform(60, 180) * 1000 * self.a.pauses))  # pause, comme un humain
            except KeyboardInterrupt:
                pass
            finally:
                ecrire(self.dir / 'resume.json', resume(self.videos))
                ctx.close()
        print(f'Fini : {self.n} vidéos regardées. Résumé : {self.dir / "resume.json"}')


def main() -> None:
    ap = argparse.ArgumentParser(description='La veille TikTok d\'OMNIS')
    ap.add_argument('--heures', type=float, default=2.0)
    ap.add_argument('--pont', default=str(pont_defaut()), help='dossier du pont OMNIS (Vidéos\\Omnis Diffusion\\OMNIS)')
    ap.add_argument('--requetes', default='', help='recherches, séparées par des virgules (en plus de veille/requetes.txt)')
    ap.add_argument('--sans-fil', action='store_true', help='seulement les recherches, pas le fil « Pour toi »')
    ap.add_argument('--par-tour', type=int, default=10, help='vidéos par recherche ou par passage dans le fil')
    ap.add_argument('--regard-max', type=float, default=25.0, help='secondes regardées au plus par vidéo')
    ap.add_argument('--max-videos', type=int, default=0)
    ap.add_argument('--whisper', default='small', help="modèle faster-whisper (tiny, base, small) ; vide pour ne pas transcrire. small : essai réel, base comprenait mal une voix sur de la musique")
    ap.add_argument('--langue', default='fr', help='langue des vidéos pour la transcription (fr, en… ; auto pour deviner)')
    ap.add_argument('--chrome', default='', help='chemin de Chrome, si besoin')
    ap.add_argument('--headless', action='store_true', help='sans fenêtre')
    ap.add_argument('--base', default='https://www.tiktok.com')
    ap.add_argument('--commentaires', type=int, default=40, help='vidéos dont il lit les commentaires, au plus (0 : jamais)')
    ap.add_argument('--seuil-commentaires', type=float, default=20000, help="j'aime à partir desquels il lit les commentaires")
    ap.add_argument('--pauses', type=float, default=1.0, help='multiplie les pauses (0 pour les tests)')
    Veille(ap.parse_args()).run()


if __name__ == '__main__':
    main()

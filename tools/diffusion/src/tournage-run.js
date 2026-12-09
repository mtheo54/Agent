/* Tournage d'OMNIS sur le PC, côté page : enregistre LA fenêtre choisie, joue les notes MIDI, envoie les raccourcis,
   note le début et la fin de chaque plan. Le processus principal (electron/tournage.cjs) décide de ce qui peut être filmé.
   Échap arrête tout, à tout moment. */
import { choisirFenetre, lireNotes, sequence, raccourci } from './tournage.js';

const attendre = (s, stop) => new Promise(res => { const t0 = performance.now(), iv = setInterval(() => { if ((stop && stop()) || performance.now() - t0 >= s * 1000) { clearInterval(iv); res(); } }, 50); });

/* port MIDI de sortie : celui des réglages, sinon un port virtuel (loopMIDI…) ; null si aucun */
export async function sortieMidi(nom = '') {
  if (!navigator.requestMIDIAccess) return null;
  const acc = await navigator.requestMIDIAccess({ sysex: false }).catch(() => null); if (!acc) return null;
  const outs = [...acc.outputs.values()];
  return outs.find(o => nom && o.name.toLowerCase().includes(nom.toLowerCase())) || outs.find(o => /loop|virtual|virtuel|omnis/i.test(o.name)) || null;
}
/* joue une séquence (événements de tournage.js) ; renvoie quand la dernière note est relâchée */
export async function jouer(out, ev, stop) {
  const t0 = performance.now() + 120;
  for (const e of ev) out.send(e.type === 'on' ? [0x90, e.note, e.vel] : [0x80, e.note, 0], t0 + e.t * 1000);
  const fin = ev.length ? ev[ev.length - 1].t + .3 : 0;
  await attendre(fin + .12, stop);
  if (stop && stop()) { out.clear && out.clear(); for (let n = 21; n <= 108; n++) out.send([0x80, n, 0]); } /* rien ne reste bloqué */
}

let stopDemande = false, ecoute = false;
/* plan : vérifié par verifierPlan ; onEtape(x, i) : pour afficher l'étape en cours (« À toi : … ») */
export async function tourner({ NAT, p, plan, autorises, midiNom = '', onEtape = () => { } }) {
  if (!NAT || !NAT.tournageFenetres) throw new Error('le tournage ne marche que dans l\'application Windows');
  if (!ecoute && NAT.onTournageStop) { NAT.onTournageStop(() => { stopDemande = true; }); ecoute = true; }
  stopDemande = false; const stop = () => stopDemande;
  const fs = await NAT.tournageFenetres(); if (fs.error) throw new Error(fs.error);
  const fen = choisirFenetre(fs.ok, plan.logiciel, autorises);
  if (!fen) throw new Error(`ouvre ${plan.logiciel} (et autorise-le dans les réglages s'il n'y est pas) : je ne trouve pas sa fenêtre`);
  const besoinMidi = plan.plans.some(x => x.action === 'midi'), midi = besoinMidi ? await sortieMidi(midiNom) : null;
  const prep = await NAT.tournagePrepare({ id: fen.id, son: !!plan.son }); if (prep.error) throw new Error(prep.error);
  let stream = null, rec = null; const morceaux = [], marques = [], problemes = [];
  if (besoinMidi && !midi) problemes.push('aucun port MIDI : les notes n\'ont pas été jouées (installe loopMIDI, crée un port, choisis-le en entrée MIDI dans FL Studio)');
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: !!plan.son });
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10e6 });
    rec.ondataavailable = e => { if (e.data && e.data.size) morceaux.push(e.data); };
    const fini = new Promise(res => { rec.onstop = res; });
    rec.start(500); const t0 = Date.now(); await attendre(.8, stop); /* une seconde de marge au début */
    for (let i = 0; i < plan.plans.length && !stop(); i++) {
      const x = plan.plans[i], a = (Date.now() - t0) / 1000; onEtape(x, i);
      if (x.action === 'midi' && midi) await jouer(midi, sequence(lireNotes(x.notes).temps, { tempo: x.tempo, graine: i + 1 }), stop);
      else if (x.action === 'raccourci') {
        await attendre(.7, stop); const r = await NAT.tournageTouches(raccourci(x.touches));
        if (r.error) problemes.push(`raccourci « ${x.touches} » : ${r.error}`);
        await attendre(Math.max(.5, x.duree - .7), stop);
      } else await attendre(x.duree, stop);
      marques.push({ ligne: x.ligne, t0: +a.toFixed(2), t1: +((Date.now() - t0) / 1000).toFixed(2), action: x.action });
      await attendre(.3, stop);
    }
    await attendre(.5, stop); rec.stop(); await fini;
    if (stop()) { await NAT.tournageFin().catch(() => { }); return { arrete: true }; } /* Échap : rien n'est gardé */
    const fin = (await NAT.tournageFin()).ok || { souris: [], clics: [] }, rel = q => ({ t: +((q.t - t0) / 1000).toFixed(3), x: q.x, y: q.y });
    const tr = stream.getVideoTracks()[0], st = tr && tr.getSettings ? tr.getSettings() : {};
    const log = { logiciel: fen.name, son: !!plan.son, w: st.width || fin.w || 1920, h: st.height || fin.h || 1080, marques, souris: fin.souris.map(rel), clics: fin.clics.map(rel), arrete: stop(), problemes, le: Date.now() };
    const blob = new Blob(morceaux, { type: 'video/webm' });
    const r = await NAT.tournageSave({ name: `${p.id} tournage`, data: await blob.arrayBuffer(), log }); if (r.error) throw new Error(r.error);
    return { fichier: r.ok, log };
  } finally {
    if (rec && rec.state === 'recording') try { rec.stop(); } catch { }
    if (stream) stream.getTracks().forEach(t => t.stop());
    await NAT.tournageFin().catch(() => { }); /* rend la main (Échap, souris) même en cas d'erreur */
  }
}

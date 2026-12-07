/* Omnis Diffusion — conduite, sélection, modèles, commentaires */
{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n.toLocaleString('fr-FR');
const pc=n=>String(n).replace('.',',')+' %';
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const PF={yt:'YouTube',tt:'TikTok',me:'Perso'};

/* produits : faits réels (pubs RAW 2 de Noël, site ABRASION). Le numéro de version de la clé efface les anciens exemples inventés. */
const PDEF=[
 {id:'raw',n:'RAW',d:'synthé wavetable gratuit, une interface ASCII qui vit avec le son',c:'#DCDCD6',a:'#FF4D00',marque:'ABRASION',type:'synthé',spec:'RAW-01',prix:'Gratuit',remise:'',offre:'GRATUIT',appel:'GRATUIT SUR ABRASION',site:'abrasion.onirique.store',
  points:[['2 OSCILLATEURS WAVETABLE','UN SYNTHÉ COMPLET, GRATUIT'],['VIE CELLULAIRE','UNE GRILLE VIVANTE QUI MODULE LE SON'],['INTERFACE ASCII','ELLE VIT AVEC LE SON'],['GRATUIT','TÉLÉCHARGE-LE SUR ABRASION']],
  faits:'Synthé VST3 gratuit d\'ABRASION. 2 oscillateurs wavetable, l\'automate VIE (une grille de jeu de la vie qui module le son), interface en ASCII qui s\'anime avec le son. Encore en finition. Sortie autour de Noël. C\'est la porte d\'entrée vers RAW 2.'},
 {id:'raw2',n:'RAW 2',d:'synthé wavetable, 23 instruments réels, une grille vivante',c:'#FF4D00',marque:'ABRASION',type:'synthé',spec:'RAW-02',prix:'',remise:'-50%',offre:'PROMO DE NOËL\nJUSQU\'À MI-JANVIER',appel:'DISPONIBLE SUR ABRASION',site:'abrasion.onirique.store',
  points:[['2 OSCILLATEURS WAVETABLE','256 FRAMES · 12 WARPS · FM / AM / RM'],['UNE GRILLE VIVANTE','QUI MODULE LE SON EN TEMPS RÉEL'],['23 INSTRUMENTS RÉELS','WURLITZER · CP80 · SAX · CUIVRES · PIANO'],['FUSIONNE-LES.','INSTRUMENT SUR L\'OSC A · WAVETABLE SUR L\'OSC B'],['FILTRE 10 MODES','UNISON ×16 · 4 ENVELOPPES · MPE'],['6 THÈMES','ALU · NOTHING · TITANE · CRT · ULTRAVIOLET · ONIRIQUE']],
  faits:'Synthé d\'ABRASION (VST3 · AU · Windows · Mac). 2 oscillateurs wavetable (256 frames, 2048 points, 12 warps, FM / AM / RM). VIE cellulaire : une grille vivante (jeu de la vie B3/S23) qui module le son en temps réel. 23 instruments réels (Wurlitzer EP200, CP80, Pianet T, grand piano, string machine, sax alto, vibraphone, basse et sifflet G-funk, cuivres, chœurs, orgue) ; on peut mettre un instrument sur l\'osc A et une wavetable sur l\'osc B (« fusionne-les »). Filtre 10 modes, unison ×16, 4 enveloppes, MPE, matrice de modulation, effets réordonnables, arpégiateur, accords, 808 en un clic, export .wav par glisser-déposer. Mix assisté qui propose sans jamais appliquer sans accord. 6 thèmes : ALU, NOTHING, TITANE, CRT, ULTRAVIOLET, ONIRIQUE. Sortie de Noël, -50 % jusqu\'à mi-janvier.'},
 {id:'shard',n:'SHARD',d:'effet qui fragmente et fait bouger le son',c:'#B87BFF',marque:'ABRASION',type:'effet',spec:'SHD-01',prix:'≈ 50 €',remise:'',offre:'BIENTÔT',appel:'BIENTÔT SUR ABRASION',site:'abrasion.onirique.store',
  points:[['LE SON EN ÉCLATS','FRAGMENT · MOTION'],['BIENTÔT','APRÈS RAW 2']],
  faits:'Shard EFX, plugin d\'effets d\'ABRASION : fragmente et met en mouvement le son (presets Fragment et Motion). Sortie après RAW 2, autour de 50 €. Pas encore disponible : parler de « bientôt ».'}
];
const PROD=store.get('od-prod2',PDEF).map((p,i)=>({...PDEF[i],...p}));
const prodBy=id=>PROD.find(p=>p.id===id)||PROD[0];

/* schémas (étapes et durées en secondes) et directions artistiques */
const SCH={
 A:[['Problème',3],['Démo',10],['Résultat',4],['Appel',3]],
 B:[['Accroche voix',3],['Avant / après',8],['Prix',3],['Appel',3]],
 C:[['Question',3],['Réaction d\'Omnis',4],['Démo',8],['Appel',3]],
 D:[['Liste de 3',9],['Démo rapide',6],['Appel',3]]
};
const DA={
 A:{n:'Plugin plein écran, sous-titres jaunes larges',bg:'#101114',fg:'#ffd400',cap:'jaune'},
 B:{n:'Écran du séquenceur + forme d\'onde avant / après',bg:'#0f1a2e',fg:'#ffffff',cap:'blanc'},
 C:{n:'Omnis en grand sur fond blanc, texte noir',bg:'#ffffff',fg:'#111111',cap:'noir'},
 D:{n:'Plans serrés sur les boutons, coupe toutes les 2 s',bg:'#1a1a1a',fg:'#ffffff',cap:'blanc'},
 E:{n:'ABRASION : noir, orange #FF4D00, police pixel, références techniques (pubs RAW 2)',bg:'#0D0D0D',fg:'#FF4D00',cap:'pixel'}
};
const SONS=['un accord de Wurlitzer','une 808','un pad','une wavetable','un arpège','un sax'];
const HOOK={
 'Plugin sur un son : écoute':(p,i)=>p.type==='effet'?`${p.n} sur ${SONS[i%SONS.length]} : écoute`:`${SONS[i%SONS.length][0].toUpperCase()+SONS[i%SONS.length].slice(1)} dans ${p.n} : écoute`,
 'Nom du plugin : promesse':p=>`${p.n}${p.prix==='Gratuit'?' (gratuit)':''} : ${p.d}`,
 'Avant / après : son passé dedans':(p,i)=>p.type==='effet'?`Avant / après : ${SONS[i%SONS.length]} passé dans ${p.n}`:`Un preset d'usine de ${p.n}, de zéro au drop`,
 'J\'ai mis X partout':p=>p.type==='effet'?`J'ai mis ${p.n} sur toutes mes pistes`:`Un morceau entier fait avec ${p.n}`,
 'Liste de 3':p=>`3 réglages de ${p.n} que personne n'utilise`,
 'Omnis choisit':p=>`Omnis écoute mon mix et choisit ${p.n}`,
 'Récit perso':p=>`Ma semaine de prod avec ${p.n}`
};
const title=(m,p,i=0)=>(HOOK[m.form]||(x=>`${x.n}, en 30 secondes`))(p,i);

const V=[
 {t:"RAW 2 : 23 instruments réels. Fusionne-les.",pr:'raw2',p:'tt',s:'A',d:'E',f:'Plugin sur un son : écoute',v:48200,r:58,i:9.4},
 {t:"RAW 2 : synthé wavetable, 23 instruments réels, une grille vivante",pr:'raw2',p:'yt',s:'A',d:'E',f:'Nom du plugin : promesse',v:12900,r:51,i:6.8},
 {t:"Un preset d'usine de RAW 2, de zéro au drop",pr:'raw2',p:'yt',s:'B',d:'E',f:'Avant / après : son passé dedans',v:8400,r:47,i:7.1},
 {t:"Un morceau entier fait avec RAW",pr:'raw',p:'tt',s:'B',d:'B',f:'J\'ai mis X partout',v:31000,r:49,i:6.4},
 {t:"Pourquoi ton synthé sonne plat ?",pr:'raw',p:'yt',s:'C',d:'C',f:'Question qui pique',v:6100,r:33,i:3.2},
 {t:"3 réglages de RAW 2 que personne n'utilise",pr:'raw2',p:'tt',s:'D',d:'D',f:'Liste de 3',v:22400,r:39,i:8.9},
 {t:"Le bonhomme d'ABRASION allume RAW 2",pr:'raw2',p:'tt',s:'C',d:'E',f:'Omnis choisit',v:15800,r:61,i:5.1},
 {t:"La grille VIE de RAW expliquée",pr:'raw',p:'yt',s:'D',d:'C',f:'Chiffre + expliqué',v:2300,r:28,i:2.4},
 {t:"Une 808 dans RAW 2 : écoute",pr:'raw2',p:'tt',s:'A',d:'E',f:'Plugin sur un son : écoute',v:9700,r:54,i:7.8},
 {t:"SHARD sur une voix, ça donne ça",pr:'shard',p:'yt',s:'B',d:'B',f:'Plugin sur un son : écoute',v:740,r:66,i:11.2},
 {t:"Ma semaine de prod avec RAW 2",pr:'raw2',p:'me',s:'C',d:'C',f:'Récit perso',v:5200,r:44,i:9.8},
 {t:"Le son en éclats : SHARD arrive",pr:'shard',p:'tt',s:'D',d:'D',f:'Détail sonore',v:3900,r:42,i:4.6}
];

const DEF={r:45,i:6,n:1000};
let T={...DEF,...store.get('od-th',{})};
const verdict=v=>v.v<T.n?'jeune':(v.r>=T.r&&v.i>=T.i?'win':'non');
const winners=()=>V.filter(v=>verdict(v)==='win');
const models=()=>{const m={};winners().forEach(v=>{const k=v.s+v.d;(m[k]=m[k]||{s:v.s,d:v.d,vids:[],f:{}}).vids.push(v);m[k].f[v.f]=(m[k].f[v.f]||0)+1});
 return Object.values(m).map(x=>({...x,id:x.s+x.d,score:x.vids.reduce((a,v)=>a+v.r*v.i,0)/x.vids.length,form:Object.keys(x.f).sort((a,b)=>x.f[b]-x.f[a])[0]})).sort((a,b)=>b.score-a.score)};
const mName=m=>`${SCH[m.s][0][0]} puis ${SCH[m.s][1][0].toLowerCase()}`;

/* conduite */
const DAYS=['Lun 7','Mar 8','Mer 9','Jeu 10','Ven 11','Sam 12','Dim 13'];
const LANES=[{k:'yt',n:'YouTube',sub:'auto, 18 h 00',h:'18:00'},{k:'tt',n:'TikTok',sub:'auto, 19 h 30',h:'19:30'},{k:'me',n:'Compte perso',sub:'toi, 1 par semaine',h:'11:00'}];
const stLabel={air:'Prochaine à partir',prep:'Montage en cours',prog:'Programmée',manuel:'À publier toi-même',done:'Publiée',cut:'Montage prêt'};
let plan=[],sel=null,seed=7;
const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
function genWeek(){const ms=models();plan=[];let c=0;
 DAYS.forEach((d,di)=>{['yt','tt'].forEach(k=>{if(!ms.length){plan.push({di,k,none:true});return}
  const m=ms[(c+(k==='tt'?1:0))%ms.length],p=PROD[(c+Math.floor(rnd()*3))%PROD.length];
  plan.push({di,k,m,p:p.id,t:title(m,p,c),st:di===0?(k==='yt'?'air':'prep'):'prog',on:true});c++});
 });
 const p0=PROD[0];plan.push({di:5,k:'me',m:ms[0]||null,p:p0.id,t:ms[0]?title(ms[0],p0,3):'Ta vidéo de la semaine',st:'manuel',on:true});
 sel=null;render()}

function renderRd(){const omn=$('omn').checked;let h='<div class="hd"></div>'+DAYS.map((d,i)=>`<div class="hd${i===0?' today':''}">${d}${i===0?' · aujourd\'hui':''}</div>`).join('');
 LANES.forEach(L=>{h+=`<div class="ln">${L.n}<small>${L.sub}</small></div>`;
  DAYS.forEach((d,di)=>{const s=plan.find(x=>x.di===di&&x.k===L.k),ix=plan.indexOf(s);
   if(!s){h+='<div><span class="empty">—</span></div>';return}
   if(s.none){h+='<div><span class="empty">Aucun modèle gagnant : baisse les seuils.</span></div>';return}
   const p=prodBy(s.p);
   h+=`<div><button class="slot ${L.k}${s.on?'':' off'}" data-i="${ix}"><span class="h">${L.h}${omn&&L.k!=='me'?' · Omnis':''}</span><span class="pr"><span class="pdot" style="background:${esc(p.c)}"></span>${esc(p.n)}</span><span class="t">${esc(s.t)}</span><span class="st${s.st==='air'?' air':''}${s.st==='cut'?' ok':''}">${s.on?stLabel[s.st]:'En pause'}</span></button></div>`})});
 $('rd').innerHTML=h;
 const n=plan.filter(x=>x.k!=='me'&&x.on&&!x.none).length,ms=models();
 $('figs').innerHTML=[[n,'publications auto programmées',1],[plan.filter(x=>x.st==='cut').length,'montages prêts'],[ms.length,'modèles gagnants'],[C.filter(c=>c.state==='wait').length,'réponses à valider']].map(([b,s,on])=>`<div class="fg${on?' on':''}"><b>${b}</b><span>${s}</span></div>`).join('')}

function renderDet(){const d=$('det');if(sel===null||!plan[sel]){d.hidden=true;return}const s=plan[sel];d.hidden=false;
 const m=s.m,p=prodBy(s.p);d.innerHTML=`<div><h3>${esc(s.t)}</h3><dl><dt>Jour</dt><dd>${DAYS[s.di]}, ${LANES.find(l=>l.k===s.k).h}</dd><dt>Plateforme</dt><dd>${PF[s.k]}</dd><dt>Produit</dt><dd>${esc(p.n)}</dd>${m?`<dt>Schéma</dt><dd>${SCH[m.s].map(x=>x[0]).join(' → ')}</dd><dt>Direction artistique</dt><dd>${DA[m.d].n}</dd><dt>Formule de titre</dt><dd>${esc(m.form)}</dd>`:''}${s.cut?`<dt>Montage</dt><dd>${esc(s.cut)}</dd>`:''}</dl></div>
 <div class="acts">${m?'<button class="sm pri" data-a="edit">Ouvrir dans le montage</button>':''}${s.k!=='me'?`<button class="sm" data-a="swap">Autre produit</button><button class="sm" data-a="tog">${s.on?'Mettre en pause':'Reprendre'}</button>`:`<button class="sm" data-a="done">Marquer publiée</button>`}<button class="sm" data-a="close">Fermer</button></div>`}

$('rd').addEventListener('click',e=>{const b=e.target.closest('.slot');if(!b)return;sel=+b.dataset.i;renderDet();$('det').scrollIntoView({block:'nearest',behavior:'smooth'})});
$('det').addEventListener('click',e=>{const a=e.target.dataset.a;if(!a)return;const s=plan[sel];
 if(a==='close')sel=null;
 if(a==='tog')s.on=!s.on;
 if(a==='swap'){const i=PROD.findIndex(p=>p.id===s.p);const p=PROD[(i+1)%PROD.length];s.p=p.id;s.t=title(s.m,p,sel)}
 if(a==='done'){s.st='done'}
 if(a==='edit'&&window.ODM){window.ODM.loadTemplate(s.m.id,s.p,s.t,sel);location.hash='montage';document.getElementById('montage').scrollIntoView({behavior:'smooth'})}
 renderRd();renderDet()});
$('gen').addEventListener('click',()=>{seed=(seed*7+13)%2147483646+1;genWeek()});
$('pauseAll').addEventListener('click',()=>{const any=plan.some(x=>x.k!=='me'&&x.on);plan.forEach(x=>{if(x.k!=='me')x.on=!any});$('pauseAll').textContent=any?'Tout reprendre':'Tout mettre en pause';renderRd();renderDet()});
$('omn').checked=store.get('od-omn',true);
$('omn').addEventListener('change',()=>{store.set('od-omn',$('omn').checked);renderRd();window.ODM&&window.ODM.refresh()});

/* produits */
function renderProds(){$('prods').innerHTML=PROD.map((p,i)=>`<div class="prod"><label class="note" for="pn${i}"><span class="pdot" style="background:${esc(p.c)}"></span>Nom</label><input class="nm" id="pn${i}" data-p="${i}" data-f="n" value="${esc(p.n)}"><label class="note" for="pd${i}">En une ligne</label><input id="pd${i}" data-p="${i}" data-f="d" value="${esc(p.d)}"><label class="note" for="pp${i}">Prix</label><input id="pp${i}" data-p="${i}" data-f="prix" value="${esc(p.prix||'')}" placeholder="à venir"><label class="note" for="po${i}">Offre du carton de fin</label><input id="po${i}" data-p="${i}" data-f="offre" value="${esc((p.offre||'').replace(/\n/g,' / '))}"><label class="note" for="pr${i}">Tampon (remise)</label><input id="pr${i}" data-p="${i}" data-f="remise" value="${esc(p.remise||'')}" placeholder="aucun"></div>`).join('')}
$('prods').addEventListener('change',e=>{const i=e.target.dataset.p;if(i===undefined)return;const f=e.target.dataset.f,v=e.target.value.trim();PROD[+i][f]=['prix','offre','remise'].includes(f)?v.replace(/\s*\/\s*/g,'\n'):(v||PDEF[+i][f]);store.set('od-prod2',PROD);genWeek();renderModels();window.ODM&&window.ODM.refresh()});

/* sélection */
const sv=$('sv');
function draw(){const W=sv.clientWidth,H=sv.clientHeight;if(!W)return;const mL=46,mR=18,mT=18,mB=40,x0=0,x1=13,y0=20,y1=70;
 const X=v=>mL+(v-x0)/(x1-x0)*(W-mL-mR),Y=v=>H-mB-(v-y0)/(y1-y0)*(H-mT-mB);
 let g='';const nx=W<520?[0,4,8,12]:[0,2,4,6,8,10,12];
 nx.forEach(t=>g+=`<line x1="${X(t)}" x2="${X(t)}" y1="${mT}" y2="${H-mB}" stroke="var(--line)"/><text x="${X(t)}" y="${H-mB+18}" text-anchor="middle">${t} %</text>`);
 [20,30,40,50,60,70].forEach(t=>g+=`<line x1="${mL}" x2="${W-mR}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${mL-8}" y="${Y(t)+4}" text-anchor="end">${t} %</text>`);
 g+=`<rect x="${X(T.i)}" y="${mT}" width="${Math.max(0,W-mR-X(T.i))}" height="${Math.max(0,Y(T.r)-mT)}" fill="var(--red)" opacity=".08"/>`;
 g+=`<line x1="${X(T.i)}" x2="${X(T.i)}" y1="${mT}" y2="${H-mB}" stroke="var(--red)" stroke-dasharray="4 4"/><line x1="${mL}" x2="${W-mR}" y1="${Y(T.r)}" y2="${Y(T.r)}" stroke="var(--red)" stroke-dasharray="4 4"/>`;
 g+=`<text x="${W-mR-4}" y="${mT+16}" text-anchor="end" style="fill:var(--red);font-weight:600">zone modèle</text>`;
 g+=`<text x="${(mL+W-mR)/2}" y="${H-6}" text-anchor="middle">Taux d'interaction</text>`;
 const mx=Math.max(...V.map(v=>v.v));
 [...V].sort((a,b)=>b.v-a.v).forEach(v=>{const k=verdict(v),r=5+Math.sqrt(v.v/mx)*15,c=k==='win'?'var(--red)':(v.p==='tt'?'var(--blue)':'var(--mute)');
  g+=`<circle cx="${X(Math.min(v.i,x1))}" cy="${Y(Math.max(y0,Math.min(v.r,y1)))}" r="${r}" fill="${k==='jeune'?'none':c}" fill-opacity="${k==='win'?.9:.35}" stroke="${c}" stroke-width="1.5"${k==='jeune'?' stroke-dasharray="3 3"':''}><title>${esc(v.t)} — ${fmt(v.v)} vues</title></circle>`});
 sv.innerHTML=g}
const ro=new ResizeObserver(draw);ro.observe(sv);

function renderSel(){$('rRet').value=T.r;$('rInt').value=T.i;$('rN').value=T.n;
 $('oRet').textContent=T.r+' %';$('oInt').textContent=pc(T.i);$('oN').textContent=fmt(T.n);
 const w=winners().length,j=V.filter(v=>verdict(v)==='jeune').length;
 $('selTitle').textContent=w?`${w} vidéos sur ${V.length} gardent l'attention`:`Aucune vidéo ne passe les seuils`;
 $('ruleTxt').innerHTML=`Une vidéo devient modèle si, après <b>${fmt(T.n)} vues</b>, elle est regardée à <b>${T.r} %</b> en moyenne et fait réagir <b>${pc(T.i)}</b> des spectateurs.${j?` ${j} vidéo${j>1?'s sont':' est'} encore trop jeune${j>1?'s':''}.`:''}`;
 $('tb').innerHTML=[...V].sort((a,b)=>b.r*b.i-a.r*a.i).map(v=>{const k=verdict(v);return `<tr class="${k==='win'?'win':''}"><td data-l="Vidéo">${esc(v.t)}</td><td data-l="Plateforme"><span class="pf ${v.p}">${PF[v.p]}</span></td><td class="n" data-l="Vues">${fmt(v.v)}</td><td class="n" data-l="Rétention">${v.r} %</td><td class="n" data-l="Interactions">${pc(v.i)}</td><td data-l="Verdict">${k==='win'?'<b style="color:var(--red)">Modèle</b>':k==='jeune'?'Trop jeune':'Écartée'}</td></tr>`}).join('');
 draw()}
function renderModels(){const ms=models();$('mdlTitle').textContent=ms.length?`${ms.length} modèle${ms.length>1?'s':''} gagnant${ms.length>1?'s':''} alimentent la conduite`:'Aucun modèle pour l\'instant';
 $('models').innerHTML=ms.length?ms.map((m,i)=>`<div class="mdl"><h3>${i===0?'Le plus fort : ':''}${mName(m)}</h3>
 <div class="sch">${SCH[m.s].map(x=>`<span>${x[0]} · ${x[1]} s</span>`).join('<i>→</i>')}</div>
 <div><div class="k">Direction artistique</div>${DA[m.d].n}</div>
 <div><div class="k">Formule de titre</div>${esc(m.form)}</div>
 <div><div class="k">Vient de</div><ul>${m.vids.map(v=>`<li>${esc(v.t)} <span class="note">(${PF[v.p]}, ${v.r} % / ${pc(v.i)})</span></li>`).join('')}</ul></div>
 <div><div class="k">Prochaine déclinaison</div>« ${esc(title(m,PROD[i%PROD.length],i))} »</div>
 <div class="acts"><button class="sm" data-m="${m.id}">Monter avec ce modèle</button></div></div>`).join(''):'<p class="note">Baisse un des seuils ou attends que les vidéos jeunes atteignent le nombre de vues requis.</p>';
 window.ODM&&window.ODM.refresh()}
$('models').addEventListener('click',e=>{const id=e.target.dataset.m;if(!id||!window.ODM)return;window.ODM.loadTemplate(id,PROD[0].id);location.hash='montage';$('montage').scrollIntoView({behavior:'smooth'})});

/* commentaires */
const C=[
 {w:'kev.prod',on:"RAW 2 : 23 instruments réels. Fusionne-les.",p:'tt',c:"c'est quoi la diff entre RAW et RAW 2 ?",k:'Question',simple:true,r:"RAW est gratuit : 2 oscillateurs wavetable et la grille VIE. RAW 2 ajoute 23 instruments réels, l'arpégiateur, les accords et la 808 en un clic."},
 {w:'Mélodie B.',on:"Un preset d'usine de RAW 2, de zéro au drop",p:'yt',c:"Le son est fou, on le trouve où ?",k:'Question',simple:true,r:"Merci ! Sur abrasion.onirique.store, et il est à -50 % jusqu'à mi-janvier."},
 {w:'beatsbytom',on:"3 réglages de RAW 2 que personne n'utilise",p:'tt',c:"il bouffe beaucoup de CPU ?",k:'Question technique',simple:false,r:"Bonne question, je te fais une vidéo avec les chiffres exacts sur mon PC."},
 {w:'Sarah_L',on:"Le bonhomme d'ABRASION allume RAW 2",p:'tt',c:"le petit bonhomme qui saute sur le clavier 😍",k:'Compliment',simple:true,r:"Merci ! C'est le bonhomme d'ABRASION, il revient bientôt."},
 {w:'promo_followers99',on:"RAW 2 : synthé wavetable, 23 instruments réels, une grille vivante",p:'yt',c:"Gagne 10k abonnés gratuits ➜ lien en bio",k:'Spam',simple:false,r:''},
 {w:'Nico R.',on:"Un morceau entier fait avec RAW",p:'tt',c:"RAW est vraiment gratuit ? ça marche sur mon logiciel ?",k:'Question technique',simple:false,r:"Oui, RAW est gratuit. C'est un VST3 : dis-moi ton logiciel et je te confirme."}
].map(c=>({...c,state:c.k==='Spam'?'spam':'wait'}));
function renderCm(){const auto=$('autoRep').checked;if(auto)C.forEach(c=>{if(c.state==='wait'&&c.simple)c.state='auto'});
 const n=C.filter(c=>c.state==='wait').length;$('cmTitle').textContent=n?`${n} réponse${n>1?'s':''} à valider`:'Tous les commentaires sont traités';
 $('cms').innerHTML=C.map((c,i)=>`<div class="cm"><div><div class="who">${esc(c.w)} <span class="tag">${esc(c.k)}</span></div><div class="on">sur « ${esc(c.on)} », <span class="pf ${c.p}">${PF[c.p]}</span></div><p>${esc(c.c)}</p></div><div>${
  c.state==='spam'?`<p class="note">Repéré comme spam.</p><div class="acts"><button class="sm" data-c="${i}" data-a="hide">Masquer</button><button class="sm" data-c="${i}" data-a="unspam">Ce n'est pas du spam</button></div>`:
  c.state==='hidden'?'<p class="note">Masqué.</p>':
  c.state==='sent'||c.state==='auto'?`<p><b>Ta réponse :</b> ${esc(c.r)}</p><p class="note">${c.state==='auto'?'Répondu automatiquement':'Réponse validée'}${c.p==='tt'?' — copiée pour TikTok, à coller dans l\'appli':''} (simulation).</p>`:
  `<label for="t${i}" class="note">Réponse proposée</label><textarea id="t${i}" data-c="${i}">${esc(c.r)}</textarea><div class="acts" style="margin-top:8px"><button class="sm pri" data-c="${i}" data-a="send">${c.p==='tt'?'Copier et valider':'Publier la réponse'}</button><button class="sm" data-c="${i}" data-a="hide">Masquer le commentaire</button></div>`}</div></div>`).join('');
 renderRd()}
$('cms').addEventListener('input',e=>{if(e.target.dataset.c)C[+e.target.dataset.c].r=e.target.value});
$('cms').addEventListener('click',async e=>{const a=e.target.dataset.a;if(!a)return;const c=C[+e.target.dataset.c];
 if(a==='send'){if(c.p==='tt'){try{await navigator.clipboard.writeText(c.r)}catch(err){}}c.state='sent'}
 if(a==='hide')c.state='hidden';if(a==='unspam'){c.state='wait';c.r='Merci pour ton message !'}renderCm()});
$('autoRep').addEventListener('change',renderCm);

const upd=()=>{T.r=+$('rRet').value;T.i=+$('rInt').value;T.n=+$('rN').value;store.set('od-th',T);renderSel();renderModels();genWeek()};
['rRet','rInt','rN'].forEach(id=>$(id).addEventListener('input',upd));
$('resetR').addEventListener('click',()=>{T={...DEF};store.set('od-th',T);renderSel();renderModels();genWeek()});
function render(){renderRd();renderDet()}

/* interface partagée avec le montage */
window.OD={SCH,DA,PROD,prodBy,models,mName,title,esc,store,omnis:()=>$('omn').checked,
 attach(name,slotIx,pref){let s=slotIx!=null?plan[slotIx]:null;const free=x=>!x.none&&x.k!=='me'&&x.st!=='cut'&&x.st!=='done'&&x.st!=='air';if(!s||s.none)s=(pref&&plan.find(x=>free(x)&&x.k===pref))||plan.find(free);if(!s)return null;s.st='cut';s.cut=name;render();
  /* heure réelle du créneau : lundi de la semaine en cours + jour, à l'heure de la ligne */
  const now=new Date(),mon=new Date(now.getFullYear(),now.getMonth(),now.getDate()-((now.getDay()+6)%7)),[hh,mm]=LANES.find(l=>l.k===s.k).h.split(':').map(Number),at=new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+s.di,hh,mm);
  OD.lastSlot={k:s.k,at:at>now?at.toISOString():null,label:`${DAYS[s.di]}, ${PF[s.k]}`};return OD.lastSlot.label}};

renderProds();renderSel();renderModels();genWeek();renderCm();
}

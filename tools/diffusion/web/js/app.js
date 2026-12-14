/* Omnis Diffusion — conduite, sélection, modèles, commentaires */
{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n.toLocaleString('fr-FR');
const pc=n=>String(n).replace('.',',')+' %';
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const PF={yt:'YouTube',tt:'TikTok'};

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

/* comptes : trois comptes séparés, chacun avec ses plateformes et ses heures */
const ADEF=[
 {k:'abrasion',n:'ABRASION',role:'Les pubs des plugins, à la charte ABRASION (comme les pubs RAW 2).',mode:'auto',hab:'abrasion',prods:['raw2','raw','raw2','shard'],lanes:[{pf:'yt',h:'18:00',on:true},{pf:'tt',h:'19:30',on:true}]},
 {k:'omnis',n:'OMNIS',role:'La chaîne d\'OMNIS, le compagnon IA : il fait SES vidéos (trolls, histoires, techs LoL, tutos logiciels) et les propose ; Claude les relit, les corrige, les monte et les publie.',mode:'omnis',hab:'omnis',prods:[],lanes:[{pf:'yt',h:'17:00',on:true},{pf:'tt',h:'20:30',on:true}]},
 {k:'perso',n:'Perso',role:'Tes idées et tes vidéos. Claude gère les commentaires et la visibilité (titres, tags, heure), jamais le contenu.',mode:'manuel',lanes:[{pf:'yt',h:'11:00',on:true,days:[5]},{pf:'tt',h:'12:00',on:false,days:[5]}]}
];
const ACC=ADEF.map(a=>{const s=(store.get('od-acc',[])||[]).find(x=>x.k===a.k)||{};if(s.role&&/^Omnis, la mascotte/.test(s.role))delete s.role;/* ancien rôle d'OMNIS (pubs des plugins) */return {...a,...s,lanes:a.lanes.map((l,i)=>({...l,...((s.lanes||[])[i]||{})}))}});
const accBy=k=>ACC.find(a=>a.k===k)||ACC[0];
const saveAcc=()=>store.set('od-acc',ACC.map(a=>({k:a.k,role:a.role,lanes:a.lanes.map(l=>({h:l.h,on:l.on}))})));

/* vidéos (exemples ; remplacées par les vraies statistiques YouTube dans l'application quand un compte est connecté) */
let V=[
 {t:"RAW 2 : 23 instruments réels. Fusionne-les.",pr:'raw2',acc:'abrasion',p:'tt',s:'A',d:'E',f:'Plugin sur un son : écoute',v:48200,r:58,i:9.4},
 {t:"RAW 2 : synthé wavetable, 23 instruments réels, une grille vivante",pr:'raw2',acc:'abrasion',p:'yt',s:'A',d:'E',f:'Nom du plugin : promesse',v:12900,r:51,i:6.8},
 {t:"Un preset d'usine de RAW 2, de zéro au drop",pr:'raw2',acc:'abrasion',p:'yt',s:'B',d:'E',f:'Avant / après : son passé dedans',v:8400,r:47,i:7.1},
 {t:"Un morceau entier fait avec RAW",pr:'raw',acc:'omnis',p:'tt',s:'B',d:'B',f:'J\'ai mis X partout',v:31000,r:49,i:6.4},
 {t:"Pourquoi ton synthé sonne plat ?",pr:'raw',acc:'omnis',p:'yt',s:'C',d:'C',f:'Question qui pique',v:6100,r:33,i:3.2},
 {t:"3 réglages de RAW 2 que personne n'utilise",pr:'raw2',acc:'omnis',p:'tt',s:'D',d:'D',f:'Liste de 3',v:22400,r:39,i:8.9},
 {t:"Omnis allume RAW 2",pr:'raw2',acc:'omnis',p:'tt',s:'C',d:'A',f:'Omnis choisit',v:15800,r:61,i:5.1},
 {t:"La grille VIE de RAW expliquée",pr:'raw',acc:'omnis',p:'yt',s:'D',d:'C',f:'Chiffre + expliqué',v:2300,r:28,i:2.4},
 {t:"Une 808 dans RAW 2 : écoute",pr:'raw2',acc:'abrasion',p:'tt',s:'A',d:'E',f:'Plugin sur un son : écoute',v:9700,r:54,i:7.8},
 {t:"SHARD sur une voix, ça donne ça",pr:'shard',acc:'abrasion',p:'yt',s:'B',d:'B',f:'Plugin sur un son : écoute',v:740,r:66,i:11.2},
 {t:"Ma semaine de prod avec RAW 2",pr:'raw2',acc:'perso',p:'yt',s:'C',d:'C',f:'Récit perso',v:5200,r:44,i:9.8},
 {t:"Le son en éclats : SHARD arrive",pr:'shard',acc:'abrasion',p:'tt',s:'D',d:'D',f:'Détail sonore',v:3900,r:42,i:4.6}
];
let realV=false;

const DEF={r:45,i:6,n:1000};
let T={...DEF,...store.get('od-th',{})};
const verdict=v=>v.v<T.n||v.r==null?'jeune':(v.r>=T.r&&v.i>=T.i?'win':'non');
const winners=()=>V.filter(v=>verdict(v)==='win'&&v.s&&v.d);
const models=()=>{const m={};winners().forEach(v=>{const k=v.s+v.d;(m[k]=m[k]||{s:v.s,d:v.d,vids:[],f:{}}).vids.push(v);m[k].f[v.f]=(m[k].f[v.f]||0)+1});
 return Object.values(m).map(x=>({...x,id:x.s+x.d,score:x.vids.reduce((a,v)=>a+v.r*v.i,0)/x.vids.length,form:Object.keys(x.f).sort((a,b)=>x.f[b]-x.f[a])[0]})).sort((a,b)=>b.score-a.score)};
const mName=m=>`${SCH[m.s][0][0]} puis ${SCH[m.s][1][0].toLowerCase()}`;

/* conduite : créneaux réels sur trois semaines, préparés au moins 2 jours à l'avance */
const DAY=864e5,ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const dLab=d=>d.toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'});
const dtLab=d=>d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})+' à '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
const stLabel={todo:'À préparer',prep:'Montage en cours',cut:'Prête',prog:'Programmée',pub:'Publiée',manuel:'À toi de publier',done:'Publiée'};
let ahead=Math.max(2,store.get('od-ahead',2)),plan=store.get('od-plan3',[]),sel=null,wk=0;
/* la conduite part aussi vers l'appli téléphone (electron/telephone.cjs) : vidéos prêtes, légendes, hashtags */
const TAGS_ABR='#abrasion #synth #musicproducer #beatmaking #vst';
function telPlan(){const N=window.odNative;if(!N||!N.telPlan)return;clearTimeout(telPlan.t);telPlan.t=setTimeout(()=>{try{N.telPlan(plan.filter(s=>s.on!==false&&new Date(s.at)>Date.now()-14*DAY).map(s=>{const a=accBy(s.acc),p=s.p?prodBy(s.p):null,cap=String(s.legende||''),tags=(cap.match(/#[\p{L}\p{N}_]+/gu)||[]).join(' ');
 const leg=cap?cap.replace(/#[\p{L}\p{N}_]+/gu,'').replace(/\s+/g,' ').trim():p?`${s.t} · ${p.appel||''}${p.site?` (${p.site})`:''}`.trim():s.t;
 return{id:s.id,compte:a.n,pf:s.pf,at:s.at,st:s.st,t:s.t,file:s.file||null,url:s.url||null,legende:leg,hashtags:tags||(p?TAGS_ABR:''),prop:s.prop||null}})).catch(()=>{})}catch{}},300)}
const savePlan=()=>{store.set('od-plan3',plan);telPlan()};
const today0=()=>{const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate())};
function fillPlan(regen){const ms=models(),t0=today0(),now=Date.now();
 plan=plan.filter(s=>new Date(s.at)>now-30*DAY);
 for(let d=-1;d<21;d++){const day=new Date(t0.getFullYear(),t0.getMonth(),t0.getDate()+d),dow=(day.getDay()+6)%7,di=Math.round(day/DAY);
  ACC.forEach((a,ai)=>a.lanes.forEach((L,li)=>{
   const id=`${a.k}|${L.pf}|${ymd(day)}`,[hh,mm]=L.h.split(':').map(Number),at=new Date(day.getFullYear(),day.getMonth(),day.getDate(),hh,mm);
   let s=plan.find(x=>x.id===id);
   if(!L.on||(L.days&&!L.days.includes(dow))){if(s&&['todo','manuel'].includes(s.st))plan.splice(plan.indexOf(s),1);return}
   if(at<now&&!s)return;
   const fresh=!s||(regen&&s.st==='todo')||(a.mode==='omnis'&&s.st==='todo'&&s.p);
   if(!s){s={id,acc:a.k,pf:L.pf,on:true};plan.push(s)}
   if(['todo','manuel'].includes(s.st)||!s.st)s.at=at.toISOString();
   if(!fresh)return;
   if(a.mode==='manuel'){Object.assign(s,{st:'manuel',p:null,m:null,t:'Ta vidéo de la semaine'});return}
   if(a.mode==='omnis'){Object.assign(s,{st:'todo',p:null,m:null,t:'Une vidéo d\'OMNIS'});return}
   const k=di+li*3+ai*5+(regen?Math.floor(Math.random()*7):0),p=prodBy(a.prods[k%a.prods.length]),m=ms.length?ms[k%ms.length]:null;
   Object.assign(s,{st:'todo',p:p.id,m:m?m.id:null,t:m?title(m,p,k):`${p.n} : écoute ça`});
  }))}
 plan.sort((a,b)=>a.at<b.at?-1:1);savePlan()}
const mBy=id=>models().find(m=>m.id===id)||null;
const isReady=s=>['cut','prog','pub','done'].includes(s.st);
function readiness(s){const at=new Date(s.at),now=Date.now();
 if(!s.on)return{c:'off',t:'En pause'};
 if(s.st==='prog'&&at<now)return{c:'ok',t:'Publiée'};
 if(isReady(s))return{c:'ok',t:stLabel[s.st]+((at-now)>0?` · ${Math.floor((at-now)/DAY*10)/10} j d'avance`.replace('.',','):'')};
 if(s.st==='manuel')return{c:'',t:stLabel.manuel};
 if(s.st==='prep')return{c:'',t:stLabel.prep};
 if(accBy(s.acc).mode==='omnis'){const dl=at-ahead*DAY;return{c:now>dl?'late':'',t:now>dl?'En attente d\'OMNIS (en retard)':'En attente d\'une vidéo d\'OMNIS'}}
 const dl=at-ahead*DAY;return now>dl?{c:'late',t:'En retard : à préparer'}:{c:'',t:`À préparer avant le ${new Date(dl).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}`}}
/* avance réelle : jusqu'où tous les créneaux automatiques sont prêts */
function cover(){const now=Date.now(),fut=plan.filter(s=>s.on&&accBy(s.acc).mode!=='manuel'&&new Date(s.at)>now);const first=fut.find(s=>!isReady(s));return first?Math.max(0,(new Date(first.at)-now)/DAY):fut.length?(new Date(fut[fut.length-1].at)-now)/DAY:0}
const due=()=>{const now=Date.now(),lim=now+(ahead+1)*DAY;return plan.filter(s=>s.on&&s.st==='todo'&&accBy(s.acc).mode==='auto'&&new Date(s.at)>now&&new Date(s.at)<lim)};

function renderRd(){const t0=today0(),days=[...Array(7)].map((_,i)=>new Date(t0.getFullYear(),t0.getMonth(),t0.getDate()+wk*7+i));
 $('rdTitle').textContent=`Du ${days[0].toLocaleDateString('fr-FR',{day:'numeric',month:'long'})} au ${days[6].toLocaleDateString('fr-FR',{day:'numeric',month:'long'})}`;
 let h='<div class="hd"></div>'+days.map(d=>`<div class="hd${+d===+t0?' today':''}">${dLab(d)}${+d===+t0?' · aujourd\'hui':''}</div>`).join('');
 ACC.forEach(a=>a.lanes.filter(L=>L.on).forEach(L=>{h+=`<div class="ln"><span class="an ${a.k}">${esc(a.n)}</span> ${PF[L.pf]}<small>${a.mode==='auto'?'auto':a.mode==='omnis'?'OMNIS':'toi'}, ${L.h.replace(':',' h ')}</small></div>`;
  days.forEach(d=>{const s=plan.find(x=>x.id===`${a.k}|${L.pf}|${ymd(d)}`),ix=plan.indexOf(s);
   if(!s){h+='<div><span class="empty">—</span></div>';return}
   const p=s.p?prodBy(s.p):null,r=readiness(s);
   h+=`<div><button class="slot ${s.pf} ${a.k}${s.on?'':' off'}" data-i="${ix}"><span class="h">${new Date(s.at).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}</span>${p?`<span class="pr"><span class="pdot" style="background:${esc(p.a||p.c)}"></span>${esc(p.n)}</span>`:''}<span class="t">${esc(s.t)}</span><span class="st ${r.c}">${esc(r.t)}</span></button></div>`})}));
 $('rd').innerHTML=h;$('wkPrev').disabled=wk<=0;
 const cv=cover(),wkNext=plan.filter(s=>new Date(s.at)<Date.now()+7*DAY&&new Date(s.at)>Date.now()),late=plan.filter(s=>readiness(s).c==='late').length;
 $('figs').innerHTML=[[`${String(Math.floor(cv*10)/10).replace('.',',')} j`,`d'avance (objectif ${ahead} j)`,cv>=ahead?1:0,cv<ahead?'warn':''],[wkNext.filter(isReady).length+' / '+wkNext.filter(s=>accBy(s.acc).mode!=='manuel').length,'vidéos prêtes sur 7 jours'],[late,'en retard',0,late?'warn':''],[C.filter(c=>c.state==='wait').length,'réponses à valider']].map(([b,s,on,w])=>`<div class="fg${on?' on':''}${w?' '+w:''}"><b>${b}</b><span>${s}</span></div>`).join('');
 $('prepAll').textContent=`Préparer les ${ahead} prochains jours`+(due().length?` (${due().length})`:'')}

function renderDet(){const d=$('det');if(sel===null||!plan[sel]){d.hidden=true;return}const s=plan[sel],a=accBy(s.acc);d.hidden=false;
 const m=s.m&&mBy(s.m),p=s.p&&prodBy(s.p),r=readiness(s),auto=a.mode==='auto';d.innerHTML=`<div><h3>${esc(s.t)}</h3><dl><dt>Compte</dt><dd>${esc(a.n)} · ${PF[s.pf]}</dd><dt>Créneau</dt><dd>${dtLab(new Date(s.at))}</dd><dt>État</dt><dd>${esc(r.t)}</dd>${p?`<dt>Produit</dt><dd>${esc(p.n)}</dd>`:''}${m?`<dt>Schéma</dt><dd>${SCH[m.s].map(x=>x[0]).join(' → ')}</dd><dt>Direction artistique</dt><dd>${DA[m.d].n}</dd><dt>Formule de titre</dt><dd>${esc(m.form)}</dd>`:''}${s.cut?`<dt>Montage</dt><dd>${esc(s.cut)}</dd>`:''}${s.file?`<dt>Fichier</dt><dd>${esc(s.file)}</dd>`:''}${s.url?`<dt>En ligne</dt><dd><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a></dd>`:''}${s.prop?`<dt>Proposition d'OMNIS</dt><dd>${esc(s.prop)}</dd>`:''}${s.legende?`<dt>Légende</dt><dd>${esc(s.legende)}</dd>`:''}${s.err?`<dt>Dernier essai</dt><dd>${esc(s.err)}</dd>`:''}</dl>${a.mode==='omnis'&&!s.cut?`<p class="note">Ce créneau sera rempli par la prochaine vidéo d'OMNIS relue par Claude (page Bilan, « Vidéos d'OMNIS »).</p>`:''}${!auto?`<p class="note">${esc(a.role)}</p>${(LEARN.perso||{}).idees?`<p class="note"><b>Idées tirées de tes commentaires :</b> ${esc(LEARN.perso.idees.slice(0,3).join(' · '))}</p>`:''}`:''}</div>
 <div class="acts">${auto&&!isReady(s)&&s.st!=='prep'?'<button class="sm pri" data-a="prep">Préparer maintenant</button>':''}${m||auto?'<button class="sm" data-a="edit">Ouvrir dans le montage</button>':''}${auto&&!isReady(s)?`<button class="sm" data-a="swap">Autre produit</button>`:''}${auto&&isReady(s)&&s.st!=='prog'?'<button class="sm" data-a="redo">Refaire le montage</button>':''}${!auto?`<button class="sm" data-a="done">Marquer publiée</button>`:''}<button class="sm" data-a="tog">${s.on?'Mettre en pause':'Reprendre'}</button><button class="sm" data-a="close">Fermer</button></div>`}

$('rd').addEventListener('click',e=>{const b=e.target.closest('.slot');if(!b)return;sel=+b.dataset.i;renderDet();$('det').scrollIntoView({block:'nearest',behavior:'smooth'})});
$('det').addEventListener('click',async e=>{const a=e.target.dataset.a;if(!a)return;const s=plan[sel];
 if(a==='close')sel=null;
 if(a==='tog')s.on=!s.on;
 if(a==='swap'){const ac=accBy(s.acc),i=(ac.prods||[]).indexOf(s.p),p=prodBy(ac.prods[(i+1)%ac.prods.length]);s.p=p.id;const m=s.m&&mBy(s.m);s.t=m?title(m,p,sel):`${p.n} : écoute ça`}
 if(a==='redo'){s.st='todo';delete s.cut;delete s.file}
 if(a==='done')s.st='done';
 if(a==='prep'){savePlan();renderRd();renderDet();await OD.prepare([s]);return}
 if(a==='edit'&&window.ODM){window.ODM.loadTemplate(s.m,s.p,s.t,s.id);location.hash='montage';document.getElementById('montage').scrollIntoView({behavior:'smooth'})}
 savePlan();renderRd();renderDet()});
$('gen').addEventListener('click',()=>{fillPlan(true);render()});
$('prepAll').addEventListener('click',()=>OD.prepare(due()));
$('wkPrev').addEventListener('click',()=>{wk=Math.max(0,wk-1);renderRd()});
$('wkNext').addEventListener('click',()=>{wk=Math.min(2,wk+1);renderRd()});
$('pauseAll').addEventListener('click',()=>{const any=plan.some(x=>accBy(x.acc).mode==='auto'&&x.on);plan.forEach(x=>{if(accBy(x.acc).mode==='auto')x.on=!any});$('pauseAll').textContent=any?'Tout reprendre':'Tout mettre en pause';savePlan();renderRd();renderDet()});

/* produits */
function renderProds(){$('prods').innerHTML=PROD.map((p,i)=>`<div class="prod"><label class="note" for="pn${i}"><span class="pdot" style="background:${esc(p.c)}"></span>Nom</label><input class="nm" id="pn${i}" data-p="${i}" data-f="n" value="${esc(p.n)}"><label class="note" for="pd${i}">En une ligne</label><input id="pd${i}" data-p="${i}" data-f="d" value="${esc(p.d)}"><label class="note" for="pp${i}">Prix</label><input id="pp${i}" data-p="${i}" data-f="prix" value="${esc(p.prix||'')}" placeholder="à venir"><label class="note" for="po${i}">Offre du carton de fin</label><input id="po${i}" data-p="${i}" data-f="offre" value="${esc((p.offre||'').replace(/\n/g,' / '))}"><label class="note" for="pr${i}">Tampon (remise)</label><input id="pr${i}" data-p="${i}" data-f="remise" value="${esc(p.remise||'')}" placeholder="aucun"></div>`).join('')}
$('prods').addEventListener('change',e=>{const i=e.target.dataset.p;if(i===undefined)return;const f=e.target.dataset.f,v=e.target.value.trim();PROD[+i][f]=['prix','offre','remise'].includes(f)?v.replace(/\s*\/\s*/g,'\n'):(v||PDEF[+i][f]);store.set('od-prod2',PROD);renderModels();renderRd();window.ODM&&window.ODM.refresh()});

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
 const VV=V.filter(v=>v.r!=null),mx=Math.max(1,...VV.map(v=>v.v));
 [...VV].sort((a,b)=>b.v-a.v).forEach(v=>{const k=verdict(v),r=5+Math.sqrt(v.v/mx)*15,c=k==='win'?'var(--red)':(v.p==='tt'?'var(--blue)':'var(--mute)');
  g+=`<circle cx="${X(Math.min(v.i,x1))}" cy="${Y(Math.max(y0,Math.min(v.r,y1)))}" r="${r}" fill="${k==='jeune'?'none':c}" fill-opacity="${k==='win'?.9:.35}" stroke="${c}" stroke-width="1.5"${k==='jeune'?' stroke-dasharray="3 3"':''}><title>${esc(v.t)} — ${fmt(v.v)} vues</title></circle>`});
 sv.innerHTML=g}
const ro=new ResizeObserver(draw);ro.observe(sv);
function renderSel(){$('rRet').value=T.r;$('rInt').value=T.i;$('rN').value=T.n;
 $('oRet').textContent=T.r+' %';$('oInt').textContent=pc(T.i);$('oN').textContent=fmt(T.n);
 const w=winners().length,j=V.filter(v=>verdict(v)==='jeune').length;
 $('selTitle').textContent=w?`${w} vidéos sur ${V.length} gardent l'attention`:`Aucune vidéo ne passe les seuils`;
 $('selSrc').textContent=realV?'Vraies statistiques YouTube des comptes connectés.':'Données d\'exemple : connecte les chaînes dans l\'application pour voir les vraies.';
 $('ruleTxt').innerHTML=`Une vidéo devient modèle si, après <b>${fmt(T.n)} vues</b>, elle est regardée à <b>${T.r} %</b> en moyenne et fait réagir <b>${pc(T.i)}</b> des spectateurs.${j?` ${j} vidéo${j>1?'s sont':' est'} encore trop jeune${j>1?'s':''} ou sans mesure de rétention.`:''}`;
 $('tb').innerHTML=[...V].sort((a,b)=>b.r*b.i-a.r*a.i).map(v=>{const k=verdict(v);return `<tr class="${k==='win'?'win':''}"><td data-l="Vidéo">${esc(v.t)}</td><td data-l="Compte">${esc(accBy(v.acc).n)} · <span class="pf ${v.p}">${PF[v.p]}</span></td><td class="n" data-l="Vues">${fmt(v.v)}</td><td class="n" data-l="Rétention">${v.r==null?'—':v.r+' %'}</td><td class="n" data-l="Interactions">${pc(v.i)}</td><td data-l="Verdict">${k==='win'?'<b style="color:var(--red)">Modèle</b>':k==='jeune'?'Trop jeune':'Écartée'}</td></tr>`}).join('');
 draw()}
function renderModels(){const ms=models();$('mdlTitle').textContent=ms.length?`${ms.length} modèle${ms.length>1?'s':''} gagnant${ms.length>1?'s':''} alimentent la conduite`:'Aucun modèle pour l\'instant';
 $('models').innerHTML=ms.length?ms.map((m,i)=>`<div class="mdl"><h3>${i===0?'Le plus fort : ':''}${mName(m)}</h3>
 <div class="sch">${SCH[m.s].map(x=>`<span>${x[0]} · ${x[1]} s</span>`).join('<i>→</i>')}</div>
 <div><div class="k">Direction artistique</div>${DA[m.d].n}</div>
 <div><div class="k">Formule de titre</div>${esc(m.form)}</div>
 <div><div class="k">Vient de</div><ul>${m.vids.map(v=>`<li>${esc(v.t)} <span class="note">(${esc(accBy(v.acc).n)}, ${PF[v.p]}, ${v.r} % / ${pc(v.i)})</span></li>`).join('')}</ul></div>
 <div><div class="k">Prochaine déclinaison</div>« ${esc(title(m,PROD[i%PROD.length],i))} »</div>
 <div class="acts"><button class="sm" data-m="${m.id}">Monter avec ce modèle</button></div></div>`).join(''):'<p class="note">Baisse un des seuils ou attends que les vidéos jeunes atteignent le nombre de vues requis.</p>';
 window.ODM&&window.ODM.refresh()}
$('models').addEventListener('click',e=>{const id=e.target.dataset.m;if(!id||!window.ODM)return;window.ODM.loadTemplate(id,PROD[1].id);location.hash='montage';$('montage').scrollIntoView({behavior:'smooth'})});

/* commentaires (exemples ; les vrais arrivent par compte dans l'application) */
const C=[
 {w:'kev.prod',on:"RAW 2 : 23 instruments réels. Fusionne-les.",acc:'abrasion',p:'tt',c:"c'est quoi la diff entre RAW et RAW 2 ?",k:'Question',simple:true,r:"RAW est gratuit : 2 oscillateurs wavetable et la grille VIE. RAW 2 ajoute 23 instruments réels, l'arpégiateur, les accords et la 808 en un clic."},
 {w:'Mélodie B.',on:"Un preset d'usine de RAW 2, de zéro au drop",acc:'abrasion',p:'yt',c:"Le son est fou, on le trouve où ?",k:'Question',simple:true,r:"Merci ! Sur abrasion.onirique.store, et il est à -50 % jusqu'à mi-janvier."},
 {w:'beatsbytom',on:"3 réglages de RAW 2 que personne n'utilise",acc:'omnis',p:'tt',c:"il bouffe beaucoup de CPU ?",k:'Question technique',simple:false,r:"Bonne question ! Je te fais une vidéo avec les chiffres exacts."},
 {w:'Sarah_L',on:"Omnis allume RAW 2",acc:'omnis',p:'tt',c:"le petit bonhomme chromé 😍",k:'Compliment',simple:true,r:"Merci, ça me touche ! Je reviens vite avec un autre plugin."},
 {w:'promo_followers99',on:"RAW 2 : synthé wavetable, 23 instruments réels, une grille vivante",acc:'abrasion',p:'yt',c:"Gagne 10k abonnés gratuits ➜ lien en bio",k:'Spam',simple:false,r:''},
 {w:'Nico R.',on:"Ma semaine de prod avec RAW 2",acc:'perso',p:'yt',c:"tu peux montrer comment tu fais tes accords ?",k:'Idée de vidéo',simple:false,r:"Bonne idée, je la note pour une prochaine vidéo !"}
].map(c=>({...c,state:c.k==='Spam'?'spam':'wait'}));
let cmAcc='';
function renderCm(){const auto=$('autoRep').checked;if(auto)C.forEach(c=>{if(c.state==='wait'&&c.simple)c.state='auto'});
 const L=C.filter(c=>!cmAcc||c.acc===cmAcc),n=C.filter(c=>c.state==='wait').length;$('cmTitle').textContent=n?`${n} réponse${n>1?'s':''} à valider`:'Tous les commentaires sont traités';
 document.querySelectorAll('[data-cmacc]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.cmacc===cmAcc));
 $('cms').innerHTML=L.map(c=>{const i=C.indexOf(c);return `<div class="cm"><div><div class="who">${esc(c.w)} <span class="tag">${esc(c.k)}</span></div><div class="on"><span class="an ${c.acc}">${esc(accBy(c.acc).n)}</span> sur « ${esc(c.on)} », <span class="pf ${c.p}">${PF[c.p]}</span></div><p>${esc(c.c)}</p></div><div>${
  c.state==='spam'?`<p class="note">Repéré comme spam.</p><div class="acts"><button class="sm" data-c="${i}" data-a="hide">Masquer</button><button class="sm" data-c="${i}" data-a="unspam">Ce n'est pas du spam</button></div>`:
  c.state==='hidden'?'<p class="note">Masqué.</p>':
  c.state==='sent'||c.state==='auto'?`<p><b>Réponse :</b> ${esc(c.r)}</p><p class="note">${c.state==='auto'?'Répondu automatiquement':'Réponse validée'}${c.p==='tt'?' — copiée pour TikTok, à coller dans l\'appli':''} (exemple).</p>`:
  `<label for="t${i}" class="note">Réponse proposée</label><textarea id="t${i}" data-c="${i}">${esc(c.r)}</textarea><div class="acts" style="margin-top:8px"><button class="sm pri" data-c="${i}" data-a="send">${c.p==='tt'?'Copier et valider':'Publier la réponse'}</button><button class="sm" data-c="${i}" data-a="hide">Masquer le commentaire</button></div>`}</div></div>`}).join('');
 renderRd()}
$('cms').addEventListener('input',e=>{if(e.target.dataset.c)C[+e.target.dataset.c].r=e.target.value});
$('cms').addEventListener('click',async e=>{const a=e.target.dataset.a;if(!a)return;const c=C[+e.target.dataset.c];
 if(a==='send'){if(c.p==='tt'){try{await navigator.clipboard.writeText(c.r)}catch(err){}}c.state='sent'}
 if(a==='hide')c.state='hidden';if(a==='unspam'){c.state='wait';c.r='Merci pour ton message !'}renderCm()});
$('autoRep').checked=store.get('od-autorep',false);
$('autoRep').addEventListener('change',()=>{store.set('od-autorep',$('autoRep').checked);renderCm()});
$('cmAccs').addEventListener('click',e=>{const b=e.target.closest('[data-cmacc]');if(!b)return;cmAcc=b.dataset.cmacc;renderCm()});

/* ce que Claude a appris, par compte : sert à chaque nouveau montage et aux réponses */
let LEARN=store.get('od-learn',{});
function renderLearn(){$('learn').innerHTML=ACC.map(a=>{const l=LEARN[a.k];return `<div class="lrn"><h3><span class="an ${a.k}">${esc(a.n)}</span>${l?`<small>bilan du ${new Date(l.at).toLocaleDateString('fr-FR',{day:'numeric',month:'long'})}${l.src?' · '+esc(l.src):''}</small>`:''}</h3>${l?`<p>${esc(l.resume||'')}</p>${[['garder','À garder'],['eviter','À éviter'],['idees','Idées venues des commentaires'],['visibilite','Visibilité']].map(([k,n])=>(l[k]||[]).length?`<div class="k">${n}</div><ul>${l[k].map((x,i)=>`<li>${esc(x)} <button class="x" data-lx="${a.k}|${k}|${i}" aria-label="Oublier">×</button></li>`).join('')}</ul>`:'').join('')}`:`<p class="note">Pas encore de bilan pour ce compte.</p>`}<div class="acts"><button class="sm" data-bilan="${a.k}">Faire le bilan maintenant</button></div></div>`}).join('')}
$('learn').addEventListener('click',async e=>{const x=e.target.dataset.lx;if(x){const[a,k,i]=x.split('|');LEARN[a][k].splice(+i,1);store.set('od-learn',LEARN);renderLearn();return}
 const b=e.target.dataset.bilan;if(!b)return;e.target.disabled=true;e.target.textContent='Bilan en cours…';try{await OD.bilan(b)}finally{renderLearn()}});
/* bilan sans Claude : les vidéos qui marchent et celles qui décrochent, les questions des commentaires */
function localBilan(k){const vs=V.filter(v=>v.acc===k&&v.r!=null&&v.v>=T.n).sort((a,b)=>b.r*b.i-a.r*a.i),cs=C.filter(c=>c.acc===k&&c.state!=='spam');
 const d=v=>v.s&&v.d?`${SCH[v.s].map(x=>x[0]).join(' → ')} ; ${DA[v.d].n.split(' (')[0]}`:`« ${v.t} »`,uniq=a=>a.filter((v,i)=>a.findIndex(w=>d(w)===d(v))===i);
 return {at:Date.now(),src:'calcul local',resume:vs.length?`${vs.length} vidéo${vs.length>1?'s':''} mesurée${vs.length>1?'s':''}. La meilleure : « ${vs[0].t} » (${vs[0].r} % regardés, ${pc(vs[0].i)} d'interactions).`:'Pas encore assez de vues pour juger.',
  garder:uniq(vs).slice(0,2).map(v=>`${d(v)} : ${v.r} % de rétention`),eviter:vs.length>2?vs.slice(-1).map(v=>`${d(v)} : seulement ${v.r} % regardés`):[],
  idees:cs.filter(c=>/\?|montre|comment|idée/i.test(c.c)).map(c=>`Répondre en vidéo à ${c.w} : « ${c.c} »`).slice(0,4),visibilite:[]}}
const lessons=k=>{const l=LEARN[k];if(!l)return'';return[l.resume,...(l.garder||[]).map(x=>'Garder : '+x),...(l.eviter||[]).map(x=>'Éviter : '+x),...(l.idees||[]).map(x=>'Idée : '+x)].filter(Boolean).join('\n')};

/* comptes */
function renderAcc(){$('accs').innerHTML=ACC.map((a,ai)=>`<div class="acard"><h3><span class="an ${a.k}">${esc(a.n)}</span><small>${a.mode==='auto'?'Claude monte et programme':'Toi pour le contenu, Claude pour le reste'}</small></h3><p>${esc(a.role)}</p>
 ${a.lanes.map((L,li)=>`<label class="lane"><input type="checkbox" data-acc="${ai}" data-l="${li}" data-f="on"${L.on?' checked':''}> ${PF[L.pf]}${L.days?' · le samedi':' · chaque jour'} à <input type="time" data-acc="${ai}" data-l="${li}" data-f="h" value="${esc(L.h)}"></label>`).join('')}
 <p class="note" data-conn="${a.k}">${CONN[a.k]||'YouTube : à connecter dans l\'application (Réglages).'}</p><p class="note">TikTok : la publication directe demande une application validée par TikTok. En attendant, la vidéo est prête dans « Montages » et la conduite te rappelle de la poster à l'heure.</p></div>`).join('')}
const CONN={};
$('accs').addEventListener('change',e=>{const t=e.target;if(t.dataset.acc===undefined)return;const L=ACC[+t.dataset.acc].lanes[+t.dataset.l];if(t.dataset.f==='on')L.on=t.checked;else if(/^\d\d:\d\d$/.test(t.value))L.h=t.value;saveAcc();fillPlan();renderRd()});
$('ahead').value=ahead;$('ahead').addEventListener('change',()=>{ahead=Math.max(2,Math.min(14,+$('ahead').value||2));$('ahead').value=ahead;store.set('od-ahead',ahead);renderRd();renderDet()});

const upd=()=>{T.r=+$('rRet').value;T.i=+$('rInt').value;T.n=+$('rN').value;store.set('od-th',T);renderSel();renderModels()};
['rRet','rInt','rN'].forEach(id=>$(id).addEventListener('input',upd));
$('resetR').addEventListener('click',()=>{T={...DEF};store.set('od-th',T);renderSel();renderModels()});
function render(){renderRd();renderDet()}

/* interface partagée avec le montage */
const OD=window.OD={SCH,DA,PROD,prodBy,models,mName,title,esc,store,ACC,accBy,lessons,
 slots:()=>plan,due,get ahead(){return ahead},set ahead(v){ahead=Math.max(2,v);$('ahead').value=ahead;store.set('od-ahead',ahead);renderRd()},
 slot:id=>plan.find(s=>s.id===id)||null,
 setSlot(id,patch){const s=plan.find(x=>x.id===id);if(!s)return;Object.assign(s,patch);savePlan();render()},
 /* remplacé par le montage : prépare une liste de créneaux (montage, export, programmation) */
 async prepare(list){if(window.ODM&&window.ODM.prepare)return window.ODM.prepare(list)},
 async bilan(k){if(window.ODM&&window.ODM.bilan){const r=await window.ODM.bilan(k,{V:V.filter(v=>v.acc===k),C:C.filter(c=>c.acc===k)});if(r){LEARN[k]={at:Date.now(),...r};store.set('od-learn',LEARN);renderLearn();return}}LEARN[k]=localBilan(k);store.set('od-learn',LEARN);renderLearn()},
 /* le bilan d'OMNIS arrive (son cerveau local répond à sa prochaine pause) : il remplace le bilan fait sans modèle */
 apprendre(k,r){if(!ACC.some(a=>a.k===k)||!r||typeof r!=='object')return;LEARN[k]={at:Date.now(),...r};store.set('od-learn',LEARN);renderLearn()},
 setLearn(k,l){LEARN[k]={at:Date.now(),...l};store.set('od-learn',LEARN);renderLearn()},
 learnAt:k=>LEARN[k]?LEARN[k].at:0,
 setConn(k,txt){CONN[k]=txt;const el=document.querySelector(`[data-conn="${k}"]`);if(el)el.textContent=txt},
 /* vraies statistiques d'un compte (YouTube) : remplacent les exemples, gardent le schéma des vidéos faites ici */
 setVideos(k,list){const pub=store.get('od-pub',{});if(!realV){V=[];realV=true}V=V.filter(v=>v.acc!==k).concat(list.map(x=>{const m=pub[x.id]||{};return{t:x.title,acc:k,p:'yt',pr:m.p||null,s:m.s||null,d:m.d||null,f:m.f||null,v:x.views,r:x.retention!=null?Math.round(x.retention):null,i:x.views?Math.round((x.likes+x.comments+(x.shares||0))/x.views*1000)/10:0,id:x.id}}));renderSel();renderModels()},
 published(videoId,meta){const pub=store.get('od-pub',{});pub[videoId]=meta;store.set('od-pub',pub)},
 attach(name,slotId,pref){let s=slotId?plan.find(x=>x.id===slotId):null;if(!s)s=plan.find(x=>x.on&&x.st==='todo'&&accBy(x.acc).mode==='auto'&&new Date(x.at)>Date.now()&&(!pref||((!pref.acc||x.acc===pref.acc)&&(!pref.pf||x.pf===pref.pf))));if(!s)return null;
  s.st='cut';s.cut=name;savePlan();render();OD.lastSlot={id:s.id,acc:s.acc,pf:s.pf,at:new Date(s.at)>Date.now()?s.at:null,label:`${accBy(s.acc).n} · ${PF[s.pf]}, ${dtLab(new Date(s.at))}`};return OD.lastSlot.label}};

fillPlan();renderProds();renderSel();renderModels();renderCm();renderLearn();renderAcc();render();telPlan();
setInterval(()=>{fillPlan();renderRd()},10*60*1000);
}

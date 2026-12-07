/* Omnis Diffusion — suite de montage : aperçu 1080p sur canvas, timeline 4 pistes, monteur Claude, export vidéo */
{
const $=id=>document.getElementById(id);
const OD=window.OD,esc=OD.esc,FX=window.FX;
const cv=$('cv'),ctx=cv.getContext('2d');
const FPS=30;
const IC={play:'<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>',pause:'<path d="M7 4h4v16H7zM14 4h4v16h-4z" fill="currentColor" stroke="none"/>',start:'<path d="M6 5v14M19 5l-10 7 10 7z"/>',end:'<path d="M18 5v14M5 5l10 7-10 7z"/>',prev:'<path d="M15 6l-6 6 6 6"/>',next:'<path d="M9 6l6 6-6 6"/>',undo:'<path d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3"/>',redo:'<path d="M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3"/>',sel:'<path d="M5 3l14 7-6 2-2 6z"/>',blade:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',magnet:'<path d="M6 3v8a6 6 0 0012 0V3M6 7h4M14 7h4"/>',split:'<path d="M12 3v18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',vol:'<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6"/>',spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',dl:'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',safe:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8v10H8z"/>',film:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14"/>',music:'<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'};
const icon=(n,cls='i')=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
[['bUndo','undo'],['bRedo','redo'],['tStart','start'],['tPrev','prev'],['tNext','next'],['tEnd','end'],['toolSel','sel'],['toolBlade','blade'],['snapT','magnet'],['bSplit','split'],['bDel','trash'],['safe','safe']].forEach(([id,n])=>$(id).innerHTML=icon(n));
$('aiOpen').innerHTML=icon('spark')+'<span>Monter avec Claude</span>';$('bExport').innerHTML=icon('dl')+'<span>Exporter</span>';

const TRACKS=[{t:'x',n:'Effets',ic:'eye'},{t:'t',n:'Textes',ic:'eye'},{t:'e',n:'Éléments',ic:'eye'},{t:'v',n:'Vidéo',ic:'vol'},{t:'m',n:'Musique',ic:'vol'}];
const ON={x:true,t:true,e:true,v:true,m:true};
const KTR={d3:['e'],fx:['x'],gen:['v'],video:['v'],image:['v','e'],color:['v'],text:['t'],badge:['e'],cta:['e'],overlay:['e'],audio:['m']};
const CLS={d3:'d3',fx:'fx',gen:'gn',video:'v',image:'v',color:'co',text:'tx',badge:'ex',cta:'ex',overlay:'ex',audio:'m'};
const KN={d3:'Élément 3D',fx:'Effet',gen:'Fond génératif',video:'Vidéo',image:'Image',color:'Fond',text:'Texte',badge:'Badge produit',cta:'Écran final',overlay:'Incrustation',audio:'Musique'};
const media=[];
let clips=[],selId=null,t=0,playing=false,pps=60,undo=[],redo=[],uid=1,last=0,ratio='9:16',tool='sel',snapOn=true,safeOn=false,exporting=null,slotIx=null,name='Montage sans titre';
const mBy=id=>media.find(m=>m.id===id),cBy=id=>clips.find(c=>c.id===id);
const dur=()=>Math.max(0,...clips.map(c=>c.s+c.l));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const fr=v=>Math.round(v*FPS)/FPS;
const tcode=s=>{s=Math.max(0,s);const f=Math.floor(s*FPS+1e-6)%FPS,S=Math.floor(s+1e-6),p=n=>String(n).padStart(2,'0');return `${p(Math.floor(S/3600))}:${p(Math.floor(S/60)%60)}:${p(S%60)}:${p(f)}`};
const short=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const msg=s=>{$('edMsg').textContent=s;$('edMsg').title=s};
const prod=c=>OD.prodBy(c&&c.p);
const W=()=>cv.width,H=()=>cv.height,U=()=>Math.min(cv.width,cv.height);
let svT;const save=()=>{clearTimeout(svT);svT=setTimeout(()=>OD.store.set('od-cut3',{clips:clips.filter(c=>!c.m||mBy(c.m)&&mBy(c.m).demo),name,ratio}),400)};
const snap=()=>{undo.push(JSON.stringify(clips));if(undo.length>100)undo.shift();redo=[]};
const add=c=>{const n={s:0,l:3,i:0,vol:1,zoom:'aucun',scale:100,x:0,y:0,...c,id:'c'+uid++};clips.push(n);return n};

/* ---------- audio ---------- */
let AC=null,master=null,recDest=null;
function audio(){if(!AC){try{AC=new (window.AudioContext||window.webkitAudioContext)();master=AC.createGain();master.connect(AC.destination);recDest=AC.createMediaStreamDestination();master.connect(recDest)}catch(e){AC=null}}
 if(AC&&AC.state==='suspended')AC.resume();
 media.forEach(m=>{if(AC&&m.el&&m.type!=='image'&&!m.gain){try{const s=AC.createMediaElementSource(m.el);m.gain=AC.createGain();s.connect(m.gain);m.gain.connect(master)}catch(e){}}})}

/* ---------- rush d'exemple (dessiné, sans fichier) ---------- */
const demoEnv=s=>{const q=(s>5.5&&s<8.5)||(s>17&&s<20.5)||(s>26)?.08:1;return q*(.45+.4*Math.abs(Math.sin(s*2.1))*(.6+.4*Math.sin(s*.7))+.15*Math.sin(s*13)**2)};
function demoDraw(g,s,w,h){const u=Math.min(w,h),pr=OD.PROD[0];g.fillStyle='#16171b';g.fillRect(0,0,w,h);
 g.strokeStyle='#22242a';g.lineWidth=u*.002;for(let x=0;x<w;x+=u*.06){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}
 const pw=Math.min(w*.86,u*1.05),ph=pw*.62,px=(w-pw)/2,py=(h-ph)/2;
 const gr=g.createLinearGradient(0,py,0,py+ph);gr.addColorStop(0,'#2b2d33');gr.addColorStop(1,'#1c1d21');g.fillStyle=gr;g.beginPath();g.roundRect(px,py,pw,ph,pw*.03);g.fill();g.strokeStyle='#3c3f46';g.lineWidth=u*.003;g.stroke();
 g.fillStyle='#e6e7e9';g.font=`900 ${pw*.075}px Montserrat, sans-serif`;g.textAlign='left';g.textBaseline='middle';g.fillText(pr.n,px+pw*.06,py+ph*.13);
 g.fillStyle=pr.c;g.beginPath();g.arc(px+pw*.92,py+ph*.13,pw*.015,0,7);g.fill();
 const e=demoEnv(s),ang=-2.3+Math.min(1,(s%30)/12)*3.2;
 [[.3,'DRIVE',ang],[.62,'MIX',-.6+.3*Math.sin(s*.4)]].forEach(([fx,lab,a])=>{const cx=px+pw*fx,cy=py+ph*.5,r=pw*.11;
  g.fillStyle='#121316';g.beginPath();g.arc(cx,cy,r*1.18,0,7);g.fill();const kg=g.createRadialGradient(cx-r*.3,cy-r*.4,r*.1,cx,cy,r);kg.addColorStop(0,'#5a5e66');kg.addColorStop(1,'#2a2c31');g.fillStyle=kg;g.beginPath();g.arc(cx,cy,r,0,7);g.fill();
  g.strokeStyle=pr.c;g.lineWidth=r*.12;g.lineCap='round';g.beginPath();g.arc(cx,cy,r*1.18,-2.3+Math.PI/2*0,a,false);g.stroke();
  g.strokeStyle='#fff';g.lineWidth=r*.08;g.beginPath();g.moveTo(cx+Math.cos(a)*r*.35,cy+Math.sin(a)*r*.35);g.lineTo(cx+Math.cos(a)*r*.85,cy+Math.sin(a)*r*.85);g.stroke();
  g.fillStyle='#9a9ca3';g.font=`700 ${pw*.03}px Inter, sans-serif`;g.textAlign='center';g.fillText(lab,cx,cy+r*1.55)});
 [0,1].forEach(k=>{const bx=px+pw*(.82+k*.05),by=py+ph*.28,bh=ph*.5,lv=clamp(e*(k?.92:1)+.05*Math.sin(s*20+k),0,1);g.fillStyle='#0f1012';g.fillRect(bx,by,pw*.03,bh);const lg=g.createLinearGradient(0,by+bh,0,by);lg.addColorStop(0,'#2fbf71');lg.addColorStop(.7,'#f2c94c');lg.addColorStop(1,'#e0232e');g.fillStyle=lg;g.fillRect(bx,by+bh*(1-lv),pw*.03,bh*lv)});
 g.strokeStyle='#7d93ff';g.lineWidth=u*.003;g.beginPath();for(let i=0;i<=120;i++){const xx=px+pw*.06+i/120*pw*.88,tt=s-2+i/60,a=demoEnv(tt)*Math.sin(tt*90)*Math.sin(tt*7.3);g.lineTo(xx,py+ph*.86+a*ph*.07)}g.stroke()}
function addDemo(){const m={id:'demo',name:`Rush ${OD.PROD[0].n} (exemple)`,type:'video',demo:true,dur:30,url:null};m.peaks=new Float32Array(30*50).map((_,i)=>demoEnv(i/50)*(.7+.3*Math.random()));
 m.thumbs=[];const tc=document.createElement('canvas');tc.width=96;tc.height=54;const g=tc.getContext('2d');for(let s=0;s<30;s+=1){demoDraw(g,s,96,54);m.thumbs.push({t:s,u:tc.toDataURL('image/jpeg',.6)})}m.poster=m.thumbs[3].u;media.push(m);return m}

/* ---------- import ---------- */
function importFiles(files,where){[...files].forEach(f=>{const type=/^video/.test(f.type)?'video':/^image/.test(f.type)?'image':/^audio/.test(f.type)?'audio':null;
 if(!type){msg(`${f.name} : format non pris en charge.`);return}
 const m={id:'m'+uid++,name:f.name,type,url:URL.createObjectURL(f),dur:0,file:f,thumbs:[]};media.push(m);renderBin();
 const ready=()=>{renderBin();renderAiRush();if(where)place('m:'+m.id,where);else msg(`${f.name} importé. Glisse-le dans la timeline ou lance « Monter avec Claude ».`)};
 if(type==='image'){const im=new Image();im.onload=()=>{m.dur=5;m.poster=m.url;ready();frame()};im.src=m.url;m.el=im;return}
 const el=document.createElement(type);el.preload='auto';el.playsInline=true;el.src=m.url;m.el=el;
 el.addEventListener('loadedmetadata',()=>{m.dur=isFinite(el.duration)?el.duration:10;ready();if(type==='video')thumbs(m);peaks(m)},{once:true});
 el.addEventListener('error',()=>msg(`${f.name} : ce navigateur ne sait pas le lire.`));
 ['seeked','loadeddata'].forEach(ev=>el.addEventListener(ev,()=>{if(!playing)frame()}))})}
async function grab(m,times,hgt,asBlob){const v=document.createElement('video');v.muted=true;v.preload='auto';v.src=m.url;await new Promise(r=>{v.onloadeddata=r;v.onerror=r});
 const c=document.createElement('canvas');const ar=(v.videoWidth||16)/(v.videoHeight||9);c.height=hgt;c.width=Math.round(hgt*ar);const g=c.getContext('2d');const out=[];
 for(const s of times){await new Promise(r=>{const done=()=>{v.removeEventListener('seeked',done);r()};v.addEventListener('seeked',done);v.currentTime=Math.min(s,Math.max(0,m.dur-.05));setTimeout(done,1500)});
  g.drawImage(v,0,0,c.width,c.height);out.push(asBlob?await new Promise(r=>c.toBlob(r,'image/jpeg',.82)):c.toDataURL('image/jpeg',.6))}
 v.removeAttribute('src');v.load();return out}
async function thumbs(m){const step=Math.max(.5,m.dur/40),ts=[];for(let s=0;s<m.dur;s+=step)ts.push(s);const us=await grab(m,ts,54,false);m.thumbs=ts.map((s,i)=>({t:s,u:us[i]}));m.poster=(m.thumbs[Math.min(2,m.thumbs.length-1)]||{}).u;renderBin();renderClips()}
async function peaks(m){try{const ac=new OfflineAudioContext(1,44100,44100);const buf=await ac.decodeAudioData(await m.file.arrayBuffer());const d=buf.getChannelData(0),n=Math.ceil(buf.duration*50),bs=Math.floor(buf.sampleRate/50),p=new Float32Array(n);let mx=1e-6;
 for(let i=0;i<n;i++){let s=0;for(let j=i*bs;j<Math.min(d.length,(i+1)*bs);j+=4)s+=d[j]*d[j];p[i]=Math.sqrt(s/(bs/4));mx=Math.max(mx,p[i])}m.peaks=p.map(v=>v/mx);renderClips()}catch(e){m.peaks=null}}
const peakAt=(m,s)=>m.peaks?m.peaks[clamp(Math.floor(s*50),0,m.peaks.length-1)]||0:0;

/* ---------- niveau sonore au curseur (pour la 3D et les effets) ---------- */
function level(){let L=0;clips.forEach(c=>{if((c.tr==='v'||c.tr==='m')&&t>=c.s&&t<c.s+c.l){const m=c.m&&mBy(c.m);if(m&&m.peaks){let a=0;for(let k=-2;k<=2;k++)a+=peakAt(m,c.i+t-c.s+k/50);L=Math.max(L,a/5)}}});return clamp(L,0,1)}
const D3N={texte:'Texte 3D',carte:'Carte produit 3D',objet:'Objet 3D',particules:'Particules 3D'};
const FXN={glitch:'Glitch RVB',feedback:'Feedback',kaleido:'Kaléidoscope',liquide:'Liquide',pixels:'Pixels LED',grain:'Grain film'};
/* ---------- dessin ---------- */
function cover(src,w,h,sc,ox,oy,demo,srcT){if(demo){ctx.save();ctx.translate(w/2+ox,h/2+oy);ctx.scale(sc,sc);ctx.translate(-w/2,-h/2);demoDraw(ctx,srcT,w,h);ctx.restore();return true}
 const iw=src.videoWidth||src.naturalWidth,ih=src.videoHeight||src.naturalHeight;if(!iw)return false;const s=Math.max(w/iw,h/ih)*sc,dw=iw*s,dh=ih*s;ctx.drawImage(src,(w-dw)/2+ox,(h-dh)/2+oy,dw,dh);return true}
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]/g,'');
const easeBack=k=>{const c=1.7;return 1+(c+1)*(k-1)**3+c*(k-1)**2};
const easeOut=k=>1-(1-k)**3;
function rich(c,local){const w=W(),h=H(),u=U(),px=c.size/100*u*.1,acc=prod(c).c;const hl=new Set(String(c.hl||'').split(/\s+/).map(norm).filter(Boolean));
 ctx.font=`900 ${px}px Montserrat, Inter, sans-serif`;const words=String(c.txt||'').split(/\s+/).filter(Boolean),maxW=w*.84,sp=ctx.measureText(' ').width;const L=[[]];let lw=0;
 words.forEach(wd=>{const ww=ctx.measureText(wd).width;if(lw+ww>maxW&&L[L.length-1].length){L.push([]);lw=0}L[L.length-1].push({wd,ww});lw+=ww+sp});
 const lh=px*1.15;let a=1,sc=1,dy=0;const k=clamp(local/(c.anim==='pop'?.22:.3),0,1);
 if(c.anim==='pop'){sc=.7+.3*easeBack(k);a=clamp(local/.08,0,1)}else if(c.anim==='monte'){dy=(1-easeOut(k))*px*.8;a=easeOut(k)}else if(c.anim==='fondu')a=k;
 a*=clamp((c.l-local)/.12,0,1);const cy=h*c.y/100+dy;ctx.save();ctx.globalAlpha*=a;ctx.translate(w/2,cy);ctx.scale(sc,sc);ctx.textBaseline='middle';ctx.textAlign='left';
 L.forEach((ln,i)=>{const tw=ln.reduce((s,o)=>s+o.ww,0)+sp*(ln.length-1),yy=(i-(L.length-1)/2)*lh;let x=-tw/2;
  if(c.style==='encadre'){ctx.fillStyle='#fff';ctx.beginPath();ctx.roundRect(x-px*.3,yy-lh/2,tw+px*.6,lh,px*.18);ctx.fill()}
  ln.forEach(o=>{const on=hl.has(norm(o.wd));
   if(c.style==='encadre'){ctx.fillStyle=on?acc:'#111';ctx.fillText(o.wd,x,yy)}
   else{ctx.lineJoin='round';ctx.lineWidth=px*.18;ctx.strokeStyle='#000';ctx.strokeText(o.wd,x,yy);ctx.shadowColor='rgba(0,0,0,.35)';ctx.shadowBlur=px*.2;ctx.fillStyle=on?acc:(c.style==='accroche'?'#fff':'#fff');ctx.fillText(o.wd,x,yy);ctx.shadowBlur=0}
   x+=o.ww+sp})});ctx.restore()}
function badge(c,local){const u=U(),w=W(),h=H(),p=prod(c),px=u*.04,a=clamp(local/.25,0,1)*clamp((c.l-local)/.2,0,1);ctx.save();ctx.globalAlpha*=a;
 ctx.font=`800 ${px}px Montserrat, sans-serif`;const tw=ctx.measureText(c.txt||p.n).width,bh=px*1.9,bw=tw+bh*1.25,x=w*.06,y=h*(h>w?.075:.06);
 ctx.fillStyle='rgba(10,10,12,.62)';ctx.beginPath();ctx.roundRect(x,y,bw,bh,bh/2);ctx.fill();ctx.fillStyle=p.c;ctx.beginPath();ctx.arc(x+bh*.5,y+bh/2,bh*.18,0,7);ctx.fill();
 ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.textAlign='left';ctx.fillText(c.txt||p.n,x+bh*.85,y+bh/2+px*.04);ctx.restore()}
function cta(c,local){const u=U(),w=W(),h=H(),p=prod(c),k=easeOut(clamp(local/.35,0,1));ctx.save();
 const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,`rgba(0,0,0,${.35*k})`);g.addColorStop(1,`rgba(0,0,0,${.88*k})`);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 ctx.globalAlpha*=k;const cy=h*.5+(1-k)*u*.08;ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillStyle='#fff';ctx.font=`900 ${u*.17}px Montserrat, sans-serif`;ctx.fillText(p.n,w/2,cy-u*.06);
 ctx.fillStyle='rgba(255,255,255,.86)';ctx.font=`600 ${u*.045}px Inter, sans-serif`;ctx.fillText(p.d,w/2,cy+u*.07);
 ctx.font=`800 ${u*.05}px Montserrat, sans-serif`;const bw=ctx.measureText(c.txt).width+u*.14,bh=u*.11;ctx.fillStyle=p.c;ctx.beginPath();ctx.roundRect(w/2-bw/2,cy+u*.16,bw,bh,bh/2);ctx.fill();ctx.fillStyle='#fff';ctx.fillText(c.txt,w/2,cy+u*.16+bh/2+u*.004);ctx.restore()}
function frame(){const w=W(),h=H();ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
 const lv=level(),act=tr=>ON[tr]||tr==='m'||tr==='v'?clips.filter(c=>c.tr===tr&&t>=c.s&&t<c.s+c.l):[];
 if(!clips.length){ctx.fillStyle='#6b6e75';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`600 ${U()*.04}px Inter, sans-serif`;ctx.fillText('Importe une capture ou lance « Monter avec Claude »',w/2,h/2)}
 if(ON.v)act('v').forEach(c=>{const local=t-c.s,m=c.m&&mBy(c.m);let sc=c.scale/100;if(c.zoom==='punch')sc*=1+.12*(1-easeOut(clamp(local/.35,0,1)));if(c.zoom==='lent')sc*=1+.08*local/c.l;
  if(c.k==='gen'){if(FX)ctx.drawImage(FX.gen(c,local,prod(c),lv,w,h),0,0,w,h);else{ctx.fillStyle='#111';ctx.fillRect(0,0,w,h)}}
  else if(c.k==='color'){ctx.fillStyle=c.bg;ctx.fillRect(0,0,w,h)}else if(m&&!cover(m.el,w,h,sc,c.x/100*w,c.y/100*h,m.demo,c.i+local)){ctx.fillStyle='#111';ctx.fillRect(0,0,w,h)}});
 act('e').forEach(c=>{const local=t-c.s;if(c.k==='d3'){if(!FX)return;const im=FX.d3(c,local,prod(c),lv,w,h);ctx.save();ctx.globalAlpha=clamp(local/.12,0,1)*clamp((c.l-local)/.15,0,1);ctx.drawImage(im,0,0,w,h);ctx.restore()}else if(c.k==='badge')badge(c,local);else if(c.k==='cta')cta(c,local);else if(c.k==='overlay'||c.k==='image'){const m=mBy(c.m);if(!m||!m.el)return;const iw=m.el.naturalWidth||1,ih=m.el.naturalHeight||1,bw=w*c.size/100,bh=bw*ih/iw,k=easeBack(clamp(local/.25,0,1));
  const pos={'bas-droite':[w-bw-w*.05,h-bh-h*.12],'bas-gauche':[w*.05,h-bh-h*.12],'haut-droite':[w-bw-w*.05,h*.14],'centre':[(w-bw)/2,(h-bh)/2]}[c.pos||'bas-droite'];ctx.save();ctx.translate(pos[0]+bw/2,pos[1]+bh/2);ctx.scale(k,k);ctx.drawImage(m.el,-bw/2,-bh/2,bw,bh);ctx.restore()}});
 const fl=act('x');if(fl.length&&FX)ctx.drawImage(FX.post(cv,fl.map(c=>({fxk:c.fxk,amt:c.amt/100*clamp((t-c.s)/.08,0,1)*clamp((c.s+c.l-t)/.08,0,1)})),t,lv*(fl[0].react??60)/100),0,0,w,h);
 act('t').forEach(c=>rich(c,t-c.s));
 if(safeOn&&!exporting&&h>w){ctx.save();ctx.fillStyle='rgba(224,35,46,.16)';ctx.strokeStyle='rgba(255,255,255,.6)';ctx.setLineDash([14,10]);ctx.lineWidth=3;[[w*.86,h*.42,w*.14,h*.4],[0,h*.82,w,h*.18],[0,0,w,h*.065]].forEach(r=>{ctx.fillRect(...r);ctx.strokeRect(...r)});ctx.restore()}
 sync();$('tc').textContent=tcode(t);$('td').textContent=tcode(dur())}

/* ---------- lecture ---------- */
function sync(){const want=new Map();if(ON.v||ON.m)clips.forEach(c=>{const m=c.m&&mBy(c.m);if(m&&m.el&&m.type!=='image'&&t>=c.s&&t<c.s+c.l&&ON[c.tr])want.set(m.el,{t:c.i+t-c.s,vol:c.vol*(c.fade?clamp(Math.min(t-c.s,c.s+c.l-t)/c.fade,0,1):1),m})});
 media.forEach(m=>{if(!m.el||m.type==='image')return;const w=want.get(m.el),el=m.el;
  if(!w||!playing){if(!el.paused)el.pause();if(w&&!el.seeking&&Math.abs(el.currentTime-w.t)>.04)el.currentTime=w.t;return}
  if(m.gain)m.gain.gain.value=w.vol;else el.volume=clamp(w.vol,0,1);if(Math.abs(el.currentTime-w.t)>.25)el.currentTime=w.t;if(el.paused)el.play().catch(()=>{})})}
function setPlay(p){playing=p;$('play').innerHTML=icon(p?'pause':'play');$('play').setAttribute('aria-label',p?'Pause':'Lecture');if(p){audio();if(t>=dur()-.02&&!exporting)t=0;last=performance.now();requestAnimationFrame(tick)}else frame()}
function tick(now){if(!playing)return;t+=(now-last)/1000;last=now;const D=dur();if(t>=D){t=D;setPlay(false);if(exporting)exporting.rec.stop()}if(exporting)$('rendPc').textContent=Math.round(t/D*100)+' %';frame();ph();requestAnimationFrame(tick)}
function ph(){const x=t*pps;$('ph').style.left=x+'px';const s=$('tls');if(playing&&(x>s.scrollLeft+s.clientWidth-60||x<s.scrollLeft))s.scrollLeft=x-60}
const seek=v=>{t=clamp(v,0,Math.max(dur(),0));ph();if(!playing)frame()};

/* ---------- timeline ---------- */
function renderHeads(){$('ths').innerHTML='<div></div>'+TRACKS.map(T=>`<div class="h${T.t==='v'?64:T.t==='m'?44:40}"><span>${T.n}</span><button class="ib${ON[T.t]?'':' off'}" data-tk="${T.t}" aria-pressed="${!ON[T.t]}" aria-label="${T.ic==='eye'?'Masquer':'Couper le son'} : ${T.n}">${icon(T.ic)}</button></div>`).join('')}
$('ths').addEventListener('click',e=>{const b=e.target.closest('[data-tk]');if(!b)return;ON[b.dataset.tk]=!ON[b.dataset.tk];renderHeads();renderClips();frame()});
function strip(c,m,w){if(!m.thumbs||!m.thumbs.length)return '';const th=36,tw=Math.round(th*(m.demo||!m.el||!m.el.videoWidth?16/9:m.el.videoWidth/m.el.videoHeight)),n=Math.min(80,Math.ceil(w/tw));let h='';
 for(let k=0;k<n;k++){const s=c.i+(k*tw)/pps;let best=m.thumbs[0];for(const o of m.thumbs){if(o.t<=s)best=o;else break}h+=`<img src="${best.u}" style="width:${tw}px" alt="">`}return `<div class="fs">${h}</div>`}
function wave(c,m,w,hh){if(!m.peaks)return '';let d='';const st=Math.max(2,Math.ceil(w/900));for(let x=0;x<w;x+=st){const a=Math.max(.04,peakAt(m,c.i+x/pps))*hh*.48;d+=`M${x} ${hh/2-a}V${hh/2+a}`}return `<svg class="wf" viewBox="0 0 ${Math.max(1,w)} ${hh}" preserveAspectRatio="none"><path d="${d}" stroke="rgba(255,255,255,.55)" stroke-width="${st*.6}"/></svg>`}
function renderClips(){document.querySelectorAll('.trk').forEach(tr=>{tr.style.setProperty('--pps',pps);tr.classList.toggle('off',!ON[tr.dataset.t]);tr.innerHTML=clips.filter(c=>c.tr===tr.dataset.t).map(c=>{const m=c.m&&mBy(c.m),w=Math.max(4,c.l*pps);
  const lab=c.k==='d3'?`${D3N[c.k3]}${c.k3==='texte'?' · '+(c.txt||prod(c).n):''}`:c.k==='fx'?`${FXN[c.fxk]} · ${c.amt} %`:c.k==='gen'?`Fond génératif · ${c.mode}`:m?m.name:c.k==='text'?c.txt:c.k==='badge'?(c.txt||prod(c).n):c.k==='cta'?`Écran final · ${prod(c).n}`:KN[c.k];
  const inner=(c.k==='video'&&m?strip(c,m,w)+wave(c,m,w,24):'')+(c.k==='audio'&&m?wave(c,m,w,30):'');
  return `<div class="cl ${CLS[c.k]}${c.id===selId?' sel':''}" data-id="${c.id}" style="left:${c.s*pps}px;width:${w}px">${inner}<span class="lb">${esc(lab)}</span><i class="hl"></i><i class="hr"></i></div>`}).join('')})}
function renderTL(){const D=Math.max(dur()+8,30),major=pps>=120?1:pps>=50?2:pps>=25?5:10;$('tli').style.width=D*pps+'px';let r='';
 for(let s=0;s<=D;s++){if(pps<25&&s%major)continue;r+=`<i style="left:${s*pps}px;height:${s%major?5:11}px"></i>`;if(s%major===0)r+=`<span style="left:${s*pps}px">${short(s)}</span>`}
 if(pps>=120)for(let s=0;s<D;s++)for(let f=5;f<FPS;f+=5)r+=`<i style="left:${(s+f/FPS)*pps}px;height:3px"></i>`;
 $('ruler').innerHTML=r;renderClips();ph()}
function renderAll(){renderTL();renderIns();frame();$('pName').value=name;$('edTitle').textContent=name!=='Montage sans titre'?`Montage : ${name}`:'Montage'}

const tli=$('tli');let drag=null;
const timeAt=e=>(e.clientX-tli.getBoundingClientRect().left)/pps;
function snapT(v,c){if(!snapOn)return fr(v);const ed=[0,t,...clips.filter(o=>o!==c).flatMap(o=>[o.s,o.s+o.l])];for(const x of ed)if(Math.abs(x-v)*pps<8)return x;return fr(v)}
tli.addEventListener('pointerdown',e=>{const el=e.target.closest('.cl');
 if(!el){selId=e.target.closest('.trk')?null:selId;drag={mode:'seek'};seek(timeAt(e));renderClips();renderIns();tli.setPointerCapture(e.pointerId);return}
 const c=cBy(el.dataset.id);
 if(tool==='blade'){splitAt(c,snapT(timeAt(e),null));return}
 selId=c.id;renderClips();renderIns();
 drag={mode:e.target.classList.contains('hl')?'l':e.target.classList.contains('hr')?'r':'m',c,x0:e.clientX,s0:c.s,l0:c.l,i0:c.i,moved:false};tli.setPointerCapture(e.pointerId);e.preventDefault()});
tli.addEventListener('pointermove',e=>{if(!drag)return;if(drag.mode==='seek'){seek(timeAt(e));return}
 const c=drag.c,dx=(e.clientX-drag.x0)/pps;if(!drag.moved){if(Math.abs(e.clientX-drag.x0)<3)return;snap();drag.moved=true}
 const m=c.m&&mBy(c.m),maxL=m&&m.type!=='image'?m.dur-c.i:1e9;
 if(drag.mode==='m'){let ns=Math.max(0,drag.s0+dx);const a=snapT(ns,c),b=snapT(ns+c.l,c)-c.l;ns=Math.abs(a-ns)<=Math.abs(b-ns)?a:b;c.s=Math.max(0,ns);
  const over=document.elementsFromPoint(e.clientX,e.clientY).find(x=>x.classList&&x.classList.contains('trk'));if(over&&KTR[c.k].includes(over.dataset.t))c.tr=over.dataset.t}
 if(drag.mode==='r')c.l=Math.max(1/FPS*3,Math.min(maxL,snapT(drag.s0+drag.l0+dx,c)-c.s));
 if(drag.mode==='l'){const minS=m&&m.type!=='image'?drag.s0-drag.i0:0;const ns=clamp(snapT(drag.s0+dx,c),Math.max(0,minS),drag.s0+drag.l0-.1);c.s=ns;c.l=drag.l0-(ns-drag.s0);if(m)c.i=drag.i0+(ns-drag.s0)}
 renderClips();if(!playing)frame()});
const endDrag=()=>{if(drag&&drag.moved){renderTL();renderIns();save()}drag=null};
tli.addEventListener('pointerup',endDrag);tli.addEventListener('pointercancel',endDrag);
tli.addEventListener('dragover',e=>{const tr=e.target.closest('.trk');if(!tr)return;e.preventDefault();document.querySelectorAll('.trk.over').forEach(x=>x.classList.remove('over'));tr.classList.add('over')});
tli.addEventListener('dragleave',e=>{const tr=e.target.closest('.trk');if(tr&&!tr.contains(e.relatedTarget))tr.classList.remove('over')});
tli.addEventListener('drop',e=>{const tr=e.target.closest('.trk');if(!tr)return;e.preventDefault();tr.classList.remove('over');const at=Math.max(0,snapT(timeAt(e),null));
 if(e.dataTransfer.files&&e.dataTransfer.files.length){importFiles(e.dataTransfer.files,{at,tr:tr.dataset.t});return}place(e.dataTransfer.getData('text/plain'),{at,tr:tr.dataset.t})});

const ELS=[
 {k:'d3',g:'3D',n:'Texte 3D',d:'Lettres en relief, entrée caméra',sw:'3D',c:'#7a3f78',p:{k3:'texte',txt:'',anim:'entree',scale:90,x:0,y:-18,tilt:0,react:40,l:2.5}},
 {k:'d3',n:'Carte produit 3D',d:'Le plugin sur une plaque qui flotte',sw:'3D',c:'#7a3f78',p:{k3:'carte',anim:'flottement',scale:90,x:0,y:0,tilt:0,react:30,l:3}},
 {k:'d3',n:'Objet 3D',d:'Nœud, tore, cristal ou sphère',sw:'3D',c:'#7a3f78',p:{k3:'objet',forme:'noeud',mat:'chrome',anim:'rotation',scale:70,x:0,y:0,tilt:0,react:60,l:3}},
 {k:'d3',n:'Particules 3D',d:'Tunnel d\'étoiles qui suit le son',sw:'3D',c:'#7a3f78',p:{k3:'particules',anim:'fixe',scale:100,x:0,y:0,tilt:0,react:70,l:4}},
 {k:'fx',g:'Effets',n:'Glitch RVB',d:'Décalage des couleurs, bandes',sw:'FX',c:'#1f6f73',p:{fxk:'glitch',amt:60,react:70,l:.5}},
 {k:'fx',n:'Feedback',d:'Traînées qui tournent',sw:'FX',c:'#1f6f73',p:{fxk:'feedback',amt:60,react:60,l:3}},
 {k:'fx',n:'Kaléidoscope',d:'Image en miroir tournant',sw:'FX',c:'#1f6f73',p:{fxk:'kaleido',amt:70,react:50,l:2}},
 {k:'fx',n:'Liquide',d:'L\'image ondule comme de l\'eau',sw:'FX',c:'#1f6f73',p:{fxk:'liquide',amt:50,react:60,l:2}},
 {k:'fx',n:'Pixels LED',d:'Écran de diodes',sw:'FX',c:'#1f6f73',p:{fxk:'pixels',amt:60,react:50,l:2}},
 {k:'fx',n:'Grain film',d:'Grain, vignette, lumière chaude',sw:'FX',c:'#1f6f73',p:{fxk:'grain',amt:35,react:40,l:5}},
 {k:'gen',n:'Fond génératif',d:'Plasma, ondes ou grille qui réagissent au son',sw:'≈',c:'#5b4a1f',p:{mode:'plasma',speed:1,react:60,l:3}},
 {k:'text',g:'Textes et habillage',n:'Accroche',d:'Gros texte des 2 premières secondes',sw:'Aa',c:'#6a45a3',p:{txt:'Écoute la différence',hl:'différence',style:'accroche',anim:'pop',size:95,y:22,l:2.5}},
 {k:'text',n:'Sous-titre',d:'Blanc contouré, mot fort coloré',sw:'Aa',c:'#6a45a3',p:{txt:'Le son avant',hl:'avant',style:'sous-titre',anim:'monte',size:70,y:72,l:2}},
 {k:'text',n:'Texte encadré',d:'Noir sur bandeau blanc',sw:'Aa',c:'#6a45a3',p:{txt:'Un seul bouton',hl:'seul',style:'encadre',anim:'pop',size:62,y:62,l:2}},
 {k:'badge',n:'Badge produit',d:'Nom du plugin en haut à gauche',sw:'●',c:'#9a5230',p:{txt:'',l:8}},
 {k:'cta',n:'Écran final',d:'Produit, accroche et « Lien en bio »',sw:'→',c:'#9a5230',p:{txt:'Lien en bio',l:3}},
 {k:'color',n:'Fond couleur',d:'Plan uni sur la piste vidéo',sw:'',c:'#4a4d54',p:{bg:'#101114',l:2}}];
$('els').innerHTML=ELS.map((x,i)=>`${x.g?`<div class="elg">${x.g}</div>`:''}<button class="el" draggable="true" data-d="e:${i}"><span class="sw" style="background:${x.c}">${x.sw}</span><span><b>${x.n}</b><small>${x.d}</small></span></button>`).join('');
$('els').addEventListener('click',e=>{const b=e.target.closest('[data-d]');if(b)place(b.dataset.d,{})});
$('els').addEventListener('dragstart',e=>{const b=e.target.closest('[data-d]');if(b)e.dataTransfer.setData('text/plain',b.dataset.d)});

function place(d,{at=t,tr=null}={}){const [ty,key]=String(d).split(':');let c;snap();
 if(ty==='m'){const m=mBy(key);if(!m)return;const ok=m.type==='image'?KTR.image:KTR[m.type],t2=ok.includes(tr)?tr:ok[0];
  c=add({k:m.type==='image'&&t2==='e'?'overlay':m.type,tr:t2,s:at,l:m.type==='image'?4:m.dur,m:m.id,size:30,pos:'bas-droite',vol:m.type==='audio'?.35:1,fade:m.type==='audio'?1:0})}
 else{const x=ELS[+key];const t2=KTR[x.k].includes(tr)?tr:KTR[x.k][0];c=add({k:x.k,tr:t2,s:at,p:$('aiProd').value||OD.PROD[0].id,...x.p});if(x.k==='badge')c.l=Math.max(3,dur()-at||8)}
 selId=c.id;renderAll();save()}

/* ---------- bibliothèque ---------- */
function renderBin(){$('bin').innerHTML=media.map(m=>`<div class="mc" draggable="true" data-d="m:${m.id}" title="${esc(m.name)}"><div class="th" style="${m.poster?`background-image:url(${m.poster})`:''}">${m.poster?'':icon(m.type==='audio'?'music':'film')}</div>${m.dur?`<span class="du">${short(m.dur)}</span>`:''}<button class="ad" data-add="m:${m.id}" aria-label="Ajouter ${esc(m.name)} au curseur">+</button><div class="nm">${esc(m.name)}</div></div>`).join('')}
$('bin').addEventListener('dragstart',e=>{const b=e.target.closest('[data-d]');if(b)e.dataTransfer.setData('text/plain',b.dataset.d)});
$('bin').addEventListener('click',e=>{const d=e.target.closest('[data-add]');if(d)place(d.dataset.add,{})});
$('bin').addEventListener('dblclick',e=>{const b=e.target.closest('[data-d]');if(b)place(b.dataset.d,{})});
$('file').addEventListener('change',e=>{importFiles(e.target.files);e.target.value=''});
const drop=$('drop');drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over')});drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');importFiles(e.dataTransfer.files)});
document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>tab(b.dataset.tab)));
function tab(id){document.querySelectorAll('.tabs button').forEach(x=>x.setAttribute('aria-selected',x.dataset.tab===id));document.querySelectorAll('.pane').forEach(p=>p.hidden=p.id!==id)}

/* ---------- inspecteur ---------- */
const rng=(f,lab,min,max,st,val,unit='')=>`<label class="f">${lab}<input type="range" data-f="${f}" min="${min}" max="${max}" step="${st}" value="${val}"><output>${val}${unit}</output></label>`;
const sel=(f,lab,opts,val)=>`<label class="f">${lab}<select data-f="${f}">${opts.map(([v,n])=>`<option value="${v}"${String(v)===String(val)?' selected':''}>${esc(n)}</option>`).join('')}</select><span></span></label>`;
const prodOpts=()=>OD.PROD.map(p=>[p.id,p.n]);
function renderIns(){const c=cBy(selId),I=$('ins');
 if(!c){const D=dur(),nv=clips.filter(x=>x.tr==='v').length,nt=clips.filter(x=>x.tr==='t').length;
  I.innerHTML=`<h3>Projet</h3><div class="sec"><b>Séquence</b><label class="f">Durée<span>${tcode(D)}</span><span></span></label><label class="f">Format<span>${ratio==='9:16'?'1080 × 1920, vertical':'1920 × 1080, horizontal'}</span><span></span></label><label class="f">Cadence<span>30 images/s</span><span></span></label><label class="f">Contenu<span>${nv} plans · ${nt} textes</span><span></span></label></div><div class="sec"><b>Conseil</b><span style="color:var(--mu)">${D>60?'Plus de 60 s : trop long pour un Short.':D&&D<8?'Moins de 8 s : ajoute un passage ou un écran final.':'Clique un clip dans la timeline pour le régler.'}</span></div>`;return}
 const sw={v:'#2b4f78',m:'#24604a',tx:'#6a45a3',ex:'#9a5230',co:'#4a4d54'}[CLS[c.k]],m=c.m&&mBy(c.m);let h=`<h3><span class="sw" style="background:${sw}"></span>${KN[c.k]}${m?' · '+esc(m.name):''}</h3>
 <div class="sec"><b>Temps</b><div class="f2"><label>Début (s)<input type="number" data-f="s" step="0.033" min="0" value="${(+c.s).toFixed(2)}"></label><label>Durée (s)<input type="number" data-f="l" step="0.033" min="0.1" value="${(+c.l).toFixed(2)}"></label></div></div>`;
 if(c.k==='video'||c.k==='image'&&c.tr==='v')h+=`<div class="sec"><b>Image</b>${sel('zoom','Mouvement',[['aucun','Aucun'],['punch','Zoom punch à l\'entrée'],['lent','Zoom lent']],c.zoom)}${rng('scale','Échelle',50,250,1,c.scale,' %')}${rng('x','Position X',-50,50,1,c.x,' %')}${rng('y','Position Y',-50,50,1,c.y,' %')}</div>`;
 if(c.k==='video'||c.k==='audio')h+=`<div class="sec"><b>Son</b>${rng('vol','Volume',0,1.5,.05,c.vol)}${c.k==='audio'?rng('fade','Fondu',0,4,.25,c.fade||0,' s'):''}</div>`;
 if(c.k==='text')h+=`<div class="sec"><b>Texte</b><textarea data-f="txt" rows="2" aria-label="Texte">${esc(c.txt)}</textarea><label class="f">Mot fort<input data-f="hl" value="${esc(c.hl||'')}"><span></span></label>${sel('style','Style',[['accroche','Accroche'],['sous-titre','Sous-titre'],['encadre','Encadré']],c.style)}${sel('anim','Entrée',[['pop','Pop'],['monte','Monte'],['fondu','Fondu'],['aucune','Aucune']],c.anim)}${rng('size','Taille',30,160,1,c.size)}${rng('y','Hauteur',8,92,1,c.y,' %')}${sel('p','Couleur',prodOpts(),c.p)}</div>`;
 if(c.k==='badge')h+=`<div class="sec"><b>Badge</b><label class="f">Texte<input data-f="txt" value="${esc(c.txt||'')}" placeholder="${esc(prod(c).n)}"><span></span></label>${sel('p','Produit',prodOpts(),c.p)}</div>`;
 if(c.k==='cta')h+=`<div class="sec"><b>Écran final</b><label class="f">Bouton<input data-f="txt" value="${esc(c.txt)}"><span></span></label>${sel('p','Produit',prodOpts(),c.p)}</div>`;
 if(c.k==='overlay')h+=`<div class="sec"><b>Incrustation</b>${sel('pos','Position',[['bas-droite','Bas droite'],['bas-gauche','Bas gauche'],['haut-droite','Haut droite'],['centre','Centre']],c.pos)}${rng('size','Taille',10,90,1,c.size,' %')}</div>`;
 if(c.k==='d3'){h+=`<div class="sec"><b>${D3N[c.k3]}</b>${c.k3==='texte'?`<label class="f">Texte<input data-f="txt" value="${esc(c.txt||'')}" placeholder="${esc(prod(c).n)}"><span></span></label>`:''}${c.k3==='objet'?sel('forme','Forme',[['noeud','Nœud'],['tore','Tore'],['cristal','Cristal'],['sphere','Sphère molle']],c.forme)+sel('mat','Matière',[['chrome','Chrome'],['couleur','Laqué couleur'],['fil','Fil de fer']],c.mat):''}${sel('p','Couleur',prodOpts(),c.p)}</div>
  <div class="sec"><b>Animation</b>${sel('anim','Mouvement',[['entree','Entrée caméra'],['flottement','Flottement'],['rotation','Rotation'],['orbite','Orbite'],['fixe','Fixe']],c.anim)}${rng('scale','Échelle',20,250,1,c.scale,' %')}${rng('x','Position X',-50,50,1,c.x,' %')}${rng('y','Position Y',-50,50,1,c.y,' %')}${rng('tilt','Inclinaison',-60,60,1,c.tilt,'°')}${rng('react','Réagit au son',0,100,1,c.react,' %')}</div>`}
 if(c.k==='fx')h+=`<div class="sec"><b>Effet</b>${sel('fxk','Type',Object.entries(FXN),c.fxk)}${rng('amt','Intensité',0,100,1,c.amt,' %')}${rng('react','Réagit au son',0,100,1,c.react,' %')}<span style="color:var(--mu)">S'applique à l'image et aux éléments ; les textes restent nets.</span></div>`;
 if(c.k==='gen')h+=`<div class="sec"><b>Fond génératif</b>${sel('mode','Motif',[['plasma','Plasma'],['ondes','Ondes'],['grille','Grille']],c.mode)}${rng('speed','Vitesse',.2,3,.1,c.speed,'×')}${rng('react','Réagit au son',0,100,1,c.react,' %')}${sel('p','Couleur',prodOpts(),c.p)}</div>`;
 if(c.k==='color')h+=`<div class="sec"><b>Couleur</b><label class="f">Fond<input type="color" data-f="bg" value="${c.bg}"><span></span></label></div>`;
 h+=`<div class="sec"><div class="f2"><button id="iDup">Dupliquer</button><button id="iDel">Supprimer</button></div></div>`;I.innerHTML=h}
$('ins').addEventListener('focusin',e=>{if(e.target.dataset.f)snap()});
$('ins').addEventListener('pointerdown',e=>{if(e.target.type==='range')snap()});
$('ins').addEventListener('input',e=>{const c=cBy(selId),k=e.target.dataset.f;if(!c||!k)return;let v=e.target.value;if(['s','l','scale','x','y','vol','size','fade','tilt','react','amt','speed'].includes(k))v=+v;if(k==='l')v=Math.max(.1,v);if(k==='s')v=Math.max(0,v);c[k]=v;
 const o=e.target.parentElement.querySelector('output');if(o)o.textContent=v+(o.textContent.match(/[ %s]+$/)||[''])[0];renderClips();if(!playing)frame();save()});
$('ins').addEventListener('change',e=>{if(['s','l','fxk','mode'].includes(e.target.dataset.f))renderAll()});
$('ins').addEventListener('click',e=>{if(e.target.id==='iDel')del(false);if(e.target.id==='iDup'){const c=cBy(selId);snap();const n=add({...c,s:c.s+c.l});selId=n.id;renderAll();save()}});

/* ---------- actions ---------- */
function splitAt(c,at){if(!c||at<=c.s+.05||at>=c.s+c.l-.05){msg('Place le curseur au milieu d\'un clip pour le couper.');return}snap();const n=add({...c,s:at,l:c.s+c.l-at,i:c.i+(at-c.s)});c.l=at-c.s;selId=n.id;renderAll();save()}
function split(){const c=cBy(selId);if(c&&t>c.s&&t<c.s+c.l)return splitAt(c,t);const cs=clips.filter(x=>t>x.s+.05&&t<x.s+x.l-.05);if(!cs.length){msg('Rien à couper sous le curseur.');return}snap();cs.forEach(x=>{const n=add({...x,s:t,l:x.s+x.l-t,i:x.i+(t-x.s)});x.l=t-x.s});undo.length>1&&undo.splice(-1,0);renderAll();save()}
function del(ripple){const c=cBy(selId);if(!c)return;snap();clips=clips.filter(x=>x!==c);if(ripple)clips.forEach(x=>{if(x.tr===c.tr&&x.s>=c.s+c.l-.001)x.s-=c.l});selId=null;renderAll();save();if(ripple)msg('Supprimé, le trou est refermé.')}
function hist(a,b){if(!a.length)return;b.push(JSON.stringify(clips));clips=JSON.parse(a.pop());if(!cBy(selId))selId=null;renderAll();save()}
$('bUndo').addEventListener('click',()=>hist(undo,redo));$('bRedo').addEventListener('click',()=>hist(redo,undo));
$('bSplit').addEventListener('click',split);$('bDel').addEventListener('click',()=>del(false));
$('play').addEventListener('click',()=>setPlay(!playing));
$('tStart').addEventListener('click',()=>seek(0));$('tEnd').addEventListener('click',()=>seek(dur()));
$('tPrev').addEventListener('click',()=>seek(t-1/FPS));$('tNext').addEventListener('click',()=>seek(t+1/FPS));
const setTool=v=>{tool=v;$('toolSel').setAttribute('aria-pressed',v==='sel');$('toolBlade').setAttribute('aria-pressed',v==='blade');tli.classList.toggle('blade',v==='blade')};
$('toolSel').addEventListener('click',()=>setTool('sel'));$('toolBlade').addEventListener('click',()=>setTool('blade'));
$('snapT').addEventListener('click',()=>{snapOn=!snapOn;$('snapT').setAttribute('aria-pressed',snapOn)});
$('safe').addEventListener('click',()=>{safeOn=!safeOn;$('safe').setAttribute('aria-pressed',safeOn);frame()});
const zoomTo=v=>{const s=$('tls'),anchor=t;pps=clamp(v,10,220);$('zoom').value=pps;renderTL();s.scrollLeft=anchor*pps-s.clientWidth/2};
$('zoom').addEventListener('input',e=>zoomTo(+e.target.value));$('zOut').addEventListener('click',()=>zoomTo(pps/1.4));$('zIn').addEventListener('click',()=>zoomTo(pps*1.4));
document.querySelectorAll('.nle .seg[aria-label=Format] button').forEach(b=>b.addEventListener('click',()=>{ratio=b.dataset.r;setRatio();save()}));
function setRatio(){document.querySelectorAll('.nle .seg[aria-label=Format] button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.r===ratio));if(ratio==='9:16'){cv.width=1080;cv.height=1920}else{cv.width=1920;cv.height=1080}renderIns();frame()}
$('pName').addEventListener('input',e=>{name=e.target.value||'Montage sans titre';save()});
$('pName').addEventListener('change',()=>renderAll());
let edActive=false;$('ed').addEventListener('pointerdown',()=>edActive=true);document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes($('ed')))edActive=false});
document.addEventListener('keydown',e=>{if(!edActive||exporting||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
 if(k===' '){e.preventDefault();setPlay(!playing)}else if(mod&&k==='z'){e.preventDefault();e.shiftKey?hist(redo,undo):hist(undo,redo)}else if(mod&&k==='y'){e.preventDefault();hist(redo,undo)}
 else if(mod)return;else if(k==='s')split();else if(k==='c')setTool('blade');else if(k==='v')setTool('sel');else if(k==='n')$('snapT').click();
 else if(k==='delete'||k==='backspace'){e.preventDefault();del(e.shiftKey)}else if(k==='arrowright'){e.preventDefault();seek(t+(e.shiftKey?1:1/FPS))}else if(k==='arrowleft'){e.preventDefault();seek(t-(e.shiftKey?1:1/FPS))}
 else if(k==='home')seek(0);else if(k==='end')seek(dur());else if(k==='+'||k==='=')zoomTo(pps*1.4);else if(k==='-')zoomTo(pps/1.4)});

if(!FX)msg('La 3D et les effets ont besoin de WebGL : ils ne s\'afficheront pas dans ce navigateur.');
/* ---------- export ---------- */
let downloads=null,sample=null,outBlob=null,outExt='webm';
if(window.claude&&window.claude.use){window.claude.use('downloads').then(d=>{downloads=d}).catch(()=>{});window.claude.use('sample').then(s=>{sample=s;aiLabel()}).catch(()=>{})}
$('bExport').addEventListener('click',()=>{if(!clips.length){msg('La timeline est vide.');return}if(clips.some(c=>c.m&&!mBy(c.m))){msg('Un clip pointe vers un fichier qui n\'est plus importé.');return}
 if(!window.MediaRecorder||!cv.captureStream){msg('Ce navigateur ne sait pas enregistrer la vidéo ; utilise Chrome ou Edge.');return}
 audio();const st=cv.captureStream(FPS);if(recDest)recDest.stream.getAudioTracks().forEach(a=>st.addTrack(a));
 const mime=['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))||'';outExt=/mp4/.test(mime)?'mp4':'webm';
 const rec=new MediaRecorder(st,{mimeType:mime||undefined,videoBitsPerSecond:ratio==='9:16'?9e6:10e6}),chunks=[];rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
 rec.onstop=()=>{const stopped=exporting&&exporting.cancel;exporting=null;$('rend').hidden=true;st.getTracks().forEach(x=>x.stop());if(stopped){msg('Rendu annulé.');return}
  outBlob=new Blob(chunks,{type:mime||'video/webm'});$('dlgV').src=URL.createObjectURL(outBlob);$('dlgT').textContent=`${outExt.toUpperCase()} · ${ratio==='9:16'?'1080 × 1920':'1920 × 1080'} · ${tcode(dur())} · ${(outBlob.size/1048576).toFixed(1).replace('.',',')} Mo${downloads?'':' · l\'enregistrement de fichier n\'est pas disponible dans cette vue'}`;$('dlgSave').hidden=!downloads;$('dlg').hidden=false;frame()};
 selId=null;renderClips();exporting={rec};$('rend').hidden=false;$('rendPc').textContent='0 %';t=0;frame();rec.start(250);setPlay(true)});
$('rendStop').addEventListener('click',()=>{if(!exporting)return;exporting.cancel=true;setPlay(false);exporting.rec.stop()});
$('dlgClose').addEventListener('click',()=>$('dlg').hidden=true);
$('dlgSave').addEventListener('click',async()=>{if(!downloads||!outBlob)return;try{await downloads.save({filename:`${name.replace(/[\\/:*?"<>|]+/g,'').slice(0,80)||'montage'}.${outExt}`,data:outBlob});$('dlgT').textContent='Fichier enregistré.'}catch(err){$('dlgT').textContent=err&&err.code==='declined'?'Enregistrement refusé.':'Impossible d\'enregistrer ici ('+(err&&err.code||'erreur')+').'}});
$('dlgAdd').addEventListener('click',()=>{const where=OD.attach(name,slotIx);slotIx=null;$('dlgT').textContent=where?`Ajouté à la conduite : ${where}.`:'Plus de créneau libre cette semaine.'});

/* ---------- monteur Claude ---------- */
const STYLE_DEF='Accroche en moins de 2 s sur le moment le plus fort du son. Coupes rapides (1 à 3 s) sur les passages où le plugin s\'entend le mieux, blancs supprimés. Zoom punch à chaque coupe importante. Sous-titres blancs très gras contourés de noir, un mot clé à la couleur du produit. Badge du plugin en haut à gauche pendant toute la vidéo. Écran final de 3 s avec le nom du produit et « Lien en bio ».';
$('aiStyle').value=OD.store.get('od-style',STYLE_DEF);$('aiStyle').addEventListener('change',e=>OD.store.set('od-style',e.target.value));
const aiLabel=()=>{$('aiGo').innerHTML=icon('spark')+(sample?'Monter la vidéo avec Claude':'Monter automatiquement');$('refBtn').hidden=!sample};aiLabel();
function fillAi(){const ms=OD.models(),v=$('aiTpl').value,p=$('aiProd').value;$('aiProd').innerHTML=OD.PROD.map(x=>`<option value="${x.id}">${esc(x.n)}</option>`).join('');$('aiTpl').innerHTML=ms.length?ms.map(m=>`<option value="${m.id}">${esc(OD.mName(m))}</option>`).join(''):'<option value="">Aucun modèle gagnant</option>';if(p)$('aiProd').value=p;if(v&&ms.some(m=>m.id===v))$('aiTpl').value=v}
function renderAiRush(){const vs=media.filter(m=>m.type==='video'||m.type==='audio'),prev=new Set([...document.querySelectorAll('#aiRush input:checked')].map(x=>x.value));
 $('aiRush').innerHTML=vs.length?vs.map(m=>`<label><input type="checkbox" value="${m.id}"${prev.size?(prev.has(m.id)?' checked':''):(m.type==='video'?' checked':'')}>${icon(m.type==='audio'?'music':'film')}<span>${esc(m.name)}${m.type==='audio'?' (musique)':''}</span></label>`).join(''):'<span style="color:var(--mu)">Importe d\'abord ta capture brute dans Médias.</span>'}
const steps=(list,on)=>{$('aiSt').innerHTML=`<ol>${list.map((s,i)=>`<li class="${i<on?'ok':i===on?'on':''}">${s}</li>`).join('')}</ol>`};
const envStr=m=>{if(!m.peaks&&!m.demo)return 'inconnue';let s='';for(let x=0;x<Math.min(m.dur,180);x+=.5){let a=0;for(let k=0;k<25;k++)a+=peakAt(m,x+k/50);s+=Math.min(9,Math.round(a/25*12))}return s};
async function framesOf(m,n){const ts=Array.from({length:n},(_,i)=>(i+.5)*m.dur/n);if(m.demo){const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');const out=[];for(const s of ts){demoDraw(g,s,640,360);out.push(await new Promise(r=>c.toBlob(r,'image/jpeg',.82)))}return{ts,blobs:out}}return{ts,blobs:await grab(m,ts,360,true)}}
$('aiOpen').addEventListener('click',()=>{tab('pAi');$('aiGo').focus()});
$('aiGo').addEventListener('click',async()=>{const ids=[...document.querySelectorAll('#aiRush input:checked')].map(x=>x.value),rush=ids.map(mBy).filter(m=>m&&m.type==='video'),music=ids.map(mBy).find(m=>m&&m.type==='audio');
 if(!rush.length){tab('pMedia');msg('Importe ta capture brute, puis relance le montage.');return}
 const p=OD.prodBy($('aiProd').value),ms=OD.models(),mo=ms.find(x=>x.id===$('aiTpl').value)||ms[0],D=+$('aiDur').value;
 const S=['Analyse des images','Analyse du son','Montage par Claude','Placement sur la timeline'];$('aiGo').disabled=true;
 try{let plan=null;
  if(sample){steps(S,0);const per=Math.max(3,Math.floor(12/rush.length)),imgs=[];for(const m of rush.slice(0,3)){const f=await framesOf(m,Math.min(per,Math.max(3,Math.ceil(m.dur/3))));imgs.push(...f.blobs);m._ts=f.ts}
   steps(S,1);let n=0;const desc=rush.slice(0,3).map(m=>`- id "${m.id}", fichier « ${m.name} », durée ${m.dur.toFixed(1)} s. Énergie sonore par demi-seconde (0 silence, 9 fort) : ${envStr(m)}. Images : ${m._ts.map(s=>`image ${++n} à ${s.toFixed(1)} s`).join(', ')}.`).join('\n');
   steps(S,2);const prompt=`Tu es le monteur vidéo d'un créateur qui vend ses plugins audio. Monte une publicité ${ratio==='9:16'?'verticale (TikTok / Shorts)':'horizontale (YouTube)'} d'environ ${D} secondes pour le plugin ${p.n} (« ${p.d} »).
Modèle gagnant à respecter : ${mo?`étapes ${OD.SCH[mo.s].map(x=>`${x[0]} (${x[1]} s)`).join(' → ')} ; direction artistique : ${OD.DA[mo.d].n} ; formule de titre : ${mo.form} ; exemple de titre : « ${OD.title(mo,p,0)} »`:'accroche, démo, résultat, appel à l\'action'}.
Style des pubs de la chaîne : ${$('aiStyle').value}
${$('aiNote').value.trim()?`Consigne du créateur : ${$('aiNote').value.trim()}\n`:''}Rushes (les images jointes sont dans l'ordre indiqué) :
${desc}
Règles : n'utilise que des intervalles qui existent (0 ≤ in < out ≤ durée du rush) ; garde les passages où le son est fort ou change, coupe les silences ; commence par le moment le plus accrocheur ; plans de 0,8 à 4 s ; durée totale des plans = durée visée ; les 3 dernières secondes portent l'écran final (élément "cta") par-dessus le dernier plan ; textes en français, 6 mots maximum, sans emoji, un mot fort par texte qui apparaît dans le texte ; les temps des textes et éléments sont ceux de la vidéo finale ; textes jamais superposés entre eux.
Habillage disponible, à doser avec goût (pas d'effet en continu sauf grain léger) : éléments 3D ("texte3d" avec "texte", "carte3d" qui montre le produit, "objet3d" avec "forme" noeud|tore|cristal|sphere, "particules") avec "anim" entree|flottement|rotation|orbite ; effets plein écran ("glitch" de 0,2 à 0,5 s sur les coupes fortes, "feedback", "kaleido", "liquide", "pixels", "grain") avec "intensite" de 0 à 100. Un élément 3D ne doit pas cacher le passage qui montre le plugin.
Réponds uniquement avec ce JSON : {"titre":"titre de la vidéo","plans":[{"rush":"id","in":0,"out":2.5,"zoom":"aucun|punch|lent"}],"textes":[{"debut":0,"fin":2,"texte":"…","mot_fort":"…","style":"accroche|sous-titre|encadre"}],"elements":[{"type":"badge|cta|texte3d|carte3d|objet3d|particules","debut":0,"fin":3,"texte":"…","forme":"noeud","anim":"entree"}],"effets":[{"type":"glitch|feedback|kaleido|liquide|pixels|grain","debut":0,"fin":0.3,"intensite":60}],"musique_volume":0.35,"explication":"2 phrases sur tes choix"}`;
   plan=await sample.json(prompt,{images:imgs,modelTier:'default'})}
  else{steps(S,1);plan=autoPlan(rush[0],p,mo,D)}
  steps(S,3);build(plan,rush,music,p,mo);steps(S,4);
  $('aiSt').insertAdjacentHTML('beforeend',`<p>${esc(plan.explication||'Montage placé. Ajuste librement dans la timeline.')}</p>`)}
 catch(err){$('aiSt').innerHTML=`<p>${err&&err.code==='not_granted'?'Claude n\'est pas autorisé ici : montage automatique à la place.':err&&err.code==='rate_limited'?'Trop de demandes, réessaie dans une minute.':'Claude n\'a pas pu monter cette fois : montage automatique à la place.'}</p>`;if(!(err&&err.code==='rate_limited')){try{build(autoPlan(rush[0],p,mo,D),rush,music,p,mo)}catch(e){}}}
 $('aiGo').disabled=false});
function autoPlan(m,p,mo,D){const n=Math.floor(m.dur*2),w=[];for(let i=0;i<n;i++){let a=0;for(let k=0;k<25;k++)a+=peakAt(m,i/2+k/50);w.push({i,a:m.peaks||m.demo?a:Math.random()})}
 const keep=new Set([...w].sort((x,y)=>y.a-x.a).slice(0,Math.ceil((D-0)*2)).map(o=>o.i));const segs=[];let cur=null;for(let i=0;i<n;i++){if(keep.has(i)){if(cur&&cur.out===i/2)cur.out=(i+1)/2;else{cur={in:i/2,out:(i+1)/2};segs.push(cur)}}}
 const seg=segs.filter(s=>s.out-s.in>=.9).flatMap(s=>{const r=[];for(let a=s.in;a<s.out-.4;a+=3)r.push({in:a,out:Math.min(s.out,a+3)});return r});
 const best=seg.reduce((b,s)=>{let a=0;for(let x=s.in;x<s.out;x+=.1)a+=peakAt(m,x);return a/(s.out-s.in)>b.a?{s,a:a/(s.out-s.in)}:b},{s:seg[0],a:-1}).s;
 const order=best?[best,...seg.filter(s=>s!==best)]:[{in:0,out:Math.min(m.dur,D)}];let tot=0;const plans=[];for(const s of order){if(tot>=D)break;const l=Math.min(s.out-s.in,D-tot);plans.push({rush:m.id,in:s.in,out:s.in+l,zoom:plans.length%2?'aucun':'punch'});tot+=l}
 const hook=mo?OD.title(mo,p,0):`${p.n} : écoute ça`;const tx=[{debut:0,fin:2.2,texte:hook.split(' ').slice(0,6).join(' '),mot_fort:p.n,style:'accroche'}],cap=['Sans le plugin',`Avec ${p.n}`,'Écoute la différence','Un seul réglage'];
 for(let s=2.6,k=0;s<tot-3.5;s+=3.2,k++)tx.push({debut:s,fin:Math.min(s+2.4,tot-3.2),texte:cap[k%cap.length],mot_fort:k%cap.length===1?p.n:cap[k%cap.length].split(' ').pop(),style:'sous-titre'});
 const cuts=[];let acc2=0;plans.slice(0,-1).forEach((x,i)=>{acc2+=x.out-x.in;if(i%2===0)cuts.push(acc2)});
 const fxs=[{type:'grain',debut:0,fin:tot,intensite:22},...cuts.map(c=>({type:'glitch',debut:Math.max(0,c-.12),fin:c+.18,intensite:65}))];
 return{titre:hook,plans,textes:tx,effets:fxs,elements:[{type:'texte3d',debut:2.3,fin:4.6,texte:p.n,anim:'entree'},{type:'particules',debut:Math.max(0,tot-3),fin:tot},{type:'badge',debut:0,fin:Math.max(0,tot-3)},{type:'cta',debut:Math.max(0,tot-3),fin:tot,texte:ratio==='9:16'?'Lien en bio':'Lien en description'}],musique_volume:.3,explication:'Montage fait sur place à partir du volume sonore : les passages les plus forts sont gardés, le plus fort en ouverture. Claude n\'était pas disponible dans cette vue.'}}
function build(plan,rush,music,p,mo){if(!plan||!Array.isArray(plan.plans))throw new Error('plan');snap();clips=[];let s=0;const num=(v,d=0)=>isFinite(+v)?+v:d;
 plan.plans.forEach(x=>{const m=rush.find(r=>r.id===x.rush)||rush[0];const a=clamp(num(x.in),0,m.dur-.1),b=clamp(num(x.out),a+.1,m.dur),l=fr(b-a);if(l<.1)return;add({k:'video',tr:'v',s:fr(s),l,i:a,m:m.id,zoom:['punch','lent'].includes(x.zoom)?x.zoom:'aucun'});s+=l});
 const T=s;(plan.textes||[]).forEach(x=>{const a=clamp(num(x.debut),0,T),b=clamp(num(x.fin,a+2),a+.3,T);if(b-a<.3||!x.texte)return;const st=['accroche','sous-titre','encadre'].includes(x.style)?x.style:'sous-titre';
  add({k:'text',tr:'t',s:fr(a),l:fr(b-a),txt:String(x.texte).slice(0,80),hl:String(x.mot_fort||'').slice(0,40),style:st,anim:st==='accroche'?'pop':st==='encadre'?'pop':'monte',size:st==='accroche'?95:st==='encadre'?62:70,y:st==='accroche'?22:st==='encadre'?62:72,p:p.id})});
 const els=plan.elements||[];if(!els.some(e=>e.type==='cta'))els.push({type:'cta',debut:Math.max(0,T-3),fin:T});if(!els.some(e=>e.type==='badge'))els.push({type:'badge',debut:0,fin:Math.max(0,T-3)});
 const D3K={texte3d:'texte',carte3d:'carte',objet3d:'objet',particules:'particules'};
 els.forEach(x=>{const k3=D3K[x.type];if(!k3)return;const a=clamp(num(x.debut),0,T),b=clamp(num(x.fin,a+2),a+.3,T);const an=['entree','flottement','rotation','orbite','fixe'].includes(x.anim)?x.anim:k3==='texte'?'entree':k3==='particules'?'fixe':'flottement';
  add({k:'d3',tr:'e',k3,s:fr(a),l:fr(b-a),txt:k3==='texte'?String(x.texte||'').slice(0,24):'',forme:['noeud','tore','cristal','sphere'].includes(x.forme)?x.forme:'noeud',mat:'chrome',anim:an,scale:k3==='texte'?90:k3==='objet'?70:90,x:0,y:k3==='texte'?-18:0,tilt:0,react:k3==='particules'?70:40,p:p.id})});
 (plan.effets||[]).forEach(x=>{if(!FXN[x.type])return;const a=clamp(num(x.debut),0,T),b=clamp(num(x.fin,a+.3),a+.1,T);add({k:'fx',tr:'x',fxk:x.type,s:fr(a),l:fr(b-a),amt:clamp(Math.round(num(x.intensite,60)),0,100),react:60})});
 els.forEach(x=>{if(!['badge','cta'].includes(x.type))return;const a=clamp(num(x.debut),0,T),b=clamp(num(x.fin,T),a+.3,T);add({k:x.type,tr:'e',s:fr(a),l:fr(b-a),txt:x.type==='cta'?String(x.texte||(ratio==='9:16'?'Lien en bio':'Lien en description')).slice(0,30):'',p:p.id})});
 if(music)add({k:'audio',tr:'m',s:0,l:Math.min(T,music.dur),m:music.id,vol:clamp(num(plan.musique_volume,.3),0,1),fade:1});
 name=String(plan.titre||name).slice(0,90);selId=null;t=0;renderAll();save();ph();msg(`${clips.filter(c=>c.tr==='v').length} plans, ${clips.filter(c=>c.tr==='t').length} textes, ${tcode(T)}. Lis-le, retouche, puis exporte.`)}
$('refBtn').addEventListener('click',()=>$('refFile').click());
$('refFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f||!sample)return;const m={id:'ref',name:f.name,url:URL.createObjectURL(f),dur:0};
 $('aiSt').textContent='Lecture de ta pub…';try{const v=document.createElement('video');v.src=m.url;await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r});m.dur=v.duration||15;const fr6=await framesOf(m,8);
  $('aiSt').textContent='Claude étudie le style…';const r=await sample(`Voici 8 images extraites dans l'ordre d'une publicité vidéo de ${m.dur.toFixed(0)} s pour un plugin audio. Décris son style de montage pour qu'un monteur le reproduise : rythme des coupes, accroche, typographie et couleur des sous-titres, position des textes, éléments graphiques, écran final. 5 phrases maximum, en français, sans titre ni liste.`,{images:fr6.blobs,modelTier:'default'});
  $('aiStyle').value=r.text.trim();OD.store.set('od-style',$('aiStyle').value);$('aiSt').textContent='Style appris : il servira aux prochains montages.'}catch(err){$('aiSt').textContent='Impossible d\'étudier cette vidéo ici.'}URL.revokeObjectURL(m.url)});

/* ---------- liens avec la conduite ---------- */
function loadTemplate(mid,pid,ttl,six){fillAi();if(pid)$('aiProd').value=pid;if(mid)$('aiTpl').value=mid;slotIx=six??null;if(ttl){name=ttl;$('pName').value=name;$('edTitle').textContent=`Montage : ${name}`}tab('pAi');
 msg(media.some(m=>m.type==='video'&&!m.demo)?'Coche ta capture et clique « Monter ».':`Importe la capture brute de ${OD.prodBy(pid).n}, puis clique « Monter ».`)}
window.ODM={loadTemplate,refresh(){fillAi();if(!playing)frame()}};

renderHeads();fillAi();$('play').innerHTML=icon('play');
const demo=addDemo();renderBin();renderAiRush();
const saved=OD.store.get('od-cut3',null);
if(saved&&saved.clips&&saved.clips.length){clips=saved.clips;name=saved.name||name;ratio=saved.ratio||ratio;uid=1+Math.max(0,...clips.map(c=>+String(c.id).slice(1)||0));setRatio();renderAll()}
else{setRatio();const mo=OD.models()[0];build(autoPlan(demo,OD.PROD[0],mo,22),[demo],null,OD.PROD[0],mo);undo=[];t=3.1;ph();frame()}
if(document.fonts)document.fonts.ready.then(()=>frame());
}

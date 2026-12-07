/* Omnis Diffusion — moteur 3D (calques façon After Effects) et effets génératifs (façon TouchDesigner, simplifiés).
   Tout est rendu dans un canvas WebGL hors écran puis composé dans l'image du montage : l'export vidéo les contient. */
window.FX=(()=>{
if(!window.THREE)return null;
const T=THREE;let R;
try{R=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})}catch(e){return null}
R.setPixelRatio(1);R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.15;R.setClearColor(0x000000,0);R.autoClear=true;
let W=0,H=0,RT=[],FB=[],fbT=-1;
const mkRT=()=>new T.WebGLRenderTarget(W,H,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,format:T.RGBAFormat,depthBuffer:false});
function size(w,h){if(w===W&&h===H)return;W=w;H=h;R.setSize(w,h,false);RT.forEach(r=>r.dispose());FB.forEach(r=>r.dispose());RT=[mkRT(),mkRT()];FB=[mkRT(),mkRT()];fbT=-1}

/* studio : carte d'environnement pour les reflets chromés */
const ec=document.createElement('canvas');ec.width=1024;ec.height=512;{const g=ec.getContext('2d'),gr=g.createLinearGradient(0,0,0,512);
 gr.addColorStop(0,'#d8dee5');gr.addColorStop(.42,'#59626d');gr.addColorStop(.5,'#f7f9fb');gr.addColorStop(.57,'#30353c');gr.addColorStop(1,'#0b0c0e');g.fillStyle=gr;g.fillRect(0,0,1024,512);
 g.fillStyle='#ffffff';[[110,110,170,70],[590,80,240,80],[880,170,80,150],[330,300,120,40]].forEach(r=>g.fillRect(...r))}
const et=new T.CanvasTexture(ec);et.mapping=T.EquirectangularReflectionMapping;et.encoding=T.sRGBEncoding;
const pm=new T.PMREMGenerator(R);const ENV=pm.fromEquirectangular(et).texture;pm.dispose();

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const eo=k=>1-(1-k)**3;
function textCanvas(txt){const c=document.createElement('canvas'),g=c.getContext('2d'),px=220,f=`900 ${px}px Montserrat, Inter, sans-serif`;g.font=f;
 c.width=Math.min(4096,Math.ceil(g.measureText(txt).width)+80);c.height=Math.round(px*1.3);g.font=f;g.textAlign='center';g.textBaseline='middle';g.fillStyle='#fff';g.fillText(txt,c.width/2,c.height*.53);return c}
function labelCanvas(P){const c=document.createElement('canvas');c.width=1200;c.height=750;const g=c.getContext('2d');
 const gr=g.createLinearGradient(0,0,1200,750);gr.addColorStop(0,'#272a31');gr.addColorStop(1,'#101114');g.fillStyle=gr;g.fillRect(0,0,1200,750);
 g.strokeStyle='rgba(255,255,255,.08)';g.lineWidth=2;for(let x=0;x<1200;x+=60){g.beginPath();g.moveTo(x,0);g.lineTo(x,750);g.stroke()}
 g.fillStyle=P.c;g.beginPath();g.arc(1080,120,26,0,7);g.fill();
 g.fillStyle='#fff';g.textBaseline='alphabetic';let px=260;g.font=`900 ${px}px Montserrat, sans-serif`;while(g.measureText(P.n).width>1000&&px>80){px-=10;g.font=`900 ${px}px Montserrat, sans-serif`}g.fillText(P.n,90,430);
 g.fillStyle='rgba(255,255,255,.72)';g.font='600 54px Inter, sans-serif';g.fillText(P.d,94,540);
 g.fillStyle=P.c;g.fillRect(94,600,180,10);return c}
function lights(sc,acc){sc.environment=ENV;sc.add(new T.AmbientLight(0xffffff,.3));const k=new T.DirectionalLight(0xffffff,1.5);k.position.set(-3,4,5);sc.add(k);
 const r=new T.PointLight(acc,3,30);r.position.set(3,-1.5,-2.5);sc.add(r);const f=new T.PointLight(0xffffff,.5,30);f.position.set(2,2,6);sc.add(f)}
const dot=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.35,'rgba(255,255,255,.6)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);return new T.CanvasTexture(c)})();

const cache=new Map();
function build(c,P){const acc=new T.Color(P.c),sc=new T.Scene(),root=new T.Group();sc.add(root);lights(sc,acc);let bw=2.4,upd=null;
 if(c.k3==='texte'){const tc=textCanvas(c.txt||P.n),tex=new T.CanvasTexture(tc);tex.encoding=T.sRGBEncoding;tex.anisotropy=4;const h=1,w=h*tc.width/tc.height,N=32,depth=.42;
  for(let i=N;i>=0;i--){const col=i===0?new T.Color(0xffffff):acc.clone().multiplyScalar(i===1?1.05:.95-.62*i/N);const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,alphaTest:.45,color:col,toneMapped:false}));m.position.z=-i*depth/N;root.add(m)}
  root.children.forEach(m=>m.position.z+=depth/2);bw=w}
 else if(c.k3==='carte'){const w=2.4,h=1.5,r=.18,s=new T.Shape();s.moveTo(-w/2+r,-h/2);s.lineTo(w/2-r,-h/2);s.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);s.lineTo(w/2,h/2-r);s.quadraticCurveTo(w/2,h/2,w/2-r,h/2);s.lineTo(-w/2+r,h/2);s.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);s.lineTo(-w/2,-h/2+r);s.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);
  const geo=new T.ExtrudeGeometry(s,{depth:.14,bevelEnabled:true,bevelThickness:.04,bevelSize:.04,bevelSegments:5,curveSegments:14});geo.translate(0,0,-.07);
  const tex=new T.CanvasTexture(labelCanvas(P));tex.encoding=T.sRGBEncoding;tex.anisotropy=4;tex.repeat.set(1/w,1/h);tex.offset.set(.5,.5);
  root.add(new T.Mesh(geo,[new T.MeshStandardMaterial({map:tex,metalness:.25,roughness:.32}),new T.MeshStandardMaterial({color:acc,metalness:1,roughness:.2})]));bw=w}
 else if(c.k3==='objet'){const geo=c.forme==='tore'?new T.TorusGeometry(1,.36,64,180):c.forme==='cristal'?new T.IcosahedronGeometry(1.15,0):c.forme==='sphere'?new T.SphereGeometry(1.1,96,64):new T.TorusKnotGeometry(.82,.27,260,36);
  const mat=c.mat==='couleur'?new T.MeshPhysicalMaterial({color:acc,metalness:.15,roughness:.25,clearcoat:1,clearcoatRoughness:.08}):c.mat==='fil'?new T.MeshBasicMaterial({color:acc,wireframe:true,toneMapped:false}):new T.MeshStandardMaterial({color:0xffffff,metalness:1,roughness:.07,flatShading:c.forme==='cristal'});
  const m=new T.Mesh(geo,mat);root.add(m);bw=2.6;
  if(c.forme==='sphere'){const base=geo.attributes.position.array.slice(0);upd=(l,L)=>{const p=geo.attributes.position.array;for(let i=0;i<p.length;i+=3){const x=base[i],y=base[i+1],z=base[i+2],n=1+.09*(1+L*2)*Math.sin(x*4+l*2.2)*Math.sin(y*4+l*1.7)*Math.sin(z*4+l*1.3);p[i]=x*n;p[i+1]=y*n;p[i+2]=z*n}geo.attributes.position.needsUpdate=true;geo.computeVertexNormals()}}}
 else{const N=2600,pos=new Float32Array(N*3),z0=new Float32Array(N);let s=7;const rnd=()=>(s=s*16807%2147483647)/2147483647;
  for(let i=0;i<N;i++){const a=rnd()*6.283,r=.35+rnd()*3.6;pos[i*3]=Math.cos(a)*r;pos[i*3+1]=Math.sin(a)*r;z0[i]=rnd()*45}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));
  const pts=new T.Points(geo,new T.PointsMaterial({size:.07,map:dot,color:acc.clone().lerp(new T.Color(0xffffff),.45),transparent:true,depthWrite:false,blending:T.AdditiveBlending,sizeAttenuation:true,toneMapped:false}));root.add(pts);bw=0;
  upd=(l,L,react)=>{for(let i=0;i<N;i++)pos[i*3+2]=((z0[i]+l*(9+react*6)+L*react*2.5)%45)-40;geo.attributes.position.needsUpdate=true;root.rotation.z=l*.12}}
 return{sc,root,bw,upd}}
const keyOf=(c,P)=>[c.k3,c.txt,P.n,P.d,P.c,c.forme,c.mat,document.fonts&&document.fonts.status].join('|');

function d3(c,l,P,L,w,h){size(w,h);let e=cache.get(c.id);const k=keyOf(c,P);
 if(!e||e.key!==k){if(e)e.sc.traverse(o=>{o.geometry&&o.geometry.dispose();[].concat(o.material||[]).forEach(m=>{m.map&&m.map!==dot&&m.map.dispose();m.dispose()})});e={...build(c,P),key:k};cache.set(c.id,e)}
 const cam=new T.PerspectiveCamera(35,w/h,.1,100);cam.position.set(0,0,7);
 const vh=2*7*Math.tan(17.5*Math.PI/180),vw=vh*w/h,react=(c.react||0)/100;
 let s=e.bw?Math.min(vw*.84,vh*.7)/e.bw:1;s*=(c.scale||100)/100*(1+.3*react*L);
 let rx=(c.tilt||0)*Math.PI/180,ry=0,pz=0,py=0;const len=c.l;
 if(c.anim==='entree'){const k=eo(clamp(l/.9,0,1));pz=-9*(1-k);ry=-1.3*(1-k)+.18*Math.sin(l*.9);rx+=.35*(1-k)}
 else if(c.anim==='rotation')ry=l*1.3;
 else if(c.anim==='flottement'){py=.07*Math.sin(l*2);ry=.38*Math.sin(l*.9);rx+=.12*Math.sin(l*1.3)}
 else if(c.anim==='orbite'){ry=l*.7;rx+=.3}
 if(c.k3==='objet'&&c.anim!=='fixe')rx+=l*.35;
 const out=clamp((len-l)/.3,0,1);s*=c.anim==='entree'?1:.85+.15*eo(clamp(l/.4,0,1));
 e.root.position.set((c.x||0)/100*vw,-(c.y||0)/100*vh+py,pz);e.root.rotation.set(rx,ry,e.root.rotation.z);e.root.scale.setScalar(s*(.6+.4*out));
 if(e.upd)e.upd(l,L,react);
 R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;R.setRenderTarget(null);R.setClearColor(0x000000,0);R.clear();R.render(e.sc,cam);return R.domElement}

/* ---------- effets plein écran ---------- */
const VS='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const HEAD=`varying vec2 vUv;uniform sampler2D tD;uniform sampler2D tP;uniform float uA,uT,uL,uM,uS;uniform vec2 uR;uniform vec3 uC;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}
`;
const FS={
copy:'void main(){gl_FragColor=vec4(texture2D(tD,vUv).rgb,1.);}',
glitch:`void main(){float a=uA*(.35+uL*1.3);float fr=floor(uT*14.);float band=floor(vUv.y*22.+hash(vec2(fr,1.))*9.);float r=hash(vec2(band,fr));vec2 uv=vUv;
 if(r>1.-a*.55)uv.x+=(hash(vec2(band,fr+3.))-.5)*a*.3;float sh=a*.014*(1.+r);
 vec3 c=vec3(texture2D(tD,uv+vec2(sh,0.)).r,texture2D(tD,uv).g,texture2D(tD,uv-vec2(sh,0.)).b);
 c+=(hash(vUv*uR+fr)-.5)*a*.16;c*=1.-a*.18*step(.5,fract(vUv.y*uR.y*.22));gl_FragColor=vec4(c,1.);}`,
feedback:`void main(){vec2 p=vUv-.5;float z=1.-.01*uA-.018*uL*uA;float an=.006*uA;p=mat2(cos(an),-sin(an),sin(an),cos(an))*p*z;
 vec3 prev=texture2D(tP,p+.5).rgb;vec3 cur=texture2D(tD,vUv).rgb;gl_FragColor=vec4(max(cur,prev*(.84+.13*uA)),1.);}`,
kaleido:`void main(){float ar=uR.x/uR.y;vec2 p=vUv-.5;p.x*=ar;float r=length(p)*(1.-uL*.12*uA);float an=atan(p.y,p.x)+uT*.25;float seg=6.2831853/(3.+floor(uA*7.));
 an=mod(an,seg);an=abs(an-seg*.5);vec2 q=vec2(cos(an),sin(an))*r;q.x/=ar;vec3 k=texture2D(tD,q+.5).rgb;gl_FragColor=vec4(mix(texture2D(tD,vUv).rgb,k,clamp(uA*1.6,0.,1.)),1.);}`,
liquide:`void main(){vec2 uv=vUv;float n=fbm(uv*3.5+vec2(0.,uT*.5)),m=fbm(uv*3.5+vec2(5.2,1.3)-uT*.45);uv+=(vec2(n,m)-.5)*uA*(.09+uL*.12);
 vec3 c=texture2D(tD,uv).rgb;gl_FragColor=vec4(c,1.);}`,
pixels:`void main(){float cells=mix(200.,26.,uA);vec2 g=vec2(cells,cells*uR.y/uR.x);vec2 id=(floor(vUv*g)+.5)/g;vec3 c=texture2D(tD,id).rgb;
 vec2 f=fract(vUv*g)-.5;float d=smoothstep(.5,.32,length(f));c=c*d*(1.35+uL*.8);gl_FragColor=vec4(mix(texture2D(tD,vUv).rgb,c,clamp(uA*1.8,0.,1.)),1.);}`,
grain:`void main(){vec3 c=texture2D(tD,vUv).rgb;float g=hash(vUv*uR*.5+fract(uT*7.))-.5;c+=g*.2*uA;float v=smoothstep(.95,.25,length((vUv-.5)*vec2(1.,uR.y/uR.x*.6)));c*=mix(1.,v,uA*.75);
 c+=uA*(.12+uL*.15)*vec3(1.,.42,.18)*smoothstep(.7,0.,length(vUv-vec2(.92+.06*sin(uT*.7),.12)));gl_FragColor=vec4(c,1.);}`,
gen:`void main(){vec2 p=(vUv-.5)*vec2(uR.x/uR.y,1.);float t=uT*uS;vec3 col;
 if(uM<.5){float n=fbm(p*2.2+vec2(t*.15,-t*.1));float m=fbm(p*3.+n*1.6+t*.2);col=mix(vec3(.025,.025,.035),uC,smoothstep(.32,.92,m));col+=pow(smoothstep(.55,1.,n),3.)*(.6+uL*.9);}
 else if(uM<1.5){float r=length(p);float w=pow(sin(r*38.-t*5.-uL*5.)*.5+.5,10.);col=vec3(.015)+uC*w*(1.25-r*1.4)+uC*.2*smoothstep(.55,0.,r)*(1.+uL*2.);}
 else{float hz=-.04;if(p.y<hz){float d=1./(hz-p.y);vec2 g=vec2(p.x*d*1.6,d+t*1.6);vec2 f=abs(fract(g)-.5)*2.;float l=max(smoothstep(.9,1.,f.x),smoothstep(.9,1.,f.y));col=uC*l*clamp((hz-p.y)*3.,0.,1.)*(1.2+uL)+vec3(.02,.01,.04);}
  else{col=mix(uC*.45,vec3(.015,.01,.04),smoothstep(0.,.55,p.y-hz));float sd=length(p-vec2(0.,.2));col=mix(col,mix(vec3(1.,.85,.55),uC,.25),smoothstep(.2+uL*.03,.19,sd)*step(0.,sin((p.y-.2)*90.)+.6-(.2-p.y)*4.));}}
 gl_FragColor=vec4(col,1.);}`};
const MAT={};
const mat=k=>MAT[k]||(MAT[k]=new T.ShaderMaterial({vertexShader:VS,fragmentShader:HEAD+FS[k],depthTest:false,depthWrite:false,uniforms:{tD:{value:null},tP:{value:null},uA:{value:0},uT:{value:0},uL:{value:0},uM:{value:0},uS:{value:1},uR:{value:new T.Vector2()},uC:{value:new T.Color()}}}));
const qs=new T.Scene(),qc=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;qs.add(quad);
let srcTex=null,srcCv=null;
function pass(k,u,target){const m=mat(k);Object.entries(u).forEach(([a,v])=>{if(a==='uR')m.uniforms.uR.value.set(W,H);else if(a==='uC')m.uniforms.uC.value.set(v);else m.uniforms[a].value=v});quad.material=m;R.setRenderTarget(target);R.render(qs,qc)}
function plain(){R.outputEncoding=T.LinearEncoding;R.toneMapping=T.NoToneMapping}
function post(cv,list,time,L){size(cv.width,cv.height);plain();if(srcCv!==cv){srcTex&&srcTex.dispose();srcTex=new T.CanvasTexture(cv);srcTex.minFilter=T.LinearFilter;srcTex.generateMipmaps=false;srcCv=cv}srcTex.needsUpdate=true;
 let inp=srcTex;list.forEach((f,i)=>{const u={tD:inp,uA:f.amt,uT:time,uL:L,uR:1};
  if(f.fxk==='feedback'){u.tP=(fbT<0||Math.abs(time-fbT)>.3)?inp:FB[0].texture;pass('feedback',u,FB[1]);FB.reverse();fbT=time;inp=FB[0].texture}
  else{pass(FS[f.fxk]?f.fxk:'copy',u,RT[i%2]);inp=RT[i%2].texture}});
 pass('copy',{tD:inp,uR:1},null);R.setRenderTarget(null);return R.domElement}
function gen(c,l,P,L,w,h){size(w,h);plain();pass('gen',{uT:l,uL:L*(c.react||0)/100,uM:c.mode==='ondes'?1:c.mode==='grille'?2:0,uS:c.speed||1,uC:P.c,uR:1},null);return R.domElement}
function forget(ids){for(const k of [...cache.keys()])if(!ids.has(k)){const e=cache.get(k);e.sc.traverse(o=>{o.geometry&&o.geometry.dispose()});cache.delete(k)}}
return{d3,post,gen,forget};
})();

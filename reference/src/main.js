import * as THREE from 'three';
import './style.css';

function main(){
'use strict';
const T=THREE, $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const INK='#1D2433';
const PAL=[['Butter','#F9E08B'],['Blossom','#F7B6C8'],['Mint','#A8E6C4'],['Lilac','#C9B8F0'],['Peach','#FBC49A'],['Sky','#A9D8F5']];
const TYPES=[{key:'well',q:'What went well?',c:'#1A7A42',d:'#125C31'},{key:'improve',q:'What could be improved?',c:'#C93F27',d:'#96301E'},{key:'ask',q:'What questions remain?',c:'#2459B8',d:'#1A4289'}];
const PHASES=[
 {name:'Set the context',mins:5,st:'fire',goal:'Walk to the campfire and toss a mood log on the fire'},
 {name:'Review previous actions',mins:5,st:'signs',goal:'Visit each signpost and close or carry the old action'},
 {name:'Gather reflections',mins:10,st:'meadow',goal:'Add cards at the three monoliths. They land face down'},
 {name:'Cluster and clarify',mins:10,st:'stack',goal:'Open the board at the stacking ground and sort cards into towers'},
 {name:'Vote and discuss',mins:20,st:'ridge',goal:'Drop your pebbles on the towers worth discussing. Park deep topics in the cave'},
 {name:'Agree actions',mins:10,st:'summit',goal:'Climb to the summit and plant one flag per action'}];
const ST={fire:{x:-55,z:55,r:10},signs:{x:-32,z:36,r:8},meadow:{x:-6,z:14,r:17},stack:{x:16,z:-8,r:10},ridge:{x:31,z:-26,r:11},summit:{x:46,z:-46,r:8}};
const SKY=['#F7CDB0','#F3E3BF','#AEDDF3','#B9E4F4','#F4DCA8','#F6BE92'];
const EXAMPLES=[['improve','Docs are out of date'],['ask','How do we handle dependencies on other teams?'],['well','The last release went smoothly'],['improve','Blocked waiting on reviews'],['well','Pairing worked well'],['ask','Who owns the on-call runbook?'],['improve','Too many interruptions mid-sprint'],['well','Stand-ups stayed focused']];

/* ---------- terrain ---------- */
function sm(a,b,x){x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x);}
function rawH(x,z){
  const r=Math.hypot(x,z), isl=1-sm(72,104,r);
  const n=Math.sin(x*.09+1.3)*Math.cos(z*.08)*1.6+Math.sin(x*.21+z*.17)*.7;
  const m=38*Math.exp(-((x-46)*(x-46)+(z+46)*(z+46))/1568);
  const m2=9*Math.exp(-((x+50)*(x+50)+(z+30)*(z+30))/500);
  return isl*(3.4+n+m+m2)-2.2;
}
const stH={}; for(const k in ST) stH[k]=rawH(ST[k].x,ST[k].z);
function H(x,z){
  let h=rawH(x,z);
  for(const k in ST){const s=ST[k], d=Math.hypot(x-s.x,z-s.z), w=1-sm(s.r*.65,s.r*1.5,d); if(w>0) h+=(stH[k]-h)*w;}
  return h;
}
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const R=rng(7);

/* ---------- renderer and scene ---------- */
const canvas=$('c'), app=$('app');
let renderer;
try{renderer=new T.WebGLRenderer({canvas,antialias:true});}catch(e){
  $('start').querySelector('.in').innerHTML='<p>This browser could not start WebGL, so the 3D island cannot render here. Try a desktop browser with hardware acceleration on.</p>';return;}
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFSoftShadowMap;
const scene=new T.Scene(); scene.background=new T.Color(SKY[0]); scene.fog=new T.Fog(SKY[0],90,330);
const camera=new T.PerspectiveCamera(55,1,.5,700);
const hemi=new T.HemisphereLight(0xffffff,0xd9d2cc,.5); scene.add(hemi);
const sun=new T.DirectionalLight(0xfff4e0,.42); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:1,far:260}); sun.shadow.bias=-.0006;
scene.add(sun,sun.target);
function resize(){const w=app.clientWidth||800,h=app.clientHeight||600;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
if(window.ResizeObserver) new ResizeObserver(resize).observe(app); else window.addEventListener('resize',resize); resize();

const toon=(c,o)=>new T.MeshToonMaterial(Object.assign({color:c},o||{}));
function mesh(geo,m,x,y,z,sh){const o=new T.Mesh(geo,m);o.position.set(x||0,y||0,z||0);if(sh!==false){o.castShadow=true;}o.receiveShadow=true;return o;}

(function buildTerrain(){
  let g=new T.PlaneGeometry(280,280,140,140); g.rotateX(-Math.PI/2);
  const p=g.attributes.position; for(let i=0;i<p.count;i++) p.setY(i,H(p.getX(i),p.getZ(i)));
  g=g.toNonIndexed(); g.computeVertexNormals();
  const P=g.attributes.position, N=g.attributes.normal, col=new Float32Array(P.count*3), c=new T.Color();
  for(let i=0;i<P.count;i+=3){
    const y=(P.getY(i)+P.getY(i+1)+P.getY(i+2))/3, ny=N.getY(i), x=P.getX(i), z=P.getZ(i);
    const k=Math.sin(x*.7)*Math.cos(z*.9);
    if(y<.9) c.set(y<-.4?'#E3D197':'#F3E2AE');
    else if(y>31) c.set('#FFFFFF');
    else if(ny<.74&&y>7) c.set(k>0?'#BDB0C8':'#B2A4BF');
    else if(y>19) c.set(k>0?'#BCE0A2':'#AFD896');
    else c.set(k>.3?'#A6DC8A':k>-.3?'#98D482':'#8BCB7B');
    for(let j=0;j<3;j++){col[(i+j)*3]=c.r;col[(i+j)*3+1]=c.g;col[(i+j)*3+2]=c.b;}
  }
  g.setAttribute('color',new T.BufferAttribute(col,3));
  const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1,metalness:0,emissive:0x222a1c})); m.receiveShadow=true; scene.add(m);
  const sea=new T.Mesh(new T.CircleGeometry(700,48),new T.MeshBasicMaterial({color:'#62C6DC',transparent:true,opacity:.86})); sea.rotation.x=-Math.PI/2; scene.add(sea);
})();

/* ---------- text textures ---------- */
function rr(x,X,Y,W,Hh,r){x.beginPath();x.moveTo(X+r,Y);x.arcTo(X+W,Y,X+W,Y+Hh,r);x.arcTo(X+W,Y+Hh,X,Y+Hh,r);x.arcTo(X,Y+Hh,X,Y,r);x.arcTo(X,Y,X+W,Y,r);x.closePath();}
function textCanvas(text,o){
  o=Object.assign({w:512,h:128,bg:'#FFFDF6',fg:INK,size:52,radius:null,border:true,pad:28,vy:.5},o||{});
  const c=document.createElement('canvas'); c.width=o.w; c.height=o.h; const x=c.getContext('2d');
  if(o.bg){x.fillStyle=o.bg; if(o.border){rr(x,5,5,o.w-10,o.h-10,o.radius==null?(o.h-10)/2:o.radius);x.fill();x.lineWidth=9;x.strokeStyle=INK;x.stroke();}else x.fillRect(0,0,o.w,o.h);}
  x.fillStyle=o.fg; x.font='600 '+o.size+'px Fredoka, "Trebuchet MS", sans-serif'; x.textAlign='center'; x.textBaseline='middle';
  const words=String(text).split(' '), lines=[]; let cur='';
  words.forEach(w=>{const t=cur?cur+' '+w:w; if(x.measureText(t).width>o.w-o.pad*2&&cur){lines.push(cur);cur=w;}else cur=t;}); lines.push(cur);
  const lh=o.size*1.12, y0=o.h*o.vy-(lines.length-1)*lh/2; lines.forEach((l,i)=>x.fillText(l,o.w/2,y0+i*lh));
  return c;
}
function label(text,sx,o){const s=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(textCanvas(text,o)),transparent:true}));const oo=o||{};s.scale.set(sx,sx*((oo.h||128)/(oo.w||512)),1);return s;}
function relabel(s,text,o){s.material.map.dispose();s.material.map=new T.CanvasTexture(textCanvas(text,o));}

/* ---------- house-head characters ---------- */
function makeChar(hex,name){
  const g=new T.Group(), col=new T.Color(hex), wall=col.clone().lerp(new T.Color('#ffffff'),.38), roof=col.clone().offsetHSL(0,-.06,-.14), inkM=toon(INK);
  const body=mesh(new T.SphereGeometry(.55,18,14),toon(col),0,1.0,0); body.scale.set(1,1.1,.85); g.add(body);
  const limb=(x,y,len,rad)=>{const p=new T.Group();p.position.set(x,y,0);p.add(mesh(new T.CylinderGeometry(rad,rad,len,8),inkM,0,-len/2,0));g.add(p);return p;};
  const legL=limb(-.24,.62,.5,.1), legR=limb(.24,.62,.5,.1);
  [legL,legR].forEach(l=>{const f=mesh(new T.SphereGeometry(.2,10,8),toon(roof),0,-.52,.08);f.scale.set(1,.6,1.4);l.add(f);});
  const armL=limb(-.56,1.25,.55,.085), armR=limb(.56,1.25,.55,.085); armL.rotation.z=-.35; armR.rotation.z=.35;
  [armL,armR].forEach(a=>a.add(mesh(new T.SphereGeometry(.13,8,8),toon(wall),0,-.58,0)));
  const head=new T.Group(); head.position.y=1.5; g.add(head);
  head.add(mesh(new T.BoxGeometry(1.55,1.1,1.3),toon(wall),0,.55,0));
  const rf=mesh(new T.ConeGeometry(1.3,.9,4),toon(roof),0,1.55,0); rf.rotation.y=Math.PI/4; rf.scale.z=.9; head.add(rf);
  head.add(mesh(new T.BoxGeometry(.24,.55,.24),toon(roof),.42,1.72,-.15));
  const pupils=[];
  [-.38,.38].forEach(x=>{
    head.add(mesh(new T.BoxGeometry(.42,.42,.05),inkM,x,.68,.655,false));
    head.add(mesh(new T.BoxGeometry(.33,.33,.05),new T.MeshBasicMaterial({color:'#FFFFFF'}),x,.68,.672,false));
    const p=mesh(new T.BoxGeometry(.15,.2,.05),new T.MeshBasicMaterial({color:INK}),x,.66,.69,false); head.add(p); pupils.push(p);
    const ch=mesh(new T.CircleGeometry(.1,14),new T.MeshBasicMaterial({color:'#F58FA8'}),x*1.5,.3,.656,false); head.add(ch);
  });
  head.add(mesh(new T.BoxGeometry(.26,.34,.05),toon(roof),0,.19,.66,false));
  const door=mesh(new T.CircleGeometry(.13,14),toon(roof),0,.36,.686,false); head.add(door);
  const tag=label(name,2.3,{size:60}); tag.position.y=4.0; g.add(tag);
  g.userData={legL,legR,armL,armR,head,body,pupils,tag,t:R()*10,blink:2+R()*3};
  scene.add(g); return g;
}
function animChar(g,dt,speed,raise){
  const u=g.userData; u.t+=dt*(4+speed*.9); const a=Math.min(1,speed/6), s=Math.sin(u.t)*.8*a;
  u.legL.rotation.x=s; u.legR.rotation.x=-s; u.armL.rotation.x=-s; u.armR.rotation.x=raise?-2.7:s;
  u.body.position.y=1.0+Math.abs(Math.cos(u.t))*.07*a; u.head.position.y=1.5+Math.abs(Math.cos(u.t))*.1*a+Math.sin(u.t*.25)*.02;
  u.head.rotation.z=Math.sin(u.t*.5)*.05*a;
  u.blink-=dt; const b=u.blink<.12?.15:1; u.pupils.forEach(p=>p.scale.y=b); if(u.blink<0) u.blink=2+Math.random()*4;
}

/* ---------- world props ---------- */
const interact=[], colliders=[];
const order=['fire','signs','meadow','stack','ridge','summit'];
const curve=new T.CatmullRomCurve3(order.map(k=>new T.Vector3(ST[k].x,0,ST[k].z)));
const trail=curve.getSpacedPoints(120);
(function stones(){
  const im=new T.InstancedMesh(new T.CylinderGeometry(.75,.85,.25,8),toon('#FFF6DA'),trail.length), d=new T.Object3D();
  trail.forEach((p,i)=>{const ox=(i%2?.5:-.5);d.position.set(p.x+ox,H(p.x+ox,p.z)+.08,p.z);d.rotation.y=i;d.scale.setScalar(.8+((i*37)%10)/25);d.updateMatrix();im.setMatrixAt(i,d.matrix);});
  im.receiveShadow=true; scene.add(im);
})();
function clearSpot(x,z,pad){
  for(const k in ST){if(Math.hypot(x-ST[k].x,z-ST[k].z)<ST[k].r*1.5+pad) return false;}
  for(let i=0;i<trail.length;i+=2){if(Math.hypot(x-trail[i].x,z-trail[i].z)<3.5+pad) return false;}
  return true;
}
(function trees(){
  const spots=[]; let guard=0;
  while(spots.length<90&&guard++<4000){const x=(R()-.5)*190,z=(R()-.5)*190,h=H(x,z); if(h>1.4&&h<24&&clearSpot(x,z,0)) spots.push([x,h,z]);}
  const tr=new T.InstancedMesh(new T.CylinderGeometry(.22,.34,2.4,6),toon('#8A5A3C'),spots.length);
  const cr=new T.InstancedMesh(new T.IcosahedronGeometry(1.7,1),toon('#ffffff'),spots.length), d=new T.Object3D(), c=new T.Color();
  const cols=['#5DB870','#6FC67C','#8FD487','#F4A9C0','#58B06E','#F7C6A0'];
  spots.forEach((s,i)=>{const k=.8+R()*.9;
    d.rotation.set(0,R()*6,0); d.scale.set(k,k,k); d.position.set(s[0],s[1]+1.1*k,s[2]); d.updateMatrix(); tr.setMatrixAt(i,d.matrix);
    d.scale.set(k,k*(1+R()*.5),k); d.position.set(s[0],s[1]+3.2*k,s[2]); d.updateMatrix(); cr.setMatrixAt(i,d.matrix); cr.setColorAt(i,c.set(cols[Math.floor(R()*cols.length)]));
    colliders.push({x:s[0],z:s[2],r:.6*k});});
  tr.castShadow=cr.castShadow=true; scene.add(tr,cr);
})();
(function bigBlocks(){
  const cols=['#F5B800','#EF6FA7','#3D7BE0','#E8553A','#35B89A','#8E5BD9','#FFFFFF'];
  let n=0,guard=0;
  while(n<18&&guard++<3000){
    const x=(R()-.5)*180,z=(R()-.5)*180,h=H(x,z); if(h<.2||h>26||!clearSpot(x,z,4)) continue;
    const s=3+R()*4.5, kind=Math.floor(R()*5), m=toon(cols[n%cols.length]); let o;
    if(kind===0) o=mesh(new T.BoxGeometry(s,s,s),m,x,h+s*.32,z);
    else if(kind===1) o=mesh(new T.CylinderGeometry(s*.5,s*.5,s*1.6,20),m,x,h+s*.6,z);
    else if(kind===2) o=mesh(new T.SphereGeometry(s*.6,20,16),m,x,h+s*.35,z);
    else if(kind===3){o=mesh(new T.TorusGeometry(s*.8,s*.22,12,24,Math.PI),m,x,h-.2,z);}
    else o=mesh(new T.BoxGeometry(s*.6,s*2.2,s*.6),m,x,h+s*.9,z);
    o.rotation.y=R()*6; if(kind===0||kind===4){o.rotation.z=(R()-.5)*.3;o.rotation.x=(R()-.5)*.2;}
    scene.add(o); if(kind!==3) colliders.push({x,z,r:s*.55}); n++;
  }
})();
const clouds=[];
for(let i=0;i<9;i++){const g=new T.Group(),m=new T.MeshBasicMaterial({color:'#FFFFFF',fog:false});
  for(let j=0;j<4;j++){const s=mesh(new T.SphereGeometry(5+R()*4,10,8),m,j*6-9,R()*2,R()*3,false);s.scale.y=.55;s.receiveShadow=false;g.add(s);}
  g.position.set((R()-.5)*420,62+R()*26,(R()-.5)*420);scene.add(g);clouds.push(g);}

const gy=k=>H(ST[k].x,ST[k].z);
/* campfire */
const fire={g:new T.Group(),flames:[],logs:0};
(function(){
  const s=ST.fire, g=fire.g; g.position.set(s.x,gy('fire'),s.z); scene.add(g);
  for(let i=0;i<5;i++){const a=i/5*6.283+.4, l=mesh(new T.CylinderGeometry(.45,.45,2.6,10),toon('#A07A5C'),Math.cos(a)*5.2,.5,Math.sin(a)*5.2); l.rotation.z=Math.PI/2; l.rotation.y=-a+Math.PI/2; g.add(l);}
  for(let i=0;i<8;i++){const a=i/8*6.283;g.add(mesh(new T.SphereGeometry(.45,8,6),toon('#C9C2CF'),Math.cos(a)*1.7,.2,Math.sin(a)*1.7));}
  [['#F2711C',1.1,2.6],['#F9A03F',.8,2.0],['#FFE08A',.5,1.4]].forEach(f=>{const m=mesh(new T.ConeGeometry(f[1],f[2],7),new T.MeshBasicMaterial({color:f[0]}),0,f[2]/2+.3,0,false);g.add(m);fire.flames.push(m);});
  fire.light=new T.PointLight(0xffa040,1.1,34); fire.light.position.y=3; g.add(fire.light);
  interact.push({x:s.x,z:s.z,r:5.5,text:()=>'Toss a mood log on the fire',fn:openMood});
  colliders.push({x:s.x,z:s.z,r:1.8});
})();
/* state */
const state={phase:0,remaining:300,started:false,revealed:false,showNames:false,pebbles:3,moods:[],cards:[],nextId:1,
  towers:[{name:'Tower 1'},{name:'Tower 2'},{name:'Tower 3'},{name:'Tower 4'}],votes:[0,0,0,0],
  prev:[{text:'Previous action 1',owner:'[Named owner]',due:'Next retro',status:'Open'},{text:'Previous action 2',owner:'[Named owner]',due:'[Date]',status:'Open'}],
  actions:[],nextFac:null,modal:false};
/* signposts */
const signs=[];
state.prev.forEach((p,i)=>{
  const s=ST.signs, x=s.x+(i?3.4:-3.4), z=s.z+(i?-1.5:1.5), g=new T.Group(); g.position.set(x,H(x,z),z); g.rotation.y=-.9;
  g.add(mesh(new T.CylinderGeometry(.18,.22,4.2,8),toon('#8A5A3C'),0,2.1,0));
  const bm=new T.MeshToonMaterial({map:new T.CanvasTexture(textCanvas(p.text,{w:512,h:256,size:40,radius:26}))});
  const b=mesh(new T.BoxGeometry(4.6,2.3,.25),[toon('#FFFDF6'),toon('#FFFDF6'),toon('#FFFDF6'),toon('#FFFDF6'),bm,bm],0,3.5,.2); g.add(b);
  scene.add(g); signs.push({g,b,fall:0});
  interact.push({x,z,r:4.5,text:()=>'Review: '+p.text,fn:()=>openSign(i)});
});
/* monoliths */
const MY=-.87;
function mw(lx,lz){const s=ST.meadow,c=Math.cos(MY),n=Math.sin(MY);return [s.x+lx*c+lz*n,s.z-lx*n+lz*c];}
const monoLocal=[[-10.5,-4.5],[0,-7.5],[10.5,-4.5]];
TYPES.forEach((t,i)=>{
  const [x,z]=mw(monoLocal[i][0],monoLocal[i][1]), hgt=16+i*2-(i===2?5:0), y=H(x,z);
  const face=new T.MeshToonMaterial({map:new T.CanvasTexture(textCanvas(t.q,{w:512,h:1024,bg:t.c,fg:'#FFFFFF',border:false,size:84,pad:44,vy:.2}))}), side=toon(t.d);
  const m=mesh(new T.BoxGeometry(7,hgt,3.6),[side,side,toon(t.c),side,face,face],x,y+hgt/2-.4,z); m.rotation.y=MY+(i-1)*-.25; m.rotation.z=(i-1)*.03; scene.add(m);
  colliders.push({x,z,r:3.3});
  const [ix,iz]=mw(monoLocal[i][0]*.8,monoLocal[i][1]+5);
  interact.push({x:ix,z:iz,r:6,text:()=>'Add a card to '+t.q,fn:()=>openComposer(i)});
});
/* stacking ground pads, towers */
const padOff=[[-6,1.5],[-2,-2.5],[2,1.5],[6,-2.5]], pads=[], towerLabels=[];
function towerPos(i){const k=state.phase>=4?'ridge':'stack', s=ST[k], x=s.x+padOff[i][0], z=s.z+padOff[i][1];return new T.Vector3(x,H(x,z),z);}
padOff.forEach((o,i)=>{const p=mesh(new T.CylinderGeometry(1.5,1.6,.2,20),toon('#FFF6DA'),0,0,0,false);scene.add(p);pads.push(p);
  const l=label('Tower '+(i+1),3.4,{size:50});l.visible=false;scene.add(l);towerLabels.push(l);
  interact.push({get x(){return pads[i].position.x;},get z(){return pads[i].position.z;},r:3.2,
    ok:()=>state.phase>=4&&cardsIn(i).length>0,text:()=>state.pebbles>0?'Drop a pebble on '+state.towers[i].name:'No pebbles left',fn:()=>vote(i)});});
interact.push({x:ST.stack.x,z:ST.stack.z+6,r:6,ok:()=>state.phase<4,text:()=>'Open the cluster board',fn:()=>toggleBoard(true)});
/* ridge amphitheatre, brazier, cave */
const brazier={flame:null};
(function(){
  const s=ST.ridge, y=gy('ridge');
  for(let i=0;i<7;i++){const a=Math.PI*.1+i/6*Math.PI*.9, x=s.x+Math.cos(a)*10.5, z=s.z-Math.sin(a)*10.5+3, b=mesh(new T.BoxGeometry(3.4,1,1.3),toon('#D8CCE0'),x,H(x,z)+.4,z); b.rotation.y=a+Math.PI/2; scene.add(b);}
  const bx=s.x, bz=s.z+8.5; scene.add(mesh(new T.CylinderGeometry(.9,.5,1.6,10),toon(INK),bx,H(bx,bz)+.8,bz));
  brazier.flame=mesh(new T.ConeGeometry(.75,2,7),new T.MeshBasicMaterial({color:'#F2711C'}),bx,H(bx,bz)+2.5,bz,false); scene.add(brazier.flame);
  const cx=s.x+13, cz=s.z+6, cy=H(cx,cz);
  const cave=mesh(new T.SphereGeometry(3.4,16,12),new T.MeshBasicMaterial({color:'#141826'}),cx,cy+.4,cz,false); cave.scale.set(1,1,.8); scene.add(cave);
  const arch=mesh(new T.TorusGeometry(3.6,.7,10,20,Math.PI),toon('#B2A4BF'),cx,cy+.2,cz); arch.rotation.y=.7; scene.add(arch);
  const cl=label('Parking cave',4.2,{size:54}); cl.position.set(cx,cy+6,cz); scene.add(cl);
  interact.push({x:cx-2.5,z:cz+2.5,r:5,text:()=>'Park a deep topic in the cave',fn:openPark});
  colliders.push({x:cx,z:cz,r:2.6});
})();
/* summit */
const flags=[];
(function(){
  const s=ST.summit, y=gy('summit');
  scene.add(mesh(new T.CylinderGeometry(.16,.2,9,8),toon(INK),s.x,y+4.5,s.z));
  const f=mesh(new T.BoxGeometry(3.4,2,.12),toon('#F5B800'),s.x+1.8,y+7.8,s.z); scene.add(f); flags.main=f;
  interact.push({x:s.x,z:s.z,r:5.5,text:()=>'Plant an action flag',fn:openFlag});
  colliders.push({x:s.x,z:s.z,r:.6});
})();
/* beacon for the current stop */
const beacon=mesh(new T.CylinderGeometry(2.2,2.2,60,20,1,true),new T.MeshBasicMaterial({color:'#FFE08A',transparent:true,opacity:.28,side:T.DoubleSide,depthWrite:false,fog:false}),0,0,0,false);
scene.add(beacon);

/* ---------- cards as blocks ---------- */
const blockGeo=new T.BoxGeometry(1.15,1.15,1.15), pebGeo=new T.SphereGeometry(.28,10,8), pebbleMeshes=[];
const cardsIn=i=>state.cards.filter(c=>c.tower===i);
function addCard(type,text,author,from){
  const ti=TYPES.findIndex(t=>t.key===type), c={id:state.nextId++,type,text,author,tower:null,target:new T.Vector3()};
  c.mesh=mesh(blockGeo,toon(TYPES[ti].c)); c.mesh.rotation.y=R()*.6; scene.add(c.mesh);
  if(from) c.mesh.position.set(from.x,from.y+3,from.z);
  state.cards.push(c); retarget(); if(!from) c.mesh.position.copy(c.target); updateHUD(); return c;
}
function retarget(){
  TYPES.forEach((t,ti)=>{state.cards.filter(c=>c.type===t.key&&c.tower===null).forEach((c,k)=>{
    const [x,z]=mw(monoLocal[ti][0]+((k%4)-1.5)*1.6,monoLocal[ti][1]+3.4+Math.floor(k/4)*1.6); c.target.set(x,H(x,z)+.58,z);});});
  for(let i=0;i<4;i++){const p=towerPos(i); pads[i].position.set(p.x,p.y+.1,p.z);
    const list=cardsIn(i); list.forEach((c,k)=>c.target.set(p.x,p.y+.68+k*1.17,p.z));
    towerLabels[i].visible=list.length>0; towerLabels[i].position.set(p.x,p.y+list.length*1.17+2.2,p.z);
    pebbleMeshes.filter(m=>m.userData.tower===i).forEach((m,k)=>m.position.set(p.x+Math.cos(k*2.1)*.35,p.y+.4+list.length*1.17+Math.floor(k/3)*.3,p.z+Math.sin(k*2.1)*.35));}
}
function towerLabel(i){relabel(towerLabels[i],state.towers[i].name+(state.votes[i]?'  ·  '+state.votes[i]:''),{size:50});}
function vote(i){
  if(state.pebbles<=0){toast('You have used all three pebbles');return;}
  state.pebbles--; state.votes[i]++; const m=mesh(pebGeo,toon('#C8CDD6')); m.userData.tower=i; scene.add(m); pebbleMeshes.push(m);
  towerLabel(i); retarget(); updateHUD(); toast('Pebble dropped on '+state.towers[i].name);
}

/* ---------- players ---------- */
let me=null; const npcs=[]; let pick=2;
const player={pos:new T.Vector3(ST.fire.x+7,0,ST.fire.z+8),vy:0,ground:true,yaw:-Math.PI/4,pitch:.38,dist:15,speed:0};
function spawnAll(name){
  me=makeChar(PAL[pick][1],name); me.userData.name=name;
  PAL.forEach((p,i)=>{if(i===pick) return; const g=makeChar(p[1],p[0]); const n={g,name:p[0],target:new T.Vector3(),wait:R()*3,pos:new T.Vector3(ST.fire.x+(R()-.5)*14,0,ST.fire.z+(R()-.5)*14),speed:0,cardT:6+R()*20,moodDone:false,hand:false};
    npcs.push(n); npcTarget(n);});
}
function npcTarget(n){const s=ST[PHASES[state.phase].st], a=R()*6.283, d=3.5+R()*(s.r*.9); n.target.set(s.x+Math.cos(a)*d,0,s.z+Math.sin(a)*d);}

/* ---------- input ---------- */
const keys={}; let stickX=0, stickY=0;
const typing=e=>/INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'){if(!$('board').hidden) toggleBoard(false); else if(state.modal) closeModal(); return;}
  if(e.code==='Tab'&&state.started&&!state.modal){e.preventDefault();toggleBoard();return;}
  if(typing(e)||state.modal||!$('board').hidden) return;
  keys[e.code]=true;
  if(e.code==='KeyE'){e.preventDefault();doInteract();}
  if(e.code==='Space'||e.code.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup',e=>{keys[e.code]=false;});
window.addEventListener('blur',()=>{for(const k in keys) keys[k]=false;});
let drag=null;
canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,id:e.pointerId};try{canvas.setPointerCapture(e.pointerId);}catch(_){}});
canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId) return; player.yaw-=(e.clientX-drag.x)*.006; player.pitch=Math.min(1.25,Math.max(.06,player.pitch+(e.clientY-drag.y)*.005)); drag.x=e.clientX; drag.y=e.clientY;});
const endDrag=e=>{if(drag&&drag.id===e.pointerId) drag=null;};
canvas.addEventListener('pointerup',endDrag); canvas.addEventListener('pointercancel',endDrag);
canvas.addEventListener('wheel',e=>{e.preventDefault();player.dist=Math.min(40,Math.max(6,player.dist+e.deltaY*.02));},{passive:false});
(function stick(){
  const s=$('stick'), nub=s.firstElementChild; let id=null;
  const set=e=>{const r=s.getBoundingClientRect(); let x=(e.clientX-r.left-r.width/2)/(r.width/2), y=(e.clientY-r.top-r.height/2)/(r.height/2); const l=Math.hypot(x,y); if(l>1){x/=l;y/=l;} stickX=x; stickY=-y; nub.style.transform='translate('+x*34+'px,'+y*34+'px)';};
  s.addEventListener('pointerdown',e=>{id=e.pointerId;try{s.setPointerCapture(id);}catch(_){}set(e);});
  s.addEventListener('pointermove',e=>{if(e.pointerId===id) set(e);});
  const up=e=>{if(e.pointerId===id){id=null;stickX=stickY=0;nub.style.transform='';}};
  s.addEventListener('pointerup',up); s.addEventListener('pointercancel',up);
})();

/* ---------- HUD ---------- */
let toastT=0;
function toast(m){$('toast').textContent=m;$('toast').style.opacity=1;toastT=3.2;}
function updateHUD(){
  $('phase').innerHTML=PHASES.map((p,i)=>i===state.phase?'<span class="dot now"><span>'+(i+1)+'</span><span>'+p.name+'</span></span>':'<span class="dot '+(i<state.phase?'done':'')+'">'+(i+1)+'</span>').join('');
  $('goal').textContent=PHASES[state.phase].goal;
  $('tof').textContent='of '+PHASES[state.phase].mins+' min';
  let h=''; for(let i=0;i<3;i++) h+='<span class="peb '+(i<state.pebbles?'':'used')+'"></span>';
  $('pebbles').innerHTML=h+'<span>'+(state.phase<4?'Pebbles unlock at stop 5':state.pebbles+' pebbles left')+'</span>';
  $('nextBtn').textContent=state.phase<5?'Next stop: '+PHASES[state.phase+1].name:'Retro complete'; $('nextBtn').disabled=state.phase>=5; $('prevBtn').disabled=state.phase===0;
  $('revealBtn').textContent=state.revealed?'Cards revealed':'Reveal cards'; $('revealBtn').disabled=state.revealed;
  if(me){const quiet=npcs.filter(n=>!state.cards.some(c=>c.author===n.name)).map(n=>n.name); const hands=npcs.filter(n=>n.hand).map(n=>n.name);
    $('voice').textContent='Voice balance: '+(quiet.length?'no card yet from '+quiet.join(', ')+'.':'everyone has added a card.')+(hands.length?' Hand up: '+hands.join(', ')+'.':'');}
}
function setPhase(i,quiet){
  state.phase=Math.max(0,Math.min(5,i)); state.remaining=PHASES[state.phase].mins*60;
  npcs.forEach(n=>{npcTarget(n);n.wait=R()*2;n.hand=false;}); if(state.phase===4&&npcs[1]) npcs[1].hand=true;
  retarget(); updateHUD(); if(!quiet) toast('Stop '+(state.phase+1)+': '+PHASES[state.phase].name);
}
function gather(){
  const s=ST[PHASES[state.phase].st]; player.pos.set(s.x-4,0,s.z+6); player.vy=0;
  npcs.forEach(n=>{npcTarget(n);n.pos.copy(n.target);}); toast('Everyone gathered at stop '+(state.phase+1));
}
$('nextBtn').onclick=()=>setPhase(state.phase+1); $('prevBtn').onclick=()=>setPhase(state.phase-1);
$('plusBtn').onclick=()=>{state.remaining+=120;toast('Added 2 minutes');};
$('revealBtn').onclick=()=>{state.revealed=true;state.cards.forEach(c=>c.mesh.userData.pop=1);updateHUD();toast('Cards revealed. Open the board to read them');};
$('gatherBtn').onclick=gather;
$('namesChk').onchange=e=>{state.showNames=e.target.checked;};
$('dockToggle').onclick=()=>{const b=$('dockBody');b.hidden=!b.hidden;$('dockToggle').textContent=b.hidden?'Show':'Hide';$('dockToggle').setAttribute('aria-expanded',String(!b.hidden));};
$('boardBtn').onclick=()=>toggleBoard(); $('boardClose').onclick=()=>toggleBoard(false); $('prompt').onclick=()=>doInteract();

/* ---------- modals ---------- */
function openModal(title,color,html){
  state.modal=true; for(const k in keys) keys[k]=false;
  $('modalPanel').innerHTML='<header style="background:'+color+'">'+esc(title)+'</header><div class="in">'+html+'</div>';
  $('modal').hidden=false; const f=$('modalPanel').querySelector('textarea,input,select,button'); if(f) f.focus();
}
function closeModal(){state.modal=false;$('modal').hidden=true;canvas.focus();}
$('modal').addEventListener('click',e=>{if(e.target.id==='modal'||e.target.dataset.close!==undefined) closeModal();});
const MOODS=[['Rough','#7C8FD9'],['Flat','#9AD0E8'],['Okay','#F5D76E'],['Good','#F5A65B'],['Great','#F2711C']];
function tossMood(v,from){
  state.moods.push(v); const l=mesh(new T.CylinderGeometry(.22,.22,1.5,8),toon(MOODS[v][1]),0,0,0); l.rotation.z=Math.PI/2; l.rotation.y=fire.logs*1.1;
  l.position.set(Math.cos(fire.logs*1.1)*.5,.35+Math.floor(fire.logs/4)*.3,Math.sin(fire.logs*1.1)*.5); fire.g.add(l); fire.logs++;
}
function openMood(){
  openModal('How did the last sprint feel?',INK,'<p>Pick a log and toss it on. The fire shows the team mood as one flame, so nobody is singled out. Be candid and kind.</p><div class="rowf">'+MOODS.map((m,i)=>'<button class="btn" type="button" data-mood="'+i+'" style="background:'+m[1]+'">'+m[0]+'</button>').join('')+'</div>');
  $('modalPanel').querySelectorAll('[data-mood]').forEach(b=>b.onclick=()=>{tossMood(+b.dataset.mood);closeModal();toast('Log tossed. The fire shifts with the team mood');});
}
function openSign(i){
  const p=state.prev[i];
  openModal('Previous action',INK,'<p style="font-size:17px;font-weight:600;color:var(--ink)">'+esc(p.text)+'</p><p>Owner: '+esc(p.owner)+'. Due: '+esc(p.due)+'. Status: '+esc(p.status)+'.</p><div class="rowf"><button class="btn dark" type="button" id="sDone">Done, knock it down</button><button class="btn" type="button" id="sCarry">Still relevant, carry it uphill</button></div>');
  $('sDone').onclick=()=>{p.status='Done';signs[i].fall=1;closeModal();toast('Action closed');};
  $('sCarry').onclick=()=>{p.status='Carried';if(!state.actions.some(a=>a.outcome===p.text)) plant({outcome:p.text,owner:p.owner,due:p.due,link:'',status:'In progress'});closeModal();toast('Carried forward. It is now a flag at the summit');};
}
function openComposer(ti){
  const t=TYPES[ti];
  openModal(t.q,t.c,'<div class="field"><label for="cardText">One thought per card</label><textarea id="cardText" rows="3" maxlength="140" placeholder="Type a reflection, then press Enter to drop it"></textarea></div><p>Lands face down at the monolith. Nobody reads it until the facilitator reveals the cards.</p><div class="rowf"><button class="btn dark" type="button" id="cDrop">Drop card (Enter)</button><button class="btn" type="button" data-close>Close (Esc)</button></div>');
  const drop=()=>{const v=$('cardText').value.trim(); if(!v) return; addCard(t.key,v,me.userData.name,player.pos); $('cardText').value=''; toast('Card dropped at '+t.q);};
  $('cDrop').onclick=drop; $('cardText').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();drop();}});
}
function openPark(){
  openModal('Park a topic in the cave',INK,'<div class="field"><label for="parkText">Topic too deep or too technical for today</label><input id="parkText" type="text" maxlength="100" placeholder="Name the topic"></div><p>It leaves the discussion now and comes back as a draft follow-up action at the summit.</p><div class="rowf"><button class="btn dark" type="button" id="pGo">Park it</button><button class="btn" type="button" data-close>Close</button></div>');
  $('pGo').onclick=()=>{const v=$('parkText').value.trim(); if(!v) return; plant({outcome:'Follow-up session: '+v,owner:'',due:'',link:'',status:'Draft'});closeModal();toast('Parked. A draft flag is waiting at the summit');};
}
function openFlag(){
  const names=[me.userData.name].concat(npcs.map(n=>n.name));
  openModal('Plant a flag',INK,'<div class="field"><label for="fOut">Clear outcome</label><textarea id="fOut" rows="2" maxlength="160" placeholder="What will be true when this is done?"></textarea></div><div class="rowf"><div class="field"><label for="fOwn">Owner (exactly one)</label><select id="fOwn"><option value="">Choose one person</option>'+names.map(n=>'<option>'+esc(n)+'</option>').join('')+'</select></div><div class="field"><label for="fDue">Due or review date</label><input id="fDue" type="text" maxlength="30" placeholder="Date or Next retro"></div></div><div class="rowf"><div class="field"><label for="fLink">Jira or Confluence link (optional)</label><input id="fLink" type="url" placeholder="Paste a link"></div><div class="field"><label for="fStat">Status</label><select id="fStat"><option>Not started</option><option>In progress</option></select></div></div><div class="err" id="fErr" role="alert"></div><div class="rowf"><button class="btn dark" type="button" id="fGo">Plant flag</button><button class="btn" type="button" data-close>Close</button></div>');
  $('fGo').onclick=()=>{const o=$('fOut').value.trim(), w=$('fOwn').value, d=$('fDue').value.trim();
    if(!o||!w||!d){$('fErr').textContent='A flag needs '+[!o&&'an outcome',!w&&'one owner',!d&&'a date'].filter(Boolean).join(', ')+' before it can be planted.';return;}
    plant({outcome:o,owner:w,due:d,link:$('fLink').value.trim(),status:$('fStat').value});closeModal();toast('Flag planted. '+w+' owns it');};
}
function plant(a){
  state.actions.push(a); const n=state.actions.length-1, s=ST.summit, ang=n*.9+.6, x=s.x+Math.cos(ang)*4.6, z=s.z+Math.sin(ang)*4.6, y=H(x,z);
  const col=a.status==='Draft'?'#B8BEC9':['#E8553A','#3D7BE0','#35B89A','#EF6FA7','#8E5BD9'][n%5];
  const g=new T.Group(); g.position.set(x,y,z); g.add(mesh(new T.CylinderGeometry(.08,.1,4,6),toon(INK),0,2,0)); g.add(mesh(new T.BoxGeometry(1.7,1,.08),toon(col),.9,3.4,0));
  const l=label(a.owner||'Needs owner',2.6,{size:54}); l.position.y=4.8; g.add(l); scene.add(g); flags.push(g);
}

/* ---------- board mode ---------- */
function toggleBoard(force){
  const open=force===undefined?$('board').hidden:force; if(!state.started) return;
  if(open){for(const k in keys) keys[k]=false; renderBoard();} $('board').hidden=!open; if(open) $('boardClose').focus();
}
function slackText(){
  let s='*Team retro actions*\n';
  if(!state.actions.length) s+='No actions agreed yet.\n';
  state.actions.forEach(a=>{s+='• '+a.outcome+' | Owner: '+(a.owner||'TBC')+' | Due/review: '+(a.due||'TBC')+' | Status: '+a.status+(a.link?' | '+a.link:'')+'\n';});
  s+='Next facilitator: '+(state.nextFac||'TBC'); return s;
}
function renderBoard(){
  const meName=me.userData.name; let h='<section><h3>Cards</h3><div class="cols">';
  TYPES.forEach(t=>{h+='<div class="col"><h4>'+t.q+'</h4>'; const list=state.cards.filter(c=>c.type===t.key);
    if(!list.length) h+='<p style="margin:0;color:var(--muted);font-size:13px">No cards yet. Add one at the monolith.</p>';
    list.forEach(c=>{const vis=state.revealed||c.author===meName, who=state.revealed&&state.showNames?c.author:(c.author===meName?'Yours':'Anonymous');
      h+='<div class="card '+t.key+(vis?'':' down')+'"><div class="ct">'+(vis?esc(c.text):'Face down until reveal')+'</div><div class="cm"><span>'+esc(who)+'</span><select data-card="'+c.id+'" aria-label="Tower for this card"><option value="">Unsorted</option>'+state.towers.map((w,i)=>'<option value="'+i+'"'+(c.tower===i?' selected':'')+'>'+esc(w.name)+'</option>').join('')+'</select></div></div>';});
    h+='</div>';});
  h+='</div></section><section><h3>Towers</h3><div class="cols">'+state.towers.map((w,i)=>'<div class="tw"><input id="tw'+i+'" data-tower="'+i+'" type="text" maxlength="24" value="'+esc(w.name)+'" aria-label="Tower '+(i+1)+' name"><span>'+cardsIn(i).length+' blocks, '+state.votes[i]+' pebbles</span></div>').join('')+'</div></section>';
  h+='<section><h3>Previous actions</h3><div class="tblwrap"><table><thead><tr><th>Action</th><th>Owner</th><th>Due/review</th><th>Status</th></tr></thead><tbody>'+state.prev.map(p=>'<tr><td>'+esc(p.text)+'</td><td>'+esc(p.owner)+'</td><td>'+esc(p.due)+'</td><td><span class="pill">'+esc(p.status)+'</span></td></tr>').join('')+'</tbody></table></div></section>';
  h+='<section><h3>Actions agreed</h3><div class="tblwrap"><table><thead><tr><th>Action</th><th>Owner</th><th>Due/review date</th><th>Link</th><th>Status</th></tr></thead><tbody>'+(state.actions.length?state.actions.map(a=>'<tr><td>'+esc(a.outcome)+'</td><td>'+esc(a.owner||'Needs owner')+'</td><td>'+esc(a.due||'Needs date')+'</td><td>'+esc(a.link||'None')+'</td><td><span class="pill">'+esc(a.status)+'</span></td></tr>').join(''):'<tr><td colspan="5" style="color:var(--muted)">No flags planted yet. Plant them at the summit.</td></tr>')+'</tbody></table></div></section>';
  h+='<section><h3>Wrap up</h3><div class="rowf" style="align-items:center"><button class="btn" type="button" id="spinBtn">Spin for next facilitator</button><span style="font-weight:700">'+(state.nextFac?'Next facilitator: '+esc(state.nextFac):'Not chosen yet')+'</span></div><div class="field" style="margin-top:12px"><label for="slackOut">Message for #team-channel</label><textarea id="slackOut" readonly>'+esc(slackText())+'</textarea></div><div class="rowf" style="margin-top:10px"><button class="btn dark" type="button" id="copyBtn">Copy message</button></div></section>';
  $('boardBody').innerHTML=h;
}
$('boardBody').addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.card){const c=state.cards.find(c=>c.id===+t.dataset.card); c.tower=t.value===''?null:+t.value; retarget(); renderBoard();}
  if(t.dataset.tower){const i=+t.dataset.tower; state.towers[i].name=t.value.trim()||'Tower '+(i+1); towerLabel(i); renderBoard();}
});
$('boardBody').addEventListener('click',e=>{
  if(e.target.id==='spinBtn'){const pool=npcs.map(n=>n.name); state.nextFac=pool[Math.floor(Math.random()*pool.length)]; renderBoard();}
  if(e.target.id==='copyBtn'){const ta=$('slackOut'), b=e.target, done=()=>{b.textContent='Copied';}, fb=()=>{ta.focus();ta.select();b.textContent='Selected, press Ctrl+C';};
    try{navigator.clipboard.writeText(ta.value).then(done,fb);}catch(_){fb();}}
});

/* ---------- interaction ---------- */
let near=null;
function findNear(){
  let best=null,bd=1e9; interact.forEach(it=>{if(it.ok&&!it.ok()) return; const d=Math.hypot(player.pos.x-it.x,player.pos.z-it.z); if(d<it.r&&d<bd){bd=d;best=it;}});
  if(best!==near){near=best;$('prompt').hidden=!near;} if(near) $('ptext').textContent=near.text();
}
function doInteract(){if(near&&state.started&&!state.modal&&$('board').hidden) near.fn();}

/* ---------- start ---------- */
PAL.forEach((p,i)=>{const b=document.createElement('button');b.type='button';b.className='sw';b.style.background=p[1];b.setAttribute('aria-label',p[0]);b.setAttribute('aria-pressed',String(i===pick));
  b.onclick=()=>{pick=i;[].forEach.call($('swatches').children,(c,j)=>c.setAttribute('aria-pressed',String(j===i)));};$('swatches').appendChild(b);});
function start(){
  if(state.started) return; const name=($('nameIn').value.trim()||'You').slice(0,14);
  spawnAll(name); state.started=true; $('start').hidden=true; $('hud').hidden=false;
  if(app.clientWidth<700){$('dockBody').hidden=true;$('dockToggle').textContent='Show';$('dockToggle').setAttribute('aria-expanded','false');}
  EXAMPLES.slice(0,4).forEach((e,i)=>addCard(e[0],e[1],npcs[i%npcs.length].name));
  setPhase(0,true); canvas.tabIndex=0; canvas.focus();
}
$('startBtn').onclick=start; $('nameIn').addEventListener('keydown',e=>{if(e.key==='Enter') start();});

/* ---------- loop ---------- */
const clock=new T.Clock(), tmp=new T.Vector3(), skyC=new T.Color(), camT=new T.Vector3();
let exIdx=4, time=0;
function collide(p,rad){colliders.forEach(c=>{const dx=p.x-c.x,dz=p.z-c.z,d=Math.hypot(dx,dz),m=c.r+rad; if(d<m&&d>1e-4){p.x=c.x+dx/d*m;p.z=c.z+dz/d*m;}});
  const r=Math.hypot(p.x,p.z); if(r>101){p.x*=101/r;p.z*=101/r;}}
function frame(){
  const dt=Math.min(.05,clock.getDelta()); time+=dt;
  skyC.set(SKY[state.phase]); scene.background.lerp(skyC,dt*1.2); scene.fog.color.copy(scene.background);
  const sa=.5+state.phase*.42, fx=state.started?player.pos.x:0, fz=state.started?player.pos.z:0;
  sun.position.set(fx+Math.cos(sa)*70,60+Math.sin(sa)*25,fz+60); sun.target.position.set(fx,0,fz);
  clouds.forEach((c,i)=>{c.position.x+=dt*(1.2+i*.15); if(c.position.x>230) c.position.x=-230;});
  const avg=state.moods.length?state.moods.reduce((a,b)=>a+b,0)/state.moods.length:2, fs=.7+avg*.22;
  fire.flames.forEach((f,i)=>{const k=fs*(1+Math.sin(time*9+i*2)*.12);f.scale.set(k,k*(1+Math.sin(time*13+i)*.1),k);}); fire.light.intensity=.8+avg*.25+Math.sin(time*11)*.1;
  const frac=Math.max(.15,state.remaining/(PHASES[state.phase].mins*60)); brazier.flame.scale.set(frac,frac*(1+Math.sin(time*10)*.1),frac);
  signs.forEach(s=>{if(s.fall>0&&s.g.rotation.x>-1.45) s.g.rotation.x-=dt*2.2;});
  const bs=ST[PHASES[state.phase].st]; beacon.position.set(bs.x,gy(PHASES[state.phase].st)+30,bs.z); beacon.material.opacity=.2+Math.sin(time*2)*.06;

  if(state.started){
    if(!state.modal&&$('board').hidden){
      let ix=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+stickX, iy=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)+stickY;
      const l=Math.hypot(ix,iy); if(l>1){ix/=l;iy/=l;}
      const sp=(keys.ShiftLeft||keys.ShiftRight?19:11), sy=Math.sin(player.yaw), cy=Math.cos(player.yaw);
      const vx=(-sy*iy+cy*ix)*sp, vz=(-cy*iy-sy*ix)*sp; player.speed=Math.hypot(vx,vz);
      player.pos.x+=vx*dt; player.pos.z+=vz*dt;
      if(player.speed>.2){const want=Math.atan2(vx,vz); let d=want-me.rotation.y; while(d>Math.PI)d-=6.283; while(d<-Math.PI)d+=6.283; me.rotation.y+=d*Math.min(1,dt*12);}
      if(keys.Space&&player.ground){player.vy=11;player.ground=false;}
    } else player.speed=0;
    collide(player.pos,.7);
    const g=Math.max(H(player.pos.x,player.pos.z),-.9); player.vy-=30*dt; player.pos.y+=player.vy*dt;
    if(player.pos.y<=g){player.pos.y=g;player.vy=0;player.ground=true;}
    me.position.copy(player.pos); animChar(me,dt,player.speed,false);
    npcs.forEach(n=>{
      const dx=n.target.x-n.pos.x, dz=n.target.z-n.pos.z, d=Math.hypot(dx,dz);
      if(d>.6){const s=Math.min(9,d*1.5+2); n.pos.x+=dx/d*s*dt; n.pos.z+=dz/d*s*dt; n.speed=s; n.g.rotation.y=Math.atan2(dx,dz);}
      else{n.speed=0; n.wait-=dt; if(n.wait<0){n.wait=2+R()*5;npcTarget(n);}
        if(state.phase===0&&!n.moodDone){n.moodDone=true;tossMood(1+Math.floor(R()*4));}
        if(state.phase===2){n.cardT-=dt; if(n.cardT<0&&exIdx<EXAMPLES.length){n.cardT=14+R()*20;const e=EXAMPLES[exIdx++];addCard(e[0],e[1],n.name,n.pos);}}}
      collide(n.pos,.7); n.pos.y=Math.max(H(n.pos.x,n.pos.z),-.9); n.g.position.copy(n.pos); animChar(n.g,dt,n.speed,n.hand&&n.speed===0);
    });
    state.cards.forEach(c=>{const m=c.mesh, d=m.position.distanceTo(c.target);
      if(d>.02){tmp.copy(c.target); tmp.y+=Math.min(d,14)*.9; m.position.lerp(tmp,1-Math.exp(-dt*4)); if(d<.15) m.position.copy(c.target);}
      if(m.userData.pop>0){m.userData.pop-=dt*2;const k=1+Math.sin(Math.max(0,m.userData.pop)*Math.PI)*.35;m.scale.setScalar(k);}});
    state.remaining-=dt; const r=Math.max(0,Math.ceil(state.remaining));
    $('tval').textContent=String(Math.floor(r/60)).padStart(2,'0')+':'+String(r%60).padStart(2,'0'); $('timer').classList.toggle('over',state.remaining<=0);
    findNear();
    if(toastT>0){toastT-=dt; if(toastT<=0) $('toast').style.opacity=0;}
    camT.set(player.pos.x,player.pos.y+2.6,player.pos.z);
    const cp=Math.cos(player.pitch); camera.position.set(camT.x+Math.sin(player.yaw)*cp*player.dist,camT.y+Math.sin(player.pitch)*player.dist,camT.z+Math.cos(player.yaw)*cp*player.dist);
    const ch=H(camera.position.x,camera.position.z)+1.2; if(camera.position.y<ch) camera.position.y=ch;
    camera.lookAt(camT);
  } else {
    const a=time*.06+2.4; camera.position.set(Math.cos(a)*150,62,Math.sin(a)*150); camera.lookAt(10,10,-8);
  }
  renderer.render(scene,camera);
  requestAnimationFrame(frame);
}
retarget(); updateHUD();
window.__retro={state,start,setPhase,player};
frame();
}
if(document.fonts&&document.fonts.load){Promise.race([document.fonts.load('600 48px Fredoka'),new Promise(function(r){setTimeout(r,1500);})]).then(main,main);} else main();

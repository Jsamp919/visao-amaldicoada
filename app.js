import OBR,{buildEffect,buildPath,Command} from "https://esm.sh/@owlbear-rodeo/sdk@3.1.0";
const NS="br.visao-amaldicoada",CFG=NS+"/visao",EN=NS+"/energia",HT=NS+"/calor",PV=NS+"/previa",SM="com.battle-system.smoke/";
const DEF={on:false,mode:"formas",range:6,eye:null,walls:true,block:false,black:true,face:0};

const DARK=`uniform vec2 c; uniform float r; uniform float outA; uniform float inA; uniform vec2 dir; uniform float cosH; uniform vec3 tint;
half4 main(float2 p){float2 v=p-c;float d=length(v);float cone=step(cosH,dot(v/max(d,0.001),dir));float ins=step(d,r)*cone;
float a=mix(outA,inA,ins);float rim=(1.0-smoothstep(0.0,r*0.012,abs(d-r)))*cone*0.25;
float3 col=tint*ins*a+float3(rim);return half4(half3(col),min(1.0,a+rim));}`;

// Chama em "cel shading": núcleo escuro, borda viva e serrilhada, 12 quadros/s
const AURA=`uniform vec2 size; uniform float time; uniform vec3 col; uniform float core; uniform float power; uniform float seed;
float h(float2 p){return fract(sin(dot(p,float2(12.9,78.2)))*4375.5);}
float n(float2 p){float2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
return mix(mix(h(i),h(i+float2(1,0)),f.x),mix(h(i+float2(0,1)),h(i+float2(1,1)),f.x),f.y);}
half4 main(float2 xy){float2 p=xy/size*2.0-1.0;
float t=floor(mod(time,600.0)*12.0)/12.0+seed;
float2 q=p*float2(5.0,3.5)+float2(sin(t*2.0+p.y*6.0)*0.3,t*(2.0+power*3.0));
float k=n(q)*0.65+n(q*2.3+float2(0,t*3.0))*0.35;
float d=length(p*float2(1.0,p.y<0.0?0.72:1.15))+max(0.0,-p.y-0.7)*0.9;
float edge=core+(0.98-core)*k*k*1.5;
if(d>min(edge,0.98)){float s=step(0.8,n(q*3.0+float2(7,t*4.0)))*step(d,edge+0.12)*step(d,0.98);return half4(half3(col)*s,s);}
float x=(edge-d)/max(edge,0.01);
float3 c=x<0.07?mix(col,float3(1),0.65):x<0.2?col:x<0.34?col*0.12:col*0.45;
float a=(x<0.34?0.95:0.55)*(0.65+0.35*power);return half4(half3(c*a),a);}`;

const rot=(x,y,deg)=>{const a=deg*Math.PI/180;return{x:x*Math.cos(a)-y*Math.sin(a),y:x*Math.sin(a)+y*Math.cos(a)}};
const rgb=h=>({x:parseInt(h.slice(1,3),16)/255,y:parseInt(h.slice(3,5),16)/255,z:parseInt(h.slice(5,7),16)/255});
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const hits=(a,b,[c,d])=>cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;

const N=72,cache=new Map();
function mask(url){
 if(!cache.has(url))cache.set(url,new Promise(res=>{
  const img=new Image();img.crossOrigin="anonymous";img.onerror=()=>res(null);
  img.onload=()=>{try{
   const c=document.createElement("canvas");c.width=c.height=N;
   const g=c.getContext("2d");g.drawImage(img,0,0,N,N);const d=g.getImageData(0,0,N,N).data;
   const on=(x,y)=>x>=0&&y>=0&&x<N&&y<N&&d[(y*N+x)*4+3]>60;
   const runs=test=>{const out=[];for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(test(x,y)){const s=x;while(x<N-1&&test(x+1,y))x++;out.push([s,y,x-s+1])}return out};
   res({fill:runs(on),edge:runs((x,y)=>on(x,y)&&[[2,0],[-2,0],[0,2],[0,-2]].some(([a,b])=>!on(x+a,y+b)))});
  }catch{res(null)}};
  img.src=url;}));
 return cache.get(url);
}
function geo(t,dpi){
 const k=dpi/t.grid.dpi,sx=k*t.scale.x,sy=k*t.scale.y,o=t.grid.offset;
 const at=(px,py)=>({x:(px-o.x)*sx,y:(py-o.y)*sy});
 const m=at(t.image.width/2,t.image.height/2),r=rot(m.x,m.y,t.rotation);
 return{at,c:{x:t.position.x+r.x,y:t.position.y+r.y},s:Math.max(t.image.width*Math.abs(sx),t.image.height*Math.abs(sy))};
}
function wallsOf(items){
 const out=[];
 for(const i of items){
  if(!i.metadata[SM+"isVisionLine"])continue;
  const pts=i.points??(i.startPosition?[i.startPosition,i.endPosition]:[]);
  const w=pts.map(p=>{const r=rot(p.x*i.scale.x,p.y*i.scale.y,i.rotation);return{x:i.position.x+r.x,y:i.position.y+r.y}});
  for(let j=1;j<w.length;j++){const s=[w[j-1],w[j]];s.blocking=i.metadata[SM+"blocking"]!==false;out.push(s)}
 }
 return out;
}
const base=(b,layer,z)=>b.layer(layer).zIndex(z).disableAutoZIndex(true).disableHit(true).locked(true).metadata({[NS+"/local"]:true});
const follow=(b,id,off=[])=>b.attachedTo(id).disableAttachmentBehavior(["SCALE","COPY",...off]);
const path=cmds=>buildPath().commands(cmds).position({x:0,y:0});

function aura(t,G,e){
 const power=Math.min(10,e.nivel)/10,size=G.s*(1.35+power*2);
 const u={col:rgb(e.cor),core:Math.min(.75,G.s*.9/size),power,seed:(G.s+t.id.charCodeAt(0))%17};
 return base(follow(buildEffect(),t.id,["ROTATION"]).effectType("STANDALONE").width(size).height(size).position({x:G.c.x-size/2,y:G.c.y-size/2})
  .sksl(AURA).uniforms(Object.entries(u).map(([name,value])=>({name,value}))),"CONTROL",2).build();
}

const RAMP=["#1b1f8a","#6a1fb5","#d6336c","#ff8c1a","#fff3b0"];
function heat(n){const x=Math.max(0,Math.min(10,n))/2.5,i=Math.min(3,Math.floor(x)),f=x-i;
 return"#"+[1,3,5].map(k=>{const a=parseInt(RAMP[i].slice(k,k+2),16),b=parseInt(RAMP[i+1].slice(k,k+2),16);return Math.round(a+(b-a)*f).toString(16).padStart(2,"0")}).join("")}
// cone e alcance lidos do token no Smoke & Spectre
async function smokeSight(eye,dpi,cfg){
 let range=cfg.range*dpi,angle=360;
 const m=eye.metadata,angles=Object.keys(m).filter(k=>k.startsWith(SM)&&/angle/i.test(k)).map(k=>+m[k]).filter(v=>v>0);
 if(angles.length)angle=Math.min(360,Math.max(...angles));
 const v=parseFloat(m[SM+"visionRange"]);
 if(v>0)range=v/((await OBR.scene.grid.getScale()).parsed.multiplier||1)*dpi;
 return{range,angle};
}
const disc=(x,y,r)=>Array.from({length:21},(_,i)=>[i?Command.LINE:Command.MOVE,x+r*Math.cos(i*Math.PI/10),y+r*Math.sin(i*Math.PI/10)]);

async function build(){
 if(!await OBR.scene.isReady())return[];
 const cfg={...DEF,...(await OBR.scene.getMetadata())[CFG]?.[OBR.player.id]};
 const gm=await OBR.player.getRole()==="GM";
 if(!cfg.on&&!gm)return[];
 const items=await OBR.scene.items.getItems(),dpi=await OBR.scene.grid.getDpi();
 const tokens=items.filter(i=>i.type==="IMAGE"&&i.visible&&(cfg.on&&cfg.mode==="formas"?["CHARACTER","MOUNT","PROP","ATTACHMENT"]:["CHARACTER","MOUNT"]).includes(i.layer));
 if(!cfg.on){ // prévia do mestre
  if(!(await OBR.scene.getMetadata())[PV])return[];
  const out=[];
  for(const t of tokens){
   const G=geo(t,dpi),e=t.metadata[EN],h=t.metadata[HT];
   if(e?.nivel>0)out.push(aura(t,G,e));
   if(h)out.push(base(follow(path(disc(G.c.x+G.s*.38,G.c.y-G.s*.38,dpi*.1)).fillColor(heat(h.nivel)).fillOpacity(1).strokeColor("#ffffff").strokeWidth(dpi/60),t.id,["ROTATION"]),"CONTROL",4).build());
  }
  return out;
 }
 const eye=tokens.find(t=>t.id===cfg.eye)??tokens.find(t=>t.createdUserId===OBR.player.id&&["CHARACTER","MOUNT"].includes(t.layer));
 const ir=cfg.mode==="calor",energy=cfg.mode==="energia";
 const E=eye?geo(eye,dpi).c:{x:0,y:0};
 const{range:R,angle}=!eye?{range:0,angle:360}:ir?await smokeSight(eye,dpi,cfg):{range:cfg.range*dpi,angle:360};
 const dir=rot(0,1,(eye?.rotation??0)+cfg.face),cosH=angle>=360?-1.01:Math.cos(angle*Math.PI/360);
 const seen=p=>{const x=p.x-E.x,y=p.y-E.y,d=Math.hypot(x,y);return d<=R&&(d<1||(x*dir.x+y*dir.y)/d>=cosH)};
 const u={c:E,r:R,outA:cfg.black?1:.45,inA:cfg.black?1:ir?.35:.2,dir,cosH,tint:ir?{x:.04,y:.02,z:.16}:{x:.035,y:.035,z:.045}};
 const clear=energy&&!cfg.black;
 const S=dpi*600,at=eye?{x:S/2,y:S/2}:E;
 const dark=eye?follow(buildEffect().effectType("STANDALONE").width(S).height(S).position({x:E.x-S/2,y:E.y-S/2}),eye.id,["ROTATION","VISIBLE"]):buildEffect().effectType("VIEWPORT");
 const out=clear?[]:[base(dark.sksl(DARK).uniforms(Object.entries({...u,c:at}).map(([name,value])=>({name,value}))),"POST_PROCESS",0).build()];
 if(!eye)return out;
 const walls=wallsOf(items);
 if(cfg.walls&&!clear){
  const cmds=[];
  const solid=walls.filter(w=>w.blocking).map(([a,b])=>{const l=Math.hypot(b.x-a.x,b.y-a.y)||1,x=(b.x-a.x)/l,y=(b.y-a.y)/l;return[{x:a.x-x,y:a.y-y},{x:b.x+x,y:b.y+y}]});
  const visible=(v,w)=>{const m={x:(v.x+w.x)/2,y:(v.y+w.y)/2},k=1-3/(Math.hypot(m.x-E.x,m.y-E.y)||1);
   const end={x:E.x+(m.x-E.x)*k,y:E.y+(m.y-E.y)*k};return seen(m)&&!solid.some(s=>hits(E,end,s))};
  for(const[a,b]of walls){
   const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/(dpi/8))||1,p=i=>({x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n});
   for(let i=0;i<n;i++){const v=p(i),w=p(i+1);if(visible(v,w))cmds.push([Command.MOVE,v.x,v.y],[Command.LINE,w.x,w.y])}
  }
  if(cmds.length)out.push(base(path(cmds).fillOpacity(0).strokeColor("#77738c").strokeWidth(dpi/30),"CONTROL",1).build());
 }
 for(const t of tokens){
  const G=geo(t,dpi),mine=t.id===eye.id;
  if(!mine&&(!seen(G.c)||((ir||cfg.block)&&walls.some(w=>w.blocking&&hits(E,G.c,w)))))continue;
  const e={nivel:1,cor:"#4b6bff",...t.metadata[EN]};
  if(energy&&e.nivel<=0&&!mine)continue;
  if(energy&&e.nivel>0)out.push(aura(t,G,e));
  if(clear)continue;
  const m=await mask(t.image.url),w=t.image.width/N,h=t.image.height/N,cx=t.image.width/2,cy=t.image.height/2;
  const circle=Array.from({length:33},(_,i)=>[cx+cx*.84*Math.cos(i*Math.PI/16),cy+cy*.84*Math.sin(i*Math.PI/16)]);
  const shape=(k,z,color,opacity,stroke)=>{ // k encolhe a silhueta em direção ao centro
   const at=(x,y)=>G.at(cx+(x-cx)*k,cy+(y-cy)*k),cmds=[];
   if(m)for(const[x,y,len]of energy||ir?m.fill:m.edge){
    const q=[[x,y],[x+len,y],[x+len,y+1.15],[x,y+1.15]].map(([a,b])=>at(a*w,b*h));
    cmds.push([Command.MOVE,q[0].x,q[0].y],...q.slice(1).map(p=>[Command.LINE,p.x,p.y]),[Command.CLOSE]);
   }else circle.forEach(([x,y],i)=>{const p=at(x,y);cmds.push([i?Command.LINE:Command.MOVE,p.x,p.y])});
   out.push(base(follow(path(cmds),t.id).position(t.position).rotation(t.rotation).fillColor(color).fillOpacity(opacity).strokeColor(color).strokeWidth(stroke),"CONTROL",z).build());
  };
  if(ir){const n=t.metadata[HT]?.nivel??5;shape(1,3,heat(n-3),.95,0);shape(.72,4,heat(n),.95,0);shape(.42,5,heat(n+2),.95,0)}
  else if(energy)shape(1,3,"#05040c",1,0);
  else shape(1,3,"#eeeeee",m?1:0,m?0:dpi/25);
 }
 return out;
}

let busy=false,again=false,last="";
async function sync(){
 if(busy){again=true;return}
 busy=true;
 try{do{
  again=false;
  const next=await build(),sig=JSON.stringify(next.map(({id,lastModified,...r})=>r));
  if(sig===last)continue;
  const old=(await OBR.scene.local.getItems(i=>i.metadata[NS+"/local"])).map(i=>i.id);
  if(next.length)await OBR.scene.local.addItems(next);
  if(old.length)await OBR.scene.local.deleteItems(old);
  last=sig;
 }while(again)}catch(err){console.error("Visão Amaldiçoada",err);last=""}finally{busy=false}
}

const el=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e};
let tab="tokens";
async function panel(){
 const app=document.getElementById("app");
 if(await OBR.player.getRole()!=="GM"){app.textContent="Só o mestre controla as visões.";return}
 if(!await OBR.scene.isReady()){app.textContent="Abra uma cena.";return}
 const all=(await OBR.scene.getMetadata())[CFG]??{};
 const players=[...await OBR.party.getPlayers(),{id:OBR.player.id,name:"Eu (teste do mestre)"}];
 const selection=async()=>{const s=await OBR.player.getSelection();if(!s?.length)OBR.notification.show("Selecione um token no mapa primeiro.");return s??[]};
 const seg=(opts,cur,pick)=>el("div",{className:"seg"},...opts.map(([v,t])=>el("button",{textContent:t,className:v===cur?"on":"",onclick:()=>pick(v)})));
 const slider=(text,min,max,value,done=()=>{},cls="")=>{
  const out=el("b",{textContent:value}),input=el("input",{type:"range",min,max,value,className:cls,oninput:()=>out.textContent=input.value,onchange:()=>done(+input.value)});
  return{input,box:el("div",{},el("label",{},text,out),input)}};
 const apply=async(key,value,label)=>{const ids=await selection();if(!ids.length)return;
  await OBR.scene.items.updateItems(ids,list=>{for(const i of list)i.metadata[key]=value()});
  OBR.notification.show(`${label} aplicado a ${ids.length} token(s).`)};
 const view=el("div");
 if(tab==="tokens"){
  const en=slider("Nível",0,10,3),cor=el("input",{type:"color",value:"#4b6bff"}),ht=slider("Temperatura",0,10,5,undefined,"heat");
  view.append(
   el("div",{className:"card"},el("h3",{textContent:"Energia amaldiçoada"}),en.box,el("label",{},"Cor da aura",cor),
    el("button",{className:"main",textContent:"Aplicar energia",onclick:()=>apply(EN,()=>({nivel:+en.input.value,cor:cor.value}),"Nível de energia")})),
   el("div",{className:"card"},el("h3",{textContent:"Calor do corpo"}),ht.box,el("small",{textContent:"0 é frio, 5 é um corpo vivo comum, 10 é escaldante."}),
    el("button",{className:"main",textContent:"Aplicar calor",onclick:()=>apply(HT,()=>({nivel:+ht.input.value}),"Calor")})));
 const on=el("input",{type:"checkbox",checked:!!(await OBR.scene.getMetadata())[PV],onchange:e=>OBR.scene.setMetadata({[PV]:e.target.checked})});
  view.append(el("div",{className:"card"},el("label",{},"Mostrar prévia na minha tela",on)));
 }else for(const p of players){
  const c={...DEF,...all[p.id]};
  const save=async patch=>{const now=(await OBR.scene.getMetadata())[CFG]??{};await OBR.scene.setMetadata({[CFG]:{...now,[p.id]:{...DEF,...now[p.id],...patch}}})};
  const check=(key,text)=>el("label",{},text,el("input",{type:"checkbox",checked:c[key],onchange:e=>save({[key]:e.target.checked})}));
  const card=el("div",{className:"card"},el("label",{},el("h3",{textContent:p.name}),el("input",{type:"checkbox",checked:c.on,ariaLabel:"Visão ligada",onchange:e=>save({on:e.target.checked})})),
   seg([["formas","Formas"],["energia","Energia"],["calor","Infravermelho"]],c.mode,mode=>save({mode})),
   slider("Alcance (quadrados)",1,40,c.range,range=>save({range})).box);
  if(c.mode==="calor")card.append(el("small",{textContent:"O alcance e o cone do Smoke & Spectre têm prioridade. Ajuste para onde o token olha:"}),
   seg([[0,"Baixo"],[180,"Cima"],[90,"Esquerda"],[-90,"Direita"]],c.face,face=>save({face})));
  card.append(check("black","Tela preta"));
  if(c.mode!=="energia"||c.black)card.append(check("walls","Mostrar paredes"));
  if(c.mode!=="calor")card.append(check("block","Paredes escondem tokens"));
  card.append(el("button",{textContent:c.eye?"Trocar o token dos olhos":"Usar token selecionado como olhos",onclick:async()=>{const s=await selection();if(s.length)save({eye:s[0]})}}));
  view.append(card);
 }
 app.replaceChildren(seg([["tokens","Tokens"],["jogadores","Jogadores"]],tab,v=>{tab=v;panel()}),view);
}

OBR.onReady(()=>{
 const bg="bg"in document.body.dataset,run=bg?sync:panel;
 OBR.scene.onMetadataChange(run);
 OBR.scene.onReadyChange(()=>{last="";run()});
 if(bg)OBR.scene.items.onChange(run);else OBR.party.onChange(run);
 run();
});

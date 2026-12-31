import OBR,{buildEffect,buildPath,Command} from "https://esm.sh/@owlbear-rodeo/sdk@3.1.0";
const NS="br.visao-amaldicoada",CFG=NS+"/visao",EN=NS+"/energia",SM="com.battle-system.smoke/";
const DEF={on:false,mode:"formas",range:6,eye:null,walls:true,block:false};

const DARK=`uniform vec2 c; uniform float r;
half4 main(float2 p){float d=distance(p,c);float rim=1.0-smoothstep(0.0,r*0.012,abs(d-r));
float v=(d<r?0.035:0.0)+rim*0.3;return half4(half3(v),1.0);}`;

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
const path=cmds=>buildPath().commands(cmds).position({x:0,y:0});

function aura(t,G,e){
 const power=Math.min(10,e.nivel)/10,size=G.s*(1.35+power*2);
 const u={col:rgb(e.cor),core:Math.min(.75,G.s*.9/size),power,seed:(G.s+t.id.charCodeAt(0))%17};
 return base(buildEffect().effectType("STANDALONE").width(size).height(size).position({x:G.c.x-size/2,y:G.c.y-size/2})
  .sksl(AURA).uniforms(Object.entries(u).map(([name,value])=>({name,value}))),"CONTROL",2).build();
}

async function build(){
 if(!await OBR.scene.isReady())return[];
 const cfg={...DEF,...(await OBR.scene.getMetadata())[CFG]?.[OBR.player.id]};
 const gm=await OBR.player.getRole()==="GM";
 if(!cfg.on&&!gm)return[];
 const items=await OBR.scene.items.getItems(),dpi=await OBR.scene.grid.getDpi();
 const tokens=items.filter(i=>i.type==="IMAGE"&&i.visible&&["CHARACTER","MOUNT"].includes(i.layer));
 // prévia do mestre: aura nos tokens com nível definido, sem escurecer a tela
 if(!cfg.on)return tokens.filter(t=>t.metadata[EN]?.nivel>0).map(t=>aura(t,geo(t,dpi),t.metadata[EN]));
 const eye=tokens.find(t=>t.id===cfg.eye)??tokens.find(t=>t.createdUserId===OBR.player.id);
 const E=eye?geo(eye,dpi).c:{x:0,y:0},R=eye?cfg.range*dpi:0;
 const out=[base(buildEffect().effectType("VIEWPORT").sksl(DARK).uniforms([{name:"c",value:E},{name:"r",value:R}]),"POST_PROCESS",0).build()];
 if(!eye)return out;
 const walls=wallsOf(items);
 if(cfg.walls){
  const cmds=[];
  for(const[a,b]of walls){
   const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/(dpi/5))||1,p=i=>({x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n});
   for(let i=0;i<n;i++){const u=p(i),v=p(i+1);if(Math.hypot(u.x-E.x,u.y-E.y)<R)cmds.push([Command.MOVE,u.x,u.y],[Command.LINE,v.x,v.y])}
  }
  if(cmds.length)out.push(base(path(cmds).fillOpacity(0).strokeColor("#77738c").strokeWidth(dpi/30),"CONTROL",1).build());
 }
 for(const t of tokens){
  const G=geo(t,dpi),mine=t.id===eye.id;
  if(!mine&&(Math.hypot(G.c.x-E.x,G.c.y-E.y)>R||(cfg.block&&walls.some(w=>w.blocking&&hits(E,G.c,w)))))continue;
  const e={nivel:1,cor:"#4b6bff",...t.metadata[EN]},energy=cfg.mode==="energia";
  if(energy&&e.nivel<=0&&!mine)continue;
  if(energy&&e.nivel>0)out.push(aura(t,G,e));
  const m=await mask(t.image.url),cmds=[];
  if(m){
   const w=t.image.width/N,h=t.image.height/N;
   for(const[x,y,len]of energy?m.fill:m.edge){
    const q=[[x,y],[x+len,y],[x+len,y+1.15],[x,y+1.15]].map(([a,b])=>G.at(a*w,b*h));
    cmds.push([Command.MOVE,q[0].x,q[0].y],...q.slice(1).map(p=>[Command.LINE,p.x,p.y]),[Command.CLOSE]);
   }
  }else{ // imagem bloqueada pelo servidor: usa um círculo
   for(let i=0;i<=32;i++){const a=i*Math.PI/16,p=G.at(t.image.width*(.5+.42*Math.cos(a)),t.image.height*(.5+.42*Math.sin(a)));cmds.push([i?Command.LINE:Command.MOVE,p.x,p.y])}
  }
  out.push(base(path(cmds).position(t.position).rotation(t.rotation).fillColor(energy?"#05040c":"#eeeeee")
   .fillOpacity(m?1:energy?1:0).strokeColor("#eeeeee").strokeWidth(m?0:dpi/25),"CONTROL",3).build());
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
async function panel(){
 const app=document.getElementById("app");
 if(await OBR.player.getRole()!=="GM"){app.textContent="Só o mestre controla as visões.";return}
 if(!await OBR.scene.isReady()){app.textContent="Abra uma cena.";return}
 const all=(await OBR.scene.getMetadata())[CFG]??{};
 const players=[...await OBR.party.getPlayers(),{id:OBR.player.id,name:"Eu (teste do mestre)"}];
 const selection=async()=>{const s=await OBR.player.getSelection();if(!s?.length)OBR.notification.show("Selecione um token no mapa primeiro.");return s??[]};
 const nivel=el("input",{type:"number",min:0,max:10,value:3}),cor=el("input",{type:"color",value:"#4b6bff"});
 app.replaceChildren(el("h2",{textContent:"Energia dos tokens"}),el("fieldset",{},
  el("label",{},"Nível (0 a 10)",nivel,cor),
  el("button",{textContent:"Aplicar aos tokens selecionados",onclick:async()=>{
   const ids=await selection();if(!ids.length)return;
   await OBR.scene.items.updateItems(ids,list=>list.forEach(i=>i.metadata[EN]={nivel:Math.max(0,Math.min(10,+nivel.value)),cor:cor.value}));
   OBR.notification.show(`Nível ${nivel.value} aplicado a ${ids.length} token(s).`)}})),el("h2",{textContent:"Visão dos jogadores"}));
 for(const p of players){
  const c={...DEF,...all[p.id]};
  const save=async patch=>{const now=(await OBR.scene.getMetadata())[CFG]??{};await OBR.scene.setMetadata({[CFG]:{...now,[p.id]:{...DEF,...now[p.id],...patch}}})};
  const check=(key,text)=>el("label",{},el("input",{type:"checkbox",checked:c[key],onchange:e=>save({[key]:e.target.checked})}),text);
  const mode=el("select",{onchange:e=>save({mode:e.target.value})},el("option",{value:"formas",textContent:"Formas (contorno)"}),el("option",{value:"energia",textContent:"Energia amaldiçoada"}));
  mode.value=c.mode;
  app.append(el("fieldset",{},el("legend",{textContent:p.name}),check("on","Visão especial ligada"),mode,
   el("label",{},"Alcance (quadrados)",el("input",{type:"number",min:1,max:100,value:c.range,onchange:e=>save({range:+e.target.value||6})})),
   el("button",{textContent:c.eye?"Trocar token do jogador":"Usar token selecionado como olhos",onclick:async()=>{const s=await selection();if(s.length)save({eye:s[0]})}}),
   check("walls","Mostrar paredes do Smoke & Spectre"),check("block","Paredes escondem tokens")));
 }
}

OBR.onReady(()=>{
 const bg="bg"in document.body.dataset,run=bg?sync:panel;
 OBR.scene.onMetadataChange(run);
 OBR.scene.onReadyChange(()=>{last="";run()});
 if(bg)OBR.scene.items.onChange(run);else OBR.party.onChange(run);
 run();
});

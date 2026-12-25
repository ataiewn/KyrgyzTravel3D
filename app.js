const $=s=>document.querySelector(s), mobile=()=>innerWidth<=720;
const esri=n=>`https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`;
const raster=n=>({type:"raster",tiles:[esri(n)],tileSize:256,maxzoom:18,attribution:"Esri, Maxar, Earthstar Geographics"});
const dem={type:"raster-dem",encoding:"terrarium",tileSize:256,maxzoom:13,tiles:["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],attribution:"Рельеф: AWS Terrain Tiles"};
const geo=g=>({type:"geojson",data:{type:"Feature",geometry:g,properties:{}}});
const rings=BORDER.type==="Polygon"?[BORDER.coordinates[0]]:BORDER.coordinates.map(p=>p[0]);
const mask={type:"Polygon",coordinates:[[[30,15],[120,15],[120,65],[30,65],[30,15]],...rings]};

const map=new maplibregl.Map({container:"map",center:[74.7,41.3],zoom:5,minZoom:4,maxZoom:16,maxPitch:72,
  maxBounds:[[55,30],[95,52]],pixelRatio:Math.min(devicePixelRatio||1,2),attributionControl:false,
  style:{version:8,sources:{sat:raster("World_Imagery"),topo:raster("World_Topo_Map"),dem,shade:{...dem},kg:geo(BORDER),mask:geo(mask)},
   layers:[{id:"bg",type:"background",paint:{"background-color":"#10233c"}},
    {id:"kgfill",type:"fill",source:"kg",paint:{"fill-color":"#2c5a4a"}},
    {id:"sat",type:"raster",source:"sat"},{id:"topo",type:"raster",source:"topo",layout:{visibility:"none"}},
    {id:"shade",type:"hillshade",source:"shade",paint:{"hillshade-exaggeration":.35,"hillshade-shadow-color":"#061229","hillshade-highlight-color":"#fff1d6"}},
    {id:"glow",type:"line",source:"kg",paint:{"line-color":"#ffcb66","line-width":10,"line-blur":9,"line-opacity":.55}},
    {id:"edge",type:"line",source:"kg",paint:{"line-color":"#ffe2a6","line-width":1.6}}],
   terrain:{source:"dem",exaggeration:1.5},
   sky:{"sky-color":"#0b2447","horizon-color":"#9cc9ee","fog-color":"#6f94bd","sky-horizon-blend":.7,"horizon-fog-blend":.6,"fog-ground-blend":.75}}});
map.addControl(new maplibregl.AttributionControl({compact:true}),"top-right");

// Состояние загрузки и ошибки
let fails=0, lost=false;
const status=t=>$("#st").textContent=t;
map.on("dataloading",()=>{if(!lost&&fails<8)status("Подгружаю детали…")});
map.on("idle",()=>{if(!lost)status(fails<8?"Карта готова":"Часть тайлов недоступна: проверьте сеть")});
map.on("error",e=>{console.warn(e.error);if(++fails>=8)status("Часть тайлов недоступна: проверьте сеть")});
addEventListener("online",()=>location.reload());
map.on("webglcontextlost",()=>{lost=true;status("Графика приостановлена, восстанавливаю…")});
map.on("webglcontextrestored",()=>{lost=false;map.triggerRepaint()});

// Камера: инерция и отмена перелёта при касании встроены в MapLibre
const pad=card=>({top:0,left:0,right:card&&!mobile()?385:0,bottom:card&&mobile()?Math.round(innerHeight*.55):0});
const fly=o=>map.flyTo({duration:1800,padding:pad(false),...o});
const PRESETS=[["Вся страна",[74.7,41.3],mobile()?4.8:6.2],["Чуй",[74.7,42.7],8.3],["Иссык-Куль",[77.3,42.4],8],["Нарын",[75.7,41.2],7.8],["Юг",[72.6,40.9],7.4]];
const preset=([,center,zoom])=>{close();fly({center,zoom,pitch:50,bearing:0})};
PRESETS.forEach(p=>{const b=document.createElement("button");b.textContent=p[0];b.onclick=()=>preset(p);$("#presets").append(b)});

// Карточка
let cur=null;
function close(){cur=null;$("#card").hidden=true;cluster()}
function open(p){
  cur=p;const c=$("#card");
  c.innerHTML=`<button id="x" aria-label="Закрыть">✕</button><div class="ph"><span>Загружаю фото…</span><img alt="${p.name}"></div>
  <div class="in"><h2>${p.name}</h2><p>${p.text}</p><ul>${p.facts.map(f=>`<li>${f}</li>`).join("")}</ul><dl>${
  [["Высота",p.alt],["От Бишкека",p.dist],["На авто",p.time],["Транспорт",p.car],["Сезон",p.season]].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
  <small>Координаты, цифры и факты ориентировочные.</small><button id="reset">Общий вид</button></div>`;
  const img=c.querySelector("img");img.onload=()=>img.classList.add("ok");
  img.onerror=()=>{c.querySelector(".ph span").textContent="Фото недоступно";img.remove()};img.src=p.img;
  c.hidden=false;c.scrollTop=0;$("#x").onclick=close;$("#reset").onclick=()=>preset(PRESETS[0]);
  cluster();
  fly({center:[p.lon,p.lat],zoom:p.name.startsWith("Бишкек")?11.5:11.8,pitch:62,bearing:20,padding:pad(true)});
}

// Метки: за рельефом гаснут, близкие объединяются
const marks=PLACES.map(p=>{
  const el=document.createElement("button");el.className="pin";el.setAttribute("aria-label",p.name);el.innerHTML="<b></b><span></span>";
  const m=new maplibregl.Marker({element:el,opacityWhenCovered:"0.15"}).setLngLat([p.lon,p.lat]).addTo(map);
  return{p,el,m};
});
let shown=PLACES, queued=false;
function cluster(){
  const groups=[];
  const list=[...marks].sort((a,b)=>(b.p===cur)-(a.p===cur));
  for(const k of list){
    k.el.style.display="none";if(!shown.includes(k.p))continue;
    const xy=map.project([k.p.lon,k.p.lat]);
    const g=map.getZoom()<9&&groups.find(g=>Math.hypot(g.xy.x-xy.x,g.xy.y-xy.y)<36);
    g?g.items.push(k):groups.push({xy,items:[k]});
  }
  for(const {items} of groups){
    const k=items[0],n=items.length;k.el.style.display="";
    k.el.classList.toggle("many",n>1);k.el.classList.toggle("on",k.p===cur);
    k.el.querySelector("b").textContent=n>1?n:"";
    k.el.querySelector("span").textContent=n>1?items.map(i=>i.p.name).slice(0,3).join(", ")+(n>3?"…":""):k.p.name;
    k.el.onclick=e=>{e.stopPropagation();if(n===1||k.p===cur)return open(k.p);
      const b=new maplibregl.LngLatBounds();items.forEach(i=>b.extend([i.p.lon,i.p.lat]));
      close();map.fitBounds(b,{padding:90,maxZoom:10,pitch:45,duration:1200})};
  }
}
map.on("move",()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;cluster()})}});

// Список, поиск, слой
function list(){
  $("#bar").replaceChildren(...shown.map(p=>{const b=document.createElement("button");b.textContent=p.name;b.onclick=()=>open(p);return b}));
  if(!shown.length)$("#bar").textContent="Ничего не найдено";
  cluster();
}
$("#q").oninput=e=>{const q=e.target.value.trim().toLowerCase();shown=PLACES.filter(p=>p.name.toLowerCase().includes(q));list()};
$("#q").onkeydown=e=>{if(e.key==="Enter"&&shown[0]){e.target.blur();open(shown[0])}};
let topo=false;
$("#mode").onclick=()=>{topo=!topo;map.setLayoutProperty("topo","visibility",topo?"visible":"none");
  map.setLayoutProperty("sat","visibility",topo?"none":"visible");$("#mode").textContent=topo?"Спутник":"Топокарта"};

addEventListener("keydown",e=>{if(e.key==="Escape")close()});
const resize=()=>map.resize();
window.visualViewport?.addEventListener("resize",resize);
addEventListener("pagehide",e=>{if(!e.persisted){window.visualViewport?.removeEventListener("resize",resize);map.remove()}});
list();
map.once("load",()=>{if(!cur)preset(PRESETS[0])});

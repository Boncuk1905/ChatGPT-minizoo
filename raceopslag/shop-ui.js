/* MiniZoo varefinder v1: hurtig lager-/farve-/prissøgning, uden at ændre raceberegningerne. */
(() => {
 'use strict';
 const base='https://raw.githubusercontent.com/Boncuk1905/ChatGPT-minizoo/main/raceopslag/';
 const staff=!!document.getElementById('mz-stock-panel');
 const state={coat:null,collar:null,coatStock:null,collarStock:null,coatTime:null,collarTime:null};
 const cache={jacket:null,collar:null};
 const $=id=>document.getElementById(id);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=s=>String(s||'').toLocaleLowerCase('da-DK').normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').replace(/æ/g,'ae').replace(/ø/g,'o').replace(/å/g,'aa');
 const money=p=>Number.isFinite(p)?new Intl.NumberFormat('da-DK',{style:'currency',currency:'DKK'}).format(p):'Pris ikke oplyst';
 const validPrice=p=>{const n=Number(p);return p!==null&&p!==undefined&&p!==''&&Number.isFinite(n)&&n>0&&n<=100000?n:null};
 const range=r=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[0]>=10&&r[0]<=r[1]&&r[1]<=180?r:null;
 function safeUrl(s){
  try{const u=new URL(String(s));return u.protocol==='https:'&&['www.minizoo.dk','minizoo.dk'].includes(u.hostname)&&u.pathname.startsWith('/p/')?u.href:null}catch{return null}
 }
 const stamp=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('da-DK',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Copenhagen'}):'ukendt dato'};
 function stockFresh(type){
  const s=type==='jacket'?state.coatStock:state.collarStock;
  const age=s?Date.now()-new Date(s.scannedAt).getTime():Infinity;
  return !!(s?.complete&&age>=0&&age<3*3600000);
 }
 function productList(data,type){
  if(!data||!Array.isArray(data.products)||data.products.length>2200)throw Error('Ugyldige produktdata');
  const seen=new Set(),out=[];
  for(const p of data.products){
   const url=safeUrl(p.url);
   if(!url||seen.has(url)||typeof p.title!=='string')continue;
   seen.add(url);
   const item={url,title:p.title.slice(0,230),color:String(p.color||'').slice(0,60),price:validPrice(p.price)};
   if(type==='jacket'){
    item.size=Number(p.size);
    item.chest=range(p.chestRange);item.neck=range(p.neckRange);
    if(!Number.isFinite(item.size)||item.size<15||item.size>100)continue;
   }else{
    item.neck=range(p.neckRange);
    if(!item.neck||item.neck[0]>=item.neck[1])continue;
   }
   out.push(item);
  }
  return out;
 }
 function stockList(data){
  if(!data||!Array.isArray(data.products)||data.products.length>2200)throw Error('Ugyldige lagerdata');
  const map=new Map();
  for(const p of data.products){const url=safeUrl(p.url),n=Number(p.stock);if(url&&Number.isFinite(n)&&n>0&&n<=1e5)map.set(url,n)}
  return {map,complete:data.complete===true,scannedAt:data.scannedAt};
 }
 async function loadType(type){
  const url=type==='jacket'?'valby-product-fit.json':'collar-products.json';
  const surl=type==='jacket'?'valby-hourly-stock.json':'valby-collar-stock.json';
  const r=await fetch(base+url+'?v='+Date.now(),{cache:'no-store'});
  if(!r.ok)throw Error('Kan ikke hente produktdata');
  const data=await r.json();const products=productList(data,type);
  if(!products.length)throw Error('Ingen produktdata');
  if(type==='jacket'){state.coat=products;state.coatTime=data.scannedAt}
  else {state.collar=products;state.collarTime=data.scannedAt}
  if(staff){
   try{const sr=await fetch(base+surl+'?v='+Date.now(),{cache:'no-store'});if(sr.ok){
    if(type==='jacket')state.coatStock=stockList(await sr.json());
    else state.collarStock=stockList(await sr.json());
   }}catch{/* Marked as unavailable, not in-stock */}
  }
  const box=$(type==='jacket'?'mz-store-jacket':'mz-store-collar');
  if(box){
   const fresh=stockFresh(type);box.disabled=!fresh;
   // Default to the store's actual available products; never filter by stale data.
   if(!box.dataset.manual)box.checked=fresh;
   if(!fresh)box.checked=false;
  }
  const status=$(type==='jacket'?'mz-store-jacket-status':'mz-store-collar-status');
  if(status){const priced=products.filter(p=>p.price!==null).length;status.textContent=products.length+' produkter · '+(priced?priced+' priser registreret':'Priser afventer næste produktscanning')+' · kontrolleret '+stamp(data.scannedAt);}
  document.body.dataset['shop'+(type==='jacket'?'Jacket':'Collar')]='ready';
  if(cache[type])render(type);
 }
 function field(id){return $(id)?.value?.trim()||''}
 function getMeasures(type){
  if(type==='collar'){
   const n=Number(field('mz-collar-neck').replace(',','.'));
   return Number.isFinite(n)&&n>=12&&n<=110?{neck:n}:null;
  }
  const keys=['back','chest','neck'],result={};
  for(const k of keys){
   const v=field('mz-measure-'+k).replace(',','.');
   if(v==='')result[k]=null;
   else {const n=Number(v);if(!Number.isFinite(n)||n<10||n>180)return null;result[k]=n}
  }
  return keys.some(k=>result[k]!==null)?result:null;
 }
 function candidates(type,measures,color){
  const raw=type==='jacket'?state.coat:state.collar;
  if(!raw)return [];
  const q=norm(color);
  const items=[];
  for(const p of raw){
   if(q&&!norm(p.color).includes(q)&&!norm(p.title).includes(q))continue;
   if(type==='collar'){
    if(measures.neck<p.neck[0]||measures.neck>p.neck[1])continue;
   }else{
    if(measures.back!==null&&Math.abs(p.size-measures.back)>2.6)continue;
    if(measures.chest!==null&&p.chest&&(measures.chest<p.chest[0]||measures.chest>p.chest[1]))continue;
    if(measures.neck!==null&&p.neck&&(measures.neck<p.neck[0]||measures.neck>p.neck[1]))continue;
    // Without a back measure, every requested circumference needs an actual documented range.
    if(measures.back===null&&((measures.chest!==null&&!p.chest)||(measures.neck!==null&&!p.neck)))continue;
   }
   const snap=type==='jacket'?state.coatStock:state.collarStock;
   items.push({...p,stock:stockFresh(type)?snap.map.get(p.url)||0:0,previous:snap?.map.get(p.url)||0});
  }
  return items;
 }
 function sortItems(items,mode){
  return items.sort((a,b)=>{
   if(mode==='cheap'||mode==='expensive'){
    if(a.price===null&&b.price!==null)return 1;
    if(b.price===null&&a.price!==null)return -1;
    if(a.price!==null&&b.price!==null&&a.price!==b.price)return mode==='cheap'?a.price-b.price:b.price-a.price;
   }else if(mode==='name')return a.title.localeCompare(b.title,'da-DK');
   else if(a.stock!==b.stock)return b.stock-a.stock;
   return a.title.localeCompare(b.title,'da-DK');
  });
 }
 function card(p,type){
  const spec=type==='collar'?'Hals: '+p.neck[0]+'–'+p.neck[1]+' cm':
   'Ryg: '+p.size+' cm'+(p.chest?' · Bryst '+p.chest[0]+'–'+p.chest[1]+' cm':'')+(p.neck?' · Hals '+p.neck[0]+'–'+p.neck[1]+' cm':'');
  let fit='';
  if(type==='jacket')fit='<span class="mz-shop-fit">'+(p.chest||p.neck?'Andre mål skal altid kontrolleres':'Kun rygstørrelse dokumenteret')+'</span>';
  const badge=p.stock>0?'<span class="mz-shop-stock">Valby: '+p.stock+' stk. ved seneste kontrol</span>':'';
  return '<a class="mz-shop-card" href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer">'
    +'<strong>'+esc(p.title)+'</strong><span>'+esc(spec)+'</span>'
    +(p.color?'<span>Farve: '+esc(p.color)+'</span>':'')
    +'<b class="mz-shop-price">'+esc(money(p.price))+'</b>'+fit+badge+'</a>';
 }
 function cards(items,type){
  if(!items.length)return '<p class="mz-shop-hint">Ingen varer matcher søgningen.</p>';
  const first=items.slice(0,35),rest=items.slice(35);
  return '<div class="mz-shop-grid">'+first.map(x=>card(x,type)).join('')+'</div>'
   +(rest.length?'<details class="mz-shop-more"><summary>Vis yderligere '+rest.length+' varer</summary><div class="mz-shop-grid">'+rest.map(x=>card(x,type)).join('')+'</div></details>':'');
 }
 function render(type){
  const out=$(type==='jacket'?'mz-store-jacket-results':'mz-store-collar-results');
  if(!out)return;
  const measures=getMeasures(type);
  if(!measures){out.innerHTML='<p class="mz-shop-hint">Indtast et gyldigt mål for at finde produkter.</p>';return}
  cache[type]=measures;
  const color=field(type==='jacket'?'mz-store-jacket-color':'mz-store-collar-color');
  const order=field(type==='jacket'?'mz-store-jacket-sort':'mz-store-collar-sort');
  const products=sortItems(candidates(type,measures,color),order);
  const fresh=staff&&stockFresh(type);
  const onlyStock=!!(fresh&&$(type==='jacket'?'mz-store-jacket':'mz-store-collar')?.checked);
  const inStock=products.filter(p=>p.stock>0),others=products.filter(p=>p.stock===0);
  let html='';
  if(staff&&fresh){
   html+='<h3 class="mz-shop-result-title">På Valby-lager ('+inStock.length+')</h3>'+cards(inStock,type);
   if(!onlyStock&&others.length)html+='<details class="mz-shop-more"><summary>Vis øvrige varer ('+others.length+')</summary>'+cards(others,type)+'</details>';
   else if(onlyStock&&others.length)html+='<p class="mz-shop-hint">Der findes '+others.length+' andre matchende varer. Fjern lagerfilteret for at se dem.</p>';
  }else{
   if(staff)html+='<div class="mz-collar-alert">Lagerstatus er ikke frisk eller fuldstændig. Her vises kun produktforslag – kontrollér antallet på produktsiden.</div>';
   html+='<h3 class="mz-shop-result-title">Matchende varer ('+products.length+')</h3>'+cards(products,type);
  }
  html+='<p class="mz-shop-hint">Priser er offentlige salgspriser ved seneste scanning, ikke live-priser. Mål og lager skal kontrolleres før køb.</p>';
  out.innerHTML=html;
  if(type==='jacket'){
   const source=$('mz-measure-results');
   const table=source?.querySelector('table.mz-measure-table');
   const summary=$('mz-store-guide-body');
   if(summary)summary.innerHTML=table?table.outerHTML:'<p class="mz-shop-hint">Ingen særskilt producenttabel for de indtastede mål.</p>';
  }
 }
 function insertTools(type,form,native){
  if(!form||!native)return;
  const controls=document.createElement('div');controls.className='mz-shop-controls';
  const prefix=type==='jacket'?'mz-store-jacket':'mz-store-collar';
  controls.innerHTML='<label>Farve (valgfri)<input type="search" id="'+prefix+'-color" placeholder="Fx sort eller rød" autocomplete="off"></label>'
   +'<label>Sortér efter<select id="'+prefix+'-sort"><option value="stock">På lager først</option><option value="cheap">Billigste først</option><option value="expensive">Dyreste først</option><option value="name">Navn A-Å</option></select></label>'
   +(staff?'<label class="mz-shop-check"><input id="'+prefix+'" type="checkbox"> Kun på Valby-lager</label>':'');
  form.insertAdjacentElement('afterend',controls);
  const output=document.createElement('section');output.id=prefix+'-results';output.className='mz-shop-output';
  controls.insertAdjacentElement('afterend',output);
  const status=document.createElement('p');status.id=prefix+'-status';status.className='mz-shop-data';status.textContent='Indlæser produktpriser og farver …';
  output.insertAdjacentElement('afterend',status);
  if(type==='jacket'){
   const guide=document.createElement('details');guide.className='mz-shop-more mz-shop-guide';
   guide.innerHTML='<summary>Vis producenternes detaljerede størrelsesguide</summary><div id="mz-store-guide-body"></div>';
   status.insertAdjacentElement('afterend',guide);
  }
  controls.querySelector('input[type="search"]').addEventListener('input',()=>{if(cache[type])render(type)});
  controls.querySelector('select').addEventListener('change',()=>{if(cache[type])render(type)});
  const box=controls.querySelector('input[type="checkbox"]');
  if(box)box.addEventListener('change',()=>{box.dataset.manual='1';if(cache[type])render(type)});
  // Existing measured-size code continues to compute quietly; our short result
  // is the primary view, its detailed manufacturer table is available below.
  form.addEventListener('submit',()=>{queueMicrotask(()=>render(type))});
 }
 let mzShopRefreshing=false,mzShopLastRefresh=0;
 async function mzShopRefresh(force=false){
  if(mzShopRefreshing||(!force&&Date.now()-mzShopLastRefresh<4*60*1000))return;
  mzShopRefreshing=true;mzShopLastRefresh=Date.now();
  try{
   await Promise.all(['jacket','collar'].map(type=>loadType(type).catch(()=>{
    const status=$(type==='jacket'?'mz-store-jacket-status':'mz-store-collar-status');
    if(status)status.textContent='Automatisk opdatering kunne ikke hentes. Viser senest kendte data.';
   })));
  }finally{mzShopRefreshing=false}
 }
 function start(){
  insertTools('jacket',$('mz-measure-form'),$('mz-measure-results'));
  insertTools('collar',$('mz-collar-form'),$('mz-collar-results'));
  mzShopRefresh(true);
  // Hent friske priser, farver og Valby-antal også ved åbne faner.
  window.setInterval(()=>{if(!document.hidden)mzShopRefresh()},5*60*1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)mzShopRefresh()});
  window.addEventListener('focus',()=>mzShopRefresh());
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
})();
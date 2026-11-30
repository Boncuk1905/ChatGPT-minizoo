/* MiniZoo QuickFind 1.0 – shared non-destructive UI layer.
   All existing data, calculations, IDs, event handlers and GitHub URLs remain intact. */
(function(){
'use strict';
const d=document,main=d.querySelector('main.main'),search=d.getElementById('search');
if(!main||!search||d.getElementById('mz-qf-start'))return;
const make=(tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
const moveIntoDetails=(nodes,title,id,klass,before)=>{
  const details=make('details','mz-qf-extra '+(klass||''));details.id=id;
  details.appendChild(make('summary','',title));
  if(before?.parentNode)before.parentNode.insertBefore(details,before);
  else main.appendChild(details);
  nodes.filter(Boolean).forEach(n=>details.appendChild(n));
  return details;
};
// Main task selector
const landing=make('section','mz-qf-start');landing.id='mz-qf-start';
landing.appendChild(make('h2','mz-qf-title','Hvad vil du finde?'));
const nav=make('div','mz-qf-nav');nav.setAttribute('role','group');nav.setAttribute('aria-label','Vælg opgave');
const views=[
 ['race','🐶','Hunderace','Find cirka-rygmål'],
 ['jacket','🧥','Dækken','Find jakke efter mål'],
 ['collar','🐕','Halsbånd','Find efter halsmål']
];
const buttons=new Map();
views.forEach(([mode,icon,title,sub])=>{
 const button=make('button','mz-quick-choice');button.type='button';button.dataset.mzView=mode;button.setAttribute('aria-pressed',String(mode==='race'));
 button.appendChild(make('span','mz-qf-icon',icon));
 button.appendChild(make('strong','',title));
 button.appendChild(make('small','',sub));
 button.addEventListener('click',()=>setView(mode));
 nav.appendChild(button);buttons.set(mode,button);
});
landing.appendChild(nav);main.insertBefore(landing,main.firstChild);

/* Vis seneste FAKTISKE lagerscanning øverst i butiksversionen.
 * Kundeversionen har ikke lagerpanelet og henter derfor ingen lagerdata. */
if(d.getElementById('mz-stock-panel')){
 const hero=d.querySelector('header.hero .wrap');
 const line=make('div','mz-qf-stock-updated');
 line.id='mz-qf-stock-updated';
 line.setAttribute('role','status');
 line.setAttribute('aria-live','polite');
 line.appendChild(make('div','mz-qf-stock-updated-title','📦 Valby-lager · sidst kontrolleret'));
 const rows=make('div','mz-qf-stock-updated-rows');
 const jacketRow=make('span','mz-qf-stock-updated-row','Jakker: Henter dato …');
 const collarRow=make('span','mz-qf-stock-updated-row','Halsbånd: Henter dato …');
 rows.appendChild(jacketRow);rows.appendChild(collarRow);
 line.appendChild(rows);
 if(hero){
  const oldDate=hero.querySelector('.date');
  hero.insertBefore(line,oldDate||null);
 }else main.insertBefore(line,landing);
 const sources=[
  {kind:'Jakker',url:'https://raw.githubusercontent.com/Boncuk1905/ChatGPT-minizoo/main/raceopslag/valby-hourly-stock.json',schema:'mz-valby-race-stock-v1',row:jacketRow},
  {kind:'Halsbånd',url:'https://raw.githubusercontent.com/Boncuk1905/ChatGPT-minizoo/main/raceopslag/valby-collar-stock.json',schema:'mz-valby-collar-stock-v1',row:collarRow}
 ];
 let lastChecked=0,request=null;
 const formatDate=value=>{
  const date=new Date(value);
  if(!Number.isFinite(date.getTime())||date.getTime()>Date.now()+5*60000)return null;
  const opts={timeZone:'Europe/Copenhagen'};
  const day=date.toLocaleDateString('da-DK',{...opts,day:'2-digit',month:'2-digit',year:'numeric'});
  const hour=date.toLocaleTimeString('da-DK',{...opts,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).replace(':','.');
  return {date,formatted:day+' kl. '+hour};
 };
 async function checkSource(s){
  try{
   const response=await fetch(s.url+'?v='+Date.now(),{cache:'no-store'});
   if(response.status===404){s.row.textContent=s.kind+': Endnu ingen scanning';s.row.className='mz-qf-stock-updated-row mz-qf-stock-pending';return}
   if(!response.ok)throw Error('HTTP '+response.status);
   const payload=await response.json();
   if(payload?.schema!==s.schema)throw Error('Uventet lagerformat');
   const value=formatDate(payload.scannedAt);
   if(!value)throw Error('Ugyldig lagertid');
   const age=Date.now()-value.date.getTime();
   const old=age>3*3600000||payload.complete!==true;
   const state=payload.complete!==true?' · Delvis scanning':old?' · Forældet':' · Opdateret';
   s.row.textContent=s.kind+': '+value.formatted+state;
   s.row.className='mz-qf-stock-updated-row '+(old?'mz-qf-stock-old':'mz-qf-stock-fresh');
  }catch{
   s.row.textContent=s.kind+': Lagerdato kunne ikke hentes';
   s.row.className='mz-qf-stock-updated-row mz-qf-stock-pending';
  }
 }
 function updateTimes(force=false){
  if(request)return request;
  if(!force&&Date.now()-lastChecked<60000)return Promise.resolve();
  lastChecked=Date.now();
  request=Promise.all(sources.map(checkSource)).finally(()=>{request=null});
  return request;
 }
 updateTimes();
 // Opdater også status mens butikssiden forbliver åben i Safari/Chrome.
 // Skjulte faner bør ikke sende unødvendige anmodninger.
 window.setInterval(()=>{if(!d.hidden)updateTimes()},5*60*1000);
 d.addEventListener('visibilitychange',()=>{if(!d.hidden)updateTimes()});
 window.addEventListener('focus',()=>updateTimes());
 // Modus-skift genkontrollerer efter mindst ét minut uden nye ønsker fra brugeren.
 nav.addEventListener('click',()=>updateTimes());
}

// Reusable race search
const raceSearch=d.querySelector('section.searchbox');
raceSearch.id='mz-race-search-ui';
const label=make('label','mz-qf-label','Hvilken hunderace?');label.htmlFor='search';
raceSearch.insertBefore(label,raceSearch.firstChild);
const filter=d.getElementById('filters');
if(filter){
 const filterWrap=moveIntoDetails([filter],'Flere filtre (valgfrit)','mz-qf-more-filters','',null);
 raceSearch.appendChild(filterWrap);
}
const disclaimer=d.querySelector('.disclaimer');
if(disclaimer){
 disclaimer.id='mz-qf-race-brief';disclaimer.className='mz-qf-brief';
 disclaimer.textContent='Vejledende cirka-mål – kontrollér altid den konkrete hund og produktets størrelsesguide.';
}
// Unnecessary legal notice: the illegal breeds remain excluded in the data/validation.
d.querySelectorAll('.mz-ban-note').forEach(x=>x.remove());
// Hide extended staff tools without deleting or disconnecting handlers.
const staffActions=d.querySelector('.mz-entry-actions');
const firstTool=d.getElementById('mz-measure-tool');
if(staffActions){
 moveIntoDetails([staffActions,d.querySelector('.mz-customer-share-hint'),d.querySelector('.mz-local-hint')],
  'Registrering, kundelink og backup','mz-qf-staff-tools','mz-qf-staff',firstTool);
}
d.querySelector('.mz-customer-intro')?.remove();
// Measurement tool becomes a direct, dedicated view
if(firstTool){
 firstTool.classList.add('mz-qf-measures');firstTool.open=false;
 const summary=firstTool.querySelector('summary');if(summary)summary.textContent='Find størrelser efter mål';
 const jacket=d.getElementById('mz-panel-jacket'),collar=d.getElementById('mz-panel-collar');
 if(jacket){
  jacket.insertBefore(make('h2','mz-qf-mode-title','Find dækken eller jakke'),jacket.firstChild);
  jacket.insertBefore(make('p','mz-qf-mode-intro','Indtast ryg, bryst eller hals. Ét mål er nok til at søge.'),jacket.children[1]||null);
 }
 if(collar){
  collar.insertBefore(make('h2','mz-qf-mode-title','Find et halsbånd'),collar.firstChild);
  collar.insertBefore(make('p','mz-qf-mode-intro','Indtast hundens halsmål, og se halsbånd med passende justering.'),collar.children[1]||null);
 }
}
// Jacket stock becomes secondary; no more wall of administrative controls.
const stock=d.getElementById('mz-stock-panel');
if(stock){
 const stockWrap=make('details','mz-qf-stock-details');stockWrap.id='mz-qf-stock-details';
 stockWrap.appendChild(make('summary','','Se alle Valby-jakker i en bestemt rygstørrelse'));
 stock.parentNode.insertBefore(stockWrap,stock);stockWrap.appendChild(stock);
 const stockActions=stock.querySelector('.mz-stock-actions');
 if(stockActions){
  const advanced=make('details','mz-qf-stock-tools');
  advanced.appendChild(make('summary','','Manuel scanning og backup'));
  const box=make('div','mz-qf-stock-extra');
  [...stockActions.children].filter(x=>x.id!=='mz-stock-auto').forEach(x=>box.appendChild(x));
  advanced.appendChild(box);stockActions.appendChild(advanced);
 }
 const help=stock.querySelector('.mz-stock-help');
 if(help){help.className='mz-qf-stock-help';help.textContent='Lager opdateres automatisk i butikkens åbningstid. Se scanningstidspunktet før vejledning; ingen lagerreservation.'}
}
// Race results: keep the original elements & their attached event listeners.
const nodes=[d.querySelector('.race-name-explainer'),d.querySelector('.bar'),d.querySelector('.tablehead'),d.getElementById('cards'),d.getElementById('more')].filter(Boolean);
const results=make('section','mz-qf-race-results');results.id='mz-qf-race-results';
const h=make('div','mz-qf-race-header');h.appendChild(make('h2','','Hunderacer og rygmål'));
if(d.getElementById('mz-add-entry')){
 const register=make('button','', '+ Registrer størrelse');register.type='button';
 register.addEventListener('click',()=>d.getElementById('mz-add-entry').click());h.appendChild(register);
}
results.appendChild(h);
const intro=nodes[0];
if(intro?.classList.contains('race-name-explainer')){
 const info=make('details','mz-qf-extra mz-qf-race-notes');
 info.appendChild(make('summary','','Om racenavne og kilder'));info.appendChild(intro);results.appendChild(info);
}
nodes.filter(n=>n!==intro).forEach(n=>results.appendChild(n));
const brand=d.getElementById('brandmodels');
if(brand)brand.parentNode.insertBefore(results,brand);
else main.appendChild(results);
// Race list is opt-in before searching so 400+ breeds do not fill the screen.
const welcome=make('div','mz-qf-welcome');welcome.id='mz-qf-welcome';
welcome.appendChild(make('p','','Skriv et racenavn ovenfor – eller se hele raceoversigten.'));
const browse=make('button','mz-qf-browse','Gennemse racer');browse.type='button';
welcome.appendChild(browse);results.insertBefore(welcome,h.nextSibling);
let browsing=false,browseKnown=false;
const list=d.getElementById('cards'),counter=d.getElementById('count'),more=d.getElementById('more');
const filterKnown=filter?.querySelector('button[data-filter="known"]');
const filterAll=filter?.querySelector('button[data-filter="all"]');
function annotateNoResults(){
 const empty=list?.querySelector('.empty');
 if(!empty||empty.dataset.qfEnhanced)return;
 empty.dataset.qfEnhanced='1';empty.className='mz-qf-empty';
 empty.textContent='';
 empty.appendChild(make('strong','','Racen blev ikke fundet'));
 empty.appendChild(make('p','','Prøv et andet dansk eller engelsk navn, eller søg efter hundens mål i stedet.'));
 const button=make('button','','Find jakke efter mål');button.type='button';
 button.addEventListener('click',()=>setView('jacket'));empty.appendChild(button);
}
function syncList(){
 const q=search.value.trim();
 if(q)browsing=false;
 const shouldShow=!!q||browsing;
 if(welcome)welcome.hidden=shouldShow;
 if(list)list.hidden=!shouldShow;
 if(counter)counter.hidden=!shouldShow;
 if(more&&(!shouldShow||q))more.hidden=true;
 else if(more&&shouldShow&&!q&&more.textContent.includes('Vis alle'))more.hidden=false;
 if(shouldShow)annotateNoResults();
}
browse.addEventListener('click',()=>{
 browsing=true;
 // Ved almindelig gennemgang vises kun racer med brugbart rygmål.
 // Alle andre racer kan fortsat findes ved at skrive navnet.
 if(filterKnown){filterKnown.click();browseKnown=true}
 syncList();
});
search.addEventListener('input',()=>{
 if(search.value.trim()&&browseKnown){
  browseKnown=false;filterAll?.click(); // Vis også racer uden mål ved navnesøgning
 }
 syncList();
});
d.getElementById('clear')?.addEventListener('click',()=>{browsing=false;browseKnown=false;syncList()});
filter?.addEventListener('click',e=>{
 if(e.target?.dataset?.filter&&e.target.dataset.filter!=='known')browseKnown=false;
 if(!search.value.trim())browsing=true;
 syncList();
});
// Sources and detailed guides remain accessible behind a single disclosure.
if(brand){
 const method=d.getElementById('method');
 const references=make('details','mz-qf-extra mz-qf-references');references.id='mz-qf-references';
 references.appendChild(make('summary','','Kilder, producenttabeller og metode'));
 brand.parentNode.insertBefore(references,brand);
 references.appendChild(brand);if(method)references.appendChild(method);
 d.getElementById('methodbutton')?.addEventListener('click',()=>{references.open=true},true);
}
// One active task – no duplicate nested task navigation.
function setView(view){
 if(!buttons.has(view))view='race';
 d.body.dataset.mzView=view;
 buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===view)));
 if(firstTool)firstTool.open=view!=='race';
 if(view==='jacket')d.getElementById('mz-mode-jacket')?.click();
 if(view==='collar')d.getElementById('mz-mode-collar')?.click();
 if(view==='race')syncList();
}
syncList();
const hash=(location.hash||'').toLowerCase();
setView(hash.includes('halsbaand')?'collar':hash.includes('daekken')?'jacket':'race');
})();
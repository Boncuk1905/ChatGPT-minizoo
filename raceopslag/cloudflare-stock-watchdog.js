// Deploy as a Cloudflare Worker with cron 2,17,32,47 * * * *.
 // Configure GITHUB_TOKEN as a secret with Actions: write for this repository.
const repo="Boncuk1905/ChatGPT-minizoo";
export default {async scheduled(event,env,ctx){ctx.waitUntil(check(env));}};
async function check(env){
 const now=new Date();
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Copenhagen",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now).map(p=>[p.type,p.value]));
 const h=Number(parts.hour),m=Number(parts.minute),weekend=["Sat","Sun"].includes(parts.weekday);
 const test=now.getTime()>=Date.parse('2026-11-30T20:35:00Z') && now.getTime()<Date.parse('2026-11-30T22:00:00Z');
 if(!test&&(h<10||h>=(weekend?16:19)||h===10&&m<17))return;
 if(!env.GITHUB_TOKEN)throw Error('Missing runtime GITHUB_TOKEN');
 const slot=now.getTime()-((m-17+60)%60)*60000-now.getUTCSeconds()*1000-now.getUTCMilliseconds();
 const files=["valby-hourly-stock.json","valby-collar-stock.json"];
 const fresh=await Promise.all(files.map(async f=>{try{const r=await fetch("https://raw.githubusercontent.com/"+repo+"/main/raceopslag/"+f+"?t="+Date.now(),{cache:"no-store"});if(!r.ok)return false;const d=await r.json();const t=Date.parse(d.scannedAt);return d.complete===true&&t>=slot&&t<=now.getTime();}catch{return false;}}));
 console.log('Stock freshness',fresh,'connection test',test);
 if(!test&&fresh.every(Boolean))return;
 const url="https://api.github.com/repos/"+repo+"/actions/workflows/valby-stock-hourly.yml";
 const headers={Authorization:"Bearer "+env.GITHUB_TOKEN,Accept:"application/vnd.github+json","User-Agent":"minizoo-valby-watchdog","X-GitHub-Api-Version":"2022-11-28"};
 const r=await fetch(url+"/runs?per_page=20",{headers});if(!r.ok)throw Error("Cannot verify workflow runs: "+r.status);
 const data=await r.json();
 console.log('GitHub API authenticated');
 if(test&&data.workflow_runs.some(x=>x.event==='workflow_dispatch'&&Date.parse(x.created_at)>=Date.parse('2026-11-30T20:35:00Z')))return;
 if(data.workflow_runs.some(x=>["queued","in_progress","waiting","pending","requested"].includes(x.status)&&now.getTime()-Date.parse(x.created_at)<45*60000))return;
 const dispatch=await fetch(url+"/dispatches",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({ref:"main",inputs:{connection_test:String(test)}})});
 if(!dispatch.ok)throw Error("Dispatch failed: "+dispatch.status);
 console.log("Requested missing Valby scan",fresh);
}

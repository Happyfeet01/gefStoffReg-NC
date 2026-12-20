// Run the actual register at phone width in Chrome, with only the Nextcloud API simulated.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../css/style.css'),'utf8');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gsk-scroll-'));
const file=path.join(dir,'index.html');
const html=`<!doctype html><meta charset="utf-8"><style>${css}
#gsk-app{width:390px;height:670px}</style>
<div id="gsk-app"><div class="inventory-shell"><button id="view-lager"></button>
<button id="view-gefahr"></button><select id="inventory-site"></select>
<div id="inventory-site-bar"></div><button id="review-site"></button>
<div id="export-xlsx"></div><div id="export-csv"></div><div id="manage-shares"></div>
<main></main></div></div><output id="result">pending</output>
<script>
const $=id=>document.getElementById(id);
window.onerror=msg=>$('result').textContent=msg;
const format=n=>String(n);
const render=()=>{},notice=msg=>$('result').textContent=msg;
window.confirm=()=>true;
${app.slice(app.indexOf('function el('),app.indexOf('// Navigation is a view'))}
${app.slice(app.indexOf('function siteKey'))}
let writes=0,offline=false;
const state={permissions:{manage:true,editSafety:true},archive:{area:el('div'),changes(){}},locations:[{id:1,name:'Technik'},{id:2,name:'Lager'},{id:3,name:'Garage'}],products:[{stock:[{location_id:1,packs:2},{location_id:2,packs:1},{location_id:3,packs:0}],id:7,name:'Sample',unit:'kg',pack_size:3}]};
let db={sites:['A','B'],revision:4,links:[],rows:Array.from({length:166},(_,i)=>({site:i===0?'A':'B',name:i===0||i===90?'Sample':'Other '+i,product:0,purpose:'Test',supplier:'Supplier'}))};
async function request(path,body){
    if(body.action==='save'){
        writes++;
        if(offline)throw Error('offline');
        db={...body,revision:db.revision+1,links:[]};
    }
    return structuredClone(db);
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
function check(ok,msg){if(!ok)throw Error(msg)}
(async()=>{
    mountSites();$('site-launch').click();await tick();
    const card=()=>document.querySelector('[data-row="90"]');
    const y=()=>card().getBoundingClientRect().top;
    const search=()=>document.querySelector('.site-list-search');
    search().value='Test';search().oninput();
    $('gsk-app').scrollTop+=y()-95;
    const start=y();
    check(start>0 && start<150,'initial position '+start);
    card().querySelector('.site-match-detail button').click();await tick();
    check(Math.abs(y()-start)<3,'jump after confirmation '+y());
    check(search().value==='Test','filter lost');
    const locationInput=()=>card().querySelector('input[placeholder="Lagerort"]');
    const places=card().querySelectorAll('.site-stock-places button');
    check(places.length===2 && !locationInput().value,'stock suggestions');
    check(card().querySelector('.site-location-picker').options.length===4,'all storage places');
    places[0].click();
    check(locationInput().value==='Technik','apply place');
    window.confirm=()=>false;
    places[1].click();
    check(locationInput().value==='Technik','preserve existing place');
    window.confirm=()=>true;
    card().querySelector('[data-keep-draft]').click();await tick();
    check(writes===1 && db.rows[0].product===7 && db.rows[90].product===7,'not saved');
    check(db.rows[90].location==='Technik' && !db.rows[0].location && locationInput().value==='Technik','site separation');
    check(Math.abs(y()-start)<3,'jump after save '+y());
    const note=card().querySelector('input[placeholder="Interne Notiz"]');
    note.value='pending';note.oninput();offline=true;
    card().querySelector('[data-keep-draft]').click();await tick();
    check(!card().querySelector('[data-keep-draft]').disabled && note.isConnected && note.value==='pending','lost edit');
    offline=false;card().querySelector('[data-keep-draft]').click();await tick();
    check(db.rows[90].note==='pending' && Math.abs(y()-start)<3,'retry');
    $('result').textContent='passed';
})().catch(err=>$('result').textContent=err.message);
</script>`;
try{
    fs.writeFileSync(file,html);
    const dom=execFileSync(process.env.CHROME_BIN||'google-chrome',['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+path.join(dir,'profile'),'--window-size=420,850','--virtual-time-budget=3000','--dump-dom','file://'+file],{encoding:'utf8',timeout:45000,maxBuffer:16000000,stdio:['ignore','pipe','pipe']});
    const result=dom.match(/<output id="result">([^<]*)/);
    if(result?.[1]!=='passed')throw Error('Scroll test: '+result?.[1]);
    console.log('Mobile scroll, multi-site assignment, save and retry passed');
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}

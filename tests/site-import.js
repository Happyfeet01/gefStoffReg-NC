'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(__dirname+'/../js/app.js','utf8');
const {siteMatrix,siteMerge}=new Function(src.slice(src.indexOf('function siteMatrix'),src.indexOf('function mountSites'))+';return {siteMatrix,siteMerge}')();
const header=['Produkt','Lieferant','Einsatz für',...Array.from({length:11},(_,i)=>'Werk '+i)];
const data=siteMatrix([[],header,['A','A 5 kg','Test','0','X'],['A','A 1 kg','Test','0.25'],['B']]);
assert.equal(data.sites.length,11);
assert.deepEqual(data.rows.map(r=>r.raw),['0','X','0.25','']);
assert.equal(data.rows[3].site,'');
const first=siteMerge({sites:[],rows:[]},data).data;
first.rows[0].product=17;
first.rows[0].location='Regal';
assert.equal(siteMerge(first,data).skipped,4);
data.rows[0].raw='2';
const second=siteMerge(first,data);
assert.equal(second.conflicts,1);
assert.equal(second.data.rows[0].conflict,'2');
assert.equal(second.data.rows[0].product,17);
assert.equal(second.data.rows[0].location,'Regal');
assert.equal(second.data.rows[0].raw,'0');
assert.equal(first.rows[0].conflict,undefined);
assert.throws(()=>siteMatrix([[...header,'werk 0']]));
assert.throws(()=>siteMatrix([header,['','Lieferant']]));
console.log('Standortimport OK');

const {mappedSites,siteGuess,siteSuggestions}=new Function(src.slice(src.indexOf('function siteMatrix'),src.indexOf('function mountSites'))+';return {mappedSites,siteGuess,siteSuggestions}')();
const table=[['Title'],['Standort','EAN','Produkt','Gebinde','Menge','Lagerort'],['Nord','12345678','B','5 kg','0','A']];
const mapped=mappedSites(table,1,siteGuess(table[1]),'');
assert.equal(mapped.rows[0].raw,'0');
assert.equal(mapped.rows[0].location,'A');
assert.equal(mapped.sites[0],'Nord');
const product={name:'B',ean:'12345678',pack_size:5,unit:'kg',id:10};
const score=(r,p=product)=>siteSuggestions(r,[p])[0].strong;
assert.ok(score(mapped.rows[0]));
assert.ok(!score({...mapped.rows[0],pack:'4 kg'}));
assert.ok(!score({name:'B'}));
assert.ok(!score({...mapped.rows[0],name:'B 10%'}));
assert.ok(!score({...mapped.rows[0],article:'aa'},{...product,article:'bb'}));
assert.ok(score({name:'B',maker:'C',article:'1'},{...product,manufacturer:'C',article:'1'}));
assert.equal(mappedSites([['Name'],['C']],0,['name'],'Lager').sites[0],'Lager');
assert.equal(mappedSites([['Site B','Name','Site A'],['X','C','0']],0,['matrix','name','matrix'],'').rows.length,2);
assert.throws(()=>mappedSites(table,1,['site','name','name'],''));
assert.throws(()=>mappedSites(table,1,['site','name','matrix'],''));
assert.throws(()=>mappedSites(table,1,['name'],''));
assert.equal(siteMerge(first,mappedSites([header,...[['A','A 5 kg','Test','0','X']]],0,['name','supplier','purpose',...Array(11).fill('matrix')],'')).skipped,2);
console.log('Variable Spalten und Produktvorschläge OK');

const siteSelection=new Function(src.slice(src.indexOf('function siteSelection'),src.indexOf('function syncInventorySites'))+';return siteSelection')();
const register={rows:[{site:'A',product:1},{site:'A',product:0},{site:'B',product:2},{site:'B',product:1}]};
assert.deepEqual([...siteSelection(register,'A').ids],[1]);
assert.equal(siteSelection(register,'A').rows.length,2);
assert.equal(siteSelection(register,'').ids,null);
assert.equal(siteSelection(register,'C').ids.size,0);
assert.equal(siteSuggestions({name:'Test-Mittel'},[{name:'Test Mittel'}])[0].reason,'Name');
assert.equal(register.rows[1].product,0);
console.log('Standortfilter und Namensprüfung OK');

async function testCreate(draft){
    const handlerSource=src.slice(src.indexOf("$('product-form').addEventListener('submit'"),src.indexOf("$('stock-form').addEventListener('submit'"));
    const calls=[];
    let submit,finished=false;
    const field={value:'1',files:[],addEventListener:(event,fn)=>{submit=fn}};
    const state={current:null,fromSite:draft?{revision:8,index:0,lock(){},finish(){finished=true}}:null};
    const request=async (path,body)=>{calls.push({path,body});return {id:12}};
    const noop=()=>{};
    new Function('$','state','request','close','load','notice',handlerSource)(()=>field,state,request,noop,noop,noop);
    await submit({preventDefault:noop,currentTarget:{elements:new Proxy({},{get:()=>field})}});
    assert.deepEqual(calls.map(c=>c.path),draft?['/api/products']:['/api/products','/api/stock']);
    assert.equal(finished,draft);
    if(draft)assert.deepEqual(calls[0].body.siteDraft,{revision:8,index:0});
}
Promise.all([testCreate(true),testCreate(false)]).then(()=>console.log('Produktanlage mit und ohne Anfangsbuchung OK'));

const preselect=new Function(src.slice(src.indexOf('function sitePreselection'),src.indexOf('function siteSuggestions'))+';return sitePreselection')();
const reagents=['A1','A2','A10','BA1','A1B'].map((token,i)=>({name:'DPD Reagenz '+token+' (Chlor- und Ozonbestimmung)',id:i+1,pack_size:16,unit:'ml'}));
for(const name of ['A1','a1 Tropfen','Tropfen A1','A-1','A 1','DPD A1','A1 Reagenz']){
    const row={name,product:0};
    const matches=siteSuggestions(row,reagents);
    assert.deepEqual(matches.map(m=>m.p.id),[1],name);
    assert.equal(preselect(row,matches).p.id,1);
    assert.equal(matches[0].strong,false);
    assert.equal(row.product,0);
}
for(const name of ['1','A','Tropfen','Reagenz','DPD','A3','A1 10%']){
    assert.deepEqual(siteSuggestions({name},reagents),[],name);
}
const draft={name:'A1',product:0};
assert.equal(preselect(draft,siteSuggestions(draft,[...reagents,{...reagents[0],id:99}])),null);
assert.equal(preselect(draft,siteSuggestions({...draft,pack:'5 kg'},reagents)),null);
assert.equal(preselect({...draft,product:42},siteSuggestions(draft,reagents)),null);
const pool=[{id:10,name:'Witty Pool Flocal 5'},{id:11,name:'Witty Pool Flocal 6'}];
assert.equal(preselect(draft,siteSuggestions({name:'Flocal 5'},pool)).p.id,10);
assert.equal(preselect(draft,siteSuggestions({name:'Witty Pool Flocal 5'},pool)).p.id,10);
console.log('Kurzbezeichnungen, Mehrdeutigkeit und Vorauswahl OK');

// Run the actual select/confirm handlers with a minimal DOM stand-in.
const start=src.indexOf("const match=el('div'),select=el('select');",src.indexOf('function mountSites'));
const end=src.indexOf('refresh();match.append(select,detail);',start);
assert.ok(start>0 && end>start);
const view=new Function('r','state','suggestions','el','button','Option','sitePreselection','changed','data','draw','card',
    src.slice(start,end)+'refresh();return {select,detail}');
const element=(tag,cls,text)=>({tag,text,children:[],replaceChildren(){this.children=[]},append(...nodes){this.children.push(...nodes)},
    add(){},setAttribute(){},dispatchEvent(){this.onchange()}});
let changes=0;
const widget=view(draft,{products:reagents},new Map([[draft,siteSuggestions(draft,reagents)]]),
    element,(label,click)=>({label,click}),function Option(){},preselect,()=>changes++,{rows:[draft]},()=>{},{});
assert.equal(widget.select.value,'1');
assert.equal(changes,0);
assert.equal(draft.product,0);
widget.detail.children.find(x=>x.label==='Vorschlag übernehmen').click();
assert.equal(draft.product,1);
assert.equal(changes,1);
console.log('Vorschau bleibt bis zur Bestätigung unverbindlich');

const documentTasks=new Function(src.slice(src.indexOf('function documentTasks'),src.indexOf('function mountArchive'))+';return documentTasks')();
const docs=[{id:1,name:'A',sds_id:11,sds_url:'https://example.org/a.pdf',pmb_url:'https://example.org/p.pdf'},
    {id:2,name:'B',sds_url:'https://example.org/b.pdf'},{id:3,name:'C',sds_id:9}];
assert.deepEqual(documentTasks(register,docs).map(t=>[t.id,t.kind]),[[1,'sds'],[1,'pmb'],[2,'sds']]);
assert.deepEqual(documentTasks(register,docs,register),[]);
assert.deepEqual(documentTasks(register,docs,null,2).map(t=>t.id),[2]);
assert.deepEqual(documentTasks(register,docs,{rows:register.rows.slice(0,3)}).map(t=>t.kind),['sds','pmb']);
assert.deepEqual(documentTasks({rows:[{site:'',product:3},{site:'A',product:0}]},docs),[]);
console.log('PDF-Aufträge, Standortwechsel und Entwürfe OK');

async function verifyDraftSaves(){
    const make=new Function('request',src.slice(src.indexOf('function sameSiteDraft'),src.indexOf('function mountSites'))+';return storeSiteDraft');
    const before={revision:5,sites:['A'],rows:[{name:'B',site:'A',product:2,note:' x '}]};
    const after={revision:6,sites:['A'],rows:[{name:'B',site:'A',product:2,note:'x'}]};
    assert.equal(await make(async()=>after)(before),after);
    let writes=0;
    const lost=make(async(_,body)=>{
        if(body.action==='save'){writes++;throw Error('offline')}
        return after;
    });
    assert.equal(await lost(before),after);
    assert.equal(writes,1);
    await assert.rejects(make(async()=>({...after,rows:[]}))(before),/Serverstand/);
    await assert.rejects(make(async()=>{throw Error('offline')})(before),/offline/);
    assert.equal(before.revision,5);
    console.log('Save confirmation, lost response and conflict handling passed');
}
verifyDraftSaves().catch(error=>{console.error(error);process.exitCode=1});

'use strict';
const assert=require('node:assert/strict');
const src=require('node:fs').readFileSync(__dirname+'/../js/app.js','utf8');
const format=n=>new Intl.NumberFormat('de-DE',{maximumFractionDigits:3}).format(n);
const state={locations:[{id:7,name:'Technik'}],permissions:{stock:true}};
let opened;
const {excelAmount,completeExcel,sitePlace,siteStockView,mappedSites,siteMerge}=new Function(
    'format','state','el','button','openStock',
    src.slice(src.indexOf('function siteMatrix'),src.indexOf('function mountSites'))+
    ';return {excelAmount,completeExcel,sitePlace,siteStockView,mappedSites,siteMerge}'
)(format,state,(_tag,_class,text)=>text,(_label,fn)=>fn,(_p,scope)=>opened=scope);
const input=mappedSites([['Produkt','Lieferant','FB Flieden','HB Schlüchtern'],
    ['Citro','Witty - 6Liter Gebinde','6','x']],0,['name','supplier','matrix','matrix'],'');
const register=siteMerge({sites:[],rows:[]},input).data;
const [r,other]=register.rows;
register.rows.forEach(completeExcel);
assert.equal(r.quantity,'6 Gebinde × 6 l = 36 l');
assert.equal(other.quantity,'');
assert.ok(excelAmount(other).review);
assert.equal(siteMerge(register,input).skipped,2);
for(const [raw,supplier,total] of [['2','Witty a 14kg','28 kg'],['3','Kanister ca.12 Kg','ca. 36 kg'],
    ['0','Flamingo - 20 kg','0 kg'],['1,5','Flasche 0,5 Liter','0,75 l'],['2','500 ml','1.000 ml']]){
    assert.ok(excelAmount({raw,supplier}).text.endsWith(total),excelAmount({raw,supplier}).text);
}
for(const supplier of ['2 x 5 kg','5 kg / 1 kg','540g - 30 Tabs','ca. 12 kg','unbekannt']){
    assert.ok(excelAmount({raw:'2',supplier}).review);
}
r.quantity='12 l manuell';completeExcel(r);
assert.equal(r.quantity,'12 l manuell');
r.product=other.product=1;r.location='Technik';
const p={id:1,pack_size:6,unit:'l',stock:[{location_id:7,packs:2},{location_id:8,packs:99}]};
function render(){
    const nodes=[];
    siteStockView({append:x=>nodes.push(x)},r,p,register);
    return nodes;
}
assert.ok(!render().some(x=>typeof x==='function'));
r.stockPlace='7';
const nodes=render();
assert.ok(nodes.some(x=>String(x).endsWith('= 12 l')));
assert.ok(!nodes.join().includes('99 Gebinde'));
nodes.find(x=>typeof x==='function')();
assert.equal(opened.place.id,7);
assert.equal(opened.before,2);
other.location='TECHNIK';
assert.equal(sitePlace(r,register,state.locations),null);
other.location='Bad';
assert.equal(sitePlace(r,register,[...state.locations,{id:8,name:'Technik'}]),null);
register.rows.push({...r});
assert.equal(sitePlace(r,register,state.locations),null);
console.log('Excel, Nachpflege, Buchungsort und Standorttrennung OK');

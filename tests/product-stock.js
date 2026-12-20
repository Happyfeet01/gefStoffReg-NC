const fs=require('fs'),assert=require('assert/strict');
(async()=>{
const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROME_BIN});
try{
const page=await browser.newPage({viewport:{width:390,height:810}});page.setDefaultTimeout(2500);page.on('pageerror',console.error);
await page.setContent(fs.readFileSync('templates/main.php','utf8').replace(/<\?php[\s\S]*?\?>/g,''));
await page.addStyleTag({path:'css/style.css'});
await page.evaluate(()=>{
window.OC={generateUrl:p=>p};window.confirm=()=>true;
let db={links:[],sites:['FB Flieden','HB'],revision:4,rows:[{name:'Citro',site:'FB Flieden',raw:'6',supplier:'Witty 6Liter',product:1,location:'Technik',quantity:'manuell'},{site:'FB Flieden',name:'Sisecarm Sodium Bicarbonat',supplier:'Stockmeier',raw:'4',product:0}]};
let stock=[{location_id:7,packs:2},{location_id:8,packs:99}];
window.fetch=async (path,options)=>{
let body=JSON.parse(options?.body?.get('payload')||'{}');
if(path.endsWith('/stock')){window.sent=body;return Response.json({after:body.packs})}
if(path.endsWith('/sites')&&body.action==='save')db={links:[],...body,revision:db.revision+1};
return Response.json(path.endsWith('/bootstrap')?{products:[{id:1,name:'Citro',stock,pack_size:20,unit:'kg'}],locations:[{id:7,name:'Technik'},{id:8,name:'Fremd'},{id:9,name:'Neu'}],permissions:{editSafety:true,stock:true,manage:true}}:path.endsWith('/sites')?db:{})}
});
await page.addScriptTag({path:'js/app.js'});
const click=name=>page.getByText(name,{exact:true}).first().click();
await page.selectOption('#inventory-site',{label:'FB Flieden'});
await click('Bearbeiten');
const box=page.locator('#editor-stock');
await box.locator('select').selectOption('7');
await box.getByText('Buchungsort bestätigen').click();
await box.locator('input:enabled').waitFor();
assert.equal(await box.locator('input').inputValue(),'2');
assert.equal(await page.evaluate(()=>window.sent),undefined);
await box.locator('input').fill('3');
assert.equal(await box.locator('strong').last().textContent(),'Gesamtmenge: 60 kg');
await box.getByText('Bestand ändern').click();
await box.getByText('Bestand gebucht.').waitFor();
const sent=await page.evaluate(()=>window.sent);
assert.deepEqual([sent.packs,sent.location_id,sent.expectedPacks,sent.site],[3,7,2,'FB Flieden']);
await page.locator('#product-dialog button.close').click();
await page.click('#site-launch');
const draft=page.locator('.site-card').filter({hasText:'Sisecarm'});
await draft.locator('input[type=search]').fill('Technik');
await draft.getByText(/Technik: 3 Gebinde/).first().waitFor();
assert.equal(await draft.locator('select').first().inputValue(),'0');
await page.click('#view-lager');
await page.selectOption('#inventory-site','');
await click('Bearbeiten');
await box.locator('select').selectOption('9');
assert.equal(await box.locator('input').inputValue(),'');
await box.locator('input').fill('2');
await box.getByText('Bestand anlegen').click();
await box.getByText('Bestand gebucht.').waitFor();
assert.equal(await page.evaluate(()=>window.sent.location_id),9);
console.log('Produkteditor: Zuordnung, Korrektur, Suche und Neuanlage OK');
}finally{await browser.close()}})()

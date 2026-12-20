const state = {permissions:{},shareRevision:null,externalShareRevision:null,products:[],locations:[],current:null,stockProduct:null,scannerControls:null,cameraTrack:null,scanning:false,torchOn:false};
const $ = id => document.getElementById(id);
const url = path => OC.generateUrl('/apps/gefahrstoffkataster'+path);
const format = n => new Intl.NumberFormat('de-DE',{maximumFractionDigits:3}).format(n);
let toastTimer;
function notice(message,error=false){const el=$('toast');el.textContent=message;el.className=(error?'error ':'')+'show';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='',4800)}
async function request(path,body,method='POST'){
  const data=new FormData();data.set('payload',JSON.stringify(body));
  const response=await fetch(url(path),{method,headers:{requesttoken:OC.requestToken},body:data});
  let result;try{result=await response.json()}catch{throw Error(`Serverantwort konnte nicht gelesen werden (HTTP ${response.status}).`)}
  if(!response.ok)throw Error(result.error||`HTTP ${response.status}`);
  return result;
}
async function load(){
  try{
    const r=await fetch(url('/api/bootstrap'));
    if(!r.ok){
      let detail='';try{const body=await r.json();detail=body.error||''}catch{}
      throw Error(`Laden fehlgeschlagen (HTTP ${r.status})${detail?': '+detail:''}.`);
    }
    const data=await r.json();state.search=data.search||{engine:'manual'};
    const label=({manual:'Browser',searxng:'SearXNG',searx_ai:'SearXNG und KI',claude:'Claude Websuche',mistral:'Mistral Websuche',openai:'OpenAI Websuche',brave:'Brave Search'})[state.search.engine];
    $('search-method').textContent='Suche über '+label+' · '+(state.search.engine==='manual'?'Öffnet einen neuen Tab.':'Der Suchdienst erhält Produktname und Hersteller. API-Kosten möglich.');
    state.products=data.products;state.locations=data.locations;state.permissions=data.permissions||{};
    $('manage-shares').hidden=!state.permissions.manage;
    $('site-launch').hidden=!state.permissions.manage;
    if(!state.permissions.manage)syncInventorySites({sites:[],rows:[]});
    if(state.permissions.manage){
        await state.archive.init();
        try{syncInventorySites(await request('/api/sites',{action:'read'}))}
        catch(error){syncInventorySites({sites:[],rows:[]});notice('Standorte nicht verfügbar: '+error.message,true)}
    }
    $('new-product').hidden=!state.permissions.editBasic;
    $('add-location').hidden=!state.permissions.manage;
    render();$('load-error').hidden=true;
  }catch(err){$('load-error-text').textContent=err.message;$('load-error').hidden=false;notice(err.message,true)}
}
function optionize(select,selected,allLabel){
  select.replaceChildren();if(allLabel)select.add(new Option(allLabel,''));
  for(const l of state.locations)select.add(new Option(l.name,String(l.id)));
  select.value=selected||'';
}
function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node}
function button(label,action){const b=el('button','',label);b.type='button';b.addEventListener('click',action);return b}
const materialKinds={chemical:'Chemikalien',consumable:'Verbrauchsmaterial',other:'Sonstiges',unclassified:'Nicht zugeordnet'};
function render(){
  const scope=inventoryScope();
  $('count-products').textContent=scope.products.length;
  $('count-hazards').textContent=scope.products.filter(x=>x.hazardous).length;
  $('count-missing').textContent=scope.products.filter(x=>x.hazardous&&!x.sds_id&&!x.sds_url).length;

  optionize($('location-filter'),$('location-filter').value,'Alle Lagerorte');
  const categories=[...new Set(scope.products.map(p=>p.category?.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
  const categoryFilter=$('category-filter'),selectedCategory=categoryFilter.value;
  categoryFilter.replaceChildren(new Option('Alle Kategorien',''),...categories.map(name=>new Option(name,name)));
  categoryFilter.value=categories.includes(selectedCategory)?selectedCategory:'';
  const q=$('search').value.trim().toLocaleLowerCase('de');const loc=$('location-filter').value;const hazard=$('hazard-filter').value;const kind=$('material-filter').value;const category=$('category-filter').value;
  const matching=state.products.filter(p=>(!state.siteIds||state.siteIds.has(p.id))&&(!kind||(p.material_kind||'unclassified')===kind)&&(!category||p.category===category)&&(!q||[p.name,p.manufacturer,p.article,p.ean,p.ufi].join(' ').toLocaleLowerCase('de').includes(q))&&(!loc||p.stock.some(s=>String(s.location_id)===loc&&s.packs>0))&&(!hazard||hazard==='hazard'&&p.hazardous||hazard==='missing'&&p.hazardous&&!p.sds_id&&!p.sds_url||hazard==='review'&&(!p.checked_at||p.sds_review?.status==='unclear')));
  const list=$('product-list');list.replaceChildren();$('empty').hidden=matching.length>0;
  if(!matching.length)$('empty').textContent=state.products.length?'Keine Produkte für diese Filter gefunden.':'Hier ist noch kein Produkt erfasst. Starte mit dem ersten Gebinde.';
  for(const p of matching){
    const card=el('article','card');const top=el('div','card-top');top.append(el('div','product-icon',p.hazardous?'!':'●'));
    const details=el('div');details.append(el('h3','',p.name),el('small','muted',[p.manufacturer,p.category].filter(Boolean).join(' · ')||'Noch keine weiteren Angaben'));
    details.append(el('span','badge',materialKinds[p.material_kind]||materialKinds.unclassified));
    if(p.hazardous)details.append(el('span','badge hazard','Gefahrstoff'));
    if(p.hazardous&&!p.sds_id&&!p.sds_url)details.append(el('span','badge warn','SDB fehlt'));
    if(p.sds_url&&!p.sds_id)details.append(el('span','badge','SDB als Herstellerlink'));
    if(p.hazardous&&!p.checked_at)details.append(el('span','badge warn','Prüfung offen'));
    top.append(details);card.append(top);
    if(state.siteIds){
        for(const row of scope.rows.filter(r=>r.product===p.id)){

            siteStockView(card,row,p,state.register);
        }
    }else{
    const total=p.stock.reduce((a,s)=>a+s.packs,0);const quantity=el('div','card-stock');quantity.append(el('strong','',`${format(total*p.pack_size)} ${p.unit}`),el('small','',`${format(total)} × ${format(p.pack_size)} ${p.unit}`));card.append(quantity);
    const places=el('div','card-locations');for(const s of p.stock.filter(s=>s.packs>0)){const place=state.locations.find(l=>l.id===s.location_id);places.append(el('span','place',`${place?.name||'?'}: ${format(s.packs)} Gebinde`))}if(!places.childElementCount)places.append(el('span','', 'Noch kein Bestand'));card.append(places);
    }
    const actions=el('div','actions');
    if(state.permissions.manage && state.register?.sites.length){
        const assigned=[...new Set(state.register.rows.filter(r=>r.product===p.id && r.site).map(r=>r.site))];
        if(!state.siteIds && assigned.length)details.append(el('small','muted',assigned.join(' · ')));
        if(!state.siteIds)actions.append(button('Standort zuordnen',()=>assignInventoryProduct(p)));
    }
    if(state.permissions.stock&&!state.siteIds)actions.append(button('Bestand ändern',()=>openStock(p)));
    const mayEdit=state.permissions.editSafety||(state.permissions.editBasic&&!p.hazardous&&['consumable','other'].includes(p.material_kind));
    actions.append(button(mayEdit?'Bearbeiten':'Ansehen',()=>openProduct(p)));
    if(p.sds_review)details.append(el('span','badge'+(p.sds_review.status==='unclear'?' warn':''),sdsReviewLabel(p.sds_review.status)));
    if(p.sds_id){const link=el('a','', 'SDB herunterladen ↗');link.href=url(`/api/files/${p.sds_id}`);link.target='_blank';link.rel='noopener';actions.append(link)}
    if(p.source_url){const link=el('a','', 'Herstellerseite ↗');link.href=p.source_url;link.target='_blank';link.rel='noopener noreferrer';actions.append(link)}
    if(p.sds_url){const link=el('a','', 'SDB beim Hersteller ↗');link.href=p.sds_url;link.target='_blank';link.rel='noopener noreferrer';actions.append(link)}
    if(p.pmb_url){const link=el('a','', 'Produktmerkblatt ↗');link.href=p.pmb_url;link.target='_blank';link.rel='noopener noreferrer';actions.append(link)}
    for(const photo of p.photos||[]){const link=el('a','', 'Foto herunterladen ↗');link.href=url(`/api/files/${photo.id}`);link.target='_blank';link.rel='noopener';actions.append(link)}
    card.append(actions);
    if(state.permissions.manage)card.append(stockHistory(p,scope.rows));
    list.append(card);
  }
}
function show(id){
  if(id==='product-dialog'){$('gsk-app').classList.add('editor-open');$(id).show();$('dialog-title').focus();return}
  $(id).showModal();
}
function close(id){$(id).close();if(id==='scan-dialog')stopScanner()}
function editInventory(p){
    const box=$('editor-stock');
    box.replaceChildren();box.hidden=!p;
    if(!p)return;
    const site=$('inventory-site').value;
    const register=state.register;
    const rows=site?register.rows.filter(r=>r.site===site && r.product===p.id):[];
    const places=site?rows.map(r=>{
        const place=sitePlace(r,register,state.locations);
        return place && r.stockPlace===String(place.id)?place:null;
    }).filter(Boolean):state.locations;
    box.append(el('legend','',site?'Bestand · '+site:'Bestand'));
    const overview=el('div','hint');
    function list(){
        overview.replaceChildren(el('strong','','Gebucht · alle Standorte'));
        const lines=bookedPlaces(p);
        for(const line of lines)overview.append(el('div','',line));
        if(!lines.length)overview.append(el('div','','Noch keine Buchungen'));
    }
    list();box.append(overview);
    if(!state.permissions.stock)return;
    const grid=el('div','grid');
    const select=el('select'),count=el('input');
    count.type='number';count.min='0';count.max='1000000';count.step='0.001';
    count.inputMode='decimal';count.placeholder='Anzahl';
    // The separate booking action must not block saving product metadata.
    count.setAttribute('form','stock-editor-independent');
    const locationLabel=el('label','','Lagerort'),amountLabel=el('label','','Gebindeanzahl');
    locationLabel.append(select);amountLabel.append(count);grid.append(locationLabel,amountLabel);
    select.add(new Option('Lagerort wählen …',''));
    for(const place of places)select.add(new Option(place.name,String(place.id)));
    const existing=places.filter(l=>p.stock.some(s=>s.location_id===l.id));
    if(places.length===1)select.value=String(places[0].id);
    else if(existing.length===1)select.value=String(existing[0].id);
    const total=el('strong'),status=el('div','hint');
    status.setAttribute('role','status');
    const book=button('Bestand buchen',async()=>{
        const place=places.find(l=>l.id===Number(select.value));
        if(!place || !count.value || !count.reportValidity())return;
        const f=$('product-form').elements;
        if(Number(f.pack_size.value)!==Number(p.pack_size)||f.unit.value!==p.unit){
            status.textContent='Geänderte Gebindegröße oder Einheit zuerst als Produkt speichern.';return;
        }
        const packs=Number(count.value);
        const entry=p.stock.find(s=>s.location_id===place.id);
        const before=entry?.packs??0;
        if(!confirm([p.name,site,place.name].filter(Boolean).join(' · ')+'\nBestand von '+format(before)+' auf '+format(packs)+' Gebinde setzen?'))return;
        book.disabled=select.disabled=count.disabled=true;
        const save=$('save-product'),disabled=save.disabled;
        save.disabled=true;
        try{
            const result=await request('/api/stock',{product_id:p.id,location_id:place.id,action:'set',packs,
                expectedPacks:before,note:'Bestandsaufnahme im Produkteditor',...(site?{site,siteRevision:register.revision}:{})});
            if(result.after!==packs)throw Error('Buchung nicht bestätigt.');
            if(entry)entry.packs=result.after;
            else p.stock.push({location_id:place.id,packs:result.after});
            if(state.products.includes(p))render();
            list();sync();status.textContent='Bestand gebucht.';
        }catch(error){status.textContent=error.message+' Bitte Bestand vor erneutem Buchen prüfen.'}
        finally{if(state.current===p && book.isConnected){save.disabled=disabled;select.disabled=count.disabled=false;preview()}}
    });
    function preview(){
        const valid=!!select.value && count.value!=='' && count.validity.valid;
        total.textContent=valid?'Gesamtmenge: '+format(Number(count.value)*p.pack_size)+' '+p.unit:'';
        book.disabled=!valid;
    }
    function sync(){
        const entry=p.stock.find(s=>s.location_id===Number(select.value));
        count.value=entry?.packs??'';count.disabled=!select.value;
        book.textContent=entry?'Bestand ändern':'Bestand anlegen';
        status.textContent='';preview();
    }
    select.onchange=sync;count.oninput=preview;
    count.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();book.click()}};
    box.append(grid,total,book,status,el('small','hint','Bestand separat buchen. „Produkt speichern“ ändert nur die Produktdaten.'));
    if(site && !places.length){
        if(rows.length===1 && state.permissions.manage){
            const row=rows[0];
            const candidates=state.locations.filter(place=>{
                const next={...row,location:place.name};
                const draft={...register,rows:register.rows.map(r=>r===row?next:r)};
                return sitePlace(next,draft,state.locations)?.id===place.id;
            });
            const bind=button('Buchungsort bestätigen',async()=>{
                const place=candidates.find(l=>l.id===Number(select.value));
                if(!place || !confirm(place.name+' für '+p.name+' am Standort '+site+' bestätigen? Der bisherige Eintrag „'+(row.location||'leer')+'“ wird ersetzt. Keine Mengenbuchung.'))return;
                const draft=structuredClone(register);
                Object.assign(draft.rows[register.rows.indexOf(row)],{location:place.name,stockPlace:String(place.id)});
                bind.disabled=true;
                try{
                    const saved=await storeSiteDraft(draft);
                    syncInventorySites(saved);render();
                    if(state.current===p && bind.isConnected)editInventory(p);
                }catch(error){status.textContent=error.message;bind.disabled=false}
            });
            for(const place of candidates)select.add(new Option(place.name,String(place.id)));
            select.onchange=()=>{bind.disabled=!select.value};
            bind.disabled=true;
            box.append(bind);
        }
        box.append(button('Zur Standortzuordnung',()=>{
            if(confirm('Produkteditor schließen? Ungespeicherte Eingaben gehen verloren.')){
                close('product-dialog');$('site-launch').click();
            }
        }));
    }
    sync();
    if(!places.length)status.textContent=site?'Lagerort auswählen und bestätigen. Bei mehrdeutiger Zuordnung zuerst unter Standorte klären.':'Zuerst einen Lagerort anlegen.';
}

function openProduct(p=null,fromSite=null){
  state.fromSite=fromSite;
  state.formRevision=(state.formRevision||0)+1;
  $('pmb-research-result').hidden=true;$('pmb-research-result').replaceChildren();
  state.current=p;
  const f=$('product-form');f.reset();$('photo-gallery').value='';$('photo-camera').value='';$('sds-file').value='';
  $('lookup-result').hidden=true;$('lookup-result').replaceChildren();
  $('source-result').hidden=true;$('source-result').replaceChildren();
  $('sds-research-result').hidden=true;$('sds-research-result').replaceChildren();
  const canSafety=!!state.permissions.editSafety;
  const canEdit=canSafety||!!state.permissions.editBasic&&(!p||(!p.hazardous&&['consumable','other'].includes(p.material_kind)));
  $('dialog-title').textContent=p?(canEdit?'Produkt bearbeiten':'Produkt ansehen'):'Produkt erfassen';$('initial-stock').hidden=!!p;
  $('initial-packs').required=!p;$('initial-location').required=!p;
  optionize($('initial-location'),String(state.locations[0]?.id||''));
  if(p){for(const name of ['name','manufacturer','article','ean','ufi','category','use_area','pack_size','unit','classification','ghs','signal','h_statements','storage_note','sds_date','checked_at','source_url','sds_url','pmb_url']){
    const field=f.elements[name],value=p[name]??'';
    if(field.tagName==='SELECT'&&value&&!Array.from(field.options).some(option=>option.value===String(value)))field.add(new Option(String(value),String(value)));
    field.value=value;
  }f.elements.hazardous.checked=!!p.hazardous}
  f.elements.material_kind.value=p?.material_kind||(!canSafety&&canEdit?'consumable':'unclassified');
  const links=$('current-files');links.replaceChildren();
  if(p?.sds_id){const a=el('a','', 'Vorhandenes SDB ↗');a.href=url(`/api/files/${p.sds_id}`);a.target='_blank';a.rel='noopener';links.append(a)}
  for(const photo of p?.photos||[]){const a=el('a','',photo.filename+' ↗');a.href=url(`/api/files/${photo.id}`);a.target='_blank';a.rel='noopener';links.append(a)}
  setupSdsAnalysis();
  for(const control of f.querySelectorAll('.form-section input,.form-section select,.form-section textarea,.form-section button')){
    const section=control.closest('.form-section');
    control.disabled=!canEdit||(!canSafety&&section?.id!=='product-basics');
  }
  // Stock editors may attach photos to explicitly categorized non-hazardous materials.
  if(canEdit&&!canSafety){$('photo-gallery').disabled=false;$('photo-camera').disabled=false}
  if(fromSite){
    const row=fromSite.row;
    $('dialog-title').textContent='Produkt für '+(row.site||'Entwurf')+' anlegen';
    $('initial-stock').hidden=true;
    $('initial-packs').required=$('initial-location').required=false;
    for(const [name,value] of Object.entries({name:row.name,manufacturer:row.maker,article:row.article,ean:row.ean,ufi:row.ufi,use_area:row.purpose})){
        f.elements[name].value=value||'';
    }
    const pack=/^(\d+(?:[,.]\d+)?)\s*(kg|g|l|ml|Stück)$/i.exec(effectivePack(row));
    f.elements.unit.value='';
    if(pack){
        f.elements.pack_size.value=pack[1].replace(',','.');
        f.elements.unit.value=pack[2].toLowerCase()==='stück'?'Stück':pack[2].toLowerCase();
    }
    links.append(el('p','hint',[row.supplier,row.pack,'Einheit und Gefahrstoffstatus prüfen. Keine Anfangsbuchung.'].filter(Boolean).join(' · ')));
  }
  editInventory(p);
  $('save-product').hidden=!canEdit;
  show('product-dialog');
}
function lookupMessage(message){const box=$('lookup-result');box.replaceChildren(el('p','',message));box.hidden=false;box.scrollIntoView({block:'nearest',behavior:'smooth'});return box}
function sourceMessage(message){const box=$('source-result');box.replaceChildren(el('p','',message));box.hidden=false;box.scrollIntoView({block:'nearest',behavior:'smooth'});return box}
function sdsMessage(message){const box=$('sds-research-result');box.replaceChildren(el('p','',message));box.hidden=false;box.scrollIntoView({block:'nearest',behavior:'smooth'});return box}
async function lookupEan(){
  const ean=$('product-form').elements.ean.value.trim();
  if(!/^[0-9]{8,14}$/.test(ean)){lookupMessage('Bitte zuerst eine EAN/GTIN mit 8 bis 14 Ziffern scannen oder eingeben.');return}
  const button=$('lookup-button');button.disabled=true;
  lookupMessage('Suche im eigenen Bestand …');
  try{
    const response=await fetch(url('/api/lookup/'+encodeURIComponent(ean)));
    const data=await response.json();if(!response.ok)throw Error(data.error||`HTTP ${response.status}`);
    if($('product-form').elements.ean.value.trim()!==ean)return;
    if(data.match==='local'){
      const box=lookupMessage('Dieses Produkt ist bereits im eigenen Bestand: '+data.name+'.');
      const existing=state.products.find(p=>p.id===data.id);
      if(existing)box.append(buttonElement('Vorhandenes Produkt öffnen',()=>{close('product-dialog');openProduct(existing)}));
    }else{
      const box=lookupMessage('Dieses Produkt ist noch nicht im eigenen Bestand.');
      const link=el('a','', 'EAN im Web suchen ↗');link.href=browserBase(state.search)+encodeURIComponent('"'+ean+'" Produkt Hersteller');link.target='_blank';link.rel='noopener noreferrer';box.append(link);
    }
  }catch(err){
    const box=lookupMessage(err.message);
    const link=el('a','', 'EAN im Web suchen ↗');link.href=browserBase(state.search)+encodeURIComponent('"'+ean+'" Produkt Hersteller');link.target='_blank';link.rel='noopener noreferrer';box.append(link);
  }finally{button.disabled=false}
}
function buttonElement(label,action){const b=button(label,action);b.className='secondary';return b}
let sdsAnalysisGeneration=0;
function sdsReviewLabel(status){return {classified:'SDB: gefährlich eingestuft',not_classified:'SDB: nicht als gefährlich eingestuft',unclear:'SDB: Prüfung erforderlich'}[status]||'SDB: Prüfung erforderlich'}
function setupSdsAnalysis(){
  sdsAnalysisGeneration++;
  let area=$('sds-analysis');
  if(!area){
    area=el('div','full sds-analysis');area.id='sds-analysis';
    const anchor=$('sds-file').closest('label')||$('sds-file');anchor.after(area);
  }
  area.replaceChildren();
  const form=$('product-form');form.sdsReview=state.current?.sds_review||null;
  form.sdsDraft=null;
  form.sdsReviewSource=form.elements.sds_url.value.trim();
  form.sdsReviewIdentity=[form.elements.name.value,form.elements.manufacturer.value];
  if(form.sdsReview)area.append(el('p','hint',`${sdsReviewLabel(form.sdsReview.status)} · ${form.sdsReview.filename} · Prüfvermerk vom ${form.sdsReview.reviewed_at.slice(0,10)}. Bei geändertem SDB erneut auswerten.`));
  const result=el('div','lookup-result');result.hidden=true;result.setAttribute('aria-live','polite');
  const analyze=async(forceLink=false)=>{
    const file=$('sds-file').files?.[0],savedId=state.current?.sds_id;
    const sourceUrl=form.elements.sds_url.value.trim();
    const useLink=!!sourceUrl&&(forceLink||(!file&&!savedId));
    result.hidden=false;result.replaceChildren();
    if(forceLink&&!sourceUrl){result.append(el('p','','Bitte zuerst den direkten SDB-Link beim Hersteller eintragen.'));return}
    if(forceLink&&file){result.append(el('p','','Bitte zuerst die PDF-Dateiauswahl leeren, um stattdessen den Herstellerlink zu aktualisieren.'));return}
    if(!file&&!savedId&&!useLink){result.append(el('p','','Bitte einen SDB-Link eintragen oder ein SDB-PDF auswählen.'));return}
    if(file&&file.size>15*1024*1024){result.append(el('p','','Das SDB darf maximal 15 MB groß sein.'));return}
    const generation=++sdsAnalysisGeneration;
    const identity=[form.elements.name.value,form.elements.manufacturer.value];
    const data=new FormData();if(file)data.set('file',file,file.name);else if(useLink)data.set('source_url',sourceUrl);else data.set('file_id',String(savedId));
    action.disabled=true;refresh.disabled=true;result.append(el('p','',useLink?'SDB wird vom Herstellerlink lokal geladen und ausgewertet …':'Lokales SDB wird ausgewertet. OCR kann etwas dauern …'));
    let previewUrl;
    try{
      const response=await fetch(url('/api/sds-analysis'),{method:'POST',headers:{requesttoken:OC.requestToken},body:data});
      const analysis=await response.json();if(!response.ok)throw Error(analysis.error||`HTTP ${response.status}`);
      if(generation!==sdsAnalysisGeneration)return;
      if(useLink&&form.elements.sds_url.value.trim()!==sourceUrl){result.replaceChildren(el('p','','SDB-Link geändert. Bitte erneut auswerten.'));return}
      if(form.sdsReview?.sha256!==analysis.sha256)form.sdsReview=null;
      form.sdsDraft=analysis.draft_token?{token:analysis.draft_token,sourceUrl}:null;
      result.replaceChildren();
      const statuses={classified:'Als gefährlich eingestuft laut erkanntem SDB-Text',not_classified:'Hinweis: laut SDB nicht als gefährlich eingestuft',unclear:'Keine eindeutige Aussage – Prüfung erforderlich'};
      result.append(el('strong','',analysis.extraction_error?'PDF lokal verfügbar – Textauswertung nicht verfügbar':statuses[analysis.status]||statuses.unclear));
      result.append(el('p','',analysis.notice));
      result.append(el('p','',`${analysis.filename} · geprüft werden nur die ersten ${analysis.page_limit} Seiten${analysis.ocr_pages.length?' · OCR auf Seite '+analysis.ocr_pages.join(', '):''}.`));
      const original=el('a','','Original-SDB öffnen ↗');
      if(analysis.draft_token)original.href=url(`/api/sds-preview/${encodeURIComponent(analysis.draft_token)}`);
      else if(file){previewUrl=URL.createObjectURL(file);original.href=previewUrl}else original.href=url(`/api/files/${savedId}`);
      original.target='_blank';original.rel='noopener noreferrer';result.append(original);
      const confirmed=el('label','checkbox'),confirmation=el('input');confirmation.type='checkbox';
      confirmed.append(confirmation,document.createTextNode(' Produkt, Hersteller und SDB-Version im Original geprüft'));result.append(confirmed);
      const recordReview=()=>{
        if(!confirmation.checked){notice('Bitte zuerst Produkt, Hersteller und SDB-Version bestätigen.',true);return false}
        if(generation!==sdsAnalysisGeneration||identity[0]!==form.elements.name.value||identity[1]!==form.elements.manufacturer.value||(useLink&&form.elements.sds_url.value.trim()!==sourceUrl)){notice('Produkt oder SDB geändert. Bitte erneut auswerten.',true);return false}
        form.sdsReview={status:analysis.status,filename:analysis.filename,sha256:analysis.sha256,reviewed_at:new Date().toISOString()};form.sdsReviewIdentity=identity;form.sdsReviewSource=sourceUrl;return true;
      };
      result.append(buttonElement('Ergebnis als Prüfvermerk übernehmen',()=>{if(recordReview())notice('Prüfvermerk übernommen. Bitte Produkt speichern.')}));
      const labels={classification:'Einstufung',signal:'Signalwort',ghs:'GHS-Codes',h_statements:'H-/EUH-Sätze'};
      for(const suggestion of analysis.suggestions){
        if(!labels[suggestion.field])continue;
        const card=el('div','research-match');card.append(el('strong','',labels[suggestion.field]));
        card.append(el('span','',`Bisher: ${form.elements[suggestion.field].value||'–'}`));
        card.append(el('span','',`Vorschlag: ${suggestion.value}`));
        for(const evidence of suggestion.evidence)card.append(el('small','',`Seite ${evidence.page}: ${evidence.text}`));
        card.append(buttonElement('Geprüften Vorschlag übernehmen',()=>{
          if(!recordReview())return;
          form.elements[suggestion.field].value=suggestion.value;
          notice('Vorschlag ins Formular übernommen. Zum dauerhaften Übernehmen Produkt speichern.');
        }));result.append(card);
      }
      if(analysis.status==='classified')result.append(buttonElement('Nach Prüfung als Gefahrstoff markieren',()=>{
        if(!recordReview())return;
        form.elements.hazardous.checked=true;notice('Gefahrstoff im Formular markiert. Bitte Produkt speichern.');
      }));
      const evidence=el('details');evidence.append(el('summary','','Erkannter Abschnitt 2 mit Seitenangaben'));
      for(const line of analysis.evidence)evidence.append(el('p','',`Seite ${line.page}: ${line.text}`));
      if(!analysis.evidence.length)evidence.append(el('p','','Abschnitt 2 wurde nicht erkannt. Keine automatische Entwarnung möglich.'));
      result.append(evidence);
      // Revoke the local preview when a new analysis/form replaces this result.
      if(previewUrl){const objectUrl=previewUrl;const observer=new MutationObserver(()=>{if(!original.isConnected){URL.revokeObjectURL(objectUrl);observer.disconnect()}});observer.observe(area,{childList:true,subtree:true})}
    }catch(err){if(generation===sdsAnalysisGeneration)result.replaceChildren(el('p','',err.message))}
    finally{action.disabled=false;refresh.disabled=false}
  };
  const action=buttonElement('SDB auswerten',()=>analyze());
  const refresh=buttonElement('SDB vom Link aktualisieren',()=>analyze(true));
  form.analyzeNewLink=()=>analyze(true);
  const tools=el('div','lookup-tools');tools.append(action,refresh);
  area.append(tools,el('p','hint','Dateiauswahl → gespeichertes PDF → Herstellerlink. Beim Speichern wird die heruntergeladene Kopie hinterlegt; der Link bleibt erhalten.'),result);
  $('sds-file').onchange=()=>{sdsAnalysisGeneration++;form.sdsReview=null;form.sdsDraft=null;result.hidden=true;result.replaceChildren()};
  form.elements.sds_url.oninput=()=>{sdsAnalysisGeneration++;form.sdsReview=null;form.sdsDraft=null;result.hidden=true;result.replaceChildren()};
}
function normalText(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de').replace(/[^a-z0-9]+/g,' ').trim()}
async function preparedLabelPhoto(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))return file;
  const objectUrl=URL.createObjectURL(file);
  try{
    const photo=new Image();photo.src=objectUrl;await photo.decode();
    const cropWidth=Math.round(photo.naturalWidth*.82),cropHeight=Math.round(photo.naturalHeight*.78);
    const scale=Math.min(2,2400/cropWidth,3000/cropHeight);
    const canvas=document.createElement('canvas');canvas.width=Math.round(cropWidth*scale);canvas.height=Math.round(cropHeight*scale);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Bildverarbeitung nicht verfügbar');
    ctx.drawImage(photo,Math.round((photo.naturalWidth-cropWidth)/2),Math.round((photo.naturalHeight-cropHeight)/2),cropWidth,cropHeight,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<pixels.data.length;i+=4){
      const gray=.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2];
      const value=Math.max(0,Math.min(255,(gray-128)*1.35+140));
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;
    }
    ctx.putImageData(pixels,0,0);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
    if(!blob)throw Error('Bild konnte nicht vorbereitet werden');
    return new File([blob],'etikett-optimiert.jpg',{type:'image/jpeg'});
  }finally{URL.revokeObjectURL(objectUrl)}
}
function labelSuggestions(lines){
  const text=normalText(lines.join(' '));
  const scored=state.products.map(p=>{
    const name=normalText(p.name),manufacturer=normalText(p.manufacturer),article=normalText(p.article),ean=String(p.ean||'').trim();
    const nameTokens=name.split(' ').filter(word=>word.length>=4&&!['witty','flamingo','aqua','pool','chlor','wasser','reiniger'].includes(word));
    const nameSeen=name.length>=7&&new RegExp('(?:^| )'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?: |$)').test(text);
    const manufacturerSeen=manufacturer.length>=4&&text.includes(manufacturer);
    const articleSeen=article.length>=5&&new RegExp('(?:^| )'+article.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?: |$)').test(text);
    const eanSeen=ean.length>=8&&new RegExp('(?:^| )'+ean+'(?: |$)').test(text);
    const tokenSeen=nameTokens.length>0&&nameTokens.every(word=>text.split(' ').includes(word));
    const score=eanSeen?100:articleSeen&&manufacturerSeen?95:nameSeen&&manufacturerSeen?90:nameSeen?78:tokenSeen&&manufacturerSeen?72:0;
    return {product:p,score};
  }).filter(item=>item.score>=72).sort((a,b)=>b.score-a.score).slice(0,3);
  const manufacturer=/flamingo|fwt gmbh/i.test(text)?'FWT GmbH Flamingo water technology':/witty/i.test(text)?'Witty':/aquatec/i.test(text)?'AquaTec':'';
  const plausible=lines.map(line=>line.trim()).filter(line=>{
    const clean=normalText(line);
    return clean.length>=5&&clean.length<=75&&/[a-z]{4}/i.test(clean)&&!/(anwendung|dosierung|gefahr|achtung|gmbh|telefon|www |schutz|schwimm|beckenwasser|trinkwasser|lager|produkt darf|desinfektion|abgerufen)/i.test(clean);
  });
  let name=plausible.find(line=>/[®™]/.test(line))||plausible.find(line=>/\b(?:witty|liqui|aqua|pool)\b/i.test(line))||'';
  if(!name&&/sp[uü]lmittel/i.test(text)&&/zitrone/i.test(text))name='Geschirrspülmittel Zitrone';
  if(name&&lines.some(line=>/^ja!/i.test(line.trim())))name='ja! '+name;
  const pack=lines.map(line=>line.match(/\b(?:inhalt|nettoinhalt|gebinde(?:groesse|größe)?|fuellmenge|füllmenge)\s*:?\s*(\d+(?:[,.]\d+)?)\s*(kg|l|ml|g)\b/i)||line.trim().match(/^(\d+(?:[,.]\d+)?)\s*(kg|l|ml|g)$/i)).find(Boolean);
  return {scored,manufacturer,name:name.replace(/[®™]/g,'').trim(),pack:pack?{size:pack[1].replace(',','.'),unit:pack[2].toLowerCase()}:null};
}
$('lookup-button').addEventListener('click',lookupEan);
function browserBase(prefs={}){
  const bases={duckduckgo:'https://duckduckgo.com/?q=',google:'https://www.google.com/search?q=',bing:'https://www.bing.com/search?q=',startpage:'https://www.startpage.com/sp/search?query='};
  if(prefs.browser==='custom'){
    try{
      const u=new URL(prefs.browserUrl);
      if(u.protocol==='https:' && u.pathname.endsWith('/search') && !u.username && !u.password && !u.search && !u.hash)return u.href+'?q=';
    }catch{}
  }
  return bases[prefs.browser]||bases.duckduckgo;
}
function browserLookup(prefs,mode,query,manufacturer){
  const terms=prefs.language==='en'?{product:'manufacturer product',sds:'safety data sheet PDF',pmb:'technical data sheet PDF'}:
      {product:'Hersteller Produkt',sds:'Sicherheitsdatenblatt PDF',pmb:'Produktdatenblatt technisches Merkblatt PDF'};
  return browserBase(prefs)+encodeURIComponent([query,manufacturer,terms[mode],prefs.country].filter(Boolean).join(' '));
}
const researchCache=new Map();
async function findDocuments(body){
  const key=JSON.stringify([state.search,body]);
  const cached=researchCache.get(key);
  if(cached && Date.now()-cached.at<300000)return {...cached.data,cached:true};
  const data=await request('/api/research',body);
  if(data.documents?.length||data.matches?.length){
    if(researchCache.size>=24)researchCache.delete(researchCache.keys().next().value);
    researchCache.set(key,{data,at:Date.now()});
  }
  return data;
}
function searchMessage(mode,text){
  if(mode==='product')return lookupMessage(text);
  if(mode==='sds')return sdsMessage(text);
  const box=$('pmb-research-result');
  box.replaceChildren(el('p','',text));box.hidden=false;return box;
}
function externalSearchLink(box,label,url){
  const link=el('a','',label);
  link.href=url;link.target='_blank';link.rel='noopener noreferrer';
  box.append(link);
}
async function researchProduct(mode){
  const f=$('product-form');
  const query=f.elements.name.value.trim(),manufacturer=f.elements.manufacturer.value.trim();
  const prefs=state.search||{engine:'manual'};
  const manual=browserLookup(prefs,mode,query,manufacturer);
  if(query.length<2){searchMessage(mode,'Bitte zuerst den Produktnamen eingeben.');return}
  const fallback=box=>externalSearchLink(box,'Im Browser suchen ↗',manual);
  if(prefs.engine==='manual'){
    window.open(manual,'_blank','noopener,noreferrer');
    fallback(searchMessage(mode,'Bitte das Original prüfen und den passenden Link einfügen.'));
    return;
  }
  const action=$(mode==='product'?'research-button':mode+'-research-button');
  const revision=state.formRevision;
  const current=()=>revision===state.formRevision && f.elements.name.value.trim()===query && f.elements.manufacturer.value.trim()===manufacturer;
  action.disabled=true;
  searchMessage(mode,'Suche nach passenden Quellen …');
  try{
    let result;
    try{result=await findDocuments({query,manufacturer,mode})}
    catch(error){
      if(!current()||!prefs.fallback||prefs.fallback===prefs.engine||
        !confirm(error.message+'\nProdukt und Hersteller an '+prefs.fallback+' senden? API-Kosten möglich.'))throw error;
      result=await findDocuments({query,manufacturer,mode,fallback:true});
      result={...result,via:prefs.fallback};
    }
    if(!current()){if(revision===state.formRevision)searchMessage(mode,'Die Suchangaben haben sich geändert. Bitte erneut suchen.');return}
    const found=result.documents?.length||result.matches?.length;
    const box=searchMessage(mode,(result.via?'Über '+result.via+' · ':'')+(result.cached?'Zwischengespeicherte Treffer · ':'')+(found?'Originalquelle, Variante, Gebinde und Dokumentdatum vor der Übernahme prüfen.':'Keine passenden Quellen gefunden.'));
    fallback(box);
    const field=f.elements[({product:'source_url',sds:'sds_url',pmb:'pmb_url'})[mode]];
    const use=(link)=>{
      if(!current()){notice('Produkt geändert. Bitte erneut suchen.',true);return false}
      if(field.value && field.value!==link && !confirm('Gespeicherten Link im Formular ersetzen?'))return false;
      field.value=link;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      searchMessage(mode,'Link eingefügt. Bei Dokumenten bitte den direkten PDF-Link prüfen und das Produkt speichern.');
      return true;
    };
    for(const match of result.matches||[]){
      const link=mode==='sds'?match.sds_url:match.source_url;
      if(!link)continue;
      const card=el('div','research-match');
      card.append(el('strong','',match.name),el('span','',[match.manufacturer,match.article,match.pack_size&&format(match.pack_size)+' '+match.unit].filter(Boolean).join(' · ')));
      if(mode==='product'){
        if(!match.manufacturer)card.append(el('small','','Hersteller unbekannt'));
        if(match.supplier)card.append(el('small','','Lieferant: '+match.supplier));
        if(match.address)card.append(el('small','',match.address));
        if(match.ean)card.append(el('small','','EAN: '+match.ean));
        for(const [key,label] of [['sds','Sicherheitsdatenblatt'],['pmb','Produktmerkblatt']]){
          const url=match[key+'_url'];
          if(url)externalSearchLink(card,label+' · '+(match[key+'_date']||'Stand unbekannt')+' ↗',url);
        }
      }
      if(match.match_note)card.append(el('small','',match.match_note));
      externalSearchLink(card,'Quelle prüfen ↗',link);
      card.append(buttonElement(mode==='sds'?'Geprüften SDB-Link übernehmen':'Diese Variante übernehmen',()=>{
        if(!use(link)||mode!=='product')return;
        f.elements.name.value=match.name;
        if(match.ean&&!f.elements.ean.value)f.elements.ean.value=match.ean;
        for(const [key,label] of [['sds_url','Sicherheitsdatenblatt'],['pmb_url','Produktmerkblatt']]){
          const target=f.elements[key];
          if(match[key] && !target.value && confirm(label+' geprüft? Link ins Formular übernehmen?\n'+match[key])){
            target.value=match[key];
            target.dispatchEvent(new Event('input',{bubbles:true}));
            if(key==='sds_url' && prefs.autoSds)f.analyzeNewLink?.();
          }
        }
        if(match.manufacturer)f.elements.manufacturer.value=match.manufacturer;
        if(match.article)f.elements.article.value=match.article;
        if(match.pack_size){f.elements.pack_size.value=match.pack_size;f.elements.unit.value=match.unit}
      }));
      box.append(card);
    }
    for(const item of result.documents||[]){
      const card=el('div','research-match');
      externalSearchLink(card,(item.title||item.url)+' ↗',item.url);
      card.append(el('small','',new URL(item.url).hostname));
      if(item.snippet)card.append(el('p','',item.snippet.slice(0,320)));
      card.append(buttonElement(mode==='product'?'Quellenlink einfügen':'Geprüften PDF-Link einfügen',()=>use(item.url)));
      box.append(card);
    }
  }catch(err){
    if(current())fallback(searchMessage(mode,err.message));
  }finally{action.disabled=false}
}
$('research-button').addEventListener('click',()=>researchProduct('product'));
$('sds-research-button').addEventListener('click',()=>researchProduct('sds'));
$('pmb-research-button').addEventListener('click',()=>researchProduct('pmb'));
$('manufacturer-search').addEventListener('click',()=>{
  const f=$('product-form');const terms=[f.elements.article.value,f.elements.name.value,f.elements.manufacturer.value].map(x=>x.trim()).filter(Boolean);
  if(!terms.length){sourceMessage('Bitte erst Produktname, Artikelnummer oder Hersteller eingeben.');return}
  window.open(browserBase(state.search)+encodeURIComponent(terms.join(' ')), '_blank', 'noopener,noreferrer');
  sourceMessage('Öffne die passende Herstellerseite im Suchergebnis und kopiere deren Link in das Feld „Link zur Herstellerseite“.');
});
$('source-preview').addEventListener('click',async()=>{
  const f=$('product-form');const source=f.elements.source_url.value.trim();
  if(!source){sourceMessage('Bitte zuerst den Link einer Herstellerseite einfügen.');return}
  const action=$('source-preview');action.disabled=true;action.textContent='Lese …';sourceMessage('Herstellerseite wird gelesen …');
  try{
    const data=await request('/api/source-preview',{url:source});
    if(f.elements.source_url.value.trim()!==source)return;
    const box=sourceMessage('Vorschlag von der Herstellerseite: '+[data.name,data.article,data.pack_size&&`${data.pack_size} ${data.unit}`].filter(Boolean).join(' · ')+'. Bitte mit dem Gebinde vergleichen.');
    box.append(buttonElement('Stammdaten übernehmen',()=>{
      if(data.name)f.elements.name.value=data.name;
      if(data.manufacturer)f.elements.manufacturer.value=data.manufacturer;
      if(data.article)f.elements.article.value=data.article;
      if(data.pack_size){f.elements.pack_size.value=data.pack_size;f.elements.unit.value=data.unit}
      if(data.sds_url)f.elements.sds_url.value=data.sds_url;
      if(data.pmb_url)f.elements.pmb_url.value=data.pmb_url;
      const result=sourceMessage('Stammdaten übernommen. Variante und SDB-Link prüfen; GHS und H-Sätze anhand des SDB eintragen.');
      if(data.sds_url){const link=el('a','', 'Hersteller-SDB öffnen ↗');link.href=data.sds_url;link.target='_blank';link.rel='noopener noreferrer';result.append(link)}
      if(data.pmb_url){const link=el('a','', 'Produktmerkblatt öffnen ↗');link.href=data.pmb_url;link.target='_blank';link.rel='noopener noreferrer';result.append(link)}
    }));
    const link=el('a','', 'Herstellerseite ansehen ↗');link.href=data.source_url;link.target='_blank';link.rel='noopener noreferrer';box.append(link);
  }catch(err){sourceMessage('Einlesen fehlgeschlagen: '+err.message)}finally{action.disabled=false;action.textContent='Herstellerseite einlesen'}
});
$('product-form').elements.ean.addEventListener('change',()=>{if($('product-form').elements.ean.value.trim())lookupEan()});
$('label-button').addEventListener('click',()=>$('label-input').click());
$('label-input').addEventListener('change',async event=>{
  const file=event.currentTarget.files?.[0];if(!file)return;
  const box=lookupMessage('Etiketttext wird auf deinem Nextcloud-Server erkannt …');
  try{
    let ocrFile=file;
    try{ocrFile=await preparedLabelPhoto(file)}catch{ocrFile=file}
    const data=new FormData();data.set('file',ocrFile,ocrFile.name);
    const response=await fetch(url('/api/label'),{method:'POST',headers:{requesttoken:OC.requestToken},body:data});
    const result=await response.json();if(!response.ok)throw Error(result.error||`HTTP ${response.status}`);
    const lines=result.lines||[];
    box.replaceChildren(el('p','',lines.length?'Etikett erkannt. Bitte Produkt und Variante am Gebinde prüfen.':'Kein lesbarer Text gefunden. Bitte ein scharfes Foto aufnehmen oder Angaben selbst eintragen.'));
    if(lines.length){
      const suggestion=labelSuggestions(lines);
      for(const {product} of suggestion.scored){
        const detail=[product.name,product.manufacturer,product.pack_size&&`${format(product.pack_size)} ${product.unit}`].filter(Boolean).join(' · ');
        box.append(buttonElement(`Im Bestand gefunden: ${detail} → Menge buchen`,()=>{close('product-dialog');openStock(product);$('stock-packs').focus()}));
      }
      if(suggestion.name||suggestion.manufacturer||suggestion.pack){
        const f=$('product-form');
        if(!state.current&&!suggestion.scored.length){
          if(suggestion.name&&!f.elements.name.value.trim())f.elements.name.value=suggestion.name;
          if(suggestion.manufacturer&&!f.elements.manufacturer.value.trim())f.elements.manufacturer.value=suggestion.manufacturer;
          if(suggestion.pack&&!f.elements.pack_size.value){f.elements.pack_size.value=suggestion.pack.size;f.elements.unit.value=suggestion.pack.unit}
        }
        const details=[suggestion.name,suggestion.manufacturer,suggestion.pack&&`${suggestion.pack.size} ${suggestion.pack.unit}`].filter(Boolean).join(' · ');
        box.append(el('p','',`Vorschlag für neues Produkt: ${details}`));
        box.append(buttonElement('Erkannte Stammdaten übernehmen',()=>{
          const f=$('product-form');if(suggestion.name)f.elements.name.value=suggestion.name;
          if(suggestion.manufacturer)f.elements.manufacturer.value=suggestion.manufacturer;
          if(suggestion.pack){f.elements.pack_size.value=suggestion.pack.size;f.elements.unit.value=suggestion.pack.unit}
          notice('Stammdaten übernommen. Produktvariante und Gebindegröße prüfen.');
        }));
      }
      const extracted=el('details');extracted.append(el('summary','',`Erkannte Textzeilen (${lines.length}) – anderen Namen auswählen`));
      for(const line of lines.slice(0,20))extracted.append(buttonElement(line.slice(0,160),()=>{$('product-form').elements.name.value=line.slice(0,160);notice('Produktname aus Etikett übernommen.')}));
      box.append(extracted);
    }
    const search=el('a','', 'Produkt beim Hersteller suchen ↗');
    const suggestion=labelSuggestions(lines);
    search.href=browserBase(state.search)+encodeURIComponent([suggestion.manufacturer,suggestion.name||lines.filter(line=>normalText(line).length>=5).slice(0,3).join(' ')].filter(Boolean).join(' ')+' Produkt');
    search.target='_blank';search.rel='noopener noreferrer';box.append(search);
    const possibleEan=lines.join(' ').match(/\b\d{8,14}\b/);
    if(possibleEan)box.append(buttonElement('Erkannte EAN '+possibleEan[0]+' suchen',()=>{$('product-form').elements.ean.value=possibleEan[0];lookupEan()}));
  }catch(err){lookupMessage(err.message+' Du kannst die Angaben weiterhin von Hand eintragen.')}finally{event.currentTarget.value=''}
});
function openStock(p,scope=null){
  state.bookingScope=scope;
  state.stockProduct=p;$('stock-form').reset();$('stock-title').textContent=p.name;
  optionize($('stock-location'),String(p.stock.find(s=>s.packs>0)?.location_id||state.locations[0]?.id||''));
  $('stock-location').disabled=!!scope;
  if(scope){
    $('stock-title').textContent=p.name+' · '+scope.site;
    $('stock-location').replaceChildren(new Option(scope.place.name,String(scope.place.id)));
    $('stock-location').value=String(scope.place.id);
  }
  updateStockContext();show('stock-dialog');
}
function updateStockContext(){const p=state.stockProduct;if(!p)return;const s=p.stock.find(s=>s.location_id===Number($('stock-location').value));$('stock-context').textContent=`Aktuell an diesem Ort: ${format(s?.packs||0)} Gebinde à ${format(p.pack_size)} ${p.unit}.`}
async function upload(productId,file,kind){
  const max=kind==='sds'?15:8;if(file.size>max*1024*1024)throw Error(`Datei zu groß: maximal ${max} MB.`);
  const data=new FormData();data.set('file',file,file.name);data.set('kind',kind);
  const response=await fetch(url(`/api/products/${productId}/files`),{method:'POST',headers:{requesttoken:OC.requestToken},body:data});
  const result=await response.json();if(!response.ok)throw Error(result.error||`Upload fehlgeschlagen (HTTP ${response.status}).`);
  return result.id;
}
$('product-form').addEventListener('submit',async event=>{
  event.preventDefault();const save=$('save-product');save.disabled=true;save.textContent='Speichere …';
  try{
    const f=event.currentTarget;
    const keys=['name','manufacturer','article','ean','ufi','material_kind','category','use_area','unit','classification','ghs','signal','h_statements','storage_note','sds_date','checked_at','source_url','sds_url','pmb_url'];
    const body=Object.fromEntries(keys.map(k=>[k,f.elements[k].value.trim()]));
    Object.assign(body,{pack_size:Number(f.elements.pack_size.value),hazardous:f.elements.hazardous.checked});
    const review=f.sdsReviewIdentity?.[0]===f.elements.name.value&&f.sdsReviewIdentity?.[1]===f.elements.manufacturer.value&&f.sdsReviewSource===f.elements.sds_url.value.trim()?f.sdsReview:null;
    const newSds=$('sds-file').files[0];
    // A review of a new PDF becomes durable only after its upload succeeds.
    const draft=!newSds&&f.sdsDraft?.sourceUrl===f.elements.sds_url.value.trim()?f.sdsDraft:null;
    body.sds_review=newSds||draft?null:review;
    const isNew=!state.current;
    const origin=isNew?state.fromSite:null;
    const updatedLink=!isNew && !newSds && !draft && state.current.sds_id && body.sds_url && body.sds_url!==state.current.sds_url;
    if(origin)body.siteDraft=origin.newSite?{revision:origin.revision,site:origin.newSite}:{revision:origin.revision,index:origin.index};
    const result=await request(isNew?'/api/products':`/api/products/${state.current.id}`,body);
    close('product-dialog');
    if(origin)origin.lock(true);
    if(isNew&&!origin){
      try{await request('/api/stock',{product_id:result.id,location_id:Number($('initial-location').value),action:'set',packs:Number($('initial-packs').value),note:'Anfangsbestand'})}
      catch(err){await load();notice('Produkt angelegt, aber der Anfangsbestand wurde nicht gebucht: '+err.message,true);return}
    }
    try{
      for(const file of $('photo-gallery').files)await upload(result.id,file,'photo');
      for(const file of $('photo-camera').files)await upload(result.id,file,'photo');
      if(newSds){
        await upload(result.id,newSds,'sds');
        if(review)await request(`/api/products/${result.id}`,{...body,sds_review:review});
      }
      if(draft){
        const data=new FormData();data.set('kind','sds');data.set('draft_token',draft.token);
        const response=await fetch(url(`/api/products/${result.id}/files`),{method:'POST',headers:{requesttoken:OC.requestToken},body:data});
        const uploaded=await response.json();if(!response.ok)throw Error(uploaded.error||'SDB-Kopie konnte nicht gespeichert werden.');
        if(review)await request(`/api/products/${result.id}`,{...body,sds_review:review});
      }
    }catch(err){await load();origin?.finish();notice('Produkt gespeichert, aber mindestens ein Upload ist fehlgeschlagen: '+err.message,true);return}
    await load();origin?.finish();notice('Produkt und Dateien gespeichert.');
    state.archive?.product(result.id,updatedLink);
  }catch(err){notice(err.message,true)}
  finally{save.disabled=false;save.textContent='Produkt speichern'}
});
$('stock-form').addEventListener('submit',async event=>{
  event.preventDefault();const save=$('save-stock');save.disabled=true;
  const scope=state.bookingScope;
  try{
    if(scope && Number($('stock-location').value)!==scope.place.id)throw Error('Lagerort erneut prüfen.');
    await request('/api/stock',{...(scope?{site:scope.site,siteRevision:scope.revision,expectedPacks:scope.before}:{}),product_id:state.stockProduct.id,location_id:Number($('stock-location').value),action:$('stock-action').value,packs:Number($('stock-packs').value),note:$('stock-note').value});close('stock-dialog');await load();scope?.after?.refresh();notice('Bestand gebucht.')}
  catch(err){notice(err.message,true)}finally{save.disabled=false}
});
const shareRoleLabels={reader:'Lesen',stock_editor:'Lager bearbeiten',hazard_editor:'Gefahrstoffdaten bearbeiten',manager:'Verwalten'};
async function loadShares(){
  const response=await fetch(url('/api/shares'));
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Freigaben konnten nicht geladen werden.');
  state.shareRevision=data.revision;
  const list=$('share-list');list.replaceChildren();
  for(const [kind,items] of [['user',data.shares.users||{}],['group',data.shares.groups||{}]]){
    for(const [id,role] of Object.entries(items)){
      const line=el('div','share-row');
      line.append(el('div','',`${kind==='user'?'Benutzer':'Gruppe'}: ${id} · ${shareRoleLabels[role]||role}`));
      line.append(button('Entziehen',async()=>{
        try{
          await request('/api/shares/revoke',{type:kind,id,revision:state.shareRevision});
          await loadShares();notice('Freigabe entzogen.');
        }catch(err){notice(err.message,true);await loadShares().catch(()=>{})}
      }));
      list.append(line);
    }
  }
  if(!list.childElementCount)list.append(el('p','hint','Noch keine zusätzlichen Freigaben.'));
}
const externalScopeLabels={kataster:'Gefahrstoffkataster',lager:'Lager',both:'Lager + Gefahrstoffkataster'};
async function loadExternalLinks(){
  const response=await fetch(url('/api/external-links'),{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Externe Links konnten nicht geladen werden.');
  state.externalShareRevision=data.revision;
  const list=$('external-share-list');list.replaceChildren();
  for(const link of data.links||[]){
    const item=el('div','share-row');
    const expiry=new Date(Number(link.expires_at)*1000).toLocaleDateString('de-DE');
    const status=link.expired?'Abgelaufen':'Gültig bis '+expiry;
    item.append(el('div','',`${link.label} · ${externalScopeLabels[link.scope]||link.scope} · ${status} · ${link.access==='stock_editor'?'Bestände bearbeiten ('+(link.recipient||'Person ohne Namen')+')':'Nur lesen'} · ${link.password_protected?'Passwortschutz':'Ohne Passwort'} · ${link.full_details?'Vollständige Leseansicht':'Ältere eingeschränkte Ansicht'}`));
    const revoke=button('Widerrufen',async()=>{
      revoke.disabled=true;
      try{
        await request('/api/external-links/revoke',{id:link.id,revision:state.externalShareRevision});
        $('external-share-created').hidden=true;
        await loadExternalLinks();
        notice('Externer Freigabelink widerrufen.');
      }catch(err){
        notice(err.message,true);
        await loadExternalLinks().catch(()=>{});
      }finally{revoke.disabled=false}
    });
    item.append(revoke);list.append(item);
  }
  if(!list.childElementCount)list.append(el('p','hint','Noch keine externen Freigaben.'));
}
function setPasswordVisibility(inputId,buttonId,visible){
  const field=$(inputId),toggle=$(buttonId);
  field.type=visible?'text':'password';
  toggle.setAttribute('aria-pressed',String(visible));
  toggle.setAttribute('aria-label',visible?'Passwort verbergen':'Passwort anzeigen');
  toggle.title=visible?'Passwort verbergen':'Passwort anzeigen';
}
$('external-share-password-toggle').addEventListener('click',()=>{
  setPasswordVisibility('external-share-password','external-share-password-toggle',$('external-share-password').type==='password');
});
function updateExternalAccess(){
  const edit=$('external-share-access').value==='stock_editor';
  $('external-share-recipient-row').hidden=!edit;
  $('external-share-recipient').required=edit;
  $('external-share-password').required=edit;
  $('external-share-password').placeholder=edit?'Pflicht: mindestens 12 Zeichen':'Mindestens 12 Zeichen, wenn gesetzt';
}
$('external-share-access').addEventListener('change',updateExternalAccess);
updateExternalAccess();
$('external-share-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button[type="submit"]');
  button.disabled=true;
  try{
    const data=await request('/api/external-links',{
      label:$('external-share-label').value.trim(),
      scope:$('external-share-scope').value,
      days:Number($('external-share-days').value),
      password:$('external-share-password').value,
      revision:state.externalShareRevision,
      access:$('external-share-access').value,
      recipient:$('external-share-access').value==='stock_editor'?$('external-share-recipient').value.trim():'',
    });
    $('external-share-password').value='';
    setPasswordVisibility('external-share-password','external-share-password-toggle',false);
    $('external-share-created-url').value=data.url;
    $('external-share-created').hidden=false;
    $('external-share-label').value='';
    $('external-share-recipient').value='';
    $('external-share-access').value='read';
    updateExternalAccess();
    await loadExternalLinks();
    notice('Externer Freigabelink erstellt.');
  }catch(err){
    notice(err.message,true);
    await loadExternalLinks().catch(()=>{});
  }finally{button.disabled=false}
});
$('external-share-copy').addEventListener('click',async()=>{
  const field=$('external-share-created-url');
  try{
    await navigator.clipboard.writeText(field.value);
    notice('Freigabelink kopiert.');
  }catch{
    field.focus();field.select();
    notice('Bitte den markierten Link manuell kopieren.');
  }
});
function setShareTab(name){
  const external=name==='external';
  for(const [tabId,panelId,selected] of [
    ['share-tab-internal','share-internal-panel',!external],
    ['share-tab-external','share-external-panel',external],
  ]){
    const tab=$(tabId);
    tab.setAttribute('aria-selected',String(selected));
    tab.tabIndex=selected?0:-1;
    $(panelId).hidden=!selected;
  }
}
$('share-tab-internal').addEventListener('click',()=>setShareTab('internal'));
$('share-tab-external').addEventListener('click',()=>setShareTab('external'));
$('manage-shares').addEventListener('click',async()=>{
  try{
    await Promise.all([loadShares(),loadExternalLinks()]);
    setShareTab('internal');
    show('sharing-dialog');
  }catch(err){notice(err.message,true)}
});
$('sharing-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const submit=event.currentTarget.querySelector('[type=submit]');submit.disabled=true;
  try{
    await request('/api/shares',{type:$('share-type').value,id:$('share-id').value.trim(),
      role:$('share-role').value,revision:state.shareRevision});
    await loadShares();$('share-id').value='';notice('Freigabe gespeichert.');
  }catch(err){notice(err.message,true);await loadShares().catch(()=>{})}
  finally{submit.disabled=false}
});
$('link-existing').onclick=()=>pickExisting();
$('new-product').addEventListener('click',()=>{
    const site=$('inventory-site').value;
    if(!site)return openProduct();
    openProduct(null,{row:{site,name:''},newSite:site,revision:state.register.revision,
        lock(){},finish(){render()}});
});
$('retry-load').addEventListener('click',load);
$('add-location').addEventListener('click',async()=>{const name=prompt('Neuer Lagerort (z. B. Technikraum PLB):');if(name===null)return;try{const result=await request('/api/locations',{name});await load();notice(result.existing?'Dieser Lagerort ist bereits vorhanden und kann ausgewählt werden.':'Lagerort angelegt.')}catch(err){notice(err.message,true)}});
for(const id of ['search','location-filter','material-filter','category-filter','hazard-filter'])$(id).addEventListener(id==='search'?'input':'change',render);
$('stock-location').addEventListener('change',updateStockContext);
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>close(b.dataset.close)));
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',()=>{
  if(d.id==='scan-dialog')stopScanner();
  if(d.id==='product-dialog'){$('gsk-app').classList.remove('editor-open');sdsAnalysisGeneration++;$('new-product').focus()}
}));
function stopScanner(){
  state.scanning=false;
  try{state.scannerControls?.stop()?.catch?.(()=>{})}catch{}
  state.scannerControls=null;
  state.cameraTrack=null;
  state.torchOn=false;
  $('scan-focus').hidden=true;
  $('scan-torch').hidden=true;
  $('scan-torch').textContent='Blitz ein';
  const video=$('scan-video');
  video.srcObject?.getTracks().forEach(track=>track.stop());
  video.srcObject=null;
}
async function configureScanCamera(controls){
  const track=$('scan-video').srcObject?.getVideoTracks()[0];
  if(!track||!state.scanning)return;
  state.cameraTrack=track;
  let capabilities={};
  try{capabilities=track.getCapabilities?.()||{}}catch{}
  const focusModes=Array.isArray(capabilities.focusMode)?capabilities.focusMode:[];
  if(focusModes.includes('continuous')){
    try{await track.applyConstraints({advanced:[{focusMode:'continuous'}]})}catch{}
  }
  if(!state.scanning)return;
  $('scan-focus').hidden=!focusModes.includes('single-shot');
  $('scan-torch').hidden=!(capabilities.torch===true&&typeof controls.switchTorch==='function');
}
async function scan(){
  if(state.scanning)return;
  $('scan-status').textContent='Kamera wird geöffnet …';
  $('scan-focus').hidden=true;$('scan-torch').hidden=true;
  show('scan-dialog');
  state.scanning=true;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
    state.scanning=false;
    $('scan-status').textContent='Kamera nicht verfügbar. Öffne Nextcloud über HTTPS oder gib die Nummer selbst ein.';
    return;
  }
  if(!window.GefahrstoffScanner?.start){
    state.scanning=false;
    $('scan-status').textContent='Scanner konnte nicht geladen werden. Bitte die Seite neu laden oder die Nummer selbst eingeben.';
    return;
  }
  try{
    const controls=await window.GefahrstoffScanner.start($('scan-video'),value=>{
      if(!state.scanning)return;
      $('product-form').elements.ean.value=value;
      close('scan-dialog');
      notice('Barcode übernommen.');
      lookupEan();
    });
    if(!state.scanning){try{await controls.stop()}catch{}return}
    state.scannerControls=controls;
    $('scan-status').textContent='Barcode vor die Kamera halten …';
    await configureScanCamera(controls);
  }catch(err){
    if(!state.scanning)return;
    stopScanner();
    $('scan-status').textContent=err.name==='NotAllowedError'
      ? 'Kamerazugriff verweigert. Bitte in den Browser-Einstellungen erlauben oder die Nummer selbst eingeben.'
      : 'Kamera konnte nicht geöffnet werden: '+err.message;
  }
}
$('scan-button').addEventListener('click',scan);
$('scan-focus').addEventListener('click',async()=>{
  if(!state.cameraTrack)return;
  try{await state.cameraTrack.applyConstraints({advanced:[{focusMode:'single-shot'}]});$('scan-status').textContent='Fokus wird neu eingestellt …'}
  catch{$('scan-status').textContent='Fokussteuerung nicht verfügbar. Bitte den Barcode fotografieren.';$('scan-focus').hidden=true}
});
$('scan-torch').addEventListener('click',async()=>{
  if(!state.scannerControls?.switchTorch)return;
  try{
    const turnOn=!state.torchOn;
    await state.scannerControls.switchTorch(turnOn);
    state.torchOn=turnOn;
    $('scan-torch').textContent=turnOn?'Blitz aus':'Blitz ein';
  }catch{$('scan-torch').hidden=true;$('scan-status').textContent='Blitz in diesem Browser nicht verfügbar. Bitte den Barcode fotografieren.'}
});
$('scan-photo-button').addEventListener('click',()=>{
  stopScanner();
  $('scan-status').textContent='Foto mit der Kamera aufnehmen …';
  $('scan-photo-input').value='';
  $('scan-photo-input').click();
});
$('scan-photo-input').addEventListener('change',async event=>{
  const file=event.currentTarget.files?.[0];
  if(!file||!$('scan-dialog').open)return;
  $('scan-status').textContent='Barcode im Foto wird gesucht …';
  try{
    if(!window.GefahrstoffScanner?.decodePhoto)throw Error('Scanner nicht geladen');
    const value=await window.GefahrstoffScanner.decodePhoto(file);
    if(!$('scan-dialog').open)return;
    $('product-form').elements.ean.value=value;
    close('scan-dialog');
    notice('Barcode aus Foto übernommen.');
    lookupEan();
  }catch{
    if($('scan-dialog').open)$('scan-status').textContent='Im Foto kein Barcode erkannt. Bitte näher und scharf fotografieren oder die Nummer eingeben.';
  }finally{event.currentTarget.value=''}
});
$('scan-photo-input').addEventListener('cancel',()=>{$('scan-status').textContent='Kein Foto aufgenommen. Du kannst es erneut versuchen oder die Nummer eingeben.'});
$('scan-manual').addEventListener('click',()=>{close('scan-dialog');$('product-form').elements.ean.focus()});
$('export-xlsx').href=url('/api/export/xlsx');
$('export-csv').href=url('/api/export/csv');
state.archive=mountArchive();
mountSites();
render();
load();



// Read only the selected worksheet and shared strings. Never evaluate formulas.
async function siteWorkbook(file) {
    if (file.size > 5000000) throw Error('Datei größer als 5 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const word = i => view.getUint16(i,true);
    const long = i => view.getUint32(i,true);
    const decode = b => new TextDecoder().decode(b);
    let end = bytes.length - 22;
    while (end >= 0 && long(end)!==0x06054b50) end--;
    if (end<0 || word(end+10)>512) throw Error('Keine unterstützte XLSX-Datei.');
    const parts = new Map();
    let offset = long(end+16);
    for(let i=0;i<word(end+10);i++){
        if(long(offset)!==0x02014b50) throw Error('Ungültiges ZIP-Verzeichnis.');
        const name = decode(bytes.slice(offset+46,offset+46+word(offset+28)));
        parts.set(name,offset);
        offset += 46+word(offset+28)+word(offset+30)+word(offset+32);
    }
    async function xml(name){
        const p = parts.get(name);
        if(p===undefined) throw Error('Arbeitsblatt fehlt: '+name);
        const pos = long(p+42);
        const start = pos+30+word(pos+26)+word(pos+28);
        let stream = new Blob([bytes.slice(start,start+long(p+20))]).stream();
        if(word(p+10)===8) stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
        else if(word(p+10)!==0) throw Error('Unbekannte Komprimierung.');
        const reader=stream.getReader(), chunks=[];
        let size=0;
        while(true){
            const {done,value}=await reader.read();
            if(done) break;
            if((size+=value.length)>8000000){await reader.cancel();throw Error('Arbeitsblatt zu groß.')}
            chunks.push(value);
        }
        const src=await new Blob(chunks).text();
        if(/<!DOCTYPE/i.test(src)) throw Error('Ungültiges XML.');
        const doc=new DOMParser().parseFromString(src,'application/xml');
        if(doc.querySelector('parsererror')) throw Error('XML-Lesefehler.');
        return doc;
    }
    const strings=parts.has('xl/sharedStrings.xml') ?
        Array.from((await xml('xl/sharedStrings.xml')).querySelectorAll('si'),n=>n.textContent):[];
    const book=await xml('xl/workbook.xml');
    const rels=await xml('xl/_rels/workbook.xml.rels');
    const targets=new Map(Array.from(rels.querySelectorAll('Relationship'),n=>[n.getAttribute('Id'),n.getAttribute('Target')]));
    const sheets=Array.from(book.querySelectorAll('sheet'),node=>{
        const target=targets.get(node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'))||'';
        return {name:node.getAttribute('name'),path:target.startsWith('/')?target.slice(1):'xl/'+target};
    }).filter(s=>/^xl\/worksheets\/[^/]+\.xml$/.test(s.path));
    if(!sheets.length)throw Error('Kein lesbares Arbeitsblatt.');
    return {sheets,read:async index=>readSiteSheet(await xml(sheets[index].path),strings)};
}
function readSiteSheet(sheet,strings){

    const matrix=[];
    for(const row of sheet.querySelectorAll('sheetData > row')){
        const cells=[];
        for(const c of row.querySelectorAll('c')){
            if(c.querySelector('f') || c.getAttribute('t')==='e') throw Error('Formel oder Fehler in '+c.getAttribute('r')+'. Bitte als Werte einfügen.');
            const letters=c.getAttribute('r').match(/^[A-Z]+/)[0];
            const index=Array.from(letters).reduce((n,s)=>n*26+s.charCodeAt(0)-64,0)-1;
            const v=c.querySelector('v, is')?.textContent??'';
            const value=c.getAttribute('t')==='s'?strings[Number(v)]:v;
            if(value?.trim()) cells[index]=value.trim();
        }
        if(cells.length){
            if(cells.length>256 || matrix.length>=4000)throw Error('Maximal 256 Spalten und 4000 befüllte Zeilen.');
            cells.excelRow=row.getAttribute('r');
            matrix.push(cells);
        }
    }
    if(!matrix.length)throw Error("Leeres Arbeitsblatt.");
    return matrix;
}

function siteMatrix(matrix){
    const header=matrix.findIndex(r=>/^lieferant$/i.test(r[1]) && /^einsatz für$/i.test(r[2]));
    if(header<0) throw Error('Spalten Lieferant und Einsatz für fehlen.');
    const sites=Array.from(matrix[header].slice(3));
    if(!sites.length || sites.some(s=>!s) || new Set(sites.map(siteKey)).size!==sites.length)
        throw Error('Standortnamen fehlen oder sind doppelt.');
    const rows=[];
    for(const cells of matrix.slice(header+1)){
        if(!cells[0] || cells.length>sites.length+3) throw Error('Produktname fehlt oder Wert ohne Standort.');
        const base={name:cells[0],supplier:cells[1]||'',purpose:cells[2]||'',product:0,quantity:'',location:'',note:''};
        const before=rows.length;
        sites.forEach((site,i)=>{if(cells[i+3]) rows.push({...base,site,raw:cells[i+3]})});
        if(before===rows.length) rows.push({...base,site:'',raw:''});
    }
    return {sites,rows};
}
function siteKey(value){return value.trim().replace(/\s+/g,' ').toLowerCase()}
function siteMerge(current,incoming){
    const data=structuredClone(current);
    const key=r=>JSON.stringify([r.site,r.name,r.supplier,r.purpose,r.maker||"",r.article||"",r.ean||"",r.ufi||"",effectivePack(r),r.sourceLocation||""].map(siteKey));
    const known=new Map(data.rows.map(r=>[key(r),r]));
    let skipped=0, conflicts=0;
    for(const site of incoming.sites) if(!data.sites.some(s=>siteKey(s)===siteKey(site))) data.sites.push(site);
    for(const r of incoming.rows){
        const item={...r,site:data.sites.find(s=>siteKey(s)===siteKey(r.site))||''};
        const old=known.get(key(item));
        if(old){
            if(old.raw!==item.raw){old.conflict=item.raw;conflicts++}
            else skipped++;
        }else{
            known.set(key(item),item);
            data.rows.push(item);
        }
    }
    return {data,skipped,conflicts};
}
function siteFields(){
    return {
        name:['Produkt','Produktname','Handelsname','Bezeichnung','Stoffname','Gefahrstoff','Name','Product','Product name','Spalte1'],
        supplier:['Lieferant','Supplier','Lieferant / Gebinde'],maker:['Hersteller','Manufacturer'],
        purpose:['Einsatz für','Einsatzbereich','Einsatz','Verwendung','Use'],
        location:['Lagerort','Lagerplatz','Storage location'],pack:['Gebinde','Gebindegröße','Pack size'],
        ean:['EAN','Barcode','GTIN'],article:['Artikelnummer','Art.-Nr.','Article number'],ufi:['UFI','UFI-Code'],
        site:['Standort','Betrieb','Werk','Site','Location'],raw:['Menge','Anzahl','Bestand','Originalwert','Quantity']
    };
}
function siteGuess(headers){
    return headers.map(value=>Object.keys(siteFields()).find(k=>siteFields()[k].some(v=>siteKey(v)===siteKey(value||'')))||'');
}
function mappedSites(matrix,header,roles,fixed){
    const unique=new Set(), sites=[], rows=[];
    const column=key=>roles.indexOf(key);
    for(const role of roles){
        if(!role || role==='matrix')continue;
        if(unique.has(role))throw Error('Spalte mehrfach zugeordnet: '+siteFields()[role][0]);
        unique.add(role);
    }
    if(!unique.has('name'))throw Error('Bitte die Produktspalte auswählen.');
    const matrixMode=roles.includes('matrix');
    if(matrixMode && (unique.has('site')||unique.has('raw')))throw Error('Standortspalten und Standort je Zeile bitte getrennt verwenden.');
    const addSite=(name,duplicateOK)=>{
        const found=sites.find(s=>siteKey(s)===siteKey(name));
        if(!name || (!duplicateOK && found))throw Error('Leerer oder doppelter Standortname.');
        if(!found)sites.push(name);
        return found||name;
    };
    roles.forEach((v,i)=>{if(v==='matrix')addSite(matrix[header][i],false)});
    if(!matrixMode && !unique.has('site'))addSite(fixed.trim(),false);
    for(const [index,cells] of matrix.entries()){
        if(index<=header || !roles.some((k,i)=>k && cells[i]))continue;
        const get=k=>cells[column(k)]||'';
        const number=cells.excelRow||index+1;
        if(!get('name'))throw Error('Produktname fehlt in Zeile '+number);
        const item={product:0,note:'',quantity:'',sourceLocation:get('location')};
        for(const k of Object.keys(siteFields()))item[k]=get(k);
        if(matrixMode){
            const before=rows.length;
            roles.forEach((role,i)=>{
                if(role==='matrix' && cells[i])rows.push({...item,site:matrix[header][i],raw:cells[i]});
            });
            if(before===rows.length)rows.push(item);
        }else{
            item.site=unique.has('site')?get('site'):fixed.trim();
            if(item.site)addSite(item.site,true);
            rows.push(item);
        }
        if(rows.length>3000)throw Error('Maximal 3000 Einträge. Datei bitte aufteilen.');
    }
    if(!sites.length || sites.length>64 || !rows.length)throw Error('Bitte 1 bis 64 Standorte und mindestens ein Produkt auswählen.');
    return {sites,rows};
}

// Never transfer safety data solely because the trade names look alike.
// Compare complete words. Keep concentrations and identifiers intact (A1 ≠ A10).
function siteTerms(name){
    const words=siteKey(name).normalize('NFKC').replace(/(\d),(\d)/g,'$1.$2')
        .replace(/\b([a-z])[\s‐‑–-]+(\d+)\b/g,'$1$2')
        .match(/\d+(?:\.\d+)?%|[\p{L}\d]+(?:\.\d+)?/gu)||[];
    return [...new Set(words.filter(w=>!['tropfen','reagenz','reagenzien','reagent','drops','für','und','zur','zum'].includes(w)))];
}
function siteTermMatch(terms,productName){
    if(!terms.length)return false;
    const distinctive=terms.some(w=>/\p{L}/u.test(w) && /\d/.test(w));
    if(!distinctive && (terms.length<2 || !terms.some(w=>/\p{L}/u.test(w)&&w.length>=3)))return false;
    const available=siteTerms(productName);
    return terms.every(w=>available.includes(w));
}
function sitePreselection(row,matches){
    if(row.product || matches.length!==1 || matches[0].rank<=0)return null;
    return matches[0];
}
function siteSuggestions(row,products){
    const terms=siteTerms(row.name);
    const sourcePack=effectivePack(row);
    const same=(a,b)=>a && b && siteKey(String(a))===siteKey(String(b));
    const compact=s=>String(s||'').replace(/[-\s]/g,'').toUpperCase();
    const out=[];
    for(const p of products){
        const name=same(row.name,p.name);
        const normalize=value=>siteKey(value).replace(/[‐‑–-]/g,' ').replace(/\s+/g,' ');
        const similar=normalize(row.name)===normalize(p.name);
        const maker=same(row.maker,p.manufacturer);
        const code=same(row.article,p.article);
        const ean=/^(?:\d{8}|\d{12,14})$/.test(row.ean||'') && same(row.ean,p.ean);
        const ufi=compact(row.ufi).length===16 && compact(row.ufi)===compact(p.ufi);
        const conflict=[[row.ean,p.ean],[row.article,p.article],[row.maker,p.manufacturer],[compact(row.ufi),compact(p.ufi)]]
            .some(([a,b])=>a && b && !same(a,b));
        const partial=!name && !similar && siteTermMatch(terms,p.name);
        if(!name && !similar && !partial && !ean && !ufi && !(maker && code))continue;
        const pack=v=>String(v).replace(/\s/g,'').replace(',','.').toLowerCase();
        const variant=sourcePack && pack(sourcePack)!==pack(String(p.pack_size)+p.unit);
        const strong=!!(name && !conflict && !variant && (ean || (maker && code)));
        const reason=conflict?'Widerspruch':variant?'Gebinde prüfen':ean?'EAN':maker && code?'Hersteller + Artikel':ufi?'UFI':partial?'Namensbestandteile':'Name';
        out.push({p,strong,reason,rank:conflict||variant?0:strong?3:ean||ufi||code?2:partial?0.5:1});
    }
    return out.sort((a,b)=>b.rank-a.rank);
}
function siteSelection(register,site){
    const rows=site ? register.rows.filter(r=>r.site===site) : [];
    return {rows, ids:site?new Set(rows.filter(r=>r.product).map(r=>r.product)):null};
}
function syncInventorySites(data){
    state.register=data;
    const select=$('inventory-site'),previous=select.value;
    select.replaceChildren(new Option('Alle Standorte',''));
    for(const site of data.sites)select.add(new Option(site,site));
    select.value=data.sites.includes(previous)?previous:'';
    $('inventory-site-bar').hidden=!state.permissions.manage;
}
function inventoryScope(){
    const site=$('inventory-site').value;
    const {rows,ids}=siteSelection(state.register||{rows:[]},site);
    state.siteIds=ids;
    $('location-filter').parentElement.hidden=!!site;
    if(site)$('location-filter').value='';
    const drafts=(site?rows:state.register?.rows||[]).filter(r=>!r.product).length;
    $('view-title').textContent=site||(state.permissions.manage?'Alle Standorte':'Produkte');
    if($('site-register').hidden)$('site-launch').textContent='Import & Zuordnung'+(drafts?' · '+drafts+' offen':'');
    $('export-xlsx').hidden=$('export-csv').hidden=!!site || !$('site-register').hidden;
    $('new-product').hidden=!state.permissions.editBasic;
    $('link-existing').hidden=!site||!state.permissions.manage;
    $('add-location').hidden=!state.permissions.manage;
    $('count-locations').textContent=site?new Set(rows.map(r=>r.location).filter(Boolean)).size:state.locations.length;
    return {rows,products:ids?state.products.filter(p=>ids.has(p.id)):state.products};
}
function pickExisting(){
    const site=$('inventory-site').value;
    if(!site)return;
    const dialog=el('dialog','site-assignment'),search=el('input'),list=el('section');
    search.type='search';search.placeholder='Name, Hersteller oder Artikelnummer';
    search.setAttribute('aria-label','Produkt suchen');
    function update(){
        list.replaceChildren();
        const matches=state.products.filter(p=>!state.siteIds.has(p.id) &&
            siteKey([p.name,p.manufacturer,p.article,p.ean].join(' ')).includes(siteKey(search.value)));
        for(const p of matches){
            list.append(button([p.name,p.manufacturer,p.pack_size+' '+p.unit,'#'+p.id].filter(Boolean).join(' · '),()=>{
                dialog.close();assignInventoryProduct(p);
            }));
        }
        if(!matches.length)list.append(el('p','hint','Keine weiteren Produkte gefunden.'));
    }
    search.oninput=update;update();
    dialog.append(el('h2','',site),search,list,button('Schließen',()=>dialog.close()));
    dialog.onclose=()=>dialog.remove();
    $('gsk-app').append(dialog);dialog.showModal();
}
function stockHistory(p,rows){
    const details=el('details','stock-history'),list=el('div');
    details.append(el('summary','','Buchungsverlauf'),list);
    const site=$('inventory-site').value;
    const locations=site?rows.filter(r=>r.product===p.id).map(r=>{
        const place=sitePlace(r,state.register,state.locations);
        return place && String(place.id)===r.stockPlace?place.id:null;
    }).filter(Boolean):null;
    let offset=0,busy=false;
    async function more(){
        if(busy)return;
        if(site && !locations.length){list.textContent='Zuerst den Buchungsort bestätigen.';return}
        busy=true;
        const previous=list.querySelector('button');previous?.remove();
        try{
            const result=await request('/api/sites',{action:'history',product:p.id,locations,offset});
            for(const event of result.events){
                const place=state.locations.find(l=>l.id===Number(event.location_id));
                list.append(el('p','hint',[new Date(event.created_at).toLocaleString('de-DE'),place?.name||'Lagerort #'+event.location_id,
                    format(event.before_milli/1000)+' → '+format(event.after_milli/1000)+' Gebinde',event.note].filter(Boolean).join(' · ')));
            }
            offset+=result.events.length;
            if(!offset)list.textContent='Keine Buchungen vorhanden.';
            if(result.more)list.append(button('Weitere Buchungen',more));
        }catch(e){list.append(el('p','hint',e.message),button('Erneut versuchen',more))}
        finally{busy=false}
    }
    details.ontoggle=()=>{if(details.open && !list.childNodes.length)more()};
    return details;
}

function assignInventoryProduct(p){
    const data=structuredClone(state.register);
    const dialog=el('dialog','site-assignment');
    const site=el('select'),line=el('select'),error=el('p','hint');
    site.setAttribute('aria-label','Standort');
    line.setAttribute('aria-label','Vorhandener Entwurf');
    for(const name of data.sites)site.add(new Option(name,name));
    site.value=$('inventory-site').value||data.sites[0];
    site.hidden=!!$('inventory-site').value;
    const apply=button('Zuordnung speichern',async()=>{
        if(line.value==='')return;
        if(line.value==='new'){
            data.rows.push({name:p.name,site:site.value,product:p.id,maker:p.manufacturer||'',ean:p.ean||'',article:p.article||'',ufi:p.ufi||'',pack:p.pack_size+' '+p.unit});
        }else data.rows[Number(line.value)].product=p.id;
        apply.disabled=site.disabled=line.disabled=true;
        try{
            const saved=await request('/api/sites',{...data,action:'save'});
            state.archive?.changes(saved);
            syncInventorySites(saved);
            dialog.close();render();notice('Standort zugeordnet.');
        }catch(e){error.textContent=e.message+' Bitte schließen und neu laden.'}
    });
    site.onchange=()=>{
        line.replaceChildren(new Option('Entwurf auswählen …',''));
        const exists=data.rows.some(r=>r.site===site.value && r.product===p.id);
        error.textContent=exists?'Produkt ist bereits zugeordnet.':'Bitte Gebinde und Konzentration prüfen.';
        apply.disabled=exists;
        const drafts=data.rows.map((r,i)=>({r,i,match:siteSuggestions(r,[p])[0]}))
            .filter(x=>x.r.site===site.value&&!x.r.product)
            .sort((a,b)=>(b.match?.rank||0)-(a.match?.rank||0));
        for(const {r,i,match} of drafts)line.add(new Option([match?.reason,r.name,r.supplier,r.pack,r.location].filter(Boolean).join(' · '),String(i)));
        line.add(new Option('Zusätzlichen Eintrag ohne Entwurf anlegen','new'));
    };
    site.onchange();
    const cancel=button('Schließen',()=>dialog.close());
    apply.className='primary';
    dialog.append(el('h2','',p.name),el('p','hint',[p.manufacturer,p.article,p.pack_size+' '+p.unit].filter(Boolean).join(' · ')),site,line,error,apply,cancel);
    dialog.onclose=()=>dialog.remove();
    $('gsk-app').append(dialog);dialog.showModal();
}
function documentTasks(register,products,previous=null,onlyId=null){
    if(!register)return [];
    const key=r=>JSON.stringify([r.site,r.product]);
    const old=new Set((previous?.rows||[]).map(key));
    const ids=new Set(register.rows.filter(r=>r.site && r.product && !old.has(key(r))).map(r=>r.product));
    const tasks=[];
    for(const p of products){
        if(!ids.has(p.id) || (onlyId!==null && onlyId!==p.id))continue;
        if(p.sds_id||p.sds_url)tasks.push({id:p.id,kind:'sds',name:p.name});
        if(p.pmb_url)tasks.push({id:p.id,kind:'pmb',name:p.name});
    }
    return tasks;
}
function mountArchive(){
    const area=el('details','archive-settings');
    const title=el('summary','','PDF-Ablage in Nextcloud');
    const toggle=button('Ablage aktivieren',async()=>{
        if(!enabled&&!confirm('Persönlichen Ordner „Gefahrstoffkataster“ anlegen? Nach dem Speichern zugeordneter Produkte werden PDFs automatisch abgelegt. Herstellerlinks werden vom Server abgerufen. Bestehende Kopien bleiben auch nach dem Deaktivieren erhalten.'))return;
        toggle.disabled=true;
        try{
            const result=await request('/api/archive',{action:enabled?'disable':'enable'});
            enabled=result.enabled;
            status.textContent=enabled?'Ablage aktiv. Vorhandene Dokumente können jetzt nachgetragen werden.':'Ablage deaktiviert.';
        }catch(e){status.textContent=e.message}
        finally{update()}
    });
    const batch=button('Alle Standorte abgleichen',()=>{
        const tasks=documentTasks(state.register,state.products);
        if(!tasks.length){status.textContent='Keine zugeordneten Dokumente gefunden.';return}
        if(confirm(tasks.length+' Dokumente aus gespeicherten Zuordnungen prüfen und fehlende PDF-Kopien ergänzen? Die Seite bis zum Abschluss geöffnet lassen.'))queue(tasks);
    });
    const status=el('p','hint'),errors=el('ul');
    status.setAttribute('role','status');
    toggle.className=batch.className='secondary';
    area.append(title,el('p','hint','Dateien → Gefahrstoffkataster → Standort → Sicherheitsdatenblätter oder Produktdatenblätter. Gilt für deine eigenen Speichervorgänge. Keine automatische Freigabe. Alte Kopien bleiben erhalten. Bei einem bereits geteilten Ordner können andere die neuen Dateien sehen.'),toggle,batch,status,errors);
    let enabled=false,ready=false,running=false;
    const pending=new Map();
    function update(){
        title.textContent='PDF-Ablage in Nextcloud'+(ready?(enabled?' · aktiv':' · aus'):'');
        toggle.textContent=enabled?'Ablage deaktivieren':'Ablage aktivieren';
        toggle.disabled=!ready||running;
        batch.hidden=!enabled;
        batch.disabled=running;
    }
    async function init(){
        if(ready)return;
        update();
        try{
            enabled=(await request('/api/archive',{action:'status'})).enabled;
            ready=true;
        }catch(e){status.textContent='Ablagestatus nicht verfügbar. Seite neu laden.'}
        update();
    }
    async function queue(tasks){
        if(!enabled||!tasks.length)return;
        for(const t of tasks)pending.set(t.id+'-'+t.kind,t);
        if(running)return;
        running=true;update();errors.replaceChildren();
        let created=0,existing=0,failed=0;
        try{
            while(pending.size){
                const [key,t]=pending.entries().next().value;
                pending.delete(key);
                status.textContent='PDF-Ablage · '+t.name+' · noch '+pending.size+' weitere. Seite geöffnet lassen.';
                try{
                    const result=await request('/api/archive',{action:'store',id:t.id,kind:t.kind});
                    created+=result.created;existing+=result.existing;
                }catch(e){
                    failed++;
                    errors.append(el('li','',t.name+' · '+(t.kind==='pmb'?'Produktdatenblatt':'SDB')+' · '+e.message));
                }
            }
            status.textContent=created+' PDF-Kopien neu · '+existing+' vorhanden · '+failed+' Fehler';
            if(failed)area.open=true;
            notice('PDF-Ablage: '+status.textContent,!!failed);
        }finally{running=false;update()}
    }
    return {area,init,
        product(id,updatedLink){
            const tasks=documentTasks(state.register,state.products,null,Number(id));
            if(updatedLink){
                const stored=tasks.find(t=>t.kind==='sds');
                if(stored)tasks.push({...stored,kind:'link'});
            }
            return queue(tasks);
        },
        changes(next){return queue(documentTasks(next,state.products,state.register))}
    };
}
// Preserve the row's position, not just the scroll offset: cards above it can shrink.
function siteViewport(panel,preferred){
    const scroller=$('gsk-app');
    const top=Math.max(0,scroller.getBoundingClientRect().top);
    const bottom=Math.min(window.innerHeight,scroller.getBoundingClientRect().bottom);
    const visible=node=>{
        if(!node || node.hidden)return false;
        const rect=node.getBoundingClientRect();
        return rect.bottom>top && rect.top<bottom;
    };
    const anchor=visible(preferred)?preferred:Array.from(panel.querySelectorAll('.site-card')).find(visible);
    const search=panel.querySelector('.site-list-search');
    return {row:anchor?.dataset.row, y:anchor?.getBoundingClientRect().top,
        offset:scroller.scrollTop, page:window.scrollY, query:search?.value||''};
}
function restoreSiteViewport(panel,position){
    const scroller=$('gsk-app');
    scroller.scrollTop=position.offset;
    const target=position.row===undefined?null:panel.querySelector('[data-row="'+position.row+'"]');
    if(target && !target.hidden){
        const delta=target.getBoundingClientRect().top-position.y;
        if(Math.abs(delta)>0.5)scroller.scrollTop+=delta;
        const remainder=target.getBoundingClientRect().top-position.y;
        if(Math.abs(remainder)>0.5 && document.documentElement.scrollHeight>window.innerHeight)
            window.scrollBy(0,remainder);
    }else if(window.scrollY!==position.page)window.scrollTo(0,position.page);
}
function sameSiteDraft(a,b){
    if(!a || !b || JSON.stringify(a.sites)!==JSON.stringify(b.sites) || a.rows.length!==b.rows.length)return false;
    const keys=['name','supplier','purpose','site','raw','location','quantity','note','ean','maker','article','ufi','pack','sourceLocation','stockPlace'];
    return a.rows.every((row,i)=>row.product===b.rows[i].product &&
        keys.every(k=>(row[k]||'').trim()===(b.rows[i][k]||'').trim()));
}
async function storeSiteDraft(draft){
    const payload={action:'save',revision:draft.revision,rows:draft.rows,sites:draft.sites};
    try{
        const result=await request('/api/sites',payload);
        if(result.revision!==draft.revision+1 || !sameSiteDraft(draft,result))
            throw Error('Speicherung nicht bestätigt.');
        return result;
    }catch(error){
        // A dropped response can hide a committed save. Never blindly repeat the write.
        let latest;
        try{latest=await request('/api/sites',{action:'read'})}catch{}
        if(latest && latest.revision>draft.revision){
            if(sameSiteDraft(draft,latest))return latest;
            throw Error('Der Serverstand hat sich geändert. Deine Eingaben bleiben hier offen. Vor dem Neuladen bitte sichern.');
        }
        throw error;
    }
}
// Excel values are evidence, never transactions. Derive previews on read for old registers too.
function excelSize(row){
    const source=(row.pack||row.supplier||'').trim().replace(/\bca\.(?=\d)/gi,'ca. ');
    const sizes=[...source.matchAll(/(?<![\d.,-])(\d+(?:[.,]\d+)?)\s*(kilogramm|kg|gramm|g|milliliter|ml|liter|l|stück)\b/gi)];
    const ambiguous=/\d\s*(?:[x×*–-]|bis)\s*\d|\d\s*(?:tabs|tabletten)\b|\/\s*(?:l|kg)\b/i.test(source);
    const approx=/\b(?:ca\.?|circa|etwa)\s*\d|[~≈]\s*\d/i.test(source);
    const valid=sizes.length===1 && !ambiguous;
    const size=valid?Number(sizes[0][1].replace(',','.')):0;
    const u=valid?sizes[0][2].toLowerCase():'';
    const unit=({kilogramm:'kg',gramm:'g',milliliter:'ml',liter:'l',stück:'Stück'})[u]||u;
    const pack=size>0 && size<=1000000?size+' '+unit:'';
    return {pack,size,unit,approx};
}
function effectivePack(row){
    if(row.pack)return row.pack;
    const value=excelSize(row);
    return value.approx?'':value.pack;
}
function excelAmount(row){
    const raw=String(row.raw??'').trim();
    const {pack,size,unit,approx}=excelSize(row);
    const count=/^\d+(?:[.,]\d{1,3})?$/.test(raw)?Number(raw.replace(',','.')):NaN;
    if(!Number.isFinite(count)||count>1000000)return {pack,review:true,text:'Anzahl prüfen: '+(raw||'fehlt')};
    const amount=format(count)+' Gebinde';
    if(!pack)return {pack,review:true,text:amount+' · Gebindegröße prüfen'};
    const total=new Intl.NumberFormat('de-DE',{maximumFractionDigits:9}).format(count*size)+' '+unit;
    const text=amount+' × '+(approx?'ca. ':'')+format(size)+' '+unit+' = '+(approx?'ca. ':'')+total;
    return {pack,text,review:approx,quantity:approx?'':text};
}
function completeExcel(row){
    if(row.conflict!==undefined || !row.site)return;
    const value=excelAmount(row);
    if(!row.pack && value.pack && !value.review)row.pack=value.pack;
    if(!row.quantity?.trim() && value.quantity)row.quantity=value.quantity;
}
// A free-text location or a product match alone cannot establish ownership.
function sitePlace(row,register,locations){
    const name=siteKey(row.location||'');
    if(!row.site || !row.product || !name)return null;
    const candidates=locations.filter(l=>siteKey(l.name)===name);
    if(candidates.length!==1)return null;
    const place=candidates[0];
    if(register.sites.some(s=>s!==row.site && siteKey(s)===name))return null;
    if(register.rows.some(other=>other!==row && siteKey(other.location||'')===name &&
        (other.site!==row.site || other.product===row.product)))return null;
    return place;
}
function siteStockView(box,row,p,register,after){
    const value=excelAmount(row);
    if(after && (row.raw || row.supplier)){
        box.append(el('p',value.review?'badge warn':'hint','Excel · '+value.text+(value.review?' · Bitte prüfen':'')));
    }
    const place=sitePlace(row,register,state.locations);
    if(!place || String(place.id)!==row.stockPlace){
        box.append(el('p','hint',place?'Buchungsort bestätigen · '+place.name:'Lagerort im Produkt prüfen'+(row.location?' · '+row.location:'')));
        return;
    }
    const entry=p.stock.find(s=>s.location_id===place.id);
    const label=entry?format(entry.packs)+' Gebinde × '+format(p.pack_size)+' '+p.unit+' = '+format(entry.packs*p.pack_size)+' '+p.unit:'Noch keine Buchung';
    box.append(el('strong','card-stock',place.name+' · '+label));
    if(state.permissions.stock)box.append(button('Bestand ändern · '+place.name,()=>{
        if(after && !after.ready())return;
        openStock(p,{place,site:row.site,revision:register.revision,before:entry?.packs??0,after});
    }));
}

function bookedPlaces(p){
    return (p.stock||[]).map(s=>{
        const place=state.locations.find(l=>l.id===s.location_id);
        return (place?.name||'#'+s.location_id)+': '+format(s.packs)+' Gebinde × '+format(p.pack_size)+' '+p.unit+' = '+format(s.packs*p.pack_size)+' '+p.unit;
    });
}
function stockCandidates(){
    return state.products.map(p=>{
        const lines=bookedPlaces(p);
        return {p,lines,terms:siteTerms([p.name,p.manufacturer,p.article,p.ean,...lines].join(' '))};
    });
}
function existingStockPicker(match,r,select,data){
    const search=el('input');search.type='search';
    search.placeholder='Produkt oder Lagerort im Kataster suchen';
    search.setAttribute('aria-label','Vorhandenes Produkt suchen für '+r.name);
    const results=el('div','site-match-detail');
    function update(){
        const manual=search.value.trim();
        const words=siteTerms(manual||r.name);
        results.replaceChildren();
        const candidates=data.filter(({terms,lines})=>manual?
            words.length && words.every(w=>terms.some(t=>t.includes(w))):
            lines.length && words.filter(w=>w.length>=4 && terms.includes(w)).length>=Math.min(2,words.length) && words.length);
        if(!candidates.length){
            results.append(el('small','hint',manual?'Kein Treffer. Suchbegriff kürzen.':'Vor Neuanlage auch nach Lagerort oder Namensbestandteilen suchen.'));
            return;
        }
        results.append(el('strong','','Kataster · alle Standorte ('+candidates.length+')'));
        for(const {p,lines} of candidates.slice(0,8)){
            const use=button([p.name,p.manufacturer,p.pack_size+' '+p.unit,'#'+p.id].filter(Boolean).join(' · '),()=>{
                if(!confirm(p.name+' für '+r.site+' auswählen? Lagerbestände bleiben unverändert.'))return;
                select.value=String(p.id);select.dispatchEvent(new Event('change'));
            });
            use.className='secondary';
            results.append(use,el('small','hint',lines.join(' · ')||'Noch keine Buchungen'));
        }
        if(candidates.length>8)results.append(el('small','hint','Weitere Treffer über die Suche eingrenzen.'));
    }
    search.oninput=update;update();match.append(search,results);
}

function mountSites(){
    const picker=$('inventory-site');
    picker.onchange=()=>{
        if(panel.hidden){
            for(const id of ['search','hazard-filter','category-filter','material-filter','location-filter'])$(id).value='';
            render();
        }else if(!busy){selected=picker.value||null;draw()}
        else picker.value=selected||'';
    };
    function mapping(book){
        const pane=el('section','workspace site-mapping');
        const label=(title,input)=>{
            const box=el('label','',title);
            box.append(input);
            return box;
        };
        const sheet=el('select'),line=el('select'),columns=el('div','mapping-columns');
        const error=el('p','hint'),fixed=el('input');
        fixed.placeholder='z. B. Hauptbetrieb';
        fixed.value=selected||'';
        const fixedLabel=label('Ein Standort für alle Zeilen',fixed);
        error.setAttribute('role','alert');
        book.sheets.forEach((s,i)=>sheet.add(new Option(s.name,String(i))));
        const heading=el('div','section-head');
        const cancel=button('Abbrechen',()=>draw());
        const apply=button('Vorschau übernehmen',()=>{
            try{
                const source=mappedSites(matrix,Number(line.value),selectors.map(x=>x.value),fixed.value);
                const merged=siteMerge(data,source);
                for(const row of merged.data.rows.slice(data.rows.length))completeExcel(row);
                if(merged.data.rows.length>3000 || merged.data.sites.length>64)throw Error('Register zu groß. Maximal 3000 Einträge an 64 Standorten.');
                if(merged.data.rows.some(r=>Object.values(r).some(v=>typeof v==='string' && Array.from(v).length>240)) || merged.data.sites.some(n=>Array.from(n).length>100))
                    throw Error('Ein Zellwert überschreitet 240 Zeichen oder ein Standort 100 Zeichen.');
                message='Vorschau · '+source.sites.length+' Standorte · '+(merged.data.rows.length-data.rows.length)+' neue Einträge · '+merged.skipped+' unverändert · '+merged.conflicts+' Konflikte';
                selected=null;data=merged.data;dirty=true;draw();
            }catch(e){error.textContent=e.message}
        });
        apply.className='primary';cancel.className='secondary';
        heading.append(el('h2','','Excel-Spalten zuordnen'),cancel,apply);
        const controls=el('div','mapping-columns');
        controls.append(label('Arbeitsblatt',sheet),label('Kopfzeile',line),fixedLabel);
        pane.append(heading,controls,el('p','hint','Für Listen mit einer Spalte je Betrieb die jeweiligen Mengen als „Standortspalte“ markieren. Bei einem Standort je Zeile „Standort“ und ggf. „Menge“ wählen. Unbenötigte Spalten ignorieren.'),error,columns);
        panel.replaceChildren(pane);
        let matrix=[],selectors=[],generation=0;
        function update(){
            const roles=selectors.map(s=>s.value);
            fixedLabel.hidden=roles.includes('matrix')||roles.includes('site');
            error.textContent='';
        }
        function renderFields(){
            const index=Number(line.value);
            const headers=matrix[index];
            const guessed=siteGuess(headers);
            const legacy=guessed[0]==='name' && guessed[1]==='supplier' && guessed[2]==='purpose' && !guessed.slice(3).some(Boolean);
            columns.replaceChildren();selectors=[];
            const width=Math.max(...matrix.slice(index).map(r=>r.length));
            for(let i=0;i<width;i++){
                const select=el('select');
                select.add(new Option('Ignorieren',''));
                for(const [key,names] of Object.entries(siteFields()))select.add(new Option(names[0],key));
                select.add(new Option('Standortspalte','matrix'));
                select.value=legacy && i>=3 && headers[i]?'matrix':guessed[i]||'';
                select.onchange=update;
                selectors.push(select);
                const box=label((i+1)+' · '+(headers[i]||'Ohne Titel'),select);
                const example=matrix.slice(index+1,index+11).find(r=>r[i]);
                box.append(el('small','hint',example?.[i]||'–'));
                columns.append(box);
            }
            update();
        }
        line.onchange=renderFields;
        sheet.onchange=async()=>{
            const id=++generation;
            apply.disabled=line.disabled=true;
            columns.replaceChildren();line.replaceChildren();error.textContent='Arbeitsblatt wird gelesen …';
            try{
                const result=await book.read(Number(sheet.value));
                if(id!==generation)return;
                matrix=result;
                matrix.forEach((r,i)=>line.add(new Option('Zeile '+r.excelRow+' · '+r.filter(Boolean).slice(0,3).join(' / ').slice(0,70),String(i))));
                line.value=String(Math.max(0,matrix.findIndex(r=>siteGuess(r).includes('name'))));
                renderFields();apply.disabled=line.disabled=false;
            }catch(e){if(id===generation)error.textContent=e.message}
        };
        sheet.onchange();
    }

    const inventory=document.querySelector('#gsk-app .inventory-shell > main');
    const panel=el('main');
    panel.id='site-register';
    panel.hidden=true;
    inventory.after(panel);
    const launch=button('Import & Zuordnung',()=>panel.hidden?open().catch(fail):exit());
    launch.id='site-launch';
    launch.hidden=true;
    launch.setAttribute('aria-controls',panel.id);
    launch.setAttribute('aria-pressed','false');
    launch.className='secondary';
    $('inventory-site-bar').append(launch);
    let data, selected=null, dirty=false, message='', busy=false;
    let renderedSite;
    const fail=e=>{
        message=e.message;
        notice(message,true);
        const info=panel.querySelector('[data-site-status]');
        if(info)info.textContent=message;
    };
    const changed=()=>{dirty=true; message='Ungespeicherte Änderungen';
        panel.querySelector('[data-site-status]').textContent=message;
        panel.querySelector('[data-save]').disabled=false;
        for(const keep of panel.querySelectorAll('[data-keep-draft]'))keep.disabled=false};
    function activate(active){
        inventory.hidden=active;
        panel.hidden=!active;
        launch.classList.toggle('is-active',active);
        launch.setAttribute('aria-pressed',String(active));
        for(const id of ['export-xlsx','export-csv','manage-shares']) $(id).hidden=active;
        launch.textContent=active?'Zurück zu Produkten':'Import & Zuordnung';
    }
    function exit(){
        if(busy || (dirty && !confirm('Ungespeicherte Änderungen verwerfen?')))return;
        renderedSite=undefined;
        dirty=false;
        activate(false);
        syncInventorySites(state.register);
        picker.value=state.register.sites.includes(selected)?selected:'';
        render();
    }
    window.addEventListener('beforeunload',event=>{
        if(dirty){event.preventDefault();event.returnValue=''}
    });
    async function open(){
        if(busy || !panel.hidden)return;
        busy=true;
        try{
            data=await request('/api/sites',{action:'read'});
            selected=data.sites.includes(picker.value)?picker.value:null;
            state.register=structuredClone(data);
            dirty=false;message='';panel.dataset.linked='';
            activate(true);
            draw();
        }finally{busy=false}
    }
    function draw(preferred){
        if(preferred && preferred.dataset.row!==undefined && data.rows[Number(preferred.dataset.row)]?.product)panel.dataset.linked='yes';
        const position=renderedSite===selected && panel.querySelector('.site-list')?siteViewport(panel,preferred):null;
        renderedSite=selected;
        panel.replaceChildren();
        const header=el('section','hero');
        const saveAll=async card=>{
            if(busy||!dirty)return;
            if(data.rows.some(r=>r.conflict!==undefined)){fail(Error('Bitte alle abweichenden Werte klären.'));return}
            if(!confirm('Alle Entwürfe und bestätigten Zuordnungen speichern? Es erfolgt keine Bestandsbuchung.'))return;
            await submit('save',card);
        };
        const save=button('Entwürfe & Zuordnungen speichern',()=>saveAll());
        save.dataset.save='1';save.disabled=!dirty;
        const file=el('input'); file.type='file';file.accept='.xlsx';file.hidden=true;
        file.onchange=async()=>{
            if(!file.files[0])return;
            busy=true;
            try{mapping(await siteWorkbook(file.files[0]))}
            catch(e){fail(e)}
            finally{busy=false}
        };
        const title=el('div');
        title.append(el('p','eyebrow','IMPORT & ZUORDNUNG'),el('h1','',selected===null?'Alle Standorte':selected||'Ohne Standort'),
            el('p','',message||'Produkte abgleichen, Lagerorte pflegen und Standortlisten exportieren.'));
        title.lastElementChild.dataset.siteStatus='1';
        title.lastElementChild.setAttribute('role','status');
        const actions=el('div','site-bar');
        const upload=button('Excel importieren',()=>file.click());
        upload.className='secondary';
        save.className='primary';
        actions.append(file,upload,save);
        header.append(title,actions);
        picker.replaceChildren(new Option('Alle Standorte',''),...data.sites.map(s=>new Option(s,s)));
        picker.value=selected||'';
        actions.append(button('+ Standort',()=>{
            const name=prompt('Name des neuen Standorts')?.trim();
            if(!name)return;
            if(data.sites.some(s=>siteKey(s)===siteKey(name))){message='Standort bereits vorhanden.';draw();return}
            data.sites.push(name);selected=name;dirty=true;draw();
        }));
        panel.append(header,state.archive.area);
        if(selected && !dirty){
            const tools=el('div','site-bar');
            const link=el('a','','Excel herunterladen');
            link.href=url('/api/site-export')+'?'+new URLSearchParams({site:selected});
            tools.append(link,button('Excel-Link erstellen',()=>{
                if(confirm('Leselink für zugeordnete Produkte dieses Standorts für 7 Tage erstellen? Jeder mit Link kann die aktuelle Datei abrufen. Ein alter Link verfällt.'))submit('share');
            }));
            if(data.links.some(x=>x.site===selected && x.until*1000>Date.now()))
                tools.append(button('Link widerrufen',()=>submit('revoke')));
            if(data.token){
                const field=el('input');field.readOnly=true;
                field.value=link.href+'&token='+data.token;field.onclick=()=>field.select();
                tools.append(field);delete data.token;
            }
            panel.append(tools);
        }
        const rows=data.rows.filter(r=>selected===null || r.site===selected);
        const stockIndex=stockCandidates();
        const suggestions=new Map(rows.map(r=>[r,siteSuggestions(r,state.products)]));
        const names=rows.filter(r=>!r.product && suggestions.get(r).length===1 && suggestions.get(r)[0].reason==='Name');
        if(names.length){
            const review=button(names.length+' Namensübereinstimmungen prüfen',()=>{
                const box=el('dialog','site-assignment');
                const closeReview=button('Fertig',()=>box.close());
                box.append(el('h2','','Produktvarianten prüfen'),el('p','hint','Nur bestätigte Paare übernehmen. Anschließend die Zuordnungen speichern.'),closeReview);
                for(const r of names.filter(r=>!r.product)){
                    const {p}=suggestions.get(r)[0];
                    const pair=el('section');
                    pair.append(el('strong','',r.site+' · '+r.name),
                        el('p','','Import · '+[r.supplier,r.pack,r.purpose].filter(Boolean).join(' · ')),
                        el('p','','Bestand · '+[p.name,p.manufacturer,p.article,p.pack_size+' '+p.unit].filter(Boolean).join(' · ')));
                    if(p.sds_id||p.sds_url){
                        const link=el('a','','SDB prüfen ↗');
                        link.href=p.sds_id?url('/api/files/'+p.sds_id):p.sds_url;
                        link.target='_blank';link.rel='noopener noreferrer';pair.append(link);
                    }
                    const accept=button('Zuordnen',()=>{
                        r.product=r.product?0:p.id;
                        accept.textContent=r.product?'Rückgängig':'Zuordnen';
                        changed();
                    });
                    accept.className='secondary';pair.append(accept);box.append(pair);
                }
                box.onclose=()=>{box.remove();draw()};
                $('gsk-app').append(box);box.showModal();
            });
            review.className='secondary';panel.append(review);
        }
        const strong=rows.filter(r=>!r.product && suggestions.get(r).length===1 && suggestions.get(r)[0].strong);
        if(strong.length){
            const bulk=button(strong.length+' eindeutige Vorschläge prüfen',()=>{
                const items=strong.filter(r=>!r.product);
                for(let i=0;i<items.length;i+=8){
                    const batch=items.slice(i,i+8);
                    const lines=batch.map(r=>{
                        const {p,reason}=suggestions.get(r)[0];
                        return [r.site,r.name,r.supplier,r.pack,reason,'→',p.name,p.manufacturer,p.article,p.pack_size+p.unit].filter(Boolean).join(' · ');
                    });
                    if(!confirm('Diese Zuordnungen bestätigen? Konzentration und Gebinde prüfen.\n\n'+lines.join('\n\n')))break;
                    for(const r of batch)r.product=suggestions.get(r)[0].p.id;
                    dirty=true;
                }
                draw();
            });
            bulk.className='secondary';
            panel.append(bulk);
        }
        const workspace=el('section','workspace'),heading=el('div','section-head');
        const captions=el('div');
        captions.append(el('h2','','Produkte & Zuordnung'),el('p','hint','Originalwerte bleiben ungebucht. Nur passende Varianten zuordnen.'));
        const search=el('input','site-list-search');search.type='search';search.placeholder='Produkt, Lieferant oder Lagerort suchen';
        search.setAttribute('aria-label',search.placeholder);
        heading.append(captions,search);
        workspace.append(heading);
        const list=el('div','site-list');
        const locationNames=new Map((state.locations||[]).map(place=>[place.id,place.name]));
        const stockPlaces=new Map(state.products.map(product=>[product.id,
            [...new Set((product.stock||[]).filter(stock=>stock.packs>0)
                .map(stock=>locationNames.get(stock.location_id)).filter(Boolean))]]));
        const indexes=new Map(data.rows.map((row,index)=>[row,index]));
        const includeLinked=el('input');includeLinked.type='checkbox';
        const showLinked=el('label');showLinked.append(includeLinked,' Bestätigte Zuordnungen bearbeiten');
        heading.append(showLinked);
        includeLinked.checked=!!panel.dataset.linked;
        includeLinked.onchange=()=>{panel.dataset.linked=includeLinked.checked?'yes':'';draw()};
        const visible=rows.filter(r=>!r.product||r.conflict!==undefined||includeLinked.checked);
        for(const r of visible){
            const card=el('div','site-card');
            card.dataset.row=String(indexes.get(r));
            const places=stockPlaces.get(r.product)||[];
            const updateFilter=()=>{card.dataset.filter=siteKey([r.name,r.supplier,r.site,r.purpose,r.location,...places].join(' '))};
            updateFilter();
            const info=el('div');
            info.append(el('strong','',r.name),el('p','',[r.site,r.supplier,r.purpose,r.maker,r.article,r.ean,r.ufi,r.pack].filter(Boolean).join(' · ')),
                el('span','','Originalwert '+(r.raw||'–')));
            if(r.conflict!==undefined){
                const resolve=use=>{if(use)r.raw=r.conflict;delete r.conflict;draw()};
                info.append(button('Bisherigen behalten',()=>resolve(false)),button('Neu übernehmen ('+r.conflict+')',()=>resolve(true)));
            }
            if(!r.site){
                const assign=el('select');assign.add(new Option('Standort wählen',''));
                data.sites.forEach(s=>assign.add(new Option(s,s)));
                assign.onchange=()=>{r.site=assign.value;dirty=true;draw()};
                info.append(assign);
            }
            const match=el('div'),select=el('select');
            select.setAttribute('aria-label','Produkt für '+r.name);
            select.add(new Option('Entwurf – nicht zugeordnet','0'));
            const matches=suggestions.get(r);
            const reasons=new Map(matches.map(m=>[m.p.id,m.reason]));
            const products=[...matches.map(m=>m.p),...state.products.filter(p=>!reasons.has(p.id))];
            for(const p of products)select.add(new Option((reasons.has(p.id)?reasons.get(p.id)+' · ':'')+[p.name,p.manufacturer,p.article,p.pack_size+' '+p.unit,'#'+p.id].filter(Boolean).join(' · '),String(p.id)));
            // The suggested option is a preview only. Saving other rows must not accept it.
            const preview=sitePreselection(r,matches);
            select.value=String(preview?.p.id??r.product);
            const detail=el('div','site-match-detail');
            function refresh(){
                detail.replaceChildren();
                const p=products.find(x=>x.id===Number(select.value));
                if(!p){
                    detail.textContent=matches.length===1?'1 Vorschlag · '+matches[0].reason+' · '+matches[0].p.name:
                        matches.length?matches.length+' Vorschläge · Bitte Produkt auswählen':'Neuer Entwurf';
                    return;
                }
                if(!r.product && preview){
                    const accept=button('Vorschlag übernehmen',()=>select.dispatchEvent(new Event('change')));
                    accept.className='primary';
                    detail.append(el('strong','','Vorschlag · '+preview.reason),
                        el('p','',[p.name,p.manufacturer,p.article,p.pack_size+' '+p.unit].filter(Boolean).join(' · ')),
                        el('small','hint','Noch nicht zugeordnet. Variante und Gebinde prüfen.'),accept);
                }
                detail.append(el('span','',[p.ufi,p.ghs,p.h_statements].filter(Boolean).join(' · ')));
                if(!p.sds_id && /^https?:\/\//i.test(p.sds_url||'')){const a=el('a','','SDB beim Hersteller');a.href=p.sds_url;a.target='_blank';a.rel='noopener';detail.append(a)}
                if(p.sds_id){const a=el('a','','SDB öffnen');a.href=url('/api/files/'+p.sds_id);a.target='_blank';a.rel='noopener';detail.append(a)}
            }
            select.onchange=()=>{
                const previous=r.product;
                r.product=Number(select.value);
                if(previous!==r.product){r.stockPlace='';changed()}
                if(!r.product){draw(card);return}
                const keys=['name','supplier','purpose','maker','pack','ean','ufi','article'];
                const others=data.rows.filter(x=>x!==r && !x.product && x.site && x.site!==r.site &&
                    keys.every(k=>siteKey(x[k]||'')===siteKey(r[k]||'')));
                if(others.length && confirm('Gleiche Produktangaben auch für diese Standorte bestätigen?\n'+others.map(x=>x.site).join(', ')+'\nAbbrechen übernimmt nur diese Zeile.')){
                    for(const x of others)x.product=r.product;
                }
                draw(card);
            };
            refresh();match.append(select,detail);
            if(!r.product)existingStockPicker(match,r,select,stockIndex);
            else for(const line of bookedPlaces(state.products.find(p=>p.id===r.product)||{}))match.append(el('small','hint','Kataster · alle Standorte · '+line));
            if(!r.product && state.permissions.editSafety){
                const create=button('Als Produkt anlegen',async()=>{
                    if(r.product)return;
                    const index=data.rows.indexOf(r);
                    if(dirty){
                        if(data.rows.some(x=>x.conflict!==undefined)){fail(Error('Bitte zuerst die Konflikte klären.'));return}
                        if(!confirm('Erst alle offenen Entwürfe und Zuordnungen speichern?'))return;
                        await submit('save');
                        if(dirty)return;
                    }
                    if(!confirm('Neues Produkt im gemeinsamen Bestand anlegen? Es kann in bestehenden Freigaben erscheinen. Vorhandene Produkte bitte über die Auswahlliste verknüpfen.'))return;
                    openProduct(null,{row:r,index,revision:data.revision,
                        lock(value){busy=value;panel.inert=value},
                        finish(){
                            this.lock(false);
                            if(!state.register?.revision || state.register.revision<=this.revision){message='Produkt gespeichert. Bitte Seite neu laden.';draw();return}
                            data=structuredClone(state.register);
                            message='Produkt angelegt und dem Entwurf zugeordnet.';
                            draw();
                        }
                    });
                });
                create.className='secondary';
                match.append(create);
                select.addEventListener('change',()=>{create.hidden=!!r.product});
            }
            const fields=el('div');
            {
                const status=el('small','hint',r.product?'Produkt zugeordnet':'Ohne Zuordnung als Entwurf speicherbar');
                const keep=button('Alle Änderungen speichern',()=>saveAll(card));
                keep.className='secondary';
                keep.disabled=!dirty;
                keep.dataset.keepDraft='1';
                fields.append(status,keep);
            }
            for(const [key,label] of [['location','Lagerort'],['note','Interne Notiz']]){
                const input=el('input');input.placeholder=label;input.setAttribute('aria-label',label);
                input.value=r[key]||'';
                if(key==='location')input.onchange=()=>draw(card);input.maxLength=240;
                input.oninput=()=>{r[key]=input.value;if(key==='location')r.stockPlace='';updateFilter();changed()};
                if(key==='location'){
                    const usePlace=name=>{
                        if(!name || name===input.value)return;
                        if(input.value.trim() && !confirm('Lagerort „'+input.value+'“ für '+(r.site||'diesen Eintrag')+' durch „'+name+'“ ersetzen?'))return;
                        input.value=name;
                        input.oninput();draw(card);
                    };
                    if(places.length){
                        const group=el('div','site-stock-places');
                        group.append(el('small','hint','Kataster · alle Standorte'));
                        for(const name of places){
                            const apply=button(name,()=>usePlace(name));
                            apply.className='secondary';
                            apply.setAttribute('aria-label',name+' für '+(r.site||'diesen Eintrag')+' übernehmen');
                            group.append(apply);
                        }
                        fields.append(group);
                    }
                    if(locationNames.size){
                        const choose=el('select','site-location-picker');
                        choose.setAttribute('aria-label','Lagerort aus dem Kataster für '+r.name+' wählen');
                        choose.add(new Option('Lagerort aus Kataster wählen …',''));
                        for(const name of locationNames.values())choose.add(new Option(name,name));
                        choose.onchange=()=>{usePlace(choose.value);choose.value=''};
                        fields.append(choose);
                    }
                }
                fields.append(input);
            }
            const product=state.products.find(p=>p.id===r.product);
            const place=sitePlace(r,data,state.locations);
            if(place && product){
                const linked=r.stockPlace===String(place.id);
                fields.append(button(linked?'Buchungsort lösen':'Buchungsort bestätigen',()=>{
                    if(!linked && !confirm(place.name+' für '+product.name+' ausschließlich '+r.site+' zuordnen? Bitte tatsächlichen Lagerort prüfen.'))return;
                    r.stockPlace=linked?'':String(place.id);changed();draw(card);
                }));
            }
            if(product){
                siteStockView(info,r,product,data,{
                    ready(){if(dirty||busy){notice('Bitte zuerst speichern.',true);return false}return true},
                    refresh(){data=structuredClone(state.register);draw(card)}
                });
            }else if(r.raw || r.pack){
                const value=excelAmount(r);
                info.append(el('p',value.review?'badge warn':'hint','Excel · '+value.text+(value.review?' · Bitte prüfen':'')));
            }
            if(r.quantity)fields.append(el('small','hint','Gespeicherte Mengenangabe · '+r.quantity));
            const proposed={...r};
            completeExcel(proposed);
            if(proposed.quantity!==r.quantity || proposed.pack!==r.pack){
                fields.append(button('Leere Felder aus Excel ergänzen',()=>{completeExcel(r);changed();draw(card)}));
            }
            card.append(info,match,fields);list.append(card);
        }
        if(!visible.length)list.append(el('p','hint',data.sites.length?'Keine offenen Zuordnungen.':'Excel-Liste importieren oder mit „+ Standort“ beginnen.'));
        search.oninput=()=>{
            const keyword=siteKey(search.value);
            for(const card of list.querySelectorAll('.site-card'))card.hidden=!card.dataset.filter.includes(keyword);
        };
        workspace.append(list);
        panel.append(workspace);
        if(position){
            search.value=position.query;
            if(position.query)search.oninput();
            restoreSiteViewport(panel,position);
        }
    }
    async function submit(action,card){
        if(busy)return;
        if(action!=='save' && dirty){fail(Error('Bitte zuerst die Änderungen speichern.'));return}
        busy=true;panel.inert=true;
        try{
            data=action==='save'?await storeSiteDraft(data):await request('/api/sites',{action,revision:data.revision,site:selected});
            if(action==='save')state.archive?.changes(data);
            syncInventorySites(structuredClone(data));
            dirty=false;message=action==='share'?'Link jetzt kopieren. Er wird nur einmal angezeigt.':'Gespeichert.';
            draw(card);
            if(action==='save')notice('Standortänderungen gespeichert.');
        }catch(e){
            fail(Error((action==='save'?'Speichern nicht bestätigt. ':'')+e.message));
        }finally{busy=false;panel.inert=false}
    }
}

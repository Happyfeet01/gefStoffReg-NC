(() => {
  const init = () => {
    const form = document.getElementById('gsk-key-form');
    if (!form || form.dataset.ready) return;
    const search=document.getElementById('gsk-search-settings');
    const test=document.getElementById('gsk-test-search');
    const feedback=document.getElementById('gsk-search-status');
    if(!search || !test || !feedback)return;
    form.dataset.ready='true';
    let busy=false, pending=false;
    const runSearchSettings=async (action,automatic=false)=>{
      if(busy){if(automatic)pending=true;return}
      if(action==='save'&&!search.checkValidity()){
        feedback.textContent='Ungültige Eingabe. Änderungen noch nicht gespeichert.';
        return;
      }
      const fields=search.elements;
      if(action==='test' && !confirm('Gespeicherten Suchdienst mit „Natriumchlorid“ testen? Bei KI-Anbietern oder Brave kann dieser Aufruf kostenpflichtig sein. Die optionale KI-Auswertung nach SearXNG wird nicht getestet.'))return;
      const body={action};
      if(action==='save'){
        for(const name of ['engine','browser','language','country','browserUrl','searchLimit','fallback','monthlyLimit','cacheDays'])body[name]=fields.namedItem(name).value;
        body.autoSds=fields.namedItem('autoSds').checked;
        if(!automatic){
          body.braveKey=fields.namedItem('braveKey').value;
          body.claudeKey=fields.namedItem('claudeKey').value;
        }
        body.deleteClaude=!automatic && fields.namedItem('deleteClaude').checked;
        if(body.deleteClaude && body.claudeKey){feedback.textContent='Claude-Schlüssel entweder speichern oder löschen.';return}
        body.deleteBrave=!automatic && fields.namedItem('deleteBrave').checked;
        if(body.deleteBrave && body.braveKey){feedback.textContent='Bitte entweder speichern oder löschen.';return}
      }
      const payload=new FormData();
      payload.set('payload',JSON.stringify(body));
      const submit=search.querySelector('[type=submit]');
      busy=true;
      test.disabled=submit.disabled=true;
      feedback.textContent=action==='save'?'Speichere …':'Verbindung wird geprüft …';
      try{
        const response=await fetch(OC.generateUrl('/apps/gefahrstoffkataster/api/settings/search'),{method:'POST',keepalive:true,headers:{requesttoken:OC.requestToken},body:payload});
        const data=await response.json();
        if(!response.ok)throw Error(data.error||'HTTP '+response.status);
        if(action==='test'){feedback.textContent='Suchdienst erreichbar · '+data.count+' Treffer';return}
        if(!automatic){
          fields.namedItem('claudeKey').value='';
          fields.namedItem('deleteClaude').checked=false;
          fields.namedItem('braveKey').value='';
          fields.namedItem('deleteBrave').checked=false;
        }
        document.getElementById('gsk-claude-state').textContent=data.claude?'Gespeichert':'Kein Schlüssel gespeichert';
        document.getElementById('gsk-brave-state').textContent=data.brave?'Gespeichert':'Kein Schlüssel gespeichert';
        feedback.textContent='Suchoptionen gespeichert. Bereits geöffnete App neu laden.';
      }catch(e){feedback.textContent=e.message}
      finally{
        busy=test.disabled=submit.disabled=false;
        if(pending){pending=false;runSearchSettings('save',true)}
      }
    };
    search.addEventListener('change',event=>{
      if(!['braveKey','claudeKey','deleteBrave','deleteClaude'].includes(event.target.name)){
        runSearchSettings('save',true);
      }
    });
    window.addEventListener('beforeunload',event=>{
      if(pending && search.isConnected){event.preventDefault();event.returnValue=true}
    });
    search.addEventListener('submit',event=>{event.preventDefault();runSearchSettings('save')});
    test.onclick=()=>runSearchSettings('test');
    const input = document.getElementById('gsk-api-key');
    const provider = document.getElementById('gsk-provider');
    const remove = document.getElementById('gsk-key-delete');
    const select = document.getElementById('gsk-provider-save');
    const message = document.getElementById('gsk-key-message');
    const status = document.getElementById('gsk-key-status');
    const save = form.querySelector('[type="submit"]');
    const configured = {openai: form.dataset.openai === '1', mistral: form.dataset.mistral === '1'};
    const refresh = () => {
      status.textContent = configured[provider.value] ? 'Persönlicher Schlüssel für diesen Anbieter gespeichert.' : 'Kein persönlicher Schlüssel für diesen Anbieter gespeichert.';
      remove.disabled = !configured[provider.value];
    };
    let savedProvider=provider.value;
    provider.addEventListener('change', () => {input.value=''; refresh(); update('select');});
    const update = async action => {
      if (action === 'save' && !input.value.trim()) {message.textContent = 'Bitte einen API-Schlüssel eingeben.'; return;}
      const chosen = provider.value;
      save.disabled = remove.disabled = select.disabled = provider.disabled = true;
      message.textContent = 'Wird gespeichert …';
      try {
        const data = new FormData();
        data.set('action', action); data.set('provider', chosen);
        if (action === 'save') data.set('key', input.value.trim());
        const response = await fetch(OC.generateUrl('/apps/gefahrstoffkataster/api/settings/key'), {
          method: 'POST', keepalive:true, headers: {requesttoken: OC.requestToken}, body: data,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Speichern fehlgeschlagen.');
        if(action!=='delete')savedProvider=chosen;
        configured[chosen] = result.configured;
        input.value = '';
        message.textContent = action === 'delete' ? 'Persönlicher Schlüssel gelöscht.' : 'Gespeichert. Anbieter: ' + (chosen === 'mistral' ? 'Mistral' : 'OpenAI') + '.';
      } catch (error) {provider.value=savedProvider; message.textContent = error.message || 'Speichern fehlgeschlagen.';}
      finally {save.disabled = select.disabled = provider.disabled = false; refresh();}
    };
    form.addEventListener('submit', event => {event.preventDefault(); update('save');});
    remove.addEventListener('click', () => update('delete'));
    select.addEventListener('click', () => update('select'));
    refresh();
  };
  new MutationObserver(init).observe(document.documentElement,{childList:true,subtree:true});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

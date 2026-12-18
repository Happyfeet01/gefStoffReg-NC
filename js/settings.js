(() => {
  const init = () => {
    const form = document.getElementById('gsk-key-form');
    if (!form || form.dataset.ready) return;
    form.dataset.ready = 'true';
    const search=document.getElementById('gsk-search-settings');
    const test=document.getElementById('gsk-test-search');
    const feedback=document.getElementById('gsk-search-status');
    const runSearchSettings=async action=>{
      const fields=search.elements;
      if(action==='test' && !confirm('Gespeicherten Suchdienst mit „Natriumchlorid“ testen? Bei KI-Anbietern oder Brave kann dieser Aufruf kostenpflichtig sein. Die optionale KI-Auswertung nach SearXNG wird nicht getestet.'))return;
      const body={action};
      if(action==='save'){
        for(const name of ['engine','browser','language','country','browserUrl','braveKey','claudeKey','searchLimit','fallback','monthlyLimit','cacheDays'])body[name]=fields.namedItem(name).value;
        body.autoSds=fields.namedItem('autoSds').checked;
        body.deleteClaude=fields.namedItem('deleteClaude').checked;
        if(body.deleteClaude && body.claudeKey){feedback.textContent='Claude-Schlüssel entweder speichern oder löschen.';return}
        body.deleteBrave=fields.namedItem('deleteBrave').checked;
        if(body.deleteBrave && body.braveKey){feedback.textContent='Bitte entweder speichern oder löschen.';return}
      }
      const payload=new FormData();
      payload.set('payload',JSON.stringify(body));
      const submit=search.querySelector('[type=submit]');
      test.disabled=submit.disabled=true;
      feedback.textContent=action==='save'?'Speichere …':'Verbindung wird geprüft …';
      try{
        const response=await fetch(OC.generateUrl('/apps/gefahrstoffkataster/api/settings/search'),{method:'POST',headers:{requesttoken:OC.requestToken},body:payload});
        const data=await response.json();
        if(!response.ok)throw Error(data.error||'HTTP '+response.status);
        if(action==='test'){feedback.textContent='Suchdienst erreichbar · '+data.count+' Treffer';return}
        fields.namedItem('claudeKey').value='';
        fields.namedItem('deleteClaude').checked=false;
        document.getElementById('gsk-claude-state').textContent=data.claude?'Gespeichert':'Kein Schlüssel gespeichert';
        fields.namedItem('braveKey').value='';
        fields.namedItem('deleteBrave').checked=false;
        document.getElementById('gsk-brave-state').textContent=data.brave?'Gespeichert':'Kein Schlüssel gespeichert';
        feedback.textContent='Gespeichert. Bereits geöffnete App neu laden.';
      }catch(e){feedback.textContent=e.message}
      finally{test.disabled=submit.disabled=false}
    };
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
    provider.addEventListener('change', () => {input.value = ''; refresh(); message.textContent = 'Zum Aktivieren „Anbieter verwenden“ oder einen neuen Schlüssel speichern.';});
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
          method: 'POST', headers: {requesttoken: OC.requestToken}, body: data,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Speichern fehlgeschlagen.');
        configured[chosen] = result.configured;
        input.value = '';
        message.textContent = action === 'delete' ? 'Persönlicher Schlüssel gelöscht.' : 'Gespeichert. Anbieter: ' + (chosen === 'mistral' ? 'Mistral' : 'OpenAI') + '.';
      } catch (error) {message.textContent = error.message || 'Speichern fehlgeschlagen.';}
      finally {save.disabled = select.disabled = provider.disabled = false; refresh();}
    };
    form.addEventListener('submit', event => {event.preventDefault(); update('save');});
    remove.addEventListener('click', () => update('delete'));
    select.addEventListener('click', () => update('select'));
    refresh();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

(() => {
  async function post(route, values) {
    const body = new FormData();
    for (const [key, value] of Object.entries(values)) body.set(key, value);
    const response = await fetch(OC.generateUrl('/apps/gefahrstoffkataster/api/settings/' + route), {
      method: 'POST', keepalive: true, headers: {requesttoken: OC.requestToken}, body,
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'HTTP ' + response.status);
    return data;
  }

  function init() {
    const root = document.getElementById('gsk-api-settings');
    if (!root || root.dataset.ready) return;
    const find = selector => root.querySelector(selector);
    const search = find('#gsk-search-settings');
    const provider = find('#gsk-provider');
    const secrets = [...root.querySelectorAll('.gsk-secret')];
    if (!search || !provider || secrets.length !== 4 || !secrets[3].querySelector('[role=status]')) return;
    root.dataset.ready = '1';
    const fields = search.elements;
    const feedback = find('#gsk-search-status');
    const test = find('#gsk-test-search');
    const info = find('#gsk-engine-info');
    let busy = false, pending = false, dirty = false;
    function refresh() {
      const custom = fields.browser.value === 'custom';
      find('#gsk-custom').hidden = fields.browserUrl.disabled = !custom;
      const engine = fields.engine.value;
      const key = secrets.find(form => form.dataset.provider === engine);
      const unavailable = engine.startsWith('searx') && info.dataset.searx !== '1';
      const missing = key && key.dataset.saved !== '1';
      info.textContent = engine === 'manual' ? 'Die Suche öffnet einen neuen Browser-Tab.'
        : unavailable ? 'SearXNG ist auf diesem Server noch nicht eingerichtet.'
        : missing ? 'Für diesen Suchdienst fehlt noch der persönliche API-Schlüssel.' : '';
      test.hidden = engine === 'manual';
      test.disabled = !!(busy || unavailable || missing || dirty);
    }
    async function run(action) {
      if (busy) { if (action === 'save') pending = true; return; }
      const payload = {action};
      if (action === 'save') {
        dirty = true;
        refresh();
        if (!search.checkValidity()) {
          feedback.textContent = 'Noch nicht gespeichert. Bitte die Eingaben prüfen.';
          return;
        }
        for (const name of ['engine','browser','language','country','browserUrl','searchLimit','fallback','monthlyLimit','cacheDays']) {
          payload[name] = fields[name].value;
        }
        payload.autoSds = fields.autoSds.checked;
      } else if (!confirm('Gespeicherten Suchdienst mit „Natriumchlorid“ testen? Es können Kosten entstehen. Die zusätzliche KI-Auswertung bei SearXNG wird nicht getestet.')) return;
      busy = true;
      refresh();
      feedback.textContent = action === 'save' ? 'Speichere …' : 'Teste Verbindung …';
      try {
        const data = await post('search', {payload: JSON.stringify(payload)});
        if (action === 'save') dirty = pending;
        feedback.textContent = action === 'save' ? 'Suche gespeichert. Bereits geöffnete App neu laden.' : 'Suchdienst erreichbar · ' + data.count + ' Treffer';
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        busy = false;
        refresh();
        if (pending) { pending = false; run('save'); }
      }
    }
    search.addEventListener('change', () => run('save'));
    search.addEventListener('submit', event => { event.preventDefault(); run('save'); });
    search.addEventListener('invalid', event => {
      if (event.target.closest('details')) event.target.closest('details').open = true;
    }, true);
    test.onclick = () => run('test');
    let saved = provider.value;
    provider.onchange = async () => {
      const status = find('#gsk-provider-status');
      provider.disabled = true;
      status.textContent = 'Speichere …';
      try {
        await post('key', {action: 'select', provider: provider.value});
        saved = provider.value;
        status.textContent = 'Auswertungsanbieter gespeichert.';
      } catch (error) {
        provider.value = saved;
        status.textContent = error.message;
      } finally { provider.disabled = false; }
    };
    for (const form of secrets) {
      const input = form.querySelector('input');
      const remove = form.querySelector('[type=button]');
      const submit = form.querySelector('[type=submit]');
      const message = form.querySelector('[role=status]');
      const name = form.querySelector('h4').textContent;
      async function change(action) {
        if (input.disabled) return;
        const values = {provider: form.dataset.provider, action};
        if (action === 'save') {
          values.key = input.value.trim();
          if (!values.key) { message.textContent = 'Bitte einen Schlüssel eingeben.'; return; }
        } else if (!confirm('Persönlichen Schlüssel für ' + name + ' löschen?')) return;
        message.textContent = 'Bitte warten …';
        input.disabled = submit.disabled = remove.disabled = true;
        try {
          const result = await post('key', values);
          form.dataset.saved = result.configured ? '1' : '0';
          form.querySelector('.gsk-state').textContent = result.configured ? 'Schlüssel gespeichert' : 'Kein persönlicher Schlüssel';
          if (action === 'save') input.value = '';
          message.textContent = result.configured ? 'Gespeichert.' : 'Gelöscht.';
        } catch (error) { message.textContent = error.message; }
        finally {
          input.disabled = submit.disabled = false;
          remove.disabled = form.dataset.saved !== '1';
          refresh();
        }
      }
      form.onsubmit = event => { event.preventDefault(); change('save'); };
      remove.onclick = () => change('delete');
    }
    window.addEventListener('beforeunload', event => {
      if (root.isConnected && (pending || (dirty && !busy) || secrets.some(form => form.querySelector('input').value))) {
        event.preventDefault();
        event.returnValue = true;
      }
    });
    refresh();
  }
  new MutationObserver(init).observe(document.documentElement, {childList:true, subtree:true});
  init();
})();

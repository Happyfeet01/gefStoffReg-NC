<?php /** @var array $_ */ ?>
<section class="section" id="gsk-api-settings">
<h2>Gefahrstoffkataster – Suche</h2>
<p>Die manuelle Suche öffnet den gewählten Suchdienst im Browser. Dafür ist kein API-Schlüssel erforderlich.</p>
<p>Suchoptionen und KI-Anbieter werden bei Änderungen automatisch gespeichert. Neue Schlüssel und Löschaufträge bitte mit dem jeweiligen Speicherknopf bestätigen.</p>
<form id="gsk-search-settings" autocomplete="off">
<?php foreach ([
    'browser'=>['Manuelle Websuche',['duckduckgo'=>'DuckDuckGo','google'=>'Google','bing'=>'Bing','startpage'=>'Startpage','custom'=>'Eigene SearXNG-Webseite']],
    'engine'=>['Recherche in der App',['manual'=>'Nur Browser · keine API','searxng'=>'SearXNG ohne KI','searx_ai'=>'SearXNG mit KI-Auswertung','brave'=>'Brave Search API','claude'=>'Claude Websuche','mistral'=>'Mistral Websuche','openai'=>'OpenAI mit direkter Websuche']],
    'language'=>['Dokumentensprache',['de'=>'Deutsch','en'=>'Englisch']],
    'country'=>['Bevorzugtes Land',['DE'=>'Deutschland','AT'=>'Österreich','CH'=>'Schweiz','GB'=>'Großbritannien','US'=>'USA']],
] as $field=>[$label,$choices]): ?>
<p><label><?php p($label); ?> <select name="<?php p($field); ?>">
<?php foreach ($choices as $value=>$text): ?>
<option value="<?php p($value); ?>" <?php if ($_['search'][$field]===$value) p('selected'); ?>><?php p($text); ?></option>
<?php endforeach; ?>
</select></label></p>
<?php endforeach; ?>
<p><label>Eigene SearXNG-Webseite (nur Browser) <input name="browserUrl" type="url" maxlength="600" placeholder="https://example.org/search" value="<?php p($_['search']['browserUrl']); ?>"></label></p>
<p>SearXNG für die App ist <?php p($_['searx']?'serverseitig konfiguriert.':'noch nicht eingerichtet. Die Administration setzt gefahrstoffkataster_searxng_url.'); ?></p>
<p><label>Ersatzanbieter nach Rückfrage <select name="fallback">
<?php foreach ([''=>'Keiner','openai'=>'OpenAI','claude'=>'Claude','mistral'=>'Mistral'] as $id=>$text): ?>
<option value="<?php p($id); ?>" <?php if ($_['search']['fallback']===$id) p('selected'); ?>><?php p($text); ?></option>
<?php endforeach; ?>
</select></label></p>
<p><label>Direkte KI-Suchanfragen pro Monat (0 = unbegrenzt) <input name="monthlyLimit" type="number" min="0" max="100000" value="<?php p($_['search']['monthlyLimit']); ?>"></label></p>
<p><label>KI-Treffer im Nextcloud-Cache in Tagen (0 = aus) <input name="cacheDays" type="number" min="0" max="30" value="<?php p($_['search']['cacheDays']); ?>"></label></p>
<p><label><input name="autoSds" type="checkbox" <?php if ($_['search']['autoSds']) p('checked'); ?>> Nach Bestätigung eines neuen SDB-Links in der Variante das PDF abrufen und auswerten</label></p>
<p><label>Maximale Suchaufrufe je Anfrage (OpenAI und Claude) <input name="searchLimit" type="number" min="1" max="5" value="<?php p($_['search']['searchLimit']); ?>"></label></p>
<p><label>Anthropic API-Schlüssel für Claude <input name="claudeKey" type="password" maxlength="512" autocomplete="new-password"></label>
<span id="gsk-claude-state"><?php p($_['claude']?'Gespeichert':'Kein Schlüssel gespeichert'); ?></span></p>
<p><label><input type="checkbox" name="deleteClaude"> Claude-Schlüssel beim Speichern löschen</label></p>
<p><label>Brave Search API-Schlüssel <input name="braveKey" type="password" maxlength="512" autocomplete="new-password"></label>
<span id="gsk-brave-state"><?php p($_['brave']?'Gespeichert':'Kein Schlüssel gespeichert'); ?></span></p>
<p><label><input type="checkbox" name="deleteBrave"> Brave-Schlüssel beim Speichern löschen</label></p>
<p>Externe Suchdienste erhalten Suchbegriff, Hersteller und Region. Für OpenAI und Mistral den jeweiligen persönlichen Schlüssel unten hinterlegen. Mistral steuert die Anzahl der Suchaufrufe selbst. SearXNG mit KI sendet zusätzlich Treffer an den unten gewählten Anbieter. Produktmerkblätter werden in diesem Modus direkt über SearXNG gesucht. API-Aufrufe können Kosten verursachen.</p>
<button type="submit" class="primary">Suche und Schlüssel speichern</button>
<button type="button" id="gsk-test-search">Verbindung testen</button>
<p id="gsk-search-status" role="status"></p>
</form>
<h3>KI für Auswertung und Etiketten</h3>
<form id="gsk-key-form" data-openai="<?php p($_['openai'] ? '1' : '0'); ?>" data-mistral="<?php p($_['mistral'] ? '1' : '0'); ?>">
<p><label for="gsk-provider">KI-Anbieter</label></p>
<select id="gsk-provider" autocomplete="off">
<option value="openai" <?php if ($_['provider'] === 'openai') p('selected'); ?>>OpenAI</option>
<option value="mistral" <?php if ($_['provider'] === 'mistral') p('selected'); ?>>Mistral</option>
</select>
<button type="button" id="gsk-provider-save">Anbieter verwenden</button>
<p id="gsk-key-status"></p>
<p><label for="gsk-api-key">Neuer API-Schlüssel für den ausgewählten Anbieter</label></p>
<p><input type="password" id="gsk-api-key" autocomplete="new-password" spellcheck="false" maxlength="512" /></p>
<p>Schlüssel werden pro Benutzer verschlüsselt gespeichert und nicht wieder angezeigt. Speichern aktiviert den ausgewählten Anbieter. Kontingente und Kosten richten sich nach deinem API-Konto. Es gibt keinen automatischen Anbieterwechsel. Nur OpenAI kann auf einen vorhandenen Server-Schlüssel zurückgreifen.</p>
<button type="submit" class="primary">Schlüssel speichern</button>
<button type="button" id="gsk-key-delete">Persönlichen Schlüssel löschen</button>
<p id="gsk-key-message" role="status" aria-live="polite"></p>
</form>
</section>

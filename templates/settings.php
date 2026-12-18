<?php /** @var array $_ */
$providers=['openai'=>'OpenAI','mistral'=>'Mistral','claude'=>'Anthropic (Claude)','brave'=>'Brave Search'];
$choices=[
    'engine'=>['Recherche in der App',['manual'=>'Nur Browser','openai'=>'OpenAI','mistral'=>'Mistral','claude'=>'Claude','brave'=>'Brave Search','searxng'=>'SearXNG','searx_ai'=>'SearXNG mit KI-Auswertung']],
    'browser'=>['Suchmaschine im Browser',['duckduckgo'=>'DuckDuckGo','google'=>'Google','bing'=>'Bing','startpage'=>'Startpage','custom'=>'Eigene SearXNG-Webseite']],
    'language'=>['Dokumentensprache',['de'=>'Deutsch','en'=>'Englisch']],
    'country'=>['Land',['DE'=>'Deutschland','AT'=>'Österreich','CH'=>'Schweiz','GB'=>'Großbritannien','US'=>'USA']],
    'fallback'=>['Ersatzanbieter nach Rückfrage',[''=>'Keiner','openai'=>'OpenAI','mistral'=>'Mistral','claude'=>'Claude']],
];
?>
<section class="section" id="gsk-api-settings">
<h2>Gefahrstoffkataster – Suche</h2>
<p>Änderungen werden automatisch gespeichert. API-Schlüssel speicherst du für jeden Dienst einzeln.</p>
<form id="gsk-search-settings" autocomplete="off">
<h3>Produktsuche und Dokumente</h3>
<div class="gsk-grid">
<?php foreach ($choices as $field=>[$label,$options]): ?>
<label><?php p($label); ?><select name="<?php p($field); ?>">
<?php foreach ($options as $value=>$text): ?>
<option value="<?php p($value); ?>" <?php if ($_['search'][$field]===$value) p('selected'); ?>><?php p($text); ?></option>
<?php endforeach; ?>
</select></label>
<?php if ($field==='browser'): ?>
<label id="gsk-custom">Eigene Suchadresse<input name="browserUrl" type="url" required maxlength="600" placeholder="https://example.org/search" value="<?php p($_['search']['browserUrl']); ?>"></label>
<?php endif; endforeach; ?>
</div>
<p id="gsk-engine-info" data-searx="<?php p((int)$_['searx']); ?>"></p>
<p>Externe Suchdienste erhalten Suchbegriff, Hersteller und Region. SearXNG mit KI sendet Treffer zusätzlich an die ausgewählte KI. API-Aufrufe können Kosten verursachen.</p>
<details><summary>Limits, Cache und Sicherheitsdatenblätter</summary>
<div class="gsk-grid">
<?php foreach (['monthlyLimit'=>['KI-Anfragen pro Monat (0 = unbegrenzt)',0,100000],'searchLimit'=>['Suchschritte je Anfrage (OpenAI und Claude)',1,5],'cacheDays'=>['Cache in Tagen (0 = aus)',0,30]] as $field=>[$label,$min,$max]): ?>
<label><?php p($label); ?><input name="<?php p($field); ?>" required type="number" min="<?php p($min); ?>" max="<?php p($max); ?>" value="<?php p($_['search'][$field]); ?>"></label>
<?php endforeach; ?>
</div>
<label><input name="autoSds" type="checkbox" <?php if ($_['search']['autoSds']) p('checked'); ?>> Bestätigten SDB-Link automatisch abrufen und auswerten</label>
</details>
<button type="submit">Suche speichern</button>
<button type="button" id="gsk-test-search">Verbindung testen</button>
<p id="gsk-search-status" role="status"></p>
</form>
<h3>KI für Auswertung und Etiketten</h3>
<label>Auswertungsanbieter <select id="gsk-provider" autocomplete="off">
<?php foreach (['openai','mistral'] as $id): ?>
<option value="<?php p($id); ?>" <?php if ($_['provider']===$id) p('selected'); ?>><?php p($providers[$id]); ?></option>
<?php endforeach; ?>
</select></label>
<p id="gsk-provider-status" role="status"></p>
<h3>Persönliche API-Schlüssel</h3>
<p>Die Schlüssel werden verschlüsselt gespeichert. Gespeicherte Werte bleiben ausgeblendet. Das Speichern wechselt keinen Anbieter.</p>
<div class="gsk-grid">
<?php foreach ($providers as $id=>$name): ?>
<form class="gsk-secret" data-provider="<?php p($id); ?>" data-saved="<?php p((int)$_[$id]); ?>" autocomplete="off">
<h4><?php p($name); ?></h4>
<p class="gsk-state"><?php p($_[$id]?'Schlüssel gespeichert':'Kein persönlicher Schlüssel'); ?></p>
<label>Neuer Schlüssel für <?php p($name); ?><input type="password" required autocomplete="new-password" maxlength="512" spellcheck="false"></label>
<button type="submit" class="primary">Speichern</button>
<button type="button" <?php if (!$_[$id]) p('disabled'); ?>>Löschen</button>
<p role="status"></p>
</form>
<?php endforeach; ?>
</div>
</section>

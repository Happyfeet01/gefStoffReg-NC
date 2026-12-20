// Lightweight regression for the unified inventory (no Nextcloud or browser needed).
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const source = readFileSync(__dirname + '/../js/app.js', 'utf8');
const template=readFileSync(__dirname+'/../templates/main.php','utf8');
assert.equal((template.match(/id="inventory-site"/g)||[]).length,1);
assert.doesNotMatch(template,/id="view-(lager|gefahr)"/);
const state={};
const matchingLine = source.split('\n').find(line => line.includes('const matching=state.products.filter'));
assert.ok(matchingLine, 'Product filter not found');
const matching = new Function('state', 'q', 'loc', 'hazard', 'kind', 'category', matchingLine + '\nreturn matching;');
const makeProduct = (name, hazardous) => ({
  name, hazardous, category:'', manufacturer:'', article:'', ean:'', ufi:'', stock:[],
});
const products = [makeProduct('Papierhandtücher', false), makeProduct('Chlorbleichlauge', true)];
state.products = products;
assert.equal(matching(state, '', '', '').length, 2, 'Lager must show all products');

assert.deepEqual(matching(state, '', '', 'hazard').map(p => p.name), ['Chlorbleichlauge'], 'Kataster must show only explicitly flagged hazards');
assert.equal(products.length, 2, 'Changing the view must not modify products');

// Materialart is independent of hazardous status, and legacy products remain unclassified.
products[0].material_kind = 'consumable';
products[0].category='Sanitär';
assert.deepEqual(matching(state,'','','missing').map(p=>p.name),['Chlorbleichlauge']);
products[0].checked_at='2026-12-01';
assert.deepEqual(matching(state,'','','review').map(p=>p.name),['Chlorbleichlauge']);

assert.deepEqual(matching(state, '', '', '', 'consumable').map(p=>p.name), ['Papierhandtücher']);
assert.deepEqual(matching(state, '', '', '', 'unclassified').map(p=>p.name), ['Chlorbleichlauge']);

assert.deepEqual(matching(state, '', '', '', '', 'Sanitär').map(p=>p.name), ['Papierhandtücher']);
assert.deepEqual(matching(state, '', '', '', '', 'Wasserpflege').map(p=>p.name), []);
console.log('Inventory navigation, material-kind and category filtering passed');

state.siteIds=new Set();
assert.equal(matching(state,'','','').length,0);
state.siteIds=null;
assert.equal(matching(state,'','','').length,2);

// Guard the compiled release input against accidentally replacing the app CSS with a fragment.
const inventoryCss = readFileSync(__dirname + '/../css/style.css', 'utf8');
assert.doesNotMatch(inventoryCss, /^\s*(undefined|null)\s*$/m, 'Invalid stylesheet content');
for (const selector of ['#gsk-app', '#gsk-app .topbar', '#gsk-app .metrics', '#gsk-app .workspace',
    '#gsk-app .mode-switch', '#gsk-app .card', '#gsk-app .site-tabs', '#gsk-app .archive-settings']) {
    assert.ok(inventoryCss.includes(selector + ' {'), 'Missing layout selector: ' + selector);
}
assert.match(inventoryCss, /@media\s*\(\s*max-width:\s*720px\s*\)[^{]*\{[^@]*?\.metrics\s*\{[^}]*repeat\(2,/,
    'Missing mobile two-column metrics layout');
console.log('Inventory stylesheet and mobile layout guards passed');

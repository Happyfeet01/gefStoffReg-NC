// Lightweight regression for the two inventory views (no Nextcloud or browser needed).
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const source = readFileSync(__dirname + '/../js/app.js', 'utf8');
const start = source.indexOf('// Navigation is a view');
const end = source.indexOf('function render(){', start);
assert.ok(start >= 0 && end > start, 'Navigation function not found');
const elements = {};
for (const id of ['view-lager', 'view-gefahr', 'view-title', 'view-description', 'inventory-title', 'inventory-hint', 'hazard-filter', 'material-filter-wrap']) {
  elements[id] = {
    attributes: {},
    classList: {toggle() {}},
    setAttribute(name, value) {this.attributes[name] = value;},
    replaceChildren(...options) {this.options = options;},
  };
}
const state = {view: 'lager'};
let renders = 0;
function Option(label, value) {this.label = label;this.value = value;}
const switchView = new Function('$', 'state', 'Option', 'render',
  source.slice(start, end) + '\nreturn setView;')(
  id => elements[id], state, Option, () => {renders++;});
switchView('gefahr');
assert.equal(state.view, 'gefahr');
assert.equal(elements['material-filter-wrap'].hidden,true);
assert.equal(elements['view-gefahr'].attributes['aria-pressed'], 'true');
assert.deepEqual(elements['hazard-filter'].options.map(x => x.value), ['', 'missing']);
switchView('lager');
assert.equal(elements['view-lager'].attributes['aria-pressed'], 'true');
assert.equal(elements['material-filter-wrap'].hidden,false);
assert.deepEqual(elements['hazard-filter'].options.map(x => x.value), ['', 'hazard', 'missing']);
assert.equal(renders, 2);
const matchingLine = source.split('\n').find(line => line.includes('const matching=state.products.filter'));
assert.ok(matchingLine, 'Product filter not found');
const matching = new Function('state', 'q', 'loc', 'hazard', 'kind', 'category', matchingLine + '\nreturn matching;');
const makeProduct = (name, hazardous) => ({
  name, hazardous, category:'', manufacturer:'', article:'', ean:'', ufi:'', stock:[],
});
const products = [makeProduct('Papierhandtücher', false), makeProduct('Chlorbleichlauge', true)];
state.products = products;
assert.equal(matching(state, '', '', '').length, 2, 'Lager must show all products');
state.view = 'gefahr';
assert.deepEqual(matching(state, '', '', '').map(p => p.name), ['Chlorbleichlauge'], 'Kataster must show only explicitly flagged hazards');
assert.equal(products.length, 2, 'Changing the view must not modify products');

// Materialart is independent of hazardous status, and legacy products remain unclassified.
products[0].material_kind = 'consumable';
products[0].category='Sanitär';
assert.deepEqual(matching(state, '', '', '', 'consumable').map(p=>p.name), ['Chlorbleichlauge'], 'Material filter must not restrict the Kataster');
state.view='lager';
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

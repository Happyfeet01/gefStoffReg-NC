// Run with Node, jsdom and PHP CLI. No Nextcloud account or credentials required.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {JSDOM}=require('jsdom');
const html=execFileSync('php',['-r',`
function p($v){echo htmlspecialchars((string)$v);}
$_=['provider'=>'mistral','openai'=>true,'brave'=>false,'claude'=>false,'mistral'=>true,'searx'=>false,
'search'=>['browser'=>'google','browserUrl'=>'','engine'=>'openai','fallback'=>'','autoSds'=>false,
'language'=>'de','country'=>'DE','searchLimit'=>3,'monthlyLimit'=>0,'cacheDays'=>0]];
require 'templates/settings.php';`],{cwd:__dirname+'/..',encoding:'utf8'});
const {window:w}=new JSDOM(html,{runScripts:'outside-only'});
const get=selector=>w.document.querySelector(selector);
const calls=[];
let release,fail=false;
const waiting=new Promise(resolve=>release=resolve);
w.OC={generateUrl:x=>x};
w.confirm=()=>true;
w.fetch=async(url,options)=>{
  calls.push(Object.fromEntries(options.body));
  if(calls.length===1)await waiting;
  return {ok:!fail,json:async()=>({configured:true,error:'Fehler'})};
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  w.eval(fs.readFileSync(__dirname+'/../js/settings.js','utf8'));
  const search=get('#gsk-search-settings');
  const change=(name,value)=>{
    const field=search.elements[name];
    field.value=value;
    field.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  assert.equal(search.elements.browserUrl.disabled,true);
  const claude=get('[data-provider=claude]');
  claude.querySelector('input').value='pending';
  change('engine','claude');
  change('country','AT');
  assert.equal(calls.length,1);
  release();
  await tick();
  assert.equal(JSON.parse(calls[1].payload).country,'AT');
  assert.ok(!JSON.stringify(calls).includes('pending'));
  assert.ok(get('#gsk-test-search').disabled);
  claude.requestSubmit();
  await tick();
  assert.deepEqual(calls[2],{action:'save',provider:'claude',key:'pending'});
  assert.equal(get('#gsk-provider').value,'mistral');
  assert.equal(get('#gsk-test-search').disabled,false);
  change('browser','custom');
  assert.equal(calls.length,3);
  change('browser','google');
  await tick();
  assert.equal(calls.length,4);
  const provider=get('#gsk-provider');
  fail=true;
  provider.value='openai';
  provider.dispatchEvent(new w.Event('change'));
  await tick();
  assert.equal(provider.value,'mistral');
  assert.equal(calls[4].action,'select');
  console.log('Settings tests passed');
  w.close();
})().catch(err=>{console.error(err);process.exitCode=1});

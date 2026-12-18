const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../js/settings.js','utf8');
const nodes={};
const node=id=>nodes[id]??={
  dataset:{},value:'',checked:false,checkValidity:()=>true,
  elements:{namedItem:node},querySelector:node,
  addEventListener(type,fn){this[type]=fn}
};
const calls=[];
let release;
const waiting=new Promise(resolve=>release=resolve);
const ctx={
  window:node('window'),document:{getElementById:node},MutationObserver:class{observe(){}},
  OC:{generateUrl:x=>x},FormData,
  async fetch(url,options){
    calls.push(options);
    if(calls.length===1)await waiting;
    return {ok:true,json:async()=>({configured:true})};
  }
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  node('gsk-provider').value='openai';
  vm.runInNewContext(source,ctx);
  const search=node('gsk-search-settings');
  node('claudeKey').value='pending';
  node('deleteBrave').checked=true;
  const change=name=>search.change({target:{name}});
  change('deleteBrave');
  change('claudeKey');
  assert.equal(calls.length,0);
  node('engine').value='openai';
  change('engine');
  node('engine').value='mistral';
  change('engine');
  assert.equal(calls.length,1);
  release();
  await tick();
  const payload=i=>JSON.parse(calls[i].body.get('payload'));
  assert.equal(payload(0).engine,'openai');
  assert.equal(payload(1).engine,'mistral');
  assert.equal(payload(1).deleteBrave,false);
  assert.equal(payload(1).claudeKey,undefined);
  assert.equal(node('claudeKey').value,'pending');
  search.submit({preventDefault(){}});
  await tick();
  assert.equal(payload(2).claudeKey,'pending');
  assert.equal(payload(2).deleteBrave,true);
  node('gsk-provider').value='mistral';
  node('gsk-provider').change();
  await tick();
  assert.equal(calls[3].body.get('action'),'select');
  assert.equal(calls[3].body.get('provider'),'mistral');
  assert.ok(calls.every(call=>call.keepalive));
  console.log('Settings autosave and explicit key handling passed');
})().catch(err=>{console.error(err);process.exitCode=1});

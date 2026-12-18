const assert=require('node:assert/strict');
const src=require('node:fs').readFileSync(__dirname+'/../js/app.js','utf8');
const state={search:{engine:'manual'}};
let calls=0,opened='';
const request=async()=>{calls++;return {documents:[{title:'Test'}]}};
const api=new Function('state','request','window','$','el','lookupMessage','sdsMessage',src.slice(src.indexOf('function browserBase'),src.indexOf("$('research-button').addEventListener"))+';return {browserBase,browserLookup,findDocuments,researchProduct}');
const field={value:'Test & Plus'};
const element=()=>({elements:{name:field,manufacturer:field},append(){},replaceChildren(){}});
const a=api(state,request,{open:url=>opened=url},element,element,element,element);
assert.ok(!src.includes('suche.dasnetzundich.de'));
assert.match(a.browserBase(),/^https:\/\/duckduckgo/);
assert.match(a.browserBase({browser:'custom',browserUrl:'javascript:alert(1)'}),/duckduckgo/);
assert.equal(a.browserBase({browser:'custom',browserUrl:'https://example.org/search'}),'https://example.org/search?q=');
(async()=>{
    for(const mode of ['product','sds','pmb']){
        await a.researchProduct(mode);
        assert.equal(calls,0);
        assert.ok(opened.includes('%26'));
        if(mode==='pmb')assert.match(opened,/Produktdatenblatt/);
        if(mode==='sds')assert.match(opened,/Sicherheitsdatenblatt/);
    }
    state.search.engine='searxng';
    await a.findDocuments({query:'B',mode:'sds'});
    assert.equal((await a.findDocuments({query:'B',mode:'sds'})).cached,true);
    await a.findDocuments({query:'B',mode:'pmb'});
    state.search.engine='brave';
    await a.findDocuments({query:'B',mode:'pmb'});
    assert.equal(calls,3);
    console.log('Manuelle Suche und Cache OK');
})().catch(err=>{console.error(err);process.exitCode=1});

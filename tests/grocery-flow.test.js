// The bundled app with a thin DOM stub, not a real browser or IndexedDB test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { mkdtempSync, rmSync } = fs;
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const out = mkdtempSync(path.join(require('node:os').tmpdir(), 'plenty-flow-test-'));
let html;
try {
  execFileSync(process.execPath, ['build.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PLENTY_RELEASE_MODE: 'local', PLENTY_OUT: out }
  });
  html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
} finally { rmSync(out, { recursive: true, force: true }); }
const script = html.slice(html.lastIndexOf('\n<script>') + '\n<script>'.length, html.lastIndexOf('</script>')).replace(/\bboot\(\);\s*$/, '');
assert.ok(script.includes('function openLogShop'));
const make = () => ({value:'',checked:false,style:{},listeners:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},addEventListener(k,f){this.listeners[k]=f},focus(){this.focused=true},contains(){return false},setAttribute(){}});
const nodes = new Map(), node = id => { if (!nodes.has(id)) nodes.set(id,make()); return nodes.get(id); };
const doc = {getElementById:node,querySelectorAll:()=>[],querySelector:()=>null,documentElement:make(),addEventListener(){}};
const storage = { getItem:()=>null, setItem(){}, removeItem(){}, length:0 };
const env = vm.createContext({console,window:{addEventListener(){},scrollTo(){},matchMedia:()=>({matches:false})},document:doc,navigator:{userAgent:'test',onLine:true},location:{hash:'',protocol:'http:'},localStorage:storage,setTimeout:()=>0,clearTimeout(){},history:{replaceState(){}},TextEncoder,TextDecoder,URL,crypto:globalThis.crypto,Blob,btoa,atob});
vm.runInContext(script, env, {filename:'index.html'});
const run = s=>vm.runInContext(s,env);
const v = s=>({value:s});
test('grocery-only week distinguishes estimates from checkout and reloads stored values', async()=>{
  await run('Store.init(new MemoryBackend())');
  run("S.ui.mode='onboarding'; S.ui.ob={step:3,a:{currency:'€',weeklyBudget:'70',buffer:'0',household:'1',people:'1',meals:[],stores:['Test market'],starter:false}}");
  await run('finishOnboarding()');
  assert.equal(run('S.ui.mode'),'app');
  assert.equal(run('S.settings.weeklyBudget'),70);
  assert.equal(run('S.settings.buffer'),0);
  assert.equal(run('Object.values(S.settings.targets).every(x=>x===0)'),true);
  run("handleAction({dataset:{action:'tab',tab:'groceries'}})");
  assert.match(node('main').innerHTML,/Grocery/i);
  assert.match(node('main').innerHTML,/Your list is empty/);
  assert.match(node('main').innerHTML,/In your basket/);
  run("handleAction({dataset:{action:'focus-extra'}})");
  assert.equal(node('xn').focused,true);

  for(const [name,price,category] of [['Paper towels','3.25','Household'],['Dry rice','2.10','Pantry']]){
    node('main').listeners.submit({preventDefault(){},target:{id:'extraForm',name:v(name),qty:v('1'),unit:v('pack'),category:v(category),price:v(price),priority:v('preferred')}});
  }
  assert.equal(run('buildList().length'),2);
  assert.equal(run('budgetSummary().actual.toFixed(2)'),'5.35');
  run("handleAction({dataset:{action:'have-line',name:'Dry rice',cat:'Pantry'}})");
  assert.equal(run('budgetSummary().toBuy.length'),1);
  assert.equal(run('budgetSummary().actual.toFixed(2)'),'3.25');
  run("handleAction({dataset:{action:'tab',tab:'home'}})");
  assert.match(node('main').innerHTML, /Estimated budget left<\/div><div class="v num">€66\.75/);
  run("handleAction({dataset:{action:'log-shop',amount:'3.25'}})");
  assert.match(node('modal').innerHTML,/Actual total/);
  const fields={tAmt:'4.15',tDate:run('iso(today())'),tStore:'Test market',tTax:'',tDisc:'',tNote:''};
  for(const [id,value] of Object.entries(fields))node(id).value=value;
  await node('shopForm').onsubmit({preventDefault(){}});
  assert.equal(run('budgetSummary().spent.toFixed(2)'),'4.15');
  assert.equal(run('week().trips[0].estimateAtTime.toFixed(2)'),'3.25');
  run('S.settings.weeklyBudget=0; S.weeks={}; S.inventory={}');
  await run('loadProfileState()');
  assert.equal(run('S.settings.weeklyBudget'),70);
  assert.equal(run('budgetSummary().toBuy.length'),1);
  assert.equal(run('budgetSummary().spent.toFixed(2)'),'4.15');
  assert.equal(run('(S.settings.weeklyBudget-budgetSummary().spent).toFixed(2)'),'65.85');
  run("handleAction({dataset:{action:'tab',tab:'home'}})");
  assert.match(node('main').innerHTML, /Budget left after shopping<\/div><div class="v num">€65\.85/);
  assert.match(node('main').innerHTML, /Estimated checkout<\/div><div class="v num">€3\.25/);
  assert.match(node('main').innerHTML, /Actually paid<\/div><div class="v num">€4\.15/);
  assert.ok(node('main').innerHTML.indexOf('Budget left after shopping') < node('main').innerHTML.indexOf('Actually paid'));

  node('tAmt').value='65.86';
  run("handleAction({dataset:{action:'log-shop'}})");
  await node('shopForm').onsubmit({preventDefault(){}});
  assert.match(node('main').innerHTML, /Over weekly budget<\/div><div class="v num">€0\.01/);
});

test('default setup and the next local profile contain no sample or previous personal data', async()=>{
  await run('Store.init(new MemoryBackend())');
  const fills = () => {
    run("S.ui.mode='onboarding';S.ui.ob.step=3");
    assert.doesNotMatch(run('viewOnboarding()'), /data-obb="starter"\s+checked/);
  };
  fills();
  assert.equal(run('S.ui.ob.a.name'),undefined);
  assert.match(run('viewOnboarding()'), /Profiles are not password-protected/);
  await run('finishOnboarding()');
  assert.equal(run('Object.keys(S.items).length + Object.keys(S.recipes).length + Object.keys(S.inventory).length + S.settings.pets.length'),0);
  await run("Store.set('app/settings',{...S.settings,profileName:'Previous tester',weeklyBudget:99,currency:'£',pets:[{id:'p1',name:'Sample pet',type:'dog'}]})");
  await run('loadProfileState()');
  run("handleAction({dataset:{action:'profile-new'}})");
  fills();
  assert.equal(run('S.ui.ob.a.name'),undefined);
  assert.equal(run('S.ui.ob.a.currency'),'€');
  assert.equal(run('S.ui.ob.a.pets.length'),0);
  await run('finishOnboarding()');
  assert.equal(run('Object.keys(S.items).length + Object.keys(S.recipes).length + Object.keys(S.inventory).length + S.settings.pets.length'),0);
  assert.equal(run('S.settings.weeklyBudget'),70);
  run("S.ui.ob.a.stores=['Old shop'];S.ui.ob.a.dislikes='old value'");
  await run('deleteAllPlentyData()');
  assert.equal(run('S.ui.ob.a.stores'),undefined);
  assert.equal(run('S.ui.ob.a.dislikes'),undefined);
  assert.equal(run('S.ui.ob.a.starter'),false);
});

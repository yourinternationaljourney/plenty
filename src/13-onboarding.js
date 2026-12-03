/* ================= Profiles, onboarding, pets ================= */
const PRIVACY_TEXT=typeof PLENTY_LOCAL_RELEASE!=='undefined'&&PLENTY_LOCAL_RELEASE
  ? 'No account is needed. This version saves your grocery data in this browser and does not sync it to a server. Profiles are not password-protected: use a separate browser profile if you share this device.'
  : 'No account is needed for planning. Your grocery data is stored on this device by default. Optional connected features can use the information you choose to send. Devices don’t sync automatically.';
const PET_TYPES=[['dog','Dog'],['cat','Cat'],['rabbit','Rabbit'],['bird','Bird'],['fish','Fish'],['other','Other']];
const COUNTRIES=['Netherlands','Belgium','Germany','United Kingdom','Ireland','France','Spain','Italy','Portugal','Austria','Switzerland','Denmark','Sweden','Norway','Finland','Poland','United States','Canada','Australia','New Zealand','South Africa','India','Japan','Other'];
const LANGUAGES=[['en','English'],['nl','Nederlands (interface stays English for now)'],['de','Deutsch (interface stays English for now)'],['fr','Français (interface stays English for now)'],['es','Español (interface stays English for now)']];
const pets=()=>Array.isArray(S.settings.pets)?S.settings.pets:[];
const petNames=()=>pets().map(p=>p.name).filter(Boolean).join(' & ');
/* starter supplies for a newly created pet; quantities are generic and dated from today */
function petStarterItems(pet){const t=today();const base={kind:'pet',category:'Pet',petId:pet.id,brand:'',store:'',inStock:false};const d=iso(t);
  if(pet.type==='dog')return [{...base,id:uid('p'),name:`Dry dog food for ${pet.name}`,qty:1,unit:'bag',price:28,frequency:'monthly',priority:'essential',packageSize:8,packageUnit:'kg',packagePrice:28,usePerDay:0.28,remaining:4,remainingAsOf:d},{...base,id:uid('p'),name:`Wet dog food pouches for ${pet.name}`,qty:12,unit:'pcs',price:9,frequency:'biweekly',priority:'essential'},{...base,id:uid('p'),name:`Dog treats for ${pet.name}`,qty:1,unit:'bag',price:3.5,frequency:'biweekly',priority:'preferred'},{...base,id:uid('p'),name:`Dental chews for ${pet.name}`,qty:1,unit:'pack',price:6,frequency:'monthly',priority:'preferred',packageSize:28,packageUnit:'pcs',packagePrice:6,usePerDay:1,remaining:14,remainingAsOf:d},{...base,id:uid('p'),name:`Waste bags for ${pet.name}`,qty:1,unit:'pack',price:4,frequency:'monthly',priority:'essential',packageSize:120,packageUnit:'pcs',packagePrice:4,usePerDay:3,remaining:60,remainingAsOf:d}];
  if(pet.type==='cat')return [{...base,id:uid('p'),name:`Dry cat food for ${pet.name}`,qty:1,unit:'bag',price:18,frequency:'monthly',priority:'essential',packageSize:3,packageUnit:'kg',packagePrice:18,usePerDay:0.06,remaining:1.5,remainingAsOf:d},{...base,id:uid('p'),name:`Wet cat food pouches for ${pet.name}`,qty:24,unit:'pcs',price:12,frequency:'biweekly',priority:'essential'},{...base,id:uid('p'),name:`Cat litter for ${pet.name}`,qty:1,unit:'bag',price:9,frequency:'monthly',priority:'essential'},{...base,id:uid('p'),name:`Cat treats for ${pet.name}`,qty:1,unit:'pack',price:3,frequency:'biweekly',priority:'optional'}];
  return [{...base,id:uid('p'),name:`Food for ${pet.name}`,qty:1,unit:'pack',price:10,frequency:'biweekly',priority:'essential'},{...base,id:uid('p'),name:`Bedding or litter for ${pet.name}`,qty:1,unit:'pack',price:6,frequency:'monthly',priority:'preferred'}]}
/* pure: turn the wizard's answers into documents */
function obAmount(value,fallback){const cents=Math.round(+value*100);return value!=null&&String(value).trim()!==''&&+value>=0&&Number.isSafeInteger(cents)?cents/100:fallback}
function settingsFromOnboarding(a){a=a||{};const targets={...DEFAULT_SETTINGS.targets};if(Array.isArray(a.meals)){for(const m of MEAL_TYPES)targets[m]=a.meals.includes(m)?(targets[m]||5):0}
  const petList=(a.pets||[]).filter(p=>p&&p.name).map((p,i)=>({id:p.id||('pet'+(i+1)),name:String(p.name).trim(),type:PET_TYPES.some(t=>t[0]===p.type)?p.type:'other'}));
  const settings={...DEFAULT_SETTINGS,profileName:String(a.name||'').trim(),country:a.country||'',language:a.language||'en',currency:CURRENCIES.includes(a.currency)?a.currency:(a.currency||'€'),people:Math.max(1,Math.min(12,Math.round(+a.people||+a.household||1))),household:Math.max(1,Math.round(+a.household||+a.people||1)),weeklyBudget:obAmount(a.weeklyBudget,DEFAULT_SETTINGS.weeklyBudget),buffer:obAmount(a.buffer,DEFAULT_SETTINGS.buffer),store:(a.stores||[])[0]||'',stores:a.stores||[],countryCode:COUNTRY_CODES[a.country]||'',preferredStores:STORE_REGISTRY.filter(st=>st.countryCode===(COUNTRY_CODES[a.country]||'')&&(a.stores||[]).some(n=>n.toLowerCase().replace(/[^a-z]/g,'')===st.name.toLowerCase().replace(/[^a-z]/g,'')||st.name.toLowerCase().startsWith(n.toLowerCase().split(' ')[0]))).map(st=>st.id),shopDay:a.shopDay==null?6:+a.shopDay,targets,diet:[a.dietary,a.dislikes?'Dislikes: '+a.dislikes:''].filter(Boolean).join('. '),dislikes:a.dislikes||'',allergies:(a.allergies||[]).filter(x=>ALLERGENS.includes(x)),pets:petList,petName:''};
  delete settings.petName;
  const health={...EMPTY_HEALTH(),goals:(a.goals||[]).filter(g=>HEALTH_GOALS.some(x=>x[0]===g)),age:a.age?+a.age:null,sex:a.sex||'',heightCm:a.heightCm?+a.heightCm:null,weightKg:a.weightKg?+a.weightKg:null,activity:a.activity||'',preferences:a.dietary||'',moreOften:splitList(a.moreOften),limit:splitList(a.limit),updatedAt:Date.now()};
  const items=[];for(const p of petList)if(a.petStarter!==false)items.push(...petStarterItems(p));
  return {settings,health,items}}
const splitList=s=>String(s||'').split(',').map(x=>x.trim()).filter(Boolean);
const onboardingRequired=()=>!db&&!!Store.backend&&!Store.profileId;

/* ---- wizard ---- */
function newOnboarding(){return {step:0,a:{currency:'€',people:1,household:1,weeklyBudget:70,buffer:5,meals:[],allergies:[],goals:[],pets:[],petStarter:false,starter:false,language:'en',shopDay:6}}}
S.ui.ob=newOnboarding();
const OB_STEPS=['Welcome','Budget','Food preferences','Review'];
function viewOnboarding(){const o=S.ui.ob;const a=o.a;const step=o.step;const proto=o.proto;const temporary=S.ui.storage==='memory';
  const nav=`<div class="obnav"><button class="btn ghost" data-action="ob-back" ${step===0||o.finishing?'disabled':''}>Back</button><span class="small faint">Step ${step+1} of ${OB_STEPS.length}</span>${step<OB_STEPS.length-1?`<button class="btn primary" data-action="ob-next">Continue</button>`:`<button class="btn primary" id="ob-finish-button" data-action="ob-finish" ${o.finishing?'disabled':''}>${o.finishing?'Setting up…':o.pendingProfile?'Retry setup':'Start my grocery week'}</button>`}</div>`;
  const field=(id,label,inner,why)=>`<div class="field"><label for="${id}">${label}${why?` <span class="faint" style="font-weight:400">${why}</span>`:''}</label>${inner}</div>`;
  const inp=(k,type,ph,extra)=>`<input id="ob_${k}" type="${type||'text'}" value="${esc(k==='stores'&&Array.isArray(a[k])?a[k].join(', '):a[k]==null?'':a[k])}" placeholder="${esc(ph||'')}" data-ob="${k}" ${extra||''}>`;
  let body='';
  if(step===0)body=`<h1 id="ob_title" tabindex="-1" style="font-size:30px">Plan a grocery week that fits your budget</h1><p class="muted" style="max-width:56ch;margin-top:8px">Set your budget, check what you already have, and build one shopping list. Start with the basics; you can change the details later.</p>
    ${proto?`<div class="note" style="margin:14px 0"><b>Earlier Plenty data was found in this browser</b>: ${proto.recipes} recipe${proto.recipes===1?'':'s'}, ${proto.weeks} week${proto.weeks===1?'':'s'}, ${proto.items} regular item${proto.items===1?'':'s'}${proto.hasHealth?', a health profile':''}${proto.hasReceipts?', receipts':''}. You can bring it into your new profile after this wizard, or start fresh. Nothing is deleted until you confirm.</div>`:''}
    <div class="grid2" style="margin-top:16px">${field('ob_name','First name or nickname',inp('name','text','','maxlength="60" autocomplete="given-name"'),'optional')}${field('ob_country','Country',`<select id="ob_country" data-ob="country"><option value="">Choose</option>${COUNTRIES.map(c=>`<option ${a.country===c?'selected':''}>${c}</option>`).join('')}</select>`,'optional; used for store comparisons')}${field('ob_language','Preferred language',`<select id="ob_language" data-ob="language">${LANGUAGES.map(([v,l])=>`<option value="${v}" ${a.language===v?'selected':''}>${l}</option>`).join('')}</select>`)}</div>
    <div class="note" style="margin-top:16px">${PRIVACY_TEXT}</div>`;
  if(step===1)body=`<h1 id="ob_title" tabindex="-1">Set a weekly grocery budget</h1><p class="muted" style="margin:6px 0 14px">One weekly budget for everything from the store: meals, staples, snacks, drinks, pantry, pets and household.</p>
    <div class="grid2">${field('ob_currency','Currency',`<select id="ob_currency" data-ob="currency">${CURRENCIES.map(c=>`<option ${a.currency===c?'selected':''}>${c}</option>`).join('')}</select>`)}${field('ob_weeklyBudget','Weekly grocery budget',inp('weeklyBudget','number','70','required min="0" step="0.01" inputmode="decimal"'))}${field('ob_buffer','Budget buffer kept free',inp('buffer','number','5','min="0" step="0.01" inputmode="decimal"'),'for things you notice in the store')}${field('ob_household','Household size',inp('household','number','1','min="1" max="12"'),'people living with you')}${field('ob_people','People you cook for',inp('people','number','1','min="1" max="12"'),'recipe quantities scale to this')}${field('ob_stores','Preferred supermarkets',inp('stores','text','e.g. Aldi, Jumbo'),'comma separated')}${field('ob_shopDay','Usual shopping day',`<select id="ob_shopDay" data-ob="shopDay">${DAYS_LONG.map((d,i)=>`<option value="${i}" ${+a.shopDay===i?'selected':''}>${d}</option>`).join('')}</select>`)}</div>`;
  if(step===2)body=`<h1 id="ob_title" tabindex="-1">Choose what to plan</h1><p class="muted" style="margin:6px 0 14px">You can plan meals now or leave them unchecked and start with your grocery list. Everything here is optional.</p>
    <div class="field"><div id="ob_meals_label">Meals to plan</div><div class="checks" role="group" aria-labelledby="ob_meals_label">${MEAL_TYPES.map(m=>`<label><input type="checkbox" data-obm="${m}" ${(a.meals||[]).includes(m)?'checked':''}>${MEAL_LABEL[m]}</label>`).join('')}</div></div>
    <div class="grid2" style="margin-top:12px">${field('ob_dietary','Dietary preferences',inp('dietary','text','e.g. mostly vegetarian, not too much meat'))}${field('ob_dislikes','Ingredients you dislike',inp('dislikes','text','e.g. mushrooms, coriander'),'comma separated')}${field('ob_moreOften','Foods you want to eat more often',inp('moreOften','text','e.g. lentils, oats, fish'))}${field('ob_limit','Foods you want to limit',inp('limit','text','e.g. processed meat, sugary drinks'))}</div>
    <div class="field" style="margin-top:12px"><div id="ob_allergies_label">Allergies <span class="faint" style="font-weight:400">used to screen recipes; always check product labels</span></div><div class="checks" role="group" aria-labelledby="ob_allergies_label">${ALLERGENS.map(al=>`<label><input type="checkbox" data-oba="${al}" ${(a.allergies||[]).includes(al)?'checked':''}>${al}</label>`).join('')}</div></div>`;
  if(step===3)body=`<div class="finish-hero"><div class="finish-mark" aria-hidden="true">✓</div><div><h1 id="ob_title" tabindex="-1">Review your first grocery week${a.name?`, ${esc(a.name)}`:''}</h1><p class="muted" style="margin-top:6px">${(a.meals||[]).length?'Next, open your grocery list or add a meal.':'Next, open your grocery list. You can turn on meal planning later in Settings.'} You can set up pets and the optional Health Check later.</p></div></div>
    <div class="setup-summary"><div><span>Weekly budget</span><b>${esc(a.currency)}${obAmount(a.weeklyBudget,DEFAULT_SETTINGS.weeklyBudget).toFixed(2)} <span class="small muted">including ${esc(a.currency)}${obAmount(a.buffer,DEFAULT_SETTINGS.buffer).toFixed(2)} buffer</span></b></div><div><span>Cooking for</span><b>${+a.people||1} ${(+a.people||1)===1?'person':'people'}</b></div><div><span>Meals</span><b>${(a.meals||[]).map(m=>MEAL_LABEL[m]).join(', ')||'Choose later'}</b></div><div><span>Allergies</span><b>${(a.allergies||[]).join(', ')||'None added'}</b></div></div>
    <label class="starter-choice"><input type="checkbox" data-obb="starter" ${a.starter===true?'checked':''}><span><b>Add a starter recipe collection</b><br><span class="small muted">A few editable recipes and common groceries so you can explore Plenty immediately.</span></span></label>
    <div class="note" style="margin-top:12px">${PRIVACY_TEXT}</div>`;
  return `<div class="ob"><div class="obhead"><div class="brand"><div class="mark">P</div><div class="name">Plenty</div></div><div class="obsteps">${OB_STEPS.map((s,i)=>`<span class="${i===step?'on':i<step?'done':''}" ${i===step?'aria-current="step"':''}>${s}</span>`).join('')}</div></div><div class="card pad obbody" aria-labelledby="ob_title" ${o.finishing?'aria-busy="true"':''}>${body}${temporary?'<p class="note warn" role="status" style="margin-top:12px">This browser cannot save Plenty data. Your changes will last only until you reload or close this tab.</p>':''}${o.error?`<p class="note warn" id="ob_error" role="alert" style="margin-top:12px">${esc(o.error)}</p>`:''}</div>${nav}</div>`}
function obRead(){const a=S.ui.ob.a;document.querySelectorAll('[data-ob]').forEach(el=>{a[el.dataset.ob]=el.value});const meals=[...document.querySelectorAll('[data-obm]')];if(meals.length)a.meals=meals.filter(c=>c.checked).map(c=>c.dataset.obm);const al=[...document.querySelectorAll('[data-oba]')];if(al.length)a.allergies=al.filter(c=>c.checked).map(c=>c.dataset.oba);const g=[...document.querySelectorAll('[data-obg]')];if(g.length)a.goals=g.filter(c=>c.checked).map(c=>c.dataset.obg);document.querySelectorAll('[data-obb]').forEach(c=>{a[c.dataset.obb]=c.checked});if(typeof a.stores==='string')a.stores=splitList(a.stores)}
function obCheckBudget(a){
  const budget=obAmount(a.weeklyBudget,null), buffer=obAmount(a.buffer,a.buffer===''?0:null);
  if(budget===null)return {field:'weeklyBudget',message:'Enter a weekly budget of zero or more.'};
  if(buffer===null||buffer>budget)return {field:'buffer',message:'Use a buffer between zero and your weekly budget.'};
  for(const [key,label] of [['household','household size'],['people','number of people you cook for']]){
    const value=+a[key];
    if(!Number.isInteger(value)||value<1||value>12)return {field:key,message:'Enter a '+label+' between 1 and 12.'};
  }
  return null;
}
function obRenderAndFocus(id='ob_title'){
  render(); const target=document.getElementById(id);
  if(target)target.focus();
}
function obNavigate(change){
  const o=S.ui.ob;if(o.finishing)return;
  obRead();o.error='';
  if(change>0&&o.step===1){const err=obCheckBudget(o.a);if(err){o.error=err.message;obRenderAndFocus('ob_'+err.field);return}
    if(o.a.buffer==='')o.a.buffer=0}
  o.step=Math.max(0,Math.min(OB_STEPS.length-1,o.step+change));obRenderAndFocus()
}
async function finishOnboarding(){
  const o=S.ui.ob;if(o.finishing)return;
  obRead();o.error='';o.finishing=true;render();
  try{
    const a=o.a;const built=settingsFromOnboarding(a);const displayName=built.settings.profileName;
    if(!o.pendingProfile)o.pendingProfile=await Store.createProfile(displayName||'My household');
    const pid=o.pendingProfile;
    await Store.set('app/settings',built.settings,pid);
    if(hasHealthProfile(built.health)||built.health.goals.length)await Store.set('app/health',built.health,pid);
    for(const it of built.items)await Store.set('items/'+it.id,it,pid);
    if(a.starter===true){for(const r of STARTER.recipes)await Store.set('recipes/'+r.id,{...clone(r),createdAt:Date.now()},pid);for(const it of STARTER.items){if(it.kind==='pet')continue;const c=clone(it);c.createdAt=Date.now();if(c.lastBought)c.lastBought=iso(addDays(today(),-7));await Store.set('items/'+c.id,c,pid)}for(const v of STARTER.inventory)await Store.set('inventory/'+v.id,{...clone(v),createdAt:Date.now()},pid)}
    await loadProfileState();
    o.pendingProfile=null;S.ui.mode='app';S.ui.tab='home';renderNav();render();
    toast(S.ui.storage==='memory'?'Your grocery week is ready for this session.':'Your settings are saved. Open your grocery list to start.');
    if(o.proto&&o.proto.count)openPrototypeMigration(o.proto)
  }catch{
    o.error='Plenty couldn’t finish setup. Your choices are still here. Check that browser storage is available and try again.';
  }finally{
    o.finishing=false;
    if(S.ui.mode==='onboarding')obRenderAndFocus('ob-finish-button');
  }
}
/* ---- settings: profiles & pets ---- */
function profileCardHtml(){if(db)return '';const reg=Store.registry;const cur=reg.profiles.find(p=>p.id===Store.profileId);
  return `<div class="card pad"><h3 style="margin-bottom:8px">Profiles on this device</h3><p class="small muted">${PRIVACY_TEXT}</p>
    <div class="list" style="margin-top:10px;border-top:1px solid var(--line)">${reg.profiles.map(p=>`<div class="li" style="padding-left:0;padding-right:0"><span class="grow"><b>${esc(p.name)}</b>${p.id===Store.profileId?' <span class="chip acc">active</span>':''}<small>created ${fmtDate(new Date(p.createdAt))}</small></span>${p.id===Store.profileId?`<button class="btn sm" data-action="profile-rename" data-id="${p.id}">Rename</button>`:`<button class="btn sm" data-action="profile-switch" data-id="${p.id}">Switch</button>`}<button class="btn sm ghost danger" data-action="profile-delete" data-id="${p.id}">Delete</button></div>`).join('')}</div>
    <div class="actions" style="margin-top:10px"><button class="btn" data-action="profile-new">${ICONS.plus} New profile</button></div>
    <p class="small faint" style="margin-top:8px">Each profile has its own budget, plans, lists, receipts, pets and health data. Switching is deliberate and nothing is combined.</p></div>`}
function petsCardHtml(){const ps=pets();return `<div class="card pad"><h3 style="margin-bottom:8px">Pets</h3><p class="small muted">Pet food and supplies share the weekly budget but never enter your nutrition analysis.</p>
    <div class="list" style="margin-top:10px;border-top:1px solid var(--line)">${ps.map(p=>`<div class="li" style="padding-left:0;padding-right:0"><span class="grow"><b>${esc(p.name)}</b> <span class="faint small">${(PET_TYPES.find(t=>t[0]===p.type)||[])[1]||p.type}</span><small>${Object.values(S.items).filter(i=>i.kind==='pet'&&(i.petId===p.id||(!i.petId&&ps[0]&&ps[0].id===p.id))).length} supply items</small></span><button class="btn sm ghost danger" data-action="pet-remove" data-id="${p.id}">Remove</button></div>`).join('')||'<div class="li faint small" style="padding-left:0">No pets. Add one below if you like.</div>'}</div>
    <div class="row" style="margin-top:10px;align-items:flex-end"><div class="field"><label for="petNameNew">Pet name</label><input id="petNameNew" placeholder="e.g. Biscuit"></div><div class="field"><label for="petTypeNew">Animal</label><select id="petTypeNew">${PET_TYPES.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></div><button class="btn" data-action="pet-add" style="height:38px">Add pet</button></div></div>`}

function viewProfilePick(){const reg=Store.registry;return `<div class="ob"><div class="obhead"><div class="brand"><div class="mark">P</div><div class="name">Plenty</div></div></div><div class="card pad obbody"><h2>Who is using Plenty?</h2><p class="muted" style="margin:6px 0 14px">Profiles on this device. Each one is completely separate.</p><div class="picker">${reg.profiles.map(p=>`<button class="pick" data-action="pick-profile" data-id="${p.id}"><span class="rn">${esc(p.name)}</span><span class="m">created ${fmtDate(new Date(p.createdAt))}</span></button>`).join('')}</div><div class="actions" style="margin-top:14px"><button class="btn" data-action="profile-new">${ICONS.plus} New profile</button></div><div class="note" style="margin-top:14px">${PRIVACY_TEXT}</div></div></div>`}
async function deleteAllPlentyDataAfterProfileRemoval(){S.recipes={};S.items={};S.inventory={};S.weeks={};S.chats={};S.prices={};S.history={viewed:[],cooked:[]};S.health=null;S.checkins=null;S.settings={...DEFAULT_SETTINGS};S.loaded=false;S.ui.mode=Store.registry.profiles.length?'pick':'onboarding';S.ui.ob=newOnboarding();renderNav();render()}

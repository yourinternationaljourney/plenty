/* ================= Backup, restore, data controls, prototype migration ================= */
const BACKUP_FORMAT='plenty-backup';
const BACKUP_VERSION=2;
const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s)};
const unb64=s=>{const bin=atob(s);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u};
async function blobToBase64(blob){if(!blob)return '';if(typeof blob.arrayBuffer==='function')return b64(new Uint8Array(await blob.arrayBuffer()));return ''}
function containsSensitive(docs){return Object.keys(docs).some(p=>p==='app/health'||p==='app/checkins'||(p.startsWith('weeks/')&&docs[p]&&(docs[p].trips||[]).length))}
async function buildBackup(profileId){const pid=profileId||Store.profileId;const prof=Store.registry.profiles.find(p=>p.id===pid)||{name:'Me'};const docs=await Store.allDocs(pid);const blobs={};for(const m of await Store.listBlobs(pid)){const rec=await Store.getBlob(m.id,pid);if(rec&&rec.blob)blobs[m.id]={type:rec.type,data:await blobToBase64(rec.blob),tripId:rec.tripId||null}}
  return {format:BACKUP_FORMAT,version:BACKUP_VERSION,dataVersion:PLENTY_DATA_VERSION,exportedAt:new Date().toISOString(),app:'Plenty',profile:{name:prof.name},counts:backupCounts(docs,blobs),docs,blobs}}
function backupCounts(docs,blobs){const c=k=>Object.keys(docs).filter(p=>p.startsWith(k+'/')).length;return {recipes:c('recipes'),items:c('items'),inventory:c('inventory'),weeks:c('weeks'),prices:c('prices'),chats:c('chat'),receipts:Object.keys(docs).filter(p=>p.startsWith('weeks/')).reduce((a,p)=>a+((docs[p]||{}).trips||[]).length,0),images:Object.keys(blobs||{}).length,health:docs['app/health']?1:0,checkins:docs['app/checkins']?Object.keys(docs['app/checkins'].days||{}).length:0,settings:docs['app/settings']?1:0}}
/* encryption: AES-GCM with a PBKDF2-derived key */
const subtle=()=>(globalThis.crypto&&globalThis.crypto.subtle)||null;
async function deriveKey(password,salt,iterations){const enc=new TextEncoder();const km=await subtle().importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return subtle().deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encryptString(plain,password){const salt=crypto.getRandomValues(new Uint8Array(16));const iv=crypto.getRandomValues(new Uint8Array(12));const iterations=210000;const key=await deriveKey(password,salt,iterations);const ct=await subtle().encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(plain));return {format:BACKUP_FORMAT,version:BACKUP_VERSION,encrypted:true,kdf:'PBKDF2-SHA256',iterations,cipher:'AES-GCM',salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(ct))}}
async function decryptEnvelope(env,password){const key=await deriveKey(password,unb64(env.salt),env.iterations||210000);const pt=await subtle().decrypt({name:'AES-GCM',iv:unb64(env.iv)},key,unb64(env.data));return new TextDecoder().decode(pt)}
async function serializeBackup(backup,password){if(password){const env=await encryptString(JSON.stringify(backup),password);env.exportedAt=backup.exportedAt;return JSON.stringify(env)}return JSON.stringify(backup)}
const BACKUP_MAX_BYTES=128*1024*1024;
const BACKUP_MAX_BLOB_CHARS=48*1024*1024;
const backupMap=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const backupB64=s=>typeof s==='string'&&s.length>0&&s.length%4===0&&!/[^A-Za-z0-9+/=]/.test(s)&&/^[^=]*={0,2}$/.test(s);
const backupKey=s=>typeof s==='string'&&s.length<=200&&/^[A-Za-z0-9_\-.~:@+]+$/.test(s)&&!['.','..','__proto__','constructor','prototype'].includes(s);
function backupVersionError(obj){if(!backupMap(obj)||obj.format!==BACKUP_FORMAT)return 'This file is not a Plenty backup.';if(!Number.isInteger(obj.version)||obj.version<1)return 'Missing backup version.';if(obj.version>BACKUP_VERSION)return 'This backup was made by a newer Plenty. Update the app first.';return ''}
async function parseBackup(text,password){
  if(typeof text!=='string'||text.length>BACKUP_MAX_BYTES)return {ok:false,error:'This backup is too large to import.'};
  let obj;try{obj=JSON.parse(text)}catch(e){return {ok:false,error:'This file is not a Plenty backup (not valid JSON).'}}
  const error=backupVersionError(obj);if(error)return {ok:false,error};
  if(obj.encrypted===true){
    if(obj.kdf!=='PBKDF2-SHA256'||obj.cipher!=='AES-GCM'||!Number.isInteger(obj.iterations)||obj.iterations<1||obj.iterations>1000000||!backupB64(obj.salt)||obj.salt.length!==24||unb64(obj.salt).length!==16||!backupB64(obj.iv)||obj.iv.length!==16||unb64(obj.iv).length!==12||!backupB64(obj.data)||obj.data.length<24)return {ok:false,error:'This encrypted backup is damaged or unsupported.'};
    if(!password)return {ok:false,needsPassword:true,error:'This backup is encrypted. Enter its password.'};
    try{obj=JSON.parse(await decryptEnvelope(obj,password))}catch(e){return {ok:false,needsPassword:true,error:'Wrong password, or the file is damaged.'}}
  }
  return validateBackup(obj)
}
function validateBackup(obj){
  const fail=error=>({ok:false,error});const error=backupVersionError(obj);if(error)return fail(error);
  if(obj.encrypted!==undefined&&obj.encrypted!==false)return fail('This backup has an invalid envelope.');
  if(!backupMap(obj.docs))return fail('The backup has no documents.');
  const from=obj.dataVersion??obj.version;if(!Number.isInteger(from)||from<1||from>PLENTY_DATA_VERSION)return fail('This backup has an unsupported data version.');
  if(obj.blobs!==undefined&&!backupMap(obj.blobs))return fail('This backup has damaged attachments.');
  const docs={},blobs={};
  if(Object.keys(obj.docs).length>12000||Object.keys(obj.blobs||{}).length>1000)return fail('This backup contains too many records.');
  for(const [p,d] of Object.entries(obj.docs)){
    const parts=p.split('/');if(p.length>500||parts.length<2||!parts.every(backupKey))return fail('Damaged document path in the backup.');
    if(d!==null&&!backupMap(d))return fail('Damaged document in the backup.');
    if(p.startsWith('weeks/')&&d&&d.trips!=null&&!Array.isArray(d.trips))return fail('The backup has damaged shopping history.');
    const migrated=migrateDoc(p,d,from);if(migrated===null)continue;
    if(p==='app/settings'){const {apiBase,...settings}=migrated;docs[p]=settings}else docs[p]=migrated
  }
  for(const [id,b] of Object.entries(obj.blobs||{})){
    const type=b?.type||'image/jpeg';
    if(!backupKey(id)||!backupMap(b)||!backupB64(b.data)||b.data.length>BACKUP_MAX_BLOB_CHARS||!['image/jpeg','image/png','image/webp','image/gif'].includes(type)||(b.tripId!=null&&!backupKey(b.tripId)))return fail('The backup has a damaged or unsupported attachment.');
    blobs[id]={type,data:b.data,tripId:b.tripId||null}
  }
  const name=typeof obj.profile?.name==='string'?obj.profile.name.trim().slice(0,100)||'Imported backup':'Imported backup';
  const exportedAt=typeof obj.exportedAt==='string'?obj.exportedAt.slice(0,40):'';
  return {ok:true,backup:{...obj,docs,blobs,dataVersion:PLENTY_DATA_VERSION},summary:{name,exportedAt,counts:backupCounts(docs,blobs),migrated:from<PLENTY_DATA_VERSION}}
}
async function applyBackup(profileId,backup,mode){
  const valid=validateBackup(backup);if(!valid.ok)throw new Error(valid.error);const data=valid.backup,pid=profileId;if(!pid)throw new Error('No destination profile.');
  if(mode==='replace'&&(Object.keys(await Store.allDocs(pid)).length||(await Store.listBlobs(pid)).length))throw new Error('Restore requires a new profile.');
  const decoded=Object.entries(data.blobs).map(([id,b])=>{const bytes=unb64(b.data);const blob=typeof Blob!=='undefined'?new Blob([bytes],{type:b.type}):{size:bytes.length,type:b.type,arrayBuffer:async()=>bytes.buffer};return {id,blob,meta:{tripId:b.tripId,type:b.type}}});
  for(const [p,d] of Object.entries(data.docs))await Store.set(p,d,pid);
  for(const b of decoded)await Store.putBlob(b.id,b.blob,b.meta,pid);
  return verifyImport(pid,data)
}
async function restoreBackupToNewProfile(backup){
  let pid;try{const valid=validateBackup(backup);if(!valid.ok)throw new Error(valid.error);pid=await Store.createProfile(valid.summary.name,{activate:false});const result=await applyBackup(pid,valid.backup,'replace');if(!result.ok)throw new Error('The imported copy could not be verified.');return {pid,...result}}
  catch(err){if(pid){try{await Store.deleteProfile(pid)}catch(e){console.warn('Could not remove incomplete backup copy.')}}throw err}
}
async function verifyImport(profileId,backup){const docs=await Store.allDocs(profileId);const missing=Object.keys(backup.docs).filter(p=>!(p in docs));const blobs=await Store.listBlobs(profileId);const missingBlobs=Object.keys(backup.blobs||{}).filter(id=>!blobs.some(b=>b.id===id));return {ok:!missing.length&&!missingBlobs.length,docs:Object.keys(docs).length,expectedDocs:Object.keys(backup.docs).length,blobs:blobs.length,missing,missingBlobs}}
function downloadText(filename,text,type){if(typeof document==='undefined')return false;try{const blob=new Blob([text],{type:type||'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},2000);return true}catch(e){return false}}
const backupFilename=name=>`plenty-backup-${String(name||'profile').toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${iso(today())}.json`;

/* ---- UI ---- */
async function openExport(){if(db){toast('Inside Claude, your data lives in the artifact. Use the standalone Plenty for backups.');return}const backup=await buildBackup();const sensitive=containsSensitive(backup.docs)||Object.keys(backup.blobs).length>0;const c=backup.counts;
  openModal(`${mhead('Export a backup','One file with everything in this profile. Keep it somewhere safe; it is how you move Plenty to another device.')}<div class="mb">
    <div class="card pad"><div class="kv"><span>Profile</span><b>${esc(backup.profile.name)}</b></div><div class="kv"><span>Recipes · items · inventory</span><b class="num">${c.recipes} · ${c.items} · ${c.inventory}</b></div><div class="kv"><span>Weeks · receipts · images</span><b class="num">${c.weeks} · ${c.receipts} · ${c.images}</b></div><div class="kv"><span>Health profile · check-ins</span><b class="num">${c.health?'yes':'no'} · ${c.checkins}</b></div></div>
    ${sensitive?`<label class="checks" style="display:flex"><input type="checkbox" id="bxEnc" checked> Encrypt with a password (recommended: this backup contains health or receipt information)</label><div class="row"><div class="field"><label for="bxPw">Password</label><input id="bxPw" type="password" autocomplete="new-password"></div><div class="field"><label for="bxPw2">Repeat</label><input id="bxPw2" type="password" autocomplete="new-password"></div></div><div class="small faint">There is no recovery if you forget it. Plenty never stores the password.</div>`:'<div class="small faint">This backup has no health or receipt data, so encryption is optional.</div><label class="checks" style="display:flex"><input type="checkbox" id="bxEnc"> Encrypt with a password</label><div class="row"><div class="field"><label for="bxPw">Password</label><input id="bxPw" type="password"></div><div class="field"><label for="bxPw2">Repeat</label><input id="bxPw2" type="password"></div></div>'}
    <div id="bxOut"></div></div>
    <div class="mf"><button class="btn ghost" data-close>Cancel</button><div class="actions"><button class="btn primary" id="bxGo">Download backup</button></div></div>`);
  document.getElementById('bxGo').onclick=async()=>{const enc=document.getElementById('bxEnc').checked;const pw=document.getElementById('bxPw').value;const pw2=document.getElementById('bxPw2').value;const out=document.getElementById('bxOut');if(enc){if(pw.length<8){out.innerHTML='<div class="note bad">Use at least 8 characters.</div>';return}if(pw!==pw2){out.innerHTML='<div class="note bad">The passwords do not match.</div>';return}}
    out.innerHTML='<div class="thinking"><span class="sp"></span>Preparing…</div>';const text=await serializeBackup(backup,enc?pw:null);const ok=downloadText(backupFilename(backup.profile.name),text);
    if(ok){closeModal();toast('Backup downloaded')}else out.innerHTML=`<div class="note">Your browser blocked the download. Copy the text below into a file named ${esc(backupFilename(backup.profile.name))}.</div><textarea style="min-height:160px;width:100%;${fieldCss}" readonly>${esc(text)}</textarea>`}}
function openImport(){if(db){toast('Import is available in the standalone Plenty.');return}let selected=0,importing=false;
  openModal(mhead('Import a backup','A backup is restored as a separate profile. Your existing profiles stay unchanged.')+'<div class="mb"><label for="biFile">Plenty backup file</label><input type="file" id="biFile" accept="application/json,.json"><div id="biPw" hidden><div class="field"><label for="biPass">Backup password</label><input id="biPass" type="password"></div></div><div id="biOut" aria-live="polite"></div></div><div class="mf"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="biCheck" disabled>Check backup</button></div>');
  const fi=document.getElementById('biFile'),check=document.getElementById('biCheck'),pass=document.getElementById('biPass'),pwField=document.getElementById('biPw'),out=document.getElementById('biOut');
  const notice=message=>{out.textContent=message};
  fi.onchange=()=>{selected++;pass.value='';pwField.hidden=true;out.textContent='';check.disabled=!fi.files[0]};
  check.onclick=async()=>{const f=fi.files[0],ticket=++selected,pw=pass.value;if(!f||importing)return;out.textContent='';check.disabled=true;
    try{if(f.size>BACKUP_MAX_BYTES){notice('This backup is too large to import.');return}const res=await parseBackup(await f.text(),pw||null);if(ticket!==selected)return;
      if(!res.ok){pwField.hidden=!res.needsPassword;notice(res.error);return}
      pwField.hidden=true;const c=res.summary.counts;
      const label=document.createElement('p');label.textContent='New profile: '+res.summary.name+' ('+c.weeks+' weeks, '+c.recipes+' recipes, '+c.images+' images).';out.appendChild(label);
      const go=document.createElement('button');go.className='btn primary';go.textContent='Import into a new profile';out.appendChild(go);
      go.onclick=async()=>{if(importing||ticket!==selected)return;importing=true;go.disabled=true;fi.disabled=true;check.disabled=true;let result;
        try{result=await restoreBackupToNewProfile(res.backup)}catch(e){notice('The backup could not be imported. Your existing data was not replaced. Check available storage and try again.');importing=false;fi.disabled=false;check.disabled=false;return}
        try{await Store.switchProfile(result.pid);await loadProfileState();S.ui.mode='app';closeModal();renderNav();render();toast('Backup imported into a new profile.')}
        catch(e){notice('The backup copy was verified, but could not be opened automatically. Try selecting it from the profile menu.');importing=false;fi.disabled=false;check.disabled=false}
      };
    }catch(e){if(ticket===selected)notice('The backup could not be read. Choose the file and try again.')}finally{if(ticket===selected&&!importing)check.disabled=false}
  }
}
function dataControlsHtml(){if(db)return '';const wk=week();const trips=(wk.trips||[]).length;const allTrips=Object.values(S.weeks).reduce((a,w)=>a+((w.trips||[]).length),0);
  return `<div class="card pad"><h3 style="margin-bottom:8px">Your data</h3><p class="small muted">${PRIVACY_TEXT}</p>
    <div class="actions" style="margin-top:12px"><button class="btn primary" data-action="backup-export">Export a backup</button><button class="btn" data-action="backup-import">Import a backup</button></div>
    <div class="eyebrow" style="margin:16px 0 6px">Remove information</div>
    <div class="actions"><button class="btn" data-action="health-profile">Edit or delete health profile</button><button class="btn" data-action="tab" data-tab="home" title="Receipts are listed on Home; each one has a delete button">Receipts (${trips} this week)</button><button class="btn" data-action="delete-history" ${allTrips?'':'disabled'}>Delete shopping history (${allTrips})</button><button class="btn" data-action="clear-week">Reset the current week</button><button class="btn danger" data-action="delete-all">Delete all Plenty data</button></div>
    <p class="small faint" style="margin-top:8px">Receipt photos are kept only on this device inside Plenty's local database and are removed together with their receipt, or with the shopping history.</p></div>`}
function openPrototypeMigration(det){openModal(`${mhead('Earlier Plenty data found','From the prototype that stored data in this browser.')}<div class="mb"><div class="card pad"><div class="kv"><span>Recipes</span><b class="num">${det.recipes}</b></div><div class="kv"><span>Weeks</span><b class="num">${det.weeks}</b></div><div class="kv"><span>Regular items</span><b class="num">${det.items}</b></div><div class="kv"><span>Health profile</span><b>${det.hasHealth?'yes':'no'}</b></div><div class="kv"><span>Receipts</span><b>${det.hasReceipts?'yes':'no'}</b></div></div>
    <p class="small muted">Migrating copies this into your new profile's local database, after saving a backup file of the old data. The old data stays in the browser until you confirm it can go.</p><div id="pmOut"></div></div>
    <div class="mf"><button class="btn ghost" data-close>Not now</button><div class="actions"><button class="btn primary" id="pmGo">Back up and migrate</button></div></div>`);
  document.getElementById('pmGo').onclick=async()=>{const out=document.getElementById('pmOut');out.innerHTML='<div class="thinking"><span class="sp"></span>Saving a backup of the old data…</div>';
    const old={format:BACKUP_FORMAT,version:BACKUP_VERSION,dataVersion:1,exportedAt:new Date().toISOString(),app:'Plenty prototype',profile:{name:'prototype'},counts:backupCounts(det.docs,{}),docs:det.docs,blobs:{}};downloadText('plenty-prototype-backup-'+iso(today())+'.json',JSON.stringify(old));
    const n=await importPrototypeData(det,Store.profileId);const cur=await Store.allDocs();const okAll=Object.keys(det.docs).every(p=>p in cur);await loadProfileState();render();
    out.innerHTML=`<div class="note ${okAll?'good':'bad'}">${okAll?`${n} documents imported and verified.`:'Some documents could not be verified; the old data is untouched.'}</div>${okAll?'<div class="actions" style="margin-top:8px"><button class="btn" id="pmKeep">Keep old data too</button><button class="btn primary" id="pmRemove">Remove old browser data</button></div>':''}`;
    if(okAll){document.getElementById('pmKeep').onclick=()=>{markPrototypeMigrated();closeModal()};document.getElementById('pmRemove').onclick=()=>{removePrototypeLocalData();markPrototypeMigrated();closeModal();toast('Old browser data removed')}}}}
async function deleteAllPlentyData(){const pid=Store.profileId;await Store.deleteProfile(pid);S.recipes={};S.items={};S.inventory={};S.weeks={};S.chats={};S.prices={};S.history={viewed:[],cooked:[]};S.health=null;S.checkins=null;S.settings={...DEFAULT_SETTINGS};S.loaded=false;S.ui.mode=Store.registry.profiles.length?'pick':'onboarding';S.ui.ob={step:0,a:{...S.ui.ob.a,name:'',pets:[]}};renderNav();render()}

'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {loadEngine}=require('./harness');
const fixture=()=>({format:'plenty-backup',version:2,dataVersion:2,profile:{name:'Backup copy'},docs:{'items/example':{id:'example',name:'Sample'}},blobs:{}});
async function setup(){
  const E=loadEngine();await E.Store.init(new E.MemoryBackend());
  const active=await E.Store.createProfile('Current');
  await E.Store.set('items/kept',{name:'Keep'});
  return {E,active};
}
test('restoring creates and verifies a copy; in-place replacement is refused',async()=>{
  const {E,active}=await setup();const result=await E.restoreBackupToNewProfile(fixture());
  assert.equal(result.ok,true);assert.notEqual(result.pid,active);assert.equal(E.Store.profileId,active);
  assert.equal((await E.Store.get('items/kept',active)).name,'Keep');
  assert.equal((await E.Store.get('items/example',result.pid)).name,'Sample');
  await assert.rejects(E.applyBackup(active,fixture(),'replace'),/new profile/);
});
test('a storage failure preserves the active profile and discards the incomplete copy',async()=>{
  const {E,active}=await setup();const put=E.Store.set.bind(E.Store);let calls=0;
  E.Store.set=async(...args)=>{if(++calls===2)throw new Error('Storage quota');return put(...args)};
  const data=fixture();data.docs['items/second']={id:'second'};
  await assert.rejects(E.restoreBackupToNewProfile(data),/Storage quota/);
  assert.equal(E.Store.registry.profiles.length,1);assert.equal(E.Store.profileId,active);
  assert.equal((await E.Store.get('items/kept',active)).name,'Keep');assert.equal(await E.Store.get('items/example',active),null);
});
test('unfinished attachments are rejected before creating a profile; backup cannot enable a recipe provider',async()=>{
  const {E,active}=await setup();const data=fixture();data.blobs.photo={type:'image/png'};
  await assert.rejects(E.restoreBackupToNewProfile(data),/attachment/);
  assert.equal(E.Store.profileId,active);assert.equal(E.Store.registry.profiles.length,1);
  data.blobs={};data.docs['app/settings']={weeklyBudget:70,apiBase:'https://recipes.example/'};
  const parsed=await E.parseBackup(JSON.stringify(data));assert.equal(parsed.ok,true);
  assert.equal(parsed.backup.docs['app/settings'].apiBase,undefined);
});

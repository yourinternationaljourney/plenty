'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const scope = 'https://plenty.example/plenty/';

function worker() {
  const handlers = new Map(), removed = [];
  const script = fs.readFileSync(path.join(root, 'pwa/sw.js'), 'utf8')
    .replace('__VERSION__', '2.4.0+12345678')
    .replace('__PRECACHE__', JSON.stringify(['./', './index.html', './icons/icon.svg']));
  vm.runInNewContext(script, {
    URL, Request, Headers, Promise, Set,
    self: { registration: { scope }, addEventListener: (key, fn) => handlers.set(key, fn), clients: { claim() {} } },
    caches: {
      open: async () => ({ match: async () => 'public-shell' }),
      keys: async () => ['other-app', 'plenty-2.4.0+abcdef12', 'plenty-shell:' + scope + ':old'],
      delete: async key => removed.push(key)
    }
  });
  const intercept = (url, opts = {}) => {
    let answer;
    handlers.get('fetch')({
      request: { url, method: 'GET', headers: new Headers(opts.headers), mode: opts.mode },
      respondWith: value => { answer = value; }
    });
    return answer;
  };
  return { intercept, removed, handlers };
}

test('offline worker serves only the public shell and never handles account, third-party or authenticated requests', async () => {
  const { intercept } = worker();
  assert.equal(await intercept(scope, { mode: 'navigate' }), 'public-shell');
  assert.equal(await intercept(scope + 'icons/icon.svg'), 'public-shell');
  assert.equal(intercept('https://plenty.example/api/account-export'), undefined);
  assert.equal(intercept('https://plenty.example/api/receipt-image'), undefined);
  assert.equal(intercept(scope + 'icons/icon.svg', { headers: { Authorization: 'test fixture' } }), undefined);
  assert.equal(intercept('https://fonts.example/fonts.css'), undefined);
  assert.equal(intercept(scope + 'index.html?refresh=1'), undefined);
});

test('worker activation clears older Plenty caches and preserves unrelated caches', async () => {
  const { handlers, removed } = worker(); let promise;
  handlers.get('activate')({ waitUntil: p => { promise = p; } });
  await promise;
  assert.deepEqual(removed.sort(), ['plenty-2.4.0+abcdef12','plenty-shell:' + scope + ':old'].sort());
});

test('release mode excludes identity, has hashed scripts, and prevents remote connections', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plenty-release-test-'));
  try {
    execFileSync(process.execPath,['build.js'],{cwd:root,env:{...process.env,PLENTY_OUT:dir,PLENTY_RELEASE_MODE:'local',PLENTY_CLOUD:'netlify'}});
    const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
    assert.doesNotMatch(html,/<script[^>]+src="https:\/\/identity/);
    const policy=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
    const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length,2);
    for(const [,s] of scripts){
      const hash=crypto.createHash('sha256').update(s).digest('base64');
      assert.ok(policy.includes("'sha256-"+hash+"'"));
    }
    assert.ok(policy.includes("connect-src 'self'"));
    assert.ok(html.includes('const PLENTY_LOCAL_RELEASE=true'));
    assert.ok(html.includes('function safeWebLink'));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('the deployed account endpoint fails closed in a local release', async () => {
  const {wrap}=require('../netlify/functions/lib/http');
  const prior=process.env.PLENTY_RELEASE_MODE, priorCloud=process.env.PLENTY_ENABLE_CLOUD_API;
  try {
    process.env.PLENTY_RELEASE_MODE='local';process.env.PLENTY_ENABLE_CLOUD_API='true';
    let called=false;
    const reply=await wrap(async()=>{called=true;return {statusCode: 200}},{deployed:true})({},{});
    assert.equal(reply.statusCode,503);
    assert.equal(called,false);
  } finally {
    if(prior===undefined)delete process.env.PLENTY_RELEASE_MODE;else process.env.PLENTY_RELEASE_MODE=prior;
    if(priorCloud===undefined)delete process.env.PLENTY_ENABLE_CLOUD_API;else process.env.PLENTY_ENABLE_CLOUD_API=priorCloud;
  }
});

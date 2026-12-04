import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker, {validateGraph} from '../worker/index.js';
import seed from '../worker/seed.js';
import {editorIdentity} from '../worker/auth.js';

function database() {
  const sql=new DatabaseSync(':memory:');
  return {sql,
    prepare(query) {
      let args=[];
      return {bind(...values){args=values;return this;},
        async first(){return sql.prepare(query).get(...args) || null;},
        async run(){return sql.prepare(query).run(...args);}};
    },
    async batch(statements){sql.exec('BEGIN');try {const out=[];for(const s of statements)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}
  };
}
const keyPair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',keyPair.publicKey);jwk.kid='test-key';
globalThis.fetch=async () => Response.json({keys:[jwk]});
const config={ACCESS_TEAM_DOMAIN:'graph-test.cloudflareaccess.com',ACCESS_AUD:'test-audience',EDITOR_EMAILS:'editor@example.com'};
const encode=v => Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url');
async function token(overrides={}) {
  const header=encode({alg:'RS256',kid:'test-key'});
  const payload=encode({iss:'https://graph-test.cloudflareaccess.com',aud:['test-audience'],email:'editor@example.com',exp:Math.floor(Date.now()/1000)+1000,...overrides});
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keyPair.privateKey,new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${Buffer.from(signature).toString('base64url')}`;
}
const request=(path,options={})=>new Request(`https://dev.shaunrance.com${path}`,options);

test('public reads preserve all seed data; repeated initialization never resets edits',async()=>{
  const DB=database();const env={DB};
  const first=await worker.fetch(request('/graph/api/data'),env);
  assert.equal(first.status,200);assert.equal(first.headers.get('etag'),'"1"');
  assert.deepEqual(await first.json(),seed);
  const changed={...seed,categories:{...seed.categories,Test:'#fff'}};
  DB.sql.prepare('UPDATE graph_state SET body=?,version=version+1 WHERE id=1').run(JSON.stringify(changed));
  const second=await worker.fetch(request('/graph/api/data'),env);
  assert.deepEqual(await second.json(),changed);
  assert.equal(DB.sql.prepare('SELECT COUNT(*) AS count FROM graph_history').get().count,1);
});
test('editing fails closed without Access, with a forged JWT, or with a non-editor',async()=>{
  assert.equal((await worker.fetch(request('/graph/edit/'),{})).status,403);
  assert.equal(await editorIdentity(request('/graph/edit/',{headers:{'Cf-Access-Jwt-Assertion':'fake.fake.fake'}}),config),null);
  assert.equal(await editorIdentity(request('/graph/edit/',{headers:{'Cf-Access-Jwt-Assertion':await token({email:'viewer@example.com'})}}),config),null);
  for(const claims of [{exp:1},{aud:['wrong']},{iss:'https://evil.invalid'},{nbf:Math.floor(Date.now()/1000)+500}]) {
    assert.equal(await editorIdentity(request('/graph/edit/',{headers:{'Cf-Access-Jwt-Assertion':await token(claims)}}),config),null);
  }
  const good=await token();const parts=good.split('.');parts[1]=encode({email:'editor@example.com',iss:'https://graph-test.cloudflareaccess.com',aud:['test-audience'],exp:Math.floor(Date.now()/1000)+2000});
  assert.equal(await editorIdentity(request('/graph/edit/',{headers:{'Cf-Access-Jwt-Assertion':parts.join('.')}}),config),null);
});
test('authenticated saves require same origin and version; stale saves do not overwrite',async()=>{
  const env={...config,DB:database()};
  await worker.fetch(request('/graph/api/data'),env);
  const jwt=await token();const data=structuredClone(seed);data.nodes[0].label+=' (test)';
  const save=(version='"1"',origin='https://dev.shaunrance.com')=>worker.fetch(request('/graph/edit/api/data',{
    method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,'Content-Type':'application/json',Origin:origin,'If-Match':version},body:JSON.stringify(data)}),env);
  assert.equal((await save('"1"','https://evil.invalid')).status,403);
  assert.equal((await save('')).status,428);
  const response=await save();assert.equal(response.status,200);assert.equal(response.headers.get('etag'),'"2"');
  assert.equal((await save()).status,409);
  assert.deepEqual(await (await worker.fetch(request('/graph/api/data'),env)).json(),data);
  assert.deepEqual(JSON.parse(env.DB.sql.prepare('SELECT body FROM graph_history WHERE version=1').get().body),seed);
});
test('invalid graph structure cannot replace data',()=>{
  assert.equal(validateGraph(seed),null);
  assert.ok(validateGraph({}));
  const duplicate=structuredClone(seed);duplicate.nodes.push(duplicate.nodes[0]);assert.ok(validateGraph(duplicate));
  const dangling=structuredClone(seed);dangling.links.push({source:'missing',target:'missing'});assert.ok(validateGraph(dangling));
});
test('route isolation and private source files',async()=>{
  for(const path of ['/graph-api.php','/graph/graph-api.php','/graph/graph-data.json','/graph/worker/seed.js','/graphical/']) {
    assert.equal((await worker.fetch(request(path),{})).status,404);
  }
  const redirect=await worker.fetch(request('/graph'),{});assert.equal(redirect.status,308);assert.equal(redirect.headers.get('location'),'https://dev.shaunrance.com/graph/');
  const calls=[];const env={ASSETS:{fetch:async r=>{calls.push(r.url);return new Response('html');}}};
  assert.equal((await worker.fetch(request('/graph/'),env)).status,200);
  assert.equal(calls[0],'https://dev.shaunrance.com/graph/index.html');
});

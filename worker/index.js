import seed from './seed.js';
import { editorIdentity } from './auth.js';

const MAX_BYTES = 1000000;
const schema = [
  'CREATE TABLE IF NOT EXISTS graph_state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS graph_history (version INTEGER PRIMARY KEY, body TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)',
  'CREATE TRIGGER IF NOT EXISTS graph_backup BEFORE UPDATE ON graph_state BEGIN INSERT OR IGNORE INTO graph_history(version,body,updated_at,updated_by) VALUES (OLD.version,OLD.body,OLD.updated_at,OLD.updated_by); END'
];
let ready;
let readyDb;
async function database(env) {
  if (!env.DB) throw new Error('Database binding missing');
  if (!ready || readyDb !== env.DB) {
    readyDb = env.DB;
    ready = env.DB.batch([...schema.map(sql => env.DB.prepare(sql)),
      env.DB.prepare('INSERT OR IGNORE INTO graph_state(id,body,version,updated_at,updated_by) VALUES (1,?,1,?,?)')
        .bind(JSON.stringify(seed), new Date().toISOString(), 'initial import')]);
    ready.catch(() => { ready = undefined; });
  }
  await ready;
  return env.DB;
}
function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...extra
  }});
}
export function validateGraph(data) {
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.links) ||
      !data.categories || typeof data.categories !== 'object' || Array.isArray(data.categories) ||
      data.nodes.length > 5000 || data.links.length > 20000 || Object.keys(data.categories).length > 500)
    return 'Invalid graph structure';
  const ids = new Set();
  const fields = ['label','category','url','designer','pm','eng','description','updated'];
  for (const n of data.nodes) {
    if (!n || typeof n.id !== 'string' || !n.id || n.id.length > 300 || ids.has(n.id)) return 'Node IDs must be unique';
    ids.add(n.id);
    if (fields.some(f => n[f] !== undefined && (typeof n[f] !== 'string' || n[f].length > 20000))) return 'Invalid node field';
  }
  for (const l of data.links) {
    if (!l || !ids.has(l.source) || !ids.has(l.target) ||
        (l.description !== undefined && (typeof l.description !== 'string' || l.description.length > 20000))) return 'Invalid link';
  }
  if (Object.entries(data.categories).some(([k,v]) => k.length > 300 || typeof v !== 'string' || !/^#[\da-f]{3,8}$/i.test(v))) return 'Invalid category color';
  return null;
}
async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) throw new Error('Too large');
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error('Too large'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/graph') { url.pathname = '/graph/'; return Response.redirect(url, 308); }
    if (!path.startsWith('/graph/')) return new Response('Not found', {status:404});
    try {
      const isEdit = path === '/graph/edit' || path.startsWith('/graph/edit/');
      let identity;
      if (isEdit) {
        identity = await editorIdentity(request, env);
        if (!identity) return json({error:'Editor sign-in is required. Return to /graph/ to view the graph.'},403);
      }
      if (path === '/graph/api/data' && request.method === 'GET') {
        const db = await database(env);
        const row = await db.prepare('SELECT body,version FROM graph_state WHERE id=1').first();
        return json(JSON.parse(row.body),200,{ETag:`"${row.version}"`});
      }
      if (path === '/graph/edit/api/data' && request.method === 'POST') {
        if (request.headers.get('Origin') !== url.origin) return json({error:'Invalid request origin'},403);
        if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return json({error:'JSON required'},415);
        const match = /^"([1-9]\d*)"$/.exec(request.headers.get('If-Match') || '');
        if (!match) return json({error:'Reload the graph before saving'},428);
        let data;
        try { data = await readBody(request); } catch(e) { return json({error:e.message === 'Too large' ? 'Graph is too large' : 'Invalid JSON'},e.message === 'Too large'?413:400); }
        const error = validateGraph(data);
        if (error) return json({error},400);
        const db = await database(env);
        const row = await db.prepare('UPDATE graph_state SET body=?,version=version+1,updated_at=?,updated_by=? WHERE id=1 AND version=? RETURNING version')
          .bind(JSON.stringify(data),new Date().toISOString(),identity.email,Number(match[1])).first();
        if (!row) return json({error:'Another editor saved changes. Reload before trying again.'},409);
        return json({status:'success'},200,{ETag:`"${row.version}"`});
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return json({error:'Method not allowed'},405,{Allow:'GET, HEAD'});
      if (path === '/graph/edit') { url.pathname = '/graph/edit/'; return Response.redirect(url,308); }
      const assetPath = isEdit && path === '/graph/edit/' ? '/graph/' : path;
      const allowed = new Set(['/graph/','/graph/index.html','/graph/style.css','/graph/api.js','/graph/graph.js','/graph/sidebar.js','/graph/robots.txt']);
      if (!allowed.has(assetPath)) return new Response('Not found',{status:404});
      const assetUrl = new URL(request.url); assetUrl.pathname = assetPath === '/graph/' ? '/graph/index.html' : assetPath;
      const response = await env.ASSETS.fetch(new Request(assetUrl, request));
      const result = new Response(response.body,response);
      result.headers.set('X-Content-Type-Options','nosniff');
      result.headers.set('Referrer-Policy','strict-origin-when-cross-origin');
      result.headers.set('Cache-Control','no-store');
      return result;
    } catch {
      return json({error:'The graph service is temporarily unavailable. No save was confirmed.'},503);
    }
  }
};

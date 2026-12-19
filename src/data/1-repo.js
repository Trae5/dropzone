// One general save system. Every mode saves through a Repo with the same four calls:
//   get(collection, id) -> value | null, put(collection, id, value), list(collection) -> [{ id, value }], delete(collection, id)
// Backends: memory (tests), browser key-value (IndexedDB -> localStorage -> memory, on this device) and D1
// (the server target, table game_saves). Career saves keep their own KvCareerRepo, unchanged.
import { memoryKv, storeKv, idbKv } from './career_repo.js';

// Collections the modes save into. Anything else is refused, so typos never create stray data.
export const COLLECTIONS = ['careers', 'rosters', 'orgs', 'draft_runs', 'daily_results', 'minigame_scores', 'inventory', 'achievements', 'profile', 'clock', 'settings'];
const ID_RE = /^[A-Za-z0-9_:.-]{1,80}$/;

export class RepoInputError extends Error { constructor(message) { super(message); this.code = 'bad_input'; } }
function check(collection, id) {
  if (!COLLECTIONS.includes(collection)) throw new RepoInputError(`Unknown collection: ${collection}`);
  if (id !== undefined && !ID_RE.test(String(id))) throw new RepoInputError(`Bad id: ${id}`);
}
const cloneJson = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

// Repo over any key-value backend with async get/set/del (memoryKv, storeKv, idbKv).
export class KvRepo {
  constructor(kv, owner = 'local') { this.kv = kv; this.owner = owner; this.kind = kv.kind || 'memory'; }
  key(c, id) { return `repo:${this.owner}:${c}:${id}`; }
  ikey(c) { return `repo:${this.owner}:${c}:__index`; }
  async get(c, id) { check(c, id); return cloneJson(await this.kv.get(this.key(c, id))); }
  async put(c, id, value) {
    check(c, id);
    await this.kv.set(this.key(c, id), cloneJson(value));
    const idx = (await this.kv.get(this.ikey(c))) || [];
    if (!idx.includes(String(id))) await this.kv.set(this.ikey(c), [...idx, String(id)]);
    return cloneJson(value);
  }
  async list(c) {
    check(c);
    const idx = (await this.kv.get(this.ikey(c))) || [];
    const out = [];
    for (const id of idx) { const v = await this.kv.get(this.key(c, id)); if (v !== null && v !== undefined) out.push({ id, value: cloneJson(v) }); }
    return out;
  }
  async delete(c, id) {
    check(c, id);
    await this.kv.del(this.key(c, id));
    const idx = (await this.kv.get(this.ikey(c))) || [];
    if (idx.includes(String(id))) await this.kv.set(this.ikey(c), idx.filter((x) => x !== String(id)));
  }
}

export function memoryRepo(owner = 'local') { return new KvRepo(memoryKv(), owner); }

// On-device repo for the browser: IndexedDB, then localStorage, then memory (same order as careers).
export async function localRepo({ indexedDB: factory, store, owner = 'local' } = {}) {
  let kv = null;
  try { kv = await idbKv(factory === undefined ? globalThis.indexedDB : factory); } catch { kv = null; }
  if (!kv && store && store.persistent) kv = storeKv(store);
  if (!kv) kv = memoryKv();
  return new KvRepo(kv, owner);
}

// Server target: Cloudflare D1, table game_saves (server/schema.sql). Same interface, so services run unchanged.
export class D1Repo {
  constructor(db, owner) { this.db = db; this.owner = owner; this.kind = 'd1'; }
  async get(c, id) {
    check(c, id);
    const row = await this.db.prepare('SELECT data_json FROM game_saves WHERE owner_id = ? AND collection = ? AND id = ?').bind(this.owner, c, String(id)).first();
    return row ? JSON.parse(row.data_json) : null;
  }
  async put(c, id, value) {
    check(c, id);
    const json = JSON.stringify(value === undefined ? null : value);
    await this.db.prepare('INSERT INTO game_saves (owner_id, collection, id, data_json, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (owner_id, collection, id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at')
      .bind(this.owner, c, String(id), json, new Date().toISOString()).run();
    return JSON.parse(json);
  }
  async list(c) {
    check(c);
    const r = await this.db.prepare('SELECT id, data_json FROM game_saves WHERE owner_id = ? AND collection = ? ORDER BY rowid').bind(this.owner, c).all();
    return (r.results || []).map((x) => ({ id: x.id, value: JSON.parse(x.data_json) }));
  }
  async delete(c, id) {
    check(c, id);
    await this.db.prepare('DELETE FROM game_saves WHERE owner_id = ? AND collection = ? AND id = ?').bind(this.owner, c, String(id)).run();
  }
}

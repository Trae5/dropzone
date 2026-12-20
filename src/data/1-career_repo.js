// Career persistence. One interface (CareerRepo), four backends:
//  - MemoryCareerRepo   (tests, last-resort fallback)
//  - KvCareerRepo       over any async key-value store: localStorage (storeKv) or IndexedDB (idbKv)
//  - D1CareerRepo       Cloudflare D1 (server/worker.js). Tables: server/schema.sql career_*.
// A record is { id, ownerId, creationId, nickname, nicknameNorm, version, createdAt, updatedAt, state }.
// insertCareer throws RepoError('DUPLICATE') on a repeated creation id or nickname for the same owner;
// updateCareer throws RepoError('CONFLICT') when the stored version moved on (optimistic lock).

export class RepoError extends Error { constructor(code, message) { super(message || code); this.code = code; } }

const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
const summaryOf = (r) => ({
  id: r.id, nickname: r.nickname, displayName: r.state?.player?.displayName || null, division: r.state?.player?.division ?? null,
  ovr: r.state?.player?.currentSkill ?? null, season: r.state?.season ?? 1, day: r.state?.day ?? 0, balance: r.state?.player?.balance ?? 0,
  region: r.state?.player?.region || null, role: r.state?.player?.role || null, portrait: r.state?.player?.portrait || null,
  updatedAt: r.updatedAt, createdAt: r.createdAt, source: 'simulated',
});
export { summaryOf };

// ---------- key-value backends ----------
export function memoryKv() {
  const m = new Map();
  return { kind: 'memory', async get(k) { return m.has(k) ? clone(m.get(k)) : null; }, async set(k, v) { m.set(k, clone(v)); }, async del(k) { m.delete(k); } };
}
// Wraps site/src/data/storage.js `store` (localStorage with in-memory fallback).
export function storeKv(store) {
  return { kind: store.persistent ? 'localStorage' : 'memory', async get(k) { return store.get(k, null); }, async set(k, v) { store.set(k, v); }, async del(k) { store.remove(k); } };
}
// IndexedDB. `factory` is window.indexedDB in the browser; tests inject a fake. Resolves null when unavailable.
export async function idbKv(factory, dbName = 'dropzone', storeName = 'kv') {
  if (!factory || typeof factory.open !== 'function') return null;
  const db = await new Promise((resolve) => {
    let req; try { req = factory.open(dbName, 1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains(storeName)) d.createObjectStore(storeName); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  if (!db) return null;
  const run = (mode, fn) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode); const st = tx.objectStore(storeName); const r = fn(st);
    tx.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB error'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB aborted'));
  });
  return {
    kind: 'indexedDB',
    async get(k) { const v = await run('readonly', (st) => st.get(k)); return v === undefined ? null : clone(v); },
    async set(k, v) { await run('readwrite', (st) => st.put(clone(v), k)); },
    async del(k) { await run('readwrite', (st) => st.delete(k)); },
  };
}

// Picks the best local backend: IndexedDB, then localStorage, then memory.
export async function localCareerRepo({ indexedDB: factory, store } = {}) {
  let kv = null;
  try { kv = await idbKv(factory === undefined ? globalThis.indexedDB : factory); } catch { kv = null; }
  if (!kv && store && store.persistent) kv = storeKv(store);
  if (!kv) kv = memoryKv();
  return new KvCareerRepo(kv);
}

// ---------- repo over key-value ----------
const K = { draft: (o) => `career:draft:${o}`, index: (o) => `career:index:${o}`, save: (id) => `career:save:${id}` };

export class KvCareerRepo {
  constructor(kv) { this.kv = kv; this.kind = kv.kind; }
  async getDraft(ownerId) { return this.kv.get(K.draft(ownerId)); }
  async putDraft(ownerId, draft) { await this.kv.set(K.draft(ownerId), draft); return clone(draft); }
  async deleteDraft(ownerId) { await this.kv.del(K.draft(ownerId)); }
  async _index(ownerId) { return (await this.kv.get(K.index(ownerId))) || []; }
  async listCareers(ownerId) {
    const out = [];
    for (const id of await this._index(ownerId)) { const r = await this.kv.get(K.save(id)); if (r && r.ownerId === ownerId) out.push(summaryOf(r)); }
    return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }
  async getCareer(ownerId, id) { const r = await this.kv.get(K.save(id)); return r && r.ownerId === ownerId ? r : null; }
  async findCareer(ownerId, { creationId, nicknameNorm }) {
    for (const id of await this._index(ownerId)) {
      const r = await this.kv.get(K.save(id));
      if (r && r.ownerId === ownerId && ((creationId && r.creationId === creationId) || (nicknameNorm && r.nicknameNorm === nicknameNorm))) return r;
    }
    return null;
  }
  async insertCareer(rec) {
    if (await this.findCareer(rec.ownerId, { creationId: rec.creationId })) throw new RepoError('DUPLICATE', 'creation_id');
    if (await this.findCareer(rec.ownerId, { nicknameNorm: rec.nicknameNorm })) throw new RepoError('DUPLICATE', 'nickname');
    if (await this.kv.get(K.save(rec.id))) throw new RepoError('DUPLICATE', 'id');
    await this.kv.set(K.save(rec.id), rec);
    const idx = await this._index(rec.ownerId);
    if (!idx.includes(rec.id)) await this.kv.set(K.index(rec.ownerId), [...idx, rec.id]);
    return clone(rec);
  }
  async updateCareer(rec, expectedVersion) {
    const cur = await this.getCareer(rec.ownerId, rec.id);
    if (!cur) throw new RepoError('NOT_FOUND');
    if (cur.version !== expectedVersion) throw new RepoError('CONFLICT');
    await this.kv.set(K.save(rec.id), rec);
    return clone(rec);
  }
  async deleteCareer(ownerId, id) {
    const cur = await this.getCareer(ownerId, id); if (!cur) return false;
    await this.kv.del(K.save(id));
    await this.kv.set(K.index(ownerId), (await this._index(ownerId)).filter((x) => x !== id));
    return true;
  }
}
export class MemoryCareerRepo extends KvCareerRepo { constructor() { super(memoryKv()); } }

// ---------- Cloudflare D1 ----------
// `db` is env.DB (prepare(sql).bind(...).first()/all()/run()). Tests use a node:sqlite stand-in.
const isUnique = (e) => /UNIQUE|constraint/i.test(String(e && e.message));
export class D1CareerRepo {
  constructor(db) { this.db = db; this.kind = 'd1'; }
  q(sql, ...a) { return this.db.prepare(sql).bind(...a); }
  _rec(row) {
    if (!row) return null;
    return { id: row.id, ownerId: row.owner_user_id, creationId: row.creation_id, nickname: row.nickname, nicknameNorm: row.nickname_norm,
      version: row.version, createdAt: row.created_at, updatedAt: row.updated_at, state: JSON.parse(row.state_json) };
  }
  async getDraft(ownerId) {
    const r = await this.q('SELECT * FROM career_drafts WHERE owner_user_id = ?', ownerId).first();
    return r ? { creationId: r.creation_id, step: r.step, data: JSON.parse(r.data_json), updatedAt: r.updated_at } : null;
  }
  async putDraft(ownerId, d) {
    await this.q(`INSERT INTO career_drafts (owner_user_id, creation_id, step, data_json, updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(owner_user_id) DO UPDATE SET creation_id = excluded.creation_id, step = excluded.step, data_json = excluded.data_json, updated_at = excluded.updated_at`,
    ownerId, d.creationId, d.step || 0, JSON.stringify(d.data || {}), d.updatedAt || new Date().toISOString()).run();
    return clone(d);
  }
  async deleteDraft(ownerId) { await this.q('DELETE FROM career_drafts WHERE owner_user_id = ?', ownerId).run(); }
  async listCareers(ownerId) {
    const { results } = await this.q('SELECT * FROM career_saves WHERE owner_user_id = ? ORDER BY updated_at DESC', ownerId).all();
    return (results || []).map((r) => summaryOf(this._rec(r)));
  }
  async getCareer(ownerId, id) { return this._rec(await this.q('SELECT * FROM career_saves WHERE id = ? AND owner_user_id = ?', id, ownerId).first()); }
  async findCareer(ownerId, { creationId, nicknameNorm }) {
    if (creationId) { const r = await this.q('SELECT * FROM career_saves WHERE owner_user_id = ? AND creation_id = ?', ownerId, creationId).first(); if (r) return this._rec(r); }
    if (nicknameNorm) { const r = await this.q('SELECT * FROM career_saves WHERE owner_user_id = ? AND nickname_norm = ?', ownerId, nicknameNorm).first(); if (r) return this._rec(r); }
    return null;
  }
  async insertCareer(rec) {
    const p = rec.state.player;
    try {
      await this.q(`INSERT INTO career_saves (id, owner_user_id, creation_id, nickname, nickname_norm, season_id, day, division, ovr, balance, state_version, version, state_json, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, rec.id, rec.ownerId, rec.creationId, rec.nickname, rec.nicknameNorm, rec.state.season, rec.state.day, p.division,
        p.currentSkill, Math.round(p.balance || 0), rec.state.version || 1, rec.version, JSON.stringify(rec.state), rec.createdAt, rec.updatedAt).run();
    } catch (e) { if (isUnique(e)) throw new RepoError('DUPLICATE', 'career'); throw e; }
    await this._mirror(rec);
    return clone(rec);
  }
  async updateCareer(rec, expectedVersion) {
    const p = rec.state.player;
    const r = await this.q(`UPDATE career_saves SET season_id = ?, day = ?, division = ?, ovr = ?, balance = ?, state_version = ?, version = ?, state_json = ?, updated_at = ?
      WHERE id = ? AND owner_user_id = ? AND version = ?`, rec.state.season, rec.state.day, p.division, p.currentSkill, Math.round(p.balance || 0),
      rec.state.version || 1, rec.version, JSON.stringify(rec.state), rec.updatedAt, rec.id, rec.ownerId, expectedVersion).run();
    const changed = r && r.meta ? r.meta.changes : r && r.changes;
    if (!changed) { if (!(await this.getCareer(rec.ownerId, rec.id))) throw new RepoError('NOT_FOUND'); throw new RepoError('CONFLICT'); }
    await this._mirror(rec);
    return clone(rec);
  }
  async deleteCareer(ownerId, id) {
    const cur = await this.getCareer(ownerId, id); if (!cur) return false;
    for (const t of ['career_players', 'career_days', 'career_seasons', 'career_events', 'career_matches', 'career_match_events', 'career_rewards', 'career_division_history', 'career_store_tx', 'career_inventory', 'career_wallet']) {
      await this.q(`DELETE FROM ${t} WHERE career_id = ?`, id).run();
    }
    await this.q('DELETE FROM career_saves WHERE id = ? AND owner_user_id = ?', id, ownerId).run();
    return true;
  }
  // Queryable side tables. Only rows not mirrored yet are written (results, rewards and history are
  // append-only in the engine), and they go out as one D1 batch, so a save stays a handful of queries.
  async _mirror(rec) {
    const s = rec.state; const p = s.player; const id = rec.id; const st = [];
    const rows = async (sql) => ((await this.q(sql, id).all()).results || []);
    const haveRes = new Set((await rows('SELECT tournament_id AS k FROM career_matches WHERE career_id = ?')).map((r) => r.k));
    const haveRew = new Set((await rows("SELECT tournament_id || ':' || reward_type AS k FROM career_rewards WHERE career_id = ?")).map((r) => r.k));
    const haveEv = new Map((await rows('SELECT event_id AS k, status FROM career_events WHERE career_id = ?')).map((r) => [r.k, r.status]));
    const haveDiv = new Set((await rows("SELECT season_id || ':' || day || ':' || to_division AS k FROM career_division_history WHERE career_id = ?")).map((r) => r.k));
    const haveSea = new Set((await rows('SELECT season_id AS k FROM career_seasons WHERE career_id = ?')).map((r) => r.k));
    st.push(this.q(`INSERT INTO career_players (career_id, owner_user_id, season_id, nickname, display_name, region, role, division, ovr, potential, cr, xp, portrait_source, portrait_license, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(career_id) DO UPDATE SET season_id = excluded.season_id, display_name = excluded.display_name, division = excluded.division,
      ovr = excluded.ovr, potential = excluded.potential, cr = excluded.cr, xp = excluded.xp, portrait_source = excluded.portrait_source, portrait_license = excluded.portrait_license, updated_at = excluded.updated_at`,
    id, rec.ownerId, s.season, p.nickname, p.displayName || null, p.region, p.role, p.division, p.currentSkill, p.potential, Math.round(p.cr || 0), Math.round(p.xp || 0),
    p.portrait ? 'user_upload' : null, p.portrait ? 'user-provided' : null, rec.updatedAt));
    for (const ev of s.calendar || []) {
      if (!ev.registered && !haveEv.has(ev.id)) continue;
      const status = ev.registered ? ev.status : 'unregistered';
      if (haveEv.get(ev.id) === status) continue;
      st.push(this.q(`INSERT INTO career_events (career_id, season_id, event_id, type, name, day, status) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(career_id, event_id) DO UPDATE SET status = excluded.status`, id, ev.season || s.season, ev.id, ev.type, ev.name, ev.day, status));
    }
    for (const r of s.results || []) {
      if (haveRes.has(r.eventId)) continue;
      st.push(this.q(`INSERT OR IGNORE INTO career_matches (career_id, season_id, tournament_id, day, place, points, eliminations, cr_delta, prize, result_json) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        id, r.season, r.eventId, r.day, r.rank, r.points, r.elims, r.crDelta || 0, r.prize || 0, JSON.stringify(r)));
      let seq = 0;
      for (const m of r.matches || []) for (const d of m.decisions || []) {
        st.push(this.q('INSERT OR IGNORE INTO career_match_events (career_id, season_id, tournament_id, seq, game, stage, option_id) VALUES (?,?,?,?,?,?,?)',
          id, r.season, r.eventId, seq++, m.game, String(d.stage || d.kind || ''), String(d.option || d.choice || d.id || '')));
      }
    }
    for (const [key, v] of Object.entries(s.ledger || {})) {
      if (key.startsWith('store:') || haveRew.has(key)) continue; // store keys are mirrored to career_store_tx below
      const i = key.lastIndexOf(':'); if (i < 0) continue;
      const tid = key.slice(0, i); const kind = key.slice(i + 1);
      const res = (s.results || []).find((x) => x.eventId === tid);
      const amount = kind === 'prize' && res ? Math.round(res.prize || 0) : 0;
      st.push(this.q('INSERT OR IGNORE INTO career_rewards (career_id, season_id, tournament_id, reward_type, amount) VALUES (?,?,?,?,?)', id, (v && v.season) || s.season, tid, kind, amount));
    }
    for (const d of s.divisionHistory || []) {
      if (haveDiv.has(`${d.season}:${d.day}:${d.to}`)) continue;
      st.push(this.q('INSERT OR IGNORE INTO career_division_history (career_id, season_id, day, from_division, to_division, reason) VALUES (?,?,?,?,?,?)', id, d.season, d.day, d.from, d.to, d.reason));
    }
    for (const sn of s.seasons || []) {
      if (haveSea.has(sn.season)) continue;
      st.push(this.q('INSERT OR IGNORE INTO career_seasons (career_id, season_id, year, final_division, snapshot_json) VALUES (?,?,?,?,?)', id, sn.season, sn.year, sn.division, JSON.stringify(sn)));
    }
    if (s.store) await this._mirrorStore(rec, st, rows);
    if (typeof this.db.batch === 'function') { for (let i = 0; i < st.length; i += 100) await this.db.batch(st.slice(i, i + 100)); }
    else for (const x of st) await x.run();
    return st.length;
  }
  // Build D: store ledger, inventory and wallet. Append-only tx (INSERT OR IGNORE on the idempotency key); the
  // inventory is diffed so a save only touches rows that changed.
  async _mirrorStore(rec, st, rows) {
    const s = rec.state; const id = rec.id; const store = s.store;
    const haveTx = new Set((await rows('SELECT purchase_key AS k FROM career_store_tx WHERE career_id = ?')).map((r) => r.k));
    for (const t of store.tx || []) {
      if (!t || !t.key || haveTx.has(t.key)) continue;
      st.push(this.q('INSERT OR IGNORE INTO career_store_tx (id, career_id, season_id, day, kind, currency, amount, item_id, note, purchase_key) VALUES (?,?,?,?,?,?,?,?,?,?)',
        t.id, id, t.season || s.season, t.day || 0, t.kind, t.currency, Math.round(t.amount || 0), t.itemId || null, String(t.note || '').slice(0, 200), t.key));
    }
    const eq = new Set(Object.values(store.equipped || {}).flatMap((g) => Object.values(g || {})));
    const have = new Map((await rows('SELECT item_id AS k, equipped FROM career_inventory WHERE career_id = ?')).map((r) => [r.k, r.equipped]));
    const owned = store.owned || {};
    for (const [itemId, o] of Object.entries(owned)) {
      const e = eq.has(itemId) ? 1 : 0;
      if (have.get(itemId) === e) continue;
      st.push(this.q(`INSERT INTO career_inventory (career_id, item_id, kind, slot, season_id, day, price, currency, equipped) VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(career_id, item_id) DO UPDATE SET equipped = excluded.equipped`, id, itemId, o.kind || 'cosmetic', o.slot || null, o.season || s.season, o.day || 0, Math.round(o.price || 0), o.currency || 'money', e));
    }
    for (const k of have.keys()) if (!owned[k]) st.push(this.q('DELETE FROM career_inventory WHERE career_id = ? AND item_id = ?', id, k));
    st.push(this.q(`INSERT INTO career_wallet (career_id, vbucks, region, primary_device, updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(career_id) DO UPDATE SET vbucks = excluded.vbucks, region = excluded.region, primary_device = excluded.primary_device, updated_at = excluded.updated_at`,
    id, Math.max(0, Math.round((store.wallet && store.wallet.vbucks) || 0)), (store.region && store.region.current) || s.player.region || 'NAC', store.primary || 'pc', rec.updatedAt));
  }
  async logDay(careerId, season, day, activity, report) {
    await this.q('INSERT OR IGNORE INTO career_days (career_id, season_id, day, activity, report_json) VALUES (?,?,?,?,?)', careerId, season, day, activity, JSON.stringify(report || {})).run();
  }
}

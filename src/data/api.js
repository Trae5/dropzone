// DropZone data API. Pages only ever talk to `api` (one interface). Two adapters implement it:
//  - LocalAdapter: works now. Reads real player data from data/players_real.json, keeps user data
//    (careers, rosters, orgs, profile, settings, sim results) in localStorage as a DEV STAND-IN.
//  - RemoteAdapter: calls the REST API in server/ (Cloudflare Worker + D1, email + password accounts).
//    Not deployed; the site runs the LocalAdapter until sign-in UI ships.
import { CONFIG } from './config.js';
import { normalizeDataset, normalizePortraits, portraitProblems } from './schema.js';
import { bridgeDataset } from './pros_bridge.js';
import { store } from './storage.js';
import { SIM_FORMATS } from './formats.js';
import { simRatings } from '../sim/ratings.js';
import { createCareerService } from './career_service.js';
import { localCareerRepo } from './career_repo.js';
import { HISTORY_ERAS, applyOverlay, normalizeHistory, normalizeTournament, normalizeTournamentImages, previewImport, toRaw } from './history.js';
import { normalizePros, previewCorrections } from './pros.js';
import { normalizeMaps, previewMapCorrections } from './maps.js';
import { normalizeItemShop } from './item_shop.js';
import { BOTS } from '../engine/social.js';
import { normalizeFlags, applyFlagsPatch, patchAction, buildAuditEntry, appendAudit, assignRole, dashboardCounts, makeBackup } from '../engine/admin.js';

// Owner id for careers saved in this browser. Accounts (email + password) live on the server; the
// local site has no sign-in, so everything saved here belongs to this browser only.
export const LOCAL_OWNER = 'local';

const uid = (p) => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const DEFAULT_SETTINGS = { reducedMotion: 'system', sidebarCollapsed: false, useDevFixture: false, compactTables: false };

function withRatings(p) { return { ...p, sim: simRatings(p) }; }

export class LocalAdapter {
  constructor({ fetchImpl, inlineData, inlinePortraits, inlineEras, inlineTournaments, inlineTournamentImages, inlinePlayers, inlineMaps, inlineItemShop, devFixture, careerRepo } = {}) {
    this.inlineItemShop = inlineItemShop; // preview build inlines data/item_shop.json (undefined = fetch)
    this.inlineMaps = inlineMaps; // preview build inlines data/maps.json (undefined = fetch)
    this.inlinePlayers = inlinePlayers; // preview build inlines data/players.json (undefined = fetch)
    this.inlineTournaments = inlineTournaments; // preview build inlines data/tournaments.json (undefined = fetch)
    this.inlineTournamentImages = inlineTournamentImages;
    this._hist = null;
    this.inlineEras = inlineEras; // preview build inlines data/eras.json here (or null when missing)
    this._eras = undefined;
    this._careerRepo = careerRepo || null; // tests inject one; otherwise IndexedDB -> localStorage -> memory
    this._svc = null;
    this.inlinePortraits = inlinePortraits; // preview build inlines data/portraits.json here
    this._pt = null;
    this.fetchImpl = fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
    this.inlineData = inlineData; // preview build inlines the JSON here (or null when missing)
    this.devFixture = devFixture || null; // injected by main.js only in the real site, never in the preview
    this._ds = null;
  }
  // ---- real data ----
  async dataset(force = false) {
    if (this._ds && !force) return this._ds;
    let doc = null, status = 'ok', message = '';
    try {
      if (this.inlineData !== undefined) { doc = this.inlineData; if (!doc) status = 'missing'; }
      else if (!this.fetchImpl) status = 'missing';
      else {
        const r = await this.fetchImpl(CONFIG.REAL_DATA_URL, { cache: 'no-store' });
        if (r.status === 404) status = 'missing';
        else if (!r.ok) { status = 'error'; message = `HTTP ${r.status}`; }
        else doc = await r.json();
      }
    } catch (e) { status = /fetch|network|Failed|file/i.test(String(e)) ? 'missing' : 'error'; message = String(e.message || e); }
    let ds = doc ? normalizeDataset(doc) : { players: [], tournaments: [], events: [], errors: [], warnings: [], generatedAt: null };
    // No players_real.json: use the researched Pro Player Database + tournament archive (src/data/pros_bridge.js).
    if (!doc && status === 'missing') {
      try {
        const [pros, hist] = await Promise.all([this.getPros(), this.getHistory()]);
        const b = bridgeDataset(pros, hist);
        if (b.players.length || b.tournaments.length) { ds = b; status = 'ok'; }
      } catch { /* keep the honest empty state */ }
    }
    if (doc && ds.errors.length && !ds.players.length) { status = 'error'; message = ds.errors.slice(0, 3).join('; '); }
    const useDev = this.devFixture && this.settings().useDevFixture;
    if (useDev) {
      const dev = normalizeDataset(this.devFixture);
      ds = { ...ds, players: [...ds.players, ...dev.players] };
    }
    ds.players = ds.players.map(withRatings).map((p) => (p.proDb && typeof p.dbOverall === 'number' && p.sim.ovr == null ? { ...p, sim: { ...p.sim, ovr: p.dbOverall } } : p));
    this._ds = { ...ds, status: ds.players.length && status === 'missing' ? 'dev' : status, message, devFixtureOn: !!useDev };
    return this._ds;
  }
  async getPlayers({ q = '', region = 'ALL', team = 'ALL', sort = 'pr' } = {}) {
    const ds = await this.dataset();
    const qq = q.trim().toLowerCase();
    let list = ds.players.filter((p) => (region === 'ALL' || p.region === region)
      && (team === 'ALL' || (team === 'NONE' ? !p.team : p.team && p.team.value === team))
      && (!qq || p.handle.toLowerCase().includes(qq) || (p.team && String(p.team.value).toLowerCase().includes(qq))));
    const key = { pr: (p) => (p.pr ? p.pr.value : -1), earnings: (p) => (p.earnings ? p.earnings.value : -1), ovr: (p) => (p.sim.ovr ?? -1), handle: null }[sort];
    list = key ? list.sort((a, b) => key(b) - key(a) || a.handle.localeCompare(b.handle)) : list.sort((a, b) => a.handle.localeCompare(b.handle));
    return { players: list, status: ds.status, message: ds.message, generatedAt: ds.generatedAt };
  }
  async getPlayer(id) { const ds = await this.dataset(); return ds.players.find((p) => p.id === id) || null; }
  async getTeams() { const ds = await this.dataset(); return [...new Set(ds.players.map((p) => p.team && p.team.value).filter(Boolean))].sort(); }
  async getLeaderboard({ region = 'ALL', metric = 'pr', limit = 100 } = {}) {
    const ds = await this.dataset();
    const rows = ds.players.filter((p) => (region === 'ALL' || p.region === region) && p[metric])
      .sort((a, b) => b[metric].value - a[metric].value).slice(0, limit);
    return { rows, status: ds.status, message: ds.message, missingCount: ds.players.filter((p) => !p[metric] && (region === 'ALL' || p.region === region)).length };
  }
  async getTournaments() {
    const ds = await this.dataset();
    return { official: ds.tournaments, formats: SIM_FORMATS, custom: store.get('customEvents', []), status: ds.status, events: ds.events };
  }
  async getTournament(id) {
    const ds = await this.dataset();
    const off = ds.tournaments.find((t) => t.id === id);
    if (off) return { type: 'official', ...off };
    const f = SIM_FORMATS.find((t) => t.id === id) || store.get('customEvents', []).find((t) => t.id === id);
    return f ? { type: 'format', ...f } : null;
  }
  async saveCustomEvent(ev) { const l = store.get('customEvents', []); const e = { ...ev, id: uid('custom'), custom: true }; store.set('customEvents', [e, ...l]); return e; }
  async deleteCustomEvent(id) { store.set('customEvents', store.get('customEvents', []).filter((e) => e.id !== id)); }
  // ---- sim results (local) ----
  async saveSimResult(r) { const l = store.get('simResults', []); const rec = { ...r, id: uid('sim'), source: 'simulated', at: new Date().toISOString() }; store.set('simResults', [rec, ...l].slice(0, 20)); return rec; }
  async getSimResults() { return store.get('simResults', []); }
  // ---- era data (data/eras.json, from researchers; missing -> built-in rules only) ----
  async getEras(force = false) {
    if (this._eras !== undefined && !force) return this._eras;
    let doc = null;
    try {
      if (this.inlineEras !== undefined) doc = this.inlineEras;
      else if (this.fetchImpl) {
        const r = await this.fetchImpl(CONFIG.ERAS_URL, { cache: 'no-store' });
        if (r.ok) doc = await r.json();
      }
    } catch { doc = null; }
    this._eras = doc || null;
    return this._eras;
  }
  // ---- career mode (same service the worker runs, over a browser-local repo) ----
  async careerService() {
    if (this._svc) return this._svc;
    const repo = this._careerRepo || await localCareerRepo({ store });
    await this.getEras();
    await this.getItemShop();
    try { await this.getMaps(); } catch { /* maps optional */ }
    this._svc = createCareerService({ repo, erasData: () => this._eras, shopData: () => this._shopDoc, mapsData: () => this._maps || null });
    return this._svc;
  }
  async careerStorageKind() { return (await this.careerService()).repo.kind || 'memory'; }
  async listCareers() { return (await this.careerService()).listCareers(LOCAL_OWNER); }
  async getCareer(id) { return (await this.careerService()).getCareer(LOCAL_OWNER, id); }
  async getCareerDraft() { return (await this.careerService()).getDraft(LOCAL_OWNER); }
  async saveCareerDraft(body) { return (await this.careerService()).saveDraft(LOCAL_OWNER, body); }
  async deleteCareerDraft() { return (await this.careerService()).deleteDraft(LOCAL_OWNER); }
  async createCareer(body) { return (await this.careerService()).createCareer(LOCAL_OWNER, body); }
  async updateCareerProfile(id, body) { return (await this.careerService()).updateProfile(LOCAL_OWNER, id, body); }
  async advanceCareer(id, body) { return (await this.careerService()).advance(LOCAL_OWNER, id, body); }
  async careerDecision(id, body) { return (await this.careerService()).decide(LOCAL_OWNER, id, body); }
  async careerRegister(id, body) { return (await this.careerService()).register(LOCAL_OWNER, id, body); }
  async careerSquad(id, body) { return (await this.careerService()).squad(LOCAL_OWNER, id, body); }
  async careerSpots(id, body) { return (await this.careerService()).spots(LOCAL_OWNER, id, body); }
  async careerTournament(id, body) { return (await this.careerService()).myTournament(LOCAL_OWNER, id, body); }
  async careerStore(id, body) { return (await this.careerService()).store(LOCAL_OWNER, id, body); }
  async careerGrind(id, body) { return (await this.careerService()).grind(LOCAL_OWNER, id, body); }
  async careerSocial(id, body) { return (await this.careerService()).social(LOCAL_OWNER, id, body); }
  async careerClub(id, body) { return (await this.careerService()).club(LOCAL_OWNER, id, body); }
  async deleteCareer(id) { return (await this.careerService()).deleteCareer(LOCAL_OWNER, id); }
  // ---- Build G: Owner Control Panel (REAL in this browser: flags, staff list and audit log live in localStorage) ----
  _audit(action, target, before, after) {
    const e = buildAuditEntry({ by: LOCAL_OWNER, role: 'owner', action, target, before, after });
    store.set('adminAudit', appendAudit(store.get('adminAudit', []), e)); return e;
  }
  async adminControlState() {
    const safe = async (f) => { try { return await f(); } catch { return null; } };
    const ds = await safe(() => this.dataset()); const hist = await safe(() => this.getHistory());
    const maps = await safe(() => this.getMaps()); const shop = await safe(() => this.getItemShop());
    const saves = await safe(() => this.listCareers());
    const counts = dashboardCounts({
      players: ds && ds.players, tournaments: hist && hist.loaded ? hist.tournaments : null,
      maps: maps && maps.loaded ? maps.seasons : null, storeItems: shop && shop.loaded ? shop.items : null,
      socialBots: BOTS, saves,
    });
    return { source: 'local', deployed: false, role: 'owner', counts, flags: normalizeFlags(store.get('adminFlags', null)), staff: store.get('adminStaff', [{ user: 'local', role: 'owner' }]) };
  }
  async adminSetFlags(patch) {
    const cur = normalizeFlags(store.get('adminFlags', null)); const r = applyFlagsPatch(cur, patch);
    if (r.errors.length) { const e = new Error(r.errors[0]); e.errors = r.errors; throw e; }
    store.set('adminFlags', r.flags);
    const k = patchAction(patch); this._audit(k, k, cur[k] ?? null, r.flags[k] ?? null);
    return r.flags;
  }
  async adminSetMaintenance(on, message = '') { return this.adminSetFlags({ maintenance: { on: !!on, message } }); }
  async adminSetRole(user, role) {
    const r = assignRole(store.get('adminStaff', [{ user: 'local', role: 'owner' }]), { user, role }, 'owner');
    if (r.error) throw new Error(r.error);
    store.set('adminStaff', r.staff); this._audit('role', r.user, r.before, r.after);
    return r.staff;
  }
  async adminAudit() { return store.get('adminAudit', []); }
  async adminPlayers() {
    const ds = await this.dataset(); const saves = await this.listCareers();
    return { pros: ds.players.map((p) => ({ id: p.id, handle: p.handle, region: p.region, editable: false })), created: saves.map((c) => ({ ...c, editable: true })) };
  }
  async adminEditCareer(id, edit, version) {
    const svc = await this.careerService(); const r = await svc.adminEdit(LOCAL_OWNER, id, { edit, by: LOCAL_OWNER, version });
    if (r.changes.length) this._audit('career_edit', id, null, r.changes);
    return r;
  }
  async adminExportSaves() {
    const careers = await (await this.careerService()).exportSaves(LOCAL_OWNER);
    const b = makeBackup({ careers, flags: store.get('adminFlags', null) });
    this._audit('backup_export', `${careers.length} saves`, null, null);
    return b;
  }
  async adminImportSaves(text) {
    const r = await (await this.careerService()).importSaves(LOCAL_OWNER, text);
    this._audit('backup_import', `${r.restored.length} restored, ${r.skipped.length} skipped`, null, r.restored.map((x) => x.id));
    return r;
  }
  // ---- user data (dev stand-in) ----
  async getRosters() { return store.get('rosters', []); }
  async saveRoster(r) { const x = { ...r, id: r.id || uid('roster'), savedAt: new Date().toISOString() }; store.set('rosters', [x, ...store.get('rosters', []).filter((y) => y.id !== x.id)]); return x; }
  async deleteRoster(id) { store.set('rosters', store.get('rosters', []).filter((r) => r.id !== id)); }
  async getOrgs() { return store.get('orgs', []); }
  async createOrg({ name, tag, color }) { const o = { id: uid('org'), name, tag, color, userCreated: true, createdAt: new Date().toISOString() }; store.set('orgs', [o, ...store.get('orgs', [])]); return o; }
  async deleteOrg(id) { store.set('orgs', store.get('orgs', []).filter((o) => o.id !== id)); }
  async getProfile() { return store.get('profile', { displayName: '', region: 'NAE', favoritePlayerId: null }); }
  async saveProfile(p) { store.set('profile', p); return p; }
  settings() { return { ...DEFAULT_SETTINGS, ...store.get('settings', {}) }; }
  async getSettings() { return this.settings(); }
  async saveSettings(s) { store.set('settings', s); this._ds = null; return s; }
  async clearLocalData() {
    const svc = await this.careerService();
    for (const c of await svc.listCareers(LOCAL_OWNER)) await svc.deleteCareer(LOCAL_OWNER, c.id);
    await svc.deleteDraft(LOCAL_OWNER);
    store.clearAll(); this._ds = null;
  }
  // ---- portraits (separate file, never merged into player records) ----
  async getPortraits(force = false) {
    if (this._pt && !force) return this._pt;
    let doc = null;
    try {
      if (this.inlinePortraits !== undefined) doc = this.inlinePortraits;
      else if (this.fetchImpl) {
        const r = await this.fetchImpl(CONFIG.PORTRAITS_URL, { cache: 'no-store' });
        if (r.ok) doc = await r.json();
      }
    } catch { doc = null; } // no portraits file = everyone gets the initials avatar
    this._pt = normalizePortraits(doc);
    return this._pt;
  }
  // ---- Tournament History (seed file + local admin edits as a DEV STAND-IN for the D1 history tables) ----
  async _json(inline, url) {
    if (inline !== undefined) return inline;
    try { if (this.fetchImpl) { const r = await this.fetchImpl(url, { cache: 'no-store' }); if (r.ok) return await r.json(); } } catch { /* missing file */ }
    return null;
  }
  async getHistory(force = false) {
    if (this._hist && !force) return this._hist;
    const doc = await this._json(this.inlineTournaments, CONFIG.TOURNAMENTS_URL);
    const imgDoc = await this._json(this.inlineTournamentImages, CONFIG.TOURNAMENT_IMAGES_URL);
    const overlay = store.get('historyOverlay', { tournaments: [], images: [] });
    const h = applyOverlay(doc, overlay);
    const im = normalizeTournamentImages({ images: [...((imgDoc && imgDoc.images) || []), ...(overlay.images || [])] });
    this._hist = { ...h, eras: HISTORY_ERAS, images: im.images, imageErrors: im.errors, loaded: doc !== null, source: 'local' };
    return this._hist;
  }
  async getHistoryTournament(id) { const h = await this.getHistory(); return h.tournaments.find((t) => t.id === id) || null; }
  historyAuditLog() { return store.get('historyAudit', []); }
  // The local site has no sign-in: this browser is the owner of its own copy.
  async historyAdminRole() { return 'owner'; }
  // The local site has no accounts, so this browser acts as the owner. On the server the same call is gated to admins.
  async adminSaveTournament(raw, image = null) {
    const { t, problems } = normalizeTournament(raw);
    if (problems.length) { const e = new Error(problems.join('; ')); e.errors = problems; throw e; }
    const ov = store.get('historyOverlay', { tournaments: [], images: [] });
    const old = (await this.getHistory()).tournaments.find((x) => x.id === t.id) || null;
    ov.tournaments = [...(ov.tournaments || []).filter((x) => x.id !== t.id), toRaw(t)];
    if (image) {
      const chk = normalizeTournamentImages({ images: [{ ...image, tournament_id: t.id }] });
      if (chk.errors.length) throw new Error('Logo: ' + chk.errors[0].problems.join('; '));
      ov.images = [...(ov.images || []).filter((x) => !(x.tournament_id === t.id && x.kind === image.kind)), { ...image, tournament_id: t.id }];
    }
    store.set('historyOverlay', ov);
    const log = store.get('historyAudit', []);
    store.set('historyAudit', [{ tournamentId: t.id, action: old ? 'update' : 'create', image: !!image, at: new Date().toISOString(), by: LOCAL_OWNER }, ...log].slice(0, 200));
    this._hist = null;
    return t;
  }
  async adminImportTournaments(text, publish = false) {
    const h = await this.getHistory();
    const p = previewImport(text, h.tournaments);
    if (p.error) throw new Error(p.error);
    if (publish) for (const t of p.valid) await this.adminSaveTournament(toRaw(t));
    return { ...p, published: publish ? p.valid.length : 0 };
  }
  // ---- Pro Player Database (data/players.json + admin corrections overlay; DEV STAND-IN for D1 pro_player tables) ----
  async getPros(force = false) {
    if (this._pros && !force) return this._pros;
    const doc = await this._json(this.inlinePlayers, CONFIG.PLAYERS_URL);
    const overlay = store.get('proOverlay', { corrections: [] });
    this._pros = { ...normalizePros(doc, overlay), loaded: doc !== null, source: 'local' };
    return this._pros;
  }
  async getPro(id) { const d = await this.getPros(); return d.players.find((p) => p.id === id) || null; }
  proAuditLog() { return store.get('proAudit', []); }
  async adminCorrectPros(text, publish = false) {
    const d = await this.getPros();
    const p = previewCorrections(text, d.players);
    if (publish && p.valid.length) {
      const at = new Date().toISOString();
      const ov = store.get('proOverlay', { corrections: [] });
      const log = store.get('proAudit', []);
      const entries = [];
      for (const c of p.valid) {
        const old = (ov.corrections || []).find((x) => x.id === c.id && x.field === c.field) || null;
        ov.corrections = [...(ov.corrections || []).filter((x) => !(x.id === c.id && x.field === c.field)), { ...c, at, by: LOCAL_OWNER }];
        entries.push({ playerId: c.id, field: c.field, action: old ? 'update' : 'create', at, by: LOCAL_OWNER });
      }
      store.set('proOverlay', ov);
      store.set('proAudit', [...entries, { playerId: null, action: 'import', count: p.valid.length, at, by: LOCAL_OWNER }, ...log].slice(0, 300));
      this._pros = null;
    }
    return { ...p, published: publish ? p.valid.length : 0 };
  }
  // ---- Build D: Item Shop (verified rotations only; an empty or missing file shows "Not verified yet") ----
  async getItemShop(force = false) {
    if (this._shop && !force) return this._shop;
    const doc = await this._json(this.inlineItemShop, CONFIG.ITEM_SHOP_URL);
    this._shopDoc = doc;
    this._shop = { ...normalizeItemShop(doc), loaded: doc !== null, source: 'local' };
    return this._shop;
  }
  // ---- Build M: real Fortnite maps (stand-in for the server's map corrections + audit) ----
  async getMaps(force = false) {
    if (this._maps && !force) return this._maps;
    const doc = await this._json(this.inlineMaps, CONFIG.MAPS_URL);
    const overlay = store.get('mapOverlay', { corrections: [] });
    this._maps = { ...normalizeMaps(doc, overlay), loaded: doc !== null, source: 'local' };
    return this._maps;
  }
  mapAuditLog() { return store.get('mapAudit', []); }
  async adminCorrectMaps(text, publish = false) {
    const d = await this.getMaps();
    const p = previewMapCorrections(text, d.seasons);
    if (publish && p.valid.length) {
      const at = new Date().toISOString();
      const ov = store.get('mapOverlay', { corrections: [] });
      const log = store.get('mapAudit', []);
      const entries = [];
      for (const c of p.valid) {
        const old = (ov.corrections || []).find((x) => x.id === c.id && x.field === c.field) || null;
        ov.corrections = [...(ov.corrections || []).filter((x) => !(x.id === c.id && x.field === c.field)), { ...c, at, by: LOCAL_OWNER }];
        entries.push({ seasonId: c.id, field: c.field, action: old ? 'update' : 'create', at, by: LOCAL_OWNER });
      }
      store.set('mapOverlay', ov);
      store.set('mapAudit', [...entries, { seasonId: null, action: 'import', count: p.valid.length, at, by: LOCAL_OWNER }, ...log].slice(0, 300));
      this._maps = null;
    }
    return { ...p, published: publish ? p.valid.length : 0 };
  }
  // Saving needs the signed-in admin check on the server, so the local site can only validate.
  async adminUpdatePortrait(playerId, body) {
    const problems = portraitProblems(body);
    if (problems.length) throw new Error(problems.join('; '));
    throw new Error('Saving portraits needs the backend (coming in phase 2).');
  }
}

// Phase 3: same interface over the REST API in server/worker.js. Session is an httpOnly cookie,
// so every call uses credentials: 'include'. Not used in phase 1 (CONFIG.ADAPTER = 'local').
export class RemoteAdapter {
  constructor(base = CONFIG.API_BASE_URL, fetchImpl) { this.base = base; this.f = fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null); }
  async req(method, path, body) {
    const r = await this.f(this.base + path, { method, credentials: 'include', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) {
      // Same error shape as the local service: message, status, code, and per-field errors for forms.
      const b = await r.json().catch(() => null);
      const e = new Error((b && b.error) || `API ${method} ${path} failed: ${r.status}`);
      e.status = r.status; if (b) { e.code = b.code; e.step = b.step; e.errors = b.errors; }
      throw e;
    }
    return r.status === 204 ? null : r.json();
  }
  async dataset() { return this.req('GET', '/dataset'); }
  async getPlayers(q = {}) { return this.req('GET', '/players?' + new URLSearchParams(q)); }
  async getPlayer(id) { return this.req('GET', '/players/' + encodeURIComponent(id)); }
  async getTeams() { return this.req('GET', '/teams'); }
  async getLeaderboard(q = {}) { return this.req('GET', '/leaderboards?' + new URLSearchParams(q)); }
  async getTournaments() { return this.req('GET', '/tournaments'); }
  async getTournament(id) { return this.req('GET', '/tournaments/' + encodeURIComponent(id)); }
  async saveCustomEvent(e) { return this.req('POST', '/tournaments', e); }
  async deleteCustomEvent(id) { return this.req('DELETE', '/tournaments/' + id); }
  async saveSimResult(r) { return this.req('POST', '/sim-results', r); }
  async getSimResults() { return this.req('GET', '/sim-results'); }
  async getEras() { return null; } // the server applies era rules itself
  async careerStorageKind() { return 'account'; }
  async listCareers() { return this.req('GET', '/career'); }
  async getCareer(id) { return this.req('GET', '/career/' + encodeURIComponent(id)); }
  async getCareerDraft() { return (await this.req('GET', '/career/draft')).draft; }
  async saveCareerDraft(body) { return this.req('PUT', '/career/draft', body); }
  async deleteCareerDraft() { return this.req('DELETE', '/career/draft'); }
  async createCareer(body) { return this.req('POST', '/career', body); }
  async updateCareerProfile(id, body) { return this.req('PUT', '/career/' + encodeURIComponent(id), body); }
  async advanceCareer(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/advance', body); }
  async careerDecision(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/decision', body); }
  async careerRegister(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/register', body); }
  async careerSquad(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/squad', body); }
  async careerSpots(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/spots', body); }
  async careerTournament(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/tournament', body); }
  async careerStore(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/store', body); }
  async careerGrind(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/grind', body); }
  async careerSocial(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/social', body); }
  async careerClub(id, body) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/club', body); }
  async getItemShop() {
    // item_shop.json is a static file. The server does not sell Item Shop cosmetics yet (it has no copy of the file).
    const doc = await fetch(CONFIG.ITEM_SHOP_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return { ...normalizeItemShop(doc), loaded: doc !== null, source: 'remote' };
  }
  async deleteCareer(id) { return this.req('DELETE', '/career/' + encodeURIComponent(id)); }
  // ---- Build G: Owner Control Panel. Worker endpoints exist and are tested with a mock database, NOT DEPLOYED. ----
  async adminControlState() { return { ...(await this.req('GET', '/admin/control/state')), source: 'remote', deployed: false }; }
  async adminSetFlags(patch) { return this.req('PUT', '/admin/control/flags', patch); }
  async adminSetMaintenance(on, message = '') { return this.req('PUT', '/admin/control/flags', { maintenance: { on: !!on, message } }); }
  async adminSetRole(user, role) { return this.req('POST', '/admin/control/roles', { user, role }); }
  async adminAudit() { return this.req('GET', '/admin/control/audit'); }
  async adminPlayers() { return { pros: [], created: await this.listCareers() }; }
  async adminEditCareer(id, edit, version) { return this.req('POST', '/career/' + encodeURIComponent(id) + '/admin-edit', { edit, version }); }
  async adminExportSaves() { throw new Error('Backups are for saves in this browser only'); }
  async adminImportSaves() { throw new Error('Backups are for saves in this browser only'); }
  async deleteAccount() { return this.req('DELETE', '/me'); }
  async getRosters() { return this.req('GET', '/rosters'); }
  async saveRoster(r) { return this.req('POST', '/rosters', r); }
  async deleteRoster(id) { return this.req('DELETE', '/rosters/' + id); }
  async getOrgs() { return this.req('GET', '/orgs'); }
  async createOrg(o) { return this.req('POST', '/orgs', o); }
  async deleteOrg(id) { return this.req('DELETE', '/orgs/' + id); }
  async getProfile() { return this.req('GET', '/me'); }
  async saveProfile(p) { return this.req('PUT', '/me', p); }
  settings() { return { ...DEFAULT_SETTINGS }; }
  async getSettings() { return this.req('GET', '/me/settings'); }
  async saveSettings(s) { return this.req('PUT', '/me/settings', s); }
  async getPortraits() { return this.req('GET', '/portraits'); }
  async adminUpdatePortrait(playerId, body) { return this.req('PUT', '/admin/portraits/' + encodeURIComponent(playerId), body); }
  async getHistory() {
    const [doc, img] = await Promise.all([this.req('GET', '/history/tournaments'), this.req('GET', '/tournament-images')]);
    const h = normalizeHistory(doc); const im = normalizeTournamentImages(img);
    return { ...h, eras: HISTORY_ERAS, images: im.images, imageErrors: im.errors, loaded: true, source: 'remote' };
  }
  async getHistoryTournament(id) { try { return normalizeTournament(await this.req('GET', '/history/tournaments/' + encodeURIComponent(id))).t; } catch (e) { if (e.status === 404) return null; throw e; } }
  historyAuditLog() { return []; }
  async historyAdminRole() { try { const me = await this.getProfile(); return (me && (me.role || (me.user && me.user.role))) || null; } catch { return null; } }
  async adminSaveTournament(raw, image = null) { return (await this.req('PUT', '/admin/tournaments/' + encodeURIComponent(raw.id), { ...raw, image })).tournament; }
  async adminImportTournaments(text, publish = false) { return this.req('POST', '/admin/tournaments/import', { text, publish }); }
  async getPros() {
    // players.json is a static file; the server only keeps admin corrections and their audit log.
    const [doc, ov] = await Promise.all([fetch(CONFIG.PLAYERS_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null), this.req('GET', '/pros/corrections').catch(() => ({ corrections: [] }))]);
    return { ...normalizePros(doc, ov), loaded: doc !== null, source: 'remote' };
  }
  async getPro(id) { const d = await this.getPros(); return d.players.find((p) => p.id === id) || null; }
  async proAuditLog() { try { return (await this.req('GET', '/admin/pros/audit')).audit || []; } catch { return []; } }
  async adminCorrectPros(text, publish = false) { return this.req('POST', '/admin/pros/corrections', { text, publish }); }
  async getMaps() {
    // maps.json is a static file; the server only keeps admin corrections and their audit log.
    const [doc, ov] = await Promise.all([fetch(CONFIG.MAPS_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null), this.req('GET', '/maps/corrections').catch(() => ({ corrections: [] }))]);
    return { ...normalizeMaps(doc, ov), loaded: doc !== null, source: 'remote' };
  }
  async mapAuditLog() { try { return (await this.req('GET', '/admin/maps/audit')).audit || []; } catch { return []; } }
  async adminCorrectMaps(text, publish = false) { return this.req('POST', '/admin/maps/corrections', { text, publish }); }
  async clearLocalData() { /* server data is deleted via account deletion, not here */ }
}

export function createApi(opts = {}) { return CONFIG.ADAPTER === 'remote' ? new RemoteAdapter() : new LocalAdapter(opts); }

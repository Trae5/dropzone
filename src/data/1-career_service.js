// Career service: the one place career rules meet storage. LocalAdapter (site/src/data/api.js) and the
// Cloudflare worker (server/worker.js) both call it, so the browser and the server behave the same.
// Every method takes the owner id first and only ever touches that owner's rows.
//
// No duplicates:
//  - createCareer is idempotent by creationId (the wizard mints one per new career and resends it on retry);
//  - one nickname per owner (normalized), enforced here and by UNIQUE keys in the repo;
//  - the draft is deleted exactly once, when its creationId is promoted;
//  - every state change carries the version the client last saw: a double click or a second tab gets STALE.
import { RepoError, summaryOf } from './career_repo.js';
import { validateAll, buildPlayer, normalizeNickname, STEPS, migrateDraft } from '../engine/creation.js';
import { GROWTH_DIFFICULTIES, TOURNAMENT_DIFFICULTIES } from '../engine/config.js';
import { newCareerState, advanceDay, playDecision, register, unregister, refreshStatuses } from '../engine/career.js';
import { hashSeed } from '../sim/rng.js';
import { migrateState, setPlan, isLegacyAttrs, migrateAttrs } from '../engine/life.js';
import { generateInvites, respondInvite, leaveSquad, ensureSquad, SQUAD_MAX } from '../engine/squad.js';
import { readLobby, lobbyCareerSeed, coopInfo, addFriendMate } from '../engine/coop.js';
import { contestSpot, releaseSpot, ensureSpots } from '../engine/spots.js';
import { createMyTournament, cancelMyTournament } from '../engine/tournaments.js';
import { effectiveOVR } from '../engine/match.js';
import { DIVISIONS } from '../engine/config.js';
import { ensureStore, buyItem, refund, equip, toggleFavorite, setPrimary, moveRegion, builtinItem } from '../engine/store.js';
import { ensureSocial, syncSocial, sendMessage, markRead, markFeedSeen, setBlocked, report, setPrefs, respondSocialInvite } from '../engine/social.js';
import { normalizeItemShop, rotationFor, findShopItem } from './item_shop.js';
import { lobbyOffset } from '../engine/difficulty.js';
import { validateCareerEdit, applyCareerEdit, validateBackup } from '../engine/admin.js';
import { repairState } from '../engine/save_guard.js';
import { validateLook } from '../engine/locker.js';
import { buyPremium, claimTier, ensurePass } from '../engine/battlepass.js';
import * as GR from '../engine/grind.js';
import { seasonList, careerDate } from '../engine/seasons.js';
import { ensureClub, offer, release, renew, setAutoRenew, renameClub, markInboxRead, clubTrainingBonus, clubAfterDay } from '../engine/club.js';

export class ServiceError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
const bad = (msg) => new ServiceError(400, 'INVALID', msg);
const CREATION_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_DRAFT_JSON = 700 * 1024; // the portrait data URL is the only big part (limit 560 KB)
const MAX_DAYS = 30; // advance a day, a week (7) or a month (30)

export function newCreationId(rand = Math.random) {
  let s = 'cr_'; for (let i = 0; i < 20; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(rand() * 36)];
  return s;
}
// The career id is derived from owner + creation id, so a repeated create can never mint a second id.
export function careerIdFor(ownerId, creationId) {
  return `car_${(hashSeed(`${ownerId}|${creationId}`) >>> 0).toString(36)}${(hashSeed(`${creationId}|${ownerId}|2`) >>> 0).toString(36)}`;
}

export function createCareerService({ repo, now = () => new Date().toISOString(), erasData = () => null, shopData = () => null, mapsData = () => null } = {}) {
  const seasonsNow = () => seasonList(typeof mapsData === 'function' ? mapsData() : mapsData);
  if (!repo) throw new Error('createCareerService needs a repo');
  const eras = () => (typeof erasData === 'function' ? erasData() : erasData);
  let shopCache = null; let shopSrc;
  const shop = () => { const d = typeof shopData === 'function' ? shopData() : shopData; if (d !== shopSrc) { shopSrc = d; shopCache = normalizeItemShop(d); } return shopCache; };

  async function load(ownerId, id) {
    if (!ownerId) throw new ServiceError(401, 'AUTH', 'Sign in first');
    const rec = await repo.getCareer(ownerId, String(id || ''));
    if (!rec) throw new ServiceError(404, 'NOT_FOUND', 'Career not found');
    // v1 saves are upgraded in memory (idempotent) and written back on the next save; nothing is reset.
    // Build F: validate before use. Healthy saves pass through untouched; damaged ones are repaired on a copy and
    // the fixes are logged in state.saveRepairs. A save with no player cannot be opened (422 CORRUPT).
    const guard = repairState(rec.state);
    if (guard.fatal) throw new ServiceError(422, 'CORRUPT', 'This save is damaged (no player data) and can’t be opened. Start a new career or restore a backup from the Owner Control Panel.');
    let st = migrateState(guard.state);
    // Build D: saves from before the Career Store get an empty store (no money changes).
    if (st && !st.store) st = ensureStore(st === rec.state ? JSON.parse(JSON.stringify(st)) : st);
    // Build E: social state is added and synced with real career events (deterministic, no money changes).
    if (st && st.player) st = syncSocial(st.social ? st : ensureSocial(st === rec.state ? { ...st } : st));
    return st === rec.state ? rec : { ...rec, state: st };
  }
  async function save(rec, state, expectVersion) {
    if (expectVersion != null && Number(expectVersion) !== rec.version) throw new ServiceError(409, 'STALE', 'This career changed in another tab. Reload it and try again.');
    const next = { ...rec, state, version: rec.version + 1, updatedAt: now() };
    try { return await repo.updateCareer(next, rec.version); } catch (e) {
      if (e instanceof RepoError && e.code === 'CONFLICT') throw new ServiceError(409, 'STALE', 'This career changed in another tab. Reload it and try again.');
      throw e;
    }
  }
  const view = (rec, extra = {}) => ({ id: rec.id, version: rec.version, createdAt: rec.createdAt, updatedAt: rec.updatedAt, state: rec.state && rec.state.player ? syncSocial(rec.state) : rec.state, summary: summaryOf(rec), ...extra });

  return {
    repo,
    async listCareers(ownerId) { return ownerId ? repo.listCareers(ownerId) : []; },
    async getCareer(ownerId, id) { return view(await load(ownerId, id)); },

    // ---- wizard draft (one per owner) ----
    async getDraft(ownerId) {
      const d = ownerId ? await repo.getDraft(ownerId) : null;
      if (!d || !d.data) return d;
      const data = isLegacyAttrs(d.data.attributes) ? { ...d.data, attributes: migrateAttrs(d.data.attributes) } : d.data;
      return { ...d, data: migrateDraft(data) };
    },
    async saveDraft(ownerId, body) {
      if (!ownerId) throw new ServiceError(401, 'AUTH', 'Sign in first');
      const { creationId, step = 0, data } = body || {};
      if (!CREATION_RE.test(String(creationId || ''))) throw bad('Bad creation id');
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw bad('Bad draft');
      if (JSON.stringify(data).length > MAX_DRAFT_JSON) throw bad('Draft too large');
      const done = await repo.findCareer(ownerId, { creationId });
      if (done) return { promoted: true, careerId: done.id }; // already created: never resurrect its draft
      const st = Math.max(0, Math.min(STEPS.length - 1, Math.floor(Number(step) || 0)));
      return repo.putDraft(ownerId, { creationId, step: st, data, updatedAt: now() });
    },
    async deleteDraft(ownerId) { if (ownerId) await repo.deleteDraft(ownerId); return { ok: true }; },

    // ---- create (idempotent) ----
    async createCareer(ownerId, body) {
      if (!ownerId) throw new ServiceError(401, 'AUTH', 'Sign in first');
      const { creationId, data } = body || {};
      if (!CREATION_RE.test(String(creationId || ''))) throw bad('Bad creation id');
      const again = await repo.findCareer(ownerId, { creationId });
      if (again) { await dropDraftFor(ownerId, creationId); return view(again, { created: false }); }
      if (!data || typeof data !== 'object') throw bad('Missing career details');
      if (JSON.stringify(data).length > MAX_DRAFT_JSON) throw bad('Career details too large');
      const taken = (await repo.listCareers(ownerId)).map((c) => normalizeNickname(c.nickname));
      const invalid = validateAll(data, { takenNicknames: taken, eras: eras() });
      if (invalid) { const e = bad(Object.values(invalid.errors)[0]); e.step = invalid.step; e.errors = invalid.errors; throw e; }
      const id = careerIdFor(ownerId, creationId);
      // Build S: a career made from a co-op / vs lobby shares the lobby's seed (same start for every friend).
      const lobby = data.lobby && data.lobby.code ? readLobby(data.lobby.code) : null;
      if (data.lobby && !lobby) throw bad('That lobby code is not valid');
      if (lobby && Number(data.startYear) !== lobby.year) throw bad(`This lobby starts in ${lobby.year}`);
      const player = buildPlayer(data, { careerId: id, ownerId, creationId, seed: lobby ? lobbyCareerSeed(lobby) : `${id}:${creationId}` });
      const state = newCareerState(player, { erasData: eras() });
      if (lobby) state.coop = coopInfo(lobby);
      const t = now();
      const rec = { id, ownerId, creationId, nickname: player.nickname, nicknameNorm: normalizeNickname(player.nickname), version: 1, createdAt: t, updatedAt: t, state };
      try { await repo.insertCareer(rec); } catch (e) {
        if (!(e instanceof RepoError && e.code === 'DUPLICATE')) throw e;
        const raced = await repo.findCareer(ownerId, { creationId });
        if (raced) { await dropDraftFor(ownerId, creationId); return view(raced, { created: false }); }
        throw new ServiceError(409, 'NICKNAME_TAKEN', 'You already have a career with that nickname.');
      }
      await dropDraftFor(ownerId, creationId);
      return view(rec, { created: true });
    },
    // Edits after creation update the same row (display name and picture only; the rest is the career itself).
    async updateProfile(ownerId, id, body = {}) {
      const rec = await load(ownerId, id);
      const s = JSON.parse(JSON.stringify(rec.state));
      if (body.displayName !== undefined) {
        const dn = String(body.displayName || '').trim();
        if (dn.length > 24) throw bad('Keep the display name to 24 characters');
        s.player.displayName = dn;
      }
      if (body.portrait !== undefined) {
        const p = body.portrait;
        if (p !== null && !(p && typeof p.dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(p.dataUrl) && p.dataUrl.length <= 560 * 1024)) throw bad('Use a PNG, JPEG or WebP image under 400 KB');
        s.player.portrait = p ? { dataUrl: p.dataUrl, source: 'user_upload', license: 'user-provided' } : null;
      }
      // Build V: Locker look (original DropZone avatar). Season drops unlock by the career's in-game date.
      if (body.look !== undefined) {
        const r = validateLook(s, body.look, seasonsNow(), careerDate(s));
        if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
        s.player.look = r.look;
      }
      // Build B: difficulty knobs can be changed any time (they never touch stored results).
      if (body.growthDifficulty !== undefined) {
        if (!GROWTH_DIFFICULTIES[body.growthDifficulty]) throw bad('Pick a growth difficulty');
        s.player.growthDifficulty = body.growthDifficulty;
      }
      if (body.tournamentDifficulty !== undefined) {
        if (!TOURNAMENT_DIFFICULTIES[body.tournamentDifficulty]) throw bad('Pick a tournament difficulty');
        s.player.tournamentDifficulty = body.tournamentDifficulty;
      }
      if (body.pingAgeBonus !== undefined) {
        if (typeof body.pingAgeBonus !== 'boolean') throw bad('Ping and age bonus is on or off');
        s.player.pingAgeBonus = body.pingAgeBonus;
      }
      return view(await save(rec, s, body.version));
    },

    // ---- play ----
    async advance(ownerId, id, body = {}) {
      const rec = await load(ownerId, id);
      let s = rec.state;
      if (s.retired) throw new ServiceError(409, 'BLOCKED', 'This career has ended. It stays as a read-only save.');
      // weekly focus / training partner ride on the same route: { plan: { focus?, partner? }, planOnly? }
      if (body.plan && typeof body.plan === 'object') {
        const pr = setPlan(s, body.plan);
        if (pr.error) throw bad(pr.error);
        s = pr.state;
        if (body.planOnly) return view(await save(rec, s, body.version), { reports: [], pending: null });
      }
      const days = Math.max(1, Math.min(MAX_DAYS, Math.floor(Number(body.days) || 1)));
      const reports = []; let pending = null; let error = null;
      for (let i = 0; i < days; i++) {
        const action = { activity: body.activity, sessionId: body.sessionId, hours: Number(body.hours) || undefined, interactive: !!body.interactive };
        // Build C: coaches add a capped training bonus through the existing staffBonus hook (0 with no staff).
        if (!s.pass || s.pass.season !== s.season) { s = JSON.parse(JSON.stringify(s)); ensurePass(s); } // Build V2: pass snapshot at season start
        const r = advanceDay(s, action, { staffBonus: clubTrainingBonus(s, action) });
        if (r.error) { error = r.error; break; }
        s = (r.pending || r.state.pending) ? r.state : clubAfterDay(s, r.state, r.report);
        if (r.report) { reports.push(r.report); if (repo.logDay) await repo.logDay(rec.id, r.report.season || s.season, r.report.day, r.report.activity, r.report).catch(() => {}); }
        if (r.pending || s.pending) { pending = s.pending; break; }
        // a multi-day sim stops the morning of a registered event, so the player decides how to play it
        if (days > 1 && s.calendar.some((e) => e.day === s.day && e.registered && e.status !== 'done')) break;
      }
      if (error && !reports.length) throw new ServiceError(409, 'BLOCKED', error);
      return view(await save(rec, s, body.version), { reports, pending });
    },
    async decide(ownerId, id, body = {}) {
      const rec = await load(ownerId, id);
      if (rec.state.retired) throw new ServiceError(409, 'BLOCKED', 'This career has ended.');
      const r = playDecision(rec.state, body.option, { simRest: !!body.simRest });
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      if (!r.pending && r.report) r.state = clubAfterDay(rec.state, r.state, r.report);
      return view(await save(rec, r.state, body.version), { pending: r.pending || null, report: r.report || null });
    },
    async register(ownerId, id, body = {}) {
      const rec = await load(ownerId, id);
      const r = (body.unregister ? unregister : register)(refreshStatuses(JSON.parse(JSON.stringify(rec.state))), String(body.eventId || ''));
      if (!r.ok) throw new ServiceError(409, 'BLOCKED', r.reason || 'You can no longer change this registration');
      return view(await save(rec, r.state, body.version));
    },
    // Squad requests from real pros. The client sends the pros it has from the researched dataset
    // (sanitized here); with no dataset there are no requests.
    async squad(ownerId, id, body = {}) {
      const rec = await load(ownerId, id); const a = String(body.action || '');
      let r;
      if (a === 'invites') r = generateInvites(rec.state, body.pros, effectiveOVR(rec.state.player));
      else if (a === 'accept' || a === 'decline') r = respondInvite(rec.state, String(body.inviteId || ''), a === 'accept');
      else if (a === 'leave') r = leaveSquad(rec.state, String(body.proId || ''));
      else if (a === 'friend') r = addFriendMate(rec.state, String(body.card || ''), SQUAD_MAX);
      else throw bad('Unknown squad action');
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      return view(await save(rec, ensureSquad(r.state), body.version), { added: r.added || 0, empty: !!r.empty, partnerSet: !!r.partnerSet });
    },
    async spots(ownerId, id, body = {}) {
      const rec = await load(ownerId, id); const a = String(body.action || ''); const p = rec.state.player;
      let r;
      if (a === 'contest') r = contestSpot(rec.state, String(body.spotId || ''), effectiveOVR(p), DIVISIONS[p.division].lobbyOVR + lobbyOffset(p));
      else if (a === 'release') r = releaseSpot(rec.state);
      else throw bad('Unknown spot action');
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      return view(await save(rec, ensureSpots(r.state), body.version), { won: r.won ?? null, chance: r.chance ?? null });
    },
    async myTournament(ownerId, id, body = {}) {
      const rec = await load(ownerId, id); const a = String(body.action || '');
      let r;
      if (a === 'create') r = createMyTournament(rec.state, body);
      else if (a === 'cancel') r = cancelMyTournament(rec.state, String(body.eventId || ''));
      else throw bad('Unknown tournament action');
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      return view(await save(rec, r.state, body.version), { event: r.event || null });
    },
    // Build D: Career Store. Every money move goes through engine/store.js ledgerAdd (one tx list per career);
    // body.key makes a buy/refund/move safe to resend (a repeat returns the save unchanged, no second charge).
    async store(ownerId, id, body = {}) {
      const rec = await load(ownerId, id); const a = String(body.action || '');
      const key = String(body.key || ''); const itemId = String(body.itemId || '');
      let r;
      if (a === 'buy') {
        let item = builtinItem(itemId);
        if (!item && itemId.startsWith('shop:')) {
          const today = rotationFor(shop(), { year: rec.state.year, day: rec.state.day });
          item = today.items.find((i) => i.id === itemId) || null;
          if (!item) throw new ServiceError(409, 'BLOCKED', findShopItem(shop(), itemId) ? 'That item is not in today\'s shop' : 'That item is not in the store');
        }
        r = buyItem(rec.state, { key, item });
      } else if (a === 'refund') r = refund(rec.state, { key, txId: String(body.txId || '') });
      else if (a === 'equip' || a === 'unequip') r = equip(rec.state, { itemId, unequip: a === 'unequip' });
      else if (a === 'favorite') r = toggleFavorite(rec.state, { itemId });
      else if (a === 'primary') r = setPrimary(rec.state, { device: String(body.device || '') });
      else if (a === 'move') r = moveRegion(rec.state, { key, regionId: String(body.regionId || '') });
      else if (a === 'passPremium') r = buyPremium(rec.state, { key });
      else if (a === 'passClaim') r = claimTier(rec.state, { key, tier: Number(body.tier), track: String(body.track || 'free') });
      else throw bad('Unknown store action');
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      if (r.repeat) return view(rec, { tx: r.tx || null, repeat: true });
      return view(await save(rec, r.state, body.version), { tx: r.tx || null });
    },
    // Build W: Pro Life (rival, 1v1 money series, watch, lessons, mentor, ranked, sponsors, creator code,
    // investments, format rosters, end career). Rules in engine/grind.js; money only through the store ledger.
    async grind(ownerId, id, body = {}) {
      const rec = await load(ownerId, id); const a = String(body.action || ''); const key = String(body.key || '');
      const st = rec.state; let r;
      if (st.retired && a !== 'endCareer') throw new ServiceError(409, 'BLOCKED', 'This career has ended.');
      if (a === 'rival') r = GR.pickRival(st, body.pros);
      else if (a === 'series') r = GR.moneySeries(st, { key, pro: body.pro, stake: body.stake });
      else if (a === 'watch') r = GR.watchPro(st, { pro: body.pro });
      else if (a === 'lesson') r = GR.takeLesson(st, { key, lessonId: String(body.lessonId || ''), attr: String(body.attr || '') });
      else if (a === 'mentorFind') r = GR.findMentor(st, body.pros);
      else if (a === 'mentorSession') r = GR.mentorSession(st);
      else if (a === 'mentorEnd') r = GR.endMentor(st);
      else if (a === 'ranked') r = GR.playRanked(st);
      else if (a === 'sponsorSign') r = GR.signSponsor(st, { sponsorId: String(body.sponsorId || '') });
      else if (a === 'sponsorDrop') r = GR.dropSponsor(st, { sponsorId: String(body.sponsorId || '') });
      else if (a === 'collect') r = GR.collectIncome(st);
      else if (a === 'creatorCode') r = GR.createCode(st, { code: body.code });
      else if (a === 'invest') r = GR.invest(st, { key, optionId: String(body.optionId || ''), amount: body.amount });
      else if (a === 'withdraw') r = GR.withdraw(st, { key, optionId: String(body.optionId || '') });
      else if (a === 'roster') r = GR.setRoster(st, { format: String(body.format || ''), proIds: body.proIds });
      else if (a === 'endCareer') r = GR.endCareer(st, { confirm: String(body.confirm || '') });
      else throw bad('Unknown action');
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      if (r.repeat) return view(rec, { repeat: true });
      return view(await save(rec, r.state, body.version), { result: r.result || r.rival || r.mentor || null, tx: r.tx || null });
    },
    // Build E: Social + DMs. All in-game; nothing is ever posted outside DropZone. body.key makes a send or a
    // report safe to resend. Invitations linked to a real squad request or a calendar event are carried out here.
    // Build C: the player's club and its FICTIONAL staff. Money moves only through the Build D ledger.
    async club(ownerId, id, body = {}) {
      const rec = await load(ownerId, id); const a = String(body.action || '');
      const key = String(body.key || '');
      let r;
      if (a === 'open') { const st = ensureClub(rec.state); r = { state: st, unchanged: st === rec.state }; }
      else if (!rec.state.club) throw new ServiceError(409, 'BLOCKED', 'Open your club first');
      else {
        const s0 = ensureClub(rec.state);
        if (a === 'offer') r = offer(s0, { candidateId: String(body.candidateId || ''), salary: body.salary, weeks: body.weeks, key, autoRenew: !!body.autoRenew });
        else if (a === 'release') r = release(s0, { staffId: String(body.staffId || ''), key });
        else if (a === 'renew') r = renew(s0, { staffId: String(body.staffId || ''), salary: body.salary, weeks: body.weeks });
        else if (a === 'autoRenew') r = setAutoRenew(s0, { staffId: String(body.staffId || ''), on: !!body.on });
        else if (a === 'rename') r = renameClub(s0, { name: body.name });
        else if (a === 'read') r = markInboxRead(s0, { messageId: body.messageId ? String(body.messageId) : null });
        else if (a === 'register') { // a Career Manager inbox recommendation; same rules as the calendar
          const g = register(refreshStatuses(JSON.parse(JSON.stringify(s0))), String(body.eventId || ''));
          if (!g.ok) throw new ServiceError(409, 'BLOCKED', g.reason || 'Registration is closed');
          r = { state: g.state };
        } else throw bad('Unknown club action');
      }
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      if (r.repeat || r.unchanged) return view(rec, { repeat: !!r.repeat });
      return view(await save(rec, r.state, body.version), { outcome: r.outcome || null, counter: r.counter || null, offersLeft: r.offersLeft != null ? r.offersLeft : null, fee: r.fee || 0 });
    },
    async social(ownerId, id, body = {}) {
      const rec = await load(ownerId, id); const a = String(body.action || '');
      const botId = String(body.botId || '');
      let r;
      if (a === 'send') r = sendMessage(rec.state, { botId, text: body.text, key: String(body.key || '') });
      else if (a === 'read') r = markRead(rec.state, { botId });
      else if (a === 'feedSeen') r = markFeedSeen(rec.state);
      else if (a === 'block' || a === 'unblock') r = setBlocked(rec.state, { botId, blocked: a === 'block' });
      else if (a === 'report') r = report(rec.state, { botId, reason: String(body.reason || ''), key: String(body.key || '') });
      else if (a === 'prefs') r = setPrefs(rec.state, body.prefs || {});
      else if (a === 'invite') {
        r = respondSocialInvite(rec.state, { inviteId: String(body.inviteId || ''), accept: !!body.accept });
        if (!r.error && r.link && r.link.type === 'squad') {
          const q = respondInvite(r.state, r.link.inviteId, r.link.accept);
          if (q.error) throw new ServiceError(409, 'BLOCKED', q.error);
          r = { ...r, state: ensureSquad(q.state) };
        } else if (!r.error && r.link && r.link.type === 'register') {
          const g = register(refreshStatuses(JSON.parse(JSON.stringify(r.state))), r.link.eventId);
          if (!g.ok) throw new ServiceError(409, 'BLOCKED', g.reason);
          r = { ...r, state: g.state };
        }
      } else throw bad('Unknown social action');
      if (r.error) throw new ServiceError(409, 'BLOCKED', r.error);
      if (r.repeat) return view(rec, { repeat: true });
      return view(await save(rec, r.state, body.version), { intent: r.intent || null, invite: r.invite || null, typingMs: r.typingMs || 0 });
    },
    // Build G: owner career editor. Validated by engine/admin.js; the save is marked adminEdited and leaves the leaderboard.
    async adminEdit(ownerId, id, body = {}) {
      const rec = await load(ownerId, id);
      const { errors, clean } = validateCareerEdit(rec.state, body.edit);
      if (Object.keys(errors).length) { const e = bad(Object.values(errors)[0]); e.errors = errors; throw e; }
      const r = applyCareerEdit(rec.state, clean, { by: body.by || ownerId, at: now() });
      if (!r.changes.length) return view(rec, { changes: [] });
      return view(await save(rec, r.state, body.version), { changes: r.changes });
    },
    // Full save records for a backup (owner's own saves only).
    async exportSaves(ownerId) {
      if (!ownerId) throw new ServiceError(401, 'AUTH', 'Sign in first');
      const out = [];
      for (const c of await repo.listCareers(ownerId)) { const r = await repo.getCareer(ownerId, c.id); if (r) out.push(r); }
      return out;
    },
    // Restore from validated backup text. Existing saves with the same id are replaced (version moves forward);
    // others are added. A save whose nickname clashes with a different save is skipped, never merged.
    async importSaves(ownerId, text) {
      if (!ownerId) throw new ServiceError(401, 'AUTH', 'Sign in first');
      const v = validateBackup(text);
      if (!v.ok) { const e = bad(v.errors[0]); e.errors = v.errors; throw e; }
      const restored = []; const skipped = [];
      for (const raw of v.backup.careers) {
        const rec = { ...raw, ownerId, nicknameNorm: normalizeNickname(raw.nickname), state: { ...raw.state, ownerId, player: { ...raw.state.player, ownerId } }, updatedAt: now() };
        const cur = await repo.getCareer(ownerId, rec.id);
        try {
          if (cur) await repo.updateCareer({ ...rec, version: cur.version + 1, createdAt: cur.createdAt }, cur.version);
          else await repo.insertCareer({ ...rec, createdAt: rec.createdAt || now() });
          restored.push({ id: rec.id, nickname: rec.nickname, replaced: !!cur });
        } catch (e) {
          if (!(e instanceof RepoError)) throw e;
          skipped.push({ id: rec.id, nickname: rec.nickname, reason: e.code === 'DUPLICATE' ? 'Another save already uses this nickname or creation id' : 'Save changed while restoring' });
        }
      }
      return { restored, skipped };
    },
    async deleteCareer(ownerId, id) {
      if (!ownerId) throw new ServiceError(401, 'AUTH', 'Sign in first');
      if (!(await repo.deleteCareer(ownerId, String(id || '')))) throw new ServiceError(404, 'NOT_FOUND', 'Career not found');
      return { ok: true };
    },
  };
  async function dropDraftFor(ownerId, creationId) {
    const d = await repo.getDraft(ownerId);
    if (d && d.creationId === creationId) await repo.deleteDraft(ownerId);
  }
}

// Build E: Social + DMs. Pure rules, no storage, no network, no LLM.
//
// Honesty rules (tested in test/social_e.mjs):
//  - every bot account is an original, fictional, SIMULATED account and is labeled so everywhere;
//  - feed posts about the real scene are built ONLY from rows in data/tournaments.json (name, year, stage,
//    region, placement, player aliases, points). Nothing is invented: no results, no quotes, no posts "by" a pro.
//    Real pros only ever appear as names inside a fact line, under a "Simulated account" badge;
//  - posts about the user come only from the user's own simulated career results (state.results);
//  - nothing is ever published outside DropZone (EXTERNAL_PUBLISH is false and nothing reads a network).
//
// Everything is deterministic: same state (+ same archive) -> same feed, same DMs, same ids.
import { makeRng, hashSeed } from '../sim/rng.js';

export const EXTERNAL_PUBLISH = false;
export const SIM_LABEL = 'Simulated';
export const SIM_NOTE = 'Simulated account: a fictional DropZone bot, not a real person.';
export const PAGE_SIZE = 8;
export const MSG_KEEP = 60;
export const POST_KEEP = 60;
export const MAX_TEXT = 280;
export const USER_PER_BOT_DAY = 8;
export const USER_PER_DAY = 30;
export const BOT_COOLDOWN = 3; // days between two bot-started messages from the same bot
export const FREQ = { off: 0, low: 1, normal: 2 }; // bot-started messages per in-game day
export const REPORT_REASONS = ['spam', 'harassment', 'impersonation', 'other'];
export const REL_STATES = ['Stranger', 'Acquaintance', 'Friend', 'Teammate', 'Rival', 'Trusted Teammate'];

// Original platform names; the layout is "styled like" a familiar kind of app, the branding is ours.
export const PLATFORMS = [
  { id: 'pulse', label: 'Pulse', style: 'Short posts' },
  { id: 'loop', label: 'Loop', style: 'Short clips' },
  { id: 'reelhouse', label: 'Reelhouse', style: 'Videos' },
  { id: 'hangout', label: 'Hangout', style: 'Chat server' },
];
export const PERSONALITIES = {
  hype: 'Hype: loud, positive, loves big moments',
  analyst: 'Analyst: calm, numbers first, gives tips',
  rival: 'Rival: competitive, needles you, respects wins',
  mentor: 'Mentor: patient, practical, scouts invites',
  chill: 'Chill: relaxed, short replies, good vibes',
};
// Bot identity database. All names are original and fictional; `simulated` is always true.
export const BOTS = [
  { id: 'bot_zipline', name: 'Zipline Zed', handle: '@ziplinezed', personality: 'hype', role: 'Fan account', platforms: ['pulse', 'loop'] },
  { id: 'bot_statsy', name: 'Stat Sheet Sam', handle: '@statsheetsam', personality: 'analyst', role: 'Results recap', platforms: ['pulse', 'hangout', 'reelhouse'] },
  { id: 'bot_vexa', name: 'Vexa Storm', handle: '@vexastorm', personality: 'rival', role: 'Ladder grinder', platforms: ['pulse', 'loop'] },
  { id: 'bot_coachmo', name: 'Coach Mo', handle: '@coachmo', personality: 'mentor', role: 'Scout and coach', platforms: ['reelhouse', 'hangout'] },
  { id: 'bot_lowtide', name: 'Lowtide Lu', handle: '@lowtidelu', personality: 'chill', role: 'Duo hopeful', platforms: ['loop', 'hangout'] },
  { id: 'bot_crankr', name: 'Crank Rook', handle: '@crankrook', personality: 'rival', role: 'Cash cup regular', platforms: ['pulse', 'reelhouse'] },
  { id: 'bot_parrot', name: 'Pixel Parrot', handle: '@pixelparrot', personality: 'hype', role: 'Clip channel', platforms: ['loop', 'reelhouse'] },
  { id: 'bot_ledger', name: 'Ledger Lane', handle: '@ledgerlane', personality: 'analyst', role: 'Archive keeper', platforms: ['hangout', 'pulse'] },
].map((b) => ({ ...b, simulated: true, label: SIM_LABEL }));
export const botById = (id) => BOTS.find((b) => b.id === id) || null;

const clone = (x) => JSON.parse(JSON.stringify(x));
const ord = (n) => { const v = Math.abs(n) % 100; const k = v % 10; return `${n}${v >= 11 && v <= 13 ? 'th' : k === 1 ? 'st' : k === 2 ? 'nd' : k === 3 ? 'rd' : 'th'}`; };
const pick = (arr, seed) => arr[(hashSeed(String(seed)) >>> 0) % arr.length];
const clean = (t) => String(t == null ? '' : t).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- state ----------
export function ensureSocial(state) {
  const s = state;
  if (!s.social || typeof s.social !== 'object') s.social = {};
  const q = s.social;
  q.v = 1;
  q.posts = Array.isArray(q.posts) ? q.posts : [];
  q.threads = q.threads && typeof q.threads === 'object' ? q.threads : {};
  q.rel = q.rel && typeof q.rel === 'object' ? q.rel : {};
  q.memory = q.memory && typeof q.memory === 'object' ? q.memory : {};
  q.invites = Array.isArray(q.invites) ? q.invites : [];
  q.blocked = Array.isArray(q.blocked) ? q.blocked : [];
  q.reports = Array.isArray(q.reports) ? q.reports : [];
  q.prefs = { botFrequency: 'normal', dm: 'all', feed: true, muted: [], ...(q.prefs || {}) };
  if (!Array.isArray(q.prefs.muted)) q.prefs.muted = [];
  q.reacted = q.reacted && typeof q.reacted === 'object' ? q.reacted : {};
  q.botDays = q.botDays && typeof q.botDays === 'object' ? q.botDays : {};
  q.sends = q.sends && typeof q.sends === 'object' ? q.sends : { day: -1, total: 0, perBot: {} };
  q.keys = q.keys && typeof q.keys === 'object' ? q.keys : {};
  q.feedSeen = Number(q.feedSeen) || 0;
  return s;
}
const withSocial = (state) => ensureSocial({ ...state, social: clone(state.social || {}) });
function rel(q, botId) {
  if (!q.rel[botId]) q.rel[botId] = { affinity: 0, talks: 0, scrims: 0, rival: false, state: 'Stranger', since: null };
  return q.rel[botId];
}
function thread(q, botId) {
  if (!q.threads[botId]) q.threads[botId] = { msgs: [], unread: 0, lastBotDay: null };
  return q.threads[botId];
}
export function relState(r) {
  if (!r) return 'Stranger';
  if ((r.rival && r.affinity < 20) || r.affinity <= -20) return 'Rival';
  if (r.scrims >= 2 && r.affinity >= 60) return 'Trusted Teammate';
  if (r.scrims >= 1) return 'Teammate';
  if (r.affinity >= 35) return 'Friend';
  if (r.talks >= 3 || r.affinity >= 10) return 'Acquaintance';
  return 'Stranger';
}
function bump(q, botId, delta, day) {
  const r = rel(q, botId);
  r.affinity = Math.max(-100, Math.min(100, r.affinity + delta));
  const st = relState(r);
  if (st !== r.state) { r.state = st; r.since = day; }
  return r;
}
function addMsg(q, botId, m) {
  const t = thread(q, botId);
  if (t.msgs.some((x) => x.id === m.id)) return false;
  t.msgs.push(m);
  if (t.msgs.length > MSG_KEEP) t.msgs.splice(0, t.msgs.length - MSG_KEEP);
  return true;
}

// ---------- feed: the real scene (archive only) ----------
const tDate = (t) => t.start_date || t.startDate || '';
function tournamentFacts(t) {
  const rows = (Array.isArray(t && t.results) ? t.results : []).filter((r) => r && Number.isFinite(Number(r.placement)) && Array.isArray(r.players) && r.players.length);
  // top 3 per stage+region, most important stage first (keeps posts short and light)
  const groups = new Map();
  for (const r of rows) {
    const k = `${r.stage || ''}|${r.region || ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = [];
  for (const [, list] of groups) {
    list.sort((a, b) => Number(a.placement) - Number(b.placement));
    out.push({ stage: list[0].stage || '', region: list[0].region || '', top: list.slice(0, 3) });
  }
  return out.slice(0, 4);
}
function factLine(r) {
  const who = r.players.map(clean).filter(Boolean).join(', ');
  const team = r.team ? ` (${clean(r.team)})` : '';
  const pts = Number.isFinite(Number(r.points)) && r.points != null ? `, ${Number(r.points)} pts` : '';
  return `${ord(Number(r.placement))} ${who}${team}${pts}`;
}
// Build the archive feed items for one platform. Only completed events with results, dated on or before the
// career's in-game year (so a 2019 career never "sees" 2023 results).
export function archiveItems(tournaments, { platform = 'pulse', maxYear = 9999 } = {}) {
  const list = (Array.isArray(tournaments) ? tournaments : [])
    .filter((t) => t && (t.event_status || t.eventStatus) === 'Completed' && Array.isArray(t.results) && t.results.length && (Number(t.year) || 0) <= maxYear)
    .sort((a, b) => String(tDate(b)).localeCompare(String(tDate(a))) || String(a.id).localeCompare(String(b.id)));
  const bots = BOTS.filter((b) => b.platforms.includes(platform));
  const items = [];
  for (const t of list) {
    const facts = tournamentFacts(t);
    if (!facts.length) continue;
    const bot = pick(bots.length ? bots : BOTS, `${t.id}|${platform}`);
    const lines = facts.map((f) => `${[f.stage, f.region].filter(Boolean).join(' · ') || 'Results'}: ${f.top.map(factLine).join('; ')}`);
    const mentions = [...new Set(facts.flatMap((f) => f.top.flatMap((r) => r.players.map(clean))))].filter(Boolean);
    const src = Array.isArray(t.sources) && t.sources.length ? (t.sources[0].url || t.sources[0].name || t.sources[0] || '') : '';
    items.push({
      id: `arc:${t.id}:${platform}`, kind: 'archive', platform, botId: bot.id, simulated: true,
      title: platformTitle(platform, t), lines, mentions, mentionsRealPros: mentions.length > 0,
      tournamentId: t.id, date: tDate(t), year: t.year, verified: t.verified || 'unverified',
      source: typeof src === 'string' ? src : '', prize: t.prize_text || t.prizeText || '',
      stats: engagement(`${t.id}|${platform}`, 40),
    });
  }
  return items;
}
function platformTitle(platform, t) {
  const n = clean(t.name);
  if (platform === 'loop') return `Recap card: ${n}`;
  if (platform === 'reelhouse') return `${n}: results recap (${t.year})`;
  if (platform === 'hangout') return `#results · ${n}`;
  return `${n} results are in`;
}
function engagement(seed, scale) {
  const r = makeRng(hashSeed(`eng|${seed}`)).next;
  return { likes: Math.round(scale * (1 + r() * 9)), shares: Math.round(scale * r() * 2), replies: Math.round(scale * r() * 0.6) };
}

// ---------- feed: the user's own career posts ----------
function placementPost(s, res) {
  const pct = res.teams ? res.rank / res.teams : 1;
  const tone = res.rank === 1 ? 'win' : pct <= 0.1 ? 'top' : pct <= 0.5 ? 'mid' : 'low';
  const me = s.player.nickname || 'You';
  const facts = `${ord(res.rank)} of ${res.teams || '?'} at the ${clean(res.name)}, ${res.points || 0} pts, ${res.elims || 0} elims`;
  const text = { win: `${me} wins the ${clean(res.name)}! ${facts}.`, top: `Strong run: ${facts}.`, mid: `Solid day: ${facts}.`, low: `Tough one: ${facts}. Back to scrims.` }[tone];
  const replyBots = BOTS.filter((b) => (tone === 'low' ? ['analyst', 'mentor', 'chill'] : ['hype', 'rival', 'analyst']).includes(b.personality));
  const rb = pick(replyBots, `${res.id}|reply`);
  const replyText = {
    hype: `Let's go, ${ord(res.rank)}!`, rival: tone === 'win' ? 'Fine. That one was earned.' : `${ord(res.rank)}? I'll see you next lobby.`,
    analyst: `${res.points || 0} pts from ${res.games || '?'} games. Noted.`, mentor: 'Review the VOD, keep the good habits.', chill: 'Rest up, next one is yours.',
  }[rb.personality];
  return {
    id: `me:${res.id}`, kind: 'career', platform: 'all', author: 'me', text, day: res.day, season: res.season, tone,
    resultId: res.id, external: false, stats: engagement(res.id, tone === 'win' ? 30 : tone === 'top' ? 12 : 4),
    replies: [{ botId: rb.id, simulated: true, text: replyText }],
  };
}

// The feed page for one platform: the user's own posts first (newest), then the archive. Paged so a weak
// cloud browser only renders PAGE_SIZE cards at a time.
export function feedPage(state, tournaments, { platform = 'pulse', page = 0, pageSize = PAGE_SIZE } = {}) {
  const q = (state && state.social) || {};
  const mine = (q.posts || []).slice().sort((a, b) => (b.season - a.season) || (b.day - a.day));
  const year = Number(state && state.year) || 9999;
  const all = [...mine, ...archiveItems(tournaments, { platform, maxYear: year })];
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const p = Math.max(0, Math.min(pages - 1, Number(page) || 0));
  return { platform, page: p, pages, total: all.length, items: all.slice(p * pageSize, p * pageSize + pageSize) };
}

// ---------- intents / entities (rule engine, no LLM) ----------
export const INTENTS = [
  ['ask_bot', /\b(who are you|are you (a )?(real|bot|ai|human)|real person)\b/i],
  ['trash_talk', /\b(trash|noob|ez|washed|you suck|cry|bad at)\b/i],
  ['thanks', /\b(thanks|thank you|thx|ty|appreciate)\b/i],
  ['invite_request', /\b(scrim|play together|duo|trio|team up|queue up|wanna play|want to play)\b/i],
  ['ask_tips', /\b(tips?|advice|improve|get better|help me|how do i)\b/i],
  ['ask_result', /\b(how did i|my (last |latest )?(result|placement|finish)s?|placement|did you see|last (event|result|match|tourney|tournament)|how was i)\b/i],
  ['ask_schedule', /\b(when|next event|schedule|tomorrow|calendar|upcoming)\b/i],
  ['compliment', /\b(gg|nice|good job|well played|wp|great|awesome|goat|respect)\b/i],
  ['goodbye', /\b(bye|later|gn|good night|cya|see ya)\b/i],
  ['greet', /\b(hi|hey|hello|yo|sup|what'?s up|hiya)\b/i],
];
const FACT_RULES = [
  ['main', /\bmy (?:main|favou?rite|fav) (weapon|gun|drop|spot|landing spot|skin|map|mode) is ([a-z0-9' -]{2,24})/i, (m) => `${m[1].toLowerCase()}: ${m[2].trim()}`],
  ['main', /\bi main (?:the )?([a-z0-9' -]{2,24}?)(?=\s+and\b|[.,!?]|$)/i, (m) => `main: ${m[1].trim()}`],
  ['input', /\bi play (?:on (?:a )?)?(controller|keyboard|kbm|mouse|pc|console|mobile|switch|xbox|playstation)\b|\b(?:play|playing) on (?:a )?(controller|keyboard|kbm|mouse|mobile|switch|xbox|playstation)\b/i, (m) => (m[1] || m[2]).toLowerCase()],
  ['from', /\bi'?m from ([a-z][a-z .'-]{1,24})/i, (m) => m[1].trim()],
  ['goal', /\bmy goal is (?:to )?([^.!?]{3,40})/i, (m) => m[1].trim()],
  ['nick', /\bcall me ([a-z0-9_]{2,16})\b/i, (m) => m[1]],
];
const FACT_KEYS = { last_result: 'Last result', main: 'Favourite', input: 'Plays on', from: 'From', goal: 'Goal', nick: 'Call them' };
export function parseMessage(text, ctx = {}) {
  const t = clean(text);
  const intent = (INTENTS.find(([, re]) => re.test(t)) || ['chat'])[0];
  const ents = {};
  const pm = t.match(/\b(\d{1,3})(st|nd|rd|th)\b/i); if (pm) ents.placement = Number(pm[1]);
  const inp = t.match(/\b(controller|keyboard|kbm|mouse)\b/i); if (inp) ents.input = inp[1].toLowerCase();
  const fmt = t.match(/\b(solo|duo|trio|squad)s?\b/i); if (fmt) ents.format = fmt[1].toLowerCase();
  const ev = (ctx.events || []).find((e) => e && e.name && t.toLowerCase().includes(String(e.name).toLowerCase()));
  if (ev) ents.event = ev.name;
  const facts = [];
  for (const [key, re, f] of FACT_RULES) { const m = t.match(re); if (m) facts.push({ key, value: clean(f(m)).slice(0, 40) }); }
  return { intent, ents, facts };
}
function remember(q, botId, key, value, day) {
  const list = (q.memory[botId] = (q.memory[botId] || []).filter((f) => f.key !== key));
  list.push({ key, label: FACT_KEYS[key] || key, value, day });
  if (list.length > 8) list.splice(0, list.length - 8);
}
const memo = (q, botId, key) => ((q.memory[botId] || []).find((f) => f.key === key) || {}).value;

const DELTA = { greet: 2, thanks: 3, compliment: 5, trash_talk: -8, ask_tips: 2, invite_request: 2, ask_result: 1, ask_schedule: 1, goodbye: 1, ask_bot: 0, chat: 1 };
const T = {
  greet: { hype: 'Heyyy {name}! What are we grinding today?', analyst: 'Hi {name}. Want a quick read on your last event?', rival: 'Oh, it\'s {name}. Warmed up yet?', mentor: 'Hey {name}. How is practice going?', chill: 'yo {name}' },
  thanks: { hype: 'Anytime!!', analyst: 'You are welcome.', rival: 'Don\'t get used to it.', mentor: 'Glad it helps.', chill: 'np' },
  compliment: { hype: 'You\'re too kind, GG!', analyst: 'Appreciated. Your numbers are trending too.', rival: 'Thanks. Still beating you next time.', mentor: 'Thank you. Keep that attitude.', chill: 'gg :)' },
  trash_talk: { hype: 'Whoa, ok, energy noted.', analyst: 'Noted. The scoreboard decides, not chat.', rival: 'Big words. Meet me in the next lobby.', mentor: 'Let\'s keep it respectful.', chill: 'chill lol' },
  ask_tips: { hype: 'Hot drop less, live more, points come!', analyst: 'Your {last}. Placement points add up: survive to top 10 first.', rival: 'Tip: stop fighting me.', mentor: 'Pick one landing spot and master it. Then work on rotations{fact}.', chill: 'rest days matter fr' },
  ask_result: { hype: 'Saw it! {last}!', analyst: 'Your {last}.', rival: 'Your {last}. I\'ve seen better.', mentor: 'Your {last}. Let\'s build on it.', chill: '{last}, not bad' },
  ask_schedule: { hype: 'Next up: {next}! Let\'s go!', analyst: 'Next on your calendar: {next}.', rival: '{next}. Don\'t be late.', mentor: 'Next: {next}. Rest the day before.', chill: '{next} i think' },
  goodbye: { hype: 'Later!! GG!', analyst: 'Talk soon.', rival: 'Run while you can.', mentor: 'Take care.', chill: 'cya' },
  chat: { hype: 'Love that!', analyst: 'Interesting. Tell me more.', rival: 'Sure.', mentor: 'I hear you.', chill: 'fair' },
};
const BOT_TRUTH = 'I\'m a simulated DropZone account, a fictional bot, not a real person. My replies come from game rules, no AI chat model.';

function lastResultText(s) {
  const r = (s.results || []).slice().sort((a, b) => (b.season - a.season) || (b.day - a.day))[0];
  return r ? `last event: ${ord(r.rank)} of ${r.teams || '?'} at the ${clean(r.name)}` : 'no events played yet';
}
function nextEventText(s) {
  const e = (s.calendar || []).filter((x) => x.day >= s.day && x.status !== 'done').sort((a, b) => a.day - b.day)[0];
  return e ? `the ${clean(e.name)} on day ${e.day}` : 'nothing on the calendar yet';
}
function fill(tpl, s, q, botId) {
  const nick = memo(q, botId, 'nick') || s.player.nickname || 'you';
  const main = memo(q, botId, 'main');
  return tpl.replace('{name}', nick).replace('{last}', lastResultText(s)).replace('{next}', nextEventText(s)).replace('{fact}', main ? ` (you said your ${main})` : '');
}

// ---------- user actions ----------
function sendLimit(q, day, botId) {
  if (q.sends.day !== day) q.sends = { day, total: 0, perBot: {} };
  if (q.sends.total >= USER_PER_DAY) return 'Daily message limit reached. Advance a day to keep chatting.';
  if ((q.sends.perBot[botId] || 0) >= USER_PER_BOT_DAY) return 'You have sent this account a lot today. Try again tomorrow.';
  return '';
}
// Send a DM to a bot. key makes a resend safe (a repeat changes nothing).
export function sendMessage(state, { botId, text, key }) {
  const bot = botById(botId); if (!bot) return { error: 'No such account' };
  const body = clean(text);
  if (!body) return { error: 'Write a message first' };
  if (body.length > MAX_TEXT) return { error: `Messages are limited to ${MAX_TEXT} characters` };
  if (!key) return { error: 'Missing message key' };
  if (state.social && state.social.keys && Object.prototype.hasOwnProperty.call(state.social.keys, `dm:${key}`)) return { repeat: true, state };
  if (state.social && (state.social.blocked || []).includes(botId)) return { error: 'You blocked this account. Unblock it to send messages.' };
  const s = withSocial(state); const q = s.social;
  const lim = sendLimit(q, `${s.season}:${s.day}`, botId); if (lim) return { error: lim };
  q.sends.total++; q.sends.perBot[botId] = (q.sends.perBot[botId] || 0) + 1;
  q.keys[`dm:${key}`] = s.day;
  const keys = Object.keys(q.keys); if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete q.keys[k];
  const t = thread(q, botId);
  const n = t.msgs.length;
  const id = `u${hashSeed(`${botId}|${key}`) >>> 0}`;
  addMsg(q, botId, { id, from: 'me', text: body, day: s.day, status: 'read' });
  const parsed = parseMessage(body, { events: s.calendar });
  for (const f of parsed.facts) remember(q, botId, f.key, f.value, s.day);
  const r = rel(q, botId); r.talks++;
  let delta = DELTA[parsed.intent] ?? 1;
  if (parsed.intent === 'trash_talk' && bot.personality === 'rival') { r.rival = true; delta = -4; }
  if (parsed.intent === 'compliment' && r.rival) delta = 3;
  bump(q, botId, delta, s.day);
  let reply; let invite = null;
  if (parsed.intent === 'ask_bot') reply = BOT_TRUTH;
  else if (parsed.intent === 'invite_request') {
    if (relState(r) === 'Rival') reply = 'Team with you? Beat me first.';
    else if (r.affinity >= 10) {
      invite = makeInvite(q, s, bot, 'scrim', { format: parsed.ents.format || 'duo' });
      reply = invite ? `Sure! I sent you a ${invite.format} scrim invite for day ${invite.forDay}.` : 'We already have a scrim lined up.';
    } else reply = 'Let\'s chat a bit more first, then we can scrim.';
  } else reply = fill(T[parsed.intent][bot.personality], s, q, botId);
  if (parsed.facts.length && parsed.intent === 'chat') reply = `Got it, I'll remember that (${parsed.facts.map((f) => f.value).join(', ')}).`;
  const typingMs = Math.min(2400, 500 + reply.length * 18);
  addMsg(q, botId, { id: `b${hashSeed(`${botId}|${key}|r`) >>> 0}`, from: botId, text: reply, day: s.day, status: 'read', typingMs, intent: parsed.intent, seq: n + 1 });
  t.unread = 0;
  return { state: s, intent: parsed.intent, entities: parsed.ents, facts: parsed.facts, invite, typingMs };
}
export function markRead(state, { botId }) {
  if (!botById(botId)) return { error: 'No such account' };
  const t = state.social && state.social.threads && state.social.threads[botId];
  if (!t || (!t.unread && !t.msgs.some((m) => m.from !== 'me' && m.status !== 'read'))) return { state, repeat: true };
  const s = withSocial(state); const tt = thread(s.social, botId);
  tt.unread = 0; for (const m of tt.msgs) if (m.from !== 'me') m.status = 'read';
  return { state: s };
}
export function markFeedSeen(state) {
  const s = withSocial(state); s.social.feedSeen = s.social.posts.length; return { state: s };
}
export function setBlocked(state, { botId, blocked }) {
  if (!botById(botId)) return { error: 'No such account' };
  const s = withSocial(state); const q = s.social;
  q.blocked = q.blocked.filter((x) => x !== botId);
  if (blocked) {
    q.blocked.push(botId);
    for (const i of q.invites) if (i.botId === botId && i.status === 'pending') i.status = 'declined';
    thread(q, botId).unread = 0;
  }
  return { state: s };
}
export function report(state, { botId, reason, key }) {
  if (!botById(botId)) return { error: 'No such account' };
  if (!REPORT_REASONS.includes(reason)) return { error: 'Pick a reason' };
  if (!key) return { error: 'Missing report key' };
  if ((state.social && state.social.reports || []).some((r) => r.key === key)) return { state, repeat: true };
  const s = withSocial(state); const q = s.social;
  q.reports.push({ key, botId, reason, day: s.day, season: s.season });
  if (q.reports.length > 50) q.reports.splice(0, q.reports.length - 50);
  if (!q.blocked.includes(botId)) q.blocked.push(botId);
  thread(q, botId).unread = 0;
  return { state: s };
}
export function setPrefs(state, prefs = {}) {
  const s = withSocial(state); const p = s.social.prefs;
  if (prefs.botFrequency != null) { if (!(prefs.botFrequency in FREQ)) return { error: 'Unknown frequency' }; p.botFrequency = prefs.botFrequency; }
  if (prefs.dm != null) { if (!['all', 'friends', 'none'].includes(prefs.dm)) return { error: 'Unknown DM setting' }; p.dm = prefs.dm; }
  if (prefs.feed != null) p.feed = !!prefs.feed;
  if (prefs.mute != null) { const id = String(prefs.mute); if (!botById(id)) return { error: 'No such account' }; p.muted = p.muted.includes(id) ? p.muted.filter((x) => x !== id) : [...p.muted, id]; }
  return { state: s };
}

// ---------- invitations ----------
// kinds: trio / team (relay a real Build B squad request), scrim (bot), org (org interest, kept for Build C),
// tournament (register for a real calendar event). Accepting returns a `link` the service carries out.
function makeInvite(q, s, bot, kind, extra = {}) {
  if (kind === 'scrim' && q.invites.some((i) => i.botId === bot.id && i.kind === 'scrim' && ['pending', 'accepted', 'scheduled'].includes(i.status))) return null;
  const id = extra.id || `si:${kind}:${bot.id}:${s.season}:${s.day}`;
  if (q.invites.some((i) => i.id === id)) return null;
  const inv = { id, kind, botId: bot.id, day: s.day, season: s.season, expires: s.day + 5, status: 'pending', forDay: s.day + 2, format: 'duo', ...extra };
  q.invites.push(inv);
  if (q.invites.length > 40) q.invites.splice(0, q.invites.length - 40);
  return inv;
}
export function respondSocialInvite(state, { inviteId, accept }) {
  const inv = ((state.social && state.social.invites) || []).find((i) => i.id === inviteId);
  if (!inv) return { error: 'That invitation is gone' };
  if (inv.status !== 'pending') return { error: `That invitation was already ${inv.status}` };
  if (state.day > inv.expires) return { error: 'That invitation has expired' };
  const s = withSocial(state); const q = s.social; const i = q.invites.find((x) => x.id === inviteId);
  i.status = accept ? 'accepted' : 'declined';
  let link = null;
  if (i.kind === 'trio' || i.kind === 'team') link = { type: 'squad', inviteId: i.squadInviteId, accept: !!accept };
  else if (accept && i.kind === 'tournament') link = { type: 'register', eventId: i.eventId };
  else if (accept && i.kind === 'org') q.orgInterest = { botId: i.botId, day: s.day, season: s.season, note: 'Kept for the Club build (Build C).' };
  if (accept && i.kind === 'scrim') i.status = 'scheduled';
  bump(q, i.botId, accept ? 4 : -1, s.day);
  addMsg(q, i.botId, { id: `ack:${i.id}`, from: i.botId, text: accept ? ackText(i) : 'No worries, maybe next time.', day: s.day, status: 'read' });
  return { state: s, invite: i, link };
}
function ackText(i) {
  if (i.kind === 'scrim') return `Locked in: ${i.format} scrim on day ${i.forDay}.`;
  if (i.kind === 'tournament') return 'Nice, see you there.';
  if (i.kind === 'org') return 'Noted. I\'ll pass it on when clubs open.';
  return 'Great, the squad request is answered. Check your Squad.';
}

// ---------- sync: real events -> bot messages (deterministic, frequency-controlled) ----------
const dmAllowed = (q, botId) => {
  if (q.blocked.includes(botId) || q.prefs.muted.includes(botId) || q.prefs.dm === 'none') return false;
  if (q.prefs.dm === 'friends') return ['Friend', 'Teammate', 'Trusted Teammate'].includes(relState(q.rel[botId]));
  return true;
};
export function syncSocial(state) {
  if (!state || !state.player) return state;
  const s0 = state.social;
  const res = (state.results || []);
  // cheap no-op check first (runs on every view)
  const stamp = `${state.season}|${state.day}|${res.length}|${((state.squad && state.squad.invites) || []).map((i) => i.id).join(',')}|${(s0 && s0.prefs && s0.prefs.botFrequency) || ''}`;
  if (s0 && s0.stamp === stamp) return state;
  const s = withSocial(state); const q = s.social; q.stamp = stamp;
  const cap = FREQ[q.prefs.botFrequency] ?? 2;
  const today = `${s.season}:${s.day}`;
  let used = Number(q.botDays[today]) || 0;
  const keysBd = Object.keys(q.botDays); if (keysBd.length > 10) for (const k of keysBd.slice(0, keysBd.length - 10)) delete q.botDays[k];
  const canStart = (botId) => {
    if (used >= cap || !dmAllowed(q, botId)) return false;
    const t = q.threads[botId];
    return !(t && t.lastBotDay != null && t.lastBotSeason === s.season && s.day - t.lastBotDay < BOT_COOLDOWN);
  };
  const start = (botId, id, text, extra = {}) => {
    if (!addMsg(q, botId, { id, from: botId, text, day: s.day, status: 'delivered', ...extra })) return false;
    const t = thread(q, botId); t.unread++; t.lastBotDay = s.day; t.lastBotSeason = s.season; used++; return true;
  };
  // 1) career placement posts + one reaction DM per new result
  for (const r of res) {
    if (!r || !r.id || q.posts.some((p) => p.resultId === r.id)) continue;
    q.posts.push(placementPost(s, r));
  }
  if (q.posts.length > POST_KEEP) q.posts.splice(0, q.posts.length - POST_KEEP);
  const fresh = res.filter((r) => r && r.id && !q.reacted[r.id]).sort((a, b) => (a.season - b.season) || (a.day - b.day));
  for (const r of fresh) {
    q.reacted[r.id] = true;
    const pct = r.teams ? r.rank / r.teams : 1;
    const want = r.rank === 1 ? ['hype', 'rival'] : pct <= 0.25 ? ['rival', 'hype'] : ['analyst', 'mentor'];
    const bot = BOTS.filter((b) => want.includes(b.personality)).find((b) => canStart(b.id));
    for (const b of BOTS) remember(q, b.id, 'last_result', `${ord(r.rank)} at the ${clean(r.name)}`, r.day);
    if (!bot) continue;
    const line = `${ord(r.rank)} of ${r.teams || '?'} at the ${clean(r.name)}`;
    const text = { hype: `${line}!! Huge.`, rival: r.rank === 1 ? `${line}. Okay, respect.` : `${line}. Cute. I'm coming for that spot.`, analyst: `${line}, ${r.points || 0} pts. Want a breakdown?`, mentor: `${line}. Every event teaches something. Ask me for tips.`, chill: `${line}, nice` }[bot.personality];
    start(bot.id, `react:${r.id}`, text, { event: r.id });
    if (bot.personality === 'rival' && pct <= 0.25) rel(q, bot.id).rival = true;
    bump(q, bot.id, 1, s.day);
  }
  const reacted = Object.keys(q.reacted); if (reacted.length > 300) for (const k of reacted.slice(0, reacted.length - 300)) delete q.reacted[k];
  // 2) real Build B squad requests are relayed as trio/team invitations (always listed; DM only if allowed)
  const scout = BOTS.find((b) => b.personality === 'mentor');
  const live = new Set(((s.squad && s.squad.invites) || []).map((i) => i.id));
  for (const inv of (s.squad && s.squad.invites) || []) {
    const id = `si:squad:${inv.id}`;
    if (q.invites.some((i) => i.id === id)) continue;
    makeInvite(q, s, scout, inv.format === 'trios' || inv.format === 'trio' ? 'trio' : 'team', { id, squadInviteId: inv.id, proHandle: inv.handle, expires: inv.expires, format: inv.format || 'duo' });
    if (canStart(scout.id)) start(scout.id, `relay:${inv.id}`, `Heads up: ${clean(inv.handle)} sent you a squad request (career invite). It's in your invitations.`);
  }
  for (const i of q.invites) {
    if (i.squadInviteId && i.status === 'pending' && !live.has(i.squadInviteId)) i.status = 'expired';
    else if (i.status === 'pending' && s.day > i.expires && (i.season || s.season) === s.season) i.status = 'expired';
    else if (i.status === 'pending' && (i.season || s.season) < s.season) i.status = 'expired';
  }
  // 3) scrims that were accepted and whose day has passed count as played (drives Teammate states)
  for (const i of q.invites) {
    if (i.kind !== 'scrim' || i.status !== 'scheduled') continue;
    if (i.season < s.season || s.day >= i.forDay) { i.status = 'played'; rel(q, i.botId).scrims++; bump(q, i.botId, 6, s.day); }
  }
  // 4) tournament invitation for the next open calendar event (once per event, friendly bots only)
  const ev = (s.calendar || []).filter((e) => !e.registered && e.status !== 'done' && e.day > s.day && e.day - s.day <= 3).sort((a, b) => a.day - b.day)[0];
  if (ev) {
    const bot = BOTS.find((b) => relState(q.rel[b.id]) !== 'Rival' && (q.rel[b.id] || {}).affinity >= 10 && canStart(b.id));
    const id = `si:tour:${s.season}:${ev.id}`;
    if (bot && !q.invites.some((i) => i.id === id)) {
      makeInvite(q, s, bot, 'tournament', { id, eventId: ev.id, eventName: ev.name, forDay: ev.day, expires: ev.day - 1 });
      start(bot.id, `tour:${s.season}:${ev.id}`, `The ${clean(ev.name)} is on day ${ev.day}. Want to enter? Invitation sent.`);
    }
  }
  // 5) org interest: once per season after a top-3 finish
  const top = res.find((r) => r.season === s.season && r.rank <= 3);
  if (top && !q.invites.some((i) => i.kind === 'org' && i.season === s.season) && canStart(scout.id)) {
    makeInvite(q, s, scout, 'org', { id: `si:org:${s.season}`, expires: s.day + 10 });
    start(scout.id, `org:${s.season}`, `After your ${ord(top.rank)} at the ${clean(top.name)}, a club scout asked about you. Interested?`);
  }
  // 6) friendly check-ins (Friends and up, every 5 days)
  for (const b of BOTS) {
    const r = q.rel[b.id]; if (!r || r.affinity < 35) continue;
    const t = q.threads[b.id];
    if (t && t.lastBotDay != null && t.lastBotSeason === s.season && s.day - t.lastBotDay < 5) continue;
    if (canStart(b.id)) start(b.id, `hi:${s.season}:${s.day}`, fill(T.greet[b.personality], s, q, b.id));
  }
  for (const b of BOTS) if (q.rel[b.id]) { const st = relState(q.rel[b.id]); if (st !== q.rel[b.id].state) { q.rel[b.id].state = st; q.rel[b.id].since = s.day; } }
  q.botDays[today] = used;
  return s;
}

// ---------- read helpers for the UI ----------
export function unreadCount(state) {
  const q = state && state.social; if (!q) return 0;
  let n = 0;
  for (const [id, t] of Object.entries(q.threads || {})) {
    if ((q.blocked || []).includes(id) || ((q.prefs && q.prefs.muted) || []).includes(id)) continue;
    n += t.unread || 0;
  }
  return n;
}
export function pendingInvites(state) {
  const q = state && state.social; if (!q) return [];
  return (q.invites || []).filter((i) => i.status === 'pending' && !(q.blocked || []).includes(i.botId) && state.day <= i.expires);
}
export function inbox(state) {
  const q = (state && state.social) || {};
  return BOTS.map((b) => {
    const t = (q.threads || {})[b.id] || { msgs: [], unread: 0 };
    const last = t.msgs[t.msgs.length - 1] || null;
    return { bot: b, unread: t.unread || 0, last, state: relState((q.rel || {})[b.id]), blocked: (q.blocked || []).includes(b.id), muted: ((q.prefs && q.prefs.muted) || []).includes(b.id) };
  }).sort((a, b) => (b.unread - a.unread) || ((b.last ? b.last.day : -1) - (a.last ? a.last.day : -1)) || a.bot.name.localeCompare(b.bot.name));
}
export const memoryOf = (state, botId) => (((state && state.social && state.social.memory) || {})[botId] || []).slice();

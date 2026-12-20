// Career Social + DMs (Build E). Everything here stays inside DropZone: nothing is ever posted outside the game.
// The feed shows the player's own placement posts (made from their real simulated results) and recap posts built
// only from real rows in data/tournaments.json. Every bot account is fictional and labelled "Simulated"; real pros
// appear only as names in real results, never with made-up quotes. DMs use a rule engine (engine/social.js), no
// LLM. The composer is a custom ARIA textbox (no form tags). Feeds are paged so weak cloud browsers stay quick.
import { h } from '../components/dom.js';
import { Card, Badge, Button, ConfirmButton, EmptyState, toast } from '../components/ui.js';
import {
  PLATFORMS, PAGE_SIZE, MAX_TEXT, SIM_LABEL, SIM_NOTE, REPORT_REASONS, FREQ,
  botById, feedPage, inbox, pendingInvites, unreadCount, memoryOf, relState,
} from '../engine/social.js';

let seq = 0;
export function socialKey(prefix = 'so') { seq += 1; return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }

export function newSocialUi() { return { open: null, platform: 'pulse', pages: {}, thread: null, draft: {}, typing: null, reportFor: null }; }

const simBadge = () => h('span.badge.badge-sim.soc-sim', { title: SIM_NOTE }, SIM_LABEL);
const FREQ_LABEL = { off: 'Off', low: 'Low', normal: 'Normal' };
const DM_LABEL = { all: 'Everyone', friends: 'Friends only', none: 'Nobody' };
const INVITE_LABEL = { trio: 'Trio squad request', team: 'Squad request', scrim: 'Scrim', org: 'Club interest', tournament: 'Tournament entry' };
const STATUS_LABEL = { sent: 'Sent', delivered: 'Delivered', read: 'Read' };

// Small summaries for the hub sidebar.
export function socialSummary(s) {
  const q = (s && s.social) || {};
  const posts = (q.posts || []).slice().sort((a, b) => (b.season - a.season) || (b.day - a.day)).slice(0, 2);
  return { posts, unread: unreadCount(s), invites: pendingInvites(s).length };
}

// ctx: { s, view, api, id, busy, act, extras: { history }, ui, redraw }
export function SocialPanel(ctx) {
  const { s, ui } = ctx;
  const call = (body, done) => ctx.act(async () => {
    const r = await ctx.api.careerSocial(ctx.id, { ...body, version: ctx.view.version });
    if (r && r.repeat) toast('Already done.'); else if (done) toast(done);
    return r;
  });
  const view = ui.open === 'messages' ? 'messages' : 'feed';
  const close = () => { ui.open = null; ui.thread = null; ctx.redraw(); };
  return h('section.soc.dzh-panel', { 'aria-label': 'Social and messages' },
    h('div.soc-head',
      h('div.soc-switch', { role: 'tablist', 'aria-label': 'Social or messages' },
        [['feed', 'Feed'], ['messages', `Messages${unreadCount(s) ? ` (${unreadCount(s)})` : ''}`]].map(([k, l]) => h('button.soc-tab', {
          type: 'button', role: 'tab', 'aria-selected': view === k ? 'true' : 'false', tabindex: view === k ? '0' : '-1',
          on: { click: () => { if (ui.open !== k) { ui.open = k; ctx.redraw(); } } },
        }, l))),
      Button('Close', close, 'ghost')),
    h('p.how.soc-note', 'In-game only. Nothing here is posted outside DropZone. Bot accounts are fictional and marked ', simBadge(), '.'),
    view === 'feed' ? feed() : messages());

  // ---------- Feed ----------
  function feed() {
    const plat = PLATFORMS.some((p) => p.id === ui.platform) ? ui.platform : 'pulse';
    const loaded = ui.pages[plat] || 1;
    const hist = ctx.extras && ctx.extras.history;
    const tours = Array.isArray(hist) ? hist : [];
    const items = []; let pg = null;
    for (let i = 0; i < loaded; i++) { pg = feedPage(s, tours, { platform: plat, page: i, pageSize: PAGE_SIZE }); if (pg.page !== i) break; items.push(...pg.items); }
    const left = pg ? pg.total - items.length : 0;
    return h('div.soc-feed.stack',
      h('div.soc-plats', { role: 'tablist', 'aria-label': 'Platforms' }, PLATFORMS.map((p) => h('button.soc-plat', {
        type: 'button', role: 'tab', class: `plat-${p.id}`, 'aria-selected': p.id === plat ? 'true' : 'false', tabindex: p.id === plat ? '0' : '-1',
        on: { click: () => { if (ui.platform !== p.id) { ui.platform = p.id; ctx.redraw(); } } },
      }, h('b', p.label), h('span.how', p.style)))),
      hist == null ? h('p.how', 'Loading the tournament archive…') : null,
      items.length ? h('ol.soc-list', { class: `plat-${plat}` }, items.map(postCard))
        : EmptyState({ title: 'Nothing here yet', body: 'Play an event and your placement post shows up here. Archive recaps come from real tournament results.' }),
      left > 0 ? h('div.btn-row', Button(`Show more (${left} left)`, () => { ui.pages[plat] = loaded + 1; ctx.redraw(); }, 'ghost')) : null);
  }
  function postCard(it) {
    if (it.kind === 'career') {
      return h('li.soc-post.soc-mine',
        h('div.soc-by', h('b', s.player.nickname || 'You'), h('span.how', ` · day ${it.day + 1}`), ' ', Badge('neutral', 'Your post · in-game')),
        h('p.soc-text', it.text),
        stats(it.stats),
        (it.replies || []).map((r) => { const b = botById(r.botId); return b ? h('div.soc-reply', h('b', b.name), ' ', simBadge(), h('span.how', ` ${b.handle}`), h('p', r.text)) : null; }));
    }
    const b = botById(it.botId) || { name: 'Recap bot', handle: '' };
    return h('li.soc-post',
      h('div.soc-by', h('b', b.name), h('span.how', ` ${b.handle}`), ' ', simBadge()),
      h('p.soc-title', it.title),
      h('ul.plain.soc-lines', it.lines.map((l) => h('li', l))),
      h('p.how.soc-src', [`Real result (${it.date || it.year})`, it.verified && it.verified !== 'unverified' ? 'verified' : 'unverified', it.prize || null].filter(Boolean).join(' · '),
        it.mentionsRealPros ? '. Names are from the official results; no quotes are made up.' : ''),
      stats(it.stats));
  }
  function stats(st) {
    if (!st) return null;
    return h('p.how.soc-stats', `${st.likes} likes · ${st.shares} shares · ${st.replies} replies (simulated)`);
  }

  // ---------- Messages ----------
  function messages() {
    if (ui.thread && botById(ui.thread)) return thread(ui.thread);
    const q = s.social || {}; const prefs = q.prefs || {};
    const inv = pendingInvites(s);
    const rows = inbox(s);
    return h('div.soc-msgs.stack',
      inv.length ? Card({ title: 'Invitations', kicker: `${inv.length} waiting` }, h('ul.plain.soc-invites', inv.map(inviteRow))) : null,
      h('ul.plain.soc-inbox', { 'aria-label': 'Inbox' }, rows.map((r) => h('li',
        h('button.soc-row', { type: 'button', 'aria-label': `${r.bot.name}${r.unread ? `, ${r.unread} unread` : ''}`, on: { click: () => openThread(r.bot.id, r.unread) } },
          h('span.soc-row-top', h('b', r.bot.name), ' ', simBadge(), h('span.how', ` ${r.state}`), r.blocked ? h('span.how', ' · blocked') : r.muted ? h('span.how', ' · muted') : null,
            r.unread ? h('span.hub-dot', String(r.unread)) : null),
          h('span.how.soc-row-last', r.last ? `${r.last.from === 'me' ? 'You: ' : ''}${r.last.text}` : r.bot.role))))),
      Card({ title: 'Notifications' },
        h('p.how', 'How often bots start a chat with you'),
        choice('Bot messages', Object.keys(FREQ), prefs.botFrequency || 'normal', FREQ_LABEL, (v) => call({ action: 'prefs', prefs: { botFrequency: v } }, 'Saved')),
        h('p.how', 'Who can message you first'),
        choice('Direct messages from', ['all', 'friends', 'none'], prefs.dm || 'all', DM_LABEL, (v) => call({ action: 'prefs', prefs: { dm: v } }, 'Saved'))));
  }
  function choice(label, keys, cur, names, pick) {
    return h('div.soc-choice', { role: 'group', 'aria-label': label }, keys.map((k) => h('button.btn', {
      type: 'button', class: k === cur ? 'btn-secondary' : 'btn-ghost', 'aria-pressed': k === cur ? 'true' : 'false', disabled: ctx.busy || null,
      on: { click: () => { if (k !== cur) pick(k); } },
    }, names[k] || k)));
  }
  function inviteRow(i) {
    const b = botById(i.botId) || { name: 'Unknown' };
    const what = i.kind === 'tournament' ? `${i.eventName || 'Event'} on day ${i.forDay + 1}`
      : i.kind === 'scrim' ? `${i.format} scrim on day ${i.forDay + 1}`
        : i.kind === 'org' ? 'A club scout asked about you (clubs open in a later build)'
          : `From ${i.proHandle || 'a pro'} (career invite)`;
    return h('li.soc-invite', h('b', INVITE_LABEL[i.kind] || i.kind), h('span.how', ` · via ${b.name} · until day ${i.expires + 1}`), h('p', what),
      h('div.btn-row',
        Button('Accept', () => call({ action: 'invite', inviteId: i.id, accept: true }, 'Accepted'), 'primary', { disabled: ctx.busy || null }),
        Button('Decline', () => call({ action: 'invite', inviteId: i.id, accept: false }, 'Declined'), 'ghost', { disabled: ctx.busy || null })));
  }
  function openThread(botId, unread) {
    ui.thread = botId; ui.reportFor = null;
    if (unread) call({ action: 'read', botId }); else ctx.redraw();
  }
  function thread(botId) {
    const b = botById(botId); const q = s.social || {};
    const t = (q.threads || {})[botId] || { msgs: [] };
    const blocked = (q.blocked || []).includes(botId);
    const muted = ((q.prefs && q.prefs.muted) || []).includes(botId);
    const typing = ui.typing && ui.typing.botId === botId && Date.now() < ui.typing.until ? ui.typing : null;
    const msgs = t.msgs.filter((m) => !(typing && m.id === typing.msgId));
    const mem = memoryOf(s, botId);
    const lastMine = [...msgs].reverse().find((m) => m.from === 'me');
    return h('div.soc-thread.stack',
      h('div.soc-thread-head',
        Button('Back', () => { ui.thread = null; ctx.redraw(); }, 'ghost'),
        h('div', h('b', b.name), ' ', simBadge(), h('p.how', `${b.handle} · ${b.role} · ${relState((q.rel || {})[botId])}`))),
      h('ol.soc-bubbles', { 'aria-live': 'polite', 'aria-label': `Chat with ${b.name}` },
        msgs.length ? msgs.map((m) => h('li.soc-bubble', { class: m.from === 'me' ? 'me' : 'them' }, h('p', m.text),
          m.from === 'me' && m === lastMine ? h('span.how.soc-status', STATUS_LABEL[m.status] || m.status) : null))
          : h('li.how', 'No messages yet. Say hi.'),
        typing ? h('li.soc-bubble.them.soc-typing', { 'aria-label': `${b.name} is typing` }, h('span.soc-dots', '• • •')) : null),
      blocked ? h('p.how', 'You blocked this account. Unblock to chat again.') : composer(botId),
      mem.length ? Card({ title: 'Remembers', kicker: 'From your chats and results' }, h('ul.plain.notes', mem.map((m) => h('li', h('b', m.label), ` ${m.value}`)))) : null,
      h('div.btn-row',
        Button(muted ? 'Unmute' : 'Mute', () => call({ action: 'prefs', prefs: { mute: botId } }, muted ? 'Unmuted' : 'Muted'), 'ghost', { disabled: ctx.busy || null }),
        blocked ? Button('Unblock', () => call({ action: 'unblock', botId }, 'Unblocked'), 'ghost', { disabled: ctx.busy || null })
          : ConfirmButton('Block', () => call({ action: 'block', botId }, 'Blocked')),
        Button('Report', () => { ui.reportFor = ui.reportFor === botId ? null : botId; ctx.redraw(); }, 'ghost')),
      ui.reportFor === botId ? h('div.soc-choice', { role: 'group', 'aria-label': 'Report reason' },
        REPORT_REASONS.map((r) => Button(r[0].toUpperCase() + r.slice(1), () => { ui.reportFor = null; call({ action: 'report', botId, reason: r, key: socialKey('rp') }, 'Reported. Thanks.'); }, 'ghost'))) : null);
  }
  function composer(botId) {
    const box = h('div.input.soc-input', {
      role: 'textbox', contenteditable: 'true', 'aria-multiline': 'false', 'aria-label': 'Message', 'data-placeholder': 'Message…', tabindex: '0',
      on: {
        input: (e) => { ui.draft[botId] = String((e.target && e.target.textContent) || '').slice(0, MAX_TEXT * 2); },
        keydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault && e.preventDefault(); send(); } },
      },
    }, ui.draft[botId] || '');
    const send = () => {
      const text = String(ui.draft[botId] || '').trim();
      if (!text) { toast('Type a message first.'); return; }
      if (text.length > MAX_TEXT) { toast(`Keep it under ${MAX_TEXT} characters.`); return; }
      ctx.act(async () => {
        const r = await ctx.api.careerSocial(ctx.id, { action: 'send', botId, text, key: socialKey('dm'), version: ctx.view.version });
        ui.draft[botId] = '';
        const t = r && r.state && r.state.social && r.state.social.threads && r.state.social.threads[botId];
        const last = t && t.msgs[t.msgs.length - 1];
        if (r && r.typingMs && last && last.from === botId) {
          ui.typing = { botId, msgId: last.id, until: Date.now() + r.typingMs };
          setTimeout(() => { if (ui.typing && ui.typing.msgId === last.id) { ui.typing = null; ctx.redraw(); } }, r.typingMs + 20);
        }
        return r;
      });
    };
    return h('div.soc-compose', box,
      Button('Send', send, 'primary', { disabled: ctx.busy || null, 'aria-label': 'Send message' }),
      h('span.how.soc-count', `Up to ${MAX_TEXT} characters`));
  }
}

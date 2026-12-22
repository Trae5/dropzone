// Co-op & Vs (Build S): make or join a lobby by code, then share career cards with friends.
// No server: codes carry the shared start and career snapshots; nothing syncs live.
import { h, clear } from '../components/dom.js';
import { Card, Badge, Button, LinkButton, PageHead, TextField, ChoiceField, EmptyState, ErrorState, ConfirmButton, Table, toast, fmtMoney } from '../components/ui.js';
import { Page } from '../components/layout.js';
import { appRepo } from '../data/saves.js';
import { YEAR_RANGE } from '../engine/eras.js';
import { COOP_MODES, makeLobby, readLobby, makeCard, readCard, standings } from '../engine/coop.js';
import { effectiveOVR } from '../engine/match.js';
import { dayLabel } from '../engine/career.js';

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch { toast('Copy did not work here. Select the code and copy it.'); }
}
const codeBox = (code, label) => h('div.coop-code', h('code.coop-code-text', { 'aria-label': label }, code), Button('Copy', () => copy(code), 'secondary'));
const joinHref = (code) => '#/career/new?lobby=' + encodeURIComponent(code);

export async function CoopPage({ api }) {
  const body = h('div.coop-body');
  const root = Page({ layout: 'tool', section: 'play', active: '#/coop', cls: 'coop' }, body);
  let repo, careers = [];
  try {
    repo = await appRepo();
    const list = await api.listCareers();
    careers = (await Promise.all((list || []).map((c) => api.getCareer(c.id).catch(() => null)))).filter((v) => v && v.state && v.state.coop);
  } catch (e) {
    body.appendChild(ErrorState({ title: 'Could not open Co-op', body: e.message, onRetry: () => { location.hash = '#/coop?r=' + Date.now(); } }));
    return root;
  }
  const yearNow = Math.min(YEAR_RANGE[1], new Date().getFullYear());
  const ui = { mode: 'duo', year: yearNow, host: '', made: null, join: '', joined: null, joinErr: '', card: {}, cardErr: {} };
  const boards = {};
  async function loadBoard(seed) {
    if (boards[seed]) return boards[seed];
    let v = null; try { v = await repo.get('settings', `coop-board-${seed}`); } catch { v = null; }
    boards[seed] = v && Array.isArray(v.cards) ? v.cards : [];
    return boards[seed];
  }
  async function saveBoard(seed) { try { await repo.put('settings', `coop-board-${seed}`, { cards: boards[seed] }); } catch { toast('Could not save the board on this device.'); } }
  for (const c of careers) await loadBoard(c.state.coop.seed);

  function createCard() {
    const m = COOP_MODES[ui.mode];
    return Card({ title: 'Start a lobby', kicker: 'Same start for everyone' },
      ChoiceField({ label: 'Lobby type', options: Object.entries(COOP_MODES).map(([value, x]) => ({ value, label: x.label })), value: ui.mode, onChange: (v) => { ui.mode = v; ui.made = null; draw(); } }),
      h('p.how', m.blurb),
      ChoiceField({ label: 'Starting year', select: true, options: Array.from({ length: YEAR_RANGE[1] - YEAR_RANGE[0] + 1 }, (_, i) => YEAR_RANGE[0] + i).map((y) => ({ value: String(y), label: String(y) })), value: String(ui.year), onChange: (v) => { ui.year = Number(v); ui.made = null; } }),
      TextField({ label: 'Your name (optional, shown to friends)', value: ui.host, maxLength: 24, onInput: (v) => { ui.host = v; } }),
      h('div.btn-row', Button('Make lobby code', () => { try { ui.made = makeLobby({ mode: ui.mode, year: ui.year, host: ui.host }); draw(); } catch (e) { toast(e.message); } })),
      ui.made ? h('div.stack',
        h('p.how', 'Send this code to your friends. Everyone (you too) creates a career from it.'),
        codeBox(ui.made, 'Lobby code'),
        h('div.btn-row', LinkButton('Create my career in this lobby', joinHref(ui.made), 'primary'))) : null);
  }
  function joinCard() {
    const lb = ui.joined;
    return Card({ title: 'Join with a code', kicker: 'Paste a friend’s lobby code' },
      TextField({ label: 'Lobby code', value: ui.join, maxLength: 600, placeholder: 'DZL-…', onInput: (v) => { ui.join = v; } }),
      h('div.btn-row', Button('Check code', () => { ui.joined = readLobby(ui.join); ui.joinErr = ui.joined ? '' : 'That code is not valid. Ask your friend to copy it again.'; draw(); }, 'secondary')),
      ui.joinErr ? h('p.field-err', { role: 'alert' }, ui.joinErr) : null,
      lb ? h('div.stack',
        h('p', h('b', lb.label), ` · starts in ${lb.year}`, lb.host ? ` · from ${lb.host}` : ''),
        h('div.btn-row', LinkButton('Create my career in this lobby', joinHref(lb.code), 'primary'))) : null);
  }
  function careerRow(c) {
    const s = c.state; const lb = s.coop; const m = COOP_MODES[lb.mode] || COOP_MODES.versus;
    const ovr = Math.round(effectiveOVR(s.player) * 10) / 10;
    const myCard = makeCard(s, ovr);
    const friends = ((s.squad && s.squad.members) || []).filter((x) => x.friend);
    const cards = (boards[lb.seed] || []).map(readCard).filter(Boolean).filter((x) => x.lobbySeed === lb.seed && x.nickname.toLowerCase() !== s.player.nickname.toLowerCase());
    const me = readCard(myCard);
    const rows = standings([{ ...me, me: true }, ...cards]);
    const addFriend = async () => {
      const code = (ui.card[c.id] || '').trim(); if (!code) { toast('Paste a card code first.'); return; }
      try { const r = await api.careerSquad(c.id, { action: 'friend', card: code, version: c.version }); Object.assign(c, r); ui.card[c.id] = ''; ui.cardErr[c.id] = ''; toast('Friend added to your squad.'); }
      catch (e) { ui.cardErr[c.id] = e.message; }
      draw();
    };
    const addToBoard = async () => {
      const code = (ui.card[c.id] || '').trim(); const card = readCard(code);
      if (!card) { ui.cardErr[c.id] = 'That card code is not valid.'; draw(); return; }
      if (card.lobbySeed !== lb.seed) { ui.cardErr[c.id] = 'That card is from a different lobby.'; draw(); return; }
      if (card.nickname.toLowerCase() === s.player.nickname.toLowerCase()) { ui.cardErr[c.id] = 'That is your own card.'; draw(); return; }
      const list = (boards[lb.seed] || []).filter((x) => { const r = readCard(x); return r && r.nickname.toLowerCase() !== card.nickname.toLowerCase(); });
      list.push(card.code); boards[lb.seed] = list.slice(-8); await saveBoard(lb.seed);
      ui.card[c.id] = ''; ui.cardErr[c.id] = ''; toast(`${card.nickname} is on the board.`); draw();
    };
    const removeFromBoard = async (nick) => { boards[lb.seed] = (boards[lb.seed] || []).filter((x) => { const r = readCard(x); return r && r.nickname !== nick; }); await saveBoard(lb.seed); draw(); };
    return Card({ title: s.player.nickname, kicker: `${m.label} · started ${s.year}`, action: LinkButton('Open career', '#/career/' + c.id, 'ghost') },
      h('p.how', `Now ${dayLabel(s)} · Division ${s.player.division} · OVR ${ovr}`),
      h('p.kicker', 'Lobby code (invite more friends)'), codeBox(lb.code, 'Lobby code'),
      h('p.kicker', 'Your card (send it after you play, so friends see your progress)'), codeBox(myCard, 'Your card code'),
      m.coop ? h('div.stack',
        h('p.kicker', `Teammates from this lobby (${friends.length} of ${lb.size - 1})`),
        friends.length ? h('ul.ev-list', friends.map((f) => h('li.ev', h('div', h('b', f.handle), h('p.how', [f.region, `OVR ${f.ovr}`].filter(Boolean).join(' · '))), Badge('friend', 'Friend'))))
          : h('p.nodata', 'No friends added yet. Team events fill empty slots with unnamed teammates.'),
        h('p.how', 'Paste a friend’s newer card again to update their OVR. Remove a friend from the Squad card in your career.')) : null,
      TextField({ label: m.coop ? 'Friend’s card code' : 'Friend’s card code (for the board)', value: ui.card[c.id] || '', maxLength: 600, placeholder: 'DZC-…', onInput: (v) => { ui.card[c.id] = v; } }),
      ui.cardErr[c.id] ? h('p.field-err', { role: 'alert' }, ui.cardErr[c.id]) : null,
      h('div.btn-row', m.coop ? Button('Add as teammate', addFriend, 'secondary') : null, Button('Put on the board', addToBoard, m.coop ? 'ghost' : 'secondary')),
      h('p.kicker', 'Lobby board (this device)'),
      Table({ columns: [
        { key: 'pos', label: '#', num: true, render: (r, i) => String(i + 1) },
        { key: 'nickname', label: 'Player', render: (r) => r.me ? h('b', r.nickname + ' (you)') : r.nickname },
        { key: 'division', label: 'Div', num: true },
        { key: 'cr', label: 'CR', num: true },
        { key: 'wins', label: 'Wins', num: true },
        { key: 'earnings', label: 'Earned', num: true, render: (r) => fmtMoney(r.earnings) },
        { key: 'day', label: 'Day', num: true, render: (r) => String(r.day + 1) },
        { key: 'x', label: '', render: (r) => r.me ? '' : ConfirmButton('Remove', () => removeFromBoard(r.nickname)) },
      ], rows, empty: 'Nobody yet.' }),
      h('p.how', 'Cards are snapshots. Ask friends for a fresh card to update the board.'));
  }
  function draw() {
    clear(body);
    body.appendChild(PageHead('Co-op & Vs', 'Play careers with friends from the same start'));
    body.appendChild(h('div.note', 'How it works: lobby and card codes carry everything. There is no live sync between devices, so friends swap fresh card codes to see each other’s progress.'));
    body.appendChild(h('div.coop-grid', createCard(), joinCard()));
    body.appendChild(h('h2.coop-h', 'Your lobby careers'));
    if (!careers.length) body.appendChild(EmptyState({ title: 'No lobby careers yet', body: 'Make or join a lobby above, then create your career from it.' }));
    else body.appendChild(h('div.stack', careers.map(careerRow)));
  }
  draw();
  return root;
}

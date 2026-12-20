// Portrait admin (scaffold). Lists every pro with their current portrait and the licensed-photo fields.
// Saving needs the server's owner/admin check, so it is honestly labelled phase 2. Edits only ever touch the
// separate portrait record, never the player record. In the preview everything is read-only text.
import { h, region, isPreview } from '../components/dom.js';
import { Card, PageHead, Button, TextField, LinkButton } from '../components/ui.js';
import { Portrait, portraitFor } from '../components/portrait.js';
import { portraitProblems } from '../data/schema.js';
import { DataState } from './common.js';
import { Page } from '../components/layout.js';

export const SAVE_LABEL = 'Coming in phase 2 (needs backend)';

const field = (label, value) => [h('dt', label), h('dd', value || '—')];

export async function AdminPortraitsPage({ api }) {
  const ds = await api.dataset();
  const head = PageHead('Portrait admin', 'Add or change a pro’s licensed photo. Owners and admins only.', LinkButton('Credits', '#/credits'));
  const rules = h('p.muted.small', 'Only https images with a recorded license or written permission can be saved. Edits write the portrait record and an audit row; they never change the player record.');
  if (!ds.players.length) return Page({ layout: 'admin', section: 'account', active: '#/admin/portraits' }, head, Card({}, rules, h('p.coming.save-soon', { 'data-save': 'disabled' }, h('span.badge.badge-soon', SAVE_LABEL))), DataState(ds.status, ds.message));

  const st = { id: ds.players[0].id };
  const editor = region(() => {
    const p = ds.players.find((x) => x.id === st.id) || ds.players[0];
    const cur = p.isDevFixture ? null : portraitFor(p.id);
    const draft = { url: cur ? cur.url : '', license: cur ? cur.license : '', author: cur ? cur.author || '' : '' };
    const msg = h('p.small', { 'aria-live': 'polite' });
    const body = isPreview()
      ? h('dl.admin-fields', field('Image URL (https)', draft.url), field('License or permission', draft.license), field('Author', draft.author))
      : h('div.admin-fields',
          TextField({ label: 'Image URL (https)', value: draft.url, maxLength: 400, onInput: (v) => { draft.url = v; } }),
          TextField({ label: 'License or permission', value: draft.license, maxLength: 120, onInput: (v) => { draft.license = v; } }),
          TextField({ label: 'Author', value: draft.author, maxLength: 120, onInput: (v) => { draft.author = v; } }),
          Button('Check fields', () => { const pr = portraitProblems(draft); msg.textContent = pr.length ? `Fix: ${pr.join('; ')}.` : 'Looks valid. Saving arrives in phase 2.'; }, 'ghost'));
    return h('div.admin-editor',
      h('div.prof-face', Portrait({ handle: p.handle, playerId: p.id, portrait: cur, size: 'lg', dev: p.isDevFixture }),
        h('p.small', cur ? `Licensed photo: ${cur.license}` : 'Initials avatar (no licensed photo yet)')),
      h('div', h('h3', p.handle), body, msg,
        h('p.coming.save-soon', { 'data-save': 'disabled' }, h('span.badge.badge-soon', SAVE_LABEL))));
  });
  editor.update();

  const rows = h('ul.admin-list', ds.players.map((p) => {
    const cur = p.isDevFixture ? null : portraitFor(p.id);
    return h('li.admin-row',
      Portrait({ handle: p.handle, playerId: p.id, portrait: cur, size: 'sm', dev: p.isDevFixture }),
      h('span', p.handle, p.isDevFixture ? ' (dev)' : ''),
      h('span.muted.small', cur ? cur.license : 'initials'),
      Button('Show', () => { st.id = p.id; editor.update(); }, 'ghost'));
  }));
  return Page({ layout: 'admin', section: 'account', active: '#/admin/portraits' }, head, Card({}, rules), Card({ title: 'Selected player' }, editor.el), Card({ title: `Players (${ds.players.length})` }, rows));
}

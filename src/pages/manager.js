import { h, region } from '../components/dom.js';
import { Card, PageHead, TextField, ColorField, Form, FormError, toast, ConfirmButton, EmptyState, Badge } from '../components/ui.js';
import { Page } from '../components/layout.js';

export const SWATCHES = ['#168BFF', '#45B5FF', '#22C55E', '#F59E0B', '#EF4444', '#A855F7', '#EC4899', '#F8FAFC'];
export function validOrg({ name, tag }) {
  if (String(name || '').trim().length < 2) return 'Give your org a name (2 to 24 characters).';
  if (String(name).trim().length > 24) return 'Keep the org name to 24 characters or fewer.';
  if (!/^[A-Za-z0-9]{2,4}$/.test(String(tag || '').trim())) return 'The tag is 2 to 4 letters or numbers.';
  return '';
}

export async function ManagerPage({ api }) {
  const st = { name: '', tag: '', color: SWATCHES[0] };
  const err = FormError();
  const preview = h('div.org-preview');
  const drawPreview = () => { preview.replaceChildren(h('span.org-badge', { style: { background: st.color } }, (st.tag || 'TAG').toUpperCase()), h('span.org-name', st.name || 'Your org')); };
  drawPreview();
  const list = region(async () => {
    const os = await api.getOrgs();
    if (!os.length) return EmptyState({ title: 'No org yet', body: 'Found one above. Orgs you create are fictional and only exist in your game.' });
    return h('div.grid-wide', os.map((o) => h('article.org-card', { style: { '--org': o.color } },
      h('div.org-preview', h('span.org-badge', { style: { background: o.color } }, o.tag.toUpperCase()), h('span.org-name', o.name)),
      h('p.muted.small', 'User-created org (fictional).'), Badge('simulated', 'Your org'),
      h('p.muted.small', 'Signing players, contracts and budgets: Career Phase B (not built yet).'),
      ConfirmButton('Delete org', async () => { await api.deleteOrg(o.id); toast('Org deleted'); list.update(); }))));
  });
  list.update();
  const form = Form({ submitLabel: 'Found org', onSubmit: async () => {
    const e = validOrg(st); err.set(e); if (e) return;
    await api.createOrg({ name: st.name.trim(), tag: st.tag.trim().toUpperCase(), color: st.color });
    toast(`${st.name.trim()} founded`); list.update();
  } },
  TextField({ label: 'Org name', maxLength: 24, placeholder: 'Your org', onInput: (v) => { st.name = v; drawPreview(); } }),
  TextField({ label: 'Tag', maxLength: 4, placeholder: '2 to 4 characters', onInput: (v) => { st.tag = v; drawPreview(); } }),
  ColorField({ label: 'Org color', value: st.color, swatches: SWATCHES, onChange: (c) => { st.color = c; drawPreview(); } }),
  preview, err.el);
  return Page({ layout: 'form', section: 'play', active: '#/manager' }, PageHead('Manager Mode', 'Found your own esports org. Real orgs aren’t playable as yours; this one is all you.'),
    Card({ title: 'New org' }, form), Card({ title: 'Your orgs' }, list.el));
}

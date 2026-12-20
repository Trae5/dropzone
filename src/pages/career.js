// Career Mode entry: list of saved careers, a resumable draft, and the way into the wizard.
import { h, clear } from '../components/dom.js';
import { Card, Badge, PageHead, LinkButton, EmptyState, ErrorState, Skeleton, fmtMoney, fmtDate } from '../components/ui.js';
import { Portrait } from '../components/portrait.js';
import { DIVISIONS } from '../engine/config.js';
import { STEPS } from '../engine/creation.js';
import { Page } from '../components/layout.js';

export function CareerCard(c) {
  const div = (DIVISIONS[c.division] && DIVISIONS[c.division].label) || `Division ${c.division}`;
  return h('article.starter',
    h('div.starter-top', Portrait({ handle: c.nickname, portrait: c.portrait || null, size: 'md' }),
      h('div', h('p.kicker', 'Career player ', Badge('simulated')), h('h3.starter-name', c.displayName || c.nickname), h('p.muted', `${c.role || 'Flex'} · ${c.region} · ${div}`))),
    h('dl.starter-stats',
      h('div', h('dt', 'OVR'), h('dd', String(c.ovr))),
      h('div', h('dt', 'Season'), h('dd', `S${c.season} D${(c.day % 56) + 1}`)),
      h('div', h('dt', 'Balance'), h('dd', fmtMoney(c.balance)))),
    c.updatedAt && h('p.muted.small', `Last played ${fmtDate(String(c.updatedAt).slice(0, 10))}.`),
    h('div.btn-row', LinkButton('Open career hub', `#/career/${c.id}`, 'primary')));
}

export async function CareerPage({ api }) {
  const root = Page({ layout: 'list', section: 'career', active: '#/career', cls: 'page-career' });
  const body = h('div');
  root.appendChild(PageHead('Career Mode', 'Create a player, train, enter events and climb the divisions. Everything in a career is simulated.',
    LinkButton('New career', '#/career/new', 'primary')));
  root.appendChild(body);

  const load = async () => {
    clear(body); body.appendChild(Skeleton({ lines: 3 }));
    let list, draft = null, kind = 'this device';
    try {
      list = await api.listCareers();
      try { draft = await api.getCareerDraft(); } catch { draft = null; }
      try { const k = await api.careerStorageKind(); kind = k === 'account' ? 'your account' : 'this device'; } catch { /* keep default */ }
    } catch (e) {
      clear(body); body.appendChild(ErrorState({ title: 'Could not load your careers', body: (e && e.message) || '', onRetry: load })); return;
    }
    clear(body);
    const careers = (list && (list.careers || list)) || [];
    if (draft && draft.data) {
      const name = draft.data.nickname || 'Unnamed player';
      body.appendChild(Card({ title: 'Unfinished player', kicker: 'Draft saved' },
        h('p', `${name} is waiting at step ${(Number(draft.step) || 0) + 1} of ${STEPS.length}: ${(STEPS[Number(draft.step) || 0] || STEPS[0]).label}.`),
        h('div.btn-row', LinkButton('Continue creating', '#/career/new', 'primary'))));
    }
    if (!careers.length) {
      body.appendChild(EmptyState({ title: 'No careers yet', body: 'Create your player in seven short steps: identity, career type, device, competitive info, playstyle, development, review.',
        action: LinkButton('Create a player', '#/career/new', 'primary') }));
    } else {
      body.appendChild(h('div.starter-grid', careers.map(CareerCard)));
    }
    body.appendChild(h('p.how', `Saved on ${kind}. Teams, contracts, sponsors and the Store come in later phases.`));
  };
  await load();
  return root;
}

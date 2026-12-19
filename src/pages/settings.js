import { h } from '../components/dom.js';
import { Card, PageHead, Toggle, ChoiceField, ConfirmButton, toast, Badge, fmtDate } from '../components/ui.js';
import { isPreview } from '../components/dom.js';
import { CONFIG } from '../data/config.js';

export function applySettings(s) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.motion = s.reducedMotion; // 'system' | 'reduce' | 'full'
  root.dataset.compact = s.compactTables ? '1' : '0';
}

export async function SettingsPage({ api, refresh }) {
  const s = await api.getSettings();
  const ds = await api.dataset();
  const save = async (patch, msg) => { Object.assign(s, patch); await api.saveSettings(s); applySettings(s); toast(msg); };
  return h('div.page', PageHead('Settings'),
    Card({ title: 'Display' },
      ChoiceField({ label: 'Motion', options: [{ value: 'system', label: 'Match my device' }, { value: 'reduce', label: 'Reduce' }, { value: 'full', label: 'Full' }], value: s.reducedMotion, onChange: (v) => save({ reducedMotion: v }, 'Motion setting saved') }),
      Toggle({ label: 'Compact tables', checked: s.compactTables, onChange: (v) => save({ compactTables: v }, v ? 'Compact tables on' : 'Compact tables off') }),
      Toggle({ label: 'Collapse sidebar on desktop', checked: s.sidebarCollapsed, onChange: async (v) => { await save({ sidebarCollapsed: v }, v ? 'Sidebar collapsed' : 'Sidebar expanded'); refresh && refresh(); } })),
    Card({ title: 'Data' },
      h('p', 'Player data: ', ds.status === 'ok' ? `loaded, ${ds.players.length} real players${ds.generatedAt ? `, as of ${fmtDate(ds.generatedAt)}` : ''}.` : ds.status === 'dev' ? 'dev fixture only (not real).' : ds.status === 'error' ? 'file present but invalid.' : 'not added yet.'),
      ds.warnings && ds.warnings.length ? h('p.muted.small', `${ds.warnings.length} unsourced facts were hidden.`) : null,
      isPreview() ? null : Toggle({ label: 'Developer: use dev fixture', hint: 'Adds 3 fake test players, clearly badged as not real. For testing only.', checked: s.useDevFixture,
        onChange: async (v) => { await save({ useDevFixture: v }, v ? 'Dev fixture on' : 'Dev fixture off'); refresh && refresh(); } }),
      h('div.form-actions', ConfirmButton('Clear my local data', async () => { await api.clearLocalData(); applySettings(await api.getSettings()); toast('Local data cleared'); refresh && refresh(); }))),
    Card({ title: 'About' }, h('p.muted.small', `DropZone ${CONFIG.APP_VERSION}. A fan-made simulator, not affiliated with or endorsed by Epic Games. Simulated results are badged `, Badge('simulated'), '; real results are badged ', Badge('historical'), '.')));
}

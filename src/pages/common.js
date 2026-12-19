import { h, isPreview } from '../components/dom.js';
import { EmptyState, ErrorState, LinkButton, Badge, fmtDate } from '../components/ui.js';
import { CONFIG } from '../data/config.js';

// Shared states for screens that depend on the real player file.
export function DataState(status, message, retry) {
  if (status === 'error') return ErrorState({ title: 'Couldn’t read the real player data', body: `The file data/players_real.json is there but didn’t pass validation (${message || 'unknown error'}). Nothing unverified is shown.`, onRetry: retry });
  return EmptyState({
    title: 'Real player data is on its way',
    body: 'DropZone only shows real pros with sourced stats. The researched file (data/players_real.json) hasn’t been added yet, so this list is empty for now.',
    action: isPreview() ? null : LinkButton('Developer: try the dev fixture', '#/settings'),
  });
}
export function DataStamp(ds) {
  if (!ds) return null;
  if (ds.status === 'ok' || ds.status === 'dev') return h('p.datastamp', ds.devFixtureOn ? Badge('dev') : null, ds.generatedAt ? ` Real data as of ${fmtDate(ds.generatedAt)}. Every fact links to its source.` : ' Every fact links to its source.');
  return null;
}
export const regionOptions = (withAll = true) => [...(withAll ? [{ value: 'ALL', label: 'Global' }] : []), ...CONFIG.REGIONS.map((r) => ({ value: r, label: r }))];

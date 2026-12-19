// Shared loading / error / empty states (P1). Loadable() shows a skeleton, then the content or an honest error.
import { h, clear, append } from './dom.js';
import { Skeleton, ErrorState, EmptyState } from './ui.js';

export const Loading = (opts = {}) => Skeleton(opts);
export const Failure = (opts = {}) => ErrorState(opts);
export const Empty = (opts = {}) => EmptyState(opts);

// load: async () => Node. Retries re-run load. Never throws into the page.
export function Loadable(load, { lines = 3, errorTitle = 'This section couldn’t load' } = {}) {
  const box = h('div.loadable', { 'aria-live': 'polite' });
  const run = async () => {
    clear(box); box.appendChild(Loading({ lines }));
    try { const node = await load(); clear(box); append(box, [node || Empty({ title: 'Nothing here yet.' })]); }
    catch (e) { clear(box); box.appendChild(Failure({ title: errorTitle, body: (e && e.message) || 'Unknown error', onRetry: run })); }
  };
  run();
  return box;
}

// DEV STAND-IN STORAGE. Phase 1 keeps careers, rosters, orgs, profile and settings in localStorage
// so the screens work with no backend. Important data moves to the real backend (server/, D1) in
// phase 3 via RemoteAdapter; nothing here is meant to be the permanent home of user data.
// Falls back to memory when localStorage is unavailable (tests, sandboxed previews).
const mem = new Map();
let ls = null;
try { if (typeof localStorage !== 'undefined') { localStorage.setItem('dz:probe', '1'); localStorage.removeItem('dz:probe'); ls = localStorage; } } catch { ls = null; }
export const store = {
  get(key, fallback) {
    try { const raw = ls ? ls.getItem('dz:' + key) : mem.get(key); return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
  },
  set(key, value) { const raw = JSON.stringify(value); if (ls) { try { ls.setItem('dz:' + key, raw); return; } catch { /* quota: fall through */ } } mem.set(key, raw); },
  remove(key) { if (ls) ls.removeItem('dz:' + key); mem.delete(key); },
  clearAll() {
    if (ls) { const keys = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith('dz:')) keys.push(k); } keys.forEach((k) => ls.removeItem(k)); }
    mem.clear();
  },
  persistent: !!ls,
};

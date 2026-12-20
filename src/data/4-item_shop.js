// Build D: Item Shop data (data/item_shop.json, built by tools/import_item_shop.py from data/item_shop.csv).
// Pure functions, no storage. Rules (Ricky): only verified rows can be bought or shown as a real rotation; nothing is
// ever made up. A row missing a source, a name, a price or dates is kept out of the shop and counted as "not verified".
import { LOCKER_SLOTS, SHOP_SECTIONS, RARITIES } from '../engine/store.js';

export const SHOP_YEARS = [2018, 2026];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9_.-]{1,60}$/;
const str = (x, n = 200) => String(x == null ? '' : x).trim().slice(0, n);
const httpsUrl = (u) => { const s = str(u, 500); return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : ''; };

// One CSV row (or JSON item) -> a clean item, or null when it can't be trusted at all.
export function normalizeShopItem(r) {
  if (!r || typeof r !== 'object') return null;
  const itemId = str(r.item_id || r.id, 60);
  const name = str(r.name, 80);
  if (!ID_RE.test(itemId) || !name) return null;
  const type = str(r.type, 20).toLowerCase();
  const rarity = str(r.rarity, 20).toLowerCase();
  const price = r.price_vbucks === '' || r.price_vbucks == null ? null : Number(r.price_vbucks);
  const start = str(r.rotation_start_date, 10); const end = str(r.rotation_end_date, 10);
  const year = Number(r.year) || (DATE_RE.test(start) ? Number(start.slice(0, 4)) : null);
  const source = httpsUrl(r.source_url);
  const styles = Array.isArray(r.styles) ? r.styles.map((x) => str(x, 40)).filter(Boolean) : str(r.styles, 300).split('|').map((x) => x.trim()).filter(Boolean);
  const item = {
    id: `shop:${itemId}`, itemId, kind: 'cosmetic', name, type: type || 'unknown',
    slot: LOCKER_SLOTS.includes(type) ? type : null,
    rarity: RARITIES.includes(rarity) ? rarity : 'unknown',
    price: Number.isFinite(price) && price >= 0 && price <= 10000 ? Math.round(price) : null, currency: 'vbucks',
    section: SHOP_SECTIONS.includes(str(r.section, 20).toLowerCase()) ? str(r.section, 20).toLowerCase() : 'historical',
    start: DATE_RE.test(start) ? start : null, end: DATE_RE.test(end) ? end : null,
    season: str(r.season, 10) || null, chapter: str(r.chapter, 10) || null,
    year: year >= SHOP_YEARS[0] && year <= SHOP_YEARS[1] ? year : null,
    styles, setName: str(r.set_name, 60) || null, source,
    image: httpsUrl(r.image_url) || null, imageCredit: str(r.image_credit, 120) || null,
    notes: str(r.notes, 300) || null,
  };
  const yes = str(r.verified, 5).toLowerCase() === 'yes' || r.verified === true;
  item.verified = Boolean(yes && item.source && item.price != null && item.start && item.year);
  return item;
}

// Whole document -> { items (verified only), unverified (count), years, asOf }.
export function normalizeItemShop(doc) {
  const raw = doc && Array.isArray(doc.items) ? doc.items : [];
  const items = []; let unverified = 0; const seen = new Set();
  for (const r of raw) {
    const it = normalizeShopItem(r);
    if (!it) { unverified++; continue; }
    const k = `${it.itemId}|${it.start}`;
    if (seen.has(k)) continue; seen.add(k);
    if (it.verified) items.push(it); else unverified++;
  }
  items.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const years = [...new Set(items.map((i) => i.year))].sort();
  return { items, unverified, years, asOf: str(doc && doc.as_of, 10) || null };
}

// The career's shop today: verified rotations from the career's year, cycled by career day (one rotation per day).
// No verified rotation for that year -> empty, and the UI says so. Nothing is filled in from another year.
export function rotationFor(shop, { year, day }) {
  const inYear = ((shop && shop.items) || []).filter((i) => i.year === Number(year));
  const dates = [...new Set(inYear.map((i) => i.start))].sort();
  if (!dates.length) return { date: null, items: [], rotations: 0, index: 0 };
  const index = ((Number(day) || 0) % dates.length + dates.length) % dates.length;
  const date = dates[index];
  return { date, items: inYear.filter((i) => i.start === date), rotations: dates.length, index };
}

export const findShopItem = (shop, id) => ((shop && shop.items) || []).find((i) => i.id === id) || null;

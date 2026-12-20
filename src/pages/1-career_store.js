// Career Store (Build D): Item Shop, Gear, Locker, Device, Move. One wallet + one ledger per career (engine/store.js).
// Every purchase, refund and move goes through api.careerStore with a fresh idempotency key, so a double tap
// never charges twice. The Item Shop only ever shows verified rows from data/item_shop.json; with no verified
// data it says so. Lists render in small chunks ("Show more") to stay light on slow cloud browsers.
import { h } from '../components/dom.js';
import { Card, Badge, Button, ConfirmButton, EmptyState, toast, fmtMoney, fmtNum } from '../components/ui.js';
import { Meter } from '../components/controls.js';
import {
  STORE_TABS, SHOP_SECTIONS, LOCKER_SLOTS, CURRENCIES, GEAR_CAP, DEVICE_CAP, REFUND_DAYS, MOVE_FEE, MOVE_DAYS,
  GEAR_CATALOG, DEVICE_CATALOG, GEAR_SLOT_LIST, DEVICE_SLOT_LIST, PRIMARY_DEVICES, REGION_LIST,
  storeOf, walletView, refreshInfo, gearBreakdown, deviceTier, moveEligibility, rewardIndex, rewardsFor, rewardCount, builtinItem,
} from '../engine/store.js';
import { rotationFor } from '../data/item_shop.js';
import { pingFor } from '../engine/creation.js';

export const STORE_CHUNK = 12;
const SECTION_LABEL = { featured: 'Featured', daily: 'Daily', outfit: 'Outfits', pickaxe: 'Pickaxes', backbling: 'Back blings', glider: 'Gliders', emote: 'Emotes', wrap: 'Wraps', bundle: 'Bundles', historical: 'Event and other' };
const SLOT_LABEL = { outfit: 'Outfits', backbling: 'Back blings', pickaxe: 'Pickaxes', glider: 'Gliders', contrail: 'Contrails', emote: 'Emotes', wrap: 'Wraps', loadingscreen: 'Loading screens', banner: 'Banners' };

// Fresh key per tap; matches the engine's key rule (letters, digits, - : _ ; 6 to 80 chars).
let seq = 0;
export function storeKey(prefix = 'st') { seq += 1; return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }

export function newStoreUi() { return { tab: 'shop', section: 'all', moveTo: null, shown: {} }; }

const price = (it) => (it.currency === 'vbucks' ? `${fmtNum(it.price)} V-Bucks` : fmtMoney(it.price));

// ctx: { s, p, view, api, id, busy, act, extras: { history, shop, shopStatus }, ui, redraw }
export function StorePanel(ctx) {
  const { s, p, ui } = ctx;
  const st = storeOf(s);
  const tab = STORE_TABS.some((t) => t.id === ui.tab) ? ui.tab : 'shop';
  const call = (body, done) => ctx.act(async () => {
    const r = await ctx.api.careerStore(ctx.id, { ...body, version: ctx.view.version });
    if (r && r.repeat) toast('Already done. You were not charged twice.'); else if (done) toast(done);
    return r;
  });
  const more = (key, total) => {
    const n = ui.shown[key] || STORE_CHUNK;
    return n < total ? h('div.btn-row', Button(`Show more (${total - n} left)`, () => { ui.shown[key] = n + STORE_CHUNK; ctx.redraw(); }, 'ghost')) : null;
  };
  const chunk = (key, list) => list.slice(0, ui.shown[key] || STORE_CHUNK);
  const body = { shop: shopTab, gear: gearTab, locker: lockerTab, device: deviceTab, move: moveTab }[tab]();
  return h('div.store.stack', storeHeader(s, p, st), tabs(tab), h('div.store-panel', { role: 'tabpanel', id: `store-panel-${tab}`, 'aria-labelledby': `store-tab-${tab}` }, body), txCard());

  function tabs(cur) {
    return h('div.store-tabs', { role: 'tablist', 'aria-label': 'Store sections' }, STORE_TABS.map((t) => h('button.store-tab', {
      type: 'button', role: 'tab', id: `store-tab-${t.id}`, 'aria-selected': t.id === cur ? 'true' : 'false', 'aria-controls': `store-panel-${t.id}`, tabindex: t.id === cur ? '0' : '-1',
      on: { click: () => { if (ui.tab !== t.id) { ui.tab = t.id; ctx.redraw(); } } },
    }, t.label)));
  }

  function storeHeader() {
    const w = walletView(s); const rf = refreshInfo(s);
    const stat = (l, v, note) => h('div.store-stat', h('span.store-stat-l', l), h('b', v), note ? h('span.how', note) : null);
    return h('section.store-head', { 'aria-label': 'Wallet' },
      stat('Career money', fmtMoney(w.money), 'Spend on gear, devices and moves'),
      stat(CURRENCIES.vbucks, fmtNum(w.vbucks), 'No way to earn V-Bucks yet'),
      stat('Career earnings', w.earnings != null ? fmtMoney(w.earnings) : '—', 'Prize money from simulated events'),
      stat('Sponsorship', 'None yet', 'Sponsors are not built yet'),
      stat('Region', w.region, `Season ${w.season != null ? w.season : '—'} · ${w.year}`),
      stat('Profile', p.nickname || p.displayName || 'Player', PRIMARY_DEVICES[st.primary] || ''),
      stat('Shop refresh', `Day ${rf.day}`, `Next rotation in ${rf.nextInDays} career day`));
  }

  // ---------- Item Shop ----------
  function shopTab() {
    const shop = ctx.extras.shop;
    if (shop == null && ctx.extras.shopStatus === 'missing') return Card({ title: 'Item Shop', kicker: 'Unavailable' }, EmptyState({ title: 'Shop archive not available', body: 'The verified shop archive could not be loaded right now. Gear, Device and Move still work.' }));
    if (shop == null) return Card({ title: 'Item Shop', kicker: 'Loading' }, h('p.how', 'Loading the verified shop archive…'));
    const rot = rotationFor(shop, { year: s.year, day: s.day });
    if (!rot.items.length) {
      return Card({ title: 'Item Shop', kicker: `${s.year} · Not verified yet` },
        EmptyState({ title: 'Not verified yet', body: `No verified ${s.year} Item Shop rotation is in the archive. Real cosmetics, prices and dates appear here only after they are checked against a source. Nothing is made up.` }),
        h('p.how', 'Gear, Device and Move work now with career money.'));
    }
    const secs = SHOP_SECTIONS.filter((k) => rot.items.some((i) => i.section === k));
    const sec = ui.section !== 'all' && secs.includes(ui.section) ? ui.section : 'all';
    const list = rot.items.filter((i) => sec === 'all' || i.section === sec);
    const key = `shop:${rot.date}:${sec}`;
    return Card({ title: 'Item Shop', kicker: `Shop of ${rot.date} · rotation ${rot.index + 1} of ${rot.rotations} verified for ${s.year}` },
      h('div.chips', { role: 'radiogroup', 'aria-label': 'Shop section' }, ['all', ...secs].map((k) => h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': k === sec ? 'true' : 'false', on: { click: () => { ui.section = k; ctx.redraw(); } } }, k === 'all' ? 'All' : SECTION_LABEL[k]))),
      h('ul.store-grid', chunk(key, list).map(shopItem)), more(key, list.length),
      h('p.how', `Prices are in simulated V-Bucks. The shop changes each career day and with your career year. Refunds: within ${REFUND_DAYS} day.`));
  }
  function shopItem(it) {
    const own = !!st.owned[it.id];
    return h('li.store-item', { class: `rarity-${it.rarity.replace(/\s+/g, '-')}` },
      h('div.store-item-top', h('b', it.name), Badge('neutral', it.rarity)),
      h('p.how', [it.type, it.setName ? `Set: ${it.setName}` : '', it.styles.length ? `${it.styles.length} style${it.styles.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')),
      it.styles.length ? h('p.how', `Styles: ${it.styles.join(', ')}`) : null,
      it.source ? h('a.src', { href: it.source, target: '_blank', rel: 'noopener noreferrer' }, 'Source') : null,
      h('div.btn-row', own ? Badge('neutral', 'Owned')
        : it.price == null ? h('span.nodata', 'No verified price')
          : ConfirmButton(`Buy · ${price(it)}`, () => call({ action: 'buy', itemId: it.id, key: storeKey('buy') }, `Bought ${it.name}.`), `Tap again: pay ${price(it)}`)));
  }

  // ---------- Gear ----------
  function gearTab() {
    const b = gearBreakdown(s);
    return Card({ title: 'Gear', kicker: `Original DropZone gear · bonus capped at +${GEAR_CAP} OVR` },
      Meter(`Gear bonus +${b.total} of +${GEAR_CAP} OVR${b.capped ? ' (capped)' : ''}`, b.total, GEAR_CAP),
      h('p.how', `Only gear that fits your main device (${PRIMARY_DEVICES[st.primary]}) counts. No real brands until they are verified.`),
      h('ul.store-grid', GEAR_SLOT_LIST.map((g) => {
        const on = st.equipped.gear[g.slot];
        const tiers = GEAR_CATALOG.filter((i) => i.slot === g.slot);
        return h('li.store-item', h('div.store-item-top', h('b', g.label), h('span.how', g.input === 'any' ? 'Any device' : PRIMARY_DEVICES[g.input])),
          h('p.how', on ? `Equipped: ${builtinItem(on).name}` : 'Nothing equipped'),
          h('ul.plain.store-tiers', tiers.map((i) => h('li', h('span', `${i.name} · +${i.ovrBonus} OVR`), gearAction(i, on)))));
      })));
  }
  function gearAction(i, on) {
    if (!st.owned[i.id]) return ConfirmButton(`Buy · ${price(i)}`, () => call({ action: 'buy', itemId: i.id, key: storeKey('buy') }, `Bought ${i.name}.`), `Tap again: pay ${price(i)}`);
    return on === i.id ? Button('Unequip', () => call({ action: 'unequip', itemId: i.id }), 'ghost', { disabled: ctx.busy })
      : Button('Equip', () => call({ action: 'equip', itemId: i.id }), 'secondary', { disabled: ctx.busy });
  }

  // ---------- Locker ----------
  function lockerTab() {
    const mine = Object.entries(st.owned).filter(([, o]) => o.kind !== 'gear' && o.kind !== 'device').map(([itemId, o]) => ({ itemId, ...o }));
    const tours = ctx.extras.history;
    const idx = rewardIndex(tours || []); const nRewards = rewardCount(tours || []);
    const fav = new Set(st.favorites);
    const groups = LOCKER_SLOTS.map((slot) => [slot, mine.filter((o) => (o.slot || 'outfit') === slot)]).filter(([, l]) => l.length);
    const rewardRows = [];
    for (const t of tours || []) for (const c of t.cosmeticRewards || []) rewardRows.push({ t, c });
    const ownedNames = new Set(mine.map((o) => String(o.name).toLowerCase()));
    return h('div.stack',
      Card({ title: 'Locker', kicker: `${mine.length} cosmetic${mine.length === 1 ? '' : 's'} owned` },
        groups.length ? groups.map(([slot, l]) => h('div.stack', h('h3.hub-h', SLOT_LABEL[slot]), h('ul.store-grid', chunk(`locker:${slot}`, l).map((o) => {
          const on = st.equipped.locker[o.slot || 'outfit'] === o.itemId; const links = rewardsFor(idx, o);
          return h('li.store-item', h('div.store-item-top', h('b', o.name), fav.has(o.itemId) ? Badge('neutral', 'Favorite') : null),
            links.length ? h('p.how', `Tournament reward: ${links.map((x) => x.name).join(', ')}`) : null,
            h('div.btn-row', Button(on ? 'Unequip' : 'Equip', () => call({ action: on ? 'unequip' : 'equip', itemId: o.itemId }), on ? 'ghost' : 'secondary', { disabled: ctx.busy }),
              Button(fav.has(o.itemId) ? 'Unfavorite' : 'Favorite', () => call({ action: 'favorite', itemId: o.itemId }), 'ghost', { disabled: ctx.busy })));
        })), more(`locker:${slot}`, l.length)))
          : EmptyState({ title: 'Your locker is empty', body: 'Cosmetics you buy in the Item Shop land here. The shop opens once verified rotations exist.' })),
      Card({ title: 'Tournament cosmetics', kicker: tours == null ? 'Loading the archive' : `${nRewards} verified in the tournament archive` },
        tours == null ? h('p.how', 'Loading…')
          : rewardRows.length ? [h('ul.plain.notes', chunk('rewards', rewardRows).map(({ t, c }) => h('li', h('b', c.name), c.kind ? ` (${c.kind})` : '', h('span.how', ` · ${t.name}${t.year ? ' ' + t.year : ''}`), ownedNames.has(String(c.name).toLowerCase()) ? ' · Owned' : ''))), more('rewards', rewardRows.length)]
            : EmptyState({ title: 'None verified', body: 'No tournament in the archive has a verified cosmetic reward yet. When one is added, it shows here and links to the matching locker item.' })));
  }

  // ---------- Device ----------
  function deviceTab() {
    const b = gearBreakdown(s);
    return h('div.stack',
      Card({ title: 'Main device', kicker: 'Which setup your gear and device bonuses count for' },
        h('div.chips', { role: 'radiogroup', 'aria-label': 'Main device' }, Object.entries(PRIMARY_DEVICES).map(([k, l]) => h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': k === st.primary ? 'true' : 'false', on: { click: () => { if (k !== st.primary) call({ action: 'primary', device: k }); } } }, l))),
        h('p.how', `Device upgrades add up to +${DEVICE_CAP} OVR, inside the +${GEAR_CAP} total cap. Current device bonus: +${b.device}. Modest edges, no guaranteed wins.`)),
      Card({ title: 'Upgrades', kicker: 'Tier 1 is what you start with' },
        h('ul.store-grid', DEVICE_SLOT_LIST.map((d) => {
          const tier = deviceTier(s, d.slot); const next = DEVICE_CATALOG.find((i) => i.slot === d.slot && i.tier === tier + 1);
          return h('li.store-item', h('div.store-item-top', h('b', d.label), Badge('neutral', `Tier ${tier}`)),
            h('p.how', `${d.input === 'any' ? 'Any device' : PRIMARY_DEVICES[d.input]} · helps ${d.affects}`),
            h('div.btn-row', next ? ConfirmButton(`Upgrade to tier ${next.tier} · ${price(next)}`, () => call({ action: 'buy', itemId: next.id, key: storeKey('dev') }, `${next.name} installed.`), `Tap again: pay ${price(next)}`) : Badge('neutral', 'Top tier')));
        }))),
      Card({ title: 'Device rating, training and tournaments', kicker: 'Not built yet' },
        h('p.how', 'Device-specific training, a device rating and which real tournaments allowed which devices are not verified yet, so they are not shown.')));
  }

  // ---------- Move ----------
  function moveTab() {
    const cur = st.region.current; const to = ui.moveTo && ui.moveTo !== cur ? ui.moveTo : null;
    const el = to ? moveEligibility(s, to) : null;
    const closest = REGION_LIST.slice().sort((a, b) => pingFor(a.id) - pingFor(b.id))[0];
    return h('div.stack',
      Card({ title: 'Region', kicker: `You play in ${REGION_LIST.find((r) => r.id === cur).label}` },
        st.region.arrivesDay != null && s.day < st.region.arrivesDay ? h('p', `Moving: settled in ${st.region.arrivesDay - s.day} day(s).`) : null,
        h('p.how', `Ping values are rough estimates, not measured. Lowest estimate: ${closest.label}. Regional schedules, rankings and player counts are not verified yet.`),
        h('div.chips', { role: 'radiogroup', 'aria-label': 'Move to region' }, REGION_LIST.map((r) => h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': r.id === (to || cur) ? 'true' : 'false', on: { click: () => { ui.moveTo = r.id; ctx.redraw(); } } }, `${r.id} · ~${pingFor(r.id)} ms est.`))),
        to ? h('div.stack', h('p', `Move to ${REGION_LIST.find((r) => r.id === to).label}: fee ${fmtMoney(MOVE_FEE)}, takes ${MOVE_DAYS} days, once per season. You keep your history, items and money.`),
          el.ok ? h('div.btn-row', ConfirmButton(`Move · ${fmtMoney(MOVE_FEE)}`, () => call({ action: 'move', regionId: to, key: storeKey('move') }, 'Move started.'), `Tap again: pay ${fmtMoney(MOVE_FEE)}`))
            : h('p.nodata', el.reason))
          : h('p.nodata', 'Pick a region to see the move details.')),
      st.region.history.length ? Card({ title: 'Past moves' }, h('ul.plain.notes', st.region.history.slice(0, 10).map((m) => h('li', `Season ${m.season}, day ${m.day}: ${m.from} to ${m.to}`)))) : null);
  }

  // ---------- Transactions ----------
  function txCard() {
    const tx = st.tx;
    const refunded = new Set(tx.filter((t) => t.kind === 'refund').map((t) => t.refundOf));
    const canRefund = (t) => t.kind === 'buy' && !refunded.has(t.id) && t.season === s.season && s.day - t.day <= REFUND_DAYS;
    return Card({ title: 'Transactions', kicker: tx.length ? `${tx.length} saved, newest first` : 'Nothing yet' },
      tx.length ? [h('ul.plain.store-tx', chunk('tx', tx).map((t) => h('li',
        h('span', h('b', t.note || t.kind), h('span.how', ` · day ${t.day}`)),
        h('span.store-amt', `${t.amount > 0 ? '+' : ''}${t.currency === 'vbucks' ? fmtNum(t.amount) + ' V-Bucks' : (t.amount < 0 ? '-' : '') + fmtMoney(Math.abs(t.amount))}`),
        canRefund(t) ? ConfirmButton('Refund', () => call({ action: 'refund', txId: t.id, key: storeKey('ref') }, 'Refunded.')) : refunded.has(t.id) ? h('span.how', 'Refunded') : null))), more('tx', tx.length)]
        : h('p.nodata', 'Purchases, refunds and moves show here.'));
  }
}

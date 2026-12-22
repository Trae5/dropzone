// Career creation wizard: 7 steps, per-step validation, draft save/resume, idempotent create.
import { seasonList, seasonLabel } from '../engine/seasons.js';
import { h, clear, isPreview } from '../components/dom.js';
import { Card, Badge, Button, LinkButton, TextField, ChoiceField, PageHead, ErrorState, Skeleton, toast } from '../components/ui.js';
import { Stepper, FieldError, Progress } from '../components/controls.js';
import { Portrait } from '../components/portrait.js';
import { STEPS, IMAGE_RULES, newDraftData, validateStep, validateAll, normalizeNickname, ovrOf, potentialRange, potentialKey,
  startDivisionOf, baseStatFor, startingAttributes, tweakPointsLeft, canTweak, applyTweak, migrateDraft,
  BACKGROUNDS, COUNTRIES, MODES, PLATFORMS, DEVICE_PANELS, pingFor, GOALS, STARTING_MONEY, startingBalance, validateImage } from '../engine/creation.js';
import { ATTRIBUTES, ATTR_KEYS, DIFFICULTIES, CAREER_TYPES, DEV_SPEEDS, BASE_STATS_BY_DIVISION, DIVISION_BLURBS, TWEAK, CUSTOM_STATS,
  GROWTH_DIFFICULTIES, TOURNAMENT_DIFFICULTIES, ROLES, DEVICES, PLAYSTYLES, FORMATS, REGIONS } from '../engine/config.js';
import { YEAR_RANGE, eraFor } from '../engine/eras.js';
import { newCreationId } from '../data/career_service.js';
import { Page } from '../components/layout.js';
import { readLobby, COOP_MODES } from '../engine/coop.js';

const COUNTRY_NAMES = { US: 'United States', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina', GB: 'United Kingdom', FR: 'France', DE: 'Germany',
  ES: 'Spain', IT: 'Italy', NL: 'Netherlands', PL: 'Poland', SE: 'Sweden', NO: 'Norway', DK: 'Denmark', FI: 'Finland', RU: 'Russia', UA: 'Ukraine', TR: 'Türkiye',
  SA: 'Saudi Arabia', AE: 'UAE', EG: 'Egypt', JP: 'Japan', KR: 'South Korea', CN: 'China', IN: 'India', PH: 'Philippines', AU: 'Australia', NZ: 'New Zealand', Other: 'Other' };
const countryOpts = (blank) => [{ value: '', label: blank }, ...COUNTRIES.map((c) => ({ value: c, label: COUNTRY_NAMES[c] || c }))];
const objOpts = (o, labelKey = 'label') => Object.entries(o).map(([value, v]) => ({ value, label: typeof v === 'string' ? v : v[labelKey] }));

// Reads an image File into the portrait shape validateImage expects.
export function readImageFile(file) {
  return new Promise((resolve) => {
    if (!file) return resolve({ error: 'No file chosen.' });
    if (!IMAGE_RULES.types.includes(file.type)) return resolve({ error: 'Use a PNG, JPEG or WebP image.' });
    if (file.size > IMAGE_RULES.maxBytes) return resolve({ error: `Keep the image under ${Math.round(IMAGE_RULES.maxBytes / 1024)} KB.` });
    if (typeof FileReader === 'undefined') return resolve({ error: 'This browser cannot read images.' });
    const r = new FileReader();
    r.onload = () => { const img = { dataUrl: String(r.result), type: file.type, size: file.size }; const e = validateImage(img); resolve(e ? { error: e } : { image: img }); };
    r.onerror = () => resolve({ error: 'That image could not be read. Try another file.' });
    r.readAsDataURL(file);
  });
}

// Profile picture picker: upload button (live site), drag and drop (everywhere), remove, initials fallback.
export function PicturePicker({ name, portrait, onChange }) {
  const err = FieldError(); err.set('');
  const face = h('div.pic-face');
  const draw = () => { clear(face); face.appendChild(Portrait({ handle: name || '?', portrait: portrait ? { url: portrait.dataUrl, source: 'user_upload' } : null, size: 'lg' })); };
  const take = async (file) => { const r = await readImageFile(file); if (r.error) { err.set(r.error); return; } err.set(''); portrait = r.image; draw(); onChange(portrait); };
  draw();
  const zone = h('div.pic-zone', { 'aria-label': 'Drop a picture here' }, face,
    h('div.pic-side',
      h('p.how', 'PNG, JPEG or WebP, up to 400 KB. No picture? We show your initials.'),
      h('div.row-actions', pickerButton(take), portrait ? Button('Remove picture', () => { portrait = null; draw(); onChange(null); }, 'ghost') : null)));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('pic-hot'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('pic-hot'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('pic-hot'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) take(f); });
  return h('div.field', h('span.field-l', 'Profile picture (optional)'), zone, err.el);
}
export function pickerButton(take) {
  if (isPreview()) return h('span.how', 'Drag a picture onto the box. The upload button works on the full site.');
  const tag = 'in' + 'put';
  const file = document.createElement(tag);
  file.setAttribute('type', 'file'); file.setAttribute('accept', IMAGE_RULES.types.join(',')); file.className = 'sr';
  file.addEventListener('change', () => { const f = file.files && file.files[0]; if (f) take(f); });
  return h('span', file, Button('Upload picture', () => file.click(), 'ghost'));
}

export async function CareerWizardPage({ api }) {
  const root = Page({ layout: 'wizard', cls: 'wizard', tag: 'section' });
  root.appendChild(Skeleton({ lines: 4 }));
  let careers = [], draft = null, eras = null, wizMaps = null;
  try {
    [careers, draft, eras, wizMaps] = await Promise.all([api.listCareers(), api.getCareerDraft().catch(() => null), api.getEras().catch(() => null), api.getMaps ? api.getMaps().catch(() => null) : null]);
  } catch (e) {
    clear(root); root.appendChild(ErrorState({ title: 'Could not open career creation', body: e.message, onRetry: () => { location.hash = '#/career/new?r=' + Date.now(); } }));
    return root;
  }
  const year = Math.min(YEAR_RANGE[1], new Date().getFullYear());
  const st = {
    creationId: (draft && draft.creationId) || newCreationId(),
    step: Math.max(0, Math.min(STEPS.length - 1, Number(draft && draft.step) || 0)),
    data: migrateDraft(Object.assign(newDraftData(year), (draft && draft.data) || {})),
    errors: {}, busy: false, resumed: !!draft,
  };
  const ctx = { takenNicknames: (careers || []).map((c) => normalizeNickname(c.nickname)), eras };
  const d = st.data;
  const set = (k, v) => { d[k] = v; };
  // Build S: joining a co-op / vs lobby (#/career/new?lobby=CODE) fixes the starting year and shares the lobby's seed.
  const lobbyQ = (String(location.hash).split('?')[1] || '').match(/(?:^|&)lobby=([^&]+)/);
  const joined = lobbyQ ? readLobby(decodeURIComponent(lobbyQ[1])) : null;
  if (joined) {
    d.lobby = { code: joined.code }; d.startYear = joined.year;
    const er = eraFor(joined.year, eras); if (!er.regions.includes(d.region)) d.region = er.regions[0];
    if (COOP_MODES[joined.mode].coop) { d.format = joined.mode; if (d.role === 'Solo') d.role = 'Flex'; }
  } else if (lobbyQ) toast('That lobby code is not valid.');
  const lobbyNow = () => (d.lobby && d.lobby.code ? readLobby(d.lobby.code) : null);
  const leaveLobby = () => { delete d.lobby; draw(); toast('Left the lobby. This will be a normal career.'); };
  // Keep d.attributes in step with the division base + tweaks (custom stats keep their own values).
  const syncAttrs = () => { if (!d.customStats) d.attributes = startingAttributes(d); };
  syncAttrs();

  const save = async () => {
    try {
      const r = await api.saveCareerDraft({ creationId: st.creationId, step: st.step, data: d });
      if (r && r.promoted && r.careerId) { location.hash = '#/career/' + r.careerId; return false; }
    } catch (e) { toast('Draft not saved: ' + e.message); }
    return true;
  };
  const go = async (i) => { st.step = i; st.errors = {}; await save(); draw(); window.scrollTo && window.scrollTo(0, 0); };
  const next = async () => {
    const id = STEPS[st.step].id;
    st.errors = validateStep(id, d, ctx);
    if (Object.keys(st.errors).length) { draw(); toast('Fix the highlighted fields first.'); return; }
    await go(Math.min(STEPS.length - 1, st.step + 1));
  };
  const create = async () => {
    if (st.busy) return;
    const bad = validateAll(d, ctx);
    if (bad) { st.step = bad.step; st.errors = bad.errors; draw(); toast('One step needs a fix.'); return; }
    st.busy = true; draw();
    try {
      const r = await api.createCareer({ creationId: st.creationId, data: d });
      await api.deleteCareerDraft().catch(() => null);
      toast(r.created === false ? 'That career already exists. Opening it.' : 'Career created.');
      location.hash = '#/career/' + r.id;
    } catch (e) {
      st.busy = false;
      if (e.code === 'INVALID' && e.step != null) { st.step = e.step; st.errors = e.errors || {}; }
      else toast(e.message || 'Could not create the career.');
      draw();
    }
  };
  const discard = async () => {
    await api.deleteCareerDraft().catch(() => null);
    st.creationId = newCreationId(); st.step = 0; st.errors = {}; st.resumed = false;
    Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, newDraftData(year)); draw();
  };

  const err = (k) => (st.errors[k] ? h('p.field-err', { role: 'alert' }, st.errors[k]) : null);
  const wrap = (node, k) => h('div.wz-field', { class: st.errors[k] ? 'has-err' : null }, node, err(k));

  const views = {
    identity: () => [
      wrap(TextField({ label: 'Nickname (3 to 16: letters, numbers, . or _)', value: d.nickname, maxLength: 16, onInput: (v) => set('nickname', v.trim()) }), 'nickname'),
      wrap(TextField({ label: 'Display name (optional)', value: d.displayName, maxLength: 24, onInput: (v) => set('displayName', v) }), 'displayName'),
      wrap(PicturePicker({ name: d.nickname, portrait: d.portrait, onChange: (p) => set('portrait', p) }), 'portrait'),
      wrap(ChoiceField({ label: 'Country (optional)', options: countryOpts('Not set'), value: d.country, select: true, onChange: (v) => set('country', v) }), 'country'),
      wrap(ChoiceField({ label: 'Nationality (optional)', options: countryOpts('Same as country / not set'), value: d.nationality, select: true, onChange: (v) => set('nationality', v) }), 'nationality'),
      wrap(Stepper({ label: 'Age (optional)', value: d.age, min: 13, max: 60, allowNull: true, onChange: (v) => set('age', v) }), 'age'),
      wrap(TextField({ label: 'Birthday (optional, MM-DD)', value: d.birthday, maxLength: 5, placeholder: '07-21', onInput: (v) => set('birthday', v.trim()) }), 'birthday'),
      wrap(ChoiceField({ label: 'Background (optional)', options: [{ value: '', label: 'Skip' }, ...objOpts(BACKGROUNDS)], value: d.background, onChange: (v) => set('background', v) }), 'background'),
      h('p.how', 'We keep only what you enter here, inside this career save. Age and birthday are optional.'),
    ],
    type: () => [
      h('div.type-grid', { role: 'radiogroup', 'aria-label': 'Career type' }, Object.entries(CAREER_TYPES).map(([id, t]) =>
        h('button.type-card', { type: 'button', role: 'radio', 'aria-checked': String(d.careerType === id), on: { click: () => { set('careerType', id); if (id !== 'custom') set('startDivision', t.division); syncAttrs(); draw(); } } },
          h('strong', t.label), h('span', t.blurb),
          h('span.type-meta', `${t.division ? 'Division ' + t.division : 'Division of your choice'} · $${t.balance.toLocaleString('en-US')} · ${t.followers.toLocaleString('en-US')} followers`)))),
      err('careerType'),
      d.careerType === 'custom' ? wrap(ChoiceField({ label: 'Starting division', options: [5, 4, 3, 2, 1].map((n) => ({ value: n, label: `Division ${n}: ${DIVISION_BLURBS[n]}` })), value: Number(d.startDivision) || 5, onChange: (v) => { set('startDivision', Number(v)); syncAttrs(); draw(); } }), 'startDivision') : null,
      wrap(ChoiceField({ label: 'Starting money', options: Object.entries(STARTING_MONEY).map(([value, m]) => ({ value, label: m.amount == null ? `${m.label} ($${startingBalance({ careerType: d.careerType }).toLocaleString('en-US')})` : m.label })), value: d.startingMoney || 'type', select: true, onChange: (v) => { set('startingMoney', v); draw(); } }), 'startingMoney'),
      h('p.how', `Every attribute starts at ${baseStatFor(d)} in Division ${startDivisionOf(d)} (${DIVISION_BLURBS[startDivisionOf(d)]}). You tweak them on the Development step.`),
      wrap(ChoiceField({ label: 'Growth difficulty', options: objOpts(GROWTH_DIFFICULTIES), value: d.growthDifficulty, onChange: (v) => { set('growthDifficulty', v); draw(); } }), 'growthDifficulty'),
      h('p.how', (GROWTH_DIFFICULTIES[d.growthDifficulty] || {}).blurb || ''),
      wrap(ChoiceField({ label: 'Tournament difficulty', options: objOpts(TOURNAMENT_DIFFICULTIES), value: d.tournamentDifficulty, onChange: (v) => { set('tournamentDifficulty', v); draw(); } }), 'tournamentDifficulty'),
      h('p.how', (TOURNAMENT_DIFFICULTIES[d.tournamentDifficulty] || {}).blurb || ''),
    ],
    device: () => {
      const panel = DEVICE_PANELS[d.device] || [];
      d.deviceConfig = d.deviceConfig || {};
      return [
        wrap(ChoiceField({ label: 'Input device', options: objOpts(DEVICES), value: d.device, onChange: (v) => { set('device', v); set('platform', ''); set('deviceConfig', {}); draw(); } }), 'device'),
        wrap(ChoiceField({ label: 'Platform (optional)', options: [{ value: '', label: 'Skip' }, ...(PLATFORMS[d.device] || []).map((p) => ({ value: p, label: p }))], value: d.platform, onChange: (v) => set('platform', v) }), 'platform'),
        wrap(Stepper({ label: d.device === 'controller' ? 'Look sensitivity' : d.device === 'mobile' ? 'Touch sensitivity' : 'Mouse sensitivity', value: d.sensitivity, min: 1, max: 100, big: 5, onChange: (v) => set('sensitivity', v) }), 'sensitivity'),
        d.device === 'controller' ? ChoiceField({ label: 'Build mode', options: [{ value: 'builder-pro', label: 'Builder Pro' }, { value: 'combat', label: 'Combat' }], value: d.buildMode, onChange: (v) => set('buildMode', v) }) : null,
        h('details.adv', h('summary', 'Advanced settings (all optional)'),
          panel.map((f) => wrap(f.type === 'number'
            ? Stepper({ label: f.label, value: d.deviceConfig[f.key] ?? null, min: f.min, max: f.max, step: f.max > 1000 ? 100 : 1, big: f.max > 1000 ? 400 : 5, allowNull: true, onChange: (v) => { if (v == null) delete d.deviceConfig[f.key]; else d.deviceConfig[f.key] = v; } })
            : ChoiceField({ label: f.label, options: [{ value: '', label: 'Skip' }, ...f.options.map((o) => ({ value: o, label: o }))], value: d.deviceConfig[f.key] || '', onChange: (v) => { if (!v) delete d.deviceConfig[f.key]; else d.deviceConfig[f.key] = v; } }), f.key))),
      ];
    },
    competitive: () => {
      const era = eraFor(d.startYear, eras);
      const regionOpts = Object.entries(REGIONS).filter(([k]) => era.regions.includes(k)).map(([value, label]) => ({ value, label }));
      return [
        lobbyNow() ? h('p.how', `Starting year ${d.startYear} is set by your lobby.`) : wrap(Stepper({ label: 'Starting year (era)', value: d.startYear, min: YEAR_RANGE[0], max: YEAR_RANGE[1], onChange: (v) => { set('startYear', v); if (!eraFor(v, eras).regions.includes(d.region)) set('region', eraFor(v, eras).regions[0]); draw(); } }), 'startYear'),
        h('p.how', `${era.source === 'sourced' ? era.name : d.startYear}: ${era.regions.length} competitive regions.${(() => { const y = String(d.startYear); const ss = seasonList(wizMaps).filter((x) => x.start.slice(0, 4) <= y && (!x.end || x.end.slice(0, 4) >= y));
          return ss.length ? ` Real seasons that year: ${ss.map((x) => `${seasonLabel(x)} (${x.name})`).join(', ')}. Your lobby follows them as your career date moves.` : ''; })()}`),
        wrap(ChoiceField({ label: 'Region', options: regionOpts, value: d.region, onChange: (v) => { set('region', v); draw(); } }), 'region'),
        wrap(ChoiceField({ label: 'Secondary region (optional)', options: [{ value: '', label: 'None' }, ...regionOpts.filter((o) => o.value !== d.region)], value: d.secondaryRegion, onChange: (v) => set('secondaryRegion', v) }), 'secondaryRegion'),
        wrap(Stepper({ label: 'Ping (ms, optional)', value: d.ping, min: 1, max: 300, big: 10, allowNull: true, hint: `Typical for ${REGIONS[d.region] || 'this region'}: about ${pingFor(d.region, d.country)} ms${d.country ? ' from ' + (COUNTRY_NAMES[d.country] || d.country) : ''}.`, onChange: (v) => set('ping', v) }), 'ping'),
        ChoiceField({ label: 'Ping and age affect my rating', options: [{ value: 'off', label: 'Off (default)' }, { value: 'on', label: 'On' }], value: d.pingAgeBonus ? 'on' : 'off', onChange: (v) => { set('pingAgeBonus', v === 'on'); draw(); } }),
        h('p.how', d.pingAgeBonus ? 'On: low ping and being 16 to 24 give a small boost; high ping costs a little.' : 'Off: ping and age never change your match rating.'),
        wrap(ChoiceField({ label: 'Main format', options: Object.keys(FORMATS).map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })), value: d.format, onChange: (v) => { set('format', v); if (v === 'solo') set('role', 'Solo'); else if (d.role === 'Solo') set('role', 'Flex'); } }), 'format'),
        wrap(ChoiceField({ label: 'Game mode', options: objOpts(MODES), value: d.mode || 'build', onChange: (v) => set('mode', v) }), 'mode'),
        wrap(ChoiceField({ label: 'Season goal', options: objOpts(GOALS), value: d.goal, onChange: (v) => set('goal', v) }), 'goal'),
      ];
    },
    playstyle: () => [
      wrap(ChoiceField({ label: 'Playstyle', options: objOpts(PLAYSTYLES), value: d.playstyle, onChange: (v) => { set('playstyle', v); draw(); } }), 'playstyle'),
      h('p.how', (PLAYSTYLES[d.playstyle] || {}).blurb || ''),
      wrap(ChoiceField({ label: 'Role', options: ROLES.filter((r) => (d.format === 'solo' ? r === 'Solo' : r !== 'Solo')).map((r) => ({ value: r, label: r })), value: d.role, onChange: (v) => set('role', v) }), 'role'),
    ],
    development: () => {
      const a = startingAttributes(d); const base = baseStatFor(d);
      const [lo, hi] = potentialRange(potentialKey(d), a);
      const modeChoice = ChoiceField({ label: 'Stat mode', options: [{ value: 'tweak', label: `Division base + ${TWEAK.points} points` }, { value: 'custom', label: 'Custom stats up to 99' }],
        value: d.customStats ? 'custom' : 'tweak', onChange: (v) => { if ((v === 'custom') !== !!d.customStats) { if (v === 'custom') d.attributes = startingAttributes(d); set('customStats', v === 'custom'); syncAttrs(); draw(); } } });
      const pot = wrap(Stepper({ label: 'Potential (max OVR you can grow to)', value: Math.min(hi, Math.max(lo, Number(d.potential) || lo)), min: lo, max: hi, onChange: (v) => set('potential', v) }), 'potential');
      d.potential = Math.min(hi, Math.max(lo, Number(d.potential) || lo));
      const speed = wrap(ChoiceField({ label: 'Development speed', options: objOpts(DEV_SPEEDS), value: d.devSpeed, onChange: (v) => set('devSpeed', v) }), 'devSpeed');
      if (d.customStats) {
        return [modeChoice,
          h('div.note.custom-note', h('strong', 'Custom stats: '), `any value from ${CUSTOM_STATS.min} to ${CUSTOM_STATS.max}. This career is kept off leaderboards and earnings and tagged Custom.`),
          h('div.budget-bar', h('span', 'OVR ', h('strong', String(Math.round(ovrOf(a)))))),
          ATTRIBUTES.map((x) => wrap(Stepper({ label: x.label, value: Number(d.attributes[x.key]) || CUSTOM_STATS.min, min: CUSTOM_STATS.min, max: CUSTOM_STATS.max, big: 5, hint: x.hint, onChange: (v) => { d.attributes[x.key] = v; } }), x.key)),
          pot, h('p.how', `Potential range: ${lo} to ${hi}. It updates when you go Back and Next.`), speed];
      }
      const left = tweakPointsLeft(d.tweaks);
      const move = (k, dir) => { const t = applyTweak(d.tweaks, k, dir); if (!t) return; d.tweaks = t; syncAttrs(); draw(); };
      return [modeChoice,
        h('p.how', `Division ${startDivisionOf(d)} base: every attribute starts at ${base}. Spend exactly ${TWEAK.points} points; each attribute can move up to ${TWEAK.maxDelta} from the base. Taking a point off gives it back.`),
        h('div.budget-bar', { 'aria-live': 'polite' }, h('span', 'Points left: ', h('strong', { class: left < 0 ? 'over' : null }, `${left} / ${TWEAK.points}`)), h('span', 'OVR ', h('strong', String(Math.round(ovrOf(a)))))),
        err('budget'),
        h('div.tweak-list', ATTRIBUTES.map((x) => {
          const t = Number(d.tweaks[x.key]) || 0;
          return h('div.tweak-row', { class: st.errors[x.key] ? 'has-err' : null },
            h('span.tw-l', x.label, h('small.how', x.hint || '')),
            Button('−', () => move(x.key, -1), 'ghost', { disabled: canTweak(d.tweaks, x.key, -1) ? null : true, 'aria-label': `Lower ${x.label}` }),
            h('span.tw-v', { 'aria-label': `${x.label} ${base + t}` }, h('strong', String(base + t)), h('small', t === 0 ? ' base' : ` (${base} ${t > 0 ? '+' : '−'} ${Math.abs(t)})`)),
            Button('+', () => move(x.key, 1), 'ghost', { disabled: canTweak(d.tweaks, x.key, 1) ? null : true, 'aria-label': `Raise ${x.label}` }),
            err(x.key));
        })),
        pot, h('p.how', `Potential range now: ${lo} to ${hi}.`), speed];
    },
    review: () => {
      const row = (label, value, step) => h('div.rv-row', h('span.rv-l', label), h('span.rv-v', value == null || value === '' ? 'Not set' : String(value)),
        h('button.link', { type: 'button', 'aria-label': `Edit ${label}`, on: { click: () => go(STEPS.findIndex((s) => s.id === step)) } }, 'Edit'));
      const type = CAREER_TYPES[d.careerType] || {};
      return [
        h('div.rv-head', Portrait({ handle: d.nickname || '?', portrait: d.portrait ? { url: d.portrait.dataUrl, source: 'user_upload' } : null, size: 'lg' }),
          h('div', h('strong.rv-name', d.nickname || 'No nickname'), d.displayName ? h('p.how', d.displayName) : null, Badge('simulated', 'Simulated'))),
        row('Nickname', d.nickname, 'identity'), row('Country', COUNTRY_NAMES[d.country] || '', 'identity'),
        row('Career type', type.label || '', 'type'),
        row('Starting division', 'Division ' + startDivisionOf(d), 'type'), row('Starting money', '$' + startingBalance(d).toLocaleString('en-US'), 'type'),
        row('Difficulty', `Growth: ${(GROWTH_DIFFICULTIES[d.growthDifficulty] || {}).label || 'Normal'} · ${(TOURNAMENT_DIFFICULTIES[d.tournamentDifficulty] || {}).label || 'Normal lobbies'}`, 'type'),
        row('Ping and age bonus', d.pingAgeBonus ? 'On' : 'Off', 'competitive'),
        row('Stat mode', d.customStats ? 'Custom stats (off leaderboards and earnings)' : `Division base + ${TWEAK.points} points`, 'development'),
        row('Device', (DEVICES[d.device] || {}).label, 'device'), row('Platform', d.platform, 'device'), row('Sensitivity', d.sensitivity, 'device'),
        lobbyNow() ? row('Lobby', `${lobbyNow().label}, same start as your friends`, 'competitive') : null,
        row('Region', `${REGIONS[d.region] || ''} (${d.startYear})`, 'competitive'), row('Ping', d.ping != null ? d.ping + ' ms' : `about ${pingFor(d.region, d.country)} ms (estimate)`, 'competitive'),
        row('Format', d.format, 'competitive'), row('Goal', GOALS[d.goal], 'competitive'),
        row('Role', `${d.role} · ${(PLAYSTYLES[d.playstyle] || {}).label || ''}`, 'playstyle'),
        row('Attributes', ATTR_KEYS.map((k) => `${(ATTRIBUTES.find((a) => a.key === k) || {}).label} ${startingAttributes(d)[k]}`).join(', '), 'development'),
        row('OVR / Potential', `${Math.round(ovrOf(startingAttributes(d)))} / ${d.potential}`, 'development'),
        h('p.how', 'Your player and every result in this career are simulated. Real pros you meet are tagged by source.'),
      ];
    },
  };

  const draw = () => {
    clear(root);
    const s = STEPS[st.step]; const last = st.step === STEPS.length - 1;
    root.appendChild(PageHead('Create your player', `Step ${st.step + 1} of ${STEPS.length}: ${s.label}`, LinkButton('Back to careers', '#/career', 'ghost')));
    root.appendChild(Progress(st.step, STEPS.length, 'Career creation progress'));
    root.appendChild(h('ol.wz-steps', STEPS.map((x, i) => h('li', { class: i === st.step ? 'on' : i < st.step ? 'done' : null }, h('span.sr', i < st.step ? 'Done: ' : ''), x.label))));
    if (st.resumed && st.step === 0) root.appendChild(h('div.note', 'We restored your saved draft. ', Button('Start over', discard, 'ghost')));
    const lb = lobbyNow();
    if (lb) root.appendChild(h('div.note.coop-note', `${lb.label} lobby${lb.host ? ' from ' + lb.host : ''}: starts in ${lb.year}, same start as your friends. `, Button('Leave lobby', leaveLobby, 'ghost')));
    root.appendChild(Card({ title: s.label }, views[s.id]()));
    root.appendChild(h('div.wz-nav',
      st.step > 0 ? Button('Back', () => go(st.step - 1), 'ghost') : h('span'),
      Button('Save draft', async () => { if (await save()) toast('Draft saved.'); }, 'ghost'),
      last ? Button(st.busy ? 'Creating…' : 'Create career', create, 'primary', { disabled: st.busy ? true : null, 'aria-busy': st.busy ? 'true' : null })
        : Button('Next', next)));
  };
  draw();
  return root;
}

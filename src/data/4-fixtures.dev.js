// DEV FIXTURE ONLY. Three obviously temporary rows so screens can be tried before
// data/players_real.json lands. NOT real players, NOT shipped in the preview build,
// only used when Settings > "Use dev fixture" is on (or the URL has ?dev=1).
const SRC = 'https://example.com/dev-fixture-not-real';
const stats = (e, a, w, g, t) => ({
  elimsPerGame: { value: e, from: '2026-01-01', to: '2026-06-30' }, avgPlacement: { value: a, from: '2026-01-01', to: '2026-06-30' },
  wins: { value: w, from: '2026-01-01', to: '2026-06-30' }, games: { value: g, from: '2026-01-01', to: '2026-06-30' },
  top10Rate: { value: t, from: '2026-01-01', to: '2026-06-30' },
});
export const DEV_FIXTURE = {
  generatedAt: '2026-12-19', players: [
    { id: 'dev-fixture-1', handle: 'DEV_FIXTURE_1', region: 'NAE', isDevFixture: true, source: SRC, sourceName: 'dev fixture (fake)', asOf: '2026-12-19',
      earnings: 1000, pr: 500, team: 'DEV_ORG', placements: [{ event: 'Dev Test Cup', date: '2026-06-01', placement: 3, mode: 'Trios' }],
      skills: { role: 'IGL', input: 'Keyboard & mouse', strengths: ['Placeholder strength'], weaknesses: [], stats: stats(3.1, 9, 4, 40, 0.55) } },
    { id: 'dev-fixture-2', handle: 'DEV_FIXTURE_2', region: 'EU', isDevFixture: true, source: SRC, sourceName: 'dev fixture (fake)', asOf: '2026-12-19',
      earnings: 500, team: 'DEV_ORG', skills: { role: 'Fragger', stats: stats(2.2, 14, 1, 30, 0.4) } },
    { id: 'dev-fixture-3', handle: 'DEV_FIXTURE_3', region: 'BR', isDevFixture: true, source: SRC, sourceName: 'dev fixture (fake)', asOf: '2026-12-19',
      skills: { stats: { elimsPerGame: { value: 1.5 } } } },
  ],
};

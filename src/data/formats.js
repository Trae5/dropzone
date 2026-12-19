// DropZone's own simulated event formats (not real events). Everything run from these is badged "Simulated".
export const SIM_FORMATS = [
  { id: 'sim-pro-series-trios', name: 'DropZone Pro Series Final', mode: 'Trios', size: 3, teams: 33, games: 10, scoring: 'pro', kind: 'Finals',
    blurb: 'FNCS-style trios final: 33 teams, 10 games, placement + elimination points.' },
  { id: 'sim-pro-series-heat', name: 'DropZone Pro Series Qualifier', mode: 'Trios', size: 3, teams: 50, games: 6, scoring: 'pro', kind: 'Qualifier',
    blurb: 'Qualifier heat: 50 trios, 6 games. Top 10 would advance (advancement comes in phase 2).' },
  { id: 'sim-duo-cash-cup', name: 'DropZone Duo Cash Cup', mode: 'Duos', size: 2, teams: 50, games: 6, scoring: 'cashcup', kind: 'Cash Cup',
    blurb: 'Cash Cup style: 50 duos, 6 games, lighter elimination points.' },
  { id: 'sim-solo-showdown', name: 'DropZone Solo Showdown', mode: 'Solo', size: 1, teams: 60, games: 6, scoring: 'cashcup', kind: 'Cash Cup',
    blurb: 'Solo Cash Cup style: 60 players, 6 games.' },
];

# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Davton90/token-radar-20261128/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Davton90/token-radar-20261128/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token-launch radar for make.fun's **Build the best token launch radar**
bounty. It reads the frozen DefiLlama snapshot, ranks every pre-token protocol
by an implied value derived only from the snapshot, and gives each one a
concrete farm plan.

## Run

```sh
node main.ts --input snapshot-input.json
MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot-input.json
```

`main.ts` writes `out/board.json`, `out/data.js`, `out/dashboard/`,
`out/screenshots/` and `out/dossier.json`. Open `out/dashboard/index.html`
through any static server.

## The model

```
base      = TVL × 0.22
growth    = 1 + clamp(change_7d, -50, 150) / 100 × 0.6
maturity  = 0.55 + min(age_days, 1095) / 1095 × 0.45
category  = a per-category factor (1.0 when unknown)
chains    = 1 + min(unique chains, 8) × 0.03
implied   = base × growth × maturity × category × chains
```

No protocol name is special-cased. The board covers all 40 watchlist slugs and
adds 186 early pre-token protocols below the floor, 226 rows in all.

## The page

- Sortable board (rank, protocol, TVL, 7d, days without a token, implied
  value, confidence).
- Search and category/chain filters.
- Detail panel with the value breakdown, signals, a seven-step farm plan and a
  risk note.
- Board, Watchlist, Early and Live-token tabs.

## Screenshots

`1-board.png`, `2-detail.png`, `3-filter.png` — real 1440×900 renders.

## Licence

MIT — see [LICENSE](LICENSE). The code and page are my own work.
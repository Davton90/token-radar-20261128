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
base      = TVL × 0.18
growth    = 1 + tanh(clamp(change_7d, -50, 150) / 60) × 0.28
maturity  = 0.62 + min(age_days, 1095) / 1095 × 0.30
category  = a per-category factor (0.8 to 1.3)
chains    = 0.92 + min(unique chains, 6) × 0.02
size      = 1.0 above $1B TVL, 0.95 above $100M, else 0.88
implied   = base × growth × maturity × category × chains × size
```

Every row states its own arithmetic in the detail panel, so the value can be
checked against the snapshot rather than taken on faith.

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
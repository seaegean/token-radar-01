# Token Launch Radar

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/seaegean/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/seaegean/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the [make.fun token-radar-01 bounty](https://make.fun/bounty/token-radar-01):
it reads a sealed snapshot of the protocols DefiLlama tracks, finds the ones
that record no token yet, ranks them by implied launch value, and shows a
reader how to farm each one — on a web dashboard that renders with no network.

## What it does

- Reads `input/snapshot.json` (758 protocols, snapshot of 14 November 2026).
- Ranks 198 pre-token protocols: all 40 on the watchlist, plus the 158
  highest-valued early finds below the watchlist floor. Wrapped, staked and
  bridged products are left out by the watchlist's own test, so the board
  holds 198 rows, not 200.
- Each row carries an implied value in dollars and a four-step farm plan with
  costs and times.
- Writes a static dashboard (`dashboard/`) that sorts, searches, filters by
  category and watchlist, and opens a detail view per protocol.

## How the value is worked out

Nothing is hard-coded by name. For each protocol that records no token:

- **Size:** TVL × the going multiple for its category — the median
  market-cap-to-TVL ratio of the token-bearing protocols in that category,
  read off the same snapshot.
- **Momentum:** its seven-day TVL change, clamped, so a hot protocol is worth
  more than a cold one of the same size.
- **Staying power:** how long it has run with no token, and how many chains it
  runs on.

“Records no token” means the snapshot's record carries no token for it — not
that it has none. The 416 protocols whose token already trades are not on the
board; they are the comparables the multiples come from. Implied values are
this entry's own claim, not a prediction that a token is issued, or when —
and not financial advice.

## Run it

Node 22, standard library only, nothing to install:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

The program writes `board.json`, `dashboard/` (with `data.js` beside the page),
`screenshots/` and `dossier.json` to the output directory, and runs the same
bytes twice deterministically. `screenshots/` holds three renders of the
dashboard: the board, a protocol's detail view and a filtered view.

## Layout

- `main.ts` — the entrypoint: reads the snapshot, writes the outputs.
- `lib/scoring.ts` — the value model and the board's own gate checks.
- `dashboard/` — the page: `index.html`, `app.css`, `app.js`, `steps.js`
  (the farm-plan generator, shared with the entry program).
- `vendor/makefun-board.ts` — make.fun's dossier library, as shipped in the kit.
- `screenshots/` — the three dashboard renders.

## License

MIT — see `LICENSE`.

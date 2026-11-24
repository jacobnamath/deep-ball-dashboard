# Deep Ball Dashboard

How NFL receivers do on deep targets: how often they're thrown deep, how often they catch it, how
often they draw pass interference, and how that changes when the ball is contested.

Built for The Rod Guys (Badlands). Data is rebuilt weekly from nflverse play-by-play.

## What counts as a deep target

- **Deep target:** a pass that traveled **20+ air yards** past the line of scrimmage, or a
  **defensive pass interference** call drawn 20+ yards downfield (penalty yards used as the depth,
  since DPI is a spot foul).
- **Hail Marys are excluded:** 45+ air yards with 15 seconds or less left in the half.
- **Contested:** FTN Data's charters marked that at least one defender was in position to make a
  play on the ball. It can be one defender or several, so it isn't strictly 1-on-1.
- **Uncontested:** the charter judged no defender was in position to challenge the catch.

### Columns

| Column | Meaning |
|---|---|
| Deep tgts | Deep targets, including DPIs |
| Deep / G | Deep targets per game played |
| Deep % | Share of all his targets that were deep |
| Catches | Deep catches |
| Catch % | Catches ÷ deep throws (DPIs are no-plays, so they don't count as throws) |
| DPIs / DPI % | Pass interference calls drawn on deep targets, and as a share of deep targets |
| Contested | Deep targets FTN charted as contested |
| Deep yds | Receiving yards on deep catches, including yards after the catch |
| Rec yds | Official receiving yards on all targets |

The Contested and Uncontested buttons recalculate every column for just those plays and relabel the
headers to match. Catch %, DPI % and Deep % are shaded against all qualified receivers: greener
above the middle of the group, redder below.

## How the data is built

`01_deep_targets.R` does all the data work:

1. Loads 2026 play-by-play with `nflreadr`.
2. Keeps real pass attempts with recorded air yards (no sacks, no two-point tries).
3. Pulls DPI calls separately. nflverse records them as no-plays with no receiver, so the receiver
   is parsed from the play description and matched to his player ID by team and name.
4. Removes Hail Marys.
5. Adds FTN's contested flag, position, games played, official receiving yards and team logos.
6. Checks targets, catches and average depth against **NFL Next Gen Stats** (tracking data), an
   independent source.
7. Writes three JSON files to `dashboard/public/data/`.

## Project layout

```
Deep_Throws/
├── 01_deep_targets.R        data pipeline (R)
├── Deep_Throws.Rproj
└── dashboard/               website (React + Vite)
    ├── public/data/         JSON written by the R script
    │   ├── meta.json
    │   ├── receivers.json
    │   └── deep_targets.json
    └── src/
        ├── App.jsx          page layout, filters, table
        ├── PlayerPanel.jsx  pop-up with a player's deep targets
        ├── stats.js         per-receiver calculations
        └── index.css        styling
```

## Weekly update

1. Open `Deep_Throws.Rproj` in RStudio and run `01_deep_targets.R`. Check that the Next Gen Stats
   comparison (step 12) still shows targets and catches lining up.
2. Commit and push the new data:
   ```bash
   git add .
   git commit -m "Week N data"
   git push
   ```
3. Vercel redeploys automatically within a minute or two.

## Run the site locally

```bash
cd dashboard
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

## Data and credits

- Play-by-play: [nflverse](https://nflverse.nflverse.com/) / nflfastR
- Contested-ball charting: **FTN Data via nflverse**, released under
  [CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), which requires this attribution
- Validation: NFL Next Gen Stats via nflverse
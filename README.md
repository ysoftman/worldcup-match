# FIFA World Cup Simulator

FIFA 212 member nations, group stage and knockout tournament simulation web app.

## Features

- 212 FIFA member nations with real rankings (April 2026)
- 32-team (8 groups), 48-team (12 groups), and 64-team (16 groups) tournament formats
- **Two tournament modes:**
  - **Card tournament** (카드 대회) — group stage + knockout bracket with FIFA-ranking-based match simulation
  - **Bounce ball tournament** (바운스볼 대회) — physics-based knockout where balls drop through a funnel and exit order decides who advances each round (drag to stir)
- Presets: 2002, 2006, 2010, 2014, 2018, 2022, 2026 World Cup, and a speculative 64-team 2030 draw
- Group draw ceremony for the 2002–2022 presets (see below), with an option to start from the actual groups instead
- Region-based random selection (Asia, Europe, Africa, Americas, Oceania, etc.)
- Group stage with standings table and wildcard 3rd-place advancement (48-team)
- Knockout bracket with visual connectors and final match circle layout
- Match simulation based on FIFA ranking (Poisson distribution)
- Squad viewer per team with player roster (position, stats, height, age, photo)
- Starting XI selection with auto-select by formation
- Player ability ratings (OVR, pace, shooting, passing, dribbling, defending, physical)
- Player photo zoom on click
- Real player data for 140 countries via API-Football (fallback: generated players marked with `*`)
- 2002–2022 presets use each tournament's actual squads and head coaches (see below)
- Formation selector for group stage teams (8 formations with attack/defense modifiers)
- Team strength modifier (-2 to +2) and team swap between groups
- Win/lose/draw color indicators (green/red/slate)
- Winner history stored in localStorage
- Dark/light mode toggle
- Sound effects (whistle, goal, victory, crowd ambience)
- Background music with on/off toggle
- Responsive design with horizontal scroll for squad table on mobile
- FIFA ranking popup with confederation filter

## Match Simulation (Card Tournament)

Match results are drawn from a Poisson distribution calibrated to real World Cup scores (about 2.6 goals and 25% draws per group match, 2002–2022):

1. Team power: `max(0.8, 3.0 - (rank - 1) * 0.016) + modifier * 0.4` + starting XI modifier (average OVR difference from squad average, ±0.2)
2. Expected goals: `1.3 * exp(0.6 * (power - opponentPower) + 0.3 * (atkMod - opponent.defMod))`, clamped to 0.15–3.2. The stronger side gets more and the weaker side fewer, so both teams rarely score a lot in the same match.
3. Goals: random draw from a Poisson distribution with that mean
4. Unrealistic scores are redrawn: the losing side (or both sides in a draw) scores at most 3, a match has at most 8 goals, and when both teams score 3 or more only 3-3 and 4-3 are allowed (no 7-5, 5-3 or 4-4)
5. Knockout ties: penalty shootout, won 35–65% of the time by the side with more expected goals

Tests: `src/utils/tournament.test.ts`.

## Historical Squads (2002–2022 presets)

The 2002, 2006, 2010, 2014, 2018 and 2022 presets build each team from that tournament's final squad and head coach:

- Source: English Wikipedia "{year} FIFA World Cup squads" pages (number, position, name, age at the opening match, caps)
- The squad modal shows a "{year} World Cup squad" badge and the head coach (e.g. 2002 South Korea: Guus Hiddink)
- Ratings are generated as for other teams, but players with more caps get the higher ratings within their position
- Other presets and random tournaments keep the current squads
- Data: `src/data/historicSquads/{year}.json`, regenerated with `bun scripts/fetchHistoricSquads.ts`; tests: `src/utils/playerLoader.test.ts`

## Group Draw (2002–2022 presets)

Picking a 2002–2022 preset redraws its groups from scratch instead of loading the historical groups:

- Pots: the 32 teams that actually qualified, split into four pots of eight as in the real draw. Hosts are always in pot 1.
  - 2018, 2022: all four pots by FIFA ranking (Oct 2017, Mar 2022). In 2022 the three teams still in play-offs at the draw (Wales, Costa Rica, Australia) stay in pot 4, as they were.
  - 2010, 2014: pot 1 by FIFA ranking (Oct 2009, Oct 2013), pots 2–4 by confederation. In 2014 Europe had nine unseeded teams, so one of them, drawn at random, moves to pot 2 (Italy in the real draw).
  - 2002, 2006: pot 1 is the real list of seeds (FIFA ranking combined with past World Cup results), pots 2–4 by confederation. In 2002 Europe had eleven unseeded teams, so three of them, drawn at random, take pot 3 places. In 2006 Serbia and Montenegro, the lowest-ranked European team, had a special pot of its own; here it takes the free place in pot 4.
- Fixed slots: hosts (and 2002/2006 holders France and Brazil) are placed before the draw, as in the real draws.
- Rules: no two teams from the same pot in a group; each group has one or two UEFA teams and at most one team from any other confederation (Australia counts as OFC in 2006).
- Procedure: each drawn team goes to the first group, A to H, that keeps the rules and leaves the rest of the draw solvable (checked by backtracking), as FIFA did in 2018 and 2022. Skipped groups are shown with the reason.
- Presentation: a cartoon presenter draws balls from four bowls; pause, next ball, skip to end and redraw. Sound effects are synthesized with Web Audio and follow the global sound toggle, which is also on the draw screen.
- Data: `src/data/drawEditions.ts`; draw logic and tests: `src/utils/draw.ts`, `src/utils/draw.test.ts`.

## Bounce Ball Tournament

Rounds eliminate teams by ball-drop order rather than simulated matches:

- 32-team path: 32 → 16 → 8 → 4 → 2 → 1 (first half to exit advances each round)
- 48-team path: 48 → 32 → 16 → 8 → 4 → 2 → 1 (first round advances 32, then halves)
- Final round: first of 2 balls to exit = champion; the other = runner-up
- Physics: `planck.js` with a RAF-driven world step, funnel chute, plinko obstacles, auto-shake to break arching piles
- Balls render as flag-emoji + country-code textures on a canvas

## Tech Stack

- React + TypeScript
- planck.js (bounce ball physics)
- Barlow / Barlow Condensed via @fontsource (self-hosted fonts)
- Phosphor Icons (@phosphor-icons/react)
- Biome (linter/formatter)
- bun (package manager, dev server, bundler)

## Getting Started

```bash
bun install
bun run dev
bun run build
# draw, score and squad tests
bun test
```

## Player Data

Real player data is stored in `src/data/players/` as per-country JSON files (sourced from API-Football).
The fetch script dynamically queries the API country list and matches against the project's 212 FIFA nations.
Remaining countries use algorithmically generated players based on FIFA ranking and 30 cultural-region name pools.
Generated (fallback) players are marked with `*` in the squad modal.

To fetch all countries (`.env` file with `API_FOOTBALL_KEY` required):

```bash
bun run scripts/fetchWorldcup.ts
```

bun auto-loads `.env`, so no need to pass the key inline.

- API-Football has no bulk endpoint for national team IDs, so `scripts/teamIds.json` caches country → team ID mappings. Missing countries are queried once via `/teams?country=X` and saved for reuse.
- Already downloaded countries (JSON file exists) are skipped automatically.
- When the daily API limit is reached, re-run the next day to continue.
- `src/data/players/index.ts` is auto-generated after each run.

## Project Structure

```text
src/
├── data/
│   ├── countries.ts         # 212 FIFA nations (name, code, flag, rank, confederation)
│   ├── presets.ts           # Tournament presets (2002-2026 World Cup)
│   ├── playerNames.ts       # Region-specific name pools (30 cultural groups)
│   └── players/             # Per-country player data (140 countries)
│       ├── index.ts         # Aggregated import/export
│       ├── ar.json          # Argentina
│       ├── fr.json          # France
│       └── ...
├── types.ts                 # Type definitions (Match, Group, Round, Player, etc.)
├── utils/
│   ├── tournament.ts        # Tournament logic (simulation, groups, brackets)
│   ├── playerRating.ts      # Player rating generation (seeded PRNG, position bias)
│   ├── playerLoader.ts      # Player data loading, caching, auto XI selection
│   └── sounds.ts            # Sound effects management
├── components/
│   ├── BracketView.tsx      # Knockout bracket with connectors
│   ├── GroupView.tsx         # Group stage standings and matches
│   ├── GroupMatchCard.tsx    # Group match card
│   ├── SquadModal.tsx        # Squad viewer with starting XI selection
│   ├── Champion.tsx          # Winner celebration display
│   ├── TeamSelector.tsx      # Team selection with region filters
│   ├── WinnerHistory.tsx     # Winner history panel
│   ├── AnimatedScore.tsx     # Goal count-up animation
│   ├── BallTournament.tsx    # Bounce ball physics tournament
│   └── FifaRanking.tsx       # FIFA ranking popup
├── App.tsx                   # Main app (tournament state management)
├── styles/
│   ├── tokens.css           # Design tokens (colors, type, spacing, radius)
│   ├── base.css             # Shared chrome (top bar, buttons, chips, badges, panels)
│   └── *.css                # Per-screen styles (start, group, bracket, squad, ball, penalty)
├── App.css                   # Font and style imports only
└── index.css                 # Reset and body defaults
scripts/
├── fetchWorldcup.ts          # API-Football squad fetch script
└── teamIds.json              # Cached national team IDs (no bulk API available)
```

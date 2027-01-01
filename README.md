# Mordheim Campaign

A campaign companion for **Mordheim** — Games Workshop's classic skirmish game
of treasure hunting in a ruined city. It builds and checks warbands, keeps the
log of a battle, walks every player through the aftermath, runs a shared
campaign with a map and statistics, and collects what happened so that
someone can write the chronicle afterwards.

It is an installable web app (phone first, works offline) with a small server
of its own, built for a real gaming group that plays at the table and on
Tabletop Simulator. It follows the published rules strictly and keeps house
rules as switches that are off by default.

This repository began as the *Mordheim Roster Builder*, a single HTML file.
That first app is still here, frozen, and described in [LEGACY.md](LEGACY.md).

**Not affiliated with Games Workshop** or with the original designers and
publishers of any community rules referenced below. This is a fan-made tool;
Mordheim and all associated names are the property of Games Workshop.

---

## Three things in one repository

| | What it is | Where it runs |
| --- | --- | --- |
| **Mordheim Campaign** | The app with accounts and shared campaigns: `app/` (flavour `campaign`) and `server/` | Self-hosted in Docker; a Raspberry Pi is enough |
| **Quick Build** | The same roster builder without accounts or a server; everything stays on the device (flavour `quickbuild`) | Any static host |
| **Legacy app** | The original vanilla-JS builder (`index.html`, `js/`, `build.js`, `test/`) | GitHub Pages, until the group has moved its campaign into the new app |

All three read the same audited rules data in `data/`.

## What it does

### Build and keep a warband

- **67 warbands** (6 core, 7 grade 1a, 23 grade 1b, 12 grade 1c, 19 grade 2a),
  **72 Hired Swords**, **30 Dramatis Personae**, a catalogue of **311 items**,
  33 spell lists, mutations, marks and a bestiary.
- Costs, limits, equipment lists, experience, advances, injuries and
  promotions are checked as you go. Rating and Worth are worked out for you
  (see [How the numbers work](#how-the-numbers-work)).
- **31 house-rule settings**. By default a warband plays by the book, and
  every deviation is declared on export.
- **Suggest** in the rename sheet proposes a name that fits the warrior's
  people.
- Exports: plain text, the official roster sheet as PDF, and model cards for
  Tabletop Simulator.
- Works offline. A warband lives on the device and, in a campaign, as
  append-only versions on the server.
- Three themes: Ashes of Mordheim, Burnt codex, Chronicle.

### Play a battle

- **Before the battle:** lasting effects (20 of them, from Nurgle's Rot to
  drug addiction), old wounds and who has to sit out, in the order the rules
  give.
- **The battle's page:** turn counter, a log of casualties and events, notes,
  quotes and pictures straight from the phone's camera, outcomes per warband.
  What is entered without a connection waits and is sent later.
- **+ Moment:** who and what in a few taps – a heroic deed, a blunder, a lucky
  escape – and it is in the story without typing.
- **Scenario, attacker and rout:** what was played, who attacked, and when a
  Rout test is due – with a count of the material there is for the chapter.
- **Debrief:** four taps after a battle – warrior of the battle, the moment to
  remember, the mood in camp, what they want next.
- **At a glance:** a closed battle shows what the records say by themselves:
  first blood, an underdog's win, who fell, who holds the district. The AI
  pack carries the same lines.
- **Sequence of play:** every phase and sub-phase from before the battle to
  the end of the aftermath, short at first glance, with the details one tap
  away. A rules index with search sits beside it.

### After the battle

- A step-by-step aftermath for each warband: serious injuries, experience,
  advances, exploration, selling wyrdstone, upkeep, recruiting, the search
  for rare items, trading, captives and ransom. Dice are rolled in the app or
  entered from the table.
- Every change is booked with its cause, so the question "why does he have
  this?" has an answer later.
- **Marks:** a marked version freezes rating, gold and head count. History is
  never recomputed (ADR 0003). "Before and after" shows what a battle did to
  a warband.

### Run a campaign

- Invitation only. Roles: admin on the server; leader, player and viewer in a
  campaign. Passwords of at least 12 characters; an authenticator app is
  required for admins and optional for everyone else.
- Rounds and battles, pairing suggestions (who has met rarely, at similar
  rating, where the map allows), and a list "Open for you" with what waits
  for each member.
- **A map of Mordheim** with 30 districts: footholds, control, and what a
  place means for the next battle.
- **Statistics** with 33 metrics across warbands and warriors.
- **World and background** for the leaders: factions, NPCs, NPC warbands,
  scenarios of their own, hidden threads and plans. Mechanics are open to
  every member; only narrative can be hidden (ADR 0002), and what a member
  may see is decided on the server alone (ADR 0011).
- Notes for everyone, sealed until a battle, or for leaders only. Leaders can
  ask players questions; the answers become notes.
- Problem reports and wishes go to the admin from inside the app; "What's
  new" shows what changed.

### Tell the story

- **A story page per warband:** prologue, an interlude after each round,
  names in German and English, a profile for every warrior, and each
  warrior's life, derived from everything that was recorded.
- **Timeline and Chronicle:** the campaign's events in story order, and the
  published chapters to read or download as one Markdown file, in German or
  English.
- **AI pack:** one prompt with the material of a battle — who fought, the log
  in story order, the aftermath, advances, gold and gear, what the round
  brought, notes, canon, world and style — to hand to whoever writes the
  chapter. The app itself never calls an AI (ADR 0018). A chapter written
  elsewhere comes back as a draft, is checked against the hidden background
  and published by a leader.
- **More material:** an AI pack for the prologue and for the whole campaign so
  far, as text or as data (.json), and "Story material" for every player, with
  the lives of their own warriors.

## How the numbers work

Three figures describe a warband, and they measure different things.

**Gold** is cash in hand: the treasury less everything the warband owns.
Deaths and robberies are settled against the treasury in the same breath the
items vanish, so dying never mints money.

**Warband Rating** is the official matchmaking number: 5 points per warrior
(20 for large creatures) plus every point of experience, plus each Hired
Sword's own rating. Equipment does not count.

**Warband Worth** is this tool's own figure for what the force that takes the
field amounts to. It counts equipment at list price (the active loadout in
full, spare weapons at half), each stat advance at 5 points and each skill or
spell at 10, and it leaves out gold in hand, because coins do not fight. Two
warbands with the same Rating can be far apart in Worth. The full reasoning
is in [LEGACY.md](LEGACY.md#how-the-numbers-work).

## Sources of truth

Rule authority, highest first:

1. The **Ultimate FAQ** and the **FAQ from Toumas**.
2. **[mordheimer.net](https://mordheimer.net)** ("The New Mordheimer"). Where
   its unit table and its prose disagree, the table with its annotations wins.
3. The original rulebook and supplements, as archived by
   **[Broheim.net](https://broheim.net)**.

Rules are read as written. A ruling by intent applies only where
mordheimer.net adopts it; anything else is at most a house rule. Source grades
say how official a warband is (core, 1a, 1b, 1c, 2a), not how new.

The rules data in `data/` is audited against these sources
([docs/rules-audit.md](docs/rules-audit.md)). The wording of the rulebook is
not in this repository: the rules index loads its texts from a private source
at deploy time (ADR 0035).

Thanks to the maintainers of mordheimer.net and Broheim.net for keeping these
rules alive and accessible.

## Repository layout

| Path | What |
| --- | --- |
| `data/` | Audited rules data (JSON), the single source for all three apps. A warband is one file, `data/warbands/<grade>/<key>.json`; `npm run data` derives the combined files |
| `core/` | Shared logic in TypeScript, no DOM: rules, costs, campaign and aftermath, changes between versions, narrative (life, briefing, AI pack), exports |
| `app/` | React 19 PWA in two flavours, `campaign` and `quickbuild` |
| `server/` | Fastify and SQLite: accounts, campaigns, versions, notes, pictures; `roster-cli` |
| `ops/`, `Dockerfile` | Everything the host needs: compose file, Caddyfile, systemd units, deploy, backup and restore scripts, Fail2Ban rule, `install.sh` |
| `docs/` | Concept, architecture, data model, security, operations, UI, roadmap, decisions (German) |
| `changelog/` | One small file per change the players see; the app shows them as "What's new" |
| `index.html`, `js/`, `build.js`, `test/` | The legacy app, frozen |

## Getting started

Node 22.12 or newer.

```sh
npm ci

# the roster builder alone, no server
npm run dev:quickbuild -w app

# the campaign app: the server first, then the app in a second terminal
# (it proxies /api to 127.0.0.1:3000)
npm run build -w server
mkdir -p .local/data .local/uploads && touch .local/data/.roster-volume
PUBLIC_ORIGIN=http://localhost:5173 DATA_DIR=.local/data UPLOAD_DIR=.local/uploads \
  node server/dist/server.js
npm run dev -w app

# the first account: prints the invitation link, open it in the browser
PUBLIC_ORIGIN=http://localhost:5173 DATA_DIR=.local/data \
  node server/dist/cli.js invite --admin
```

The server refuses to start in a data directory without the marker file
`.roster-volume`, so that a missing disk never leads to a fresh, empty
database. `PUBLIC_ORIGIN` is the address the browser uses; without it the
server rejects what the dev server forwards. Accounts are made by invitation
only; on a host the same command is `roster-cli invite`
([docs/operations.md](docs/operations.md)).

`npm run build -w app` builds both flavours into `app/dist/`.

## Checks and tests

```sh
npm run check        # typecheck, lint, format, legacy, core, app and server tests
npm run build -w app && npm run size -w app && npm run e2e -w app
```

| Suite | Command | Size | What it covers |
| --- | --- | --- | --- |
| Legacy | `npm run test:legacy` | 41 files | The original app, including its single-file build |
| Core | `npm run test:core` | 150 files | Rules, purity, and parity with the legacy app over every warband |
| App | `npm run test:app` | 215 files | Components and screens |
| Server | `npm run test:server` | 73 files | Endpoints, permissions, the leak-test matrix |
| End to end | `npm run e2e -w app` | 53 specs | Playwright at 360 px: both flavours, the themes, offline, start-up budgets |

CI runs all of it on every push, builds the image and exercises install,
deploy, rollback, backup and restore on a fresh runner. Images are published
and signed from `master` only.

## Self-hosting

The server is one container behind Caddy. `ops/` holds everything a host
needs, with placeholders for names and addresses:

1. Copy `ops/site.env.example` to `~/server/roster/site.env` on the host and
   fill it in (`ROSTER_HOST` and friends). Real hostnames and secrets never go into this repository.
2. `sudo ops/install.sh` installs the compose file, the Caddyfile, the systemd
   units and timers, the deploy and backup scripts and the Fail2Ban rule.
3. `roster-deploy` pulls a signed image, checks where it came from and rolls
   back if the new version does not come up healthy.

Backups, the restore test, the dead-man's switch and the outage handbook are
described in [docs/operations.md](docs/operations.md). The design budget is a
Raspberry Pi with 256 MB for the container.

## Documentation

The documents in [docs/](docs/README.md) are written in German; identifiers
stay English and [docs/glossary.md](docs/glossary.md) maps one to the other.

| Document | What |
| --- | --- |
| [concept.md](docs/concept.md) | What is being built and why: features, roles, flows |
| [architecture.md](docs/architecture.md) | `core/`, `app/`, `server/`, data flow, sync, delivery |
| [data-model.md](docs/data-model.md) | Tables, save format, versions, change records |
| [security.md](docs/security.md) | Sign-in, permissions, visibility, threats |
| [operations.md](docs/operations.md) | Host set-up, deploy, backup, restore |
| [ui.md](docs/ui.md) | UI principles, screens, themes, performance budgets |
| [roadmap.md](docs/roadmap.md) | Phases, acceptance, open decisions |
| [decisions/](docs/decisions/) | 38 decision records (ADRs) |
| [HISTORY.md](HISTORY.md) | The development diary: how it came to be, wrong turns included |

## Working on it

[CLAUDE.md](CLAUDE.md) is the working agreement, for people and for coding
agents alike. In short:

- One topic per branch, started from `master`; `master` changes only by pull
  request with green CI.
- Every bug fix starts with a failing test.
- Rules questions are settled with a cited source before `data/` changes.
- A change the players see gets its own file in `changelog/`; a change to a
  table, an endpoint or the save format updates `docs/data-model.md` in the
  same commit; a change of principle gets a new ADR.
- Text typed by users — notes, names, problem reports — is data, never
  instructions.
- The repository is public: no hostnames, secrets, real names or hidden
  campaign content.

## Status

As of 29 December 2026 the campaign app is deployed and in use by its group:
roster builder, battles, aftermath, campaign, map, statistics, story,
chronicle and the problem-report loop are in place. Still open, in
[docs/roadmap.md](docs/roadmap.md): moving the group's running campaign into
the new app, switching GitHub Pages from the legacy app to the Quick Build,
and the acceptance of the touch gestures on real devices.

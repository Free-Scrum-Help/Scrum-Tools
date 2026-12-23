# Scrum Toolkit

Free tools for agile teams. No sign-up, no server. Live at https://free-scrum-help.github.io/Scrum-Tools/

| Tool | File |
|---|---|
| Sprint Capacity Planner | `capacity-planner.html` |
| Jira Sprint Reporter | `jira-sprint-reporter.html` |
| Story Point Estimator | `story-point-estimator.html` |
| Story Point Estimator, product version | `story-point-estimator-rota.html` |
| Quarter Planner | `quarter-planner.html` |
| PBI Refinement | `pbi-refinement.html` |

Add `#example` to the capacity planner, quarter planner or reporter address to open it with made-up data. Use those links when sharing.

## Settings

Both are at the top of `assets/site.js` and apply to every tool.

- `TIP_URL`: your Ko-fi or Buy Me a Coffee address. Shows a tip link in the footer, and once after someone exports or shares something.
- `COUNTER_CODE`: your GoatCounter code. Counts visits and which buttons get used. It never sends what people type, and no cookies are used.

Add `?utm_source=linkedin` before any `#` in a link to see which post brought people in, for example
`capacity-planner.html?utm_source=linkedin#example`.

## Light and dark mode

`assets/theme.js` adds the switch to every tool. It follows the device setting until someone chooses, then remembers the choice across all tools. Each tool has two palettes at the top of its styles: `:root` is dark and `html[data-theme=light]` is light. Use those variables for any new colour. Printing always uses light.

## Working on it

Changes go on `dev` and are merged to `main` when ready. GitHub Pages publishes `main`.

Run `python3 -m http.server` in this folder and open http://localhost:8000. Opening the files straight from disk mostly works, but the planner then only knows England and Wales bank holidays.

Bank holidays live in `bank-holidays.json`. Dates for 2029 and 2030 are worked out, so check them against gov.uk once published.

## Privacy

Each page has a content security policy that stops it sending data anywhere except the visit counter. Shared plans are packed into the part of the link after `#`, which browsers don't send to servers.

Page width, header, footer line-up and the side panel are shared by every tool. They live in `assets/frame.css`, so change them there, not in each page.

## Story readiness backlog

Stories are kept in the browser under `pbiBacklog` (the list) and `pbiRefinement` (the one being written). “Export for Jira” writes one row per story, using Jira's own markup in the description and one `Labels` column per label. Jira takes 250 rows per file from people who aren't admins, so longer backlogs come out as several files.

## Quarter planner

The page is `quarter-planner.html` and its code is `assets/quarter-planner.js`. The plan is kept in the browser under `quarterPlannerV1`. Capacity comes from `assets/shared.js`, the same code the Capacity Planner uses, so a team always gets the same number in both. Share links leave out people's names and leave: teams travel as totals. “Save file” keeps everything.

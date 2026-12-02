# Phase 4.1–4.4 data quality audit

This snapshot predates the [Phase 4 remediation](phase-4-remediation.md).

Supabase snapshot taken December 2, 2026, Hong Kong time. Counts are for populated fields. Player-season observations are provider rows and one player can appear in multiple seasons.

| Player field | Before | After |
| --- | ---: | ---: |
| Canonical profiles | 11,292 | 11,292 |
| Date of birth available for age | 11,129 | 11,129 |
| Nationality | 11,239 | 11,260 |
| Primary position | 11,273 | 11,284 |
| At least one listed club snapshot | 11,292 | 11,292 |
| Height | 0 | 10,008 |
| License-checked photographs | 0 | 4,765 |
| Season statistics rows | 20,170 | 20,338 |
| Appearances | 19,617 | 19,632 |
| Goals | 20,088 | 20,101 |
| Assists | 0 | 180 across 160 distinct players |
| Season minutes | 0 | 221 |
| Goals per 90 / assists per 90 | 0 / 0 | 155 / 20 |
| Passes, shots, dribbles, tackles, saves, xG, xA and percentiles | 0 each | 0 each |

| Competition | Latest stored season or edition | Squad players | Height | Photograph | Assist rows added across all editions |
| --- | --- | ---: | ---: | ---: | ---: |
| Brazilian Serie A | 2026 | 387 | 375 | 225 | 0 |
| Bundesliga | 2026/27 | 451 | 445 | 233 | 0 |
| Champions League | 2026/27 | 460 | 449 | 281 | 0 |
| Championship | 2026/27 | 653 | 627 | 206 | 0 |
| Eredivisie | 2026/27 | 273 | 245 | 132 | 0 |
| European Championship | 2024 | 622 | 466 | 386 | 150 |
| La Liga | 2026/27 | 306 | 305 | 155 | 0 |
| Ligue 1 | 2026/27 | 366 | 350 | 106 | 0 |
| Premier League | 2026/27 | 568 | 555 | 328 | 0 |
| Primeira Liga | 2026/27 | 445 | 432 | 107 | 0 |
| Serie A (Italy) | 2026/27 | 509 | 501 | 247 | 0 |
| World Cup | 2026 | 1,222 | 713 | 617 | 30 |

The latest squad snapshots represent 4,953 distinct players overall, with 4,190 heights and 2,035 photos. A player can appear in multiple competitions. The snapshots cover only squads present in the archive and can differ from the latest club registration after a transfer. Fixtures exist in all 65 stored seasons, squads in 64, team season statistics in 59 and calculated standings in 58. The [initial season matrix](phase-4-coverage.md) shows the gaps in historical schedule coverage.

## Findings by page

| Page | Cause and fix | Remaining gap |
| --- | --- | --- |
| Players | The importer had skipped heights and later roster facts, and there was no photo verification or rendering. Exact identity matches recovered available fields. The API had used internal season IDs to order stats. It now uses season year. Profiles show an attributed lazy-loaded photo, height, listed club and a season filter. | Birth dates and some nationality, positions and heights remain unknown. Every profile has a listed historical club, with varying freshness. Photos without an exact match and acceptable file rights use an avatar. |
| Teams | Every team had lacked badge metadata. The import matched club placements and checked Commons file rights, yielding 11 badges for 426 teams. Squad, season statistics and home/away splits still use the underlying records. | Most candidate official crests lack an approved Commons file. Team-derived totals reflect the scored match archive, and advanced team data is unavailable. |
| Matches | The lineup view omitted usable shirt numbers and listed positions from the matching tournament squads. The public view now enriches them where the match, team, player and season agree. There are 4,025 lineup records with both fields and 1,824 player-match minute observations. | The minute calculations apply to coherent records in the World Cup archives and exclude stoppage time. Other lineup data, tactical formations, injuries and shot coordinates have insufficient cleared source coverage. |
| Leagues | The assist filter worked but queried an entirely unpopulated field. Explicit edition records now populate the assist leaderboard, and attribution appears beside the observation. Calculated league tables keep their methodology label. | Complete domestic and Champions League assist feeds and official standings remain unavailable. Unlisted players stay unknown. Partial leaderboards reflect only the records collected. |

## Sources and restrictions

- Published assists cover Euro 2020 (82 records), Euro 2024 (68), World Cup 2022 (10) and World Cup 2026 (20). Match-lineup timing yielded 201 season observations after published values took precedence, while 20 season minute values are published. The original Wiki revisions travel with the observations. [Euro 2020](https://en.wikipedia.org/wiki/UEFA_Euro_2020_statistics?oldid=1373240752), [Euro 2024](https://en.wikipedia.org/wiki/UEFA_Euro_2024_statistics?oldid=1368094475), [World Cup 2022](https://fr.wikipedia.org/wiki/Statistiques_de_la_Coupe_du_monde_de_football_2022?oldid=238631855), [World Cup 2026](https://fr.wikipedia.org/wiki/Coupe_du_monde_de_football_2026?oldid=241054013), [OpenFootball World Cup](https://github.com/openfootball/worldcup.json).
- Heights come from the pinned OpenFootballBase archive, using Wikipedia infoboxes or OpenFootball when available. The archive's candidate photo links carry no reusable rights grant. Each imported image has a corresponding verified Commons file, license, and attribution where required. The database holds URLs and attribution metadata. None of the 12 competition marks passed those checks. [OpenFootballBase release](https://github.com/florentfougeres/OpenFootballBase-Data/releases/tag/data-1.38.0), [Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia).
- The pinned club archive produced no safely matched in-scope season assists. The checked domestic Wikipedia season pages did not provide assist tables. StatsBomb and IMPECT offer selected research datasets, but persistent use and public redistribution for this platform are unverified. Openplay's underlying data rights are unresolved. Authenticated football API feeds retain their existing restrictions. [StatsBomb Open Data](https://github.com/hudl/open-data), [IMPECT Open Data](https://github.com/ImpectAPI/open-data), [Openplay licensing question](https://github.com/nlbair/openplay/issues/2).
- Missing observations remain null. New photo metadata preserves public read-only access through the API and private storage through row-level security. Database size including indexes was approximately 64 MB after enrichment, below the 350 MB import warning.

# Phase 4.1–4.4 remediation

Supabase snapshot measured December 2, 2026, Hong Kong time. The baseline was captured before database changes on GitHub commit `193bfe8`. Coverage counts indicate populated fields. A recorded zero is included and a null is excluded.

- Fixture coverage rose from **65 to 74 of 74** expected competition-seasons. Total fixtures rose from **22,402 to 24,611**, and fixtures with recorded results rose from **19,519 to 21,774**.
- Canonical players changed from **11,292 to 11,290** after merging two verified identities. Their old profile links redirect to the retained records. Licensed player portraits grew from **4,765 to 4,789**. Commons supplied 24 additional file-level licensed portraits from 500 already-mapped Wikidata identities.
- Player match-minute rows grew from **1,824 to 21,513**. The database including indexes measured **79.85 MB**, below the 350 MB warning and 450 MB stop thresholds.

## Competition coverage

Each row counts a player once per competition and season when there is a squad entry or a season statistic. A portrait can count in multiple seasons.

| Competition | Player-seasons | Appearances | Goals | Minutes | Assists | Photos |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Brazilian Serie A | 871 → 871 | 398 → 398 | 398 → 398 | 0 → 0 | 0 → 0 | 526 → 526 |
| Bundesliga | 3,179 → 3,179 | 2,462 → 2,462 | 2,463 → 2,474 | 0 → 160 | 0 → 0 | 2,156 → 2,168 |
| Champions League | 460 → 460 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 281 → 282 |
| Championship | 5,017 → 5,017 | 4,072 → 4,072 | 4,073 → 4,073 | 0 → 0 | 0 → 0 | 1,992 → 2,008 |
| Eredivisie | 2,527 → 2,527 | 1,211 → 1,211 | 1,211 → 1,211 | 0 → 0 | 0 → 0 | 1,548 → 1,561 |
| European Championship | 1,245 → 1,245 | 0 → 0 | 0 → 0 | 0 → 0 | 150 → 150 | 761 → 762 |
| La Liga | 2,841 → 2,841 | 1,908 → 1,908 | 1,908 → 1,908 | 0 → 0 | 0 → 0 | 1,745 → 1,748 |
| Ligue 1 | 3,177 → 3,177 | 2,025 → 2,025 | 2,025 → 2,025 | 0 → 0 | 0 → 0 | 1,254 → 1,268 |
| Premier League | 4,206 → 4,206 | 3,485 → 3,485 | 3,486 → 3,510 | 0 → 179 | 0 → 0 | 2,772 → 2,787 |
| Primeira Liga | 2,235 → 2,235 | 882 → 882 | 882 → 882 | 0 → 0 | 0 → 0 | 814 → 818 |
| Serie A (Italy) | 3,979 → 3,979 | 2,593 → 2,593 | 2,594 → 2,594 | 0 → 0 | 0 → 0 | 2,330 → 2,339 |
| World Cup | 2,053 → 2,053 | 431 → 664 | 897 → 1,667 | 221 → 372 | 30 → 30 | 1,098 → 1,102 |

## Source coverage

Statistics here count provider rows. Independently sourced observations can appear on separate rows. Where a provider row was enriched with an observation from another source, its citation travels with the individual measurement.

| Provider | Season rows | Appearances | Goals | Minutes | Assists |
| --- | ---: | ---: | ---: | ---: | ---: |
| openfootball | 962 → 2,136 | 419 → 997 | 886 → 1,873 | 210 → 702 | 12 → 12 |
| openfootballbase | 19,208 → 19,208 | 19,201 → 19,201 | 19,204 → 19,204 | 0 → 0 | 0 → 0 |
| openligadb | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| wikipedia-squads | 168 → 168 | 12 → 12 | 11 → 11 | 11 → 11 | 168 → 168 |

All 180 populated assists retain their pinned Wikipedia revision attribution, including any attached to an OpenFootball row. The ingestion rejects repeated copies of the same cited statistic. No assist was inferred from a goal or a lineup.

All profile photos in this import are from Wikimedia Commons. These counts group attributed photographs by the primary identity provider.

| Identity provider | Profiles | Photos |
| --- | ---: | ---: |
| openfootball | 682 → 682 | 154 → 154 |
| openfootballbase | 9,984 → 9,984 | 4,480 → 4,504 |
| Total | 11,292 → 11,290 | 4,765 → 4,789 |
| wikipedia-squads | 626 → 624 | 131 → 131 |

## Licensed data and limits

- The CC0 backfill added all 2,209 scored fixtures in its nine files. It covered 125 fixtures each in Champions League 2020/21–2023/24, 189 in Champions League 2025/26, and 380 per year in Brazilian Série A 2021–2024. These files supplied results and archive dates. Kickoff times stay unavailable where the source time zone is unverified. [Champions League archive](https://github.com/openfootball/champions-league/tree/abfaeddc2ee3d14f99ecc163c9ddb46cb4d67cef), [Brazilian archive](https://github.com/openfootball/south-america/tree/f51b2dcf5e0fab9f0abd5206ab8c24a413e67277/brazil).

- The only two richer league-season pilots were the **Premier League 2025/26** and **Bundesliga 2025/26**. Both used public CC0 snapshots. Fixture linking covered 380/380 and 306/306 respectively. Lineups, events, and derived nominal minutes are partial because match records and identity mapping vary. Neither archive carries season assists, shot coordinates or advanced player statistics. [Premier League file](https://github.com/openfootball/football.json/blob/e6744429ee395bc86f247348c6184bb08d4eb361/2025-26/en.1-full.json), [Bundesliga file](https://github.com/openfootball/football.json/blob/e6744429ee395bc86f247348c6184bb08d4eb361/2025-26/de.1-full.json), [license](https://github.com/openfootball/football.json/blob/e6744429ee395bc86f247348c6184bb08d4eb361/LICENSE.md).

| Pilot season | Fixtures with minutes | Player match-minute records | Player season-minute records |
| --- | ---: | ---: | ---: |
| Bundesliga 2025/26 | 291/306 | 6,961 | 160 |
| Premier League 2025/26 | 366/380 | 10,103 | 179 |

- The World Cup archives supplied fixture detail for 64/64 fixtures in 2022 and 104/104 in 2026. Across the database, there are 693 lineup-derived season-minute observations and 20 published ones. Nominal timings exclude stoppage time and require sufficient lineup evidence or agreement with the exact team-season published appearance count. There are 445 goals-per-90 and 20 assists-per-90 observations. 0 goals percentiles and 0 assists percentiles met the requirements at this snapshot. Percentiles require at least 20 distinct eligible players for the same competition-season, position, source, statistic, and minutes method. [World Cup archive](https://github.com/openfootball/worldcup.json/tree/80111f3af1dc58cadda66ac90f139cd440ad1dd4).

- Additional club assists and advanced statistics remain unavailable. The four existing tournament revisions were reused within their previously cleared scope. Broader Wikipedia-derived tables need source-by-source provenance and reuse review. No authenticated football API was used. API-Football free-season access and retention/redistribution for the intended public database were not established together. Football-Data.org free access focuses on fixtures, results and tables. [Wikimedia reuse terms](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use), [API-Football terms](https://www.api-football.com/terms), [Football-Data.org plans](https://www.football-data.org/pricing).

- Commons portraits are stored as attributed URLs and licence metadata. Missing photographs use the existing avatar. [Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia).

## Regression and roadmap

Kevin De Bruyne’s profile resolves to one player. The 2022 World Cup now shows three appearances and 270 nominal minutes. The 2026 World Cup shows one goal in 386 nominal minutes, or 0.23 goals per 90. The 66th-minute goal and 72nd-minute substitution are linked to the New Zealand match from his profile. His two published Euro 2020 assists retain their source. Premier League and Serie A assists remain unavailable. [FIFA match report](https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/new-zealand-belgium-match-report-highlights).

Phase 4.5 and Phase 3.9 financial integration remain in the roadmap backlog.

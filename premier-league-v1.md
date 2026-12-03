# Premier League V1 coverage and roadmap

Database audit on 3 December 2026, Hong Kong time. Public coverage starts at 2020/21. The fixture archive includes 2010/11, but the reviewed sources do not cover ten additional seasons of sufficiently complete, redistributable player statistics. The public database views apply the configured competition and starting season before search, filters or pagination. The eleven other competitions remain in the private archive.

## Season audit

Counts compare the pre-V1 database with the first V1 import, before subsequent scheduled refreshes. Each player counts once per season. “Known” includes players with a squad, season statistic or verified participation. “Active” requires positive appearances or goals, or evidence of taking part in a match. A known field means at least one verified club observation for that player-season. Transfers can have multiple club rows. An observed zero counts as known. The active percentages measure completeness within identified participants. An independent census of everyone who played is still missing.

| Season | Known players | Confirmed active | Appearances known | Goals known | Minutes known (active) | Licensed photos (known) | Active coverage: appearances / goals / minutes / assists |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2026/27 | 568 → 573 | 376 → 381 | 444 → 449 | 444 → 449 | 0 → 0 | 331 → 364 | 100.0% / 100.0% / 0.0% / 0% |
| 2025/26 | 559 → 592 | 481 → 514 | 466 → 499 | 490 → 532 | 179 → 206 | 350 → 389 | 86.8% / 91.2% / 40.1% / 0% |
| 2024/25 | 599 → 632 | 449 → 483 | 504 → 538 | 504 → 538 | 0 → 0 | 393 → 425 | 100.0% / 100.0% / 0.0% / 0% |
| 2023/24 | 617 → 661 | 454 → 498 | 514 → 558 | 514 → 558 | 0 → 0 | 396 → 438 | 100.0% / 100.0% / 0.0% / 0% |
| 2022/23 | 625 → 658 | 449 → 482 | 527 → 560 | 527 → 560 | 0 → 0 | 437 → 469 | 100.0% / 100.0% / 0.0% / 0% |
| 2021/22 | 611 → 641 | 429 → 459 | 503 → 533 | 503 → 533 | 0 → 0 | 438 → 465 | 100.0% / 100.0% / 0.0% / 0% |
| 2020/21 | 627 → 650 | 427 → 451 | 527 → 551 | 528 → 552 | 0 → 0 | 442 → 466 | 100.0% / 100.0% / 0.0% / 0% |

| Season | Birth date | Height | Nationality | Position | Clubs with squads / participating clubs | Fixtures / scored results |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026/27 | 571 | 560 | 573 | 573 | 20/20 | 380/45 |
| 2025/26 | 590 | 582 | 592 | 592 | 20/20 | 380/380 |
| 2024/25 | 629 | 623 | 632 | 632 | 20/20 | 380/380 |
| 2023/24 | 656 | 649 | 661 | 661 | 20/20 | 380/380 |
| 2022/23 | 655 | 646 | 652 | 658 | 20/20 | 380/380 |
| 2021/22 | 639 | 635 | 637 | 641 | 20/20 | 380/380 |
| 2020/21 | 649 | 645 | 650 | 650 | 20/20 | 380/380 |

The 30 distinct clubs include promoted and relegated teams. All seven seasons have 20 calculated standings rows. The latest scored fixture was 20 September 2026. A successful refresh can still leave the current season behind the real schedule.

2025/26 has partial player lineups and events across 380 matches. Card events were observed in 366 fixtures. Season card totals remain unavailable where complete player attribution is uncertain. Reconciliation with transferred players added or updated 213 lineup rows, 221 event rows, 205 match-minute rows and 31 season-minute rows. Verified starts are available on 210 player–club rows. There are 207 sourced goals-per-90 rows, including 115 with a separately cited numerator, and 20 qualifying goals percentile rows. Other V1 seasons lack a reviewed detailed match archive. No season has verified assists, assists per 90, player shots or shooting accuracy, passing accuracy or chances created, xG/xA, progressive passing or carrying, dribbling, defensive or goalkeeper totals, or team match formations in the reviewed records. The 90% minutes and assists targets remain open. The next quality gate is 95% verified appearances and goals and 90% minutes and assists **in each season**, followed by an independent roster completeness check.

## Sources and repeatability

- Fixtures, scores and supported match details come from CC0 OpenFootball. The current-season job reads the file revision, verifies a complete home/away schedule and updates only matching fixtures. Reconcile a reviewed detailed season with `python scripts/football_tournament_stats.py --competition pl`. Lineup-derived minutes exclude stoppage time. [JSON archive](https://github.com/openfootball/football.json), [English source](https://github.com/openfootball/england).
- `scripts/football_public_players.py --archive PATH` checks the pinned OpenFootballBase release hash. It matches Wikidata player and club identities, season, league and cited appearance records even when a mid-season move is absent from a squad snapshot. This recovered 246 player–club–season rows. Each row retains its Wikipedia revision. [Player archive and licensing](https://github.com/florentfougeres/OpenFootballBase-Data/releases/tag/data-1.38.0).
- `scripts/football_public_portraits.py` scans missing portraits from recent squads first. It checks the Wikidata P18 identity and Commons file rights, author and source page. Its first 140 identity checks yielded 30 additional licensed portraits. A shared player's portrait can improve several seasons. [Commons reuse terms](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia).
- Quiz FC publishes a CC BY-SA appearances/goals file with revision attribution and explicitly excludes assists. Its direct file download returned HTTP 403 during the audit. An older independent archive ends in 2017/18. Neither fills the recent assists gap. Official PL/FPL and third-party API redistribution rights have not been established for bulk publication through this API. No commercial football API quota was consumed. [Quiz FC credits](https://quiz-fc.com/credits/), [historical archive](https://github.com/pssguy/epldataBackUp), [Premier League terms](https://www.premierleague.com/en/terms-and-conditions), [API-Football terms](https://www.api-football.com/terms).
- Reproduce the coverage tables with `scripts/premier_league_coverage.sql`. The release audit compared 146,496 season, fixture, team, squad, statistics, event and lineup rows tied to the other eleven competitions. Their count and full-row fingerprint matched before and after. Existing ingestion adapters remain available.

## Roadmap

V1 focuses on Premier League data quality. V2 expands to England, Spain, Germany, Italy and France. V3 restores the full twelve-competition public scope after separate coverage and licence reviews.

All ten development phases remain in scope. Phases 1–2 provide the foundation, design system and application shell. Phase 3 covers data, infrastructure and updates, with **3.9 financial integration deferred**. Phase 4 stays at **4.1–4.4** for player, team, match and league quality review. **4.5 is gated on that review.** The Phase 5–10 backlog retains comparisons, weighted rankings, scouting, financial and valuation features, machine learning, the AI chatbot and release work. No later phase was started by this scope change.

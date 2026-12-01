"""Bounded, read-only diagnostics for Football-Data.org and API-Football."""

import argparse
import json
import re
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import Lock
from datetime import datetime, timezone
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 20
TARGETS = (
    ("Premier League", "PL", 39), ("La Liga", "PD", 140),
    ("Bundesliga", "BL1", 78), ("Serie A (Italy)", "SA", 135),
    ("Ligue 1", "FL1", 61), ("Champions League", "CL", 2),
    ("World Cup", "WC", 1), ("European Championship", "EC", 4),
    ("Championship", "ELC", 40), ("Eredivisie", "DED", 88),
    ("Primeira Liga", "PPL", 94), ("Brazilian Serie A", "BSA", 71),
)
KEY_NAMES = ("FOOTBALL_DATA_API_KEY", "API_FOOTBALL_KEY")


def keys_from_file():
    keys = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8-sig").splitlines():
        match = re.fullmatch(r"\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*", line)
        if not match or match[1] not in KEY_NAMES:
            continue
        value = match[2]
        if value.startswith(("'", '"')):
            value = value.split(value[0], 2)[1]
        else:
            value = value.split("#", 1)[0].strip()
        if value and re.fullmatch(r"[A-Za-z0-9._-]+", value):
            keys[match[1]] = value
    return keys


def git_secret_safe():
    def status(*args):
        return subprocess.run(
            ["git", *args], cwd=ROOT, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, check=False,
        ).returncode
    return (
        status("check-ignore", "-q", "--", ".env.local") == 0
        and status("ls-files", "--error-unmatch", "--", ".env.local") == 1
    )


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def numeric(value):
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    if isinstance(value, str) and re.fullmatch(r"\d{1,9}", value):
        return int(value)
    return None


def object_at(value, *path):
    for key in path:
        if not isinstance(value, dict):
            return None
        value = value.get(key)
    return value


class Probe:
    def __init__(self, key, base, header, interval=0, max_requests=LIMIT):
        self.key = key
        self.base = base
        self.header = header
        self.interval = interval
        self.max_requests = max_requests
        self.opener = build_opener(NoRedirect())
        self.last_start = 0.0
        self.count = 0
        self.stop = ""
        self.log = []
        self.outcome = ''
        self.authenticated = False
        self.season_hints = set()

    def get(self, label, path, params=None):
        self.outcome = ''
        if self.stop or self.count >= self.max_requests:
            self.log.append(f"- {label}: not tested ({self.stop or 'local request cap'}).")
            return {}
        time.sleep(max(0, self.interval - (time.monotonic() - self.last_start)))
        query = f"?{urlencode(params)}" if params else ""
        request = Request(self.base + path + query, headers={
            self.header: self.key, "Accept": "application/json",
            "User-Agent": "FootballAnalyticsDiagnostics/1.0",
        })
        self.last_start = time.monotonic()
        self.count += 1
        try:
            try:
                response = self.opener.open(request, timeout=20)
            except HTTPError as error:
                response = error
            with response:
                status = response.code
                headers = response.headers
                raw = response.read(24_000_001)
        except (URLError, OSError, HTTPException):
            self.outcome = 'RF'
            self.stop = 'transport failure'
            self.log.append(f"- {label}: transport failure; no retry.")
            return {}
        try:
            data = json.loads(raw) if len(raw) <= 24_000_000 else {}
        except (ValueError, UnicodeError):
            data = {}
        data = data if isinstance(data, dict) else {}
        client = headers.get("x-authenticated-client", "").strip().lower()
        self.authenticated |= bool(client and client != "anonymous" and 200 <= status < 300)
        errors = data.get("errors")
        message = json.dumps(errors or data.get("message") or "").lower()
        quota_keys = (
            "x-requestsavailable", "x-requestcounter-reset",
            "x-ratelimit-requests-limit", "x-ratelimit-requests-remaining",
            "x-ratelimit-limit", "x-ratelimit-remaining", "retry-after",
        )
        quotas = {name: numeric(headers.get(name)) for name in quota_keys}
        remaining = [quotas[name] for name in (
            "x-requestsavailable", "x-ratelimit-requests-remaining", "x-ratelimit-remaining"
        )]
        if status == 429 or any(term in message for term in (
            "too many requests", "request limit", "rate limit", "reach the request",
        )):
            outcome = self.stop = "rate or request limit reached"
        elif status == 401 or any(term in message for term in (
            "invalid api key", "invalid token", "missing application key", "authentication failed",
            "token is invalid", "api key is not valid", "invalid authentication",
        )):
            outcome = self.stop = "authentication rejected"
        elif status == 403 or any(term in message for term in (
            "subscription", "free plan", "upgrade", "do not have access", "not available on your",
            "not allowed", "restricted",
        )):
            outcome = "access or subscription restriction"
            for start, end in re.findall(r"(20\d{2})\s*(?:to|-)\s*(20\d{2})", message):
                self.season_hints.update(range(int(start), int(end) + 1))
        elif status >= 400 or errors or not data or not 200 <= status < 300:
            outcome = "endpoint not found" if status == 404 else "provider or response error"
        else:
            outcome = "response received"
        if 0 in remaining and not self.stop:
            self.stop = "provider reported zero requests remaining"
        self.outcome = {
            "response received": "V",
            "access or subscription restriction": "SR",
            "endpoint not found": "RF",
        }.get(outcome, "RF")
        paging = object_at(data, "paging")
        extras = [f"{name}={value}" for name, value in quotas.items() if value is not None]
        if isinstance(paging, dict) and numeric(paging.get("total")) is not None:
            extras.insert(0, f"page={numeric(paging.get('current'))}/{numeric(paging['total'])}")
        rows = data.get("response")
        if isinstance(rows, list) and outcome == "response received":
            extras.insert(0, f"records={len(rows)}")
        self.log.append(f"- {label}: HTTP {status}, {outcome}" + (f" ({'; '.join(extras)})." if extras else "."))
        return data if outcome == "response received" else {}

    def fields(self, label, item):
        if isinstance(item, dict):
            names = sorted(k for k in item if self.key not in k and re.fullmatch(r"[A-Za-z][A-Za-z0-9_ -]{0,60}", k))
            if names:
                self.log.append(f"  - {label} fields: {', '.join(names)}.")

    def stat_names(self, label, entries):
        values = sorted({entry.get("type") for entry in entries if isinstance(entry, dict)
                         and isinstance(entry.get("type"), str)
                         and self.key not in entry["type"]
                         and re.fullmatch(r"[A-Za-z][A-Za-z0-9 %._-]{0,60}", entry["type"])})
        if values:
            self.log.append(f"  - {label}: {', '.join(values)}.")


def first(items):
    return next(iter(items or ()), {})


CATEGORIES = (
    ("fx", "Fixtures / results"), ("st", "Standings"), ("pp", "Player profiles"),
    ("ps", "Player stats"), ("tp", "Team profiles"), ("ts", "Team stats"),
    ("ga", "Goals / assists"), ("pa", "Passing"), ("sh", "Shooting"),
    ("dr", "Dribbling"), ("df", "Defending"), ("xg", "xG"), ("xa", "xA"),
    ("gk", "Goalkeeping"), ("adv", "Advanced metrics"), ("inj", "Injuries"),
    ("tr", "Transfers"), ("fee", "Transfer fees"), ("lu", "Lineups / formations"),
    ("ev", "Match events"), ("fin", "Financials / contracts"),
)
PROVIDERS = {
    "FD": ("Football-Data.org", "https://api.football-data.org/v4", "X-Auth-Token"),
    "AF": ("API-Football", "https://v3.football.api-sports.io", "x-apisports-key"),
}
EDITION_YEARS = {"WC": {2022, 2026}, "EC": {2020, 2024, 2028}}
CHECKPOINT = "<!-- PHASE31-COVERAGE-STATE\n"


def key_for(provider, code, year):
    return f"{provider}/{code}/{year}"


def row_delta(state, provider, code, year, **fields):
    state["cells"].setdefault(key_for(provider, code, year), {}).update(fields)


def seed_audit(previous):
    state = {"catalogue": {}, "flags": {}, "cells": {}, "done": {}, "samples": {}, "log": []}
    provider = None
    for line in previous.splitlines():
        if line.startswith("## Football-Data.org"):
            provider = "FD"
        elif line.startswith("## API-Football"):
            provider = "AF"
        elif provider and line.startswith("| "):
            fields = [column.strip() for column in line.strip("|").split("|")]
            for name, code, _ in TARGETS:
                if fields[0] == name and fields[1] == "yes":
                    years = [int(year) for year in re.findall(r"20\d\d", fields[3]) if int(year) >= 2020]
                    if provider == "FD" and code == "EC":
                        years = [2020 if year == 2021 else year for year in years]
                    state["catalogue"][f"{provider}/{code}"] = years
    row_delta(state, "FD", "PL", 2026, fx="V", st="V", ps="PA", ga="V", ts="PA", tp="PA", lu="PA")
    row_delta(state, "FD", "PL", 2023, fx="V")
    row_delta(state, "FD", "PL", 2024, fx="RF")
    row_delta(state, "AF", "PL", 2026, fx="SR")
    row_delta(state, "AF", "PL", 2024, fx="PA", st="V", pp="PA", ps="V", tp="PA", ts="V",
              ga="V", pa="V", sh="V", dr="V", df="V", xg="PA", gk="V", adv="PA",
              inj="V", tr="PA", lu="V")
    for result in ("FD/PL/2026", "FD/PL/2023", "AF/PL/2026", "AF/PL/2024"):
        state["done"][result] = "previous diagnostic"
    state["log"].append("- Previous evidence reused: Football-Data.org Premier League 2026/27 and 2023/24; API-Football 2024/25 endpoint samples and 2026/27 fixture restriction. API-Football previously confirmed active Free, 100/day and 10/min; player stats returned page 1 of 57.")
    state["log"].append("- Earlier API-Football 2024/25 fields included minutes, ratings, goals, assists, saves, key/total passes and accuracy, shots, tackles, interceptions, duels, take-ons and cards. Fixture stat keys included team xG and goals prevented, but the earlier diagnostic did not inspect values. Transfers exposed date, teams and type; fee amounts were not verified.")
    return state


def status_for(probe):
    return probe.outcome or "RF"


def availability(state, provider, code, year):
    if code in EDITION_YEARS and year not in EDITION_YEARS[code]:
        return dict.fromkeys(dict(CATEGORIES), "NA")
    cells = dict.fromkeys(dict(CATEGORIES), "AU")
    cells["fin"] = cells["xa"] = "NP"
    if provider == "FD":
        for category in ("inj", "tr", "fee", "xg", "dr", "adv"):
            cells[category] = "NP"
    else:
        flags = state["flags"].get(f"{code}/{year}", {})
        for category, flag in (("st", "standings"), ("ps", "players"), ("lu", "lineups"),
                               ("ev", "events"), ("inj", "injuries")):
            if flags.get(flag) is False:
                cells[category] = "NP"
        if flags.get("player_stats") is False and flags.get("team_stats") is False and flags.get("players") is False:
            for category in ("pa", "sh", "dr", "df", "gk", "adv"):
                cells[category] = "NP"
    cells.update(state["cells"].get(key_for(provider, code, year), {}))
    return cells


def league_metadata(state, probe):
    body = probe.get("Season catalogue and season-specific coverage flags", "/leagues")
    for item in body.get("response", []):
        target = next((code for _, code, league in TARGETS if league == object_at(item, "league", "id")), None)
        if not target:
            continue
        years = []
        for entry in item.get("seasons", []):
            year = numeric(entry.get("year"))
            if year is None or year < 2020:
                continue
            years.append(year)
            coverage = entry.get("coverage") or {}
            source = {
                flag: coverage.get(flag) for flag in ("standings", "players", "injuries")
            }
            source.update({
                field: object_at(coverage, "fixtures", flag)
                for field, flag in (("events", "events"), ("lineups", "lineups"),
                                    ("team_stats", "statistics_fixtures"), ("player_stats", "statistics_players"))
            })
            state["flags"][f"{target}/{year}"] = {name: flag for name, flag in source.items() if isinstance(flag, bool)}
        state["catalogue"][f"AF/{target}"] = sorted(set(years))
    if body.get("response"):
        state["done"]["AF/catalogue"] = "live catalogue"
    else:
        state["done"]["AF/catalogue"] = status_for(probe)


def fixtures_audit(state, probe, provider, code, league, year):
    season = 2021 if (provider, code, year) == ("FD", "EC", 2020) else year
    if provider == "FD":
        body = probe.get(f"{code} {year} fixtures", f"/competitions/{code}/matches", {"season": season})
        rows = body.get("matches", [])
        statuses = {row.get("status") for row in rows}
        played, scheduled = {"FINISHED"}, {"SCHEDULED", "TIMED"}
        complete_row = next((row for row in reversed(rows) if row.get("status") in played), {})
        fixture = complete_row.get("id")
        team = object_at(complete_row, "homeTeam", "id")
    else:
        body = probe.get(f"{code} {year} fixtures", "/fixtures", {"league": league, "season": season})
        rows = body.get("response", [])
        statuses = {object_at(row, "fixture", "status", "short") for row in rows}
        played, scheduled = {"FT", "AET", "PEN"}, {"NS", "TBD"}
        complete_row = next((row for row in reversed(rows) if object_at(row, "fixture", "status", "short") in played), {})
        fixture = object_at(complete_row, "fixture", "id")
        team = object_at(complete_row, "teams", "home", "id")
    outcome = status_for(probe)
    if outcome == "V":
        outcome = "V" if statuses & played and (statuses & scheduled or year < state["year"]) else "PA"
        probe.log.append(f"  - {len(rows)} records; completed: {'yes' if statuses & played else 'not observed'}; upcoming: {'yes' if statuses & scheduled else 'not observed'}.")
        if numeric(fixture) is not None:
            state["samples"][key_for(provider, code, year)] = [numeric(fixture), numeric(team)]
        if rows:
            row_delta(state, provider, code, year, tp="PA")
    row_delta(state, provider, code, year, fx=outcome)
    state["done"][key_for(provider, code, year)] = outcome


def details_audit(state, probe, provider, code, year):
    slot = key_for(provider, code, year)
    fixture, _ = state["samples"][slot]
    if provider == "FD":
        data = probe.get(f"{code} {year} match detail", f"/matches/{fixture}")
        teams = [data.get("homeTeam") or {}, data.get("awayTeam") or {}]
        if data:
            events = any(data.get(field) for field in ("goals", "bookings", "substitutions"))
            values = {"lu": "V" if any(team.get("lineup") for team in teams) else "PA",
                      "ev": "V" if events else "PA"}
            if any(team.get("statistics") for team in teams):
                values["ts"] = "PA"
            for team in teams:
                probe.fields("Team match statistics", team.get("statistics"))
        else:
            values = dict.fromkeys(("lu", "ev"), status_for(probe))
    else:
        data = first(probe.get(f"{code} {year} bundled fixture detail", "/fixtures", {"id": fixture}).get("response"))
        if data:
            values = {}
            for field, category in (("lineups", "lu"), ("events", "ev"), ("statistics", "ts"), ("players", "ps")):
                values[category] = "PA" if not data.get(field) or category in {"ts", "ps"} else "V"
            stats = [value for team in data.get("statistics", []) for value in team.get("statistics", [])]
            probe.stat_names("Observed team-stat keys", stats)
            actual = {str(item.get("type", "")).lower().replace(" ", "_") for item in stats
                      if item.get("value") is not None}
            if "expected_goals" in actual:
                values["xg"] = "PA"
                probe.log.append("  - Non-null team xG verified; player xG remains unverified.")
            if "expected_assists" in actual:
                values["xa"] = "PA"
            if "goals_prevented" in actual:
                values["adv"] = "PA"
        else:
            values = dict.fromkeys(("lu", "ev"), status_for(probe))
    row_delta(state, provider, code, year, **values)
    state["done"][f"{slot}/detail"] = status_for(probe)


def transfer_audit(state, probe, code, year):
    slot = key_for("AF", code, year)
    _, team = state["samples"][slot]
    data = probe.get(f"{code} sampled team transfer fees", "/transfers", {"team": team})
    transfers = [
        row for player in data.get("response", []) for row in player.get("transfers", [])
        if str(row.get("date", "")).startswith(f"{year}-")
    ]
    fee_count = sum(bool(re.search(r"[\u20ac\u00a3$]\s*\d|\b(?:EUR|GBP|USD)\s*\d",
                                   str(row.get("type", "")))) for row in transfers)
    if transfers:
        row_delta(state, "AF", code, year, tr="PA", fee="PA")
        probe.log.append(f"  - {len(transfers)} transfer rows dated {year}; {fee_count} had currency and amount in the type field. Structured fees remain unverified.")
    elif not data:
        row_delta(state, "AF", code, year, tr=status_for(probe), fee=status_for(probe))
    state["done"][f"{slot}/transfers"] = status_for(probe)


def audit_provider(state, provider, key, checkpoint, retry_failed, expand, max_requests):
    _, base, header = PROVIDERS[provider]
    probe = Probe(key, base, header, interval=6.2, max_requests=max_requests)
    attempted = set()

    def execute(identifier, action, *args):
        existing = state["done"].get(identifier)
        if identifier in attempted or probe.stop or probe.count >= probe.max_requests or (existing and not (retry_failed and existing == "RF")):
            return
        attempted.add(identifier)
        start = len(probe.log)
        action(state, probe, *args)
        state["log"].extend(f"- **{provider}** {line[2:]}" if line.startswith("- ") else line
                            for line in probe.log[start:])
        state["attempts"][provider] = state["attempts"].get(provider, 0) + 1
        checkpoint()

    if provider == "AF":
        execute("AF/catalogue", league_metadata)
    latest = state["year"]
    for year in range(2020, latest + 1):
        execute(key_for(provider, "PL", year), fixtures_audit, provider, "PL", 39, year)
    for _, code, league in TARGETS[1:]:
        if provider == "FD":
            year = max(EDITION_YEARS.get(code, {latest}) & set(range(2020, latest + 1)))
        else:
            year = 2022 if code == "WC" else 2024
        execute(key_for(provider, code, year), fixtures_audit, provider, code, league, year)
    detail_targets = [("PD", latest if provider == "FD" else 2024), ("CL", latest if provider == "FD" else 2024)]
    for code, year in detail_targets:
        slot = key_for(provider, code, year)
        if slot in state["samples"]:
            execute(f"{slot}/detail", details_audit, provider, code, year)
    if provider == "AF":
        for code, year in detail_targets:
            slot = key_for(provider, code, year)
            if slot in state["samples"] and state["samples"][slot][1] is not None:
                execute(f"{slot}/transfers", transfer_audit, code, year)
                break
    if expand:
        for _, code, league in TARGETS:
            for year in range(2020, latest + 1):
                if code not in EDITION_YEARS or year in EDITION_YEARS[code]:
                    execute(key_for(provider, code, year), fixtures_audit, provider, code, league, year)
    if probe.stop:
        state["log"].append(f"- **{provider}** stopped: {probe.stop}; {probe.count} request attempts this invocation.")
    checkpoint()
    return probe.count


def render_audit(state):
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    fd, af = (state["attempts"].get(provider, 0) for provider in PROVIDERS)
    lines = [
        "# Phase 3.1 football API coverage audit",
        f"Updated {now}. Scope: 2020/21 through the current season; Brazilian Serie A and international tournaments use edition years.",
        f"New audit attempts saved: Football-Data.org {fd}; API-Football {af}. Earlier samples are reused. Calls are capped at 20 per provider per run, paced and redirect-free. No keys or raw records are stored.",
        "**V** Verified available / **PA** Partially available / **AU** Advertised but untested / **SR** Subscription restricted / **NP** Not provided / **RF** Request failed / **NA** Not applicable",
        "V verifies a sample, not completeness. PA includes limited or empty responses from a working endpoint, or identities in place of full profiles. AU may refer to a documented endpoint whose entitlement is untested for that row. NP means no documented provision or an explicit false season flag, which can change. SR records an actual denial. For past seasons, fixture availability is verified from completed results. UEFA EURO 2020 maps to Football-Data.org start year 2021.",
        "**Season metadata** is independent of endpoint access. Listed refers to an observed catalogue entry, including entries reused from the first run.",
    ]
    lines.extend([
        "", "## Fixture probe summary",
        "| Provider | Verified | Partial | Restricted | Failed |",
        "| --- | --- | --- | --- | --- |",
    ])
    for provider, (name, _, _) in PROVIDERS.items():
        fixtures = [row.get("fx") for key, row in state["cells"].items() if key.startswith(provider + "/")]
        lines.append("| " + " | ".join([name, *(str(fixtures.count(status)) for status in ("V", "PA", "SR", "RF"))]) + " |")
    lines.extend(["", "Rerun the script to resume interrupted representative checks. Use --expand for untested competition-season fixture probes, --provider to limit it to one provider, or --retry-failed for unsuccessful checks. Each invocation retains the request cap."])
    for provider, (name, _, _) in PROVIDERS.items():
        lines.append(f"## {name}")
        rows = []
        for competition, code, _ in TARGETS:
            for year in range(2020, state["year"] + 1):
                applies = code not in EDITION_YEARS or year in EDITION_YEARS[code]
                label = str(year) if code in {"WC", "EC", "BSA"} else f"{year}/{(year + 1) % 100:02}"
                listed = year in state["catalogue"].get(f"{provider}/{code}", [])
                metadata = "Listed" if listed else "Unlisted" if applies else "NA"
                rows.append((competition, label, metadata, availability(state, provider, code, year)))
        for label, categories in (("Competition and performance", CATEGORIES[:11]), ("Advanced and ancillary", CATEGORIES[11:])):
            headers = ["Competition", "Season", "Metadata", *(name for _, name in categories)]
            lines.extend(["", f"### {label}", "| " + " | ".join(headers) + " |",
                          "| " + " | ".join("---" for _ in headers) + " |"])
            lines.extend("| " + " | ".join([competition, year, meta, *(cells[category] for category, _ in categories)]) + " |"
                         for competition, year, meta, cells in rows)
    lines.extend([
        "", "## Endpoint evidence and quota", "",
        "Endpoint verification applies only to the samples below. Transfer checks are sampled by team and calendar year. Observed keys do not imply populated values across a season.",
        "", *state["log"],
        "", "## Missing-data checklist for additional providers", "",
        "- Verify reliable current-season fixtures, results and standings across all 12 competitions, especially restricted seasons and unverified tournament editions.",
        "- Verify historical access and pagination for profiles and player/team statistics. Compare field completeness by league, season and match before relying on catalogue flags.",
        "- Locate consistent player xG and xA, advanced performance and goalkeeper metrics, and detailed passing, shooting, dribbling and defending data. Verify definitions, units and denominators.",
        "- Check injury histories, lineup and event completeness, and structured transfer fees. Distinguish disclosed fees, free transfers, loans and undisclosed amounts.",
        "- Find sources for wages, salary history, career earnings, market values and contractual terms. Record figure provenance, currency, date, reliability and redistribution rights.",
        "", "## References", "",
        "- [Football-Data.org API](https://docs.football-data.org/) and [plans](https://www.football-data.org/pricing)",
        "- [API-Football endpoints](https://www.api-football.com/documentation-v3), [coverage](https://www.api-football.com/coverage/) and [rate limits](https://www.api-football.com/news/post/how-ratelimit-works)",
        "", CHECKPOINT + json.dumps(state, separators=(",", ":"), ensure_ascii=True) + "\n-->", "",
    ])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, default=ROOT / "football-api-diagnostics.md")
    parser.add_argument("--retry-failed", action="store_true", help="Retry failed transport or response checks.")
    parser.add_argument("--provider", choices=tuple(PROVIDERS), help="Resume just one provider.")
    parser.add_argument("--expand", action="store_true", help="Continue into untested competition-season fixture probes.")
    parser.add_argument("--render-only", action="store_true", help="Refresh the report from saved evidence without HTTP requests.")
    parser.add_argument("--max-requests", type=int, default=LIMIT, metavar="1-20", help="Per-provider request ceiling for this invocation.")
    args = parser.parse_args()
    if not 1 <= args.max_requests <= LIMIT:
        parser.error("--max-requests must be between 1 and 20")
    if not git_secret_safe():
        raise SystemExit("Refusing to read credentials until .env.local is ignored and untracked.")
    try:
        keys = keys_from_file()
        previous = args.report.read_text(encoding="utf-8-sig")
        if CHECKPOINT in previous:
            state = json.loads(previous.rsplit(CHECKPOINT, 1)[1].split("\n-->", 1)[0])
        else:
            state = seed_audit(previous)
        state["year"] = datetime.now(timezone.utc).year
        state.setdefault("attempts", {})

        def save():
            report = render_audit(state)
            for secret in keys.values():
                report = report.replace(secret, "[redacted]")
            temporary = args.report.with_suffix(args.report.suffix + ".tmp")
            temporary.write_text(report, encoding="utf-8")
            temporary.replace(args.report)

        save()
        if args.render_only:
            return
        selected = [provider for provider in PROVIDERS if not args.provider or args.provider == provider]
        snapshots = {provider: deepcopy(state) for provider in selected}
        lock = Lock()

        def run(provider):
            name = KEY_NAMES[list(PROVIDERS).index(provider)]
            if name not in keys:
                print(f"{provider}: credential assignment missing; not tested.", flush=True)
                return
            snapshot = snapshots[provider]
            logged = len(snapshot["log"])

            def publish():
                nonlocal logged
                with lock:
                    prefix = provider + "/"
                    for field in ("catalogue", "cells", "done", "samples"):
                        state[field].update({k: v for k, v in snapshot[field].items() if k.startswith(prefix)})
                    if provider == "AF":
                        state["flags"] = dict(snapshot["flags"])
                    state["attempts"][provider] = snapshot["attempts"].get(provider, 0)
                    state["log"].extend(snapshot["log"][logged:])
                    logged = len(snapshot["log"])
                    save()

            count = audit_provider(snapshot, provider, keys[name], publish, args.retry_failed, args.expand, args.max_requests)
            print(f"{provider}: {count} HTTP attempts this run; progress saved.", flush=True)

        with ThreadPoolExecutor(max_workers=len(selected)) as pool:
            list(pool.map(run, selected))
    except Exception:
        raise SystemExit("Audit stopped because of an unexpected response or local error. Previously saved progress is retained.") from None


if __name__ == "__main__":
    main()

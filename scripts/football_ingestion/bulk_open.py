"""Set-based OpenFootball fixture writes; normalized staging exists only in the transaction."""

from psycopg.types.json import Jsonb

from .model import identity


def write_fixture_batch(writer, season, season_external, fixtures):
    conn = writer.conn
    source, update = writer.source, writer.update
    teams = {team.key: team.name for fixture in fixtures for team in (fixture.home, fixture.away)}
    team_rows = [{'key':key,'name':name,'slug':f'{writer.provider}-{identity("team",key)[:24]}'} for key,name in teams.items()]
    matches = []
    for fixture in fixtures:
        external = f'{season_external}:{fixture.key}' if writer.provider == 'openfootball' else fixture.key
        matches.append(dict(
            key=external, match_key=f'{writer.provider}:{identity(external)}', home=fixture.home.key,
            away=fixture.away.key, hg=fixture.home_goals, ag=fixture.away_goals, status=fixture.status,
            round_label=fixture.round_label, kickoff=fixture.kickoff.isoformat() if fixture.kickoff else None,
            day=fixture.day.isoformat() if fixture.day else None,
        ))
    conn.execute("""create temporary table import_teams on commit drop as
                  select * from jsonb_to_recordset(%s) as t(key text,name text,slug text)""", (Jsonb(team_rows),))
    conn.execute("""create temporary table import_matches on commit drop as
                  select * from jsonb_to_recordset(%s) as t(key text,match_key text,home text,away text,
                      hg smallint,ag smallint,status text,round_label text,kickoff timestamptz,day date)""", (Jsonb(matches),))
    writer.new['teams'] += conn.execute("""
        insert into football.teams(slug,name,source_id,update_id)
        select t.slug,t.name,%s,%s from import_teams t
        where not exists(select 1 from football.external_ids e
                         where e.source_id=%s and e.entity_type='team' and e.external_id=t.key)
        on conflict(slug) do nothing
    """, (source,update,source)).rowcount
    writer.new['external_ids'] += conn.execute("""
        insert into football.external_ids(source_id,update_id,entity_type,external_id,team_id)
        select %s,%s,'team',t.key,d.id from import_teams t join football.teams d
          on d.slug=t.slug and d.source_id=%s
        on conflict(source_id,entity_type,external_id) do nothing
    """, (source,update,source)).rowcount
    conn.execute("""
        create temporary table resolved_teams on commit drop as
        select t.key,e.team_id from import_teams t join football.external_ids e
          on e.source_id=%s and e.entity_type='team' and e.external_id=t.key
    """, (source,))
    if conn.execute('select count(*) from resolved_teams').fetchone()[0] != len(teams):
        raise ValueError('Team mapping incomplete')

    writer.new['season_teams'] += conn.execute("""
        insert into football.season_teams(season_id,team_id,source_id,update_id)
        select distinct %s,team_id,%s,%s from resolved_teams
        on conflict(season_id,team_id) do nothing
    """, (season,source,update)).rowcount
    writer.new['matches'] += conn.execute("""
        insert into football.matches(season_id,match_key,kickoff_at,status,round_label,match_date,source_id,update_id)
        select %s,t.match_key,t.kickoff,t.status,t.round_label,t.day,%s,%s from import_matches t
        where not exists(select 1 from football.external_ids e
                         where e.source_id=%s and e.entity_type='match' and e.external_id=t.key)
        on conflict(season_id,match_key) do nothing
    """, (season,source,update,source)).rowcount
    writer.new['external_ids'] += conn.execute("""
        insert into football.external_ids(source_id,update_id,entity_type,external_id,match_id)
        select %s,%s,'match',t.key,m.id from import_matches t join football.matches m
          on m.season_id=%s and m.match_key=t.match_key and m.source_id=%s
        on conflict(source_id,entity_type,external_id) do nothing
    """, (source,update,season,source)).rowcount
    conn.execute("""
        create temporary table resolved_matches on commit drop as
        select t.*,m.id,h.team_id home_id,a.team_id away_id
        from import_matches t join football.external_ids e
          on e.source_id=%s and e.entity_type='match' and e.external_id=t.key
        join football.matches m on m.id=e.match_id and m.season_id=%s
        join resolved_teams h on h.key=t.home join resolved_teams a on a.key=t.away
    """, (source,season))
    if conn.execute('select count(*) from resolved_matches').fetchone()[0] != len(fixtures):
        raise ValueError('Match mapping incomplete or belongs to another season')
    conn.execute("""
        update football.matches m set kickoff_at=coalesce(r.kickoff,m.kickoff_at),
            status=case when m.status='finished' and r.status in ('unknown','scheduled') then m.status else r.status end,
            round_label=coalesce(r.round_label,m.round_label),match_date=coalesce(r.day,m.match_date),update_id=%s
        from resolved_matches r where r.id=m.id and m.source_id=%s
          and (r.kickoff is not null and r.kickoff is distinct from m.kickoff_at
            or r.status is distinct from m.status and not (m.status='finished' and r.status in ('unknown','scheduled'))
            or r.round_label is not null and r.round_label is distinct from m.round_label
            or r.day is not null and r.day is distinct from m.match_date)
    """, (update,source))
    writer.new['match_teams'] += conn.execute("""
        insert into football.match_teams(match_id,team_id,side,goals,source_id,update_id)
        select r.id,v.team_id,v.side,v.goals,%s,%s from resolved_matches r
          cross join lateral (values(r.home_id,'home',r.hg),(r.away_id,'away',r.ag)) v(team_id,side,goals)
        on conflict(match_id,team_id) do nothing
    """, (source,update)).rowcount
    if conn.execute("""
        select exists(select 1 from resolved_matches r
            join football.match_teams h on h.match_id=r.id and h.team_id=r.home_id
            join football.match_teams a on a.match_id=r.id and a.team_id=r.away_id
            where h.side<>'home' or a.side<>'away')
    """).fetchone()[0]:
        raise ValueError('Mapped fixture side changed')
    conn.execute("""
        update football.match_teams t set goals=v.goals,update_id=%s
        from resolved_matches r
        cross join lateral (values(r.home_id,'home',r.hg),(r.away_id,'away',r.ag)) v(team_id,side,goals)
        where t.match_id=r.id and t.team_id=v.team_id and t.side=v.side
          and t.source_id=%s and v.goals is not null and t.goals is distinct from v.goals
    """, (update,source))


def upsert_team_totals(conn, season, source, update):
    # The scope is scored, completed fixtures from this source, including partial seasons.
    return conn.execute("""
        insert into football.team_season_statistics
            (season_id,team_id,source_id,update_id,played,goals_for,goals_against,clean_sheets,extra_metrics)
        select %s,t.team_id,%s,%s,count(*),sum(t.goals),sum(o.goals),
               count(*) filter (where o.goals=0),
               '{"coverage":"scored completed fixtures","statistic_source":"derived"}'::jsonb
        from football.matches m
        join football.match_teams t on t.match_id=m.id and t.source_id=%s
        join football.match_teams o on o.match_id=m.id and o.side<>t.side and o.source_id=%s
        where m.season_id=%s and m.source_id=%s and m.status='finished'
          and t.goals is not null and o.goals is not null
        group by t.team_id
        on conflict(season_id,team_id,source_id) do update
        set update_id=excluded.update_id,played=excluded.played,goals_for=excluded.goals_for,
            goals_against=excluded.goals_against,clean_sheets=excluded.clean_sheets,extra_metrics=excluded.extra_metrics
        where (team_season_statistics.played,team_season_statistics.goals_for,
               team_season_statistics.goals_against,team_season_statistics.clean_sheets)
              is distinct from (excluded.played,excluded.goals_for,excluded.goals_against,excluded.clean_sheets)
    """, (season,source,update,source,source,season,source)).rowcount

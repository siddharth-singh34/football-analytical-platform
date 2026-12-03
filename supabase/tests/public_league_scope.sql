-- Execute as the database operator inside a read-only transaction.
do $$
declare v text; leaks boolean;
begin
 if exists (select slug from football_api.competitions except select slug from football.public_competition_scope)
   or exists (select 1 from football_api.seasons s join football.competitions c on c.id=s.competition_id
              left join football.public_competition_scope cfg using(slug) where cfg.slug is null or s.start_year<cfg.first_season)
 then raise exception 'Publication scope mismatch'; end if;
 foreach v in array array['fixtures','standings','squads','team_seasons','team_splits','player_statistics','team_statistics','player_match_log'] loop
   execute format('select exists(select season_id from football_api.%I except select id from football_api.seasons)',v) into leaks;
   if leaks then raise exception 'Season leaked from %',v; end if;
 end loop;
 foreach v in array array['match_player_statistics','match_team_statistics','timeline','goal_events','lineups'] loop
   execute format('select exists(select match_id from football_api.%I except select id from football_api.fixtures)',v) into leaks;
   if leaks then raise exception 'Match leaked from %',v; end if;
 end loop;
 if exists(select id from football_api.teams except select team_id from football_archive.active_teams)
   or exists(select id from football_api.players except select player_id from football_archive.active_players)
   or exists(select player_id from football_api.player_redirects except select id from football_api.players)
   or exists(select competition_id from football_api.competition_teams except select id from football_api.competitions)
 then raise exception 'Out-of-scope entity visible'; end if;
 if has_schema_privilege('anon','football_archive','usage') or
    exists(select 1 from pg_class where relnamespace='football_archive'::regnamespace and relkind='v'
           and has_table_privilege('anon',oid,'select'))
 then raise exception 'Unscoped archive is public'; end if;
 if exists(select 1 from football_api.player_statistics where starts>appearances or starts<0 or (starts is not null and minutes is null))
 then raise exception 'Invalid verified season starts'; end if;
end $$;

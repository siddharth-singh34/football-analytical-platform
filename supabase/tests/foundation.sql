-- Run in a transaction and roll back. All inserted values are synthetic.
set local search_path = football, pg_catalog;
do $$
declare
  source_a bigint;
  source_b bigint;
  batch_a bigint;
  comp bigint;
  season bigint;
  team_a bigint;
  team_b bigint;
  player bigint;
  fixture bigint;
  access_role text;
  relation record;
begin
  for relation in
    select c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'football' and c.relkind = 'r'
  loop
    if not (relation.relrowsecurity and relation.relforcerowsecurity) then
      raise exception 'RLS is incomplete';
    end if;
    foreach access_role in array array['anon', 'authenticated', 'service_role']
    loop
      if has_schema_privilege(access_role, 'football', 'USAGE')
        or has_table_privilege(access_role, relation.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
      then
        raise exception 'Unexpected application role access';
      end if;
    end loop;
  end loop;
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
    where n.nspname = 'football' and c.relkind = 'r' and acl.grantee = 0
  ) then
    raise exception 'Unexpected PUBLIC grant';
  end if;

  insert into data_sources (code, name) values ('test-a','Test A') returning id into source_a;
  insert into data_sources (code, name) values ('test-b','Test B') returning id into source_b;
  insert into data_updates (source_id, resource, status) values (source_a,'test','running') returning id into batch_a;
  insert into competitions (slug, name, competition_type, source_id, update_id)
    values ('test-competition','Test Competition','test',source_a,batch_a) returning id into comp;
  insert into seasons (competition_id, season_key, start_year, source_id)
    values (comp,'2020',2020,source_a) returning id into season;
  insert into teams (slug, name, source_id) values ('test-team-a','Test Team A',source_a) returning id into team_a;
  insert into teams (slug, name, source_id) values ('test-team-b','Test Team B',source_a) returning id into team_b;
  insert into players (slug, name, source_id) values ('test-player','Test Player',source_a) returning id into player;
  insert into season_teams (season_id, team_id, source_id) values (season,team_a,source_a);
  insert into matches (season_id, match_key, status, source_id)
    values (season,'test-fixture','scheduled',source_a) returning id into fixture;
  insert into match_teams (match_id, team_id, side, source_id) values (fixture,team_a,'home',source_a);
  insert into player_season_statistics (season_id, team_id, player_id, source_id, update_id)
    values (season,team_a,player,source_a,batch_a);
  if not exists (select 1 from player_season_statistics where player_id = player and goals is null and expected_goals is null)
  then raise exception 'Missing metrics are not NULL'; end if;
  insert into external_ids (source_id, entity_type, external_id, player_id)
    values (source_a,'player','sample',player), (source_b,'player','sample',player);

  begin
    insert into external_ids (source_id, entity_type, external_id, player_id) values (source_a,'player','sample',player);
    raise exception 'Duplicate external ID accepted';
  exception when unique_violation then null;
  end;

  begin
    insert into external_ids (source_id, entity_type, external_id, team_id) values (source_a,'player','other',team_a);
    raise exception 'Invalid external entity type accepted';
  exception when check_violation then null;
  end;

  begin
    insert into season_teams (season_id, team_id, source_id, update_id) values (season,team_b,source_b,batch_a);
    raise exception 'Cross-provider provenance accepted';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into match_lineups (match_id, team_id, player_id, source_id) values (fixture,team_b,player,source_a);
    raise exception 'Lineup for a nonparticipant accepted';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into wages (player_id, team_id, period_basis, amount, source_id) values (player,team_a,'weekly',1,source_a);
    raise exception 'Unattributed wage amount accepted';
  exception when check_violation then null;
  end;
end
$$;

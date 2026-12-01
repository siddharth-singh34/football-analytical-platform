-- Execute within a transaction and roll it back.
set local search_path = football, pg_catalog;
do $$
declare
  club bigint;
  source bigint;
  athlete bigint;
  agreement bigint;
begin
  select id into strict source from data_sources where code='openfootball';
  select min(id) into strict club from teams;
  insert into players (slug,name,source_id) values ('test-finance-rollback','Test',source) returning id into athlete;
  insert into contracts (player_id,team_id,source_id,record_key)
    values (athlete,club,source,'test-finance-rollback') returning id into agreement;
  if not exists(select 1 from contracts where id=agreement and release_clause_amount is null) then
    raise exception 'Missing release clause must remain NULL';
  end if;
  begin
    update contracts set release_clause_amount=1 where id=agreement;
    raise exception 'Unsupported release clause accepted';
  exception when check_violation then null;
  end;
  insert into club_financial_observations
    (team_id,source_id,metric,period_start,period_end,observed_on,currency)
    values (club,source,'wage_bill','2024-01-01','2024-12-31','2025-01-01','GBP');
  if not exists (select 1 from club_financial_observations where team_id=club and amount is null) then
    raise exception 'Missing wage bill must remain NULL';
  end if;
  begin
    update club_financial_observations set amount=1 where team_id=club and source_id=source;
    raise exception 'Unattributed club figure accepted';
  exception when check_violation then null;
  end;
  if has_table_privilege('anon','football.club_financial_observations','SELECT')
    or has_table_privilege('authenticated','football.club_financial_observations','SELECT')
    or has_table_privilege('service_role','football.club_financial_observations','SELECT') then
    raise exception 'Unexpected public financial access';
  end if;
end
$$;

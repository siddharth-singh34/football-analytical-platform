-- The QID and legacy squad identities were matched to the same player and birth date.
create table football.player_redirects (
  id bigint primary key,
  player_id bigint not null references football.players,
  check (id<>player_id)
);
alter table football.player_redirects enable row level security;
alter table football.player_redirects force row level security;
revoke all on football.player_redirects from public,anon,authenticated,service_role;
grant select on football.player_redirects to football_api_reader;
create policy public_player_redirect on football.player_redirects for select to football_api_reader using (true);

do $$
declare
  mapping record;
  kept bigint;
  removed bigint;
begin
  for mapping in select * from (values
    ('core-q55108591','core-wc-02414c3141be0b83bb2a5fe4',date '2000-11-18'),
    ('core-q313155','core-wc-f61803b765898ea7c0e2fa5b',date '1990-03-27')
  ) pairs(canonical,legacy,born)
  loop
    select id into removed from football.players where slug=mapping.legacy;
    if removed is null then continue; end if;
    select id into kept from football.players where slug=mapping.canonical and born_on=mapping.born;
    if kept is null or not exists(select from football.players where id=removed and born_on=mapping.born) then
      raise exception 'Player merge requires verified matching identities';
    end if;

    -- Existing unique constraints abort and roll back rather than losing a conflicting record.
    update football.external_ids set player_id=kept where player_id=removed;
    update football.player_squads set player_id=kept where player_id=removed;
    update football.player_season_statistics set player_id=kept where player_id=removed;
    update football.match_player_statistics set player_id=kept where player_id=removed;
    update football.match_lineups set player_id=kept where player_id=removed;
    update football.match_events set player_id=kept where player_id=removed;
    update football.match_events set related_player_id=kept where related_player_id=removed;
    update football.player_club_spells set player_id=kept where player_id=removed;
    update football.entity_media set player_id=kept where player_id=removed;
    update football.player_redirects set player_id=kept where player_id=removed;
    insert into football.player_redirects(id,player_id) values(removed,kept);
    delete from football.players where id=removed;
  end loop;
end $$;

grant create on schema football_api to football_api_reader;
set local role football_api_reader;
create view football_api.player_redirects as
select r.id,r.player_id from football.player_redirects r join football_api.players p on p.id=r.player_id;
revoke all on football_api.player_redirects from public,authenticated,service_role;
grant select on football_api.player_redirects to anon;
reset role;
revoke create on schema football_api from football_api_reader;

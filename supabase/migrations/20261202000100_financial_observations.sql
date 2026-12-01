-- Keep financial values in their original currency and disclose source status.
set local search_path = football, pg_catalog;

alter table contracts
  add column release_clause_amount numeric(16,2) check (release_clause_amount >= 0),
  add column release_clause_currency text check (release_clause_currency ~ '^[A-Z]{3}$'),
  add column release_clause_status text check (release_clause_status in ('reported','estimated')),
  add column release_clause_observed_on date,
  add constraint contracts_release_clause_provenance check (
    release_clause_amount is null or (release_clause_currency is not null
      and release_clause_status is not null and release_clause_observed_on is not null)
  );

create table club_financial_observations (
  id bigint generated always as identity primary key,
  team_id bigint not null references teams,
  season_id bigint,
  source_id bigint not null references data_sources,
  update_id bigint,
  metric text not null check (metric in ('wage_bill','transfer_expenditure','transfer_income')),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  observed_on date not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount numeric(16,2) check (amount >= 0),
  figure_status text check (figure_status in ('reported','estimated')),
  methodology text,
  check (amount is null or figure_status is not null),
  unique (team_id, source_id, metric, period_start, period_end, observed_on, currency),
  foreign key (season_id, team_id) references season_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index club_financial_observations_season_team_idx
  on club_financial_observations (season_id, team_id) where season_id is not null;

alter table club_financial_observations enable row level security;
alter table club_financial_observations force row level security;
revoke all on table club_financial_observations from public, anon, authenticated, service_role;
revoke all on sequence club_financial_observations_id_seq from public, anon, authenticated, service_role;

set local search_path = football, pg_catalog;

create table injuries (
  id bigint generated always as identity primary key,
  player_id bigint not null references players,
  team_id bigint references teams,
  match_id bigint references matches,
  starts_on date,
  ends_on date,
  injury_type text,
  source_id bigint not null references data_sources,
  update_id bigint,
  record_key text not null,
  unique (source_id, record_key),
  check (ends_on >= starts_on),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index injuries_player_date_idx on injuries (player_id, starts_on desc);

create table transfers (
  id bigint generated always as identity primary key,
  player_id bigint not null references players,
  from_team_id bigint references teams,
  to_team_id bigint references teams,
  transferred_on date,
  transfer_type text,
  fee_amount numeric(16,2) check (fee_amount >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  figure_status text check (figure_status in ('reported','estimated')),
  source_id bigint not null references data_sources,
  update_id bigint,
  record_key text not null,
  unique (source_id, record_key),
  check (from_team_id <> to_team_id),
  check (fee_amount is null or (currency is not null and figure_status is not null)),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index transfers_player_date_idx on transfers (player_id, transferred_on desc);

create table contracts (
  id bigint generated always as identity primary key,
  player_id bigint not null references players,
  team_id bigint not null references teams,
  signed_on date,
  starts_on date,
  ends_on date,
  option_terms text,
  source_id bigint not null references data_sources,
  update_id bigint,
  record_key text not null,
  unique (source_id, record_key),
  unique (id, player_id, team_id),
  check (ends_on >= starts_on),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index contracts_player_date_idx on contracts (player_id, starts_on desc);

create table wages (
  id bigint generated always as identity primary key,
  player_id bigint not null references players,
  team_id bigint not null references teams,
  contract_id bigint,
  effective_on date,
  period_basis text not null check (period_basis in ('weekly','annual','season','other')),
  amount numeric(16,2) check (amount >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  figure_status text check (figure_status in ('reported','estimated')),
  source_id bigint not null references data_sources,
  update_id bigint,
  unique nulls not distinct (player_id, team_id, effective_on, period_basis, source_id, currency),
  check (amount is null or (currency is not null and figure_status is not null)),
  foreign key (contract_id, player_id, team_id) references contracts (id, player_id, team_id),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table career_earnings (
  player_id bigint references players,
  as_of date,
  source_id bigint references data_sources,
  update_id bigint,
  currency text check (currency ~ '^[A-Z]{3}$'),
  amount numeric(16,2) check (amount >= 0),
  figure_status text check (figure_status in ('reported','estimated')),
  methodology text,
  primary key (player_id, as_of, source_id, currency),
  check (amount is null or figure_status is not null),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table market_values (
  player_id bigint references players,
  observed_on date,
  source_id bigint references data_sources,
  update_id bigint,
  currency text check (currency ~ '^[A-Z]{3}$'),
  amount numeric(16,2) check (amount >= 0),
  figure_status text check (figure_status in ('reported','estimated')),
  primary key (player_id, observed_on, source_id, currency),
  check (amount is null or figure_status is not null),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

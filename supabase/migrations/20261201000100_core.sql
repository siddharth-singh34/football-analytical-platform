create schema football;
set local search_path = football, pg_catalog;

create table schema_migrations (
  version text primary key,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  applied_at timestamptz not null default now()
);

create table data_sources (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null,
  homepage text,
  license_notes text
);

create table data_updates (
  id bigint generated always as identity primary key,
  source_id bigint not null references data_sources,
  resource text not null,
  upstream_reference text,
  started_at timestamptz not null default now(),
  finished_at timestamptz check (finished_at >= started_at),
  status text not null check (status in ('running','succeeded','partial','failed')),
  unique (source_id, id)
);
create index data_updates_source_time_idx on data_updates (source_id, started_at desc);

create table competitions (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  country_code text,
  competition_type text not null,
  source_id bigint not null references data_sources,
  update_id bigint,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table seasons (
  id bigint generated always as identity primary key,
  competition_id bigint not null references competitions,
  season_key text not null,
  start_year smallint not null check (start_year > 0),
  starts_on date,
  ends_on date,
  source_id bigint not null references data_sources,
  update_id bigint,
  unique (competition_id, season_key),
  check (ends_on >= starts_on),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index seasons_competition_year_idx on seasons (competition_id, start_year desc);

create table teams (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  country_code text,
  team_type text,
  founded_year smallint,
  source_id bigint not null references data_sources,
  update_id bigint,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table players (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  born_on date,
  nationality_code text,
  primary_position text,
  source_id bigint not null references data_sources,
  update_id bigint,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table season_teams (
  season_id bigint references seasons,
  team_id bigint references teams,
  source_id bigint not null references data_sources,
  update_id bigint,
  primary key (season_id, team_id),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index season_teams_team_idx on season_teams (team_id, season_id);

create table player_club_spells (
  id bigint generated always as identity primary key,
  player_id bigint not null references players,
  team_id bigint not null references teams,
  starts_on date,
  ends_on date,
  is_loan boolean,
  source_id bigint not null references data_sources,
  update_id bigint,
  unique nulls not distinct (player_id, team_id, starts_on, source_id),
  check (ends_on >= starts_on),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index player_club_spells_team_idx on player_club_spells (team_id, starts_on);

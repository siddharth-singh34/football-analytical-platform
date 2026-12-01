set local search_path = football, pg_catalog;

create table matches (
  id bigint generated always as identity primary key,
  season_id bigint not null references seasons,
  match_key text not null,
  kickoff_at timestamptz,
  status text not null,
  stage text,
  round_label text,
  venue text,
  source_id bigint not null references data_sources,
  update_id bigint,
  unique (season_id, match_key),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index matches_season_kickoff_idx on matches (season_id, kickoff_at);

create table match_teams (
  match_id bigint references matches,
  team_id bigint references teams,
  side text not null check (side in ('home','away')),
  goals smallint check (goals >= 0),
  penalty_goals smallint check (penalty_goals >= 0),
  source_id bigint not null references data_sources,
  update_id bigint,
  primary key (match_id, team_id),
  unique (match_id, side),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index match_teams_team_idx on match_teams (team_id, match_id);

create table external_ids (
  id bigint generated always as identity primary key,
  source_id bigint not null references data_sources,
  update_id bigint,
  entity_type text not null,
  external_id text not null check (length(external_id) > 0),
  competition_id bigint references competitions,
  season_id bigint references seasons,
  team_id bigint references teams,
  player_id bigint references players,
  match_id bigint references matches,
  unique (source_id, entity_type, external_id),
  check (num_nonnulls(competition_id, season_id, team_id, player_id, match_id) = 1),
  check (entity_type = case
    when competition_id is not null then 'competition' when season_id is not null then 'season'
    when team_id is not null then 'team' when player_id is not null then 'player'
    when match_id is not null then 'match' end),
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index external_ids_competition_idx on external_ids (competition_id) where competition_id is not null;
create index external_ids_season_idx on external_ids (season_id) where season_id is not null;
create index external_ids_team_idx on external_ids (team_id) where team_id is not null;
create index external_ids_player_idx on external_ids (player_id) where player_id is not null;
create index external_ids_match_idx on external_ids (match_id) where match_id is not null;

create table standings (
  season_id bigint not null,
  team_id bigint not null,
  source_id bigint references data_sources,
  update_id bigint,
  as_of date not null,
  table_key text not null,
  rank smallint check (rank > 0),
  played smallint check (played >= 0),
  won smallint check (won >= 0),
  drawn smallint check (drawn >= 0),
  lost smallint check (lost >= 0),
  goals_for smallint check (goals_for >= 0),
  goals_against smallint check (goals_against >= 0),
  points smallint,
  primary key (season_id, table_key, as_of, source_id, team_id),
  foreign key (season_id, team_id) references season_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table player_season_statistics (
  season_id bigint not null,
  team_id bigint not null,
  player_id bigint references players,
  source_id bigint references data_sources,
  update_id bigint,
  appearances smallint check (appearances >= 0),
  minutes integer check (minutes >= 0),
  goals smallint check (goals >= 0),
  assists smallint check (assists >= 0),
  passes smallint check (passes >= 0),
  shots smallint check (shots >= 0),
  dribbles smallint check (dribbles >= 0),
  tackles smallint check (tackles >= 0),
  saves smallint check (saves >= 0),
  expected_goals numeric(8,3) check (expected_goals >= 0),
  expected_assists numeric(8,3) check (expected_assists >= 0),
  extra_metrics jsonb check (jsonb_typeof(extra_metrics) = 'object'),
  primary key (season_id, team_id, player_id, source_id),
  foreign key (season_id, team_id) references season_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index player_season_statistics_player_idx on player_season_statistics (player_id, season_id);

create table team_season_statistics (
  season_id bigint not null,
  team_id bigint not null,
  source_id bigint references data_sources,
  update_id bigint,
  played smallint check (played >= 0),
  goals_for smallint check (goals_for >= 0),
  goals_against smallint check (goals_against >= 0),
  clean_sheets smallint check (clean_sheets >= 0),
  expected_goals numeric(8,3) check (expected_goals >= 0),
  expected_goals_against numeric(8,3) check (expected_goals_against >= 0),
  extra_metrics jsonb check (jsonb_typeof(extra_metrics) = 'object'),
  primary key (season_id, team_id, source_id),
  foreign key (season_id, team_id) references season_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table match_team_statistics (
  match_id bigint not null,
  team_id bigint not null,
  source_id bigint references data_sources,
  update_id bigint,
  formation text,
  possession_pct numeric(5,2) check (possession_pct between 0 and 100),
  shots smallint check (shots >= 0),
  shots_on_target smallint check (shots_on_target >= 0),
  passes smallint check (passes >= 0),
  tackles smallint check (tackles >= 0),
  saves smallint check (saves >= 0),
  expected_goals numeric(8,3) check (expected_goals >= 0),
  extra_metrics jsonb check (jsonb_typeof(extra_metrics) = 'object'),
  primary key (match_id, team_id, source_id),
  foreign key (match_id, team_id) references match_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table match_player_statistics (
  match_id bigint not null,
  team_id bigint not null,
  player_id bigint references players,
  source_id bigint references data_sources,
  update_id bigint,
  minutes smallint check (minutes >= 0),
  goals smallint check (goals >= 0),
  assists smallint check (assists >= 0),
  shots smallint check (shots >= 0),
  passes smallint check (passes >= 0),
  dribbles smallint check (dribbles >= 0),
  tackles smallint check (tackles >= 0),
  saves smallint check (saves >= 0),
  expected_goals numeric(8,3) check (expected_goals >= 0),
  expected_assists numeric(8,3) check (expected_assists >= 0),
  extra_metrics jsonb check (jsonb_typeof(extra_metrics) = 'object'),
  primary key (match_id, team_id, player_id, source_id),
  foreign key (match_id, team_id) references match_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index match_player_statistics_player_idx on match_player_statistics (player_id, match_id);

create table match_events (
  match_id bigint not null references matches,
  source_id bigint references data_sources,
  event_key text not null,
  update_id bigint,
  team_id bigint,
  player_id bigint references players,
  related_player_id bigint references players,
  minute smallint check (minute >= 0),
  added_minute smallint check (added_minute >= 0),
  event_type text not null,
  detail text,
  primary key (match_id, source_id, event_key),
  foreign key (match_id, team_id) references match_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);

create table match_lineups (
  match_id bigint not null,
  team_id bigint not null,
  player_id bigint references players,
  source_id bigint references data_sources,
  update_id bigint,
  starting boolean,
  shirt_number smallint check (shirt_number > 0),
  position text,
  grid_position text,
  primary key (match_id, team_id, player_id, source_id),
  foreign key (match_id, team_id) references match_teams,
  foreign key (source_id, update_id) references data_updates (source_id, id)
);
create index match_lineups_player_idx on match_lineups (player_id, match_id);

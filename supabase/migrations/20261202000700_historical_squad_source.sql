-- Historical international squads cite their own Wikipedia revisions.
alter policy public_licensed_read on football.data_sources to football_api_reader
  using (code in ('openfootball','openligadb','openfootballbase','wikipedia-squads'));

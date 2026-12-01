import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from football_history import normalize_history, scope
from football_ingestion.database import check_storage, import_batch, ImportErrorSafe, resume_offset
from football_ingestion.model import unique_fixtures
from football_ingestion.providers import normalize_af, normalize_fd, normalize_oldb, normalize_open, normalize_sb, PROVIDERS


class Fixtures(unittest.TestCase):
    def open(self, **fields):
        return normalize_open({'team1':'Fixture A','team2':'Fixture B','date':'2024-08-16',
                               'time':'20:00','round':'Matchday 1',**fields}, 'Europe/London')

    def test_unknown_is_not_zero(self):
        missing = self.open()
        played = self.open(score={'ft':[0,0]})
        self.assertIsNone(missing.home_goals)
        self.assertIsNone(missing.away_goals)
        self.assertEqual(missing.status, 'unknown')
        self.assertEqual(played.home_goals, 0)
        self.assertEqual(played.status, 'finished')
        self.assertEqual(played.kickoff.utcoffset().total_seconds(), 3600)

    def test_exact_duplicates_and_conflicting_rows(self):
        row = self.open()
        self.assertEqual(unique_fixtures([row,row]), [row])
        moved = self.open(date='2024-08-17')
        self.assertEqual(row.key, moved.key)
        with self.assertRaises(ValueError):
            unique_fixtures([row,moved])
        with self.assertRaises(ValueError):
            self.open(score={'ft':[True,0]})

    def test_authenticated_adapter_null_scores_and_players(self):
        one, two = {'id':10,'name':'Fixture A'}, {'id':11,'name':'Fixture B'}
        fd = normalize_fd({'id':30,'homeTeam':{**one,'lineup':[{'id':22,'name':'Player'}]},'awayTeam':two})
        af = normalize_af({'fixture':{'id':31,'status':{'short':'NS'}},'teams':{'home':one,'away':two}})
        self.assertIsNone(fd.home_goals)
        self.assertEqual(fd.players[0].key,'22')
        self.assertIsNone(af.away_goals)

    def test_open_adapter_normalization(self):
        sb = normalize_sb({'match_id':1,'match_date':'2024-01-03',
                           'home_team':{'home_team_id':2,'home_team_name':'Fixture A'},
                           'away_team':{'away_team_id':3,'away_team_name':'Fixture B'}})
        ol = normalize_oldb({'matchID':1,'team1':{'teamId':2,'teamName':'Fixture A'},
                            'team2':{'teamId':3,'teamName':'Fixture B'},
                            'matchResults':[{'resultTypeID':1,'pointsTeam1':0,'pointsTeam2':0}]})
        self.assertIsNone(sb.kickoff)
        self.assertIsNone(ol.home_goals)

    def test_historical_tournament_offsets_and_calendar_editions(self):
        row = normalize_history({'team1':'Fixture A','team2':'Fixture B','date':'2026-06-11',
                                 'time':'13:00 UTC-6','round':'Matchday 1'}, None)
        self.assertEqual(row.kickoff.utcoffset().total_seconds(), -21600)
        self.assertIsNone(row.home_goals)
        self.assertEqual(scope('WC',2026)[:2], ('worldcup.json','2026/worldcup.json'))
        self.assertEqual(scope('EC',2020)[:2], ('euro.json','2020/euro.json'))
        self.assertEqual(scope('BSA',2020)[1], '2020/br.1.json')

    def test_resume_and_storage_gates(self):
        self.assertEqual(resume_offset('{"digest":"same","next":8}', 'same'), 8)
        self.assertEqual(resume_offset('{"digest":"same","next":8}', 'reordered'), 0)
        connection = Mock()
        connection.execute.return_value.fetchone.return_value = (450_000_000,)
        with self.assertRaises(ImportErrorSafe):
            check_storage(connection)
        connection.execute.return_value.fetchone.return_value = (350_000_000,)
        with patch('builtins.print') as output:
            self.assertEqual(check_storage(connection), 350_000_000)
            output.assert_called_once()

    def test_licence_gate_precedes_writes(self):
        for provider in ('football-data','api-football','statsbomb','openligadb'):
            connection = Mock()
            with self.assertRaises(ImportErrorSafe):
                import_batch(connection,provider,PROVIDERS[provider],'PL','League',2024,None,[],8,None,False)
            self.assertEqual(connection.mock_calls, [])


if __name__ == '__main__':
    unittest.main()

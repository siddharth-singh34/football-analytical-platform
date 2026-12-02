import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from football_core import birthday, complete_goals, name_key, played_score, roster_resolver, team_key, unique_index, wikipedia_revision
from football_history import parse_fixture_text


class CoreFootball(unittest.TestCase):
    def test_normalizes_accents_without_guessing_other_names(self):
        self.assertEqual(name_key('Julián Álvarez'), 'julian alvarez')
        self.assertNotEqual(name_key('João'), name_key('José'))
        self.assertEqual(team_key('AC Milan'), team_key('Milan'))
        self.assertEqual(team_key('Manchester City F.C.'), team_key('Manchester City FC'))

    def test_ambiguous_matches_are_excluded(self):
        self.assertEqual(unique_index([('name', 1), ('name', 1)]), {'name': 1})
        self.assertEqual(unique_index([('name', 1), ('name', 2)]), {})

    def test_missing_identity_and_attribution_stay_missing(self):
        self.assertIsNone(birthday(None))
        self.assertIsNone(birthday('2001-02-29'))
        self.assertIsNone(wikipedia_revision('invalid.com', 3))
        self.assertEqual(wikipedia_revision('fr', 123), 'https://fr.wikipedia.org/w/index.php?oldid=123')

    def test_aliases_are_scoped_to_a_unique_roster_player(self):
        resolve = roster_resolver([
            (1, 'Charles de Ketelaere', 10), (2, 'Charles de Ketelaere', 20),
            (1, "Nicolas N'Koulou", 30), (1, 'Ben Smith', 40), (1, 'Rob Smith', 50),
        ])
        self.assertEqual(resolve(1, 'DE KETELAERE'), 10)
        self.assertEqual(resolve(2, 'C. de Ketelaere'), 20)
        self.assertEqual(resolve(1, 'Nicolas Nkoulou'), 30)
        self.assertIsNone(resolve(1, 'Smith'))
        self.assertIsNone(resolve(3, 'Charles de Ketelaere'))

    def test_goal_aggregation_distinguishes_scoreless_matches_from_missing_scorers(self):
        archive = {'score': {'ft': [0, 0], 'et': [1, 0], 'p': [3, 2]}}
        self.assertEqual(played_score(archive), (1, 0))
        self.assertEqual(played_score({'score': [0, 0]}), (0, 0))
        self.assertEqual(complete_goals(archive, 1, 0), [])
        self.assertIsNone(complete_goals(archive, 0, 1))
        self.assertIsNone(played_score({'score': {'p': [3, 2]}}))

    def test_fixture_archive_preserves_real_dates_without_guessing_timezone(self):
        archive = ('▪ League, Matchday 1\n Tue Sep 16 2025\n 21:00 Rayo v Lyon 0-0\n'
                   '▪ Round of 16\n Wed Mar 11\n 20:00 Lyon v Rayo 1-2 a.e.t. (1-1, 0-0)\n')
        rows = parse_fixture_text(archive, 'CL', 2025)
        self.assertEqual([str(row.day) for row in rows], ['2025-09-16', '2026-03-11'])
        self.assertEqual([(row.home_goals,row.away_goals,row.kickoff) for row in rows],[(0,0,None),(1,2,None)])

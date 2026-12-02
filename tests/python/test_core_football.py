import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from football_core import birthday, name_key, team_key, unique_index, wikipedia_revision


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

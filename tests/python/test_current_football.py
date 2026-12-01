import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from football_current import goal_kind, minute_parts, openliga_goals, tournament_goals


class GoalEvents(unittest.TestCase):
    def test_stoppage_time_and_unknown_minutes(self):
        self.assertEqual(minute_parts('90+3'), (90, 3))
        self.assertEqual(minute_parts(45, 2), (45, 2))
        self.assertEqual(minute_parts('injury time'), (None, None))

    def test_goal_types_and_unknown_team(self):
        self.assertEqual(goal_kind(True, False), 'own_goal')
        self.assertEqual(goal_kind(False, True), 'penalty_goal')
        row = {'matchID': 1, 'team1': {'teamId': 2, 'teamName': 'Team A'},
               'team2': {'teamId': 3, 'teamName': 'Team B'},
               'goals': [{'goalID': 4, 'matchMinute': 14}]}
        event, = openliga_goals([row])
        self.assertIsNone(event['side'])
        self.assertIsNone(event['scorer'])

    def test_tournament_identity_matches_fixture_scope(self):
        row = {'team1': 'Team A', 'team2': 'Team B', 'date': '2024-06-14',
               'round': 'Matchday 1', 'goals2': [{'name': 'Scorer', 'minute': 87}]}
        event, = tournament_goals([row], 'EC', 2024, 'euro:2024')
        self.assertTrue(event['match_key'].startswith('euro:2024:'))
        self.assertEqual(event['side'], 'away')
        self.assertEqual(event['minute'], 87)


if __name__ == '__main__':
    unittest.main()

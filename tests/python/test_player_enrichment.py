import sys
import unittest
from pathlib import Path

from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from football_player_media import file_title, licensed_media
from football_tournament_stats import infer_minutes, nominal_lineup_minutes, parse_wiki


class PlayerEnrichment(unittest.TestCase):
    def test_partial_lineups_need_independent_appearance_totals(self):
        lineup={'starter':[{'name':f'Player {i}'} for i in range(11)],'subs':[]}
        fixtures=[
            {'team1':'Home','team2':'Away','score':[0,0],'lineup':[lineup,{}],'bookings':[[],[]]},
            {'team1':'Home','team2':'Away','score':[1,0]},
        ]
        roster=[{'team':1,'name':'Player 0','player_id':42}]
        linked=lambda row,*_: (99,*row['score']) if row is fixtures[0] else None
        teams={'Home':1,'Away':2}
        match,totals=infer_minutes(fixtures,teams.get,linked,roster,{})
        self.assertEqual(match,[{'match':99,'team':1,'player':42,'minutes':90}])
        self.assertEqual(totals,[])
        evidence='https://example.test/source'
        _,totals=infer_minutes(fixtures,teams.get,linked,roster,{(1,42):(1,evidence)})
        self.assertEqual(totals,[{'team':1,'player':42,'minutes':90,'appearances':1,'evidence':evidence}])
        _,totals=infer_minutes(fixtures,teams.get,linked,roster,{(1,42):(2,evidence)})
        self.assertEqual(totals,[])
    def test_commons_accepts_attributed_license_and_rejects_restricted_images(self):
        info = {
            'mime': 'image/jpeg',
            'thumburl': 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Photo.jpg/250px-Photo.jpg?x=123',
            'descriptionurl': 'https://commons.wikimedia.org/wiki/File:Photo.jpg',
            'extmetadata': {
                'LicenseShortName': {'value': 'CC BY-SA 4.0'},
                'LicenseUrl': {'value': 'https://creativecommons.org/licenses/by-sa/4.0/'},
                'Artist': {'value': '<b>Photo author</b>'},
            },
        }
        accepted = licensed_media(info)
        self.assertEqual(accepted['artist'], 'Photo author')
        self.assertEqual(file_title(accepted['image']), 'File:Photo.jpg')
        self.assertNotIn('?', accepted['image'])
        self.assertIsNone(file_title('https://en.wikipedia.org/w/thumb.php?f=Photo.jpg'))
        bad_page = dict(info, descriptionurl='https://en.wikipedia.org/wiki/File:Photo.jpg')
        self.assertIsNone(licensed_media(bad_page))
        info['extmetadata']['Restrictions'] = {'value': 'trademarked'}
        self.assertIsNone(licensed_media(info))
        del info['extmetadata']['Restrictions']
        del info['extmetadata']['Artist']
        self.assertIsNone(licensed_media(info))

    def test_only_explicit_assists_are_assigned(self):
        soup = BeautifulSoup(
            '<h2 id="Assists">Assists</h2><p>3 assists</p><ul><li><a>A Player</a></li></ul>'
            '<h2>Scorers</h2><p>1 assist</p><ul><li><a>Other Player</a></li></ul>',
            'html.parser',
        )
        self.assertEqual(parse_wiki(soup, 'en', 2024), {'a player': {'assists': 3}})

    def test_nominal_minutes_require_coherent_lineup_and_events(self):
        ids = {f'Player {i}': i for i in range(1, 13)}
        lineup = {
            'starter': [{'name': f'Player {i}'} for i in range(1, 12)],
            'subs': [{'minute': 60, 'off': 'Player 1', 'on': 'Player 12'}],
        }
        minutes = nominal_lineup_minutes(lineup, [{'type': 'R', 'minute': 75, 'name': 'Player 2'}], 90, ids.get)
        self.assertEqual((minutes[1], minutes[2], minutes[12]), (60, 75, 30))
        self.assertEqual(sum(minutes.values()), 11 * 90 - 15)
        self.assertIsNone(nominal_lineup_minutes(lineup, None, 90, ids.get))
        lineup['subs'][0]['off'] = 'Unknown player'
        self.assertIsNone(nominal_lineup_minutes(lineup, [], 90, ids.get))

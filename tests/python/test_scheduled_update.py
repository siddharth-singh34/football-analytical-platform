import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from football_scheduled_update import run


class ScheduledRefresh(unittest.TestCase):
    def connection(self, previous, active):
        conn = Mock()
        conn.execute.side_effect = [Mock(**{'fetchone.return_value': previous}), Mock(**{'fetchone.return_value': (active,)})]
        return conn

    @patch('football_scheduled_update.check_storage', return_value=37_000_000)
    def test_idle_uses_no_provider_calls(self, storage):
        client = Mock()
        result = run(self.connection(('2026-12-01T22:00:00', True), False), client)
        self.assertEqual(result['provider_requests'], 0)
        client.get.assert_not_called()
        storage.assert_called_once()

    @patch('football_scheduled_update.check_storage', return_value=37_000_000)
    @patch('football_scheduled_update.load_current')
    def test_unchanged_marker_skips_fixture_download(self, load, storage):
        client = Mock()
        client.get.return_value = '2026-12-01T22:00:00'
        result = run(self.connection((client.get.return_value, True), True), client)
        self.assertEqual(result['provider_requests'], 1)
        load.assert_not_called()
        storage.assert_called_once()

    @patch('football_scheduled_update.check_storage', return_value=37_000_000)
    @patch('football_scheduled_update.save_marker')
    @patch('football_scheduled_update.load_current', return_value={'ucl_fixtures_created':0})
    def test_mark_only_after_successful_import(self, load, save, storage):
        client = Mock()
        client.get.return_value = '2026-12-02T22:00:00'
        conn = self.connection(('2026-12-01T22:00:00', True), True)
        result = run(conn, client)
        self.assertEqual(result['provider_requests'], 2)
        load.assert_called_once_with(conn, ucl_only=True)
        save.assert_called_once_with(conn, client.get.return_value)
        self.assertEqual(storage.call_count, 2)

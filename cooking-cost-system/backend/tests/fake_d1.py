"""テスト用の D1 REST API。実際のマイグレーションを適用した SQLite で応答する。

本物と同じく、単独の文は即座に確定し、batch は1文でも失敗すると全体を取り消す。
"""
import json
import sqlite3
from pathlib import Path

import httpx

MIGRATIONS = sorted((Path(__file__).resolve().parent.parent / 'd1' / 'migrations').glob('*.sql'))


class FakeD1:
    def __init__(self):
        self.db = sqlite3.connect(':memory:', isolation_level=None, check_same_thread=False)
        self.db.execute('PRAGMA foreign_keys = ON')
        for path in MIGRATIONS:
            self.db.executescript(path.read_text(encoding='utf-8'))
        self.batches = []
        self.fail_at_last_statement = False

    def dump(self):
        return list(self.db.iterdump())

    def handle(self, request):
        body = json.loads(request.content)
        try:
            if 'batch' in body:
                return self._ok(self._run_batch(body['batch']))
            return self._ok([self._run(body)])
        except sqlite3.Error as e:
            return httpx.Response(400, json={'success': False, 'errors': [{'message': str(e)}]})

    def _run_batch(self, batch):
        self.batches.append([statement['sql'] for statement in batch])
        self.db.execute('BEGIN')
        try:
            results = [self._run(statement) for statement in batch]
            if self.fail_at_last_statement:
                raise sqlite3.OperationalError('テスト用の失敗')
            self.db.execute('COMMIT')
            return results
        except sqlite3.Error:
            self.db.execute('ROLLBACK')
            raise

    def _run(self, statement):
        cursor = self.db.execute(statement['sql'], statement.get('params', []))
        columns = [c[0] for c in cursor.description or []]
        return {'success': True, 'meta': {}, 'results': {'columns': columns, 'rows': cursor.fetchall()}}

    @staticmethod
    def _ok(result):
        return httpx.Response(200, json={'success': True, 'errors': [], 'result': result})

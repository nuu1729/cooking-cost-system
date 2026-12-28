"""バックアップの検証と、D1 に取り込むための変換を確認する。"""
import base64
import random
import sqlite3
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND.parent / 'scripts'))
import backup_sql  # noqa: E402

MEMO = "It's; 改行\nと INSERT INTO \"user_images\" を含むメモ;"


@pytest.fixture
def dump():
    conn = sqlite3.connect(':memory:')
    for path in sorted((BACKEND / 'd1' / 'migrations').glob('*.sql')):
        conn.executescript(path.read_text(encoding='utf-8'))
    conn.execute("INSERT INTO users (username, email, password_hash) VALUES ('u', 'u@example.com', 'x')")
    conn.execute('INSERT INTO memos (user_id, content) VALUES (1, ?)', (MEMO,))
    for i, (kind, size) in enumerate([('icon', 5_000), ('home_bg', 1024 * 1024)]):
        data = base64.b64encode(random.Random(i).randbytes(size)).decode()
        conn.execute('INSERT INTO user_images (user_id, kind, image_key, mime_type, data) VALUES (1, ?, ?, ?, ?)',
                     (kind, f'{i:032x}', 'image/png', data))
    return 'PRAGMA defer_foreign_keys=TRUE;\n' + '\n'.join(
        line for line in conn.iterdump() if line not in ('BEGIN TRANSACTION;', 'COMMIT;'))


def _rows(sql):
    conn = sqlite3.connect(':memory:')
    conn.executescript(sql)
    return {t: conn.execute(f'SELECT * FROM {t}').fetchall() for t in ('users', 'memos', 'user_images')}


def test_prepared_sql_restores_the_same_data_within_the_statement_limit(dump):
    prepared = backup_sql.prepare(dump)
    assert _rows(prepared) == _rows(dump)
    assert _rows(prepared)['memos'][0][2] == MEMO
    assert max(len(s.encode()) for s in backup_sql._statements(prepared)) < 100_000


def test_check_counts_rows(dump):
    counts = backup_sql.check(dump)
    assert (counts['users'], counts['memos'], counts['user_images']) == (1, 1, 2)


def test_check_rejects_broken_backup(dump):
    with pytest.raises(sqlite3.Error):
        backup_sql.check(dump[:len(dump) // 2])
    with pytest.raises(ValueError):
        backup_sql.check('CREATE TABLE users (id INTEGER);')

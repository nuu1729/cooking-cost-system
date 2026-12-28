"""D1 マイグレーションで作られるスキーマが、モデル定義と一致することを確認する。

D1 は SQLite 互換のため、標準の sqlite3 に適用して検証する。
モデルを変更してマイグレーションを追加し忘れると、ここで失敗する。
"""
import sqlite3
from datetime import datetime
from pathlib import Path

import pytest

import api.models  # noqa: F401  モデルを metadata に登録する
from api.database import db

MIGRATIONS = sorted((Path(__file__).resolve().parent.parent / 'd1' / 'migrations').glob('*.sql'))


@pytest.fixture
def conn():
    conn = sqlite3.connect(':memory:')
    conn.execute('PRAGMA foreign_keys = ON')
    for path in MIGRATIONS:
        conn.executescript(path.read_text(encoding='utf-8'))
    yield conn
    conn.close()


def _add_user(conn, username='user', email='user@example.com'):
    return conn.execute(
        'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
        (username, email, 'x')).lastrowid


def _add_item(conn, user_id, item_type=1, quantity=1):
    return conn.execute(
        'INSERT INTO items (user_id, name, item_type, store, price, quantity, unit, unit_price)'
        " VALUES (?, 'item', ?, 'store', 100, ?, 'g', 100)",
        (user_id, item_type, quantity)).lastrowid


def test_tables_match_models(conn):
    tables = {r[0] for r in conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")}
    assert tables == set(db.metadata.tables)


@pytest.mark.parametrize('table', db.metadata.sorted_tables, ids=lambda t: t.name)
def test_columns_and_foreign_keys_match_models(conn, table):
    columns = {
        name: bool(notnull or pk)
        for _, name, _, notnull, _, pk in conn.execute(f'PRAGMA table_info({table.name})')
    }
    assert columns == {c.name: not c.nullable for c in table.columns}

    foreign_keys = {
        (row[3], row[2], row[4], row[6])
        for row in conn.execute(f'PRAGMA foreign_key_list({table.name})')
    }
    assert foreign_keys == {
        (fk.parent.name, fk.column.table.name, fk.column.name, fk.ondelete)
        for fk in table.foreign_keys
    }


def test_username_and_email_are_unique_ignoring_case(conn):
    _add_user(conn)
    with pytest.raises(sqlite3.IntegrityError):
        _add_user(conn, 'USER', 'other@example.com')
    with pytest.raises(sqlite3.IntegrityError):
        _add_user(conn, 'other', 'USER@example.com')


def test_item_checks(conn):
    user_id = _add_user(conn)
    with pytest.raises(sqlite3.IntegrityError):
        _add_item(conn, user_id, item_type=4)
    with pytest.raises(sqlite3.IntegrityError):
        _add_item(conn, user_id, quantity=0)


def test_ingredient_in_use_cannot_be_deleted(conn):
    user_id = _add_user(conn)
    ingredient, prep = _add_item(conn, user_id), _add_item(conn, user_id, item_type=2)
    conn.execute(
        'INSERT INTO item_relations (parent_item_id, child_item_id, amount, cost) VALUES (?, ?, 1, 100)',
        (prep, ingredient))
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute('DELETE FROM items WHERE id = ?', (ingredient,))
    conn.execute('DELETE FROM items WHERE id = ?', (prep,))
    conn.execute('DELETE FROM items WHERE id = ?', (ingredient,))


def test_default_timestamp_matches_app_format(conn):
    _add_user(conn)
    value, = conn.execute('SELECT created_at FROM users').fetchone()
    assert value == datetime.fromisoformat(value).isoformat()

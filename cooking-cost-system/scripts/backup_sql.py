"""D1 から書き出した SQL を扱う。

  python3 backup_sql.py check   <書き出した SQL>              復元できることを確認する
  python3 backup_sql.py prepare <書き出した SQL> <出力ファイル>  D1 に取り込める形へ変換する
"""
import re
import sqlite3
import sys

# D1 は 1 文 100KB まで。画像はこれを超えるため、分割して書き込む
CHUNK = 50_000
LONG_BASE64 = re.compile(rf"'([A-Za-z0-9+/=]{{{CHUNK},}})'")
IMAGE_KEY = re.compile(r"'([0-9a-f]{32})'")


def check(sql: str) -> dict[str, int]:
    """SQL を空の DB に取り込み、テーブルごとの件数を返す。壊れていれば例外になる。"""
    conn = sqlite3.connect(':memory:')
    conn.executescript(sql)
    if conn.execute('PRAGMA integrity_check').fetchone() != ('ok',):
        raise ValueError('整合性の確認に失敗しました')
    if conn.execute('PRAGMA foreign_key_check').fetchall():
        raise ValueError('参照先のないデータがあります')
    tables = [r[0] for r in conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
    counts = {t: conn.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0] for t in sorted(tables)}
    if not counts.get('users'):
        raise ValueError('利用者が 1 件もありません')
    return counts


def _statements(sql: str):
    statement = ''
    for part in re.split(r'(?<=;)', sql):
        statement += part
        if sqlite3.complete_statement(statement):
            yield statement.strip()
            statement = ''
    if statement.strip():
        raise ValueError('SQL が途中で切れています')


def prepare(sql: str) -> str:
    """長い画像データの INSERT を、空の INSERT と追記の UPDATE に分ける。"""
    result = []
    for statement in _statements(sql):
        match = LONG_BASE64.search(statement)
        if not match or not re.match(r'INSERT INTO "?user_images"?\W', statement):
            result.append(statement)
            continue
        data = match.group(1)
        head = statement[:match.start()] + "''" + statement[match.end():]
        key = IMAGE_KEY.search(head).group(1)
        result.append(head)
        result.extend(
            f"""UPDATE "user_images" SET "data" = "data" || '{data[i:i + CHUNK]}' WHERE "image_key" = '{key}';"""
            for i in range(0, len(data), CHUNK))
    return '\n'.join(result) + '\n'


if __name__ == '__main__':
    command, source, *output = sys.argv[1:]
    with open(source, encoding='utf-8') as f:
        text = f.read()
    if command == 'check':
        print('復元できることを確認しました:', ', '.join(f'{t}={n}' for t, n in check(text).items()))
    elif command == 'prepare':
        converted = prepare(text)
        check(converted)
        with open(output[0], 'w', encoding='utf-8') as f:
            f.write(converted)
    else:
        sys.exit(__doc__)

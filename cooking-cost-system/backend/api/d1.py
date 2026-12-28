"""Cloudflare D1 への書き込みを、db.session.commit() の単位で原子的にする。

D1 の REST API にはトランザクションがなく、1文ごとに確定する。そのため通常の接続では、
途中で失敗したときや、入力エラーで commit せずに終わったときに、一部の変更だけが残る。

ここでは書き込みを接続内に溜め、commit() で1回の batch として送る。batch は途中の文が
失敗すると全体が取り消される（#171 で実測済み）。rollback() では溜めた書き込みを捨てる。

制約: commit するまで、書き込みは D1 に届いていない。同じトランザクション内の SELECT は
更新前の行を返す。セッションが保持している ORM オブジェクトの属性は変更後の値のままなので、
commit 前の値はオブジェクトから読むこと。
"""
from __future__ import annotations

from typing import Any, Optional, Sequence

import httpx
from sqlalchemy import event
from sqlalchemy_cloudflare_d1.connection import Connection, NotSupportedError, OperationalError

from api.database import db

DIALECT_NAME = 'cloudflare_d1'
_READ_KEYWORDS = {'SELECT', 'PRAGMA', 'EXPLAIN', 'WITH'}
_HELD_OBJECTS = 'd1_held_objects'


class AtomicConnection(Connection):
    """書き込みを commit() まで溜めて、1回の batch で実行する D1 接続。"""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._reset()

    def _reset(self) -> None:
        self._pending: list[dict] = []
        self._last_ids: dict[str, int] = {}

    def _execute_query(self, query: str, parameters: Optional[Sequence] = None) -> dict:
        if query.split(None, 1)[0].upper() in _READ_KEYWORDS:
            return super()._execute_query(query, parameters)
        if ' RETURNING ' in query.upper():
            raise NotSupportedError('書き込みは commit まで実行されないため、RETURNING は使えません')
        self._pending.append({'sql': query, 'params': list(parameters or [])})
        # 実際の件数は commit まで分からない。ORM の主キー指定の更新に合わせて 1 とする
        return {'results': [], 'columns': [], 'meta': {'changes': 1}, 'success': True}

    def allocate_id(self, table: str) -> int:
        """INSERT より前に主キーを決める（関連レコードが参照するため）。

        同時に登録されて同じ ID になった場合は、主キーの重複で batch 全体が失敗する。
        """
        if table not in self._last_ids:
            result = super()._execute_query('SELECT seq FROM sqlite_sequence WHERE name = ?', [table])
            self._last_ids[table] = result['results'][0]['seq'] if result['results'] else 0
        self._last_ids[table] += 1
        return self._last_ids[table]

    def commit(self) -> None:
        batch = self._pending
        self._reset()
        if not batch:
            return
        try:
            response = self.client.post(f'{self.base_url}/query', json={'batch': batch})
            response.raise_for_status()
            data = response.json()
        except httpx.HTTPStatusError as e:
            raise OperationalError(f'D1 batch HTTP エラー {e.response.status_code}: {e.response.text}') from e
        except (httpx.RequestError, ValueError) as e:
            raise OperationalError(f'D1 batch に失敗しました: {e}') from e
        if not data.get('success'):
            raise OperationalError(f"D1 batch エラー: {data.get('errors')}")

    def rollback(self) -> None:
        self._reset()

    def close(self) -> None:
        self._reset()
        super().close()


def configure(app) -> None:
    """D1 を使う設定のとき、SQLAlchemy の接続を AtomicConnection に差し替える。"""
    if not app.config['SQLALCHEMY_DATABASE_URI'].startswith(f'{DIALECT_NAME}://'):
        return
    app.config['SQLALCHEMY_ENGINE_OPTIONS'] = {
        'creator': lambda: AtomicConnection(
            account_id=app.config['CF_ACCOUNT_ID'],
            database_id=app.config['CF_D1_DATABASE_ID'],
            api_token=app.config['CF_D1_API_TOKEN'],
        ),
    }


@event.listens_for(db.session, 'before_flush')
def _prepare_d1_flush(session, _flush_context, _instances) -> None:
    if session.get_bind().dialect.name != DIALECT_NAME:
        return
    # flush 後のオブジェクトは弱参照になり、解放されると次の SELECT で更新前の行が
    # 読み込まれてしまう。commit / rollback まで保持しておく。
    session.info.setdefault(_HELD_OBJECTS, []).extend([*session.new, *session.dirty])
    for obj in session.new:
        if obj.id is None:
            connection = session.connection().connection.dbapi_connection
            obj.id = connection.allocate_id(obj.__tablename__)


@event.listens_for(db.session, 'after_commit')
@event.listens_for(db.session, 'after_rollback')
def _release_held_objects(session) -> None:
    session.info.pop(_HELD_OBJECTS, None)

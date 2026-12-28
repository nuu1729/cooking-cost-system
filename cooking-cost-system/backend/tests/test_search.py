"""名前・購入先の部分一致検索を確認する（SQLite は D1 と同じく LIKE の既定エスケープがない）。"""
from datetime import datetime, timezone

import pytest

from api.controllers.auth import _generate_token
from api.database import db
from api.models.item import Item
from api.models.user import User
from app import create_app

LONG_NAME = 'とろけるチーズ北海道産モッツァレラ使用業務用'


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('APP_ENV', 'test')
    app = create_app()
    with app.app_context():
        user = User(username='owner', email='owner@example.com', password_hash='x', email_verified=True)
        db.session.add(user)
        db.session.commit()
        for item_type in (1, 2, 3):
            for name in ('脂肪分3%牛乳', '脂肪分30牛乳', 'A_1', 'AB1', 'Milk', LONG_NAME):
                db.session.add(Item(
                    user_id=user.id, name=name, item_type=item_type, store=f'{name}店', price=100,
                    quantity=1, unit='g', unit_price=100, created_at=datetime.now(timezone.utc)))
        db.session.commit()
        token, _, _ = _generate_token(user.id, app.config['JWT_SECRET'])
        client = app.test_client()
        client.environ_base['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        yield client
        db.session.remove()
        db.drop_all()


@pytest.mark.parametrize('path, param', [
    ('/api/ingredients', 'name'),
    ('/api/ingredients', 'store'),
    ('/api/ingredients/search', 'q'),
    ('/api/preps', 'name'),
    ('/api/preps/search', 'q'),
    ('/api/foods', 'name'),
])
@pytest.mark.parametrize('text, expected', [
    ('3%', '脂肪分3%牛乳'),
    ('A_', 'A_1'),
    ('mILK', 'Milk'),
    (LONG_NAME, LONG_NAME),
])
def test_search_matches_literal_text(client, path, param, text, expected):
    res = client.get(path, query_string={param: text})
    assert res.status_code == 200
    assert [item['name'] for item in res.get_json()['data']] == [expected]

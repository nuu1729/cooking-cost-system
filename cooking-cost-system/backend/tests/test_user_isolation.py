"""他ユーザーのデータが API から見えないこと・一覧が全件たどれることを確認する。"""
from datetime import datetime, timedelta

import pytest

from api.controllers.auth import _generate_token
from api.database import db
from api.models.genre import Genre
from api.models.item import Item, ItemRelation
from api.models.store import Store
from api.models.user import User
from app import create_app


@pytest.fixture
def app(monkeypatch):
    monkeypatch.setenv('APP_ENV', 'test')
    app = create_app()
    with app.app_context():
        yield app
        db.session.remove()
        db.drop_all()


def _add_user(name):
    user = User(username=name, email=f'{name}@example.com', password_hash='x', email_verified=True)
    db.session.add(user)
    db.session.commit()
    return user


def _add_item(user, name, item_type, price=100, genre=None, created_at=None):
    item = Item(
        user_id=user.id, name=name, item_type=item_type, store='店', price=price,
        quantity=1, unit='g', unit_price=price, genre=genre,
        created_at=created_at or datetime.utcnow(),
    )
    db.session.add(item)
    db.session.commit()
    return item


def _add_menu(user, prefix, price):
    """食材 → 仕込み → お品 を1組作る。"""
    ingredient = _add_item(user, f'{prefix}食材', 1, price, genre=f'{prefix}ジャンル')
    prep = _add_item(user, f'{prefix}仕込み', 2, price)
    food = _add_item(user, f'{prefix}お品', 3, price)
    db.session.add_all([
        ItemRelation(parent_item_id=prep.id, child_item_id=ingredient.id, amount=1, cost=price),
        ItemRelation(parent_item_id=food.id, child_item_id=prep.id, amount=1, cost=price),
    ])
    db.session.commit()


@pytest.fixture
def owner(app):
    return _add_user('owner')


@pytest.fixture
def other(app):
    return _add_user('other')


@pytest.fixture
def client(app, owner):
    """owner としてログイン済みのクライアント。"""
    token, _, _ = _generate_token(owner.id, app.config['JWT_SECRET'])
    client = app.test_client()
    client.environ_base['HTTP_AUTHORIZATION'] = f'Bearer {token}'
    return client


@pytest.mark.parametrize('path', [
    '/api/reports/dashboard',
    '/api/reports/genre-stats',
    '/api/reports/cost-trends',
    '/api/reports/popular-items',
    '/api/reports/export?type=ingredients',
    '/api/reports/export?type=preps',
    '/api/reports/export?type=foods',
    '/api/reports/export?type=summary',
    '/api/reports/export?type=ingredients&format=csv',
    '/api/reports/export?type=summary&format=csv',
    '/api/foods/stats/profit',
])
def test_other_users_data_does_not_affect_response(client, owner, other, path):
    """他ユーザーがデータを登録しても、自分のレスポンスは一切変わらない。"""
    def fetch():
        res = client.get(path)
        assert res.status_code == 200
        return res.get_json()['data'] if res.is_json else res.get_data(as_text=True)

    _add_menu(owner, '自分の', 100)
    before = fetch()
    assert before  # 空同士の比較で通ってしまわないようにする

    _add_menu(other, '他人の', 9999)
    assert fetch() == before


def test_other_users_genre_is_not_used(client, owner, other):
    """他ユーザーのジャンル ID を指定しても、その名前が食材に入らない。"""
    store = Store(user_id=owner.id, name='店')
    foreign_genre = Genre(user_id=other.id, name='他人のジャンル')
    db.session.add_all([store, foreign_genre])
    db.session.commit()

    created = client.post('/api/ingredients', json={
        'name': '塩', 'store_id': store.id, 'price': 100, 'quantity': 100, 'unit': 'g',
        'genre_id': foreign_genre.id,
    }).get_json()['data']
    assert created['genre'] is None
    assert created['genre_id'] is None

    updated = client.put(
        f"/api/ingredients/{created['id']}", json={'genre_id': foreign_genre.id}
    ).get_json()['data']
    assert updated['genre'] is None
    assert updated['genre_id'] is None


@pytest.mark.parametrize('base,child_key,child_type', [
    ('/api/preps', 'ingredient_id', 1),
    ('/api/foods', 'prep_id', 2),
])
def test_other_users_item_cannot_be_used(client, owner, other, base, child_key, child_type):
    """他ユーザーの食材・仕込みは、登録でも更新でも材料に指定できない。"""
    own = _add_item(owner, '自分の材料', child_type)
    foreign = _add_item(other, '他人の材料', child_type, price=9999)

    def body(child):
        return {'name': '品', 'quantity': 1, 'unit': 'g', 'items': [{child_key: child.id, 'amount': 1}]}

    assert client.post(base, json=body(foreign)).status_code == 400

    created = client.post(base, json=body(own))
    assert created.status_code == 201
    url = f"{base}/{created.get_json()['data']['id']}"
    assert client.put(url, json=body(foreign)).status_code == 400
    assert client.get(url).get_json()['data']['price'] == 100


@pytest.mark.parametrize('path,item_type', [
    ('/api/ingredients', 1),
    ('/api/preps', 2),
    ('/api/foods', 3),
])
def test_paging_returns_every_item_once(client, owner, path, item_type):
    """並び替えの値が同じ行があっても、ページをたどれば重複・欠落なく全件そろう。"""
    now = datetime.utcnow()
    # 索引の並びと id の並びをずらすため、登録日時は逆順にする
    ids = {
        _add_item(owner, '同じ名前', item_type, created_at=now - timedelta(minutes=i)).id
        for i in range(25)
    }

    seen = []
    for offset in range(0, 30, 10):
        body = client.get(f'{path}?sortBy=name&limit=10&offset={offset}').get_json()
        assert body['count'] == 25
        page = [i['id'] for i in body['data']]
        assert page == sorted(page)
        seen += page

    assert len(seen) == 25
    assert set(seen) == ids

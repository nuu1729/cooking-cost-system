"""D1 への書き込みが、操作ごとに「全部反映」か「何も反映しない」になることを確認する。"""
import io

import pytest

from api.database import db
from app import create_app


@pytest.fixture
def app(d1):
    app = create_app()
    with app.app_context():
        yield app


@pytest.fixture
def menu(client):
    """購入先・ジャンル・食材 → 仕込み → お品 を1組登録し、それぞれの ID を返す。"""
    def post(path, **body):
        res = client.post(path, json=body)
        assert res.status_code == 201, res.get_json()
        return res.get_json()['data']['id']

    store, genre = post('/api/stores', name='店'), post('/api/genres', name='野菜')
    ingredient = post('/api/ingredients', name='玉ねぎ', store_id=store, genre_id=genre,
                      price=100, quantity=100, unit='g')
    prep = post('/api/preps', name='炒め玉ねぎ', quantity=10,
                items=[{'ingredient_id': ingredient, 'amount': 20}])
    food = post('/api/foods', name='カレー', quantity=1, items=[{'prep_id': prep, 'amount': 5}])
    return {'store': store, 'genre': genre, 'ingredient': ingredient, 'prep': prep, 'food': food}


OPERATIONS = {
    '仕込みの登録': ('POST', '/api/preps', lambda m: {
        'name': '新しい仕込み', 'quantity': 1, 'items': [{'ingredient_id': m['ingredient'], 'amount': 1}]}),
    '同名の仕込みの上書き': ('POST', '/api/preps', lambda m: {
        'name': '炒め玉ねぎ', 'quantity': 5, 'items': [{'ingredient_id': m['ingredient'], 'amount': 1}]}),
    '仕込みの更新': ('PUT', '/api/preps/{prep}', lambda m: {
        'name': '改名', 'items': [{'ingredient_id': m['ingredient'], 'amount': 40}]}),
    'お品の登録': ('POST', '/api/foods', lambda m: {
        'name': '新しいお品', 'items': [{'prep_id': m['prep'], 'amount': 1}]}),
    '同名のお品の上書き': ('POST', '/api/foods', lambda m: {
        'name': 'カレー', 'items': [{'prep_id': m['prep'], 'amount': 1}]}),
    'お品の更新': ('PUT', '/api/foods/{food}', lambda m: {
        'name': '改名', 'items': [{'prep_id': m['prep'], 'amount': 1}]}),
    '購入先の改名': ('PUT', '/api/stores/{store}', lambda m: {'name': '新しい店'}),
    'ジャンルの改名': ('PUT', '/api/genres/{genre}', lambda m: {'name': '新しいジャンル'}),
    '食材の値上げ': ('PUT', '/api/ingredients/{ingredient}', lambda m: {'price': 200}),
    'お品の削除': ('DELETE', '/api/foods/{food}', lambda m: None),
}


@pytest.mark.parametrize('method, path, body', OPERATIONS.values(), ids=OPERATIONS.keys())
def test_operation_is_all_or_nothing(d1, client, menu, method, path, body):
    before = d1.dump()
    d1.batches.clear()
    request = {'method': method, 'path': path.format(**menu), 'json': body(menu)}

    d1.fail_at_last_statement = True
    assert client.open(**request).status_code == 500
    db.session.remove()  # 本番ではリクエストの終了時に行われる
    assert d1.dump() == before

    d1.fail_at_last_statement = False
    assert client.open(**request).status_code in (200, 201)
    assert d1.dump() != before
    assert len(d1.batches) == 2  # 失敗と成功で1回ずつ
    assert len(d1.batches[1]) > 1


@pytest.mark.parametrize('path, items', [
    ('/api/preps/{prep}', lambda m: [{'ingredient_id': m['ingredient'], 'amount': 0}]),
    ('/api/foods/{food}', lambda m: [{'prep_id': m['prep'], 'amount': 0}]),
])
def test_validation_error_saves_nothing(d1, client, menu, path, items):
    """エラーになる前に変更した名前や、削除した材料が保存されない。"""
    before = d1.dump()
    res = client.put(path.format(**menu), json={'name': '改名', 'items': items(menu)})
    assert res.status_code == 400
    db.session.remove()
    assert d1.dump() == before


def test_deleted_id_is_not_reused(client, menu):
    assert client.delete(f"/api/foods/{menu['food']}").status_code == 200
    res = client.post('/api/foods', json={'name': '別のお品', 'items': [{'prep_id': menu['prep'], 'amount': 1}]})
    assert res.get_json()['data']['id'] == menu['food'] + 1


def test_failed_image_replacement_keeps_the_old_image(d1, client):
    def upload(content):
        return client.post('/api/auth/upload-icon', data={'file': (io.BytesIO(content), 'icon.png')})

    old, new = (b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR' + bytes([n]) * 40 for n in (1, 2))
    url = upload(old).get_json()['data']['icon_url']
    d1.fail_at_last_statement = True
    assert upload(new).status_code == 500
    db.session.remove()
    assert client.get(url).data == old
    assert client.get('/api/auth/me').get_json()['data']['icon_url'] == url

"""原価やレシピが、気づかないうちに変わる操作を受け付けないことを確認する。"""
import pytest


@pytest.fixture
def menu(client):
    """食材（100円/100g）→ 仕込み2品 → お品2品 を登録し、それぞれの ID を返す。"""
    def post(path, **body):
        res = client.post(path, json=body)
        assert res.status_code == 201, res.get_json()
        return res.get_json()['data']['id']

    store = post('/api/stores', name='店')
    ingredient = post('/api/ingredients', name='塩', store_id=store, genre='調味料', price=100, quantity=100, unit='g')
    items = [{'ingredient_id': ingredient, 'amount': 20}]
    prep, other_prep = (post('/api/preps', name=name, quantity=10, items=items) for name in ('ソース', 'たれ'))
    items = [{'prep_id': prep, 'amount': 5}]
    food, other_food = (post('/api/foods', name=name, items=items) for name in ('カレー', '丼'))
    return {'ingredient': ingredient, 'preps': prep, 'other_preps': other_prep, 'foods': food, 'other_foods': other_food}


def body_for(kind, menu, name):
    material = {'ingredient_id': menu['ingredient']} if kind == 'preps' else {'prep_id': menu['preps']}
    return {'name': name, 'quantity': 1, 'items': [{**material, 'amount': 1}]}


@pytest.mark.parametrize('kind, name', [('preps', 'ソース'), ('foods', 'カレー')])
def test_same_name_does_not_overwrite(client, menu, kind, name):
    path = f'/api/{kind}/{menu[kind]}'
    before = client.get(path).get_json()['data']
    res = client.post(f'/api/{kind}', json=body_for(kind, menu, name))
    assert res.status_code == 409
    assert name in res.get_json()['message']
    assert client.get(path).get_json()['data'] == before


@pytest.mark.parametrize('kind, name', [('preps', 'ソース'), ('foods', 'カレー')])
def test_cannot_rename_to_an_existing_name(client, menu, kind, name):
    other = f"/api/{kind}/{menu[f'other_{kind}']}"
    assert client.put(other, json=body_for(kind, menu, name)).status_code == 409
    # 自分の名前のままなら更新できる
    assert client.put(f'/api/{kind}/{menu[kind]}', json=body_for(kind, menu, name)).status_code == 200


def test_same_name_is_allowed_between_users(app, add_user, client, menu):
    from api.utils.auth import generate_token
    token, _ = generate_token(add_user('other'))
    other = app.test_client()
    other.environ_base['HTTP_AUTHORIZATION'] = f'Bearer {token}'
    store = other.post('/api/stores', json={'name': '店'}).get_json()['data']['id']
    ingredient = other.post('/api/ingredients', json={
        'name': '塩', 'store_id': store, 'price': 1, 'quantity': 1, 'unit': 'g'}).get_json()['data']['id']
    res = other.post('/api/preps', json={
        'name': 'ソース', 'quantity': 1, 'items': [{'ingredient_id': ingredient, 'amount': 1}]})
    assert res.status_code == 201


def test_unit_of_an_ingredient_in_use_cannot_be_changed(client, menu):
    path = f"/api/ingredients/{menu['ingredient']}"
    res = client.put(path, json={'name': '岩塩', 'price': 100, 'quantity': 4, 'unit': '個'})
    assert res.status_code == 409
    ingredient = client.get(path).get_json()['data']
    assert (ingredient['name'], ingredient['unit'], ingredient['quantity']) == ('塩', 'g', 100)
    assert client.get(f"/api/preps/{menu['preps']}").get_json()['data']['price'] == 20
    # 単位が同じなら更新できる
    assert client.put(path, json={'price': 200, 'unit': 'g'}).status_code == 200


def test_unit_of_an_unused_ingredient_can_be_changed(client, menu):
    for kind in ('foods', 'other_foods', 'preps', 'other_preps'):
        assert client.delete(f"/api/{kind.removeprefix('other_')}/{menu[kind]}").status_code == 200
    res = client.put(f"/api/ingredients/{menu['ingredient']}", json={'quantity': 4, 'unit': '個'})
    assert res.status_code == 200


@pytest.mark.parametrize('kind, key', [('preps', 'ingredient_id'), ('foods', 'prep_id')])
def test_same_material_twice_is_rejected_with_a_reason(client, menu, kind, key):
    material = menu['ingredient'] if kind == 'preps' else menu['preps']
    body = {'name': '新しい名前', 'quantity': 1, 'items': [{key: material, 'amount': 5}, {key: material, 'amount': 3}]}
    for res in (client.post(f'/api/{kind}', json=body), client.put(f'/api/{kind}/{menu[kind]}', json=body)):
        assert res.status_code == 400
        assert '2回以上' in res.get_json()['message']

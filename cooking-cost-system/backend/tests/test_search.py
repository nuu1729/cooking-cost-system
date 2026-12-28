"""名前・購入先の部分一致検索を確認する。"""
import pytest

from api.database import db
from api.models.item import Item

LONG_NAME = 'とろけるチーズ北海道産モッツァレラ使用業務用'


@pytest.fixture(autouse=True)
def items(owner):
    for item_type in (1, 2, 3):
        for name in ('脂肪分3%牛乳', '脂肪分30牛乳', 'A_1', 'AB1', 'Milk', LONG_NAME):
            db.session.add(Item(
                user_id=owner.id, name=name, item_type=item_type, store=f'{name}店', price=100,
                quantity=1, unit='g', unit_price=100))
    db.session.commit()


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
